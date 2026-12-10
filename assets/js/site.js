(() => {
  const body = document.body;
  const liveServer = document.currentScript?.dataset.stats || document.querySelector('script[data-stats]')?.dataset.stats;
  shavCount(liveServer);
  // Show the "Live Show" tab only while the band has a show open (lobby or live)
  if (liveServer) {
    const check = () => fetch(liveServer + '/state', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      const on = ['lobby', 'live'].includes(j.state && j.state.stage);
      document.querySelectorAll('.nav-live, .live-only').forEach((el) => { el.hidden = !on; });
    }).catch(() => {});
    check(); setInterval(() => { if (document.visibilityState === 'visible') check(); }, 60000);
  }

  // ---- Hamburger menu
  const toggle = document.querySelector('.nav-toggle');
  const setNav = (open) => {
    body.classList.toggle('nav-open', open);
    toggle?.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle?.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  toggle?.addEventListener('click', () => setNav(!body.classList.contains('nav-open')));
  document.querySelectorAll('.main-nav a').forEach(a => a.addEventListener('click', () => setNav(false)));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { setNav(false); closeLb(); } });
  window.addEventListener('resize', () => { if (window.innerWidth > 900) setNav(false); });

  // ---- Lyrics: song bar stays at the top while reading
  const jump = document.querySelector('.song-jump');
  if (jump && 'IntersectionObserver' in window) {
    const index = document.getElementById('songs'), bar = jump.querySelector('.song-jump-in');
    const chips = Object.fromEntries([...jump.querySelectorAll('[data-song]')].map((a) => [a.dataset.song, a]));
    const sec = document.querySelector('.lyrics-sec');
    let indexVisible = true, inLyrics = false;
    const showBar = () => jump.classList.toggle('show', !indexVisible && inLyrics && index.getBoundingClientRect().top < 0);
    new IntersectionObserver(([en]) => { indexVisible = en.isIntersecting; showBar(); }).observe(index);
    new IntersectionObserver(([en]) => { inLyrics = en.isIntersecting; showBar(); }).observe(sec);
    const setOn = (slug) => {
      Object.entries(chips).forEach(([k, a]) => a.classList.toggle('on', k === slug));
      const a = chips[slug]; if (a) bar.scrollTo({ left: a.offsetLeft - (bar.clientWidth - a.offsetWidth) / 2, behavior: 'smooth' });
    };
    const songEls = [...document.querySelectorAll('article.song')];
    const pick = () => {
      const y = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hdr')) || 64) + 90;
      let cur = null; songEls.forEach((el) => { if (el.getBoundingClientRect().top <= y) cur = el.id; });
      if (cur !== pick.last) { pick.last = cur; setOn(cur); }
    };
    window.addEventListener('scroll', () => { showBar(); pick(); }, { passive: true }); pick();
  }

  // ---- Header background on scroll
  const header = document.querySelector('.site-header');
  const onScroll = () => header?.classList.toggle('scrolled', window.scrollY > 30);
  onScroll(); window.addEventListener('scroll', onScroll, { passive: true });

  // ---- Reveal sections on scroll
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => entries.forEach(en => {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    }), { rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('main .sec .wrap, main .sec .narrow').forEach(el => { el.classList.add('reveal'); io.observe(el); });
  }

  // ---- Lightbox for galleries
  const lb = document.querySelector('.lightbox');
  const items = [...document.querySelectorAll('[data-lightbox]')];
  let idx = 0;
  function show(i) {
    if (!lb || !items.length) return;
    idx = (i + items.length) % items.length;
    lb.querySelector('img').src = items[idx].getAttribute('href');
    lb.querySelector('img').alt = items[idx].dataset.caption || '';
    lb.querySelector('figcaption').textContent = items[idx].dataset.caption || '';
    lb.hidden = false; body.style.overflow = 'hidden';
  }
  function closeLb() { if (lb && !lb.hidden) { lb.hidden = true; body.style.overflow = ''; } }
  items.forEach((a, i) => a.addEventListener('click', e => { e.preventDefault(); show(i); }));
  lb?.querySelector('.lb-close').addEventListener('click', closeLb);
  lb?.querySelector('.lb-prev').addEventListener('click', () => show(idx - 1));
  lb?.querySelector('.lb-next').addEventListener('click', () => show(idx + 1));
  lb?.addEventListener('click', e => { if (e.target === lb) closeLb(); });
  document.addEventListener('keydown', e => {
    if (!lb || lb.hidden) return;
    if (e.key === 'ArrowRight') show(idx + 1);
    if (e.key === 'ArrowLeft') show(idx - 1);
  });
  let sx = 0;
  lb?.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
  lb?.addEventListener('touchend', e => { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) show(idx + (dx < 0 ? 1 : -1)); });

  // ---- YouTube: load the player only when the thumbnail is clicked
  document.querySelectorAll('.yt-facade').forEach(btn => btn.addEventListener('click', () => {
    const f = document.createElement('iframe');
    f.src = btn.dataset.embed + (btn.dataset.embed.includes('?') ? '&' : '?') + 'autoplay=1&rel=0';
    f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen';
    f.allowFullscreen = true; f.title = btn.getAttribute('aria-label') || 'Video';
    btn.replaceWith(f);
  }));

  // ---- Tour dates: move shows that have passed since the last site update
  const pad = n => String(n).padStart(2, '0');
  const d = new Date(), today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  document.querySelectorAll('.tour-sec').forEach(sec => {
    const up = sec.querySelector('.tour-list.upcoming');
    const past = sec.querySelector('.tour-list.past');
    if (!up) return;
    [...up.children].forEach(row => {
      if (row.dataset.date >= today) return;
      row.classList.add('is-past');
      const cta = row.querySelector('.tour-cta'); if (cta) cta.innerHTML = '<span class="pill">Played</span>';
      if (past) past.prepend(row); else row.remove();
    });
    const limit = +sec.dataset.limit || 0;
    [...up.children].forEach((row, i) => { row.hidden = limit > 0 && i >= limit; });
    const empty = sec.querySelector('.empty'); if (empty) empty.hidden = up.children.length > 0;
    const pw = sec.querySelector('.past-wrap'); if (pw && past) pw.hidden = past.children.length === 0;
  });

  // ---- Contact + signup forms (sent through Web3Forms, delivered to the band's email)
  document.querySelectorAll('form[data-ajax]').forEach(form => {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const status = form.querySelector('.form-status');
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true; status.className = 'form-status'; status.textContent = 'Sending…';
      try {
        const res = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
        const data = await res.json();
        const ok = data.success || data.ok;
        status.textContent = ok ? (form.dataset.success || "Thanks! Your message was sent — we'll get back to you soon.") : (data.message || 'Something went wrong — please try again.');
        status.classList.add(ok ? 'ok' : 'err');
        if (ok) form.reset();
      } catch (err) {
        status.textContent = 'Something went wrong — please try again or email us directly.'; status.classList.add('err');
      }
      btn.disabled = false;
    });
  });
})();

