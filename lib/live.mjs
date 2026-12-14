// Live Mode (fans) and Live Control (band/crew) pages.
import { ctx, e, songStanzas, setlistSongs } from './render.mjs';

function head(title, v, extra = '') {
  const b = e(ctx.base);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${e(title)}</title>
<meta name="theme-color" content="#000000">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="manifest" href="${b}/manifest.webmanifest">
<link rel="icon" href="${b}/assets/img/favicon.png">
<link rel="apple-touch-icon" href="${b}/assets/img/apple-touch-icon.png">
<link rel="preload" href="${b}/assets/fonts/oswald-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${b}/assets/css/live.css?v=${v}">
${extra}
</head>`;
}

function liveData() {
  const st = ctx.settings;
  const songs = ctx.songs.map(s => ({ title: s.title, slug: s.slug, artist: s.artist || '', mood: s.mood || 'rock', bpm: +s.bpm || 0, stanzas: songStanzas(s.lyrics) }));
  const next = (ctx.tour || []).filter(d => d.date >= ctx.today).sort((a, b) => a.date.localeCompare(b.date))[0];
  return {
    base: ctx.base,
    server: String(st.liveServer || '').trim().replace(/\/$/, ''),
    setlistTitle: ctx.setlistTitle || 'Setlist',
    setlist: setlistSongs().map(s => s.slug),
    hidden: (ctx.setlist || []).filter(x => x && x.hidden).map(x => x.song),
    songs,
    nextShow: next ? { date: next.date, time: next.time || '', name: [next.venue, next.city].filter(Boolean).join(', '), venue: next.venue || '', city: [next.city, next.region].filter(Boolean).join(', '), tickets: next.ticketUrl || '', notes: next.notes || '' } : null,
  };
}
const dataTag = () => `<script id="live-data" type="application/json">${JSON.stringify(liveData()).replace(/</g, '\\u003c')}</script>`;

export function renderLive(opts = {}) {
  const b = e(ctx.base), st = ctx.settings;
  return head(`Live Mode | ${st.siteTitle || 'Shavrock'}`, opts.version, `<meta name="description" content="Follow along with the lyrics live and join the Shavrock light show.">`) + `
<body class="live${String(st.liveServer || '').trim() ? ' off-air' : ''}">
<div id="app">
  <header class="lv-top">
    <a class="lv-logo" href="${b}/" aria-label="Shavrock website"><img src="${b}/assets/img/logo-white.png" alt="Shavrock"></a>
    <span id="status" class="lv-status" data-state="off"><i></i><span>Lyrics</span></span>
    <button id="autoBtn" class="lv-join lv-auto on" type="button" aria-pressed="true" title="Turn auto-scroll on or off">Auto-scroll</button>
    <button id="joinBtn" class="lv-join" type="button">Light show</button>
  </header>
  <section id="offAir" class="lv-off" hidden>
    <div class="lv-off-in">
      <p class="lv-off-dot"><i></i> Off air</p>
      <h1>No show right now</h1>
      <p>Live Mode opens when Shavrock is about to go on stage. At the show, scan the QR code or come back to this page.</p>
      <div id="offNext" class="lv-off-next" hidden></div>
      <p class="lv-off-links"><a href="${b}/lyrics/">Read the lyrics</a> · <a href="${b}/tour/">All tour dates</a> · <a href="${b}/">Shavrock website</a></p>
    </div>
  </section>
  <section id="lobby" class="lv-off" hidden>
    <div class="lv-off-in">
      <p class="lv-off-dot lobby"><i></i> Doors are open</p>
      <h1>Welcome to the show!</h1>
      <p id="lobbyShow" class="lv-show-name"></p>
      <p>Shavrock will be on stage soon. Keep this page open: the lyrics and the light show will start by themselves.</p>
      <div class="lv-warn" role="note">
        <p class="lv-warn-h">⚠️ Flashing lights warning</p>
        <p>The light show makes phone screens flash quickly. If you have epilepsy or are sensitive to flashing lights, please <strong>don’t join the light show</strong>. Choose lyrics only below, and look away from other people’s screens during the light show.</p>
        <label class="lv-warn-opt"><input type="checkbox" id="noLights"> <span>Lyrics only: never show the light show on this phone</span></label>
      </div>
      <ul class="lv-tips"><li>🔆 Turn your screen brightness up</li><li>🔕 Silence your phone</li><li>🔥 When the light show starts, hold your phone up high (unless you chose lyrics only)</li></ul>
    </div>
  </section>
  <section id="ended" class="lv-off" hidden>
    <div class="lv-off-in">
      <p class="lv-off-dot"><i></i> Show over</p>
      <h1>The show has ended</h1>
      <p class="lv-big">Thank you for coming to the show! We hope you enjoyed it 🤘</p>
      <p id="endedShow" class="lv-show-name"></p>
      <form id="fbForm" class="lv-fb">
        <p class="k">How was the show?</p>
        <div class="lv-stars" id="fbStars">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}</div>
        <textarea id="fbText" maxlength="1200" rows="4" placeholder="Tell us what you thought: favourite song, shout-outs, anything!"></textarea>
        <input id="fbName" maxlength="80" autocomplete="name" placeholder="Your name (optional)">
        <button class="lv-btn" type="submit" id="fbSend">Send feedback</button>
        <p id="fbMsg" class="lv-fb-msg"></p>
      </form>
      <div id="fbThanks" class="lv-fb-thanks" hidden><p>Thanks for the feedback! 🙏</p><p class="lv-fb-msg">Taking you to the merch store…</p></div>
      <a id="merchBtn" class="lv-btn lv-btn-alt" href="${b}/merch/">Visit the merch store</a>
    </div>
  </section>
  <nav id="setlist" class="lv-setlist" aria-label="Setlist"></nav>
  <div id="myFlame" class="lv-myflame" role="group" aria-label="Light up your phone"><span class="k">Light up</span><div id="myFlameOpts"></div></div>
  <main id="lyrics" class="lv-lyrics" aria-live="polite">
    <noscript><p>Turn on JavaScript for Live Mode, or read all the lyrics on the <a href="${b}/lyrics/">Lyrics page</a>.</p></noscript>
  </main>
  <button id="backLive" class="lv-back" type="button" hidden>● Back to live</button>
  <div id="joinPrompt" class="lv-prompt" hidden><button type="button" id="joinPromptBtn">🔥 The light show is on — <strong>tap to join</strong><small>⚠️ Flashing lights</small></button><button type="button" id="noThanks" class="lv-prompt-no">No thanks, lyrics only</button></div>
  <div id="heads" class="lv-heads" hidden role="alertdialog" aria-live="assertive">
    <div class="lv-heads-in">
      <p id="headsIcon" class="lv-heads-icon">🔥</p>
      <p id="headsTitle" class="lv-heads-title">Light show starting</p>
      <p class="lv-heads-count"><span id="headsN">3</span></p>
      <p id="headsSub" class="lv-heads-sub">Hold your phone up high</p>
      <p class="lv-heads-warn">⚠️ Flashing lights</p>
      <button id="headsGo" class="lv-btn" type="button">Start now</button>
      <button id="headsNo" class="lv-link" type="button">Stay on lyrics</button>
    </div>
  </div>
  <div id="show" class="lv-show" hidden>
    <canvas id="flame"></canvas>
    <div id="flash"></div>
    <p id="showMsg" class="lv-show-msg"></p>
    <button id="exitShow" class="lv-exit" type="button" aria-label="Back to lyrics">✕ Lyrics</button>
    <button id="lookBtn" class="lv-exit lv-look" type="button" hidden>Change light</button>
  </div>
  <div id="intro" class="lv-intro" hidden>
    <img src="${b}/assets/img/logo-white.png" alt="">
    <h1>Welcome to Live Mode</h1>
    <ul>
      <li>🎤 The lyrics follow the band in real time</li>
      <li>⚡ During solos your screen flashes with the beat</li>
      <li>🔥 For slow songs, wave your flame in the air</li>
    </ul>
    <p class="lv-warn-mini">⚠️ The light show uses flashing lights. If you have epilepsy or are sensitive to flashing lights, choose <strong>lyrics only</strong>.</p>
    <p class="small">Turn your brightness up and keep this page open.</p>
    <button id="introGo" class="lv-btn" type="button">Let’s rock</button>
    <button id="introLyrics" class="lv-link" type="button">Lyrics only (no light show)</button>
  </div>
