// Builds the Shavrock website into ./_site from the JSON files in ./content.
// Run with:  node build.mjs      (no packages needed)
import fs from 'node:fs';
import path from 'node:path';
import { ctx, renderPage, e, youtubeId } from './lib/render.mjs';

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
ctx.today = new Date().toLocaleDateString('en-CA', { timeZone: process.env.SITE_TZ || 'America/New_York' }); // YYYY-MM-DD

const slugify = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const reserved = new Set(['admin', 'assets', 'uploads', 'content', 'lib']);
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

const siteUrl = String(ctx.settings.siteUrl || '').replace(/\/$/, '');
if (siteUrl) {
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${live.map((p) => `  <url><loc>${e(siteUrl + '/' + (p.slug ? p.slug + '/' : ''))}</loc></url>`).join('\n')}\n</urlset>\n`);
}
fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nDisallow: /admin/\n${siteUrl ? `Sitemap: ${siteUrl}/sitemap.xml\n` : ''}`);
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

console.log(`Built ${live.length} pages into _site (today = ${ctx.today}, base = "${ctx.base}")`);