/* Pop-up flyer: shown once per visit, hidden after its show date */
(() => {
  const el = document.querySelector('.promo');
  if (!el) return;
  const key = 'shav-promo-' + (el.dataset.key || '');
  const until = el.dataset.until;
  const d = new Date();
  const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  if (until && today > until) return;
  try { if (sessionStorage.getItem(key)) return; } catch (_) {}
  const lastFocus = document.activeElement;
  const close = () => {
    try { sessionStorage.setItem(key, '1'); } catch (_) {}
    el.classList.remove('is-open');
    document.documentElement.classList.remove('promo-lock');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => { el.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }, 350);
  };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  el.querySelector('.promo-close').addEventListener('click', close);
  el.querySelector('.promo-skip').addEventListener('click', close);
  el.querySelector('.promo-backdrop').addEventListener('click', close);
  el.querySelectorAll('a').forEach(a => a.addEventListener('click', () => { try { sessionStorage.setItem(key, '1'); } catch (_) {} setTimeout(close, 50); }));
  const open = () => {
    el.hidden = false;
    document.documentElement.classList.add('promo-lock');
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-open')));
    document.addEventListener('keydown', onKey);
    setTimeout(() => el.querySelector('.promo-close').focus({ preventScroll: true }), 400);
  };
  const im = el.querySelector('img');
  const go = () => setTimeout(open, 700);
  if (im.complete) go(); else { im.addEventListener('load', go, { once: true }); im.addEventListener('error', () => {}, { once: true }); }
})();

/* Private visitor counter: no cookies, nothing personal sent */
function shavCount(server) {
  if (!server || navigator.webdriver || /^(localhost|127\.)/.test(location.hostname)) return;
  let n = 0;
  try { const d = new Date().toDateString(); if (localStorage.getItem('shav-seen') !== d) { localStorage.setItem('shav-seen', d); n = 1; } } catch (e) { n = 0; }
  const body = JSON.stringify({ p: location.pathname, r: document.referrer, n });
  try { if (!navigator.sendBeacon || !navigator.sendBeacon(server + '/hit', body)) fetch(server + '/hit', { method: 'POST', body, keepalive: true, mode: 'no-cors' }); } catch (e) {}
}
