// Shavrock static site renderer: turns the JSON in /content into HTML.
export const ctx = { base: '', settings: {}, tour: [], gallery: [], merch: [], songs: [], setlist: [], reviews: [], media: [], today: '', yt: { channel: null, videos: {} } };

/* ---------- YouTube numbers ---------- */
export function youtubeId(url) {
  const m = String(url || '').match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{6,})/);
  return m ? m[1] : '';
}
export function fmtCount(n) {
  n = Number(n);
  if (!isFinite(n) || n <= 0) return '';
  if (n >= 1e6) return (Math.floor(n / 1e5) / 10).toString().replace(/\.0$/, '') + 'M';
  if (n >= 1e4) return Math.floor(n / 1e3) + 'K';
  return n.toLocaleString('en-US');
}
// Replaces {youtubeViews}, {youtubeSubscribers} and {views:VIDEO_ID} with live numbers.
// Text after "|" is used when live numbers aren't available, e.g. {views:abc123|1M+}
export function fillTokens(str) {
  return String(str ?? '').replace(/\{(youtubeViews|youtubeSubscribers|views:([\w-]+))(?:\|([^}]*))?\}/g, (m, key, vid, fallback = '') => {
    let n = null;
    if (key === 'youtubeViews') n = ctx.yt.channel?.viewCount;
    else if (key === 'youtubeSubscribers') n = ctx.yt.channel?.subscriberCount;
    else n = ctx.yt.videos[vid];
    return fmtCount(n) || fallback;
  });
}

export const e = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function safeUrl(url) {
  url = String(url ?? '').trim();
  if (!url) return '';
  if (/^(https?:)?\/\//i.test(url) || /^(mailto|tel|sms):/i.test(url)) return url;
  if (/^[a-z][a-z0-9+.\-]*:/i.test(url)) return '#';
  if (url[0] === '#' || url[0] === '?') return url;
  if (url[0] === '/') return ctx.base + url;
  return ctx.base + '/' + url;
}
const isExternal = (u) => /^(https?:)?\/\//i.test(String(u ?? '').trim());
export const linkAttrs = (u) => `href="${e(safeUrl(u))}"` + (isExternal(u) ? ' target="_blank" rel="noopener"' : '');
const img = (src) => e(safeUrl(src));

export function formatText(text) {
  const paras = fillTokens(text).replace(/\r\n?/g, '\n').trim().split(/\n{2,}/);
  return paras.filter(p => p.trim()).map(p => {
    let h = e(p);
    h = h.replace(/\*\*(.+?)\*\*/gs, '<strong>$1</strong>');
    h = h.replace(/(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?!\*)/gs, '<em>$1</em>');
    h = h.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => `<a ${linkAttrs(u.replace(/&amp;/g, '&'))}>${t}</a>`);
    return `<p>${h.replace(/\n/g, '<br>')}</p>`;
  }).join('\n');
}

