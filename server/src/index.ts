import { createServer } from 'http';
import express from 'express';
import { Server } from 'socket.io';
import { Game } from './game.js';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = process.env.PORT || 3001;
const app = express();
app.use(express.json());
app.get('/health', (_req, res) => res.json({ ok: true }));

// Отдаём собранный PWA из этого же процесса: один деплой = одна ссылка
const distDir = path.resolve(__dirname, '../../web/dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^\/(?!socket\.io|health).*/, (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: '*' } });

const games = new Map<string, Game>();
const playerRoom = new Map<string, string>(); // playerId -> code

function makeCode(): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  for (let i = 0; i < 5; i++) c += abc[Math.floor(Math.random() * abc.length)];
  return games.has(c) ? makeCode() : c;
}

function broadcast(game: Game) {
  for (const p of game.players) {
    io.to(p.socketId).emit('state', game.stateFor(p.id));
  }
}

io.on('connection', (socket) => {
  socket.on('createRoom', ({ name, targetScore }, cb) => {
    const playerId = crypto.randomUUID();
    const code = makeCode();
    const game = new Game(code, { targetScore });
    const err = game.addPlayer(playerId, name, socket.id);
    if (err) return cb({ error: err });
    games.set(code, game);
    playerRoom.set(playerId, code);
    socket.join(socket.id);
    cb({ ok: true, code, playerId });
    broadcast(game);
  });

  socket.on('joinRoom', ({ code, name }, cb) => {
    const game = games.get((code || '').toUpperCase());
    if (!game) return cb({ error: 'Комната не найдена' });
    const playerId = crypto.randomUUID();
    const err = game.addPlayer(playerId, name, socket.id);
    if (err) return cb({ error: err });
    playerRoom.set(playerId, game.code);
    socket.join(socket.id);
    cb({ ok: true, code: game.code, playerId });
    broadcast(game);
  });

  socket.on('reconnect', ({ code, playerId }, cb) => {
    const game = games.get((code || '').toUpperCase());
    if (!game) return cb({ error: 'Комната не найдена' });
    game.reconnect(playerId, socket.id);
    playerRoom.set(playerId, game.code);
    cb({ ok: true });
    broadcast(game);
  });

  socket.on('startGame', ({ playerId }, cb) => {
    const game = games.get(playerRoom.get(playerId) || '');
    if (!game) return cb?.({ error: 'Нет комнаты' });
    const err = game.start(playerId);
    if (err) return cb?.({ error: err });
    cb?.({ ok: true });
    broadcast(game);
  });

  socket.on('chooseTrump', ({ playerId, choice }, cb) => {
    const game = games.get(playerRoom.get(playerId) || '');
    if (!game) return cb?.({ error: 'Нет комнаты' });
    const err = game.chooseTrump(playerId, choice);
    if (err) return cb?.({ error: err });
    cb?.({ ok: true });
    broadcast(game);
  });

  socket.on('declare', ({ playerId, value }, cb) => {
    const game = games.get(playerRoom.get(playerId) || '');
    if (!game) return cb?.({ error: 'Нет комнаты' });
    const err = game.declare(playerId, value);
    if (err) return cb?.({ error: err });
    cb?.({ ok: true });
    broadcast(game);
  });

  socket.on('playCard', ({ playerId, card }, cb) => {
    const game = games.get(playerRoom.get(playerId) || '');
    if (!game) return cb?.({ error: 'Нет комнаты' });
    const err = game.playCard(playerId, card);
    if (err) return cb?.({ error: err });
    cb?.({ ok: true });
    broadcast(game);
  });

  socket.on('nextRound', ({ playerId }, cb) => {
    const game = games.get(playerRoom.get(playerId) || '');
    if (!game) return cb?.({ error: 'Нет комнаты' });
    const err = game.nextRound(playerId);
    if (err) return cb?.({ error: err });
    cb?.({ ok: true });
    broadcast(game);
  });

  socket.on('sendEmoji', ({ playerId, emoji }, cb) => {
    const game = games.get(playerRoom.get(playerId) || '');
    if (!game) return cb?.({ error: 'Нет комнаты' });
    const p = game.players.find(q => q.id === playerId);
    if (p) game.say(`${p.avatar} ${p.name}: ${emoji}`);
    cb?.({ ok: true });
    broadcast(game);
  });

  socket.on('leaveRoom', ({ playerId }) => {
    const game = games.get(playerRoom.get(playerId) || '');
    if (game) {
      game.leave(playerId);
      playerRoom.delete(playerId);
      broadcast(game);
      if (game.players.length === 0) games.delete(game.code);
    }
  });

  socket.on('disconnect', () => {
    for (const [pid, code] of playerRoom) {
      const game = games.get(code);
      const p = game?.players.find(q => q.socketId === socket.id);
      if (p) {
        game!.disconnect(socket.id);
        broadcast(game!);
        // комната живёт в памяти; игрок может переподключиться по playerId
      }
    }
  });
});

// уборка пустых комнат раз в 10 минут
setInterval(() => {
  const now = Date.now();
  for (const [code, g] of games) {
    const alive = g.players.some(p => p.connected);
    if (!alive && now - g.lastActionAt > 30 * 60 * 1000) games.delete(code);
  }
}, 10 * 60 * 1000);

httpServer.listen(PORT, () => console.log(`Raspisnoy Poker server on :${PORT}`));
