/* Shavrock Live: Teach page. The admin teaches each song's timing and sound. Nothing is sent to fans. */
(() => {
  const D = JSON.parse(document.getElementById('live-data').textContent);
  const $ = (id) => document.getElementById(id);
  const songs = Object.fromEntries(D.songs.map((s) => [s.slug, s]));
  const KEY = 'shav-live-pin';
  const L = window.ShavListen;
  let pin = (() => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } })();
  let ws = null, profiles = {}, slug = D.songs[0] ? D.songs[0].slug : null;
  let t0 = 0, line = -1, offs = [], frames = [], clockTimer = null, recording = false;
  let src = 'live', player = null, playerReady = false, listenSrc = 'mic';
  // In video mode, time is the video's own position, so pausing, rewinding or skipping doesn't matter
  const clock = () => (src === 'video' && playerReady ? Math.round(player.getCurrentTime() * 1000) : Date.now());
  const playing = () => src !== 'video' || (playerReady && player.getPlayerState() === 1);

  const status = (s, t) => { const el = $('cStatus'); el.dataset.state = s; el.querySelector('span').textContent = t; };
  const send = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
  if (!D.server) { status('off', 'Not set up'); return; }

  $('song').innerHTML = D.songs.map((s) => `<option value="${s.slug}">${s.title.replace(/</g, '&lt;')}${s.artist ? ' (cover)' : ''}</option>`).join('');
  $('song').addEventListener('change', () => { if (recording && !confirm('Stop teaching this song without saving?')) { $('song').value = slug; return; } reset(); slug = $('song').value; info(); });

  function info() {
    const p = profiles[slug];
    $('songInfo').textContent = !p ? 'Not taught yet.'
      : p.start ? `Taught ${p.taught} time${p.taught > 1 ? 's' : ''}${p.sound ? ' · knows how it sounds ✓' : ''}${p.offsets[0] != null ? ' · intro about ' + Math.round(p.offsets[0] / 1000) + 's' : ''}. Teaching it again makes Auto more accurate.`
      : `Learned from ${p.runs} manual run${p.runs > 1 ? 's' : ''} (no intro or sound yet). Teach it here to add those.`;
  }

  function connect() {
    status('wait', 'Connecting…');
    ws = new WebSocket(D.server.replace(/^http/, 'ws') + '/ws?role=control');
    ws.onopen = () => { status('live', 'Connected'); if (pin) send({ t: 'auth', pin }); else showPin(); };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'auth') {
        if (m.ok && m.role === 'admin') { try { localStorage.setItem(KEY, pin); } catch (e) {} $('pinBox').hidden = true; $('panel').hidden = false; send({ t: 'profile', pin, action: 'list' }); }
        else if (m.ok) showPin('Teaching needs the admin PIN, not the show PIN.');
        else showPin(m.reason === 'locked' ? 'Too many wrong tries. Wait 10 minutes.' : 'That PIN didn’t work.');
      }
      if (m.t === 'profiles') { profiles = m.profiles || {}; info(); }
    };
    ws.onclose = () => { status('off', 'Reconnecting…'); setTimeout(connect, 2000); };
  }
  function showPin(msg) { $('pinBox').hidden = false; $('panel').hidden = true; $('pinMsg').textContent = msg || ''; }
  $('pinGo').addEventListener('click', () => { pin = $('pin').value.trim(); if (pin) send({ t: 'auth', pin }); });
  $('pin').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('pinGo').click(); });

  /* microphone */
  $('micBtn').addEventListener('click', async () => {
    if (L.on) { L.stop(); $('micBtn').textContent = 'Turn on microphone'; $('meter').style.width = '0'; return; }
    try {
      await L.start(onFrame, 'mic'); listenSrc = 'mic';
      $('micBtn').textContent = 'Turn off microphone'; $('micMsg').textContent = src === 'video' ? '🎤 Listening through the microphone. Play the video out loud (not on headphones).' : '🎤 Listening. The bar should jump when the band plays.';
    } catch (e) { $('micMsg').textContent = 'Couldn’t use the microphone. Allow microphone access for this site in the browser settings.'; }
  });
  $('tabBtn').addEventListener('click', async () => {
    if (L.on) L.stop();
    try {
      await L.start(onFrame, 'tab'); listenSrc = 'tab';
      $('micBtn').textContent = 'Stop listening'; $('micMsg').textContent = '🔊 Listening to this tab’s sound directly. You can turn your volume down.';
    } catch (e) {
      $('micBtn').textContent = 'Turn on microphone';
      $('micMsg').textContent = e && e.message === 'no-tab-audio' ? 'No sound was shared. Try again and tick “Also share tab audio”.' : 'Tab sound wasn’t shared. Use the microphone instead, or try again in desktop Chrome.';
    }
  });
  function onFrame(f) {
    $('meter').style.width = (f[12] / 9 * 100) + '%';
    if (!recording || !playing()) return;
    if (src === 'video') { const i = Math.round((clock() - t0) / 200); if (i >= 0 && i < 3600) frames[i] = f; }   // place by video time
    else frames.push(f);
  }

  /* teaching from a video */
  const ytId = (u) => { const m = String(u).match(/(?:youtu\.be\/|v=|shorts\/|embed\/|live\/)([\w-]{11})/); return m ? m[1] : (/^[\w-]{11}$/.test(u) ? u : null); };
  document.querySelectorAll('[data-src]').forEach((b) => b.addEventListener('click', () => {
    if (recording) { alert('Finish or discard the song you’re teaching first.'); return; }
    src = b.dataset.src;
    document.querySelectorAll('[data-src]').forEach((x) => x.classList.toggle('on', x === b));
    $('videoBox').hidden = src !== 'video';
    $('tabBtn').hidden = !(src === 'video' && navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && !/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));
    $('startBtn').textContent = src === 'video' ? '▶ Song starts here' : '▶ Start song';
  }));
  try { const last = JSON.parse(localStorage.getItem('shav-teach-video') || 'null'); if (last) $('vidUrl').value = last.url; } catch (e) {}
  function loadYT() {
    return new Promise((res) => {
      if (window.YT && window.YT.Player) return res();
      window.onYouTubeIframeAPIReady = res;
      const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc);
    });
  }
  $('vidLoad').addEventListener('click', async () => {
    const id = ytId($('vidUrl').value.trim());
    if (!id) { alert('That doesn’t look like a YouTube link.'); return; }
    let startAt = 0;
    try { const last = JSON.parse(localStorage.getItem('shav-teach-video') || 'null'); if (last && last.id === id) startAt = Math.floor(last.t || 0); } catch (e) {}
    await loadYT();
    if (player) { player.loadVideoById({ videoId: id, startSeconds: startAt }); return; }
    player = new YT.Player('ytPlayer', { videoId: id, playerVars: { start: startAt, rel: 0, playsinline: 1, modestbranding: 1 },
      events: { onReady: () => { playerReady = true; }, onStateChange: () => { if (recording) draw(); } } });
    setInterval(() => { if (playerReady) { try { localStorage.setItem('shav-teach-video', JSON.stringify({ url: $('vidUrl').value.trim(), id: ytId($('vidUrl').value.trim()), t: player.getCurrentTime() })); } catch (e) {} } }, 3000);
  });

  /* teaching a run */
  function reset() { recording = false; clearInterval(clockTimer); $('before').hidden = false; $('during').hidden = true; line = -1; offs = []; frames = []; }
  function draw() {
    const ls = songs[slug].lines;
    $('tSong').textContent = songs[slug].title;
    $('tPrev').textContent = ls[line - 1] || '';
    $('tCur').textContent = line < 0 ? '— intro: tap Next line when the singing starts —' : ls[line] || '';
    $('tNext').textContent = ls[line + 1] || (line >= ls.length - 1 ? '— last line: tap “Song finished” when the song ends —' : '');
  }
  $('startBtn').addEventListener('click', () => {
    if (!L.on) { if (!confirm('Listening is off, so only the timing will be learned (not the sound). Start anyway?')) return; }
    if (src === 'video' && !playerReady) { alert('Load the video first, then press play.'); return; }
    recording = true; t0 = clock(); line = -1; offs = []; frames = [];
    $('before').hidden = true; $('during').hidden = false; $('saved').hidden = true;
    clockTimer = setInterval(() => { const s = Math.max(0, Math.floor((clock() - t0) / 1000)); $('clock').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + (playing() ? '' : '  ⏸'); }, 250);
    draw();
  });
  function step(d) {
    if (!recording) { if (d > 0) $('startBtn').click(); return; }
    const n = songs[slug].lines.length;
    if (d > 0 && line < n - 1) { line++; offs[line] = Math.max(0, clock() - t0); }
    if (d < 0 && line >= 0) { offs.length = line; line--; }
    draw();
  }
  $('bNext').addEventListener('click', () => step(1));
  $('bPrev').addEventListener('click', () => step(-1));
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || $('panel').hidden) return;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); step(1); }
    if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); step(-1); }
  });
  $('finishBtn').addEventListener('click', () => {
    const tapped = offs.filter((x) => x != null).length;
    if (tapped < 2) { alert('Tap Next line as the lines are sung (at least two) before saving.'); return; }
    const n = songs[slug].lines.length;
    const full = Array.from({ length: n }, (_, i) => (offs[i] == null ? null : offs[i]));
    // fill any gaps (paused or skipped parts) with silence so the recording lines up with the timing
    const filled = Array.from({ length: frames.length }, (_, i) => frames[i] || new Array(13).fill(0));
    const heard = filled.filter((f) => f[12] > 0).length;
    send({ t: 'profile', pin, action: 'teach', slug, offsets: full, feat: heard > 10 ? L.encode(filled) : '' });
    const secs = Math.round((clock() - t0) / 1000), withSound = heard > 10;
    reset();
    $('saved').hidden = false;
    $('saved').textContent = `✓ Saved: ${tapped} of ${n} lines over ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}${withSound ? ', with the song’s sound' : ''}.`;
  });
  $('discardBtn').addEventListener('click', () => { if (confirm('Throw away this run?')) reset(); });
  $('forgetBtn').addEventListener('click', () => {
    if (!profiles[slug]) { alert('Nothing learned for this song yet.'); return; }
    if (confirm(`Forget everything learned for “${songs[slug].title}”? Auto will have to learn it again.`)) send({ t: 'profile', pin, action: 'forget', slug });
  });

  (async () => { try { await navigator.wakeLock?.request('screen'); } catch (e) {} })();
  info();
  connect();
})();