const S = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor"';
const ICONS = {
  instagram: `<g ${S}><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".6" fill="currentColor"/></g>`,
  facebook: `<path ${F} d="M13.5 22v-8h2.7l.4-3.2h-3.1V8.8c0-.9.3-1.6 1.6-1.6h1.7V4.4c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.3H7.4V14h2.8v8z"/>`,
  youtube: `<path ${F} d="M22.5 7.2a2.8 2.8 0 0 0-2-2C18.7 4.7 12 4.7 12 4.7s-6.7 0-8.5.5a2.8 2.8 0 0 0-2 2C1 9 1 12 1 12s0 3 .5 4.8a2.8 2.8 0 0 0 2 2c1.8.5 8.5.5 8.5.5s6.7 0 8.5-.5a2.8 2.8 0 0 0 2-2c.5-1.8.5-4.8.5-4.8s0-3-.5-4.8zM9.8 15.3V8.7l5.7 3.3z"/>`,
  spotify: `<g><circle cx="12" cy="12" r="10" ${F}/><g fill="none" stroke="var(--bg,#000)" stroke-width="1.8" stroke-linecap="round"><path d="M6.8 9.3c3.6-1 7.6-.7 10.6 1"/><path d="M7.3 12.4c2.9-.8 6-.5 8.5.9"/><path d="M7.8 15.3c2.3-.6 4.6-.4 6.6.7"/></g></g>`,
  apple: `<path ${F} d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9-.7 0-1.8-.8-3-.8-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.2 0 2-1.1 2.8-2.3.9-1.3 1.2-2.5 1.3-2.6-.1 0-2.5-1-2.5-3.8zM14.1 5.7c.6-.8 1.1-1.8 1-2.9-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.8 1 .1 2.1-.5 2.7-1.3z"/>`,
  bandcamp: `<path ${F} d="M1 18.5 7.6 5.5H23l-6.6 13z"/>`,
  tiktok: `<path ${F} d="M16.6 2h-3.3v13.2a2.9 2.9 0 1 1-2.9-2.9c.3 0 .6 0 .9.1V9a6.3 6.3 0 1 0 5.3 6.2V8.6a8 8 0 0 0 4.4 1.3V6.6a4.5 4.5 0 0 1-4.4-4.6z"/>`,
  twitter: `<path ${F} d="M17.8 3h3.3l-7.2 8.2L22.4 21h-6.6l-5.2-6.8L4.7 21H1.4l7.7-8.8L1 3h6.8l4.7 6.2zm-1.2 16.1h1.8L6.8 4.8H4.9z"/>`,
  music: `<g ${S}><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></g>`,
  cart: `<g ${S}><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/></g>`,
  ticket: `<g ${S}><path d="M3 7a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-3a2 2 0 0 0 0-4z"/><path d="M13 5v2M13 11v2M13 17v2"/></g>`,
  phone: `<path ${S} d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>`,
  mail: `<g ${S}><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/></g>`,
  arrow: `<path ${S} d="M5 12h14M13 6l6 6-6 6"/>`,
  pin: `<g ${S}><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></g>`,
  link: `<g ${S}><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></g>`,
};
export const icon = (n, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ICONS.link}</svg>`;

const SOCIAL_LABELS = { instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', spotify: 'Spotify', apple: 'Apple Music', bandcamp: 'Bandcamp', tiktok: 'TikTok', twitter: 'X / Twitter' };
export function socialIcons(cls = 'socials') {
  return `<ul class="${cls}">` + (ctx.settings.social || []).filter(s => s.url).map(s => {
    const l = SOCIAL_LABELS[s.network] || s.network;
    return `<li><a ${linkAttrs(s.url)} aria-label="${e(l)}" title="${e(l)}">${icon(s.network)}</a></li>`;
  }).join('') + '</ul>';
}

const more = (s) => (s.moreUrl && s.moreLabel) ? `<div class="more"><a class="btn btn-ghost" ${linkAttrs(s.moreUrl)}>${e(s.moreLabel)}${icon('arrow')}</a></div>` : '';
function head(s, eyebrow = '') {
  let o = '';
  if (eyebrow) o += `<p class="eyebrow">${e(eyebrow)}</p>`;
  if (s.heading) o += `<h2 class="sec-title">${e(s.heading)}</h2>`;
  return o ? `<header class="sec-head">${o}</header>` : '';
}
const telHref = (p) => 'tel:' + String(p).replace(/[^0-9+]/g, '');

/* ---------------- widgets ---------------- */
const W = {};

const FOCUS = { top: 'center 0%', upper: 'center 22%', center: 'center 45%', lower: 'center 75%', bottom: 'center 100%' };
W.hero = (s) => {
  const full = (s.height || 'full') !== 'short';
  const pos = FOCUS[s.focus] || (full ? FOCUS.top : 'center 28%');
  const style = s.image ? ` style="--hero-img:url('${img(s.image)}');--hero-pos:${pos}"` : '';
  const btns = (s.buttons || []).filter(b => b.label);
  const btnHtml = btns.length ? '<div class="btn-row">' + btns.map(b => `<a class="btn ${b.style === 'ghost' ? 'btn-ghost' : 'btn-primary'}" ${linkAttrs(b.url || '#')}>${e(b.label)}</a>`).join('') + '</div>' : '';
  const title = (s.showLogo && ctx.settings.logo)
    ? `<h1 class="hero-logo"><img src="${img(ctx.settings.logo)}" alt="${e(ctx.settings.siteTitle)}"></h1>`
    : (s.heading ? `<h1 class="hero-title">${e(s.heading)}</h1>` : '');
  const eyebrow = s.eyebrow ? `<p class="eyebrow">${e(s.eyebrow)}</p>` : '';
  const sub = s.subheading ? `<p class="hero-sub">${e(s.subheading)}</p>` : '';
  // 3D effect: logo layered between the background and a cut-out of the band (needs a transparent "cutout" image)
  const is3d = full && s.cutout && s.showLogo && ctx.settings.logo;
  let o = is3d
    ? `<section class="hero hero-full hero-3d" style="--hero-img:url('${img(s.image)}');--hero-cut:url('${img(s.cutout)}')">`
      + `<div class="hero-logo-3d"><h1><img src="${img(ctx.settings.logo)}" alt="${e(ctx.settings.siteTitle)}"></h1></div><div class="hero-cutout" aria-hidden="true"></div><div class="hero-inner wrap">`
    : `<section class="hero ${full ? 'hero-full' : 'hero-short'}"${style}><div class="hero-inner wrap">`;
  // Full-screen: title/logo sits above the band's heads, the rest sits at the bottom over the stage floor.
  if (is3d) o += `<div class="hero-top"></div><div class="hero-bottom">${eyebrow}${sub}${btnHtml}</div>`;
  else if (full) o += `<div class="hero-top">${title}</div><div class="hero-bottom">${eyebrow}${sub}${btnHtml}</div>`;
  else o += `<div class="hero-bottom">${eyebrow}${title}${sub}${btnHtml}</div>`;
  o += '</div>';
  if (full) o += '<a class="scroll-cue" href="#main-after-hero" aria-label="Scroll down"><span></span></a>';
  return o + '</section>' + (full ? '<div id="main-after-hero"></div>' : '');
};

W.text = (s) => {
  const pos = s.imagePosition || 'none';
  const has = s.image && pos !== 'none';
  let o = `<section class="sec text-sec"><div class="wrap ${has ? `split split-${pos}` : 'narrow'}">`;
  o += `<div class="prose">${head(s)}${formatText(s.body)}</div>`;
  if (has) o += `<figure class="split-media"><img loading="lazy" src="${img(s.image)}" alt=""></figure>`;
  return o + '</div></section>';
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function fmtTime(t) {
  const m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return String(t || '').trim();
  let h = +m[1]; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return `${h}:${m[2]} ${ap}`;
}
function tourRow(d) {
  const [y, mo, da] = d.date.split('-').map(Number);
  const dow = DAYS[new Date(Date.UTC(y, mo - 1, da)).getUTCDay()];
  const past = d.date < ctx.today;
  const place = [d.city, d.region, d.country].filter(Boolean).join(', ');
  const time = fmtTime(d.time);
  let o = `<li class="tour-row${past ? ' is-past' : ''}" data-date="${e(d.date)}">`;
  o += `<div class="tour-date"><span class="m">${MONTHS[mo - 1]}</span><span class="d">${da}</span><span class="y">${y}</span></div>`;
  o += `<div class="tour-info"><p class="tour-city">${e(place || d.venue)}</p><p class="tour-venue">${e(d.venue)}${time ? ` · ${dow} ${e(time)}` : ''}</p>`;
  if (d.address) o += `<p class="tour-addr">${icon('pin')}${e(d.address)}</p>`;
  if (d.notes) o += `<p class="tour-notes">${e(d.notes)}</p>`;
  o += '</div><div class="tour-cta">';
  const st = d.status || 'onsale';
  if (past) o += '<span class="pill">Played</span>';
  else if (st === 'soldout') o += '<span class="pill pill-hot">Sold out</span>';
  else if (st === 'cancelled') o += '<span class="pill">Cancelled</span>';
  else if (st === 'soon') o += '<span class="pill">Tickets soon</span>';
  else if (st === 'free') o += d.ticketUrl ? `<a class="btn btn-primary btn-sm" ${linkAttrs(d.ticketUrl)}>Free · RSVP</a>` : '<span class="pill">Free show</span>';
  else if (d.ticketUrl) o += `<a class="btn btn-primary btn-sm" ${linkAttrs(d.ticketUrl)}>${icon('ticket')}Tickets</a>`;
  return o + '</div></li>';
}

W.tour = (s) => {
  const dates = ctx.tour.filter(d => /^\d{4}-\d{2}-\d{2}/.test(d.date || '')).map(d => ({ ...d, date: d.date.slice(0, 10) }));
  // All shows are written into the page; the browser hides shows that have passed since the last rebuild.
  let up = dates.filter(d => d.date >= ctx.today).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const past = dates.filter(d => d.date < ctx.today).sort((a, b) => b.date.localeCompare(a.date));
  const limit = +s.limit || 0;
  let o = `<section class="sec tour-sec" data-limit="${limit}"><div class="wrap">${head(s)}`;
  o += `<ul class="tour-list upcoming">${up.map(tourRow).join('')}</ul>`;
  o += `<div class="empty"${up.length ? ' hidden' : ''}><p>No shows announced right now — new dates are coming soon.</p><p><a class="btn btn-ghost btn-sm" ${linkAttrs('/contact/')}>Book Shavrock for your event</a></p></div>`;
  if (s.showPast) o += `<div class="past-wrap"${past.length ? '' : ' hidden'}><h3 class="sub-title">Past shows</h3><ul class="tour-list past">${past.map(tourRow).join('')}</ul></div>`;
  return o + more(s) + '</div></section>';
};

W.gallery = (s) => {
  let items = ctx.gallery.filter(g => g.src);
  if (+s.limit > 0) items = items.slice(0, +s.limit);
  let o = `<section class="sec gallery-sec"><div class="wrap">${head(s)}`;
  if (!items.length) return o + '<p class="empty">Photos coming soon.</p></div></section>';
  o += '<div class="gallery">' + items.map(g => `<a class="g-item" href="${img(g.src)}" data-lightbox data-caption="${e(g.caption)}"><img loading="lazy" src="${img(g.src)}" alt="${e(g.caption || 'Shavrock photo')}"></a>`).join('') + '</div>';
  return o + more(s) + '</div></section>';
};

W.merch = (s) => {
  let items = ctx.merch.filter(m => m.visible !== false);
  if (+s.limit > 0) items = items.slice(0, +s.limit);
  let o = `<section class="sec merch-sec"><div class="wrap">${head(s)}`;
  if (!items.length) return o + '<p class="empty">New merch dropping soon.</p></div></section>';
  o += '<div class="merch-grid">' + items.map(m => {
    const u = m.url || '#';
    return `<article class="merch-card"><a class="merch-img" ${linkAttrs(u)}>${m.badge ? `<span class="badge">${e(m.badge)}</span>` : ''}<img loading="lazy" src="${img(m.image)}" alt="${e(m.name)}" onerror="this.onerror=null;this.src='${e(ctx.base)}/assets/img/merch-fallback.jpg'"></a>`
      + `<div class="merch-body"><h3>${e(m.name)}</h3>${m.description ? `<p class="merch-desc">${e(m.description)}</p>` : ''}`
      + `<div class="merch-foot"><span class="price">${e(m.price)}</span><a class="btn btn-primary btn-sm" ${linkAttrs(u)}>${icon('cart')}${e(m.buttonLabel || 'Buy')}</a></div></div></article>`;
  }).join('') + '</div>';
  return o + more(s) + '</div></section>';
};

export function embedUrl(url) {
  url = String(url || '').trim();
  if (!url) return '';
  let m = url.match(/<iframe[^>]+src=["']([^"']+)/i); if (m) url = m[1].replace(/&amp;/g, '&');
  if ((m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{6,})/))) return 'https://www.youtube-nocookie.com/embed/' + m[1];
  if ((m = url.match(/open\.spotify\.com\/(?:embed\/)?(track|album|artist|playlist)\/([A-Za-z0-9]+)/))) return `https://open.spotify.com/embed/${m[1]}/${m[2]}`;
  if ((m = url.match(/^https:\/\/(?:embed\.)?music\.apple\.com\/(.+)$/))) return 'https://embed.music.apple.com/' + m[1];
  if (/^https:\/\/bandcamp\.com\/EmbeddedPlayer\//.test(url)) return url;
  if ((m = url.match(/vimeo\.com\/(\d+)/))) return 'https://player.vimeo.com/video/' + m[1];
  return '';
}