</div>
${dataTag()}
<script src="${b}/assets/js/live.js?v=${opts.version}"></script>
<script>if('serviceWorker' in navigator)navigator.serviceWorker.register('${b}/sw.js').catch(()=>{})</script>
</body>
</html>
`;
}

export function renderControl(opts = {}) {
  const b = e(ctx.base);
  return head('Live Control | Shavrock', opts.version, '<meta name="robots" content="noindex, nofollow">') + `
<body class="control">
<div id="ctl">
  <header class="ct-top">
    <img src="${b}/assets/img/logo-white.png" alt="Shavrock">
    <span id="cStatus" class="lv-status" data-state="off"><i></i><span>Offline</span></span>
    <span id="cCount" class="ct-count"></span>
  </header>
  <section id="pinBox" class="ct-pin" hidden>
    <h1>Live Control</h1>
    <p>Enter tonight’s show PIN (or the admin PIN) to control everyone’s screens.</p>
    <input id="pin" type="password" inputmode="text" autocomplete="current-password" placeholder="PIN">
    <button id="pinGo" class="lv-btn" type="button">Unlock</button>
    <p id="pinMsg" class="ct-msg"></p>
  </section>
  <section id="panel" class="ct-panel" hidden>
    <div id="liveBar" class="ct-livebar" data-stage="off">
      <div><strong id="lbTitle">Show is off</strong><small id="lbSub"></small></div>
      <div class="ct-lbbtns"><button id="lbAlt" class="alt" type="button" hidden></button><button id="lbBtn" type="button">Open lobby</button></div>
    </div>
    <div class="ct-follow">
      <p class="ct-looks-h">Lyrics follow</p>
      <div class="ct-seg" id="followSeg">
        <button data-follow="auto" type="button">🎤 Auto<small>Listens and follows</small></button>
        <button data-follow="manual" type="button">👆 Manual<small>You tap each line</small></button>
        <button data-follow="off" type="button">📜 Off<small>Fans scroll freely</small></button>
      </div>
      <div id="autoBox" class="ct-auto" hidden>
        <div class="ct-auto-row"><button id="micBtn" type="button" class="ct-small">Start listening</button><button id="startedBtn" type="button" class="ct-small">▶ Song started now</button><span id="micState" class="ct-hint">Microphone off</span></div>
        <div class="ct-pace"><span class="k">Pace</span><button id="paceDown" type="button">− Slower</button><strong id="paceVal">100%</strong><button id="paceUp" type="button">Faster +</button><button id="paceReset" type="button" class="r">Reset</button></div>
        <p id="paceNote" class="ct-hint"></p>
        <p class="ct-hint">Playing faster or slower than when the song was taught? Nudge the pace. Tapping <strong>Next line</strong> or <strong>Back</strong> puts the lyrics right back on the line you’re singing and adjusts the pace by itself.</p>
        <p id="heard" class="ct-heard"></p>
        <p id="profInfo" class="ct-hint"></p>
      </div>
    </div>
    <div class="ct-now">
      <p class="ct-song" id="cSong">Pick a song</p>
      <p class="ct-line prev" id="cPrev"></p>
      <p class="ct-line cur" id="cCur"></p>
      <p class="ct-line next" id="cNext"></p>
    </div>
    <div class="ct-nav">
      <button id="bPrev" class="ct-big" type="button">◀ Back</button>
      <button id="bNext" class="ct-big ct-next" type="button">Next line ▶</button>
    </div>
    <p class="ct-hint">Bluetooth page-turner pedals, arrow keys, Page Up/Down or Space work too.</p>
    <h2>Screens</h2>
    <div class="ct-modes" id="modes">
      <button data-mode="lyrics" type="button">🎤 Lyrics</button>
      <button data-mode="solo" type="button">⚡ Flash</button>
      <button data-mode="flame" type="button">🔥 Slow song</button>
      <button data-mode="blackout" type="button">⬛ Blackout</button>
    </div>
    <button id="fanLightsBtn" class="ct-fanl" type="button" aria-pressed="true"></button>
    <div class="ct-looks" id="looksFlash" data-for="solo">
      <p class="ct-looks-h">Flash style</p>
      <div><button data-flash="classic" type="button">Classic<small>Band colours on the beat</small></button>
      <button data-flash="strobe" type="button">Strobe<small>More intense · white hits</small></button>
      <button data-flash="sparkle" type="button">Sparkle<small>Crowd twinkles, every phone different</small></button>
      <button data-flash="pulse" type="button">Pulse<small>Gentle · soft breathing glow</small></button>
      <button data-flash="wash" type="button">Colour wash<small>Gentle · slow colour fades</small></button></div>
    </div>
    <div class="ct-looks" id="looksSlow" data-for="flame">
      <p class="ct-looks-h">Slow song style</p>
      <div><button data-slow="flame" type="button">Flame<small>Classic lighter flame</small></button>
      <button data-slow="candle" type="button">Candle<small>Candle with a small flame</small></button>
      <button data-slow="bigflame" type="button">Big flame<small>Larger, higher on the screen</small></button>
      <button data-slow="white" type="button">White light<small>Plain white screen</small></button></div>
    </div>
    <div class="ct-fab" role="group" aria-label="Tempo">
      <button id="bpmDown" type="button" aria-label="Slower">−</button>
      <button id="tap" type="button" aria-label="Tap the tempo"><span id="bpm">120</span><small>BPM · TAP</small></button>
      <button id="bpmUp" type="button" aria-label="Faster">+</button>
    </div>
    <div class="ct-slhead"><h2 id="slTitle">Setlist</h2><button id="slEdit" class="ct-small" type="button" hidden>Edit setlist</button></div>
    <p id="slNote" class="ct-hint" hidden>Changed for tonight from this screen.</p>
    <div class="ct-setlist" id="cSetlist"></div>
    <div id="encBox" class="ct-sladd ct-enc"><select id="encAdd"><option value="">+ Add an extra / encore song…</option></select>
      <p class="ct-hint">Fans only see a song once it’s added here. Making a new show PIN clears tonight’s extra songs.</p></div>
    <div id="showsBox" class="ct-shows" hidden>
      <h2>Saved shows</h2>
      <p class="ct-hint" id="shCur">Save tonight’s setlist (with any extra songs) so you have a record and can use it again.</p>
      <div class="ct-savebar">
        <input id="shName" type="text" maxlength="100" placeholder="Show name, e.g. MMAE, Baltimore">
        <input id="shDate" type="date">
        <button id="shSave" class="ct-small" type="button">Save as new show</button>
      </div>
      <button id="shUpdate" class="ct-small ct-upd" type="button" hidden>Save changes to this show</button>
      <ol id="shList" class="ct-shlist"></ol>
    </div>
    <div id="fbModal" class="ct-modal" hidden><div class="ct-modal-in">
      <button id="fbClose" class="ct-modal-x" type="button" aria-label="Close">&times;</button>
      <h2 id="fbTitle">Feedback</h2><p id="fbSum" class="ct-hint"></p><ol id="fbItems" class="ct-fblist"></ol>
    </div></div>
    <div id="slEditor" class="ct-sleditor" hidden>
      <p class="ct-hint">Reorder, remove or add songs. Saving updates every fan’s phone right away. The website’s Lyrics page keeps its own setlist.</p>
      <ol id="slRows"></ol>
      <div class="ct-sladd"><select id="slAdd"><option value="">+ Add a song…</option></select></div>
      <div class="ct-nav ct-slbtns">
        <button id="slSave" class="ct-big ct-next" type="button">Save for everyone</button>
        <button id="slCancel" class="ct-big" type="button">Cancel</button>
      </div>
      <button id="slReset" class="lv-link" type="button">Go back to the website’s setlist</button>
    </div>
    <div id="adminBox" class="ct-admin" hidden>
      <h2>Show PIN for the crew</h2>
      <p class="ct-hint">Give this 6-digit PIN to whoever runs the screens tonight. It stops working 24 hours after you make it. Making a new one, or turning it off, signs out anyone using the old one.</p>
      <div class="ct-showpin"><span id="spPin">—</span><small id="spExp">No show PIN yet</small></div>
      <div class="ct-nav">
        <button id="spNew" class="ct-big ct-next" type="button">New show PIN</button>
        <button id="spClear" class="ct-big" type="button">Turn off</button>
      </div>
      <p class="ct-hint"><a href="${b}/live/teach/">🎓 Teach songs for Auto follow</a> · <a href="${b}/admin/stats/">📈 Website visitor stats</a></p>
    </div>
    <p id="roleNote" class="ct-hint"></p>
    <button id="lock" class="lv-link" type="button">Lock / change PIN</button>
  </section>
  <section id="noServer" class="ct-pin" hidden>
    <h1>Live sync isn’t set up yet</h1>
    <p>Add the live server address in the admin panel under <strong>Site Settings → Live server</strong>. Fans can still read the lyrics in Live Mode.</p>
  </section>
