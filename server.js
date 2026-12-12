import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { Room } from './lib/room.js';
import { PERSONAS } from './lib/personas.js';
import { iceServers, turnMode } from './lib/ice.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;

const rooms = new Map();
const app = express();
app.use(express.static(path.join(__dirname, 'public')));

// ICE servers (STUN + TURN relay if configured) for the browser call.
app.get('/ice', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await iceServers());
});

// Transcript of a room: /transcript?room=demo (text), &format=json, &download=1 to save it as a file.
app.get('/transcript', (req, res) => {
  const room = rooms.get(String(req.query.room || 'demo'));
  if (!room) return res.status(404).type('text').send('No such room yet.');
  const json = req.query.format === 'json';
  if (req.query.download) res.setHeader('Content-Disposition', `attachment; filename="contextgiver-transcript-${room.code}.${json ? 'json' : 'txt'}"`);
  if (json) return res.json(room.transcriptJSON());
  res.type('text/plain; charset=utf-8').send(room.transcriptText());
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, maxPayload: 25 * 1024 * 1024 });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  const code = url.searchParams.get('room') || 'demo';
  const role = url.searchParams.get('role');
  if (!PERSONAS[role]) return ws.close(1008, 'unknown role');
  if (!rooms.has(code)) rooms.set(code, new Room(code));
  const room = rooms.get(code);
  const ts = () => new Date().toISOString().slice(11, 19);
  console.log(ts(), `[${code}/${role}] websocket connected`, `via ${req.headers.host}`, `| ${String(req.headers['user-agent'] || '').slice(0, 120)}`);
  ws.on('close', (c, why) => console.log(ts(), `[${code}/${role}] websocket closed`, c, String(why || '')));
  room.join(role, ws);
  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    room.handle(role, msg).catch((e) => {
      console.error(e);
      room.send(role, { type: 'error', text: String(e.message || e) });
    });
  });
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
  ws.on('close', () => room.leave(role, ws));
});

// Keep-alive so tunnels and proxies do not drop idle connections.
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 20000);

server.listen(PORT, () => {
  console.log(`ContextGiver running on http://localhost:${PORT}  (${process.env.MOCK === '1' ? 'MOCK mode' : 'live mode'})`);
  console.log(`TURN relay: ${turnMode()}${turnMode() === 'none' ? ' (calls across strict networks fall back to clips; see .env.example)' : ''}`);
  console.log(`Open two tabs: http://localhost:${PORT}/?role=sifiso  and  http://localhost:${PORT}/?role=milosz`);
});
