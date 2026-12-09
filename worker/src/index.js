// Shavrock Live sync server (Cloudflare Worker + one Durable Object "room").
// Fans connect to /ws and receive the current song, lyric line and light-show mode.
// The control page sends changes. Two kinds of PIN unlock it:
//  - the ADMIN PIN (Cloudflare secret ADMIN_PIN; CONTROL_PIN also accepted), which never changes and can
//    create or cancel a temporary SHOW PIN;
//  - the SHOW PIN, a random 6-digit code for the crew that stops working 24 hours after it was made.
import { DurableObject } from 'cloudflare:workers';

const MODES = new Set(['lyrics', 'solo', 'flame', 'blackout']);
const DEFAULT = { song: null, line: -1, mode: 'lyrics', bpm: 120, beatAt: 0, updatedAt: 0 };
const SHOW_PIN_HOURS = 24;
const LOCK_AFTER = 25, LOCK_WINDOW = 10 * 60 * 1000; // too many wrong PINs -> show PINs paused for 10 min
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
    this.fails = [];
    this.showPin = null;
    ctx.blockConcurrencyWhile(async () => {
      this.state = { ...DEFAULT, ...((await ctx.storage.get('state')) || {}) };
      this.showPin = (await ctx.storage.get('showPin')) || null;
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

  same(a, b) {
    a = String(a || ''); b = String(b || '');
    if (!a || !b || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  liveShowPin() {
    const sp = this.showPin;
    return sp && sp.expires > Date.now() ? sp : null;
  }

  locked() {
    const t = Date.now();
    this.fails = this.fails.filter((x) => t - x < LOCK_WINDOW);
    return this.fails.length >= LOCK_AFTER;
  }

  // 'admin', 'crew' or null
  role(pin) {
    if (typeof pin !== 'string') return null;
    if (this.same(pin, this.env.ADMIN_PIN || this.env.CONTROL_PIN)) return 'admin';
    const sp = this.liveShowPin();
    if (sp && !this.locked() && this.same(pin, sp.pin)) return 'crew';
    return null;
  }

  showPinInfo() {
    const sp = this.liveShowPin();
    return sp ? { pin: sp.pin, expires: sp.expires } : null;
  }

  authReply(role) {
    const msg = { t: 'auth', ok: !!role, role };
    if (role === 'admin') msg.showPin = this.showPinInfo();
    if (role === 'crew') msg.expires = this.liveShowPin()?.expires || 0;
    return JSON.stringify(msg);
  }

  // After the show PIN changes, sign out crew phones that used the old one
  dropCrew() {
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a?.role === 'crew') { ws.serializeAttachment({ control: false }); try { ws.send(JSON.stringify({ t: 'auth', ok: false, reason: 'changed' })); } catch (e) {} }
    }
  }

  tellAdmins() {
    const data = JSON.stringify({ t: 'showpin', showPin: this.showPinInfo() });
    for (const ws of this.ctx.getWebSockets()) if (ws.deserializeAttachment()?.role === 'admin') { try { ws.send(data); } catch (e) {} }
  }

  async webSocketMessage(ws, raw) {
    let m;
    try { m = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)); } catch (e) { return; }
    if (m.t === 'ping') { ws.send(JSON.stringify({ t: 'pong', id: m.id, now: Date.now() })); return; }
    if (m.t === 'count') { if (ws.deserializeAttachment()?.control) ws.send(JSON.stringify({ t: 'count', n: this.ctx.getWebSockets().length })); return; }
    if (m.t === 'auth') {
      const role = this.role(m.pin);
      ws.serializeAttachment({ control: !!role, role });
      if (role) { ws.send(this.authReply(role)); this.sendCount(); return; }
      this.fails.push(Date.now());
      await new Promise((r) => setTimeout(r, 1500)); // slow down guessing
      const sp = this.showPin;
      const expired = sp && sp.expires <= Date.now() && this.same(m.pin, sp.pin);
      ws.send(JSON.stringify({ t: 'auth', ok: false, reason: expired ? 'expired' : this.locked() ? 'locked' : 'wrong' }));
      return;
    }
    if (m.t === 'showpin') {
      if (this.role(m.pin) !== 'admin') { ws.send(JSON.stringify({ t: 'auth', ok: false, reason: 'wrong' })); return; }
      if (m.action === 'new') {
        const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
        this.showPin = { pin: String(n).padStart(6, '0'), expires: Date.now() + SHOW_PIN_HOURS * 3600 * 1000 };
      } else if (m.action === 'clear') {
        this.showPin = null;
      }
      if (m.action === 'new' || m.action === 'clear') {
        await this.ctx.storage.put('showPin', this.showPin);
        this.fails = [];
        this.dropCrew();
        this.tellAdmins();
      } else ws.send(JSON.stringify({ t: 'showpin', showPin: this.showPinInfo() }));
      return;
    }
    if (m.t === 'set') {
      const role = this.role(m.pin);
      if (!ws.deserializeAttachment()?.control || !role) {
        ws.serializeAttachment({ control: false });
        const sp = this.showPin;
        ws.send(JSON.stringify({ t: 'auth', ok: false, reason: sp && sp.expires <= Date.now() && this.same(m.pin, sp.pin) ? 'expired' : 'wrong' }));
        return;
      }
      this.state = { ...this.state, ...clean(m.state || {}), updatedAt: Date.now() };
      await this.ctx.storage.put('state', this.state);
      this.broadcast({ t: 'state', state: this.state, now: Date.now() });
      this.sendCount();
    }
  }

  async webSocketClose(ws, code) { try { ws.close(code, 'bye'); } catch (e) {} }
  async webSocketError(ws) { try { ws.close(1011, 'error'); } catch (e) {} }
}