</div>
${dataTag()}
<script src="${b}/assets/js/listen.js?v=${opts.version}"></script>
<script src="${b}/assets/js/control.js?v=${opts.version}"></script>
</body>
</html>
`;
}

/* Private visitor stats page (/admin/stats/) — needs the admin PIN */
export function renderStats(opts = {}) {
  const b = e(ctx.base);
  const server = String(ctx.settings.liveServer || '').trim().replace(/\/$/, '');
  return head('Visitor stats | Shavrock', opts.version, '<meta name="robots" content="noindex, nofollow">') + `
<body class="control stats">
<div id="ctl">
  <header class="ct-top">
    <img src="${b}/assets/img/logo-white.png" alt="Shavrock">
    <span class="ct-count">Visitor stats</span>
  </header>
  <section id="pinBox" class="ct-pin">
    <h1>Visitor stats</h1>
    <p>Enter the admin PIN to see how many people are visiting the site.</p>
    <input id="pin" type="password" autocomplete="current-password" placeholder="Admin PIN">
    <button id="pinGo" class="lv-btn" type="button">Show stats</button>
    <p id="pinMsg" class="ct-msg"></p>
  </section>
  <section id="panel" class="ct-panel st-panel" hidden>
    <div class="st-range" role="tablist"><button data-days="7" type="button">7 days</button><button data-days="30" type="button" class="on">30 days</button><button data-days="90" type="button">90 days</button></div>
    <div class="st-cards" id="cards"></div>
    <h2>Visitors per day</h2>
    <div class="st-chart" id="chart"></div>
    <h2>Live show</h2>
    <div class="st-cards" id="liveCards"></div>
    <ol class="st-list st-live" id="liveUse"></ol>
    <div id="liveNights"></div>
    <p class="ct-hint">Each phone counts once a day for each item. “At a show” means the phone was on the live page while the lobby or show was open. “Followed the lyrics” means at least 30 seconds on the lyrics during the show; “Light show” means the band’s light show was on their screen. Counting started Dec 13, 2026; anything before that isn’t included.</p>
    <div class="st-cols">
      <div><h2>Top pages</h2><ol class="st-list" id="pages"></ol></div>
      <div><h2>Where visitors came from</h2><ol class="st-list" id="refs"></ol></div>
    </div>
    <p class="ct-hint">A visitor is one browser on one day; views count every page opened. Search engines and bots are left out. Nothing personal is stored. Times are US Eastern.</p>
    <button id="lock" class="lv-link" type="button">Lock</button>
  </section>
  ${server ? '' : '<section class="ct-pin"><h1>Not set up</h1><p>Add the live server address in Site Settings first.</p></section>'}
