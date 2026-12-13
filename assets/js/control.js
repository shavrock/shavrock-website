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
  let st = { song: null, line: -1, mode: 'lyrics', flash: 'classic', slow: 'flame', bpm: 120, beatAt: 0, setlist: [], encores: [], hidden: [], revealed: [], stage: 'off', follow: 'manual', fanLights: true };
  let pin = (() => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } })();

  const status = (s, t) => { const el = $('cStatus'); el.dataset.state = s; el.querySelector('span').textContent = t; };
  const now = () => Date.now() + offset;

  if (!D.server) { $('noServer').hidden = false; status('off', 'Not set up'); return; }

  function send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }
  function push(extra) { trackLine(); send({ t: 'set', pin, state: st, ...(extra || {}) }); render(); }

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
          send({ t: 'profile', pin, action: 'list' });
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
      if (m.t === 'profiles') { profiles = m.profiles || {}; render(); }
      if (m.t === 'profile-sound' && m.slug === st.song) { tmpl = window.ShavListen.decode(m.feat); render(); }
      if (m.t === 'feedback-list') showFeedback(m.id, m.items || []);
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
    $('cSetlist').innerHTML = order.map((s, i) => `<button type="button" data-slug="${esc(s)}" class="${extras.includes(s) ? 'extra ' : ''}${isHidden(s) ? (isRevealed(s) ? 'surprise shown' : 'surprise') : ''}"><span>${i + 1}</span><b class="t">${esc(songs[s].title)}</b>${isHidden(s) ? `<b class="hd" title="${isRevealed(s) ? 'Surprise song, now showing for fans' : 'Hidden from fans until you tap it'}">${isRevealed(s) ? '👁' : '🙈'}</b>` : ''}${songs[s].artist ? '<small class="cv">cover</small>' : ''}${extras.includes(s) ? '<em>extra</em><i class="rm" data-rm="' + esc(s) + '" title="Remove this extra song" role="button" aria-label="Remove">✕</i>' : songs[s].bpm ? `<small>${songs[s].bpm} bpm</small>` : ''}</button>`).join('');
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
      if (s.slug === st.song) lastSong = null;   // picking the same song again restarts it from the top (and its song clock)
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
      <details><summary><span class="d">${fmtDate(x.date)}</span><span class="n">${esc(x.name)}</span><span class="c">${(x.played || x.songs).length} songs${x.fb ? ' · 💬 ' + x.fb : ''}</span></summary>
      ${x.played ? '<p class="pl">Played that night:</p>' : ''}<ol>${(x.played || x.songs).map((sl) => `<li>${esc(songs[sl] ? songs[sl].title : sl)}${(x.hidden || []).includes(sl) ? ' 🙈' : ''}</li>`).join('')}</ol>
      <div class="acts"><button type="button" data-fb="${esc(x.id)}">💬 Feedback (${x.fb || 0})</button><button type="button" data-load="${esc(x.id)}">Use this setlist tonight</button><button type="button" data-del="${esc(x.id)}" class="del">Delete</button></div></details></li>`).join('')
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
    if (b.dataset.fb) { send({ t: 'shows', pin, action: 'feedback', id: b.dataset.fb }); return; }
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
  // Fans' own "Light up" buttons on the lyrics page: the band can hide them (and turn off any fan-lit screens)
  $('fanLightsBtn').addEventListener('click', () => { st.fanLights = st.fanLights === false; push(); });
  $('bpmUp').addEventListener('click', () => { st.bpm = Math.min(240, st.bpm + 1); push(); });

  /* ---- Show stages: Off -> Lobby -> Live -> Ended ---- */
  const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const STAGE = {
    off: { title: 'Show is off', sub: 'Fans see “No show right now”. Open the lobby when the doors open.', btn: 'Open lobby' },
    lobby: { title: '● Lobby open', sub: 'Fans are waiting on a welcome screen. Go live when you walk on stage.', btn: 'Go live', alt: 'Close lobby' },
    live: { title: '● Show is LIVE', sub: 'Fans can follow the lyrics and join the light show.', btn: 'End show' },
    ended: { title: 'Show ended', sub: 'Fans see the thank-you screen and can leave feedback. Turn off when everyone’s gone.', btn: 'Turn off', alt: 'Back to live' },
  };
  function setStage(v) {
    const was = st.stage || 'off';
    let extra;
    if (v === 'lobby' && was === 'off') {
      const n = D.nextShow, today = todayStr();
      const cur = shows.find((x) => x.id === st.showId);
      const guess = (cur && cur.date === today && cur.name) || (n && n.date === today && n.name) || (n && n.name) || '';
      const name = prompt('Name for tonight’s show (it’s saved with the setlist and fans’ feedback):', guess);
      if (name === null) return;
      extra = { show: { name: name.trim() || 'Show', date: today, songs: order.slice(), hidden: hiddenList().filter((x) => order.includes(x)) } };
    }
    if (v === 'ended') {
      if (!confirm('End the show? Fans see the thank-you screen and the feedback form.')) return;
      const played = order.filter((x) => !isHidden(x) || (st.revealed || []).includes(x));
      extra = { show: { songs: played } };
      stopListening();
    }
    if (v === 'off' && was === 'lobby' && !confirm('Close the lobby? Fans go back to “No show right now”.')) return;
    st.stage = v; if (v !== 'live') st.mode = 'lyrics';
    push(extra);
  }
  $('lbBtn').addEventListener('click', () => setStage({ off: 'lobby', lobby: 'live', live: 'ended', ended: 'off' }[st.stage || 'off']));
  $('lbAlt').addEventListener('click', () => setStage({ lobby: 'off', ended: 'live' }[st.stage]));

  /* ---- Lyrics follow: auto (listening) / manual / off ---- */
  document.querySelectorAll('[data-follow]').forEach((b) => b.addEventListener('click', () => {
    st.follow = b.dataset.follow;
    if (st.follow !== 'auto') stopListening();
    push();
  }));

  // Learned timing: while you tap lines by hand, the time between lines is recorded and kept per song (best of the last 3 runs).
  let byTimeline = false, confirmed = -1;
  let songT0 = null, tmpl = null, recent = [], heardStart = false, speechOK = false;   // song clock + learned sound   // last line confirmed by a tap or by the microphone
  let profiles = {}, recSong = null, recT0 = 0, recOffs = [], lastSong = null, lastLine = -1, anchorT = 0;
  // Pace: how fast the band is playing compared with the taught timing (1 = same). The song clock runs at this speed.
  let pace = 1, lastSync = null;
  const songPos = () => (Date.now() - songT0) * pace;
  function setPos(pos, learn) {
    const t = Date.now();
    // re-syncing (a tap or the microphone) also tells us if the band is ahead or behind: adjust the pace a little
    if (learn && lastSync && songT0 != null && t - lastSync.t > 6000 && pos - lastSync.pos > 4000) {
      const m = Math.max(0.75, Math.min(1.35, (pos - lastSync.pos) / (t - lastSync.t)));
      pace = Math.round((pace * 0.5 + m * 0.5) * 100) / 100;
    }
    songT0 = t - pos / pace; lastSync = { pos, t };
    drawPace();
  }
  function setPace(v) {
    const pos = songT0 != null ? songPos() : null;
    pace = Math.max(0.7, Math.min(1.4, Math.round(v * 100) / 100));
    if (pos != null) { songT0 = Date.now() - pos / pace; lastSync = { pos, t: Date.now() }; }
    drawPace();
  }
  function drawPace() {
    const pc = Math.round(pace * 100);
    $('paceVal').textContent = pc + '%';
    $('paceVal').dataset.dir = pc > 100 ? 'up' : pc < 100 ? 'down' : '';
    $('paceNote').textContent = pc > 100 ? 'Band is ahead of the taught timing: lines move sooner.' : pc < 100 ? 'Band is behind the taught timing: lines wait longer.' : 'Same speed as when the song was taught.';
  }
  $('paceDown').addEventListener('click', () => setPace(pace - 0.03));
  $('paceUp').addEventListener('click', () => setPace(pace + 0.03));
  $('paceReset').addEventListener('click', () => setPace(1));
  function trackLine() {
    if (st.song !== lastSong) {
      saveRun(); recSong = st.song; recOffs = []; recT0 = 0;
      songT0 = null; tmpl = null; heardStart = false; pace = 1; lastSync = null; drawPace();
      const p = profiles[st.song];
      if (p && p.sound) send({ t: 'profile', pin, action: 'sound', slug: st.song });
    } else if (st.line !== lastLine && !byTimeline && st.follow === 'auto') {
      // a tap (or the microphone) moved the line: line the song clock up with it
      const p = profiles[st.song];
      if (p && p.start && st.line >= 0 && p.offsets[st.line] != null) setPos(p.offsets[st.line], songT0 != null);
    }
    else if (st.line !== lastLine) {
      if (st.follow === 'manual' && st.line === lastLine + 1) {
        if (st.line === 0) { recT0 = now(); recOffs = [0]; }
        else if (recOffs.length === st.line) recOffs[st.line] = now() - recT0;
      } else if (st.line < lastLine) recOffs.length = Math.max(0, st.line + 1);
    }
    if (st.song !== lastSong || st.line !== lastLine) { anchorT = now(); if (!byTimeline) confirmed = st.line; }
    byTimeline = false;
    lastSong = st.song; lastLine = st.line;
  }
  function saveRun() {
    const n = recSong ? flat(recSong).length : 0;
    if (n >= 3 && recOffs.length >= Math.ceil(n * 0.6)) send({ t: 'profile', pin, action: 'save', slug: recSong, offsets: recOffs });
    recOffs = [];
  }

  // Listening: the phone's speech recognition hears the singer and moves to the line that matches best.
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false, heardWords = [];
  const STOP = new Set('the a an and or but to of in on at for with is it its im i me my you your we our be am are was were this that so oh yeah na la da no not do dont can just'.split(' '));
  const words = (t) => String(t).replace(/\([^()]*\)/g, ' ').toLowerCase().normalize('NFKD').replace(/[^a-z0-9' ]+/g, ' ').replace(/'/g, '').split(/\s+/).filter(Boolean);
  const content = (t) => words(t).filter((w) => w.length > 2 && !STOP.has(w));
  function stopListening() { listening = false; speechOK = false; try { rec && rec.stop(); } catch (e) {} try { window.ShavListen.stop(); } catch (e) {} $('micBtn').textContent = 'Start listening'; $('micState').textContent = 'Microphone off'; }
  async function startListening() {
    try { await window.ShavListen.start(onSound); listening = true; } catch (e) { $('micState').textContent = 'Microphone blocked. Allow it in the browser settings.'; }
    if (!SR) { $('micState').textContent = listening ? '🎤 Listening to the music (this browser can’t pick out words)' : 'This browser can’t listen. Use Chrome on Android, or Safari on iPhone.'; $('micBtn').textContent = listening ? 'Stop listening' : 'Start listening'; return; }
    rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.lang = 'en-US';
    rec.onresult = (e) => {
      speechOK = true;
      let txt = ''; for (let i = e.resultIndex; i < e.results.length; i++) txt += e.results[i][0].transcript + ' ';
      heardWords = words(txt).slice(-12);
      $('heard').textContent = heardWords.length ? '“…' + heardWords.join(' ') + '”' : '';
      matchSpeech();
    };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { stopListening(); $('micState').textContent = 'Microphone blocked. Allow it in the browser settings.'; } };
    rec.onend = () => { if (listening) { try { rec.start(); } catch (e) {} } };
    try { rec.start(); listening = true; $('micBtn').textContent = 'Stop listening'; $('micState').textContent = '🎤 Listening…'; } catch (e) {}
  }
  $('micBtn').addEventListener('click', () => (listening ? stopListening() : startListening()));
  $('startedBtn').addEventListener('click', () => { if (!st.song) return; lastSync = null; setPos(0); heardStart = true; confirmed = st.line; render(); });
  function matchSpeech() {
    if (st.follow !== 'auto' || !st.song || st.stage !== 'live') return;
    const lines = flat(st.song); if (!lines.length) return;
    const heard = new Set(heardWords);
    let best = -1, bestScore = 0;
    for (let j = Math.max(0, st.line - 1); j <= Math.min(lines.length - 1, st.line + 3); j++) {
      const cw = [...new Set(content(lines[j]))]; if (!cw.length) continue;
      const hit = cw.filter((w) => heard.has(w)).length;
      const score = hit / Math.min(4, cw.length) - (j > st.line + 1 ? 0.08 * (j - st.line - 1) : 0) - (j < st.line ? 0.15 : 0);
      if ((hit >= 2 || (cw.length === 1 && hit === 1)) && score > bestScore) { best = j; bestScore = score; }
    }
    if (best >= 0 && best !== st.line && bestScore >= 0.6) { st.line = best; heardWords = []; push(); }
  }
  // Hearing the band: compare the last 3 seconds with the song's taught recording
  const W = 15;
  function onSound(f) {
    recent.push(f); if (recent.length > W) recent.shift();
    if (recent.length < W || !tmpl || st.follow !== 'auto' || st.stage !== 'live' || !st.song) return;
    if (++soundTick % 5) return;   // about once a second
    const L = window.ShavListen, loud = recent.reduce((a, x) => a + x[12], 0) / W;
    if (songT0 == null) {
      if (loud < 3) return;
      const r = L.locate(recent, tmpl, 0, Math.min(tmpl.length, 45 * L.RATE));
      if (r.score >= 0.82) { lastSync = null; setPos((r.at + W) * 200); heardStart = true; confirmed = st.line; render(); }
    } else {
      const exp = Math.round(songPos() / 200) - W;
      const r = L.locate(recent, tmpl, exp - 30, exp + 30);
      if (r.score >= 0.8 && Math.abs(r.at - exp) > 5) setPos((r.at + W) * 200, true);
      if (r.score >= 0.8) confirmed = Math.max(confirmed, lineAt(songPos()));
    }
  }
  let soundTick = 0;
  const lineAt = (pos) => { const o = (profiles[st.song] || {}).offsets || []; let j = -1; for (let i = 0; i < o.length; i++) if (o[i] != null && o[i] <= pos) j = i; return j; };

  // Between matches, the learned timing keeps lines moving
  setInterval(() => {
    if (st.follow !== 'auto' || st.stage !== 'live' || !st.song) return;
    const p = profiles[st.song]; if (!p || !p.offsets) return;
    const n = flat(st.song).length;
    if (p.start && songT0 != null) {
      // taught song: lines follow the song clock (intro included)
      const target = Math.min(n - 1, lineAt(songPos()));
      if (target <= st.line) return;
      if (speechOK && !tmpl && target - confirmed > 2) return;   // without the song's sound, stay close to what was heard
      st.line = target; byTimeline = true; push();
      return;
    }
    if (st.line < 0) return;
    const o = p.offsets;
    if (st.line >= n - 1 || o[st.line + 1] == null || o[st.line] == null) return;
    if (listening && st.line - confirmed >= 2) return;   // never run more than 2 lines ahead of what was actually heard
    if ((now() - anchorT) * pace >= o[st.line + 1] - o[st.line]) { st.line++; byTimeline = true; push(); }
  }, 200);

  drawPace();

  /* ---- feedback (admin reads it under each saved show) ---- */
  function showFeedback(id, items) {
    const x = shows.find((y) => y.id === id);
    const avg = items.filter((i) => i.rating).reduce((a, i, _, arr) => a + i.rating / arr.length, 0);
    $('fbTitle').textContent = x ? `${x.name} · ${fmtDate(x.date)}` : 'Feedback';
    $('fbSum').textContent = items.length ? `${items.length} response${items.length > 1 ? 's' : ''}${avg ? ' · average ' + avg.toFixed(1) + ' ★' : ''}` : 'No feedback yet.';
    $('fbItems').innerHTML = items.slice().reverse().map((i) => `<li>${i.rating ? `<span class="st">${'★'.repeat(i.rating)}<i>${'★'.repeat(5 - i.rating)}</i></span>` : ''}${i.text ? `<p>${esc(i.text)}</p>` : ''}<small>${esc(i.name || 'Anonymous')} · ${new Date(i.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></li>`).join('');
    $('fbModal').hidden = false;
  }
  $('fbClose').addEventListener('click', () => { $('fbModal').hidden = true; });

  function render() {
    const S = STAGE[st.stage || 'off'];
    $('liveBar').dataset.stage = st.stage || 'off';
    $('lbTitle').textContent = S.title; $('lbSub').textContent = S.sub; $('lbBtn').textContent = S.btn;
    $('lbAlt').hidden = !S.alt; $('lbAlt').textContent = S.alt || '';
    document.querySelectorAll('[data-follow]').forEach((b) => b.classList.toggle('on', b.dataset.follow === st.follow));
    $('autoBox').hidden = st.follow !== 'auto';
    const pr = st.song && profiles[st.song];
    $('profInfo').textContent = !st.song ? 'Pick a song. Auto starts it when it hears the intro (if taught), or tap ▶ Song started now / Next line.'
      : pr && pr.start ? `Taught ${pr.taught}×${pr.sound ? ', knows how it sounds' : ''}. ` + (songT0 != null ? (heardStart ? '✓ Song clock running: lines follow the song.' : '✓ Song clock running.') : (pr.sound && tmpl ? 'Listening for the intro to start…' : 'Tap ▶ Song started now when the song begins.'))
      : pr ? `Learned timing from ${pr.runs} manual run${pr.runs > 1 ? 's' : ''}. Tap Next line for the first line; it keeps moving between matches. Teach it for intro and sound.`
      : 'Not learned yet. Teach it on the Teach page (admin), or follow it once in Manual mode.';
    $('startedBtn').hidden = !(pr && pr.start);
    const lines = st.song ? flat(st.song) : [];
    $('cSong').textContent = st.song ? songs[st.song].title : 'Pick a song';
    $('cPrev').textContent = lines[st.line - 1] || '';
    $('cCur').textContent = st.line < 0 ? (st.song ? '— intro (no line highlighted) —' : '') : (lines[st.line] || '');
    $('cNext').textContent = lines[st.line + 1] || (st.song && st.line >= lines.length - 1 ? '— end of song —' : '');
    $('bpm').textContent = st.bpm;
    const fl = st.fanLights !== false;
    $('fanLightsBtn').innerHTML = fl ? '📱 Fans’ own light buttons: <strong>Shown</strong><small>Tap to hide them and turn off fan-lit screens</small>' : '📱 Fans’ own light buttons: <strong>Hidden</strong><small>Tap to let fans light up their phones again</small>';
    $('fanLightsBtn').classList.toggle('off', !fl); $('fanLightsBtn').setAttribute('aria-pressed', fl);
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
