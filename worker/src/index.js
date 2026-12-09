// Shavrock Live sync server (Cloudflare Worker + one Durable Object "room").
// Fans connect to /ws and receive the current song, lyric line and light-show mode.
// The band's control page sends changes, protected by the CONTROL_PIN secret.
import { DurableObject } from 'cloudflare:workers';

const MODES = new Set(['lyrics', 'solo', 'flame', 'blackout']);
const DEFAULT = { song: null, line: -1, mode: 'lyrics', bpm: 120, beatAt: 0, updatedAt: 0 };
const cors = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/' ) return new Response('Shavrock Live is running 🤘', { headers: cors });
    if (url.pathname !== '/ws' && url.pathname !== '/state') return new Response('Not found', { status: 404, headers: cors });
    const room = env.ROOM.get(env.ROOM.idFromName('main'));
    return room.fetch(req);
  },
};

function clean(s) {
  const out = {};
  if (typeof s.song === 'string' || s.song === null) out.song = s.song ? String(s.song).slice(0, 80) : null;
  if (Number.isFinite(s.line)) out.line = Math.max(-1, Math.min(2000, Math.floor(s.line)));
  if (MODES.has(s.mode)) out.mode = s.mode;
  if (Number.isFinite(s.bpm)) out.bpm = Math.max(40, Math.min(240, Math.round(s.bpm)));
  if (Number.isFinite(s.beatAt)) out.beatAt = Math.floor(s.beatAt);
  return out;
}

export class LiveRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.state = { ...DEFAULT };
    this.fails = new Map();
    ctx.blockConcurrencyWhile(async () => {
      this.state = { ...DEFAULT, ...((await ctx.storage.get('state')) || {}) };
    });
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/state') return Response.json({ state: this.state, now: Date.now(), listeners: this.ctx.getWebSockets().length }, { headers: cors });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426, headers: cors });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ control: false });
    server.send(JSON.stringify({ t: 'state', state: this.state, now: Date.now() }));
    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(msg) {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(data); } catch (e) {} }
  }

  sendCount() {
    const n = this.ctx.getWebSockets().length;
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.deserializeAttachment()?.control) { try { ws.send(JSON.stringify({ t: 'count', n })); } catch (e) {} }
    }
  }

  pinOk(pin) {
    const real = String(this.env.CONTROL_PIN || '');
    if (!real || typeof pin !== 'string' || pin.length !== real.length) return false;
    let diff = 0;
    for (let i = 0; i < real.length; i++) diff |= real.charCodeAt(i) ^ pin.charCodeAt(i);
    return diff === 0;
  }

  async webSocketMessage(ws, raw) {
    let m;
    try { m = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)); } catch (e) { return; }
    if (m.t === 'ping') { ws.send(JSON.stringify({ t: 'pong', id: m.id, now: Date.now() })); return; }
    if (m.t === 'count') { if (ws.deserializeAttachment()?.control) ws.send(JSON.stringify({ t: 'count', n: this.ctx.getWebSockets().length })); return; }
    if (m.t === 'auth') {
      const ok = this.pinOk(m.pin);
      ws.serializeAttachment({ control: ok });
      ws.send(JSON.stringify({ t: 'auth', ok }));
      if (ok) this.sendCount();
      else { await new Promise((r) => setTimeout(r, 1500)); } // slow down guessing
      return;
    }
    if (m.t === 'set') {
      if (!ws.deserializeAttachment()?.control || !this.pinOk(m.pin)) { ws.send(JSON.stringify({ t: 'auth', ok: false })); return; }
      this.state = { ...this.state, ...clean(m.state || {}), updatedAt: Date.now() };
      await this.ctx.storage.put('state', this.state);
      this.broadcast({ t: 'state', state: this.state, now: Date.now() });
      this.sendCount();
    }
  }

  async webSocketClose(ws, code) { try { ws.close(code, 'bye'); } catch (e) {} }
  async webSocketError(ws) { try { ws.close(1011, 'error'); } catch (e) {} }
}