W.music = (s) => {
  let o = '<section class="sec music-sec"><div class="wrap music">';
  if (s.image) o += `<div class="music-art"><img loading="lazy" src="${img(s.image)}" alt="${e(s.heading || 'Album')}"></div>`;
  o += `<div class="music-body">${head(s, s.eyebrow)}`;
  if (s.text) o += `<div class="prose">${formatText(s.text)}</div>`;
  const links = (s.links || []).filter(l => l.url && l.label);
  if (links.length) o += '<div class="listen">' + links.map(l => `<a class="listen-btn" ${linkAttrs(l.url)}>${icon(l.icon || 'music')}<span>${e(l.label)}</span></a>`).join('') + '</div>';
  const emb = embedUrl(s.embed);
  if (emb) {
    const h = emb.includes('spotify') ? 352 : emb.includes('apple') ? 450 : 315;
    o += `<div class="embed"><iframe src="${e(emb)}" height="${h}" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" title="Music player"></iframe></div>`;
  }
  const tracks = String(s.tracklist || '').split(/\r?\n/).map(t => t.trim()).filter(Boolean);
  if (tracks.length) o += `<details class="tracklist" open><summary>Tracklist</summary><ol>${tracks.map(t => `<li>${e(t)}</li>`).join('')}</ol></details>`;
  return o + '</div></div></section>';
};

