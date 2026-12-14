// Shavrock Live sync server (Cloudflare Worker + one Durable Object "room").
// Fans connect to /ws and receive the current song, lyric line and light-show mode.
// The control page sends changes. Two kinds of PIN unlock it:
//  - the ADMIN PIN (Cloudflare secret ADMIN_PIN; CONTROL_PIN also accepted), which never changes and can
//    create or cancel a temporary SHOW PIN;
//  - the SHOW PIN, a random 6-digit code for the crew that stops working 24 hours after it was made.
import { DurableObject } from 'cloudflare:workers';

const MODES = new Set(['lyrics', 'solo', 'flame', 'blackout']);
const FLASH = new Set(['classic', 'strobe', 'sparkle', 'pulse', 'wash']);
const SLOW = new Set(['flame', 'candle', 'bigflame', 'white']);
const DEFAULT = { song: null, line: -1, mode: 'lyrics', flash: 'classic', slow: 'flame', bpm: 120, beatAt: 0, setlist: [], encores: [], hidden: [], revealed: [], showId: null, stage: 'off', follow: 'manual', fanLights: true, liveAt: 0, updatedAt: 0 };
const STAGES = new Set(['off', 'lobby', 'live', 'ended']);
const FOLLOW = new Set(['auto', 'manual', 'off']);
const LIVE_MAX_HOURS = 12; // a show left on by mistake switches itself off
const SHOW_PIN_HOURS = 24;
const LOCK_AFTER = 25, LOCK_WINDOW = 10 * 60 * 1000; // too many wrong PINs -> show PINs paused for 10 min
const cors = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/' ) return new Response('Shavrock Live is running 🤘', { headers: cors });
    if (url.pathname === '/hit' || url.pathname === '/stats') {
      if (req.method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' } });
      if (req.method !== 'POST') return new Response('POST only', { status: 405, headers: cors });
      return env.ROOM.get(env.ROOM.idFromName('stats')).fetch(req);
    }
    if (url.pathname !== '/ws' && url.pathname !== '/state') return new Response('Not found', { status: 404, headers: cors });
    const room = env.ROOM.get(env.ROOM.idFromName('main'));
    return room.fetch(req);
  },
};

// v: opened the live page · att: was there during a show (lobby or live) · ly: followed the lyrics during the show
// ls: had the band's light show on their screen · own: lit up their own phone · lo: chose lyrics only (flashing lights)
// back: came back to the live page on a later day, after being at a show, and read lyrics
const LIVE_KEYS = new Set(['v', 'att', 'ly', 'ls', 'own', 'lo', 'back']);

