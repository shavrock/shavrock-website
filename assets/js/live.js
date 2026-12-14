/* Shavrock Live Mode — lyrics that follow the band + phone light show */
(() => {
  const D = JSON.parse(document.getElementById('live-data').textContent);
  const $ = (id) => document.getElementById(id);
  const songs = Object.fromEntries(D.songs.map((s) => [s.slug, s]));
  const siteOrder = (D.setlist.length ? D.setlist : D.songs.filter((s) => s.stanzas.length).map((s) => s.slug)).filter((s) => songs[s]);
  let order = siteOrder.filter((x) => !(D.hidden || []).includes(x));
  const COLORS = ['#2f6bff', '#8b2cf5', '#ff2d4b', '#ff8a1f', '#ffffff', '#19c2c9'];

  let live = { song: null, line: -1, mode: 'lyrics', flash: 'classic', slow: 'flame', bpm: 120, beatAt: 0, setlist: [], encores: [], hidden: [], revealed: [] };
  let viewing = order[0] || null;     // song shown on screen
  let following = true;               // follow the band's position
  let joined = false;                 // tapped "join the light show"
  let dismissedMode = null;           // fan closed the show for this mode
  let offset = 0;                     // server clock - local clock (ms)
  let connected = false;
  let followTimer = null;
  let autoScroll = (() => { try { return localStorage.getItem('shav-autoscroll') !== 'off'; } catch (e) { return true; } })();   // fan's own choice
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
    main.innerHTML = `<h1 class="lv-title">${esc(s.title)}</h1>` + (s.artist ? `<p class="lv-artist">${esc(s.artist)}</p>` : '') + (s.stanzas.length
      ? s.stanzas.map((st) => `<p class="stanza">${st.map((l) => `<span class="ln" dir="auto" data-i="${i++}">${lineHtml(l)}</span>`).join('')}</p>`).join('')
      : (s.artist ? '<p class="lv-empty">Sing along! 🎤<br><small>Lyrics aren’t shown for this cover song.</small></p>' : '<p class="lv-empty">Lyrics coming soon.</p>')) + '<div class="lv-pad"></div>';
    const sel = document.querySelector('#setlist button.on');
    if (sel) sel.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    window.scrollTo({ top: 0 });                    // a new song always starts at the top
    if (s.slug === live.song) highlight(live.line, false);
  }

  function highlight(n, smooth = true) {
    if (live.follow === 'off') n = -1, smooth = null;           // band set "off": everyone scrolls on their own
    const lines = document.querySelectorAll('#lyrics .ln');
    lines.forEach((el) => {
      const i = +el.dataset.i;
      el.classList.toggle('now', i === n);
      el.classList.toggle('done', i < n);
    });
    const cur = document.querySelector('#lyrics .ln.now');
    if (cur && following && autoScroll) cur.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
    else if (n < 0 && following && autoScroll && live.follow !== 'off') window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });   // back at the start of the song
  }

  function setFollowing(v) {
    following = v;
    $('backLive').hidden = v || !connected || !live.song;
  }
  $('backLive').addEventListener('click', () => { viewing = live.song; setFollowing(true); renderSong(); });
  // Auto-scroll on/off: the fan's own setting, remembered on this phone. Lines still light up when it's off.
  function drawAuto() {
    const b = $('autoBtn');
    b.classList.toggle('on', autoScroll); b.setAttribute('aria-pressed', autoScroll ? 'true' : 'false');
    b.textContent = autoScroll ? 'Auto-scroll on' : 'Auto-scroll off';
  }
  $('autoBtn').addEventListener('click', () => {
    autoScroll = !autoScroll;
    try { localStorage.setItem('shav-autoscroll', autoScroll ? 'on' : 'off'); } catch (e) {}
    drawAuto();
    if (autoScroll && connected && live.song) { clearTimeout(followTimer); if (viewing !== live.song) { viewing = live.song; renderSong(); } setFollowing(true); highlight(live.line); }
  });
  drawAuto();
  // If the fan scrolls on their own, stop auto-scrolling for a bit.
  ['wheel', 'touchmove'].forEach((ev) => window.addEventListener(ev, () => {
    if (!connected || !live.song || viewing !== live.song || !autoScroll) return;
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

  // Phones set to "lyrics only" (flashing-lights warning) never show the light show
  let noLights = (() => { try { return localStorage.getItem('shav-no-lights') === '1'; } catch (e) { return false; } })();
  function setNoLights(v) {
    noLights = !!v; if (noLights) window.__liveMark?.('lo');
    try { v ? localStorage.setItem('shav-no-lights', '1') : localStorage.removeItem('shav-no-lights'); } catch (e) {}
    if (noLights) { joined = false; $('joinBtn').classList.remove('on'); }
    $('noLights').checked = noLights;
    document.body.classList.toggle('no-lights', noLights);
    updateShow();
  }
  // The fan's own slow-song look ('' = whatever the band picked), remembered on this phone
  const LOOKS = [['flame', '🔥 Flame'], ['candle', '🕯️ Candle'], ['bigflame', '🔥 Big flame'], ['white', '⚪ White light']];
  // The fan's own change of look. It lasts only until the band picks something new (a new look, or the
  // light show starting/stopping); then the band's choice takes over again.
  let mySlow = '';
  try { localStorage.removeItem('shav-slow'); } catch (e) {}
  let selfLook = null;                 // fan lit up their own phone (a calm look, never flashing)
  const fanLightsOn = () => live.fanLights !== false;
  const slowLook = () => mySlow || live.slow;
  function drawMyFlame() {
    const on = selfLook || mySlow;
    $('myFlameOpts').innerHTML = LOOKS.map(([k, t]) => `<button type="button" data-look="${k}" class="${k === on ? 'on' : ''}" aria-pressed="${k === on}">${t}</button>`).join('');
    $('lookBtn').textContent = (LOOKS.find(([k]) => k === slowLook()) || LOOKS[0])[1] + ' ▸';
  }
  function setMySlow(k) {
    mySlow = k;
    lastMsgKey = ''; drawMyFlame(); updateShow();
  }
  // Tapping a look lights the phone up right away, and it's also this phone's look for the band's slow songs
  $('myFlameOpts').addEventListener('click', (e) => {
    const b = e.target.closest('[data-look]'); if (!b) return;
    if (b.dataset.look) { selfLook = b.dataset.look; window.__liveMark?.('own'); }
    setMySlow(b.dataset.look);
  });
  $('lookBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    const i = LOOKS.findIndex(([k]) => k === slowLook()); const k = LOOKS[(i + 1) % LOOKS.length][0];
    if (selfLook && !bandVis) selfLook = k;
    setMySlow(k);
  });
  // keep the "Light up" bar just under the setlist while scrolling
  const placeBar = () => document.documentElement.style.setProperty('--slh', $('setlist').offsetHeight + 'px');
  window.addEventListener('resize', placeBar); setTimeout(placeBar, 50);

  // Heads-up before the light show takes over the screen, so nobody is surprised
  let armed = false, headsTimer = 0, headsN = 0, bandVis = false, curMode = 'lyrics', curLook = 'flame';
  function startHeads() {
    if (headsTimer) return;
    const flame = live.mode === 'flame';
    $('headsIcon').textContent = flame ? (slowLook() === 'candle' ? '🕯️' : '🔥') : '⚡';
    $('headsTitle').textContent = flame ? 'Slow song light coming up' : live.mode === 'blackout' ? 'Lights going dark' : 'Light show starting';
    $('headsSub').textContent = flame ? 'Get ready to raise your flame' : 'Hold your phone up high';
    $('heads').classList.toggle('calm', flame || live.mode === 'blackout');
    headsN = 3; $('headsN').textContent = headsN; $('heads').hidden = false;
    try { navigator.vibrate?.([120, 80, 120]); } catch (e) {}
    headsTimer = setInterval(() => {
      headsN--; if (headsN > 0) { $('headsN').textContent = headsN; return; }
      endHeads(); armed = true; updateShow();
    }, 1000);
  }
  function endHeads() { clearInterval(headsTimer); headsTimer = 0; $('heads').hidden = true; }
  $('headsGo').addEventListener('click', () => { endHeads(); armed = true; updateShow(); });
  $('headsNo').addEventListener('click', () => { endHeads(); dismissedMode = live.mode; updateShow(); });
  function wantShow() { return !noLights && live.stage === 'live' && ['solo', 'flame', 'blackout'].includes(live.mode) && connected; }
  let lastMsgKey = '', msgTimer = 0;
  function updateShow() {
    const want = wantShow();
    const ready = want && joined && dismissedMode !== live.mode;
    if (!want) armed = false;                       // next time the band starts it, give the heads-up again
    if (ready && !armed) startHeads(); else if (!ready && headsTimer) endHeads();
    bandVis = ready && armed;
    if (!fanLightsOn() || noLights || bandVis) selfLook = null;   // when the band's light show takes over, the fan's own light ends
    const own = !bandVis && !!selfLook && !headsTimer;
    const visible = bandVis || own;
    curMode = bandVis ? live.mode : own ? 'flame' : live.mode;
    curLook = bandVis ? slowLook() : (selfLook || slowLook());
    document.body.classList.toggle('fan-lights-off', !fanLightsOn());
    $('lookBtn').hidden = curMode !== 'flame';
    show.hidden = !visible;
    $('joinPrompt').hidden = !(want && !joined);
    show.dataset.mode = curMode;
    document.body.classList.toggle('showing', visible);
    msg.textContent = curMode === 'flame' ? ({ flame: 'Raise your flame 🔥', bigflame: 'Raise your flame 🔥', candle: 'Raise your candle 🕯️', white: '' }[curLook] ?? '') : '';
    // the "raise your flame" text shows for a few seconds when the look starts, then fades away
    const msgKey = visible ? curMode + '|' + curLook : '';
    if (msgKey !== lastMsgKey) {
      lastMsgKey = msgKey; clearTimeout(msgTimer); msg.classList.add('on');
      if (msgKey) msgTimer = setTimeout(() => msg.classList.remove('on'), 4000);
    }
    show.dataset.look = curMode === 'solo' ? live.flash : curMode === 'flame' ? curLook : '';
    if (visible && !raf) raf = requestAnimationFrame(tick);
    if (!visible && raf) { cancelAnimationFrame(raf); raf = 0; }
    drawMyFlame();
  }

  function tick(ts) {
    raf = requestAnimationFrame(tick);
    if (curMode === 'solo') {
      canvas.style.display = 'none';
      drawFlash();
    } else if (curMode === 'flame' && curLook === 'white') {
      canvas.style.display = 'none';
      flash.style.background = '#fff';
      flash.style.opacity = 1;
    } else if (curMode === 'flame') {
      flash.style.opacity = 0;
      canvas.style.display = 'block';
      if (curLook === 'candle') drawCandle(ts);
      else drawFlame(ts, curLook === 'bigflame' ? { scale: 1.8, base: 0.66 } : { scale: 1, base: 0.74 });
    } else {
      canvas.style.display = 'none';
      flash.style.opacity = 0;
    }
  }

  // Beat-synced flash looks. Flashes are capped at 3 per second for safety.
  const seat = Math.random();                       // this phone's random "seat" for crowd effects
  function drawFlash() {
    const bpm = live.bpm || 120;
    const t0 = now() - (live.beatAt || 0);
    const beatLen = 60000 / bpm;
    const look = live.flash || 'classic';
    let color = '#fff', op = 0;
    if (look === 'strobe') {
      const step = Math.max(beatLen / 2, 334);      // half-beats, never faster than 3/s
      const t = t0 / step, n = Math.floor(t), ph = t - n;
      const pal = ['#ffffff', '#2f6bff', '#ffffff', '#ff2d4b', '#ffffff', '#8b2cf5', '#ffffff', '#ff8a1f'];
      color = pal[((n % 8) + 8) % 8];
      op = ph < 0.22 ? 1 : 0.04;
    } else if (look === 'sparkle') {
      const step = Math.max(beatLen / 2, 334);
      const t = t0 / step, n = Math.floor(t), ph = t - n;
      const r = Math.abs(Math.sin((n + 1) * 12.9898 + seat * 78.233) * 43758.5453) % 1; // same pattern on each phone, different per seat
      color = r < 0.5 ? '#ffffff' : COLORS[Math.floor(r * 6) % 6];
      op = r < 0.3 ? Math.max(0, Math.exp(-ph * 4)) : 0.03;
    } else if (look === 'pulse') {
      const t = t0 / Math.max(beatLen, 334), n = Math.floor(t), ph = t - n;
      color = COLORS[((Math.floor(n / 4) % 4) + 4) % 4];
      op = 0.18 + 0.42 * (0.5 + 0.5 * Math.cos(ph * Math.PI * 2));
    } else if (look === 'wash') {
      const bars = t0 / (beatLen * 4);              // one colour per bar, slow crossfade
      const i = Math.floor(bars), f = bars - i, k = (x) => ((x % 4) + 4) % 4;
      const a = hex(COLORS[k(i)]), b = hex(COLORS[k(i + 1)]), m = f < 0.75 ? 0 : (f - 0.75) / 0.25;
      color = `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * m)).join(',')})`;
      op = 0.45;
    } else {                                        // classic
      const t = t0 / Math.max(beatLen, 334), n = Math.floor(t), ph = t - n;
      const c = COLORS[((n % 4) + 4) % 4];
      color = ((n % 8) + 8) % 8 === 7 ? '#ffffff' : c;
      op = Math.max(0.15, Math.exp(-ph * 3.5));
    }
    flash.style.background = color;
    flash.style.opacity = op.toFixed(3);
  }
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

  // Candle: wax stick with a small flickering flame
  function drawCandle(ts) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const u = Math.min(w, h * 0.6) / 100;
    const cx = w / 2, top = h * 0.56, cw = 22 * u, ch = h - top;
    const flick = Math.sin(ts / 97) * 0.5 + Math.sin(ts / 53) * 0.3 + Math.sin(ts / 211) * 0.6;
    const sway = Math.sin(ts / 700) * 1.6 * u + flick * 0.6 * u;
    // glow
    const glow = g.createRadialGradient(cx, top - 14 * u, 0, cx, top - 14 * u, 70 * u * (1 + flick * 0.03));
    glow.addColorStop(0, 'rgba(255,170,60,0.35)'); glow.addColorStop(1, 'rgba(255,90,0,0)');
    g.fillStyle = glow; g.fillRect(0, 0, w, h);
    // wax
    const wax = g.createLinearGradient(cx - cw / 2, 0, cx + cw / 2, 0);
    wax.addColorStop(0, '#b9a58a'); wax.addColorStop(0.35, '#f6ead6'); wax.addColorStop(0.7, '#e8d7bc'); wax.addColorStop(1, '#9c8a72');
    g.fillStyle = wax;
    g.beginPath(); g.moveTo(cx - cw / 2, h); g.lineTo(cx - cw / 2, top + 3 * u); g.quadraticCurveTo(cx, top - 2 * u, cx + cw / 2, top + 3 * u); g.lineTo(cx + cw / 2, h); g.fill();
    const lit = g.createRadialGradient(cx, top, 0, cx, top, 26 * u);
    lit.addColorStop(0, 'rgba(255,190,90,0.4)'); lit.addColorStop(1, 'rgba(255,190,90,0)');
    g.save(); g.beginPath(); g.moveTo(cx - cw / 2, h); g.lineTo(cx - cw / 2, top + 3 * u); g.quadraticCurveTo(cx, top - 2 * u, cx + cw / 2, top + 3 * u); g.lineTo(cx + cw / 2, h); g.clip();
    g.fillStyle = lit; g.fillRect(cx - cw / 2, top - 4 * u, cw, 40 * u); g.restore();
    // wick
    g.strokeStyle = '#2a1a10'; g.lineWidth = 1.4 * u;
    g.beginPath(); g.moveTo(cx, top + 1 * u); g.lineTo(cx + sway * 0.15, top - 4 * u); g.stroke();
    // flame (teardrop)
    const fh = 30 * u * (1 + flick * 0.06), fw = 8.5 * u;
    const by = top - 3 * u, tx = cx + sway, ty = by - fh;
    const tear = () => { g.beginPath(); g.moveTo(cx, by + fw * 0.2); g.bezierCurveTo(cx - fw, by, cx - fw * 0.9, by - fh * 0.45, tx, ty); g.bezierCurveTo(cx + fw * 0.9, by - fh * 0.45, cx + fw, by, cx, by + fw * 0.2); };
    g.globalCompositeOperation = 'lighter';
    let gr = g.createRadialGradient(cx, by - fh * 0.25, 0, cx, by - fh * 0.3, fh * 0.8);
    gr.addColorStop(0, 'rgba(255,250,230,1)'); gr.addColorStop(0.35, 'rgba(255,200,90,0.95)'); gr.addColorStop(0.8, 'rgba(255,110,20,0.75)'); gr.addColorStop(1, 'rgba(255,60,0,0)');
    g.fillStyle = gr; tear(); g.fill();
    gr = g.createRadialGradient(cx, by - 2 * u, 0, cx, by - 2 * u, fw * 0.8);
    gr.addColorStop(0, 'rgba(90,140,255,0.55)'); gr.addColorStop(1, 'rgba(90,140,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, by - 1 * u, fw * 0.8, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'source-over';
  }

  // Procedural flame
  const parts = [];
  function drawFlame(ts, opt = { scale: 1, base: 0.74 }) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, 0, w, h);
    const size = Math.min(w, h * 0.6) * 0.32 * opt.scale;
    const sway = Math.sin(ts / 800) * size * 0.18 + Math.sin(ts / 290) * size * 0.06;
    const baseX = w / 2, baseY = h * opt.base;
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
      const k = Math.pow(opt.scale, -1.3);          // keep a big flame from burning out to white
      grd.addColorStop(0, `hsla(${hue},100%,${light}%,${0.38 * p.life * k})`);
      grd.addColorStop(0.6, `hsla(${hue - 8},100%,${light - 15}%,${0.14 * p.life * k})`);
      grd.addColorStop(1, 'hsla(0,100%,30%,0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
    }
    // bright core + warm glow on the "candle"
    const core = g.createRadialGradient(baseX + sway * 0.3, baseY - size * 0.25, 0, baseX + sway * 0.3, baseY - size * 0.25, size * 0.35);
    core.addColorStop(0, `rgba(255,250,220,${0.55 / opt.scale})`); core.addColorStop(1, 'rgba(255,200,80,0)');
    g.fillStyle = core; g.fillRect(0, 0, w, h);
    const glow = g.createRadialGradient(baseX, baseY, 0, baseX, baseY, size * 2.2);
    glow.addColorStop(0, 'rgba(255,120,30,0.22)'); glow.addColorStop(1, 'rgba(255,40,0,0)');
    g.fillStyle = glow; g.fillRect(0, 0, w, h);
  }

  async function join() {
    joined = true; dismissedMode = null; armed = true; endHeads();   // they asked for it: start right away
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
    if (noLights) {
      if (!confirm('The light show uses flashing lights. If you have epilepsy or are sensitive to flashing lights, please don’t turn it on.\n\nTurn the light show on for this phone?')) return;
      setNoLights(false);
    }
    if (joined && !wantShow()) { joined = false; $('joinBtn').classList.remove('on'); updateShow(); return; }
    join();
  });
  $('joinPromptBtn').addEventListener('click', join);
  $('noThanks').addEventListener('click', () => setNoLights(true));
  $('noLights').addEventListener('change', () => setNoLights($('noLights').checked));
  const closeShow = () => { if (bandVis) { dismissedMode = live.mode; armed = false; } selfLook = null; updateShow(); };
  $('exitShow').addEventListener('click', closeShow);
  show.addEventListener('dblclick', closeShow);

  /* ---------- intro ---------- */
  const seen = (() => { try { return localStorage.getItem('shav-live-intro'); } catch (e) { return 1; } })();
  if (!seen && !D.server) $('intro').hidden = false;   // with a live server, the intro waits until the show is on
  const closeIntro = () => { $('intro').hidden = true; try { localStorage.setItem('shav-live-intro', '1'); } catch (e) {} };
  $('introGo').addEventListener('click', () => { closeIntro(); join(); });
  $('introLyrics').addEventListener('click', () => { closeIntro(); setNoLights(true); });
  $('noLights').checked = noLights; document.body.classList.toggle('no-lights', noLights);
  drawMyFlame();

  /* ---------- show stages: off / lobby / live / ended ---------- */
  let stage = null;
  function setStage(v) {
    v = v || 'off';
    if (v === stage) return;
    stage = v;
    document.body.classList.toggle('off-air', v !== 'live');
    $('offAir').hidden = v !== 'off';
    $('lobby').hidden = v !== 'lobby';
    $('ended').hidden = v !== 'ended';
    const name = [live.showName, live.showDate ? new Date(live.showDate + 'T12:00:00').toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) : ''].filter(Boolean).join(' · ');
    $('lobbyShow').textContent = name; $('endedShow').textContent = name;
    if ((v === 'lobby' || v === 'live') && !seen && !introShown) { introShown = true; $('intro').hidden = false; }
    if (v === 'off' || v === 'ended') $('intro').hidden = true;
    if (v === 'ended') { fbReady(); exitFullscreen(); }
    window.scrollTo({ top: 0 });
  }
  const exitFullscreen = () => { try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {} };

  /* ---------- feedback after the show ---------- */
  let rating = 0, sock = null;
  const fbKey = () => 'shav-fb-' + (live.showName || '') + (live.showDate || '');
  function fbReady() {
    let done = false; try { done = !!localStorage.getItem(fbKey()); } catch (e) {}
    $('fbForm').hidden = done; $('fbThanks').hidden = !done;
    if (done) $('fbThanks').querySelector('.lv-fb-msg').hidden = true;
  }
  $('fbStars').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    rating = +b.dataset.n;
    $('fbStars').querySelectorAll('button').forEach((x) => x.classList.toggle('on', +x.dataset.n <= rating));
  });
  $('fbForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('fbText').value.trim();
    if (!rating && !text) { $('fbMsg').textContent = 'Tap the stars or write a few words first.'; return; }
    if (!sock || sock.readyState !== 1) { $('fbMsg').textContent = 'Not connected. Try again in a moment.'; return; }
    $('fbSend').disabled = true;
    sock.send(JSON.stringify({ t: 'feedback', rating, text, name: $('fbName').value.trim() }));
  });
  function fbDone() {
    try { localStorage.setItem(fbKey(), '1'); } catch (e) {}
    $('fbForm').hidden = true; $('fbThanks').hidden = false;
    setTimeout(() => { location.href = $('merchBtn').href; }, 3500);
  }

  let introShown = false;
  (function nextShow() {
    const n = D.nextShow; if (!n) return;
    const when = new Date(n.date + 'T' + (n.time || '12:00') + ':00');
    const day = when.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
    const time = n.time ? when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
    $('offNext').innerHTML = `<p class="k">Next show</p><p class="d">${esc(day)}${time ? ' · ' + esc(time) : ''}</p><p class="v">${esc(n.venue)}${n.city ? '<br><small>' + esc(n.city) + '</small>' : ''}</p>${n.notes ? `<p class="n">${esc(n.notes)}</p>` : ''}${n.tickets && /^https?:/.test(n.tickets) ? `<a class="lv-btn" href="${esc(n.tickets)}" target="_blank" rel="noopener">Get tickets</a>` : ''}`;
    $('offNext').hidden = false;
  })();

  /* ---------- live connection ---------- */
  function apply(state) {
    const prevSong = live.song, prevMode = live.mode, prevSlow = live.slow;
    const prevList = JSON.stringify(order);
    live = { ...live, ...state };
    const custom = live.setlist && live.setlist.length;
    const base = (custom ? live.setlist : siteOrder).filter((x) => songs[x]);
    const hid = new Set(custom ? (live.hidden || []) : (D.hidden || []));
    const shown = (x) => !hid.has(x) || (live.revealed || []).includes(x) || x === live.song;   // surprise songs appear once played
    const nextOrder = base.concat((live.encores || []).filter((x) => songs[x] && !base.includes(x))).filter(shown);
    if (JSON.stringify(nextOrder) !== prevList) { order = nextOrder; renderSetlist(); if (!songs[viewing] || (!order.includes(viewing) && viewing !== live.song)) { viewing = order[0] || null; renderSong(); } else document.querySelectorAll('#setlist button').forEach((b) => b.classList.toggle('on', b.dataset.slug === viewing)); }
    if (live.mode !== prevMode) dismissedMode = null;
    // the band picked something new: its choice overrides the fan's earlier change of look
    if ((live.mode !== prevMode || live.slow !== prevSlow) && mySlow) { mySlow = ''; drawMyFlame(); }
    if (live.song && songs[live.song]) {
      if (live.song !== prevSong) { if (following || !prevSong) { viewing = live.song; setFollowing(true); } renderSong(); }
      else if (viewing === live.song) highlight(live.line);
    }
    setFollowing(following);
    document.querySelectorAll('#setlist button').forEach((b) => b.classList.toggle('playing', b.dataset.slug === live.song));
    document.body.classList.toggle('has-live', connected && live.stage === 'live' && !!live.song);
    document.body.classList.toggle('follow-off', live.follow === 'off');
    setStage(live.stage);
    if (live.follow === 'off') highlight(-1);
    updateShow();
  }

  function connect() {
    if (!D.server) return;
    const url = D.server.replace(/^http/, 'ws') + '/ws';
    let ws, pings = {}, best = Infinity, retry = 1000, syncTimer;
    const keep = () => { sock = ws; };
    const open = () => {
      setStatus('wait', 'Connecting…');
      try { ws = new WebSocket(url); } catch (e) { return later(); }
      ws.onopen = () => {
        keep(); retry = 1000; connected = true; setStatus('live', 'Live');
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
        else if (m.t === 'feedback') { if (m.ok) fbDone(); else { $('fbSend').disabled = false; $('fbMsg').textContent = 'Sorry, feedback is closed for this show.'; } }
      };
      ws.onclose = () => { connected = false; document.body.classList.remove('has-live'); clearInterval(syncTimer); setStatus('off', 'Reconnecting…'); setFollowing(true); updateShow(); later(); };
      ws.onerror = () => { try { ws.close(); } catch (e) {} };
    };
    const later = () => { setTimeout(open, retry); retry = Math.min(retry * 2, 15000); };
    open();
  }

  renderSetlist();
  // ---- Live feature stats: each phone counts once a day for each feature (nothing personal is sent)
  const today = new Date().toDateString();
  let marks = {};
  try { const j = JSON.parse(localStorage.getItem('shav-live-marks') || '{}'); if (j.day === today) marks = j.k || {}; } catch (e) {}
  function liveMark(k) {
    if (marks[k] || !D.server || navigator.webdriver || /^(localhost|127\.)/.test(location.hostname)) return;
    marks[k] = 1;
    try { localStorage.setItem('shav-live-marks', JSON.stringify({ day: today, k: marks })); } catch (e) {}
    const body = JSON.stringify({ e: 'live', k });
    try { if (!navigator.sendBeacon || !navigator.sendBeacon(D.server + '/hit', body)) fetch(D.server + '/hit', { method: 'POST', body, keepalive: true, mode: 'no-cors' }); } catch (e) {}
  }
  window.__liveMark = liveMark;
  if (noLights) liveMark('lo');
  let attendedBefore = false;
  try { const a = localStorage.getItem('shav-attended'); attendedBefore = !!a && a !== today; } catch (e) {}
  liveMark('v');
  let lyricSecs = 0, laterSecs = 0, lsSecs = 0;
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (connected && (stage === 'live' || stage === 'lobby')) {
      liveMark('att'); try { localStorage.setItem('shav-attended', today); } catch (e) {}
    }
    if (connected && stage === 'live' && !document.body.classList.contains('showing')) { lyricSecs += 5; if (lyricSecs >= 30) liveMark('ly'); }
    if (bandVis) { lsSecs += 5; if (lsSecs >= 5) liveMark('ls'); }
    if (attendedBefore && stage !== 'live' && stage !== 'lobby') { laterSecs += 5; if (laterSecs >= 20) liveMark('back'); }
  }, 5000);

  renderSong();
  if (D.server) { setStage('off'); connect(); } else setStatus('off', 'Lyrics');
  shavCount(D.server);
})();

/* Private visitor counter: no cookies, nothing personal sent */
function shavCount(server) {
  if (!server || navigator.webdriver || /^(localhost|127\.)/.test(location.hostname)) return;
  let n = 0;
  try { const d = new Date().toDateString(); if (localStorage.getItem('shav-seen') !== d) { localStorage.setItem('shav-seen', d); n = 1; } } catch (e) { n = 0; }
  const body = JSON.stringify({ p: location.pathname, r: document.referrer, n });
  try { if (!navigator.sendBeacon || !navigator.sendBeacon(server + '/hit', body)) fetch(server + '/hit', { method: 'POST', body, keepalive: true, mode: 'no-cors' }); } catch (e) {}
}
