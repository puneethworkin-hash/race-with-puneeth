const test = require('node:test');
const assert = require('node:assert/strict');
const { GameRooms } = require('../game');

function setup() {
  let time = 1000;
  const game = new GameRooms({ now: () => time, random: () => 0.15 });
  return { game, advance: ms => { time += ms; } };
}

test('creates a room with valid settings and returns the host identity', () => {
  const { game } = setup();
  const room = game.create('host', { name: 'Puneeth', track: 'desert', car: 'ocean', laps: 5 });
  assert.match(room.code, /^[A-Z2-9]{6}$/);
  assert.equal(room.track, 'desert');
  assert.equal(room.laps, 5);
  assert.equal(game.snapshot(room.code).players[0].id, 'host');
});

test('rejects missing rooms, full rooms, and joining after a race starts', () => {
  const { game } = setup();
  assert.throws(() => game.join('guest', { code: 'NOPE', name: 'Guest' }), /Room not found/);
  const room = game.create('host', { name: 'Host' });
  assert.throws(() => game.create('host', { name: 'Second room' }), /already in a room/);
  game.join('p2', { code: room.code, name: 'Two' });
  game.join('p3', { code: room.code, name: 'Three' });
  game.join('p4', { code: room.code, name: 'Four' });
  assert.throws(() => game.join('p5', { code: room.code, name: 'Five' }), /full/);
  game.start('host', room.code);
  assert.throws(() => game.join('late', { code: room.code, name: 'Late' }), /already started/);
});

test('only the host can start; server simulation advances and finishes the race once', () => {
  const { game, advance } = setup();
  const room = game.create('host', { name: 'Host', laps: 1 });
  game.join('guest', { code: room.code, name: 'Guest' });
  assert.throws(() => game.start('guest', room.code), /Only the room host/);
  const started = game.start('host', room.code);
  assert.equal(started.status, 'running');
  game.input('host', { code: room.code, input: { accelerate: true } });
  for (let i = 0; i < 1000; i++) {
    advance(100);
    const [update] = game.tick(0.1);
    if (update.state.winner) {
      assert.equal(update.state.winner.id, 'host');
      assert.equal(update.state.status, 'finished');
      assert.equal(update.winner.id, 'host');
      return;
    }
  }
  assert.fail('The server did not complete the race.');
});

test('disconnect removes a racer and transfers host control', () => {
  const { game } = setup();
  const room = game.create('host', { name: 'Host' });
  game.join('guest', { code: room.code, name: 'Guest' });
  const [state] = game.leave('host');
  assert.equal(state.hostId, 'guest');
  assert.equal(state.players.length, 1);
});