function clean(s, admin) {
  const out = {};
  if (FLASH.has(s.flash)) out.flash = s.flash;
  if (SLOW.has(s.slow)) out.slow = s.slow;
  // Only the admin PIN may change tonight's setlist ([] = use the website's setlist)
  // Extra / encore songs added during the show: show PIN or admin PIN
  if (Array.isArray(s.encores)) out.encores = [...new Set(s.encores.filter((x) => typeof x === 'string' && x).map((x) => x.slice(0, 80)))].slice(0, 20);
  const slugs = (a, n) => [...new Set(a.filter((x) => typeof x === 'string' && x).map((x) => x.slice(0, 80)))].slice(0, n);
  // Surprise songs: the admin marks them hidden; any controller reveals one by tapping it
  if (admin && Array.isArray(s.hidden)) out.hidden = slugs(s.hidden, 80);
  if (Array.isArray(s.revealed)) out.revealed = slugs(s.revealed, 80);
  // Show stages: off -> lobby (doors open) -> live -> ended (thank-you + feedback). Show PIN or admin PIN.
  if (STAGES.has(s.stage)) out.stage = s.stage;
  if (FOLLOW.has(s.follow)) out.follow = s.follow;
  if (typeof s.fanLights === 'boolean') out.fanLights = s.fanLights;   // fans' own light buttons shown / hidden
  if (admin && (s.showId === null || typeof s.showId === 'string')) out.showId = s.showId ? s.showId.slice(0, 40) : null;
  if (admin && Array.isArray(s.setlist)) out.setlist = s.setlist.filter((x) => typeof x === 'string' && x).slice(0, 60).map((x) => x.slice(0, 80));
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
    this.shows = [];
    ctx.blockConcurrencyWhile(async () => {
      this.shows = (await ctx.storage.get('shows')) || [];
      this.state = { ...DEFAULT, ...((await ctx.storage.get('state')) || {}) };
      this.showPin = (await ctx.storage.get('showPin')) || null;
    });
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/hit') return this.hit(req);
    if (url.pathname === '/stats') return this.stats(req);
    if (url.pathname === '/state') return Response.json({ state: this.publicState(), now: Date.now(), listeners: this.ctx.getWebSockets().length }, { headers: cors });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426, headers: cors });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ control: false });
    server.send(JSON.stringify({ t: 'state', state: this.publicState(), now: Date.now() }));
    return new Response(null, { status: 101, webSocket: client });
  }

  /* ---------- visitor counter (no cookies, no IP addresses stored) ---------- */
  dayKey(t = Date.now()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  }

  async hit(req) {
    const ok = new Response(null, { status: 204, headers: cors });
    const origin = req.headers.get('Origin') || '';
    const site = String(this.env.SITE_ORIGINS || 'https://shavrock.com,https://www.shavrock.com,https://shavrock.github.io').split(',');
    if (origin && !site.includes(origin)) return ok;
    let m; try { m = JSON.parse(await req.text()); } catch (e) { return ok; }
    const ua = req.headers.get('User-Agent') || '';
    if (/bot|crawl|spider|slurp|preview|headless|lighthouse/i.test(ua)) return ok;
    const page = String(m.p || '/').replace(/[?#].*$/, '').slice(0, 120) || '/';
    let ref = '';
    try { const r = new URL(String(m.r || '')); if (!site.includes(r.origin)) ref = r.hostname.replace(/^www\./, '').slice(0, 80); } catch (e) {}
    const key = 'd:' + this.dayKey();
    // Live page features: each phone reports each one at most once a day (the phone remembers what it already sent)
    if (m.e === 'live') {
      const k = String(m.k || '');
      if (!LIVE_KEYS.has(k)) return ok;
      const d = (await this.ctx.storage.get(key)) || { v: 0, u: 0, p: {}, r: {} };
      d.l = d.l || {}; d.l[k] = (d.l[k] || 0) + 1;
      const tot = (await this.ctx.storage.get('total')) || { v: 0, u: 0, since: this.dayKey() };
      tot.l = tot.l || {}; tot.l[k] = (tot.l[k] || 0) + 1;
      await this.ctx.storage.put({ [key]: d, total: tot });
      return ok;
    }
    const isNew = !!m.n;
    const d = (await this.ctx.storage.get(key)) || { v: 0, u: 0, p: {}, r: {} };
    d.v++; if (isNew) d.u++;
    if (d.p[page] || Object.keys(d.p).length < 300) d.p[page] = (d.p[page] || 0) + 1;
    if (ref && isNew && (d.r[ref] || Object.keys(d.r).length < 150)) d.r[ref] = (d.r[ref] || 0) + 1;
    const tot = (await this.ctx.storage.get('total')) || { v: 0, u: 0, since: this.dayKey() };
    tot.v++; if (isNew) tot.u++;
    await this.ctx.storage.put({ [key]: d, total: tot });
    return ok;
  }

  async stats(req) {
    let m = {}; try { m = JSON.parse(await req.text()); } catch (e) {}
    if (this.locked() || !this.same(m.pin, this.env.ADMIN_PIN || this.env.CONTROL_PIN)) {
      this.fails.push(Date.now());
      await new Promise((r) => setTimeout(r, 1500));
      return Response.json({ ok: false }, { status: 403, headers: cors });
    }
    const days = [];
    const t = Date.now();
    for (let i = 89; i >= 0; i--) days.push(this.dayKey(t - i * 86400000));
    const uniq = [...new Set(days)];
    const got = await this.ctx.storage.get(uniq.map((d) => 'd:' + d));
    const rows = uniq.map((d) => { const x = got.get('d:' + d) || { v: 0, u: 0, p: {}, r: {} }; return { day: d, views: x.v, visitors: x.u, pages: x.p, refs: x.r, live: x.l || {} }; });
    const total = (await this.ctx.storage.get('total')) || { v: 0, u: 0, since: null };
    return Response.json({ ok: true, today: this.dayKey(), rows, total }, { headers: cors });
  }

  // Fans only get the show once it is live; controllers always get everything
  publicState() {
    const st = this.state, x = this.shows.find((y) => y.id === st.showId);
    const show = x ? { showName: x.name, showDate: x.date } : {};
    if (st.stage === 'live') return { ...st, ...show, live: true };
    return { stage: st.stage || 'off', ...(st.stage === 'off' ? {} : show), updatedAt: st.updatedAt };
  }

  sendState() {
    const now = Date.now();
    const full = JSON.stringify({ t: 'state', state: this.state, now });
    const pub = JSON.stringify({ t: 'state', state: this.publicState(), now });
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(ws.deserializeAttachment()?.control ? full : pub); } catch (e) {} }
  }

  async alarm() {
    // a lobby, show or thank-you screen left on by mistake switches itself off
    if (this.state.stage !== 'off' && Date.now() - (this.state.liveAt || 0) >= LIVE_MAX_HOURS * 3600 * 1000 - 60000) {
      this.state = { ...this.state, stage: 'off', mode: 'lyrics', updatedAt: Date.now() };
      await this.ctx.storage.put('state', this.state);
      this.sendState();
    }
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

  tellAdminsShows() {
    const data = JSON.stringify({ t: 'shows', shows: this.shows });
    for (const w of this.ctx.getWebSockets()) if (w.deserializeAttachment()?.role === 'admin') { try { w.send(data); } catch (e) {} }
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
      if (role) { ws.send(this.authReply(role)); ws.send(JSON.stringify({ t: 'state', state: this.state, now: Date.now() })); this.sendCount(); return; }
      this.fails.push(Date.now());
      await new Promise((r) => setTimeout(r, 1500)); // slow down guessing
      const sp = this.showPin;
      const expired = sp && sp.expires <= Date.now() && this.same(m.pin, sp.pin);
      ws.send(JSON.stringify({ t: 'auth', ok: false, reason: expired ? 'expired' : this.locked() ? 'locked' : 'wrong' }));
      return;
    }
    if (m.t === 'feedback') {
      // fans' comments after the show, saved under tonight's show
      const st = this.state, a = ws.deserializeAttachment() || {};
      if (!['live', 'ended'].includes(st.stage) || !st.showId || a.fb) { ws.send(JSON.stringify({ t: 'feedback', ok: false })); return; }
      const key = 'fb:' + st.showId;
      const list = (await this.ctx.storage.get(key)) || [];
      if (list.length < 3000) {
        const rating = Math.max(0, Math.min(5, Math.round(+m.rating || 0)));
        const text = String(m.text || '').trim().slice(0, 1200), name = String(m.name || '').trim().slice(0, 80);
        if (rating || text) {
          list.push({ rating, text, name, at: Date.now() });
          await this.ctx.storage.put(key, list);
          const x = this.shows.find((y) => y.id === st.showId); if (x) { x.fb = list.length; await this.ctx.storage.put('shows', this.shows); }
        }
      }
      ws.serializeAttachment({ ...a, fb: true });
      ws.send(JSON.stringify({ t: 'feedback', ok: true }));
      this.tellAdminsShows();
      return;
    }
    if (m.t === 'profile') {
      // Learned song timing. Two kinds of runs:
      //  - manual: line gaps recorded while a controller taps lines (times from the first line)
      //  - teach: from the admin Teach page, times from the very start of the song (intro included)
      //    plus a compact recording of what the song sounds like, used to hear when it starts.
      const role = this.role(m.pin); if (!role) return;
      const slug = String(m.slug || '').slice(0, 80);
      const key = 'prof:' + slug;
      const nums = (a) => (Array.isArray(a) ? a : []).slice(0, 400).map((x) => (x == null || x === '' ? null : Math.max(0, Math.round(+x || 0))));
      if (m.action === 'save' && slug && Array.isArray(m.offsets) && m.offsets.length > 2) {
        const p = (await this.ctx.storage.get(key)) || { runs: [] };
        p.runs = [nums(m.offsets), ...(p.runs || [])].slice(0, 3); p.updatedAt = Date.now();
        await this.ctx.storage.put(key, p);
      }
      if (m.action === 'teach' && role === 'admin' && slug && Array.isArray(m.offsets) && m.offsets.filter((x) => x != null).length >= 2) {
        const p = (await this.ctx.storage.get(key)) || { runs: [] };
        const feat = typeof m.feat === 'string' && /^[0-9]*$/.test(m.feat) ? m.feat.slice(0, 13 * 5 * 60 * 12) : '';
        p.teach = [{ offs: nums(m.offsets), feat, at: Date.now() }, ...(p.teach || [])].slice(0, 4); p.updatedAt = Date.now();
        await this.ctx.storage.put(key, p);
      }
      if (m.action === 'forget' && role === 'admin' && slug) await this.ctx.storage.delete(key);
      if (m.action === 'clear' && slug && role === 'admin') await this.ctx.storage.delete(key);
      if (m.action === 'sound' && slug) {
        const p = (await this.ctx.storage.get(key)) || {};
        const t = (p.teach || []).find((r) => r.feat);
        ws.send(JSON.stringify({ t: 'profile-sound', slug, feat: t ? t.feat : '' }));
        return;
      }
      const median = (rows, i) => { const v = rows.map((r) => r[i]).filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
      const all = await this.ctx.storage.list({ prefix: 'prof:' });
      const out = {};
      for (const [k, p] of all) {
        const teach = (p.teach || []).map((r) => r.offs), runs = p.runs || [];
        if (teach.length) {
          const n = Math.max(...teach.map((r) => r.length));
          out[k.slice(5)] = { start: true, taught: teach.length, runs: runs.length, sound: (p.teach || []).some((r) => r.feat), offsets: Array.from({ length: n }, (_, i) => median(teach, i)) };
        } else if (runs.length) {
          const n = Math.max(...runs.map((r) => r.length));
          out[k.slice(5)] = { start: false, taught: 0, runs: runs.length, offsets: Array.from({ length: n }, (_, i) => median(runs, i)) };
        }
      }
      ws.send(JSON.stringify({ t: 'profiles', profiles: out }));
      return;
    }
    if (m.t === 'shows') {
      // Saved setlists for every show (admin PIN only)
      if (this.role(m.pin) !== 'admin') { ws.send(JSON.stringify({ t: 'auth', ok: false, reason: 'wrong' })); return; }
      const txt = (x, n) => String(x || '').trim().slice(0, n);
      const songsOf = (a) => (Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && x).slice(0, 80).map((x) => x.slice(0, 80));
      const t = Date.now();
      let changed = false;
      if (m.action === 'save') {
        const id = t.toString(36) + Math.random().toString(36).slice(2, 6);
        this.shows.unshift({ id, name: txt(m.name, 100) || 'Show', date: txt(m.date, 10), songs: songsOf(m.songs), hidden: songsOf(m.hidden), savedAt: t, updatedAt: t });
        this.shows = this.shows.slice(0, 300);
        this.state = { ...this.state, showId: id, updatedAt: t };
        changed = true;
      } else if (m.action === 'update') {
        const x = this.shows.find((y) => y.id === m.id);
        if (x) { if (m.name != null) x.name = txt(m.name, 100) || x.name; if (m.date != null) x.date = txt(m.date, 10); if (m.songs) x.songs = songsOf(m.songs); if (m.hidden) x.hidden = songsOf(m.hidden); x.updatedAt = t; changed = true; }
      } else if (m.action === 'feedback') {
        ws.send(JSON.stringify({ t: 'feedback-list', id: m.id, items: (await this.ctx.storage.get('fb:' + m.id)) || [] }));
        return;
      } else if (m.action === 'delete') {
        this.shows = this.shows.filter((y) => y.id !== m.id);
        await this.ctx.storage.delete('fb:' + m.id);
        if (this.state.showId === m.id) this.state = { ...this.state, showId: null, updatedAt: t };
        changed = true;
      }
      if (changed) {
        this.shows.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.savedAt - a.savedAt);
        await this.ctx.storage.put({ shows: this.shows, state: this.state });
        this.sendState();
      }
      const data = JSON.stringify({ t: 'shows', shows: this.shows });
      for (const w of this.ctx.getWebSockets()) if (w.deserializeAttachment()?.role === 'admin') { try { w.send(data); } catch (e) {} }
      return;
    }
    if (m.t === 'showpin') {
      if (this.role(m.pin) !== 'admin') { ws.send(JSON.stringify({ t: 'auth', ok: false, reason: 'wrong' })); return; }
      if (m.action === 'new') {
        const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
        this.showPin = { pin: String(n).padStart(6, '0'), expires: Date.now() + SHOW_PIN_HOURS * 3600 * 1000 };
        // a new show starts with no extra songs and every surprise song hidden again
        this.state = { ...this.state, encores: [], revealed: [], updatedAt: Date.now() };
        await this.ctx.storage.put('state', this.state);
        this.sendState();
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
      const was = this.state.stage || 'off';
      this.state = { ...this.state, ...clean(m.state || {}, role === 'admin'), updatedAt: Date.now() };
      const now = this.state.stage || 'off';
      if (now !== was) {
        const meta = m.show || {};
        const txt = (x, n) => String(x || '').trim().slice(0, n);
        const songsOf = (a) => (Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && x).slice(0, 80).map((x) => x.slice(0, 80));
        if (now === 'lobby' && was === 'off') {
          // opening the doors starts a show record (place + date) that the setlist and feedback are saved under
          const cur = this.shows.find((y) => y.id === this.state.showId);
          if (!cur || cur.date !== txt(meta.date, 10)) {
            const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            this.shows.unshift({ id, name: txt(meta.name, 100) || 'Show', date: txt(meta.date, 10), songs: songsOf(meta.songs), hidden: songsOf(meta.hidden), fb: 0, savedAt: Date.now(), updatedAt: Date.now() });
            this.state.showId = id;
          }
        }
        if (now === 'ended') {
          // keep a record of what was actually played tonight
          const cur = this.shows.find((y) => y.id === this.state.showId);
          if (cur && Array.isArray(meta.songs) && meta.songs.length) { cur.played = songsOf(meta.songs); cur.updatedAt = Date.now(); }
          this.state.mode = 'lyrics';
        }
        if (now === 'off') this.state.mode = 'lyrics';
        this.state.liveAt = Date.now();
        if (now === 'off') await this.ctx.storage.deleteAlarm(); else await this.ctx.storage.setAlarm(Date.now() + LIVE_MAX_HOURS * 3600 * 1000);
        await this.ctx.storage.put('shows', this.shows);
        this.tellAdminsShows();
      }
      await this.ctx.storage.put('state', this.state);
      this.sendState();
      this.sendCount();
    }
  }

  async webSocketClose(ws, code) { try { ws.close(code, 'bye'); } catch (e) {} }
  async webSocketError(ws) { try { ws.close(1011, 'error'); } catch (e) {} }
}
