/* Shavrock Live Control — run by a band member or crew at the show */
(() => {
  const D = JSON.parse(document.getElementById('live-data').textContent);
  const $ = (id) => document.getElementById(id);
  const songs = Object.fromEntries(D.songs.map((s) => [s.slug, s]));
  const siteOrder = (D.setlist.length ? D.setlist : D.songs.map((s) => s.slug)).filter((s) => songs[s]);
  let order = siteOrder;
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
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
  let st = { song: null, line: -1, mode: 'lyrics', flash: 'classic', slow: 'flame', bpm: 120, beatAt: 0, setlist: [], encores: [], hidden: [], revealed: [] };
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
      if (m.t === 'state' && m.state) { st = { ...st, ...m.state }; syncOrder(); render(); drawShows(); }
      if (m.t === 'auth') {
        authed = !!m.ok;
        if (authed) {
          role = m.role;
          try { localStorage.setItem(KEY, pin); } catch (e) {}
          $('pinBox').hidden = true; $('panel').hidden = false;
          $('adminBox').hidden = role !== 'admin';
          $('slEdit').hidden = role !== 'admin';
          $('showsBox').hidden = role !== 'admin';
          if (role === 'admin') send({ t: 'shows', pin, action: 'list' });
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
      if (m.t === 'shows') { shows = m.shows || []; drawShows(); }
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
  let lastSig = '';
  function syncOrder() {
    const base = (st.setlist && st.setlist.length ? st.setlist : siteOrder).filter((x) => songs[x]);
    const enc = (st.encores || []).filter((x) => songs[x] && !base.includes(x));
    const next = base.concat(enc);
    extras = enc;
    drawEncOptions(next);
    $('slNote').hidden = !(st.setlist && st.setlist.length);
    const sig = JSON.stringify([next, hiddenList(), st.revealed || [], st.song]);
    if (sig === lastSig && $('cSetlist').childElementCount) return;
    lastSig = sig; order = next; drawSetlist();
  }
  let extras = [];
  const hiddenList = () => (st.setlist && st.setlist.length ? (st.hidden || []) : (D.hidden || []));
  const isHidden = (x) => hiddenList().includes(x);
  const isRevealed = (x) => (st.revealed || []).includes(x) || x === st.song;
  function drawEncOptions(list) {
    const rest = D.songs.filter((s) => !list.includes(s.slug));
    $('encAdd').innerHTML = '<option value="">+ Add an extra / encore song…</option>' + rest.map((s) => `<option value="${esc(s.slug)}">${esc(s.title)}${s.stanzas.length ? '' : ' (no lyrics yet)'}</option>`).join('');
    $('encBox').hidden = !rest.length;
  }
  $('encAdd').addEventListener('change', () => {
    const slug = $('encAdd').value; if (!slug) return;
    st.encores = (st.encores || []).concat(slug);
    push(); syncOrder();
  });
  function drawSetlist() {
    $('cSetlist').innerHTML = order.map((s, i) => `<button type="button" data-slug="${esc(s)}" class="${extras.includes(s) ? 'extra ' : ''}${isHidden(s) ? (isRevealed(s) ? 'surprise shown' : 'surprise') : ''}"><span>${i + 1}</span>${esc(songs[s].title)}${isHidden(s) ? `<b class="hd" title="${isRevealed(s) ? 'Surprise song, now showing for fans' : 'Hidden from fans until you tap it'}">${isRevealed(s) ? '👁' : '🙈'}</b>` : ''}${songs[s].artist ? '<small class="cv">cover</small>' : ''}${extras.includes(s) ? '<em>extra</em><i class="rm" data-rm="' + esc(s) + '" title="Remove this extra song" role="button" aria-label="Remove">✕</i>' : songs[s].bpm ? `<small>${songs[s].bpm} bpm</small>` : ''}</button>`).join('');
    $('cSetlist').querySelectorAll('.rm').forEach((x) => x.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!confirm('Remove “' + songs[x.dataset.rm].title + '” from tonight’s setlist?')) return;
      st.encores = (st.encores || []).filter((y) => y !== x.dataset.rm);
      push(); syncOrder();
    }));
    $('cSetlist').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const s = songs[b.dataset.slug];
      if (isHidden(s.slug) && !(st.revealed || []).includes(s.slug)) {
        if (!confirm(`“${s.title}” is a surprise song. Start it and show it on fans’ phones now?`)) return;
        st.revealed = (st.revealed || []).concat(s.slug);
      }
      st.song = s.slug; st.line = -1; st.mode = 'lyrics';
      if (s.bpm) { st.bpm = s.bpm; st.beatAt = now(); }
      push(); syncOrder();
    }));
    render();
  }
  $('slTitle').textContent = D.setlistTitle || 'Setlist';

  /* ---- saved shows (admin PIN only) ---- */
  let shows = [];
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const fmtDate = (d) => d ? new Date(d + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'No date';
  $('shDate').value = (D.nextShow && D.nextShow.date) || today();
  $('shName').value = (D.nextShow && D.nextShow.name) || '';
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const curHidden = () => hiddenList().filter((x) => order.includes(x));
  const sameShow = (x) => same(x.songs, order) && same([...(x.hidden || [])].sort(), curHidden().sort());
  function drawShows() {
    const cur = shows.find((x) => x.id === st.showId);
    $('shCur').innerHTML = cur
      ? `Now using: <strong>${esc(cur.name)}</strong> · ${fmtDate(cur.date)}${sameShow(cur) ? '' : ' <em class="ct-changed">(changed since saved)</em>'}`
      : 'Save tonight’s setlist (with any extra songs) so you have a record and can use it again.';
    $('shUpdate').hidden = !cur || sameShow(cur);
    $('shUpdate').textContent = cur ? `Save changes to “${cur.name}”` : '';
    $('shList').innerHTML = shows.length ? shows.map((x) => `<li${x.id === st.showId ? ' class="on"' : ''}>
      <details><summary><span class="d">${fmtDate(x.date)}</span><span class="n">${esc(x.name)}</span><span class="c">${x.songs.length} songs</span></summary>
      <ol>${x.songs.map((sl) => `<li>${esc(songs[sl] ? songs[sl].title : sl)}${(x.hidden || []).includes(sl) ? ' 🙈' : ''}</li>`).join('')}</ol>
      <div class="acts"><button type="button" data-load="${esc(x.id)}">Use this setlist tonight</button><button type="button" data-del="${esc(x.id)}" class="del">Delete</button></div></details></li>`).join('')
      : '<li class="empty">No saved shows yet.</li>';
  }
  $('shSave').addEventListener('click', () => {
    const name = $('shName').value.trim();
    if (!name) { $('shName').focus(); return; }
    send({ t: 'shows', pin, action: 'save', name, date: $('shDate').value, songs: order.slice(), hidden: curHidden() });
  });
  $('shUpdate').addEventListener('click', () => {
    const cur = shows.find((x) => x.id === st.showId); if (!cur) return;
    if (confirm(`Replace the saved setlist for “${cur.name}” with the one on screen now?`)) send({ t: 'shows', pin, action: 'update', id: cur.id, songs: order.slice(), hidden: curHidden() });
  });
  $('shList').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.load) {
      const x = shows.find((y) => y.id === b.dataset.load); if (!x) return;
      if (!confirm(`Use the setlist from “${x.name}” now? Fans’ phones will update right away.`)) return;
      st.setlist = x.songs.filter((sl) => songs[sl]); st.hidden = (x.hidden || []).filter((sl) => songs[sl]); st.revealed = []; st.encores = []; st.showId = x.id; push(); syncOrder(); drawShows();
    }
    if (b.dataset.del) {
      const x = shows.find((y) => y.id === b.dataset.del); if (!x) return;
      if (confirm(`Delete the saved show “${x.name}” (${fmtDate(x.date)})? This can’t be undone.`)) send({ t: 'shows', pin, action: 'delete', id: x.id });
    }
  });

  /* ---- setlist editor (admin PIN only) ---- */
  let draft = [], draftHidden = new Set();
  function drawEditor() {
    $('slRows').innerHTML = draft.map((s, i) => `<li${draftHidden.has(s) ? ' class="hid"' : ''}><span class="t">${esc(songs[s].title)}${draftHidden.has(s) ? '<small>surprise · hidden until played</small>' : ''}</span>
      <button type="button" data-a="hide" data-i="${i}" aria-label="Hide until played" title="Surprise song: hide from fans until you tap it" class="${draftHidden.has(s) ? 'on' : ''}">🙈</button>
      <button type="button" data-a="up" data-i="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>▲</button>
      <button type="button" data-a="down" data-i="${i}" aria-label="Move down" ${i < draft.length - 1 ? '' : 'disabled'}>▼</button>
      <button type="button" data-a="del" data-i="${i}" aria-label="Remove">✕</button></li>`).join('') || '<li class="empty">No songs yet. Add some below.</li>';
    const rest = D.songs.filter((s) => !draft.includes(s.slug));
    $('slAdd').innerHTML = '<option value="">+ Add a song…</option>' + rest.map((s) => `<option value="${esc(s.slug)}">${esc(s.title)}${s.stanzas.length ? '' : ' (no lyrics yet)'}</option>`).join('');
  }
  $('slRows').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const i = +b.dataset.i;
    if (b.dataset.a === 'up' && i > 0) [draft[i - 1], draft[i]] = [draft[i], draft[i - 1]];
    if (b.dataset.a === 'down' && i < draft.length - 1) [draft[i + 1], draft[i]] = [draft[i], draft[i + 1]];
    if (b.dataset.a === 'del') { draftHidden.delete(draft[i]); draft.splice(i, 1); }
    if (b.dataset.a === 'hide') { const x = draft[i]; draftHidden.has(x) ? draftHidden.delete(x) : draftHidden.add(x); }
    drawEditor();
  });
  $('slAdd').addEventListener('change', () => { if ($('slAdd').value) { draft.push($('slAdd').value); drawEditor(); } });
  const editing = (on) => { $('slEditor').hidden = !on; $('cSetlist').hidden = on; $('encBox').hidden = on; $('slEdit').hidden = on || role !== 'admin'; };
  $('slEdit').addEventListener('click', () => { draft = order.slice(); draftHidden = new Set(hiddenList().filter((x) => draft.includes(x))); drawEditor(); editing(true); });
  $('slCancel').addEventListener('click', () => editing(false));
  $('slSave').addEventListener('click', () => { st.setlist = draft.slice(); st.hidden = [...draftHidden]; st.revealed = (st.revealed || []).filter((x) => draftHidden.has(x)); st.encores = []; editing(false); push(); syncOrder(); });
  $('slReset').addEventListener('click', () => { if (!confirm('Go back to the setlist from the website? This also clears any extra songs.')) return; st.setlist = []; st.hidden = []; st.revealed = []; st.encores = []; editing(false); push(); syncOrder(); });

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
  document.querySelectorAll('[data-flash]').forEach((b) => b.addEventListener('click', () => { st.flash = b.dataset.flash; st.mode = 'solo'; if (!st.beatAt) st.beatAt = now(); push(); }));
  document.querySelectorAll('[data-slow]').forEach((b) => b.addEventListener('click', () => { st.slow = b.dataset.slow; st.mode = 'flame'; push(); }));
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

  /* ---- Go live / End show ---- */
  $('lbBtn').addEventListener('click', () => {
    if (st.live) { if (!confirm('End the show? Fans’ phones go back to the “show hasn’t started” screen.')) return; st.live = false; st.mode = 'lyrics'; }
    else st.live = true;
    push();
  });

  function render() {
    $('liveBar').classList.toggle('on', !!st.live);
    $('lbTitle').textContent = st.live ? '● Show is LIVE' : 'Show is off';
    $('lbSub').textContent = st.live ? 'Fans can follow the lyrics and join the light show.' : 'Fans see a “show hasn’t started” screen. Nothing you do below reaches them until you go live.';
    $('lbBtn').textContent = st.live ? 'End show' : 'Go live';
    const lines = st.song ? flat(st.song) : [];
    $('cSong').textContent = st.song ? songs[st.song].title : 'Pick a song';
    $('cPrev').textContent = lines[st.line - 1] || '';
    $('cCur').textContent = st.line < 0 ? (st.song ? '— intro (no line highlighted) —' : '') : (lines[st.line] || '');
    $('cNext').textContent = lines[st.line + 1] || (st.song && st.line >= lines.length - 1 ? '— end of song —' : '');
    $('bpm').textContent = st.bpm;
    document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === st.mode));
    document.querySelectorAll('#cSetlist button').forEach((b) => b.classList.toggle('on', b.dataset.slug === st.song));
    document.querySelectorAll('[data-flash]').forEach((b) => b.classList.toggle('on', b.dataset.flash === st.flash));
    document.querySelectorAll('[data-slow]').forEach((b) => b.classList.toggle('on', b.dataset.slow === st.slow));
    $('looksFlash').classList.toggle('active', st.mode === 'solo');
    $('looksSlow').classList.toggle('active', st.mode === 'flame');
  }

  // keep the screen awake at the side of the stage
  (async () => { try { await navigator.wakeLock?.request('screen'); } catch (e) {} })();
  document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible') { try { await navigator.wakeLock?.request('screen'); } catch (e) {} } });
  syncOrder();
  connect();
})();
