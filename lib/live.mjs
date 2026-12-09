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
  const songs = ctx.songs.map(s => ({ title: s.title, slug: s.slug, mood: s.mood || 'rock', bpm: +s.bpm || 0, stanzas: songStanzas(s.lyrics) }));
  return {
    base: ctx.base,
    server: String(st.liveServer || '').trim().replace(/\/$/, ''),
    setlistTitle: ctx.setlistTitle || 'Setlist',
    setlist: setlistSongs().map(s => s.slug),
    songs,
  };
}
const dataTag = () => `<script id="live-data" type="application/json">${JSON.stringify(liveData()).replace(/</g, '\\u003c')}</script>`;

export function renderLive(opts = {}) {
  const b = e(ctx.base), st = ctx.settings;
  return head(`Live Mode | ${st.siteTitle || 'Shavrock'}`, opts.version, `<meta name="description" content="Follow along with the lyrics live and join the Shavrock light show.">`) + `
<body class="live">
<div id="app">
  <header class="lv-top">
    <a class="lv-logo" href="${b}/" aria-label="Shavrock website"><img src="${b}/assets/img/logo-white.png" alt="Shavrock"></a>
    <span id="status" class="lv-status" data-state="off"><i></i><span>Lyrics</span></span>
    <button id="joinBtn" class="lv-join" type="button">Light show</button>
  </header>
  <nav id="setlist" class="lv-setlist" aria-label="Setlist"></nav>
  <main id="lyrics" class="lv-lyrics" aria-live="polite">
    <noscript><p>Turn on JavaScript for Live Mode, or read all the lyrics on the <a href="${b}/lyrics/">Lyrics page</a>.</p></noscript>
  </main>
  <button id="backLive" class="lv-back" type="button" hidden>● Back to live</button>
  <div id="joinPrompt" class="lv-prompt" hidden><button type="button" id="joinPromptBtn">🔥 The light show is on — <strong>tap to join</strong></button></div>
  <div id="show" class="lv-show" hidden>
    <canvas id="flame"></canvas>
    <div id="flash"></div>
    <p id="showMsg" class="lv-show-msg"></p>
    <button id="exitShow" class="lv-exit" type="button" aria-label="Back to lyrics">✕ Lyrics</button>
  </div>
  <div id="intro" class="lv-intro" hidden>
    <img src="${b}/assets/img/logo-white.png" alt="">
    <h1>Welcome to Live Mode</h1>
    <ul>
      <li>🎤 The lyrics follow the band in real time</li>
      <li>⚡ During solos your screen flashes with the beat</li>
      <li>🔥 For slow songs, wave your flame in the air</li>
    </ul>
    <p class="small">Turn your brightness up and keep this page open.</p>
    <button id="introGo" class="lv-btn" type="button">Let’s rock</button>
    <button id="introLyrics" class="lv-link" type="button">Just show me the lyrics</button>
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
      <button data-mode="solo" type="button">⚡ Solo flash</button>
      <button data-mode="flame" type="button">🔥 Flame</button>
      <button data-mode="blackout" type="button">⬛ Blackout</button>
    </div>
    <div class="ct-tempo">
      <button id="tap" class="ct-tap" type="button">TAP<br><small>tempo</small></button>
      <div><span id="bpm">120</span> BPM<br>
        <button id="bpmDown" type="button">−</button><button id="bpmUp" type="button">+</button>
      </div>
    </div>
    <h2 id="slTitle">Setlist</h2>
    <div class="ct-setlist" id="cSetlist"></div>
    <div id="adminBox" class="ct-admin" hidden>
      <h2>Show PIN for the crew</h2>
      <p class="ct-hint">Give this 6-digit PIN to whoever runs the screens tonight. It stops working 24 hours after you make it. Making a new one, or turning it off, signs out anyone using the old one.</p>
      <div class="ct-showpin"><span id="spPin">—</span><small id="spExp">No show PIN yet</small></div>
      <div class="ct-nav">
        <button id="spNew" class="ct-big ct-next" type="button">New show PIN</button>
        <button id="spClear" class="ct-big" type="button">Turn off</button>
      </div>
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
<script src="${b}/assets/js/control.js?v=${opts.version}"></script>
</body>
</html>
`;
}
