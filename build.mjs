// Builds the Shavrock website into ./_site from the JSON files in ./content.
// Run with:  node build.mjs      (no packages needed)
import fs from 'node:fs';
import path from 'node:path';
import { ctx, renderPage, e, youtubeId } from './lib/render.mjs';
import { renderLive, renderControl, renderStats, renderTeach } from './lib/live.mjs';

const ROOT = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const OUT = path.join(ROOT, '_site');
const read = (f, key, dflt) => {
  try { const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', f), 'utf8')); return key ? (j[key] ?? dflt) : j; }
  catch (err) { console.error(`Could not read content/${f}: ${err.message}`); process.exit(1); }
};

ctx.base = (process.env.BASE_PATH || '').replace(/\/$/, '');
ctx.settings = read('settings.json');
ctx.tour = read('tour.json', 'shows', []);
ctx.gallery = read('gallery.json', 'photos', []);
ctx.merch = read('merch.json', 'items', []);
const slugifyS = (s) => String(s || '').toLowerCase().replace(/&/g, 'and').trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
ctx.songs = read('songs.json', 'songs', []).filter((s) => s.title).map((s) => ({ ...s, slug: slugifyS(s.slug || s.title) }));
const setlistFile = read('setlist.json', null, {});
ctx.setlist = (setlistFile.songs || []).map((x) => slugifyS(typeof x === 'string' ? x : x.song));
ctx.setlistTitle = setlistFile.title || 'Setlist';
ctx.reviews = read('reviews.json', 'reviews', []);
ctx.media = read('media.json', 'items', []);
ctx.today = new Date().toLocaleDateString('en-CA', { timeZone: process.env.SITE_TZ || 'America/New_York' }); // YYYY-MM-DD

const slugify = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const reserved = new Set(['admin', 'assets', 'uploads', 'content', 'lib', 'live', 'worker']);
let pages = read('pages.json', 'pages', []);
const seen = new Set(); let home = false;
pages = pages.map((p) => {
  let slug = slugify(p.slug);
  if (!slug) { if (home) slug = slugify(p.title) || 'page'; else home = true; }
  if (reserved.has(slug)) slug += '-page';
  let s = slug, n = 2; while (slug && seen.has(slug)) slug = `${s}-${n++}`;
  seen.add(slug);
  return { ...p, slug, title: p.title || 'Untitled', sections: Array.isArray(p.sections) ? p.sections : [] };
});
if (!pages.length) { console.error('content/pages.json has no pages'); process.exit(1); }
if (!home) pages[0].slug = '';
const live = pages.filter((p) => p.visible !== false || !p.slug);
const nav = live.filter((p) => !p.hideFromNav);

// ---- Live YouTube numbers (optional: needs a free YouTube Data API key in the YOUTUBE_API_KEY secret)
async function loadYouTube() {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) { console.log('YouTube: no API key set, using fallback numbers'); return; }
  const ids = new Set();
  const walk = (v) => {
    if (typeof v === 'string') {
      const id = youtubeId(v); if (id) ids.add(id);
      for (const m of v.matchAll(/\{views:([\w-]+)/g)) ids.add(m[1]);
    } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(pages);
  const get = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return r.json(); };
  try {
    const channelId = ctx.settings.youtubeChannelId;
    if (channelId) {
      const j = await get(`https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${encodeURIComponent(channelId)}&key=${key}`);
      ctx.yt.channel = j.items?.[0]?.statistics || null;
    }
    const list = [...ids];
    for (let i = 0; i < list.length; i += 50) {
      const j = await get(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${list.slice(i, i + 50).join(',')}&key=${key}`);
      for (const it of j.items || []) ctx.yt.videos[it.id] = Number(it.statistics?.viewCount || 0);
    }
    console.log(`YouTube: channel views ${ctx.yt.channel?.viewCount ?? 'n/a'}, ${Object.keys(ctx.yt.videos).length} videos`);
  } catch (err) {
    console.warn('YouTube: could not load numbers (' + err.message.slice(0, 200) + '), using fallbacks');
  }
}
await loadYouTube();

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const dir of ['assets', 'uploads', 'admin']) {
  if (fs.existsSync(path.join(ROOT, dir))) fs.cpSync(path.join(ROOT, dir), path.join(OUT, dir), { recursive: true });
}

const version = Date.now().toString(36);
for (const p of live) {
  const dir = path.join(OUT, p.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), renderPage(p, nav, { version }));
}

// 404 page
fs.writeFileSync(path.join(OUT, '404.html'), renderPage({ slug: '404', title: 'Page not found', sections: [
  { type: 'hero', height: 'short', image: '/uploads/band-photo.jpg', heading: 'Page not found', subheading: 'That page took a wrong turn on tour.', buttons: [{ label: 'Back to home', url: '/', style: 'primary' }] },
] }, nav, { version }));

// Live Mode (fans) + Live Control (band)
fs.mkdirSync(path.join(OUT, 'live', 'control'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'live', 'index.html'), renderLive({ version }));
fs.writeFileSync(path.join(OUT, 'live', 'control', 'index.html'), renderControl({ version }));
fs.mkdirSync(path.join(OUT, 'live', 'teach'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'live', 'teach', 'index.html'), renderTeach({ version }));
fs.mkdirSync(path.join(OUT, 'admin', 'stats'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'admin', 'stats', 'index.html'), renderStats({ version }));

// Installable app (PWA) + offline support
const B = ctx.base;
fs.writeFileSync(path.join(OUT, 'manifest.webmanifest'), JSON.stringify({
  name: ctx.settings.siteTitle || 'Shavrock', short_name: ctx.settings.siteTitle || 'Shavrock',
  description: 'Lyrics, live light show, tour dates and music from Shavrock.',
  start_url: `${B}/live/`, scope: `${B}/`, display: 'standalone', background_color: '#05030a', theme_color: '#000000',
  icons: [192, 512].map((n) => ({ src: `${B}/assets/img/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })),
}, null, 2));
const precache = ['/', '/live/', '/lyrics/', '/assets/css/site.css', '/assets/css/live.css', '/assets/js/site.js', '/assets/js/live.js',
  '/assets/img/logo-white.png', '/assets/img/favicon.png', '/assets/fonts/oswald-latin-600-normal.woff2', '/assets/fonts/oswald-latin-700-normal.woff2',
  '/assets/fonts/inter-latin-400-normal.woff2', '/assets/fonts/inter-latin-500-normal.woff2', '/assets/fonts/inter-latin-600-normal.woff2'].map((u) => B + u);
