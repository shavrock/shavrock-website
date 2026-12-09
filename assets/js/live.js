/* Shavrock Live Mode — lyrics that follow the band + phone light show */
(() => {
  const D = JSON.parse(document.getElementById('live-data').textContent);
  const $ = (id) => document.getElementById(id);
  const songs = Object.fromEntries(D.songs.map((s) => [s.slug, s]));
  const order = (D.setlist.length ? D.setlist : D.songs.filter((s) => s.stanzas.length).map((s) => s.slug)).filter((s) => songs[s]);
  const COLORS = ['#2f6bff', '#8b2cf5', '#ff2d4b', '#ff8a1f', '#ffffff', '#19c2c9'];

  let live = { song: null, line: -1, mode: 'lyrics', bpm: 120, beatAt: 0 };
  let viewing = order[0] || null;     // song shown on screen
  let following = true;               // follow the band's position
  let joined = false;                 // tapped "join the light show"
  let dismissedMode = null;           // fan closed the show for this mode
  let offset = 0;                     // server clock - local clock (ms)
  let connected = false;
  let followTimer = null;
  let wakeLock = null;

  const now = () => Date.now() + offset;

  /* ---------- setlist + lyrics ---------- */
  function renderSetlist() {
    const nav = $('setlist');
    nav.innerHTML = order.map((slug, i) => `<button type="button" data-slug="${slug}"><span>${i + 1}</span>${esc(songs[slug].title)}</button>`).join('');
    nav.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      viewing = b.dataset.slug;
      if (connected && live.song && viewing !== live.song) setFollowing(false);
      if (connected && viewing === live.song) setFollowing(true);
      renderSong();
    }));
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lineHtml = (l) => {
    const m = l.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
    return m && m[1] ? `${esc(m[1])} <span class="tr">${esc(m[2])}</span>` : esc(l);
  };

  function renderSong() {
    const main = $('lyrics');
    const s = songs[viewing];
    document.querySelectorAll('#setlist button').forEach((b) => {
      b.classList.toggle('on', b.dataset.slug === viewing);
      b.classList.toggle('playing', connected && b.dataset.slug === live.song);
    });
    if (!s) { main.innerHTML = '<p class="lv-empty">Pick a song from the setlist.</p>'; return; }
    let i = 0;
    main.innerHTML = `<h1 class="lv-title">${esc(s.title)}</h1>` + (s.stanzas.length
      ? s.stanzas.map((st) => `<p class="stanza">${st.map((l) => `<span class="ln" data-i="${i++}">${lineHtml(l)}</span>`).join('')}</p>`).join('')
      : '<p class="lv-empty">Lyrics coming soon.</p>') + '<div class="lv-pad"></div>';
    const sel = document.querySelector('#setlist button.on');
    if (sel) sel.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    if (s.slug === live.song) highlight(live.line, false); else window.scrollTo({ top: 0 });
  }

  function highlight(n, smooth = true) {
    const lines = document.querySelectorAll('#lyrics .ln');
    lines.forEach((el) => {
      const i = +el.dataset.i;
      el.classList.toggle('now', i === n);
      el.classList.toggle('done', i < n);
    });
    const cur = document.querySelector('#lyrics .ln.now');
    if (cur && following) cur.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
  }

  function setFollowing(v) {
    following = v;
    $('backLive').hidden = v || !connected || !live.song;
  }
  $('backLive').addEventListener('click', () => { viewing = live.song; setFollowing(true); renderSong(); });
  // If the fan scrolls on their own, stop auto-scrolling for a bit.
  ['wheel', 'touchmove'].forEach((ev) => window.addEventListener(ev, () => {
    if (!connected || !live.song || viewing !== live.song) return;
    setFollowing(false);
    clearTimeout(followTimer);
    followTimer = setTimeout(() => { if (viewing === live.song) { setFollowing(true); highlight(live.line); } }, 8000);
  }, { passive: true }));

  /* ---------- status ---------- */
  function setStatus(state, text) {
    const st = $('status');
    st.dataset.state = state;
    st.querySelector('span').textContent = text;
  }

  /* ---------- light show ---------- */
  const show = $('show'), flash = $('flash'), canvas = $('flame'), msg = $('showMsg');
  let raf = 0;

  function wantShow() { return ['solo', 'flame', 'blackout'].includes(live.mode) && connected; }
  function updateShow() {
    const want = wantShow();
    const visible = want && joined && dismissedMode !== live.mode;
    show.hidden = !visible;
    $('joinPrompt').hidden = !(want && !joined);
    show.dataset.mode = live.mode;
    document.body.classList.toggle('showing', visible);
    msg.textContent = live.mode === 'flame' ? 'Raise your flame 🔥' : live.mode === 'solo' ? '' : '';
    if (visible && !raf) raf = requestAnimationFrame(tick);
    if (!visible && raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  function tick(ts) {
    raf = requestAnimationFrame(tick);
    if (live.mode === 'solo') {
      canvas.style.display = 'none';
      const period = 60000 / (live.bpm || 120);
      const t = (now() - (live.beatAt || 0)) / period;
      const beat = Math.floor(t), phase = t - beat;
      const c = COLORS[((beat % 4) + 4) % 4];
      const bright = ((beat % 8) + 8) % 8 === 7 ? '#ffffff' : c;
      flash.style.background = bright;
      flash.style.opacity = Math.max(0.15, Math.exp(-phase * 3.5)).toFixed(3);
    } else if (live.mode === 'flame') {
      flash.style.opacity = 0;
      canvas.style.display = 'block';
      drawFlame(ts);
    } else {
      canvas.style.display = 'none';
      flash.style.opacity = 0;
    }
  }

  // Procedural flame
  const parts = [];
  function drawFlame(ts) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, 0, w, h);
    const size = Math.min(w, h * 0.6) * 0.32;
    const sway = Math.sin(ts / 800) * size * 0.18 + Math.sin(ts / 290) * size * 0.06;
    const baseX = w / 2, baseY = h * 0.74;
    for (let i = 0; i < 9; i++) {
      parts.push({ x: baseX + (Math.random() - 0.5) * size * 0.45, y: baseY + Math.random() * size * 0.1,
        vx: (Math.random() - 0.5) * 0.3, vy: -(2.2 + Math.random() * 2.6) * size / 100, life: 1, r: size * (0.2 + Math.random() * 0.16) });
    }
    g.globalCompositeOperation = 'lighter';
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      const rise = 1 - p.life;
      p.x += p.vx + (baseX + sway * rise * 2.2 - p.x) * 0.06; // pull toward a swaying center line → flame shape
      p.y += p.vy; p.life -= 0.022; p.r *= 0.972;
      if (p.life <= 0 || p.r < 1) { parts.splice(i, 1); continue; }
      const hue = 8 + 42 * p.life, light = 45 + 35 * p.life;
      const grd = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      grd.addColorStop(0, `hsla(${hue},100%,${light}%,${0.38 * p.life})`);
      grd.addColorStop(0.6, `hsla(${hue - 8},100%,${light - 15}%,${0.14 * p.life})`);
      grd.addColorStop(1, 'hsla(0,100%,30%,0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
    }
    // bright core + warm glow on the "candle"
    const core = g.createRadialGradient(baseX + sway * 0.3, baseY - size * 0.25, 0, baseX + sway * 0.3, baseY - size * 0.25, size * 0.35);
    core.addColorStop(0, 'rgba(255,250,220,0.55)'); core.addColorStop(1, 'rgba(255,200,80,0)');
    g.fillStyle = core; g.fillRect(0, 0, w, h);
    const glow = g.createRadialGradient(baseX, baseY, 0, baseX, baseY, size * 2.2);
    glow.addColorStop(0, 'rgba(255,120,30,0.22)'); glow.addColorStop(1, 'rgba(255,40,0,0)');
    g.fillStyle = glow; g.fillRect(0, 0, w, h);
  }

  async function join() {
    joined = true; dismissedMode = null;
    try { await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch (e) {}
    keepAwake();
    $('joinBtn').classList.add('on');
    updateShow();
  }
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (joined || connected)) keepAwake(); });
  $('joinBtn').addEventListener('click', () => {
    if (joined && !wantShow()) { joined = false; $('joinBtn').classList.remove('on'); updateShow(); return; }
    join();
  });
  $('joinPromptBtn').addEventListener('click', join);
  $('exitShow').addEventListener('click', () => { dismissedMode = live.mode; updateShow(); });
  show.addEventListener('dblclick', () => { dismissedMode = live.mode; updateShow(); });

  /* ---------- intro ---------- */
  const seen = (() => { try { return localStorage.getItem('shav-live-intro'); } catch (e) { return 1; } })();
  if (!seen) $('intro').hidden = false;
  const closeIntro = () => { $('intro').hidden = true; try { localStorage.setItem('shav-live-intro', '1'); } catch (e) {} };
  $('introGo').addEventListener('click', () => { closeIntro(); join(); });
  $('introLyrics').addEventListener('click', closeIntro);

  /* ---------- live connection ---------- */
  function apply(state) {
    const prevSong = live.song, prevMode = live.mode;
    live = { ...live, ...state };
    if (live.mode !== prevMode) dismissedMode = null;
    if (live.song && songs[live.song]) {
      if (live.song !== prevSong) { if (following || !prevSong) { viewing = live.song; setFollowing(true); } renderSong(); }
      else if (viewing === live.song) highlight(live.line);
    }
    setFollowing(following);
    document.querySelectorAll('#setlist button').forEach((b) => b.classList.toggle('playing', b.dataset.slug === live.song));
    document.body.classList.toggle('has-live', connected && !!live.song);
    updateShow();
  }

  function connect() {
    if (!D.server) return;
    const url = D.server.replace(/^http/, 'ws') + '/ws';
    let ws, pings = {}, best = Infinity, retry = 1000, syncTimer;
    const open = () => {
      setStatus('wait', 'Connecting…');
      try { ws = new WebSocket(url); } catch (e) { return later(); }
      ws.onopen = () => {
        retry = 1000; connected = true; setStatus('live', 'Live');
        best = Infinity;
        let n = 0; const ping = () => { if (ws.readyState !== 1) return; const id = Math.random().toString(36).slice(2); pings[id] = Date.now(); ws.send(JSON.stringify({ t: 'ping', id })); if (++n < 5) setTimeout(ping, 400); };
        ping();
        clearInterval(syncTimer); syncTimer = setInterval(() => { n = 4; ping(); }, 60000);
        keepAwake();
      };
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.t === 'pong' && pings[m.id]) {
          const t1 = Date.now(), rtt = t1 - pings[m.id]; delete pings[m.id];
          if (rtt < best) { best = rtt; offset = m.now + rtt / 2 - t1; }
        } else if (m.t === 'state' && m.state) apply(m.state);
      };
      ws.onclose = () => { connected = false; document.body.classList.remove('has-live'); clearInterval(syncTimer); setStatus('off', 'Reconnecting…'); setFollowing(true); updateShow(); later(); };
      ws.onerror = () => { try { ws.close(); } catch (e) {} };
    };
    const later = () => { setTimeout(open, retry); retry = Math.min(retry * 2, 15000); };
    open();
  }

  renderSetlist();
  renderSong();
  if (D.server) connect(); else setStatus('off', 'Lyrics');
})();
