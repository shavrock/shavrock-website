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
      await L.start((f) => { $('meter').style.width = (f[12] / 9 * 100) + '%'; if (recording) frames.push(f); });
      $('micBtn').textContent = 'Turn off microphone'; $('micMsg').textContent = '🎤 Listening. The bar should jump when the band plays.';
    } catch (e) { $('micMsg').textContent = 'Couldn’t use the microphone. Allow microphone access for this site in the browser settings.'; }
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
    if (!L.on) { if (!confirm('The microphone is off, so only the timing will be learned (not the sound). Start anyway?')) return; }
    recording = true; t0 = Date.now(); line = -1; offs = []; frames = [];
    $('before').hidden = true; $('during').hidden = false; $('saved').hidden = true;
    clockTimer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); $('clock').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 250);
    draw();
  });
  function step(d) {
    if (!recording) { if (d > 0) $('startBtn').click(); return; }
    const n = songs[slug].lines.length;
    if (d > 0 && line < n - 1) { line++; offs[line] = Date.now() - t0; }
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
    send({ t: 'profile', pin, action: 'teach', slug, offsets: full, feat: L.encode(frames) });
    const secs = Math.round((Date.now() - t0) / 1000), withSound = frames.length > 10;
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