</div>
<script>
(() => {
  const S = ${JSON.stringify(server)};
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nf = new Intl.NumberFormat();
  let pin = sessionStorage.getItem('shav-stats-pin') || '', data = null, days = 30;
  if (!S) { $('pinBox').hidden = true; return; }
  async function load() {
    $('pinMsg').textContent = 'Loading…';
    try {
      const r = await fetch(S + '/stats', { method: 'POST', body: JSON.stringify({ pin }) });
      const j = await r.json();
      if (!j.ok) throw new Error('pin');
      sessionStorage.setItem('shav-stats-pin', pin);
      data = j; $('pinBox').hidden = true; $('panel').hidden = false; draw();
    } catch (e) {
      sessionStorage.removeItem('shav-stats-pin');
      $('pinBox').hidden = false; $('panel').hidden = true;
      $('pinMsg').textContent = e.message === 'pin' ? 'That PIN didn’t work.' : 'Couldn’t reach the server. Try again.';
    }
  }
  const fmtDay = (d, o) => new Date(d + 'T12:00:00').toLocaleDateString([], o);
  function draw() {
    const rows = data.rows.slice(-days);
    const sum = (k, rs = rows) => rs.reduce((a, r) => a + r[k], 0);
    const today = data.rows[data.rows.length - 1];
    $('cards').innerHTML = [
      ['Today', today.visitors, nf.format(today.views) + ' views'],
      ['Last ' + days + ' days', sum('visitors'), nf.format(sum('views')) + ' views'],
      ['All time', data.total.u, nf.format(data.total.v) + ' views' + (data.total.since ? ' · since ' + fmtDay(data.total.since, { month: 'short', day: 'numeric', year: 'numeric' }) : '')],
    ].map(([h, n, sub]) => '<div class="st-card"><p>' + h + '</p><strong>' + nf.format(n) + '</strong><small>' + sub + '</small></div>').join('');
    const max = Math.max(1, ...rows.map((r) => r.visitors));
    $('chart').style.setProperty('--n', rows.length);
    $('chart').innerHTML = rows.map((r, i) => {
      const lab = (i === 0 || i === rows.length - 1 || (rows.length <= 7) || i % Math.ceil(rows.length / 6) === 0) ? fmtDay(r.day, { month: 'short', day: 'numeric' }) : '';
      return '<div class="st-bar" title="' + fmtDay(r.day, { weekday: 'short', month: 'short', day: 'numeric' }) + ': ' + r.visitors + ' visitors, ' + r.views + ' views"><i style="height:' + (r.visitors / max * 100).toFixed(1) + '%"></i><span>' + lab + '</span></div>';
    }).join('') + '<b class="st-max">' + nf.format(max) + '</b>';
    // ---- Live show usage
    const L = (k, rs = rows) => rs.reduce((a, r) => a + ((r.live || {})[k] || 0), 0);
    const att = L('att');
    $('liveCards').innerHTML = [
      ['Live page visitors', L('v'), 'Phones that opened shavrock.com/live'],
      ['At a show', att, 'On the live page during a show'],
      ['Came back later', L('back'), 'Returned on another day for the lyrics'],
    ].map(([h, n, sub]) => '<div class="st-card"><p>' + h + '</p><strong>' + nf.format(n) + '</strong><small>' + sub + '</small></div>').join('');
    const pc = (n) => att ? ' <em>' + Math.round(n / att * 100) + '%</em>' : '';
    const use = [['🎤 Followed the lyrics', L('ly')], ['🔥 Light show on their phone', L('ls')], ['📱 Lit up their own phone', L('own')], ['⚠️ Chose lyrics only', L('lo')]];
    const topU = Math.max(1, att, ...use.map((u) => u[1]));
    $('liveUse').innerHTML = use.map(([h, n]) => '<li><span>' + h + pc(n) + '</span><b>' + nf.format(n) + '</b><i style="width:' + (n / topU * 100).toFixed(1) + '%"></i></li>').join('');
    const nights = rows.filter((r) => (r.live || {}).att).reverse();
    $('liveNights').innerHTML = nights.length ? '<h2>Show nights</h2><div class="st-tablewrap"><table class="st-table"><thead><tr><th>Night</th><th>At show</th><th>Lyrics</th><th>Light show</th><th>Own light</th><th>Lyrics only</th></tr></thead><tbody>'
      + nights.map((r) => { const x = r.live; return '<tr><td>' + fmtDay(r.day, { weekday: 'short', month: 'short', day: 'numeric' }) + '</td><td>' + (x.att || 0) + '</td><td>' + (x.ly || 0) + '</td><td>' + (x.ls || 0) + '</td><td>' + (x.own || 0) + '</td><td>' + (x.lo || 0) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '';
    const tally = (k) => { const t = {}; rows.forEach((r) => Object.entries(r[k] || {}).forEach(([x, n]) => { t[x] = (t[x] || 0) + n; })); return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 10); };
    const list = (el, items, empty) => { const top = items[0]?.[1] || 1; $(el).innerHTML = items.length ? items.map(([x, n]) => '<li><span>' + esc(el === 'pages' && x === '/' ? 'Home' : x) + '</span><b>' + nf.format(n) + '</b><i style="width:' + (n / top * 100).toFixed(1) + '%"></i></li>').join('') : '<li class="empty">' + empty + '</li>'; };
    list('pages', tally('pages'), 'No visits yet');
    list('refs', tally('refs'), 'Mostly direct visits so far');
    document.querySelectorAll('.st-range button').forEach((b) => b.classList.toggle('on', +b.dataset.days === days));
  }
  document.querySelectorAll('.st-range button').forEach((b) => b.addEventListener('click', () => { days = +b.dataset.days; draw(); }));
  $('pinGo').addEventListener('click', () => { pin = $('pin').value.trim(); load(); });
  $('pin').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('pinGo').click(); });
  $('lock').addEventListener('click', () => { sessionStorage.removeItem('shav-stats-pin'); pin = ''; $('pin').value = ''; $('pinMsg').textContent = ''; $('panel').hidden = true; $('pinBox').hidden = false; });
  if (pin) load();
})();
</script>
</body>
</html>
`;
}

/* Teach page (/live/teach/): the admin teaches Live Mode how each song goes. Nothing here reaches fans. */
export function renderTeach(opts = {}) {
  const b = e(ctx.base);
  const server = String(ctx.settings.liveServer || '').trim().replace(/\/$/, '');
  const data = { server, setlist: setlistSongs().map(s => s.slug), songs: ctx.songs.map(s => ({ title: s.title, slug: s.slug, artist: s.artist || '', lines: songStanzas(s.lyrics).flat() })).filter(s => s.lines.length) };
  return head('Teach songs | Shavrock', opts.version, '<meta name="robots" content="noindex, nofollow">') + `