W.video = (s) => {
  const emb = embedUrl(s.url);
  if (!emb) return '';
  const vertical = s.format === 'vertical' || /\/shorts\//.test(s.url || '');
  const vid = youtubeId(s.url);
  const liveViews = vid ? fmtCount(ctx.yt.videos[vid]) : '';
  const views = s.showViews ? (liveViews || s.viewsFallback || '') : '';
  // YouTube videos show a thumbnail with a play button and only load the player when clicked (much faster pages)
  const inner = vid
    ? `<button type="button" class="yt-facade" data-embed="${e(emb)}" aria-label="Play video: ${e(s.heading || 'video')}"><img src="https://i.ytimg.com/vi/${e(vid)}/hqdefault.jpg" alt="" loading="lazy"><span class="yt-play" aria-hidden="true"></span></button>`
    : `<iframe src="${e(emb)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen title="${e(s.heading || 'Video')}"></iframe>`;
  const frame = `<div class="video${vertical ? ' video-vertical' : ''}">${inner}</div>`;
  const side = (views ? `<p class="views-badge">${icon('youtube')}<strong>${e(views)}</strong> views on YouTube</p>` : '')
    + (s.text ? `<div class="prose">${formatText(s.text)}</div>` : '')
    + (vid && s.showViews ? `<p><a class="btn btn-ghost btn-sm" ${linkAttrs(vertical ? `https://www.youtube.com/shorts/${vid}` : `https://www.youtube.com/watch?v=${vid}`)}>${icon('youtube')}Watch on YouTube</a></p>` : '');
  const cap = s.caption ? `<p class="caption">${e(fillTokens(s.caption))}</p>` : '';
  if (!side) return `<section class="sec video-sec"><div class="wrap narrow">${head(s, s.eyebrow)}${frame}${cap}</div></section>`;
  return `<section class="sec video-sec"><div class="wrap video-split${vertical ? ' is-vertical' : ''}"><div class="video-media">${frame}${cap}</div><div class="video-copy">${head(s, s.eyebrow)}${side}</div></div></section>`;
};

W.stats = (s) => {
  const items = (s.items || []).map(i => ({ value: fillTokens(i.value), label: fillTokens(i.label) })).filter(i => i.value);
  if (!items.length) return '';
  return `<section class="sec stats-sec"><div class="wrap">${head(s)}<ul class="stats">`
    + items.map(i => `<li><span class="stat-value">${e(i.value)}</span><span class="stat-label">${e(i.label)}</span></li>`).join('')
    + '</ul></div></section>';
};

W.links = (s) => `<section class="sec links-sec"><div class="wrap narrow">${head(s)}<div class="link-stack">`
  + (s.links || []).filter(l => l.url).map(l => `<a class="link-card" ${linkAttrs(l.url)}>${icon(l.icon || 'link')}<span>${e(l.label || l.url)}</span>${icon('arrow', 'ic go')}</a>`).join('') + '</div></div></section>';

W.members = (s) => `<section class="sec members-sec"><div class="wrap">${head(s)}<div class="members">`
  + (s.members || []).map(m => {
    const initials = String(m.name || '').replace(/[“”"].*?[“”"]\s*/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('');
    const ph = m.photo ? `<div class="member-photo"><img loading="lazy" src="${img(m.photo)}" alt="${e(m.name)}"></div>` : `<div class="member-photo placeholder"><span>${e(initials)}</span></div>`;
    return `<article class="member">${ph}<h3>${e(m.name)}</h3><p>${e(m.role)}</p></article>`;
  }).join('') + '</div></div></section>';

W.quote = (s) => !s.quote ? '' : `<section class="sec quote-sec"><div class="wrap narrow"><blockquote><p>${e(s.quote)}</p>`
  + (s.author ? `<footer><strong>${e(s.author)}</strong>${s.authorNote ? `<span>${e(s.authorNote)}</span>` : ''}</footer>` : '') + '</blockquote></div></section>';

W.booking = (s) => {
  let o = `<section class="sec booking-sec"><div class="wrap"><div class="booking-card"><div>${head(s)}${s.text ? `<p class="lead">${e(s.text)}</p>` : ''}</div><div class="booking-actions">`;
  if (s.buttonLabel) o += `<a class="btn btn-primary" ${linkAttrs(s.buttonUrl || '/contact/')}>${e(s.buttonLabel)}</a>`;
  if (s.phone) o += `<a class="contact-line" href="${e(telHref(s.phone))}">${icon('phone')}${e(s.phone)}</a>`;
  if (s.email) o += `<a class="contact-line" href="mailto:${e(s.email)}">${icon('mail')}${e(s.email)}</a>`;
  return o + '</div></div></div></section>';
};

const FORM_ENDPOINT = 'https://api.web3forms.com/submit';
const hiddenFields = (subject) => `<input type="hidden" name="access_key" value="${e(ctx.settings.formAccessKey)}"><input type="hidden" name="subject" value="${e(subject)}"><input type="hidden" name="from_name" value="${e(ctx.settings.siteTitle || 'Website')} website"><input type="checkbox" name="botcheck" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">`;

W.contact = (s) => {
  let o = `<section class="sec contact-sec"><div class="wrap split split-left contact-split"><div class="prose">${head(s)}${s.text ? formatText(s.text) : ''}<div class="contact-lines">`;
  if (s.phone) o += `<a class="contact-line" href="${e(telHref(s.phone))}">${icon('phone')}${e(s.phone)}</a>`;
  if (s.email) o += `<a class="contact-line" href="mailto:${e(s.email)}">${icon('mail')}${e(s.email)}</a>`;
  o += '</div>' + socialIcons() + '</div>';
  if (s.showForm && ctx.settings.formAccessKey) {
    o += `<form class="form card" method="post" action="${FORM_ENDPOINT}" data-ajax>${hiddenFields('New message from the website')}
      <div class="row2"><label>Name<input name="name" required maxlength="120" autocomplete="name"></label>
      <label>Email<input type="email" name="email" required maxlength="200" autocomplete="email"></label></div>
      <div class="row2"><label>Phone <small>(optional)</small><input name="phone" maxlength="40" autocomplete="tel"></label>
      <label>Event date <small>(optional)</small><input type="date" name="event_date"></label></div>
      <label>Type of inquiry<select name="topic"><option>Booking</option><option>Merch / order</option><option>Press / media</option><option>Just saying hi</option></select></label>
      <label>Message<textarea name="message" rows="5" required maxlength="5000"></textarea></label>
      <button class="btn btn-primary" type="submit">Send message</button><p class="form-status" role="status"></p></form>`;
  } else if (s.showForm) {
    const mail = s.email || ctx.settings.contactEmail;
    o += `<div class="form card"><h3>Book us or say hi</h3><p class="lead">Email us with your event date, location and type of event and we'll get right back to you.</p>${mail ? `<a class="btn btn-primary" href="mailto:${e(mail)}?subject=${encodeURIComponent('Booking inquiry — Shavrock')}">${icon('mail')}Email the band</a>` : ''}</div>`;
  }
  return o + '</div></section>';
};

W.signup = (s) => {
  let o = `<section class="sec signup-sec"><div class="wrap narrow center">${head(s)}${s.text ? `<p class="lead">${e(s.text)}</p>` : ''}`;
  if (ctx.settings.formAccessKey) {
    o += `<form class="signup" method="post" action="${FORM_ENDPOINT}" data-ajax data-success="You're on the list! 🤘">${hiddenFields('New mailing list signup')}<input type="hidden" name="message" value="Please add me to the Shavrock mailing list.">
      <label class="sr" for="signup-email">Email address</label><input id="signup-email" type="email" name="email" placeholder="you@email.com" required maxlength="200" autocomplete="email">
      <button class="btn btn-primary" type="submit">${e(s.buttonLabel || 'Sign up')}</button><p class="form-status" role="status"></p></form>`;
  } else {
    o += `<div class="btn-row" style="margin-top:1.5rem">${socialIcons('socials socials-lg')}</div>`;
  }
  return o + '</div></section>';
};

W.social = (s) => `<section class="sec social-sec"><div class="wrap narrow center">${head(s)}${socialIcons('socials socials-lg')}</div></section>`;
W.html = (s) => `<section class="sec html-sec"><div class="wrap">${head(s)}<div class="custom-html">${s.html || ''}</div></div></section>`;
W.image = (s) => {
  if (!s.image) return '';
  const full = s.width === 'full';
  let i = `<img loading="lazy" src="${img(s.image)}" alt="${e(s.caption)}">`;
  if (s.link) i = `<a ${linkAttrs(s.link)}>${i}</a>`;
  return `<section class="sec image-sec"><div class="${full ? 'full-bleed' : 'wrap'}">${full ? '' : head(s)}<figure class="img-fig">${i}${s.caption ? `<figcaption>${e(s.caption)}</figcaption>` : ''}</figure></div></section>`;
};


/* ---------------- Lyrics ---------------- */
export function songStanzas(lyrics) {
  return String(lyrics || '').replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/).map(b => b.split('\n').map(l => l.trim()).filter(Boolean)).filter(b => b.length);
}
// "Hebrew words (English translation)" → main text + smaller translation
export function lyricLine(l) {
  const m = l.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  return m && m[1] ? `${e(m[1])} <span class="tr">${e(m[2])}</span>` : e(l);
}
export function setlistSongs() {
  const bySlug = Object.fromEntries(ctx.songs.map(s => [s.slug, s]));
  return ctx.setlist.map(x => bySlug[x.song || x]).filter(Boolean);
}
W.lyrics = (s) => {
  // covers without lyrics are only for Live Mode, not the website's lyrics list
  // the Lyrics page lists Shavrock's own released songs; covers only appear in the Live Show
  const songs = (s.show === 'all' ? ctx.songs : setlistSongs()).filter(x => !x.artist);
  let o = `<section class="sec lyrics-sec"><div class="wrap narrow">${head(s)}`;
  if (s.text) o += `<div class="prose">${formatText(s.text)}</div>`;
  if (s.showLiveButton !== false && String(ctx.settings.liveServer || '').trim()) o += `<a class="live-cta live-only" hidden href="${e(ctx.base)}/live/"><span class="live-dot"></span><span><strong>Shavrock is on stage right now!</strong><br>Open the Live Show: the lyrics follow the band in real time, and your phone joins the light show.</span>${icon('arrow')}</a>`;
  o += '<ol class="song-index" id="songs">' + songs.map((x, i) => `<li><a href="#${e(x.slug)}"><span>${i + 1}</span>${e(x.title)}</a></li>`).join('') + '</ol>';
  // Song bar that stays at the top while reading, so you can switch songs without scrolling back up
  if (songs.length > 1) o += '<nav class="song-jump" aria-label="Jump to a song"><div class="song-jump-in"><a class="all" href="#songs">☰ All songs</a>' + songs.map((x, i) => `<a href="#${e(x.slug)}" data-song="${e(x.slug)}"><span>${i + 1}</span>${e(x.title)}</a>`).join('') + '</div></nav>';
  for (const x of songs) {
    const st = songStanzas(x.lyrics);
    o += `<article class="song" id="${e(x.slug)}"><h3>${e(x.title)}</h3>${x.artist ? `<p class="song-artist">${e(x.artist)}</p>` : ''}`
      + (st.length ? st.map(b => `<p>${b.map(lyricLine).join('<br>')}</p>`).join('') : '<p class="muted">Lyrics coming soon.</p>')
      + `<a class="to-top" href="#songs">↑ All songs</a></article>`;
  }
  return o + '</div></section>';
};

/* ---------------- Reviews ---------------- */
const SRC = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', google: 'Google', twitter: 'X', email: 'Email', press: 'Press', other: '' };
W.reviews = (s) => {
  let items = ctx.reviews.filter(r => r.quote);
  if (s.featuredOnly) items = items.filter(r => r.featured);
  if (+s.limit > 0) items = items.slice(0, +s.limit);
  if (!items.length) return '';
  let o = `<section class="sec reviews-sec"><div class="wrap">${head(s, s.eyebrow)}<div class="reviews">`;
  o += items.map(r => {
    const src = SRC[r.source] ?? '';
    return `<figure class="review${r.featured ? ' is-featured' : ''}"><blockquote>${e(r.quote)}</blockquote><figcaption>`
      + `<span class="rv-icon">${icon(r.source === 'google' || r.source === 'press' || r.source === 'email' || r.source === 'other' ? 'link' : r.source)}</span>`
      + `<span><strong>${e(r.name)}</strong>${r.detail ? `<small>${e(r.detail)}</small>` : ''}</span>`
      + (r.url ? `<a class="rv-link" ${linkAttrs(r.url)}>${src ? 'View on ' + e(src) : 'View'} ${icon('arrow')}</a>` : '')
      + '</figcaption></figure>';
  }).join('');
  return o + '</div>' + more(s) + '</div></section>';
};

/* ---------------- Press & interviews ---------------- */
const MTYPE = { interview: ['Interview', 'Watch'], livestream: ['Livestream', 'Watch'], podcast: ['Podcast', 'Listen'], radio: ['Radio', 'Listen'], article: ['Article', 'Read'], video: ['Video', 'Watch'], tv: ['TV', 'Watch'] };
function mediaCard(m, upcoming) {
  const [label, verb] = MTYPE[m.type] || ['Feature', 'Open'];
  const vid = youtubeId(m.url);
  let date = '';
  if (m.date) {
    const [y, mo, d] = m.date.split('-').map(Number);
    date = `${MONTHS[mo - 1]} ${d || ''}${d ? ', ' : ' '}${y}`.replace('  ', ' ') + (m.time ? ` · ${fmtTime(m.time)}` : '');
  }
  const media = (m.embed && vid)
    ? `<div class="video${/\/shorts\//.test(m.url) ? ' video-vertical' : ''}"><button type="button" class="yt-facade" data-embed="${e(embedUrl(m.url))}" aria-label="Play: ${e(m.title)}"><img src="https://i.ytimg.com/vi/${e(vid)}/hqdefault.jpg" alt="" loading="lazy"><span class="yt-play" aria-hidden="true"></span></button></div>` : '';
  return `<article class="media-card${upcoming ? ' is-upcoming' : ''}${media ? ' has-media' : ''}">${media}<div class="mc-body">`
    + `<p class="mc-meta"><span class="pill${upcoming ? ' pill-hot' : ''}">${upcoming ? 'Coming up · ' : ''}${e(label)}</span>${m.outlet ? `<span>${e(m.outlet)}</span>` : ''}${date ? `<span>${e(date)}</span>` : ''}</p>`
    + `<h3>${e(m.title)}</h3>${m.description ? `<p class="mc-desc">${e(m.description)}</p>` : ''}`
    + (m.url ? `<a class="btn btn-ghost btn-sm" ${linkAttrs(m.url)}>${verb}${icon('arrow')}</a>` : '')
    + '</div></article>';
}
W.media = (s) => {
  const items = ctx.media.filter(m => m.title);
  const up = items.filter(m => m.date && m.date >= ctx.today).sort((a, b) => a.date.localeCompare(b.date));
  const rest = items.filter(m => !(m.date && m.date >= ctx.today)).sort((a, b) => (b.date || '0').localeCompare(a.date || '0'));
  let list = s.show === 'upcoming' ? up : s.show === 'past' ? rest : null;
  let o = `<section class="sec media-sec"><div class="wrap">${head(s, s.eyebrow)}`;
  if (list) {
    if (+s.limit > 0) list = list.slice(0, +s.limit);
    if (!list.length) return '';
    o += '<div class="media-list">' + list.map(m => mediaCard(m, up.includes(m))).join('') + '</div>';
  } else {
    if (up.length) o += `<h3 class="sub-title first">Coming up</h3><div class="media-list">${up.map(m => mediaCard(m, true)).join('')}</div>`;
    if (rest.length) o += `${up.length ? '<h3 class="sub-title">Past features</h3>' : ''}<div class="media-list">${rest.map(m => mediaCard(m, false)).join('')}</div>`;
    if (!items.length) o += '<p class="empty">Interviews and features coming soon.</p>';
  }
  return o + more(s) + '</div></section>';
};

export const renderSection = (s) => (s.hidden || !W[s.type]) ? '' : W[s.type](s);

/* ---------------- full page ---------------- */
export function pageUrl(p) { return ctx.base + '/' + (p.slug ? p.slug + '/' : ''); }

export function renderPage(page, navPages, opts = {}) {
  const st = ctx.settings, t = st.theme || {};
  const col = (k, d) => /^#[0-9a-f]{3,8}$/i.test(t[k] || '') ? t[k] : d;
  const isHome = !page.slug;
  const title = isHome ? `${st.siteTitle} — ${st.tagline}` : `${page.title} | ${st.siteTitle}`;
  const siteUrl = String(st.siteUrl || '').replace(/\/$/, '');
  const canonical = siteUrl ? siteUrl + '/' + (page.slug ? page.slug + '/' : '') : '';
  const b = e(ctx.base);
  const v = opts.version || '';
  const ld = { '@context': 'https://schema.org', '@type': 'MusicGroup', name: st.siteTitle, genre: 'Rock', url: siteUrl + '/', sameAs: (st.social || []).map(s => s.url).filter(Boolean) };
  // "Live Show" only appears in the menu while the band has a show open (lobby or live)
  const liveTab = String(st.liveServer || '').trim() ? `<li class="nav-live" hidden><a href="${e(ctx.base)}/live/"><span class="live-dot"></span>Live Show</a></li>` : '';
  const nav = liveTab + navPages.map(p => `<li><a href="${e(pageUrl(p))}"${p.slug === page.slug ? ' aria-current="page"' : ''}>${e(p.navLabel || p.title)}</a></li>`).join('');
  const ann = st.announcement || {};
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${e(title)}</title>
<meta name="description" content="${e(st.description)}">
<meta name="theme-color" content="${col('bg', '#07050d')}">
${canonical ? `<link rel="canonical" href="${e(canonical)}">` : ''}
<meta property="og:type" content="website">
<meta property="og:title" content="${e(title)}">
<meta property="og:description" content="${e(st.description)}">
${siteUrl ? `<meta property="og:image" content="${e(siteUrl)}/assets/img/og-image.jpg">` : ''}
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${b}/assets/img/favicon.png">
<link rel="apple-touch-icon" href="${b}/assets/img/apple-touch-icon.png">
<link rel="manifest" href="${b}/manifest.webmanifest">
<link rel="preload" href="${b}/assets/fonts/oswald-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${b}/assets/css/site.css?v=${v}">
<style>:root{--bg:${col('bg', '#07050d')};--surface:${col('surface', '#130d22')};--text:${col('text', '#f3effa')};--muted:${col('muted', '#a79fbc')};--a1:${col('accent1', '#2f6bff')};--a2:${col('accent2', '#8b2cf5')};--a3:${col('accent3', '#ff2d4b')};--a4:${col('accent4', '#ff8a1f')}}</style>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body class="${isHome ? 'is-home' : 'is-inner'}${t.backgroundSwirl ? ' has-swirl' : ''}">
<a class="skip" href="#main">Skip to content</a>
${ann.enabled && ann.text ? `<div class="announce"><a ${linkAttrs(ann.url || '#')}>${e(ann.text)} ${icon('arrow')}</a></div>` : ''}
<header class="site-header" id="top">
  <div class="wrap header-inner">
    <a class="brand" href="${b}/" aria-label="${e(st.siteTitle)} home">${st.logo ? `<img src="${img(st.logo)}" alt="${e(st.siteTitle)}">` : `<span>${e(st.siteTitle)}</span>`}</a>
    <nav class="main-nav" id="main-nav" aria-label="Main">
      <ul>${nav}</ul>
      <div class="nav-extra">${st.headerCtaLabel ? `<a class="btn btn-primary btn-sm" ${linkAttrs(st.headerCtaUrl || '/tour/')}>${icon('ticket')}${e(st.headerCtaLabel)}</a>` : ''}${socialIcons()}</div>
    </nav>
    <button class="nav-toggle" aria-controls="main-nav" aria-expanded="false" aria-label="Open menu"><span></span><span></span><span></span></button>
  </div>
</header>
<main id="main">
${(page.sections || []).map(renderSection).join('\n')}
</main>
<footer class="site-footer">
  <div class="wrap footer-inner">
    <a class="brand" href="${b}/">${st.logo ? `<img src="${img(st.logo)}" alt="${e(st.siteTitle)}">` : ''}</a>
    <ul class="footer-nav">${navPages.map(p => `<li><a href="${e(pageUrl(p))}">${e(p.navLabel || p.title)}</a></li>`).join('')}</ul>
    ${socialIcons()}
    <p class="legal">${e(st.footerText)}</p>
    <div class="credit"><span>Website designed by</span><span class="credit-logo" role="img" aria-label="Design EF" style="--logo:url('${b}/assets/img/designer-logo.png')"></span></div>
  </div>
</footer>
${(() => { const pu = st.popup || {}; if (!pu.enabled || !pu.image || (pu.showUntil && String(pu.showUntil).slice(0, 10) < ctx.today)) return ''; const key = (pu.image + '|' + (pu.url || '')).replace(/[^\w]/g, '').slice(-40); return `<div class="promo" hidden data-key="${e(key)}"${pu.showUntil ? ` data-until="${e(String(pu.showUntil).slice(0, 10))}"` : ''} role="dialog" aria-modal="true" aria-label="${e(pu.alt || 'Upcoming show')}"><div class="promo-backdrop"></div><div class="promo-card"><button class="promo-close" aria-label="Close">&times;</button>${pu.url ? `<a class="promo-img" ${linkAttrs(pu.url)}>` : '<div class="promo-img">'}<img src="${img(pu.image)}" alt="${e(pu.alt || '')}">${pu.url ? '</a>' : '</div>'}<div class="promo-actions">${pu.url ? `<a class="btn btn-primary" ${linkAttrs(pu.url)}>${icon('ticket')}${e(pu.buttonText || 'Get tickets')}</a>` : ''}<button class="promo-skip" type="button">Continue to site</button></div></div></div>`; })()}
<div class="lightbox" hidden><button class="lb-close" aria-label="Close">&times;</button><button class="lb-prev" aria-label="Previous">&#8249;</button><figure><img alt=""><figcaption></figcaption></figure><button class="lb-next" aria-label="Next">&#8250;</button></div>
<script src="${b}/assets/js/site.js?v=${v}" defer${st.liveServer ? ` data-stats="${e(String(st.liveServer).trim().replace(/\/$/, ''))}"` : ''}></script>
<script>if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('${b}/sw.js').catch(()=>{}))</script>
</body>
</html>
`;
}
