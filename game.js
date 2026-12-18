const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TRACKS = new Set(['city', 'forest', 'desert', 'mountain']);
const CARS = {
  volt: { maxSpeed: 175, acceleration: 42, handling: 1 },
  scarlet: { maxSpeed: 188, acceleration: 52, handling: 0.92 },
  ocean: { maxSpeed: 168, acceleration: 39, handling: 1.18 },
  shadow: { maxSpeed: 205, acceleration: 37, handling: 0.9 },
};
const MAX_PLAYERS = 4;
const TRACK_LENGTH_METERS = 145;

const cleanName = value => String(value || '').trim().replace(/[<>\u0000-\u001f]/g, '').slice(0, 16);
const cleanCode = value => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

class GameRooms {
  constructor({ now = () => Date.now(), random = Math.random } = {}) {
    this.now = now;
    this.random = random;
    this.rooms = new Map();
  }

  create(socketId, payload = {}) {
    if (this.hasPlayer(socketId)) throw new Error('You are already in a room. Refresh the page to start or join another room.');
    const name = cleanName(payload.name);
    if (!name) throw new Error('Enter a racer name (1–16 characters).');
    const track = TRACKS.has(payload.track) ? payload.track : 'city';
    const car = CARS[payload.car] ? payload.car : 'volt';
    const laps = [1, 2, 3, 5, 7].includes(Number(payload.laps)) ? Number(payload.laps) : 3;
    const code = this.makeCode();
    const room = { code, hostId: socketId, track, laps, status: 'waiting', createdAt: this.now(), winner: null, players: new Map() };
    room.players.set(socketId, this.newPlayer(socketId, name, car, 0));
    this.rooms.set(code, room);
    return { code, playerId: socketId, track, laps };
  }

  join(socketId, payload = {}) {
    if (this.hasPlayer(socketId)) throw new Error('You are already in a room. Refresh the page to start or join another room.');
    const code = cleanCode(payload.code);
    const room = this.rooms.get(code);
    if (!room) throw new Error('Room not found. Check the code and try again.');
    if (room.status !== 'waiting') throw new Error('This race has already started.');
    if (room.players.size >= MAX_PLAYERS) throw new Error('This room is full (4 racers maximum).');
    const name = cleanName(payload.name);
    if (!name) throw new Error('Enter a racer name (1–16 characters).');
    if (room.players.has(socketId)) throw new Error('You are already in this room.');
    const car = CARS[payload.car] ? payload.car : 'volt';
    room.players.set(socketId, this.newPlayer(socketId, name, car, room.players.size));
    return { code, playerId: socketId, track: room.track, laps: room.laps };
  }

  start(socketId, code) {
    const room = this.getRoom(code);
    if (room.hostId !== socketId) throw new Error('Only the room host can start the race.');
    if (room.status !== 'waiting') throw new Error('This race has already started.');
    if (!room.players.size) throw new Error('At least one racer is required.');
    room.status = 'running';
    room.startedAt = this.now();
    room.players.forEach(player => { player.input = emptyInput(); });
    return this.snapshot(room);
  }

  input(socketId, payload = {}) {
    const room = this.rooms.get(cleanCode(payload.code));
    if (!room || room.status !== 'running') return false;
    const player = room.players.get(socketId);
    if (!player || player.finished) return false;
    const input = payload.input || {};
    player.input = {
      accelerate: input.accelerate === true,
      brake: input.brake === true,
      left: input.left === true,
      right: input.right === true,
    };
    return true;
  }

  leave(socketId) {
    const results = [];
    for (const [code, room] of this.rooms) {
      if (!room.players.has(socketId)) continue;
      room.players.delete(socketId);
      if (!room.players.size) {
        this.rooms.delete(code);
        continue;
      }
      if (room.hostId === socketId) room.hostId = room.players.keys().next().value;
      results.push(this.snapshot(room));
    }
    return results;
  }

  tick(dtSeconds) {
    const updates = [];
    const dt = Math.min(Math.max(Number(dtSeconds) || 0, 0), 0.1);
    for (const room of this.rooms.values()) {
      if (room.status !== 'running') continue;
      let newlyFinished = null;
      for (const player of room.players.values()) {
        if (player.finished) continue;
        const spec = CARS[player.car];
        if (player.input.accelerate) player.speed += spec.acceleration * dt;
        else player.speed -= 18 * dt;
        if (player.input.brake) player.speed -= 95 * dt;
        player.speed = Math.max(0, Math.min(player.speed, spec.maxSpeed));
        if (player.input.left) player.lane -= 1.65 * spec.handling * dt;
        if (player.input.right) player.lane += 1.65 * spec.handling * dt;
        player.lane = Math.max(-1.8, Math.min(1.8, player.lane));
        const lanePenalty = Math.abs(player.lane) > 1.35 ? 0.72 : 1;
        player.distance += (player.speed / 3.6 / TRACK_LENGTH_METERS) * dt * lanePenalty;
        if (player.distance >= room.laps) {
          player.distance = room.laps;
          player.finished = true;
          player.finishedAt = this.now();
          player.speed = 0;
          player.input = emptyInput();
          if (!room.winner) {
            room.winner = { id: player.id, name: player.name, finishedAt: player.finishedAt };
            newlyFinished = room.winner;
          }
        }
      }
      if (room.winner) room.status = 'finished';
      updates.push({ code: room.code, state: this.snapshot(room), winner: newlyFinished });
    }
    return updates;
  }

  snapshot(roomOrCode) {
    const room = typeof roomOrCode === 'string' ? this.getRoom(roomOrCode) : roomOrCode;
    return {
      code: room.code,
      hostId: room.hostId,
      track: room.track,
      laps: room.laps,
      status: room.status,
      winner: room.winner,
      players: [...room.players.values()].map(p => ({
        id: p.id, name: p.name, car: p.car, lane: p.lane,
        progress: p.distance >= room.laps ? 1 : p.distance % 1,
        overallProgress: p.distance,
        lap: Math.min(room.laps, Math.floor(p.distance)),
        speed: p.speed,
        finished: p.finished,
      })).sort((a, b) => Number(b.finished) - Number(a.finished) || b.overallProgress - a.overallProgress || a.name.localeCompare(b.name)),
    };
  }

  getRoom(code) {
    const room = this.rooms.get(cleanCode(code));
    if (!room) throw new Error('Room not found.');
    return room;
  }

  hasPlayer(socketId) {
    for (const room of this.rooms.values()) if (room.players.has(socketId)) return true;
    return false;
  }

  makeCode() {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) code += ROOM_CODE_CHARS[Math.floor(this.random() * ROOM_CODE_CHARS.length)];
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Could not create a unique room code. Please try again.');
  }

  newPlayer(id, name, car, lane) {
    return { id, name, car, lane, speed: 0, distance: 0, finished: false, finishedAt: null, input: emptyInput() };
  }
}

function emptyInput() { return { accelerate: false, brake: false, left: false, right: false }; }

module.exports = { GameRooms, TRACKS, CARS, MAX_PLAYERS };