<body class="control teach">
<div id="ctl">
  <header class="ct-top">
    <img src="${b}/assets/img/logo-white.png" alt="Shavrock">
    <span id="cStatus" class="lv-status" data-state="off"><i></i><span>Offline</span></span>
    <span class="ct-count">🎓 Teach</span>
  </header>
  <section id="pinBox" class="ct-pin" hidden>
    <h1>Teach songs</h1>
    <p>Enter the admin PIN.</p>
    <input id="pin" type="password" autocomplete="current-password" placeholder="Admin PIN">
    <button id="pinGo" class="lv-btn" type="button">Unlock</button>
    <p id="pinMsg" class="ct-msg"></p>
  </section>
  <section id="panel" class="ct-panel" hidden>
    <p class="ct-hint tc-note">Teach Live Mode how each song goes so <strong>Auto</strong> can follow along. Fans never see this page, so you can teach at rehearsal or during a real show while someone else runs the controller.</p>
    <div class="tc-step"><span>1</span><div><label for="song">Song</label><select id="song"></select><p id="songInfo" class="ct-hint"></p></div></div>
    <div class="tc-step"><span>2</span><div><label>Teach from</label>
      <div class="ct-seg tc-src" id="srcSeg"><button data-src="live" type="button" class="on">🎸 Live band<small>Rehearsal or show</small></button><button data-src="video" type="button">▶️ A video<small>YouTube recording</small></button></div>
      <div id="videoBox" class="tc-video" hidden>
        <div class="tc-url"><input id="vidUrl" type="url" placeholder="Paste a YouTube link to one of your concerts"><button id="vidLoad" class="ct-small" type="button">Load</button></div>
        <div class="tc-frame"><div id="ytPlayer"></div></div>
        <p class="ct-hint">A whole concert is fine: skip to a song, pick which song it is, and press <strong>▶ starts here</strong> at its first note. Timing follows the video, so you can pause, rewind or skip. Keep it at normal speed.</p>
        <div id="marks" class="tc-marks" hidden><p class="k">Songs taught from this video <small>(tap to jump there)</small></p><div id="markList"></div></div>
      </div></div></div>
    <div class="tc-step"><span>3</span><div><label>Listening</label>
      <div class="ct-auto-row"><button id="micBtn" class="ct-small" type="button">Turn on microphone</button><button id="tabBtn" class="ct-small" type="button" hidden>Listen to this tab instead</button><span class="tc-meter"><i id="meter"></i></span></div>
      <p id="micMsg" class="ct-hint">Put the phone near the speakers, or plug in a feed from the sound desk for best results.</p></div></div>
    <div class="tc-step"><span>4</span><div>
      <div id="before">
        <div id="vidSong" class="tc-which" hidden><label for="song2">Which song is playing in the video?</label><select id="song2"></select></div>
        <button id="startBtn" class="tc-start" type="button">▶ Start song</button>
        <p class="ct-hint">Tap the moment the song begins (the first note of the intro). Then tap <strong>Next line</strong> each time a line starts being sung. A Bluetooth pedal or the arrow keys work too.</p>
      </div>
      <div id="during" hidden>
        <div class="tc-which tc-which-now"><label for="songNow">Teaching</label><select id="songNow"></select><small id="songLock" class="ct-hint"></small></div>
        <p class="tc-clock" id="clock">0:00</p>
        <div class="ct-now"><p class="ct-song" id="tSong"></p><p class="ct-prev" id="tPrev"></p><p class="ct-cur" id="tCur"></p><p class="ct-next" id="tNext"></p></div>
        <div class="ct-nav"><button id="bPrev" class="ct-big" type="button">◀ Back</button><button id="bNext" class="ct-big ct-next" type="button">Next line ▶</button></div>
        <div class="ct-nav tc-end"><button id="finishBtn" class="ct-big ct-next" type="button">■ Song finished: save</button><button id="discardBtn" class="ct-big" type="button">Discard</button></div>
      </div>
      <p id="saved" class="tc-saved" hidden></p>
    </div></div>
    <button id="forgetBtn" class="lv-link" type="button">Forget everything learned for this song</button>
    <p class="ct-hint"><a href="${b}/live/control/">← Back to the control screen</a></p>
  </section>
  ${server ? '' : '<section class="ct-pin"><h1>Not set up</h1><p>Add the live server address in Site Settings first.</p></section>'}
</div>
<script id="live-data" type="application/json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script src="${b}/assets/js/listen.js?v=${opts.version}"></script>
<script src="${b}/assets/js/teach.js?v=${opts.version}"></script>
</body>
</html>
`;
}
