const path = require('node:path');
const express = require('express');
const http = require('node:http');
const { Server } = require('socket.io');
const { GameRooms } = require('./game');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',').map(value => value.trim()).filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  try {
    const hostname = new URL(origin).hostname;
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === process.env.RENDER_EXTERNAL_HOSTNAME;
  } catch { return false; }
}

const app = express();
app.disable('x-powered-by');
app.get('/health', (_req, res) => res.json({ ok: true }));
app.use((req, res, next) => {
  if (isAllowedOrigin(req.headers.origin)) {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Vary', 'Origin');
  }
  next();
});
app.use(express.static(PUBLIC_DIR, { extensions: ['html'], maxAge: '1h' }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: (origin, callback) => callback(isAllowedOrigin(origin) ? null : new Error('Origin not allowed'), true), methods: ['GET', 'POST'] },
  transports: ['websocket', 'polling'],
  pingInterval: 25000,
  pingTimeout: 20000,
});
const game = new GameRooms();

io.on('connection', socket => {
  socket.on('room:create', payload => {
    try {
      const room = game.create(socket.id, payload);
      socket.join(room.code);
      socket.emit('room:created', room);
      io.to(room.code).emit('room:update', game.snapshot(room.code));
    } catch (error) { socket.emit('room:error', error.message); }
  });

  socket.on('room:join', payload => {
    try {
      const room = game.join(socket.id, payload);
      socket.join(room.code);
      socket.emit('room:joined', room);
      io.to(room.code).emit('room:update', game.snapshot(room.code));
    } catch (error) { socket.emit('room:error', error.message); }
  });

  socket.on('race:start', payload => {
    try {
      const state = game.start(socket.id, payload && payload.code);
      io.to(state.code).emit('race:started', { code: state.code });
      io.to(state.code).emit('room:update', state);
    } catch (error) { socket.emit('room:error', error.message); }
  });

  socket.on('player:input', payload => { game.input(socket.id, payload); });

  socket.on('disconnect', () => {
    for (const state of game.leave(socket.id)) io.to(state.code).emit('room:update', state);
  });
});

let lastTick = Date.now();
const tickTimer = setInterval(() => {
  const now = Date.now();
  const dt = (now - lastTick) / 1000;
  lastTick = now;
  for (const update of game.tick(dt)) {
    io.to(update.code).emit('room:update', update.state);
    if (update.winner) io.to(update.code).emit('race:finished', update.winner);
  }
}, 50);
tickTimer.unref();

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => console.log(`Race server listening on ${PORT}`));
}

module.exports = { app, server, io, game };
