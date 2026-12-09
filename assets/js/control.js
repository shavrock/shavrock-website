/* Shavrock Live Control — run by a band member or crew at the show */
(() => {
  const D = JSON.parse(document.getElementById('live-data').textContent);
  const $ = (id) => document.getElementById(id);
  const songs = Object.fromEntries(D.songs.map((s) => [s.slug, s]));
  const order = (D.setlist.length ? D.setlist : D.songs.map((s) => s.slug)).filter((s) => songs[s]);
  const flat = (slug) => (songs[slug]?.stanzas || []).flat();
  const KEY = 'shav-live-pin';

  let role = null;
  const fmt = (t) => new Date(t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  function showSP(sp) {
    $('spPin').textContent = sp ? sp.pin : '—';
    $('spExp').textContent = sp ? `Works until ${fmt(sp.expires)}` : 'No show PIN right now';
    $('spClear').disabled = !sp;
  }
  let ws = null, authed = false, offset = 0, best = Infinity;
  let st = { song: null, line: -1, mode: 'lyrics', bpm: 120, beatAt: 0 };
  let pin = (() => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } })();

  const status = (s, t) => { const el = $('cStatus'); el.dataset.state = s; el.querySelector('span').textContent = t; };
  const now = () => Date.now() + offset;

  if (!D.server) { $('noServer').hidden = false; status('off', 'Not set up'); return; }

  function send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }
  function push() { send({ t: 'set', pin, state: st }); render(); }

  function connect() {
    status('wait', 'Connecting…');
    ws = new WebSocket(D.server.replace(/^http/, 'ws') + '/ws?role=control');
    const pings = {};
    ws.onopen = () => {
      status('live', 'Connected');
      let n = 0; const ping = () => { const id = Math.random().toString(36).slice(2); pings[id] = Date.now(); send({ t: 'ping', id }); if (++n < 5) setTimeout(ping, 300); };
      ping();
      if (pin) send({ t: 'auth', pin }); else showPin();
    };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'pong' && pings[m.id]) { const t1 = Date.now(), rtt = t1 - pings[m.id]; delete pings[m.id]; if (rtt < best) { best = rtt; offset = m.now + rtt / 2 - t1; } }
      if (m.t === 'state' && m.state) { st = { ...st, ...m.state }; render(); }
      if (m.t === 'auth') {
        authed = !!m.ok;
        if (authed) {
          role = m.role;
          try { localStorage.setItem(KEY, pin); } catch (e) {}
          $('pinBox').hidden = true; $('panel').hidden = false;
          $('adminBox').hidden = role !== 'admin';
          if (role === 'admin') showSP(m.showPin);
          $('roleNote').textContent = role === 'admin' ? 'Signed in with the admin PIN.' : (m.expires ? `Show PIN works until ${fmt(m.expires)}.` : '');
          render();
        } else {
          try { localStorage.removeItem(KEY); } catch (e) {}
          const why = { expired: 'That show PIN has expired. Ask the band for tonight’s PIN.', changed: 'The show PIN was changed or turned off. Enter the new PIN.', locked: 'Too many wrong tries. Show PINs are paused for 10 minutes.' };
          showPin(why[m.reason] || 'That PIN didn’t work.');
        }
      }
      if (m.t === 'showpin') showSP(m.showPin);
      if (m.t === 'count') { const k = Math.max(0, m.n - 1); $('cCount').textContent = `👥 ${k} phone${k === 1 ? '' : 's'}`; }
    };
    ws.onclose = () => { status('off', 'Reconnecting…'); setTimeout(connect, 2000); };
    ws.onerror = () => { try { ws.close(); } catch (e) {} };
  }
  setInterval(() => send({ t: 'count' }), 15000);

  function showPin(msg = '') { $('panel').hidden = true; $('pinBox').hidden = false; $('pinMsg').textContent = msg; }
  $('pinGo').addEventListener('click', () => { pin = $('pin').value.trim(); send({ t: 'auth', pin }); });
  $('pin').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('pinGo').click(); });
  $('spNew').addEventListener('click', () => { if (!$('spClear').disabled && !confirm('Make a new show PIN? Anyone using the current one will be signed out.')) return; send({ t: 'showpin', pin, action: 'new' }); });
  $('spClear').addEventListener('click', () => { if (confirm('Turn off the show PIN? Crew using it will be signed out.')) send({ t: 'showpin', pin, action: 'clear' }); });
  $('lock').addEventListener('click', () => { pin = ''; try { localStorage.removeItem(KEY); } catch (e) {} authed = false; role = null; showPin(); });

  /* ---- setlist ---- */
  $('cSetlist').innerHTML = order.map((s, i) => `<button type="button" data-slug="${s}"><span>${i + 1}</span>${songs[s].title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}${songs[s].bpm ? `<small>${songs[s].bpm} bpm</small>` : ''}</button>`).join('');
  $('cSetlist').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    const s = songs[b.dataset.slug];
    st.song = s.slug; st.line = -1; st.mode = 'lyrics';
    if (s.bpm) { st.bpm = s.bpm; st.beatAt = now(); }
    push();
  }));
  $('slTitle').textContent = D.setlistTitle || 'Setlist';

  /* ---- lines ---- */
  const step = (d) => { if (!st.song) return; const n = flat(st.song).length; st.line = Math.max(-1, Math.min(n - 1, st.line + d)); push(); };
  $('bNext').addEventListener('click', () => step(1));
  $('bPrev').addEventListener('click', () => step(-1));
  document.addEventListener('keydown', (e) => {
    if (!authed || e.target.tagName === 'INPUT') return;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); step(1); }
    if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); step(-1); }
  });

  /* ---- modes + tempo ---- */
  document.querySelectorAll('#modes button').forEach((b) => b.addEventListener('click', () => { st.mode = b.dataset.mode; if (st.mode === 'solo' && !st.beatAt) st.beatAt = now(); push(); }));
  let taps = [];
  $('tap').addEventListener('pointerdown', () => {
    const t = now();
    taps = taps.filter((x) => t - x < 2500); taps.push(t);
    if (taps.length >= 2) {
      const gaps = taps.slice(1).map((x, i) => x - taps[i]);
      st.bpm = Math.round(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length));
      st.bpm = Math.max(40, Math.min(240, st.bpm));
    }
    st.beatAt = t;
    $('tap').classList.add('hit'); setTimeout(() => $('tap').classList.remove('hit'), 90);
    if (taps.length >= 2) push(); else render();
  });
  $('bpmDown').addEventListener('click', () => { st.bpm = Math.max(40, st.bpm - 1); push(); });
  $('bpmUp').addEventListener('click', () => { st.bpm = Math.min(240, st.bpm + 1); push(); });

  function render() {
    const lines = st.song ? flat(st.song) : [];
    $('cSong').textContent = st.song ? songs[st.song].title : 'Pick a song';
    $('cPrev').textContent = lines[st.line - 1] || '';
    $('cCur').textContent = st.line < 0 ? (st.song ? '— intro (no line highlighted) —' : '') : (lines[st.line] || '');
    $('cNext').textContent = lines[st.line + 1] || (st.song && st.line >= lines.length - 1 ? '— end of song —' : '');
    $('bpm').textContent = st.bpm;
    document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === st.mode));
    document.querySelectorAll('#cSetlist button').forEach((b) => b.classList.toggle('on', b.dataset.slug === st.song));
  }

  // keep the screen awake at the side of the stage
  (async () => { try { await navigator.wakeLock?.request('screen'); } catch (e) {} })();
  document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible') { try { await navigator.wakeLock?.request('screen'); } catch (e) {} } });
  connect();
})();