fs.writeFileSync(path.join(OUT, 'sw.js'), `// Shavrock offline support (build ${version})
const CACHE = 'shavrock-${version}';
const PRECACHE = ${JSON.stringify(precache)};
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })))).catch(() => {}).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request; const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('${B}/admin')) return;
  if (r.mode === 'navigate') { // pages: network first, fall back to the saved copy (venues often have bad signal)
    e.respondWith(fetch(r).then((res) => { const c = res.clone(); caches.open(CACHE).then((x) => x.put(r, c)); return res; }).catch(() => caches.match(r).then((m) => m || caches.match('${B}/live/'))));
    return;
  }
  e.respondWith(caches.match(r, { ignoreSearch: true }).then((m) => m || fetch(r).then((res) => { if (res.ok && /\/(assets|uploads)\//.test(u.pathname)) { const c = res.clone(); caches.open(CACHE).then((x) => x.put(r, c)); } return res; })));
});
`);

const siteUrl = String(ctx.settings.siteUrl || '').replace(/\/$/, '');
if (siteUrl) {
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${live.map((p) => `  <url><loc>${e(siteUrl + '/' + (p.slug ? p.slug + '/' : ''))}</loc></url>`).join('\n')}\n</urlset>\n`);
}
fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nDisallow: /admin/\nDisallow: /live/control/\nDisallow: /live/teach/\n${siteUrl ? `Sitemap: ${siteUrl}/sitemap.xml\n` : ''}`);
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

console.log(`Built ${live.length} pages into _site (today = ${ctx.today}, base = "${ctx.base}")`);
