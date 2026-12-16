/* Avero Residences by Zain Properties. Vanilla JS, no build step. */
(() => {
  'use strict';

  /* ---------- settings ---------- */
  // Hero video: the sketch-to-building clip (9:16, 720x1280, 7 s, keyframe every 8 frames for smooth scrubbing).
  // Set to null to fall back to the sheet's scroll wipe from the pencil drawing to the render.
  const HERO_VIDEO = null;   // was 'assets/video/hero.mp4'; the drawing sheet it played in was removed (2026-12-15)

  // Visit form. 'whatsapp' opens WhatsApp with the visitor's details filled in; they press send there.
  // Other modes: 'mailto' (set FORM_EMAIL) or 'demo' (sends nothing). For a server endpoint, replace sendVisit() below.
  const FORM_MODE = 'whatsapp';
  const FORM_WHATSAPP = '254143222111'; // +254 143 222 111, digits only
  const FORM_EMAIL = '';

  // Keep identical to the @media gate list in site.css.
  const STATIC_Q = '(max-width: 720px), (orientation: portrait) and (max-width: 1024px), (orientation: portrait) and (pointer: coarse), (orientation: landscape) and (pointer: coarse) and (max-height: 560px), (prefers-reduced-motion: reduce)';

  /* ---------- helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const round = (v, d = 1000) => Math.round(v * d) / d;
  const onMQ = (mq, fn) => (mq.addEventListener ? mq.addEventListener('change', fn) : mq.addListener(fn));
  function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

  // scroll smoothly to a point, through the shared smooth scroll (assets/motion.js) when it is running
  const glide = top => {
    if (window.AveroMotion) window.AveroMotion.scrollTo(top);
    else window.scrollTo({ top, behavior: 'smooth' });
  };

  const mqStatic = matchMedia(STATIC_Q);
  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  let isStatic = mqStatic.matches;
  let reduced = mqReduce.matches;

  /* ---------- split text: readable sentence + aria-hidden visual words ---------- */
  function splitWords(el, seed) {
    const text = el.textContent.trim().replace(/\s+/g, ' ');
    const r = rng(seed);
    el.textContent = '';
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = text;
    const vis = document.createElement('span');
    vis.setAttribute('aria-hidden', 'true');
    text.split(' ').forEach((word, i) => {
      if (i) vis.appendChild(document.createTextNode(' '));
      const w = document.createElement('span');
      w.className = 'w';
      w.textContent = word;
      w.style.setProperty('--d', i);
      w.style.setProperty('--rise', (0.38 + r() * 0.34).toFixed(3) + 'em');
      vis.appendChild(w);
    });
    el.append(sr, vis);
  }
  $$('[data-split]').forEach((el, i) => splitWords(el, 7 + i * 31));
  $$('.b-drop .line').forEach((el, i) => el.style.setProperty('--li', i));

  /* ---------- hero journey ---------- */
  const hero = $('.hero');
  const stage = $('.stage');
  const sheet = $('.sheet');
  const video = $('.scrub') || document.createElement('video');   // the sheet and its video are gone; a stand-in keeps the old code quiet
  const cue = $('.cue');

  const bands = $$('.band').map((el, i, arr) => ({
    el,
    a: +el.dataset.a,
    b: +el.dataset.b,
    ramp: el.dataset.ramp ? +el.dataset.ramp : 0,
    first: i === 0,
    last: i === arr.length - 1,
    op: -1, k: -1, off: null
  }));

  let heroTop = 0, heroRange = 1, vw = 0, vh = 0;
  let target = 0, shown = 0, lastWipe = -1, lastCue = -1;
  let loadK = 0, loadStart = 0, loadRunning = false;
  let videoReady = false, duration = 0, seekBusy = false, pendingTime = null, lastSeek = -1;

  /* ---------- plumb line ---------- */
  const plumb = $('.plumb');
  const plumbLabel = $('.plumb-label');
  const chapterLinks = $$('.chapters a');
  const chapterSecs = chapterLinks.map(a => document.getElementById(a.dataset.ch));
  const TICKS = [0.40, 0.52, 0.64, 0.76, 0.88];
  chapterLinks.forEach((a, i) => a.parentElement.style.setProperty('--t', (TICKS[i] * 100) + '%'));
  let plumbPts = [[0, 0], [1, 1]], plumbTarget = 0, plumbShown = 0, trackH = 0;
  let lastPl = -1, activeCh = -2, chTops = [];

  const docTop = el => el.getBoundingClientRect().top + window.scrollY;

  function measure() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    heroTop = docTop(hero);
    if (!isStatic) {
      const sh = stage.clientHeight || vh;
      heroRange = Math.max(1, hero.offsetHeight - sh);
      lastWipe = -1;
    }
    // plumb mapping: the hero takes the bob to 30%, then each chapter lands on its tick
    const docEnd = Math.max(1, document.documentElement.scrollHeight - vh);
    const heroEnd = isStatic ? Math.max(1, hero.offsetHeight * 0.6) : heroTop + heroRange;
    const pts = [[0, 0], [heroEnd, 0.30]];
    chTops = chapterSecs.map(s => docTop(s));
    chTops.forEach((top, i) => {
      const prev = pts[pts.length - 1][0];
      pts.push([clamp(top - vh * 0.45, prev + 1, docEnd + i), TICKS[i]]);
    });
    pts.push([Math.max(docEnd, pts[pts.length - 1][0] + 1), 1]);
    plumbPts = pts;
    trackH = plumb ? plumb.clientHeight : 0;
    lastPl = -1;
  }

  function plumbAt(y) {
    const p = plumbPts;
    if (y <= p[0][0]) return p[0][1];
    for (let i = 1; i < p.length; i++) {
      if (y <= p[i][0]) {
        const t = (y - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
        return p[i - 1][1] + t * (p[i][1] - p[i - 1][1]);
      }
    }
    return 1;
  }

  function onScroll() {
    const y = window.scrollY;
    target = isStatic ? 0 : clamp((y - heroTop) / heroRange, 0, 1);
    plumbTarget = plumbAt(y);
    // active chapter (no lerp needed: it only changes at boundaries)
    let ch = -1;
    chTops.forEach((top, i) => { if (y >= top - vh * 0.45) ch = i; });
    if (ch !== activeCh) {
      activeCh = ch;
      chapterLinks.forEach((a, i) => (i === ch ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
      if (plumbLabel) {
        plumbLabel.textContent = ch >= 0 ? chapterLinks[ch].textContent.trim() : '';
        plumb.style.setProperty('--plo', ch >= 0 ? 1 : 0);
      }
    }
    kick();
  }

  let raf = 0, last = 0;
  function kick() {
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function frame(now) {
    const dt = Math.min(64, now - last);
    last = now;
    const a = 1 - Math.pow(1 - 0.16, dt / 16.667);
    shown += (target - shown) * a;
    if (Math.abs(target - shown) < 0.0002) shown = target;
    plumbShown += (plumbTarget - plumbShown) * a;
    if (Math.abs(plumbTarget - plumbShown) < 0.0002) plumbShown = plumbTarget;
    if (loadRunning) {
      const t = clamp((now - loadStart) / 1500, 0, 1);
      loadK = 1 - Math.pow(1 - t, 3);
      if (t >= 1) loadRunning = false;
    }
    render();
    if (shown !== target || plumbShown !== plumbTarget || loadRunning) raf = requestAnimationFrame(frame);
    else raf = 0;
  }

  function render() {
    if (!isStatic) {
      const p = shown;
      if (videoReady) {
        const t = p * Math.max(0, duration - 0.05);
        if (Math.abs(t - lastSeek) > 1 / 60) { lastSeek = t; seek(t); }
      } else {
        // the drawing turns real from the crown down: pure sketch for the first 6%, finished by 92%
        const w = round(clamp((p - 0.06) / 0.86, 0, 1), 10000);
        if (sheet && w !== lastWipe) {
          sheet.style.setProperty('--y', (w * 108 - 4).toFixed(2) + '%');
          sheet.style.setProperty('--lo', round(Math.min(1, w * 14, (1 - w) * 14), 100));
          lastWipe = w;
        }
      }
      for (const b of bands) {
        const f = Math.min(0.02, (b.b - b.a) / 3);
        const inn = b.first ? 1 : smooth((p - b.a) / f);
        const out = b.last ? 1 : smooth((b.b - p) / f);
        const op = round(Math.min(inn, out));
        let k = clamp((p - b.a) / (b.ramp || Math.min(0.025, (b.b - b.a) * 0.35)), 0, 1);
        if (b.first) k = Math.max(k, loadK);
        k = round(k);
        if (op !== b.op) { b.el.style.opacity = op; b.op = op; }
        if (k !== b.k) { b.el.style.setProperty('--k', k); b.k = k; }
        const off = op < 0.5;
        if (off !== b.off) { b.el.classList.toggle('off', off); b.off = off; }
      }
      const c = round(1 - smooth(p / 0.03), 100);
      if (c !== lastCue && cue) { cue.style.setProperty('--cue', c); lastCue = c; }
    }
    if (plumb && trackH) {
      const pl = round(plumbShown, 10000);
      if (pl !== lastPl) {
        plumb.style.setProperty('--pl', pl);
        plumb.style.setProperty('--py', (pl * trackH).toFixed(1) + 'px');
        lastPl = pl;
      }
    }
  }

  // keyboard users: focusing a link in a hidden band brings that band into view
  // (keyboard only: a mouse click also focuses the link, and jumping here would cancel the scroll to where it leads)
  bands.forEach(b => b.el.addEventListener('focusin', e => {
    if (isStatic || !e.target.matches(':focus-visible')) return;
    const y = heroTop + ((b.a + b.b) / 2) * heroRange;
    if (Math.abs(window.scrollY - y) <= 4) return;
    // 'instant' beats the CSS smooth scroll, and waiting a frame lets the browser finish its own focus scroll first
    requestAnimationFrame(() => {
      window.scrollTo({ top: y, behavior: 'instant' });
      onScroll();
      shown = target;
      plumbShown = plumbTarget;
      render();
    });
  }));

  /* ---------- optional hero video (Blob, ring, watchdog, gated seeks) ---------- */
  function setRing(frac) { if (cue) cue.style.setProperty('--ld', (126 * (1 - clamp(frac, 0, 1))).toFixed(1)); }
  function seek(t) {
    if (seekBusy) { pendingTime = t; return; }
    seekBusy = true;
    pendingTime = null;
    try { video.currentTime = t; } catch (e) { seekBusy = false; }
  }
  video.addEventListener('seeked', () => {
    seekBusy = false;
    if (pendingTime !== null) { const t = pendingTime; pendingTime = null; seek(t); }
  });
  video.addEventListener('error', () => {
    seekBusy = false; pendingTime = null; videoReady = false;
    stage.classList.remove('video-ready');
    lastWipe = -1; kick();
  });
  let videoStarted = false;
  function loadVideo() {
    if (!HERO_VIDEO || isStatic || videoStarted) return;
    videoStarted = true;
    cue && cue.classList.add('loading');
    setRing(0);
    const ctrl = 'AbortController' in window ? new AbortController() : null;
    const watchdog = setTimeout(() => ctrl && ctrl.abort(), 20000);
    const done = () => { clearTimeout(watchdog); cue && cue.classList.remove('loading'); setRing(1); };
    fetch(HERO_VIDEO, ctrl ? { signal: ctrl.signal } : {})
      .then(async res => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const len = +res.headers.get('content-length') || 0;
        const type = res.headers.get('content-type') || 'video/mp4';
        let blob;
        if (len > 8e6 && res.body && res.body.getReader) {
          const reader = res.body.getReader();
          const chunks = [];
          let got = 0;
          for (;;) {
            const { done: end, value } = await reader.read();
            if (end) break;
            chunks.push(value);
            got += value.length;
            setRing(got / len);
          }
          blob = new Blob(chunks, { type });
        } else {
          blob = await res.blob();
        }
        done();
        video.src = URL.createObjectURL(blob);
        video.addEventListener('loadeddata', () => {
          duration = video.duration || 0;
          if (!duration) return;
          videoReady = true;
          stage.classList.add('video-ready');
          lastSeek = -1;
          kick();
        }, { once: true });
        video.load();
      })
      .catch(() => { done(); /* the still journey stays; the page is complete without video */ });
  }

  /* ---------- reveals, map, stack ---------- */
  // The stats used to count up from zero. They now show their real numbers from the start:
  // a count-up shows no real change, it only delays the figure.
  const revealEls = $$('.reveal, .reveal-stack, .around');
  function reveal(el) {
    if (el.classList.contains('in')) return;
    el.classList.add('in');
    setTimeout(() => el.classList.add('done'), reduced ? 0 : 900);
  }
  let io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(entries => entries.forEach(e => {
      if (e.isIntersecting) { reveal(e.target); io.unobserve(e.target); }
    }), { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
  }
  function pinToFinalStates() {
    revealEls.forEach(el => { el.classList.add('in', 'done'); if (io) io.unobserve(el); });
    $$('[data-count]').forEach(s => { s.textContent = (+s.dataset.count).toLocaleString('en-GB'); });
    loadK = 1; loadRunning = false;
  }
  function unpin() {
    // anything already shown stays shown; anything not yet reached animates when reached
    revealEls.forEach(el => { if (!el.classList.contains('in') && io) io.observe(el); });
  }

  /* ---------- mode switching (the five gates, live both ways) ---------- */
  function setMode() {
    const wasStatic = isStatic;
    isStatic = mqStatic.matches;
    reduced = mqReduce.matches;
    if (isStatic) {
      bands.forEach(b => { b.el.style.opacity = ''; b.el.style.removeProperty('--k'); b.op = b.k = -1; b.off = null; });
    } else if (wasStatic) {
      lastWipe = -1; lastCue = -1;
      loadVideo();
    }
    measure();
    onScroll();
    shown = target;
    plumbShown = plumbTarget;
    render();
    if (reduced) pinToFinalStates(); else unpin();
  }
  onMQ(mqStatic, setMode);
  onMQ(mqReduce, setMode);

  let measureQueued = false;
  function queueMeasure() {
    if (measureQueued) return;
    measureQueued = true;
    requestAnimationFrame(() => { measureQueued = false; measure(); onScroll(); });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', queueMeasure);
  if ('ResizeObserver' in window) new ResizeObserver(queueMeasure).observe(document.querySelector('main'));
  document.addEventListener('visibilitychange', () => document.body.classList.toggle('paused', document.hidden));

  /* ---------- menu ---------- */
  const menu = $('#menu');
  const menuBtn = $('.nav-menu');
  menuBtn.setAttribute('aria-expanded', 'false');
  const AM = window.AveroMotion;
  const menuAnim = () => !reduced && window.gsap;
  menuBtn.addEventListener('click', () => {
    if (typeof menu.showModal === 'function') menu.showModal(); else menu.setAttribute('open', '');
    menuBtn.setAttribute('aria-expanded', 'true');
    if (AM) AM.stop();
    if (menuAnim()) {
      gsap.fromTo(menu, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.9, ease: 'expo.inOut', overwrite: true });
      if (AM && AM.menuIn) AM.menuIn();
    }
  });
  const shut = () => { if (typeof menu.close === 'function') menu.close(); else menu.removeAttribute('open'); };
  // closes with the sheet lifting away; then() runs as soon as the page can move again
  const closeMenu = then => {
    if (AM) AM.start();
    if (typeof then === 'function') then();
    if (!menuAnim() || !menu.open) { shut(); return; }
    gsap.to(menu, { clipPath: 'inset(0% 0% 100% 0%)', duration: 0.75, ease: 'expo.inOut', overwrite: true, onComplete: () => { shut(); gsap.set(menu, { clearProps: 'clipPath' }); } });
  };
  menu.addEventListener('close', () => { menuBtn.setAttribute('aria-expanded', 'false'); if (AM) AM.start(); });
  menu.addEventListener('cancel', e => { e.preventDefault(); closeMenu(); });   // Escape
  $('.menu-close').addEventListener('click', () => closeMenu());
  menu.addEventListener('click', e => { if (e.target === menu) closeMenu(); });
  $$('.menu-list a').forEach(a => a.addEventListener('click', e => {
    const hash = a.getAttribute('href');
    const dest = document.querySelector(hash);
    if (!dest) return;
    e.preventDefault();
    // the page jumps behind the sheet, and the sheet lifts away to show it
    closeMenu(() => {
      if (!dest.hasAttribute('tabindex')) dest.setAttribute('tabindex', '-1');
      if (AM) AM.scrollTo(dest, { immediate: true });
      else dest.scrollIntoView({ behavior: 'instant', block: 'start' });
      history.replaceState(null, '', hash);
    });
    setTimeout(() => dest.focus({ preventScroll: true }), menuAnim() ? 760 : 0);
  }));

  /* ---------- who's moving in? ---------- */
  const NOTES = {
    solo: 'Living on your own? Start with a studio, a mini 1 bed or a loft.',
    couple: 'For two: a 1 bed, a loft, or a 1 bed duplex with the bedroom upstairs.',
    family: 'Room to grow: a 2 bed, or a 2 or 3 bed duplex across two floors.',
    invest: 'Buying to let? Look at the compact homes: the studio, the mini 1 bed and the 1 bed.'
  };
  const coll = $('.collections');
  const rows = $$('.type');
  const note = $('.finder-note');
  const clearBtn = $('.finder-clear');
  const radios = $$('input[name="who"]');
  const defaultNote = note.textContent;
  rows.forEach(r => {
    const fit = document.createElement('span');
    fit.className = 'fit';
    fit.textContent = 'Good fit';
    r.querySelector('.type-name').appendChild(fit);
  });
  // one persona state for the list and the carousel: setWho() changes it, whoListeners hear about it,
  // and it is kept in the address as ?for=solo|couple|family|invest so a reload or a shared link restores it
  const WHO = radios.map(r => r.value);
  const whoListeners = [];
  let who = null;
  function applyWho(v) {
    who = v || null;
    let o = 0;
    coll.classList.toggle('filtering', !!who);
    rows.forEach(r => {
      const m = !!who && r.dataset.for.split(' ').includes(who);
      r.classList.toggle('match', m);
      r.style.setProperty('--o', m && !reduced ? o++ : 0);
    });
    note.textContent = who ? NOTES[who] : defaultNote;
    clearBtn.hidden = !who;
    const url = new URL(location.href);
    if (who) url.searchParams.set('for', who); else url.searchParams.delete('for');
    history.replaceState(history.state, '', url);
    whoListeners.forEach(f => f(who));
  }
  function setWho(v) {
    radios.forEach(r => { r.checked = r.value === v; });
    applyWho(v);
  }
  radios.forEach(r => r.addEventListener('change', () => applyWho(r.value)));
  clearBtn.addEventListener('click', () => {
    setWho(null);
    radios[0].focus();
  });
  const whoFromUrl = new URLSearchParams(location.search).get('for');
  if (WHO.includes(whoFromUrl)) setWho(whoFromUrl);

  /* ---------- prices and availability ----------
     All figures come from assets/availability-data.js. The HTML holds the same figures as a
     fallback; this replaces them, so updating the data file updates the whole page. */
  const AV = window.AVERO_AVAILABILITY;
  const avTable = $('.avail-table');
  if (AV && avTable) {
    const num = n => n.toLocaleString('en-US');
    const toUsd = kes => Math.round(kes / AV.kesPerUsd);
    const TYPES = ['Studio', 'Mini 1 Bed', '1 Bed', '2 Bed', 'Loft', '1 Bed Duplex', '2 Bed Duplex', '3 Bed Duplex'];
    const homes = [];
    AV.floors.forEach(f => AV.layouts[f.layout].forEach((l, i) => {
      const no = String(f.first * 100 + i + 1);
      const status = AV.status[no] || 'Available';
      homes.push({ no, floor: f.label, type: l[0], facing: l[1] + (l[2] ? ', corner' : ''), m2: l[3], sqft: l[4], status, kes: status === 'Available' ? f.kes[i] : null });
    }));
    const isOpen = h => h.status === 'Available';
    const lowest = list => { const p = list.filter(h => h.kes).map(h => h.kes); return p.length ? Math.min(...p) : null; };
    const priceText = kes => `KES ${num(kes)} (USD ${num(toUsd(kes))})`;

    // the date, the rate and the lowest price wherever the copy mentions them
    const [y, m, d] = AV.asOf.split('-').map(Number);
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const from = lowest(homes.filter(isOpen));
    $$('[data-av]').forEach(el => {
      const k = el.dataset.av;
      if (k === 'date') el.textContent = `${d} ${MONTHS[m - 1]} ${y}`;
      if (k === 'rate') el.textContent = String(AV.kesPerUsd);
      if (k === 'from-kes' && from) el.textContent = `KES ${num(from)}`;
      if (k === 'from-usd' && from) el.textContent = `USD ${num(toUsd(from))}`;
    });

    // each type of home: its lowest price still for sale, and how many are left
    $$('.type[data-type]').forEach(row => {
      const all = homes.filter(h => h.type === row.dataset.type);
      const open = all.filter(isOpen);
      const low = lowest(open);
      const price = row.querySelector('.type-price');
      const link = row.querySelector('.type-avail');
      if (low) {
        price.querySelector('.kes').textContent = `KES ${num(low)}`;
        price.querySelector('.usd').textContent = `USD ${num(toUsd(low))}`;
      } else {
        price.textContent = open.length ? 'Price on request' : 'All booked or sold';
      }
      const sr = link.querySelector('.sr-only').outerHTML;
      link.innerHTML = `${open.length} of ${all.length} available${sr}`;
    });

    // one set of controls for the plan and the list: a floor, a type of home, available only
    const fSel = $('#av-floor'), typeBox = $('#av-type'), openBox = $('#av-open'), sum = $('#av-sum'), cap = $('#av-cap');
    const body = avTable.tBodies[0];
    const option = (value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; return o; };
    fSel.append(option('', 'All floors'));
    AV.floors.forEach(f => {
      const n = homes.filter(h => h.floor === f.label && isOpen(h)).length;
      fSel.append(option(f.label, `${f.label} (${n ? n + ' available' : 'none left'})`));
    });
    fSel.value = AV.floors[0].label;
    const floorOf = label => AV.floors.find(f => f.label === label);
    const typesFor = fl => fl ? TYPES.filter(t => AV.layouts[floorOf(fl).layout].some(l => l[0] === t)) : TYPES;
    const plural = { 'Studio': 'studios', 'Mini 1 Bed': 'mini 1 bed homes', '1 Bed': '1 bed homes', '2 Bed': '2 bed homes', 'Loft': 'lofts',
      '1 Bed Duplex': '1 bed duplexes', '2 Bed Duplex': '2 bed duplexes', '3 Bed Duplex': '3 bed duplexes' };
    let ty = '';
    // the type chips show only the types the chosen floor has
    function drawTypes() {
      const list = typesFor(fSel.value);
      if (ty && !list.includes(ty)) ty = '';
      typeBox.replaceChildren(...['', ...list].map(t => {
        const label = document.createElement('label');
        label.className = 'seg';
        label.innerHTML = `<input type="radio" name="av-type" value="${t}"${t === ty ? ' checked' : ''}><span>${t || 'All types'}</span>`;
        return label;
      }));
    }
    typeBox.addEventListener('change', e => { ty = e.target.value; render(); });
    const noPrice = '<span class="sr-only">No price listed</span>';

    /* the plan: floors 1 to 12. Each home's outline, traced from plan-typical.jpg in its own pixels. */
    const SHAPES = [
      '165,95 172,58 190,30 215,15 445,15 445,132 394,132 394,345 165,345',
      '165,345 394,345 394,518 165,518',
      '165,518 394,518 394,690 440,690 440,832 425,848 400,862 365,877 330,886 260,888 225,884 198,870 178,848 167,820 165,790',
      '440,655 653,655 653,827 570,830 565,855 548,878 522,891 470,893 448,886 440,870',
      '653,655 866,655 866,827 653,827',
      '866,655 1082,655 1082,893 1010,893 985,880 970,858 965,830 866,827',
      '1082,652 1355,652 1380,662 1398,690 1405,720 1405,830 1395,862 1370,885 1340,895 1082,895',
      '1168,470 1398,470 1398,610 1390,632 1372,645 1168,645',
      '1168,470 1168,215 1180,188 1205,165 1240,152 1300,150 1340,160 1370,180 1390,210 1398,250 1398,470',
      '982,385 982,255 988,215 1005,185 1030,168 1070,162 1115,170 1140,185 1160,205 1168,230 1168,385',
      '880,352 982,352 982,600 880,600',
      '778,352 880,352 880,600 778,600',
      '677,352 778,352 778,600 677,600',
      '577,352 677,352 677,600 577,600',
      '442,205 612,205 612,270 605,290 590,298 576,300 576,385 442,385',
      '442,15 535,15 560,25 572,45 576,75 576,110 596,114 608,128 612,150 612,205 442,205'
    ];
    const map = $('.plan-map'), note = $('.plan-note'), pick = $('.plan-pick');
    const pickHint = pick ? pick.innerHTML : '';
    const SVG = 'http://www.w3.org/2000/svg';
    const aptFloors = AV.floors.filter(f => f.layout === 'apt');
    const spots = [], holes = [];
    const sheet = $('.plan-sheet'), nightMask = $('#night-mask');
    let chosen = -1;
    if (map) {
      map.setAttribute('role', 'radiogroup');
      SHAPES.forEach((pts, i) => {
        const g = document.createElementNS(SVG, 'g');
        g.setAttribute('class', 'home');
        g.setAttribute('role', 'radio');
        g.setAttribute('aria-checked', 'false');
        g.setAttribute('tabindex', i ? '-1' : '0');
        ['glow', 'shape', 'mark'].forEach(c => {
          const p = document.createElementNS(SVG, 'polygon');
          p.setAttribute('points', pts);
          p.setAttribute('class', c);
          g.append(p);
        });
        // its hole in the night shade, opened while it is lit
        const hole = document.createElementNS(SVG, 'polygon');
        hole.setAttribute('points', pts);
        hole.setAttribute('fill', '#fff');
        nightMask.append(hole);
        holes.push(hole);
        // choosing the chosen home again lets it go, so the plan can return to day
        g.addEventListener('click', () => choose(chosen === i ? -1 : i));
        map.append(g);
        spots.push(g);
      });
      // one stop on the Tab key; the arrow keys move between homes, as in any group of radio buttons
      map.addEventListener('keydown', e => {
        const at = spots.indexOf(document.activeElement);
        if (at < 0) return;
        const moves = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
        let to = null;
        if (e.key in moves) to = (at + moves[e.key] + spots.length) % spots.length;
        if (e.key === 'Home') to = 0;
        if (e.key === 'End') to = spots.length - 1;
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); choose(chosen === at ? -1 : at); spots[at].focus(); return; }
        if (to === null) return;
        e.preventDefault();
        choose(to);
        spots[to].focus();
      });
    }

    // what the plan says about home position i: on one floor, or across floors 1 to 12
    function homesAt(i) {
      const fl = fSel.value;
      const floors = fl ? [floorOf(fl)] : aptFloors;
      return floors.map(f => homes.find(h => h.no === String(f.first * 100 + i + 1)));
    }
    // night falls on the plan while any home is lit: the picked type, the available ones, or the one you chose
    function paintNight() {
      const off = map.classList.contains('off');
      let any = false;
      spots.forEach((g, i) => {
        const on = !off && (g.classList.contains('lit') || i === chosen);
        holes[i].setAttribute('fill', on ? '#000' : '#fff');
        any = any || on;
      });
      map.classList.toggle('night-on', any);
      sheet.classList.toggle('night-on', any);
    }
    // the list of homes stays hidden until there is something chosen to list: a type of home, a home on the plan,
    // or a duplex floor (which the plan cannot draw, so the list is the only place its homes appear)
    const homesList = $("#homes-list");
    function syncList() {
      if (!homesList) return;
      homesList.hidden = !(ty || chosen >= 0 || (map && map.classList.contains("off")));
    }
    function choose(i) {
      chosen = i;
      syncList();
      spots.forEach((g, k) => {
        g.setAttribute('aria-checked', k === i ? 'true' : 'false');
        g.setAttribute('tabindex', k === (i < 0 ? 0 : i) ? '0' : '-1');
      });
      paintNight();
      if (!pick) return;
      if (i < 0) { pick.innerHTML = pickHint; return; }
      const list = homesAt(i), h = list[0], fl = fSel.value;
      const size = `${h.m2}&nbsp;m², ${num(h.sqft)} sq ft`;
      if (fl) {
        const price = h.kes
          ? `<span class="kes">KES ${num(h.kes)}</span><span class="usd">USD ${num(toUsd(h.kes))}</span>`
          : 'Not listed once a home is booked or sold';
        pick.innerHTML =
          `<p class="pick-no">Home ${h.no}<span>${h.floor}</span></p>` +
          `<p class="pick-type">${h.type}, facing ${h.facing}</p>` +
          `<dl class="pick-facts"><dt>Size</dt><dd>${size}</dd><dt>Price</dt><dd>${price}</dd><dt>Status</dt><dd>${h.status}</dd></dl>` +
          (isOpen(h)
            ? `<a class="pick-ask" href="#visit" data-type="${h.type}" data-msg="I’d like to know more about home ${h.no}.">Ask about home ${h.no}</a>`
            : `<a class="pick-ask" href="#visit" data-type="${h.type}" data-msg="I’d like to know about ${plural[h.type]} like home ${h.no}.">Ask about ${plural[h.type]} like it</a>`);
      } else {
        const open = list.filter(isOpen);
        const p = open.map(x => x.kes).filter(Boolean);
        const range = p.length ? (Math.min(...p) === Math.max(...p) ? `KES ${num(p[0])}` : `KES ${num(Math.min(...p))} to ${num(Math.max(...p))}`) : '';
        const pos = String(i + 1).padStart(2, '0');
        pick.innerHTML =
          `<p class="pick-no">Home ${pos}<span>on floors 1 to 12</span></p>` +
          `<p class="pick-type">${h.type}, facing ${h.facing}</p>` +
          `<dl class="pick-facts"><dt>Size</dt><dd>${size}</dd><dt>For sale</dt><dd>${open.length} of ${list.length} floors</dd>` +
          (range ? `<dt>Price</dt><dd>${range}</dd>` : '') + `</dl>` +
          `<p class="pick-type">Pick a floor above for one home’s price.</p>`;
      }
    }
    // the visit form: "Ask about home 503" fills in the type of home, and the message if it is still empty
    pick && pick.addEventListener('click', e => {
      const a = e.target.closest('.pick-ask');
      if (!a) return;
      const home = $('#f-home'), msg = $('#f-msg');
      if (home) home.value = a.dataset.type;
      if (msg && !msg.value.trim()) msg.value = a.dataset.msg;
    });

    function drawPlan(scope) {
      if (!map) return;
      const fl = fSel.value;
      const onDuplexFloor = fl && floorOf(fl).layout !== 'apt';
      const duplexType = ty && !typesFor(aptFloors[0].label).includes(ty);
      const off = onDuplexFloor || duplexType;
      map.classList.toggle('off', !!off);
      map.setAttribute('aria-label', fl ? `Homes on ${fl.toLowerCase()}` : 'Homes on floors 1 to 12');
      if (off) map.setAttribute('aria-hidden', 'true'); else map.removeAttribute('aria-hidden');
      note.hidden = !off;
      if (off) {
        note.textContent = onDuplexFloor
          ? `${fl} are duplexes, laid out differently from this plan. Every home on them is in the list below.`
          : `${plural[ty][0].toUpperCase() + plural[ty].slice(1)} are on floors 13 to 20, laid out differently from this plan. They are all in the list below.`;
        spots.forEach(g => g.setAttribute('tabindex', '-1'));
        if (pick) pick.innerHTML = pickHint;
        chosen = -1;
        paintNight();
        return;
      }
      const filtering = !!ty || openBox.checked;
      spots.forEach((g, i) => {
        const list = homesAt(i), h = list[0];
        const open = list.filter(isOpen);
        // on all floors, a home counts as taken only when it is gone on every floor
        const taken = fl ? !isOpen(h) : !open.length;
        g.classList.toggle('lit', filtering && (!ty || h.type === ty) && (!openBox.checked || !taken));
        g.classList.toggle('taken', taken);
        const where = fl ? `Home ${h.no}` : `Home ${String(i + 1).padStart(2, '0')}, floors 1 to 12`;
        const state = fl ? (h.kes ? `available, KES ${num(h.kes)}` : h.status.toLowerCase()) : `for sale on ${open.length} of ${list.length} floors`;
        g.setAttribute('aria-label', `${where}, ${h.type}, ${h.facing}, ${state}`);
      });
      // keep the chosen home if it still fits; otherwise clear the card
      if (chosen >= 0 && filtering && !spots[chosen].classList.contains('lit')) choose(-1);
      else choose(chosen);
    }

    // when nothing of a type is left on the chosen floor, say where it still is ("Still for sale on floors 2, 5 and 9.")
    function elsewhereText() {
      const floors = [...new Set(homes.filter(h => h.type === ty && isOpen(h)).map(h => h.floor))];
      if (!floors.length) return ` Every ${plural[ty].replace(/s$/, '').replace(/xe$/, 'x')} is booked or sold.`;
      // runs of single floors read as ranges: "1 to 7 and 9 to 12"; duplex pairs ("13–14") stay as they are
      const nums = [];
      floors.map(f => f.replace(/^Floors? /, '')).forEach(x => {
        const last = nums[nums.length - 1];
        if (/^\d+$/.test(x) && last && /^\d+$/.test(String(last.b)) && +x === last.b + 1) last.b = +x;
        else nums.push(/^\d+$/.test(x) ? { a: +x, b: +x } : { a: x, b: x });
      });
      const parts = nums.map(r => r.a === r.b ? `${r.a}` : r.b - r.a === 1 ? `${r.a}, ${r.b}` : `${r.a} to ${r.b}`);
      const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
      return ` Still for sale on ${parts.length > 1 || /to|–|,/.test(parts[0]) ? 'floors' : 'floor'} ${list}.`;
    }
    const LIST_PAGE = 24;   // rows shown before "Show all … homes"
    function render(all = false) {
      const fl = fSel.value;
      const scope = homes.filter(h => (!fl || h.floor === fl) && (!ty || h.type === ty));
      const open = scope.filter(isOpen);
      const shown = openBox.checked ? open : scope;
      const low = lowest(open);
      const line = `${fl || 'All floors'}, ${ty ? plural[ty] : 'all types'}: ${open.length} of ${scope.length} available` +
        (low ? `, from ${priceText(low)}.` : '.') +
        (ty && fl && !open.length ? elsewhereText() : '');
      sum.textContent = line;
      if (cap) cap.textContent = line;
      drawPlan(scope);
      syncList();
      avTable.classList.toggle('all-floors', !fl);
      if (!shown.length) {
        body.innerHTML = '<tr class="avail-empty"><td colspan="7"></td></tr>';
        body.querySelector('td').textContent = 'None available here.' +
          (ty && fl ? elsewhereText() : '') + ' Choose another floor or type of home.';
        return;
      }
      const rows = all ? shown : shown.slice(0, LIST_PAGE);
      const more = shown.length - rows.length;
      body.replaceChildren(...rows.map(h => {
        const tr = document.createElement('tr');
        if (!isOpen(h)) tr.className = 'taken';
        const kes = h.kes ? num(h.kes) : (isOpen(h) ? 'Ask us' : noPrice);
        const usd = h.kes ? num(toUsd(h.kes)) : noPrice;
        tr.innerHTML =
          `<th scope="row" class="av-no">${h.no}<span>${h.floor}</span></th>` +
          `<td class="av-type">${h.type}</td>` +
          `<td class="av-face">${h.facing}</td>` +
          `<td class="av-size">${h.m2}&nbsp;m²<span>${num(h.sqft)} sq ft</span></td>` +
          `<td class="num av-kes"${h.kes ? ' data-cur="KES"' : ''}>${kes}</td>` +
          `<td class="num av-usd"${h.kes ? ' data-cur="USD"' : ''}>${usd}</td>` +
          `<td class="av-status">${h.status}</td>`;
        return tr;
      }));
      // a long list stops after LIST_PAGE rows, so the rest of the page is not buried under it
      if (more > 0) {
        const tr = document.createElement('tr');
        tr.className = 'avail-more';
        const td = document.createElement('td');
        td.colSpan = 7;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn';
        btn.textContent = `Show all ${shown.length} homes`;
        const note = document.createElement('span');
        note.textContent = `Showing ${rows.length} of ${shown.length}.`;
        td.append(note, btn);
        tr.append(td);
        body.append(tr);
        btn.addEventListener('click', () => {
          render(true);
          // keep the reader's place: the first newly shown home takes focus
          const next = body.rows[rows.length] && body.rows[rows.length].querySelector('th');
          if (next) { next.tabIndex = -1; next.focus({ preventScroll: true }); }
        });
      }
    }
    fSel.addEventListener('change', () => { drawTypes(); render(); });
    openBox.addEventListener('change', () => render());
    // "35 of 48 available" on a type of home, or a type in Our Residences, opens the plan and the list on that type, available homes only
    $$('.type-avail, .residences__type').forEach(a => a.addEventListener('click', () => {
      fSel.value = '';
      ty = a.dataset.show;
      openBox.checked = true;
      drawTypes();
      render();
    }));
    drawTypes();
    render();
    // "See the homes on floor 12" in the tower (assets/tower.js) opens the plan and the list on that floor, all types
    document.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('[data-av-floor]');
      if (!a || !floorOf(a.dataset.avFloor)) return;
      fSel.value = a.dataset.avFloor;
      ty = '';
      drawTypes();
      render();
    });
  }

  /* ---------- tabs (rooftop amenities, places around) ---------- */
  // opts.vertical: Up/Down also move. opts.panelFocus: make the panel itself a tab stop
  // (only when it holds nothing focusable). opts.onSelect runs after each change.
  function tabset(list, opts = {}) {
    function select(tab, focus) {
      list.forEach(t => {
        const on = t === tab;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        const p = document.getElementById(t.getAttribute('aria-controls'));
        p.hidden = !on;
        p.classList.toggle('is-on', on);
      });
      if (focus) tab.focus();
      if (opts.onSelect) opts.onSelect(tab);
    }
    list.forEach((t, i) => {
      if (opts.panelFocus) document.getElementById(t.getAttribute('aria-controls')).tabIndex = 0;
      t.addEventListener('click', () => select(t));
      t.addEventListener('keydown', e => {
        const n = list.length;
        const next = e.key === 'ArrowRight' || (opts.vertical && e.key === 'ArrowDown');
        const prev = e.key === 'ArrowLeft' || (opts.vertical && e.key === 'ArrowUp');
        let j = null;
        if (next) j = (i + 1) % n;
        else if (prev) j = (i - 1 + n) % n;
        else if (e.key === 'Home') j = 0;
        else if (e.key === 'End') j = n - 1;
        if (j !== null) { e.preventDefault(); select(list[j], true); }
      });
    });
    return select;
  }

  /* The rooftop slides were replaced by the list rows in assets/motion.js (design-package section 28).
     The previous code is in versions/before-motion/site.js. */

  /* ---------- what's around: list, photo card and a tilted map ---------- */
  const around = $('.around');
  if (around) {
    const svg = $('.around-map', around);
    const placeTabs = $$('[role="tab"]', around);

    // Camera: high above the south side, looking north-north-west, so the map reads like a table top.
    // Ground units are the brochure map's (east = u, north = v), Avero at 0,0. Schematic, not to scale.
    const YAW = -12 * Math.PI / 180;
    const FX = Math.sin(YAW), FY = Math.cos(YAW);   // forward
    const RX = FY, RY = -FX;                         // right
    const CAM = { D: 900, f: 1100, H: 708, x0: 40, cx: 420, hy: -590 };
    const project = (u, v, z = 0) => {
      const x = u * RX + v * RY;
      const d = u * FX + v * FY + CAM.D;
      return [CAM.cx + CAM.f * (x - CAM.x0) / d, CAM.hy + CAM.f * (CAM.H - z) / d, d];
    };
    const n1 = v => Math.round(v * 10) / 10;
    const pathOf = pts => pts.map((p, i) => (i ? 'L' : 'M') + n1(p[0]) + ' ' + n1(p[1])).join('');
    const near = p => p[0] > -160 && p[0] < 960 && p[1] > -80 && p[1] < 720 && p[2] > 400;
    const SCALE0 = CAM.f / CAM.D;

    // streets: a jittered grid with gaps, bucketed by distance so nearer lines read heavier
    const rand = rng(7);
    const SP = 48, ANG = 12 * Math.PI / 180, CA = Math.cos(ANG), SA = Math.sin(ANG), N = 15;
    const nodes = [];
    for (let i = -N; i <= N; i++) {
      nodes[i + N] = [];
      for (let j = -N; j <= N; j++) {
        const a = i * SP + (rand() - .5) * 22, b = j * SP + (rand() - .5) * 22;
        nodes[i + N][j + N] = project(a * CA - b * SA, a * SA + b * CA);
      }
    }
    const roads = { far: '', mid: '', near: '' };
    const seg = (p, q) => {
      if (!near(p) || !near(q)) return;
      const d = (p[2] + q[2]) / 2;
      roads[d < 820 ? 'near' : d < 1020 ? 'mid' : 'far'] += pathOf([p, q]);
    };
    for (let i = 0; i <= 2 * N; i++) for (let j = 0; j <= 2 * N; j++) {
      if (i < 2 * N && rand() > .24) seg(nodes[i][j], nodes[i + 1][j]);
      if (j < 2 * N && rand() > .24) seg(nodes[i][j], nodes[i][j + 1]);
    }
    const curve = fn => { const pts = []; for (let k = 0; k <= 80; k++) { const p = project(...fn(k / 80)); if (near(p)) pts.push(p); } return pathOf(pts); };
    const arteries = [
      curve(t => [-720 + 1440 * t, -46 + 34 * Math.sin(t * 5.2)]),
      curve(t => [40 + 46 * Math.sin(t * 4.1), -720 + 1440 * t]),
      curve(t => [-260 + 900 * t, -720 + 1440 * t + 60 * Math.sin(t * 6)])
    ];
    const ring = r => { const pts = []; for (let k = 0; k <= 72; k++) { const a = k / 72 * Math.PI * 2; pts.push(project(Math.cos(a) * r, Math.sin(a) * r)); } return pathOf(pts) + 'Z'; };

    // Avero: an extruded tower, faces painted back to front
    const A = 18, TH = 110;
    const corners = [[-A, -A], [A, -A], [A, A], [-A, A]];
    const faces = corners.map((c, k) => {
      const c2 = corners[(k + 1) % 4];
      const nx = c[1] === c2[1] ? 0 : Math.sign(c[0]), ny = c[0] === c2[0] ? 0 : Math.sign(c[1]);
      const pts = [project(c[0], c[1]), project(c2[0], c2[1]), project(c2[0], c2[1], TH), project(c[0], c[1], TH)];
      let bands = '';
      for (let z = 13; z < TH; z += 13) bands += pathOf([project(c[0], c[1], z), project(c2[0], c2[1], z)]);
      const lit = .5 + .5 * (-nx * .55 + -ny * .25 + .2);   // light from the west
      return { d: (pts[0][2] + pts[1][2]) / 2, path: pathOf(pts) + 'Z', bands, lit };
    }).sort((a, b) => b.d - a.d);
    // the tower is the one marked thing on the map: shades of the accent blue, like glass catching the sky
    const shade = l => `rgb(${Math.round(70 + 93 * l)},${Math.round(104 + 97 * l)},${Math.round(128 + 98 * l)})`;
    const top = corners.map(c => project(c[0], c[1], TH));
    const topY = Math.min(...top.map(p => p[1]));
    const leftX = Math.min(...top.map(p => p[0]));
    const tower = faces.map(f => `<path class="tower-face" d="${f.path}" fill="${shade(f.lit)}"/><path class="tower-band" d="${f.bands}"/>`).join('') +
      `<path class="tower-face" d="${pathOf(top)}Z" fill="${shade(1.05)}"/>` +
      `<text class="home-name" x="${n1(leftX - 14)}" y="${n1(topY + 22)}" text-anchor="end">Avero</text>` +
      `<text class="home-addr" x="${n1(leftX - 14)}" y="${n1(topY + 44)}" text-anchor="end">Church Road</text>`;
    const g0 = project(0, 0);

    // pins, one per tab, sorted far to near with the tower among them
    const items = placeTabs.map(t => {
      const u = +t.dataset.u, v = +t.dataset.v;
      const g = project(u, v), h = project(u, v, 46);
      const s = CAM.f / g[2] / SCALE0;
      const left = t.dataset.label === 'left' || h[0] > 680;
      const lx = h[0] + (left ? -14 : 14) * s;
      const html = `<g class="pin" data-tab="${t.id}">` +
        `<ellipse class="pin-foot" cx="${n1(g[0])}" cy="${n1(g[1])}" rx="${n1(7 * s)}" ry="${n1(3 * s)}"/>` +
        `<line class="pin-stem" x1="${n1(g[0])}" y1="${n1(g[1])}" x2="${n1(h[0])}" y2="${n1(h[1])}"/>` +
        `<circle class="pin-ring" cx="${n1(h[0])}" cy="${n1(h[1])}" r="${n1(9 * s)}"/>` +
        `<circle class="pin-head" cx="${n1(h[0])}" cy="${n1(h[1])}" r="${n1(6.5 * s)}"/>` +
        `<text class="pin-label" x="${n1(lx)}" y="${n1(h[1] + 6)}" text-anchor="${left ? 'end' : 'start'}">${t.textContent}</text>` +
        `<circle class="pin-hit" cx="${n1(h[0])}" cy="${n1(h[1] + 10)}" r="26"/></g>`;
      return { d: g[2], html };
    });
    items.push({ d: g0[2], html: `<g class="tower">${tower}</g>` });
    items.sort((a, b) => b.d - a.d);

    // north arrow on the ground, bottom left
    const nb = project(-160, -200), nt = project(-160, -160);
    const ang = Math.atan2(nt[1] - nb[1], nt[0] - nb[0]) * 180 / Math.PI + 90;

    svg.innerHTML =
      `<g class="roads">
        <path class="road road-far" d="${roads.far}"/><path class="road road-mid" d="${roads.mid}"/><path class="road road-near" d="${roads.near}"/>
        ${arteries.map(d => `<path class="artery" d="${d}"/>`).join('')}
      </g>
      <path class="ring" d="${ring(110)}"/><path class="ring" d="${ring(230)}"/>
      <g class="north" transform="translate(${n1(nb[0])} ${n1(nb[1])}) rotate(${n1(ang)})"><path d="M0 -26 L7 -4 L0 -9 L-7 -4Z"/><text y="18" text-anchor="middle" transform="rotate(${n1(-ang)} 0 10)">N</text></g>
      <path class="route-glow"/><path class="route" pathLength="1"/>
      ${items.map(i => i.html).join('')}`;

    const route = $('.route', svg), routeGlow = $('.route-glow', svg);
    const pins = $$('.pin', svg);
    function drawRoute(tab) {
      const u = +tab.dataset.u, v = +tab.dataset.v;
      const cu = u / 2 + v * .18, cv = v / 2 - u * .18;     // a gentle bow, clear of the tower
      const pts = [];
      for (let k = 0; k <= 40; k++) {
        const s = k / 40, a = (1 - s) * (1 - s), b = 2 * (1 - s) * s, c = s * s;
        pts.push(project(b * cu + c * u, b * cv + c * v));
      }
      const d = pathOf(pts);
      route.setAttribute('d', d);
      routeGlow.setAttribute('d', d);
      route.classList.remove('go');
      void route.getBoundingClientRect();
      route.classList.add('go');
    }
    const selectPlace = tabset(placeTabs, {
      vertical: true,
      onSelect: tab => {
        pins.forEach(p => p.classList.toggle('on', p.dataset.tab === tab.id));
        drawRoute(tab);
      }
    });
    selectPlace(placeTabs.find(t => t.getAttribute('aria-selected') === 'true') || placeTabs[0]);
    pins.forEach(p => p.addEventListener('click', () => selectPlace(document.getElementById(p.dataset.tab))));

    $$('.credit a[target="_blank"]', around).forEach(a => {
      const sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = ' (opens in a new tab)';
      a.appendChild(sr);
    });
  }

  /* ---------- book a visit opens ----------
     The visit form sits under Let's talk and stays closed until someone asks for it: any link to #visit
     (the nav button, the menu, the Book a visit button, the footer, "Ask about home …") opens it, and the
     usual smooth scroll then carries the page down to it. Arriving on #visit opens it straight away.
     Without script the form simply shows. */
  const visitSec = $('#visit');
  const visitBtn = $('.contact__btn[aria-controls="visit"]');
  if (visitSec) {
    const opened = () => !visitSec.hidden;
    const openVisit = () => {
      if (opened()) return;
      visitSec.hidden = false;
      if (visitBtn) visitBtn.setAttribute('aria-expanded', 'true');
      if (!reduced) {
        visitSec.classList.add('is-opening');
        setTimeout(() => visitSec.classList.remove('is-opening'), 900);
      }
      // the page just grew: the smooth scroll and the scroll-linked motion need the new height before scrolling down
      const AM = window.AveroMotion;
      if (AM && AM.lenis) AM.lenis.resize();
      if (window.ScrollTrigger) window.ScrollTrigger.refresh();
    };
    if (location.hash === '#visit') {
      if (visitBtn) visitBtn.setAttribute('aria-expanded', 'true');
    } else {
      visitSec.hidden = true;
      if (visitBtn) visitBtn.setAttribute('aria-expanded', 'false');
    }
    // capture: open it before the scroll handlers (motion.js, the menu) measure where #visit is
    document.addEventListener('click', e => {
      const a = e.target.closest('a[href="#visit"]');
      if (a) openVisit();
    }, true);
    window.addEventListener('hashchange', () => {
      if (location.hash === '#visit' && !opened()) {
        openVisit();
        visitSec.scrollIntoView({ block: 'start' });
      }
    });
  }

  /* ---------- visit form ---------- */
  const form = $('#visit-form');
  const doneBox = $('.form-done', form);
  const F = name => form.elements.namedItem(name);
  const checks = [
    { el: F('name'), err: $('#e-name'), ok: v => v.trim().length > 0 },
    { el: F('phone'), err: $('#e-phone'), ok: v => /^[+\d\s()\-]+$/.test(v.trim()) && v.replace(/\D/g, '').length >= 9 },
    { el: F('email'), err: $('#e-email'), ok: v => !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) },
    { el: F('consent'), err: $('#e-consent'), ok: (v, el) => el.checked }
  ];
  $('#e-phone').textContent = 'Please add a phone number we can call, for example 0712 345 678.';
  let tried = false;
  function check(c) {
    const good = c.ok(c.el.value, c.el);
    c.el.setAttribute('aria-invalid', good ? 'false' : 'true');
    c.err.hidden = good;
    return good;
  }
  checks.forEach(c => {
    c.el.addEventListener('blur', () => { if (tried || c.el.value) check(c); });
    c.el.addEventListener(c.el.type === 'checkbox' ? 'change' : 'input', () => { if (c.el.getAttribute('aria-invalid') === 'true') check(c); });
  });
  function sendVisit(d) {
    const lines = [
      'Visit request for Avero',
      'Name: ' + d.name,
      'Phone: ' + d.phone,
      d.email ? 'Email: ' + d.email : '',
      'Home: ' + d.home,
      'When: ' + d.when,
      d.message ? 'Note: ' + d.message : ''
    ].filter(Boolean).join('\n');
    if (FORM_MODE === 'whatsapp' && FORM_WHATSAPP) {
      const url = 'https://wa.me/' + FORM_WHATSAPP + '?text=' + encodeURIComponent(lines);
      window.open(url, '_blank', 'noopener');
      return url;
    }
    if (FORM_MODE === 'mailto' && FORM_EMAIL) {
      window.location.href = 'mailto:' + FORM_EMAIL + '?subject=' + encodeURIComponent('Visit request: ' + d.name) + '&body=' + encodeURIComponent(lines);
    }
    return null; // demo mode: nothing leaves the page
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    tried = true;
    const bad = checks.filter(c => !check(c));
    if (bad.length) { bad[0].el.focus(); return; }
    const d = {
      name: F('name').value.trim(),
      phone: F('phone').value.trim(),
      email: F('email').value.trim(),
      home: F('home').value,
      when: F('when').value,
      message: F('message').value.trim()
    };
    const waUrl = sendVisit(d);
    const first = d.name.split(/\s+/)[0];
    doneBox.textContent = '';
    const h = document.createElement('p');
    h.className = 'done-title';
    h.textContent = 'Thank you, ' + first + '.';
    const p = document.createElement('p');
    doneBox.append(h, p);
    if (waUrl) {
      // the request only reaches us once they press send in WhatsApp, so say so plainly
      p.textContent = "Your request is ready in WhatsApp. Press send there, and we’ll call you to confirm a time.";
      const p2 = document.createElement('p');
      p2.className = 'done-alt';
      const a = document.createElement('a');
      a.className = 'link';
      a.href = waUrl;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = "WhatsApp didn’t open? Send your request here";
      const sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = ' (opens in a new tab)';
      a.appendChild(sr);
      p2.appendChild(a);
      doneBox.appendChild(p2);
    } else {
      p.textContent = "We’ll call you to confirm a time.";
    }
    // a mistyped phone number would lose the visit, so the filled-in form can come back to be corrected
    const p3 = document.createElement('p');
    p3.className = 'done-alt';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'link done-edit';
    edit.textContent = 'Edit your details';
    edit.addEventListener('click', () => {
      form.classList.remove('sent');
      doneBox.hidden = true;
      F('name').focus();
    });
    p3.appendChild(edit);
    doneBox.appendChild(p3);
    doneBox.hidden = false;
    form.classList.add('sent');
    doneBox.focus();
  });

  /* ---------- the roof from above ----------
     How it works, in plain words:
     - Pinning: the block is several screens tall and its stage is position:sticky, so the stage stays put
       on screen while you scroll through the block, then scrolls away at the end.
     - Scrubbing: how far you are through the block (0 at the start, 1 at the end) decides where the picture is.
       It moves only when you scroll, and goes back when you scroll back. "smooth" lets it glide to that spot.
     - Parallax: for the same scroll, each cloud travels a different distance from the roof: near clouds
       further, far ones less. That difference in speed is what reads as depth.
     With reduced motion none of this runs, and the CSS shows one still picture. */
  const ABOVE = {
    scrollPerPx: 2.4,                 // pixels of scrolling for each pixel the picture travels...
    minScreens: 1.4, maxScreens: 3,   // ...kept between these many screens of pinned scrolling
    openFrom: 0.5,    // the dark ground starts to part when the stage's top is this many screens down the window
    openOver: 0.18,   // ...and is fully open after this share of the pinned scroll
    smooth: 0.18,     // seconds the motion takes to catch up with the scroll
    grow: 0.08,       // the clouds swell by this much over the whole scroll
    clouds: [         // speed: times the roof's travel. at: when (0 to 1) the cloud's middle crosses the middle of the screen
      { sel: '.cloud-1', speed: 1.15, at: 0.05 },
      { sel: '.cloud-2', speed: 1.3, at: 0.8 },
      { sel: '.cloud-3', speed: 0.7, at: 0.45 }
    ],
    pinsFull: 0.25, pinsGone: 0.42,   // a name shows fully within this share of the screen's width from the middle, and is gone beyond the second
    pinsMinWidth: 640                 // on narrow screens the shares are taken of this width instead, so a name stays up while its place is in view
  };
  const above = $('.above');
  if (above) {
    const stage = $('.above-stage', above), frame = $('.above-frame', above), pins = $('.above-pins', above);
    const title = $('.above-title', above), aNote = $('.above-note', above);
    const curtains = $$('.above-curtain', above);
    const clouds = ABOVE.clouds.map(c => Object.assign({ el: $(c.sel, above), w: 0 }, c));
    const names = $$('li', pins).map(li => ({ li, x: parseFloat(li.style.getPropertyValue('--x')) / 100 }));
    const clamp01 = v => Math.min(1, Math.max(0, v));
    let live = false, W = 0, H = 0, frameW = 0, pan = 0, pinLen = 1;
    let goP = 0, goO = 0, atP = 0, atO = 0, aRaf = 0, aLast = 0;

    const aMeasure = () => {
      if (!live) return;
      W = stage.clientWidth; H = stage.clientHeight;
      frameW = frame.offsetWidth;
      pan = Math.max(0, frameW - W);
      pinLen = Math.min(ABOVE.maxScreens * H, Math.max(ABOVE.minScreens * H, pan * ABOVE.scrollPerPx));
      above.style.height = Math.round(H + pinLen) + 'px';
      clouds.forEach(c => { c.w = c.el.offsetWidth; });
    };
    const aTargets = () => {
      const top = above.getBoundingClientRect().top;
      goP = clamp01(-top / pinLen);
      goO = clamp01((ABOVE.openFrom * H - top) / (ABOVE.openFrom * H + ABOVE.openOver * pinLen));
    };
    const aPaint = () => {
      const x = -pan * atP;
      frame.style.transform = pins.style.transform = `translate3d(${x.toFixed(1)}px, -50%, 0)`;
      const o = atO * atO * (3 - 2 * atO);   // ease in and out
      curtains.forEach(c => { c.style.transform = `scaleX(${(1 - o).toFixed(4)})`; });
      const to = Math.min(1, Math.max(0, (o - 0.6) / 0.4));   // the title waits until the ground is 60% open
      title.style.setProperty('--o', to.toFixed(3));
      title.style.setProperty('--rise', ((1 - to) * 15).toFixed(3) + '%');
      aNote.style.setProperty('--o', o.toFixed(3));
      const grow = 1 + ABOVE.grow * atP;
      clouds.forEach(c => {
        const left = W / 2 + pan * c.speed * (c.at - atP) - c.w / 2;
        c.el.style.transform = `translate3d(${left.toFixed(1)}px, 0, 0) scale(${grow.toFixed(4)})`;
      });
      names.forEach(n => {
        const d = Math.abs(x + n.x * frameW - W / 2) / Math.max(W, ABOVE.pinsMinWidth);
        const v = d <= ABOVE.pinsFull ? 1 : d >= ABOVE.pinsGone ? 0 : 1 - (d - ABOVE.pinsFull) / (ABOVE.pinsGone - ABOVE.pinsFull);
        n.li.style.setProperty('--o', v.toFixed(3));
        n.li.style.setProperty('--rise', ((1 - v) * 10).toFixed(1) + 'px');
      });
    };
    const aFrame = now => {
      const k = 1 - Math.exp(-Math.min(0.05, (now - aLast) / 1000) / ABOVE.smooth);
      aLast = now;
      atP += (goP - atP) * k;
      atO += (goO - atO) * k;
      if (Math.abs(goP - atP) < 1e-4 && Math.abs(goO - atO) < 1e-4) { atP = goP; atO = goO; aRaf = 0; }
      else aRaf = requestAnimationFrame(aFrame);
      aPaint();
    };
    const aScroll = () => {
      if (!live) return;
      aTargets();
      if (!aRaf && (goP !== atP || goO !== atO)) { aLast = performance.now(); aRaf = requestAnimationFrame(aFrame); }
    };
    const aMode = () => {
      if (live === !reduced) { aMeasure(); aScroll(); return; }
      live = !reduced;
      above.classList.toggle('is-live', live);
      if (live) { aMeasure(); aTargets(); atP = goP; atO = goO; aPaint(); return; }
      cancelAnimationFrame(aRaf); aRaf = 0;
      above.style.height = '';
      [frame, pins, ...curtains, ...clouds.map(c => c.el)].forEach(el => { el.style.transform = ''; });
      [title, aNote, ...names.map(n => n.li)].forEach(el => { el.style.removeProperty('--o'); el.style.removeProperty('--rise'); });
    };
    let aResizeQueued = false;
    const aResize = () => {
      if (aResizeQueued) return;
      aResizeQueued = true;
      requestAnimationFrame(() => { aResizeQueued = false; aMeasure(); aScroll(); });
    };
    aMode();
    onMQ(mqReduce, aMode);
    window.addEventListener('scroll', aScroll, { passive: true });
    window.addEventListener('resize', aResize);
    window.addEventListener('load', aResize);
  }

  /* ---------- our residences ----------
     Pictures: hovering or focusing a group fades in its picture and opens its types; hovering or focusing a
     type fades in that type's own picture. On touch screens a tap opens or closes a group instead.
     Pinned scroll (wide screens, no reduced motion): the stage sticks while the section scrolls past.
       1. As it arrives, "Our" and "Residences" slide in from 15% of the width apart and meet.
       2. Once pinned, the words part just wide enough for a group name, and One Bedroom rises into the gap
          with its types beneath it.
       3. Each further stretch of scroll steps to the next type, Studio to 3 Bed Duplex: the type is underlined
          and its picture fades in. When the types move on to the next group, the old group name slides up
          out of the gap and the new one rises into it, and the gap resizes to fit.
     If "Our", the gap and "Residences" are wider than the window, the line is scaled down to fit.
     The words follow the scroll position, smoothed a little; the group names change at their scroll marks.
     Distances are in screens of scroll (1 = one window height) after the stage has pinned. */
  const RES = {
    approach: 0.15,              // how far apart the words start, as a share of the window width
    split: [0.05, 0.45],         // screens over which the words part
    enter: 0.25,                 // screens at which One Bedroom moves into the gap
    dimTo: 0.5,                  // the words' opacity once parted
    pad: 0.35,                   // space either side of the group name, in the title's em
    foot: [0.55, 0.8],           // screens over which the button fades up
    tour: 0.8,                   // screens at which the first type (Studio) is shown
    step: 0.32,                  // screens of scroll per type
    hold: 0.35,                  // screens the last type stays before the section moves on
    smooth: 0.2,                 // share of the remaining distance covered each frame
    hoverDelay: 120              // ms the pointer rests on a group before it opens
  };
  const res = $('.residences');
  if (res) {
    const media = $$('.residences__media img', res);
    const content = $('.residences__content', res);
    const catList = $('.residences__cats', res);
    const cats = $$('.residences__cat', res);
    const types = $$('.residences__type', res);
    const words = $$('.residences__word', res);
    const title = $('.residences__title', res);
    const foot = $('.residences__foot', res);
    const mqHover = matchMedia('(hover: hover) and (pointer: fine)');
    const mqWide = matchMedia('(min-width: 768px)');
    res.classList.add('residences--js');

    let shown = (media.find(i => i.classList.contains('is-on')) || media[0]).dataset.img;
    const show = key => {
      if (!key || key === shown) return;
      shown = key;
      media.forEach(img => {
        const on = img.dataset.img === key;
        if (on) { img.loading = 'eager'; img.removeAttribute('aria-hidden'); }
        else img.setAttribute('aria-hidden', 'true');
        img.classList.toggle('is-on', on);
      });
    };
    const openCat = () => cats.find(c => c.classList.contains('is-open'));
    const open = (cat, on = true, withPicture = true) => {
      cats.forEach(c => {
        const o = on && c === cat;
        c.classList.toggle('is-open', o);
        $('.residences__cat-btn', c).setAttribute('aria-expanded', String(o));
      });
      catList.classList.toggle('has-open', !!openCat());
      if (on && withPicture) show(cat.dataset.img);
    };
    const mark = a => types.forEach(t => t.classList.toggle('is-current', t === a));
    catList.classList.add('has-open');

    cats.forEach(cat => {
      const btn = $('.residences__cat-btn', cat);
      let timer = 0;
      btn.addEventListener('click', () => {
        mark(null);
        if (mqHover.matches || live) open(cat);
        else open(cat, !cat.classList.contains('is-open'));   // touch: an accordion
      });
      btn.addEventListener('focus', () => { if (!live && btn.matches(':focus-visible')) { mark(null); open(cat); } });
      btn.addEventListener('mouseenter', () => {
        if (!mqHover.matches || live) return;
        clearTimeout(timer);
        timer = setTimeout(() => { mark(null); open(cat); }, RES.hoverDelay);
      });
      btn.addEventListener('mouseleave', () => clearTimeout(timer));
    });
    const back = () => {
      const now = types.find(t => t.classList.contains('is-current'));
      if (now) show(now.dataset.img);
      else { const c = openCat(); if (c) show(c.dataset.img); }
    };
    types.forEach(a => {
      a.addEventListener('mouseenter', () => { if (mqHover.matches) show(a.dataset.img); });
      a.addEventListener('mouseleave', () => { if (mqHover.matches) back(); });
      a.addEventListener('focus', () => show(a.dataset.img));
      a.addEventListener('blur', back);
    });

    // a shared link such as ?type=1-bed-duplex opens that group and the plan on that type
    const wanted = new URLSearchParams(location.search).get('type');
    const link = wanted && types.find(a => a.dataset.slug === wanted.toLowerCase());
    if (link) {
      open(link.closest('.residences__cat'));
      show(link.dataset.img);
      requestAnimationFrame(() => link.click());
    }

    // the pinned scroll
    const pinLen = RES.tour + RES.step * (types.length - 1) + RES.hold;   // screens the stage stays pinned
    const groupOf = a => cats.indexOf(a.closest('.residences__cat'));
    let live = false, raf = 0, W = 0, k = 1, N = 0, P = 0, B = [], step = -2, group = -2;
    const cur = { a: 0, s: 0, b: 0 }, tgt = { a: 0, s: 0, b: 0 };
    const clamp01 = v => Math.min(1, Math.max(0, v));
    const seg = (v, s, e) => clamp01((v - s) / (e - s));
    const ease = t => 1 - Math.pow(1 - t, 3);
    // widths at full size: the two words as a line, each group name; then the scale that makes them fit
    const rMeasure = () => {
      W = innerWidth;
      const gut = Math.min(72, Math.max(20, W * 0.05));
      title.style.transform = '';
      words.forEach(w => { w.style.transform = ''; });
      res.style.setProperty('--res-k', '1');
      const l = words[0].getBoundingClientRect(), r = words[1].getBoundingClientRect();
      const t = title.getBoundingClientRect(), box = content.getBoundingClientRect();
      const fs = parseFloat(getComputedStyle(title).fontSize);
      N = r.right - l.left;
      P = RES.pad * fs;
      B = cats.map(c => $('.residences__cat-btn', c).offsetWidth);
      k = Math.min(1, (W - 2 * gut) / (N + Math.max(...B) + 2 * P));
      res.style.setProperty('--res-k', k.toFixed(4));
      const btnH = $('.residences__cat-btn', cats[0]).offsetHeight;
      // the gap stays centred on the space between the words; scaling shrinks everything towards the title's centre
      const cx = (t.left + t.right) / 2, mid = (l.right + r.left) / 2, cy = (t.top + t.bottom) / 2;
      catList.style.left = `${(cx + (mid - cx) * k - box.left).toFixed(1)}px`;
      catList.style.top = `${(cy - box.top - btnH / 2).toFixed(1)}px`;
    };
    const rTargets = () => {
      const top = res.getBoundingClientRect().top, vh = innerHeight;
      tgt.a = clamp01((vh - top) / vh);
      tgt.s = Math.min(pinLen, Math.max(0, -top / vh));
    };
    // which group is in the gap and which type is shown, from the scroll position
    const rTour = s => {
      const i = s < RES.tour - RES.step / 2 ? -1 : Math.min(types.length - 1, Math.round((s - RES.tour) / RES.step));
      const g = s < RES.enter ? -1 : (i < 0 ? 0 : groupOf(types[i]));
      tgt.b = B[Math.max(0, g)] || 0;
      if (g !== group) {
        group = g;
        cats.forEach((c, j) => { c.dataset.pos = j < g ? 'before' : j === g ? 'current' : 'after'; });
      }
      if (i !== step) {
        step = i;
        if (i < 0) { mark(null); open(cats[0]); }
        else { open(cats[groupOf(types[i])], true, false); mark(types[i]); show(types[i].dataset.img); }
      }
    };
    const rPaint = () => {
      const meet = ease(cur.a), split = ease(seg(cur.s, RES.split[0], RES.split[1]));
      const off = RES.approach * W * (1 - meet) / k;
      const half = split * (cur.b + 2 * P) / 2;
      words[0].style.transform = `translate3d(${(-off - half).toFixed(1)}px,0,0)`;
      words[1].style.transform = `translate3d(${(off + half).toFixed(1)}px,0,0)`;
      const wo = (0.45 + 0.55 * meet) * (1 - (1 - RES.dimTo) * split);
      words.forEach(w => { w.style.opacity = wo.toFixed(3); });
      title.style.transform = `translate3d(0,-50%,0) scale(${k.toFixed(4)})`;
      const f = ease(seg(cur.s, RES.foot[0], RES.foot[1]));
      foot.style.transform = `translate3d(0,${(24 * (1 - f)).toFixed(1)}px,0)`;
      foot.style.opacity = f.toFixed(3);
      foot.style.pointerEvents = f < 0.6 ? 'none' : '';
    };
    const rFrame = () => {
      raf = 0;
      if (!live) return;
      rTargets();
      rTour(tgt.s);
      let moving = false;
      for (const key of ['a', 's', 'b']) {
        const d = tgt[key] - cur[key];
        if (Math.abs(d) > (key === 'b' ? 0.3 : 0.0005)) { cur[key] += d * RES.smooth; moving = true; } else cur[key] = tgt[key];
      }
      rPaint();
      if (moving) raf = requestAnimationFrame(rFrame);
    };
    const rScroll = () => { if (live && !raf) raf = requestAnimationFrame(rFrame); };
    const rClear = () => {
      [...words, foot, title].forEach(el => { el.style.transform = ''; el.style.opacity = ''; el.style.pointerEvents = ''; });
      cats.forEach(c => { delete c.dataset.pos; });
      catList.style.left = ''; catList.style.top = '';
      res.style.removeProperty('--res-k');
      res.style.height = '';
      if (step !== -2) { mark(null); open(cats[0]); }
      step = -2; group = -2;
    };
    const rMode = () => {
      live = mqWide.matches && !reduced;
      res.classList.toggle('is-live', live);
      if (!live) { rClear(); return; }
      res.style.height = `${((1 + pinLen) * 100).toFixed(1)}vh`;
      rMeasure();
      rTargets();
      rTour(tgt.s);
      cur.a = tgt.a; cur.s = tgt.s; cur.b = tgt.b;
      rPaint();
    };
    // keyboard: a group or type that is not in the gap yet scrolls to its own mark when it takes focus
    res.addEventListener('focusin', e => {
      if (!live || !e.target.matches(":focus-visible")) return;   // keyboard only, so a click is never pulled away from where it leads
      const t = e.target.closest('.residences__type'), c = e.target.closest('.residences__cat');
      let at = null;
      if (t) at = RES.tour + types.indexOf(t) * RES.step;
      else if (c && c.dataset.pos !== 'current') at = RES.tour + types.indexOf($('.residences__type', c)) * RES.step;
      else if (e.target.closest('.residences__foot') && cur.s < RES.foot[1]) at = RES.foot[1] + 0.02;
      if (at !== null && Math.abs(at - tgt.s) > 0.01) {
        // a frame later and instantly (the page scrolls smoothly), so the browser's own scroll to the focused element does not undo it
        requestAnimationFrame(() => scrollTo({ top: res.getBoundingClientRect().top + scrollY + innerHeight * at, behavior: 'instant' }));
      }
    });
    rMode();
    onMQ(mqReduce, rMode);
    onMQ(mqWide, rMode);
    if (document.fonts) document.fonts.ready.then(() => { if (live) { rMeasure(); rScroll(); } });
    window.addEventListener('scroll', rScroll, { passive: true });
    window.addEventListener('resize', () => { if (live) { rMeasure(); rScroll(); } });
  }

  /* ---------- let's talk ----------
     Reveal: when the section comes into view, .is-in lets the headline slide up out of its mask and the rest fade up,
     one after another (the delays come from --i). Parallax: while the section crosses the window, the photo drifts
     from 7% above its place down to it. With reduced motion neither runs, and nothing is ever hidden. */
  const contact = $('.contact');
  if (contact) {
    const cBg = $('.contact__bg', contact);
    const ups = $$('.contact__up', contact).filter(el => !el.hidden);
    ups.forEach((el, k) => el.style.setProperty('--i', k === 0 ? 0 : k + 2));   // the eyebrow first, then a pause for the headline
    let cRaf = 0;
    const cPaint = () => {
      cRaf = 0;
      const r = contact.getBoundingClientRect(), vh = innerHeight;
      const p = Math.min(1, Math.max(0, (vh - r.top) / vh));   // 0 as its top enters the window, 1 when its top reaches the top
      cBg.style.transform = `translate3d(0, ${(-7 * (1 - p)).toFixed(2)}%, 0)`;
    };
    const cScroll = () => {
      if (reduced || cRaf) return;
      const r = contact.getBoundingClientRect();
      if (r.top > innerHeight || r.bottom < 0) return;
      cRaf = requestAnimationFrame(cPaint);
    };
    const cMode = () => {
      if (reduced || !('IntersectionObserver' in window)) {
        contact.classList.remove('contact--armed');
        cBg.style.transform = '';
        return;
      }
      if (!contact.classList.contains('is-in')) contact.classList.add('contact--armed');
      cScroll();
    };
    if ('IntersectionObserver' in window) {
      const cIo = new IntersectionObserver(es => es.forEach(e => {
        if (e.isIntersecting) { contact.classList.add('is-in'); cIo.disconnect(); }
      }), { threshold: 0.25 });
      cIo.observe(contact);
    }
    cMode();
    onMQ(mqReduce, cMode);
    window.addEventListener('scroll', cScroll, { passive: true });
    window.addEventListener('resize', cScroll);
  }

  /* ---------- homes carousel ("Who's moving in?", GSAP + ScrollTrigger) ----------
     Built from the home cards in the list above (names, sizes, rooms, live prices and counts, pictures), so the
     list stays the single source and stays on the page as the list view and the fallback.
     The stage pins for HC_TOTAL % of the window height:
       - 0 to 100: the first photo opens out from a centred frame to full bleed (scrubbed) while the stage
         background turns from white to the section colour;
       - from 90: the persona question appears over the photo (step 0);
       - then, every HC_STEP %, one home: photos move between named boxes (main, previous, next, out, wait),
         the old text leaves upwards and the new text rises in. Each step is one timed stretch of a paused master
         timeline (labels hidden, s0, s1 … sN), played with tweenTo, backwards when scrolling up.
     Picking a persona (hero chips, compact bar, phone menu, or the list) tags and lights the homes that fit, dims
     the photos that don't, and glides to the first match. Reduced motion or no script: none of this is built. */
  const HC_STEP = 50;                     // % of a screen of scroll per home (the brief's 110 felt long; see design-package)
  const HC_INTRO = 130, HC_TAIL = 40;     // % before the first home, and the hold after the last
  const homesSec = $('#homes');
  const finder = $('.finder');
  if (homesSec && finder && rows.length && window.gsap && window.ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);
    const N = rows.length;
    const HC_TOTAL = HC_INTRO + HC_STEP * N + HC_TAIL;
    const LABEL = Object.fromEntries(radios.map(r => [r.value, r.nextElementSibling.textContent.trim()]));
    const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
    // what each home looks like on a slide, read from its card
    const DATA = rows.map(r => {
      const c = r.closest('.coll');
      const floors = (c.querySelector('.coll-head p').textContent.match(/Floors?\s[\d–-]+/) || [''])[0];
      const pic = r.querySelector('.type-pic');
      const base = pic.getAttribute('src').replace(/-\d+\.webp$/, '');
      const size = r.querySelector('.type-size');
      return {
        row: r, type: r.dataset.type, fits: r.dataset.for.split(' '),
        collection: c.querySelector('.coll-head h4').textContent.trim(), floors,
        m2: size.firstChild.textContent.trim(), sqft: size.querySelector('span').textContent.trim(),
        facts: r.querySelector('.type-rooms').textContent.trim().split(/,\s*/).join(' · '),
        src: base, alt: pic.getAttribute('alt')
      };
    });
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const masked = (child) => { const m = el('span', 'homes__mask'); child.classList.add('homes__piece'); m.append(child); return m; };
    const chipRow = (cls) => {
      const wrap = el('div', cls);
      WHO.forEach(v => { const b = el('button', 'homes__chip', LABEL[v]); b.type = 'button'; b.dataset.who = v; b.setAttribute('aria-pressed', 'false'); wrap.append(b); });
      return wrap;
    };

    const mm = gsap.matchMedia();
    mm.add({
      live: '(prefers-reduced-motion: no-preference)',
      desk: '(min-width: 1024px), (max-height: 500px) and (orientation: landscape)',
      phone: '(max-width: 767px), (max-height: 500px) and (orientation: landscape)'   // phones scroll the plain list: a held carousel fights a finger flick
    }, ctx => {
      const { live, desk, phone } = ctx.conditions;
      if (!live || phone) return;

      /* ----- build the stage ----- */
      const stage = el('div', 'homes__stage');
      const pics = DATA.map((d, k) => {
        const box = el('div', 'ap-img');
        const img = el('img', 'ap-img-inner');
        img.src = d.src + '-1280.webp';
        img.srcset = `${d.src}-1280.webp 1280w, ${d.src}-2400.webp 2400w`;
        img.sizes = k === 0 ? '100vw' : (desk ? '46vw' : '92vw');
        img.width = 2400; img.height = 1350; img.alt = d.alt; img.decoding = 'async';
        if (k > 1) img.loading = 'lazy';
        box.append(img);
        stage.append(box);
        return box;
      });
      const shade = el('div', 'homes__shade'); shade.setAttribute('aria-hidden', 'true');
      stage.append(shade);

      const hero = el('div', 'homes__hero');
      const heroTitle = el('h3', 'homes__hero-title', 'Who’s moving in?');
      const heroChips = chipRow('homes__chips');
      const heroMore = el('button', 'homes__more', 'Or scroll to see every home ↓'); heroMore.type = 'button';
      const heroPieces = [
        el('p', 'homes__eyebrow', 'Find your home'), heroTitle,
        el('p', 'homes__hero-line', 'Choose who the home is for, and we’ll light up the homes that fit.'),
        heroChips, heroMore
      ];
      heroPieces.forEach(p => hero.append(masked(p)));
      stage.append(hero);

      const textArea = el('div', 'homes__text'); textArea.setAttribute('aria-live', 'polite');
      const slides = DATA.map((d, k) => {
        const s = el('div', 'homes__slide');
        const fit = el('p', 'homes__fit');
        const h = el('h4', 'homes__name', d.type);
        const price = el('p', 'homes__price');
        d.row.querySelector('.type-price').childNodes.forEach(n => price.append(n.cloneNode(true)));
        const orig = d.row.querySelector('.type-avail');
        const avail = el('a', 'homes__avail'); avail.href = '#availability';
        avail.append(document.createTextNode(orig.firstChild.textContent.trim() + ' '), el('span', null, '→'));
        avail.lastChild.setAttribute('aria-hidden', 'true');
        avail.append(orig.querySelector('.sr-only').cloneNode(true));
        avail.addEventListener('click', e => { e.preventDefault(); orig.click(); });   // the list link opens the plan on this type
        const next = el('button', 'homes__next', 'Next match →'); next.type = 'button';
        const parts = [el('p', 'homes__eyebrow', `${d.collection} · ${d.floors}`), fit, h,
          el('p', 'homes__size', `${d.m2} · ${d.sqft}`), el('p', 'homes__facts', d.facts), price, avail, next];
        parts.forEach(p => s.append(masked(p)));
        s.setAttribute('aria-hidden', 'true');
        textArea.append(s);
        return { el: s, fit, next, pieces: parts };
      });
      stage.append(textArea);

      const corner = el('div', 'homes__corner');
      const collName = el('p', 'homes__coll', DATA[0].collection);
      const odo = el('p', 'homes__odo');
      const odoMask = el('span', 'homes__odo-mask'), odoCol = el('span', 'homes__odo-col');
      DATA.forEach((_, k) => odoCol.append(el('span', null, String(k + 1).padStart(2, '0'))));
      odoMask.append(odoCol);
      odo.append(odoMask, el('span', 'homes__odo-of', ` / ${String(N).padStart(2, '0')}`));
      odo.setAttribute('aria-hidden', 'true');
      const ticks = el('div', 'homes__ticks');
      const tickBtns = DATA.map((d, k) => { const b = el('button', 'homes__tick'); b.type = 'button'; b.setAttribute('aria-label', `Show the ${d.type}`); b.append(el('span')); ticks.append(b); return b; });
      corner.append(collName, odo, ticks);
      stage.append(corner);

      const bar = el('div', 'homes__bar');
      const barChips = chipRow('homes__chips homes__chips--small');
      const listLink = el('button', 'homes__listlink', 'See all homes as a list'); listLink.type = 'button';
      const pill = el('button', 'homes__pill', 'For: everyone ▾'); pill.type = 'button'; pill.setAttribute('aria-expanded', 'false');
      const menu = chipRow('homes__menu'); menu.hidden = true;
      const menuList = el('button', 'homes__listlink', 'See all homes as a list'); menuList.type = 'button';
      menu.append(menuList);
      if (desk) bar.append(barChips, listLink); else bar.append(pill, menu);
      stage.append(bar);

      finder.before(stage);
      homesSec.classList.add('homes--carousel');

      /* ----- positions ----- */
      const BOX = desk ? {
        hero: [0, 0, 100, 100, 0], main: [27, 3.4, 45, 93.2, 28], prev: [16.6, 3.4, 8.6, 18, 18], next: [74, 78.6, 8.6, 18, 18]
      } : {
        hero: [0, 0, 100, 100, 0], main: [4, 3, 92, 50, 28], prev: [4, 84, 22, 12, 18], next: [74, 84, 22, 12, 18]
      };
      const P = name => {
        const b = BOX[name === 'out' ? 'prev' : name === 'wait' ? 'next' : name];
        return { left: b[0] + '%', top: b[1] + '%', width: b[2] + '%', height: b[3] + '%', borderRadius: b[4], opacity: (name === 'out' || name === 'wait') ? 0 : 1 };
      };
      const posAt = (k, t) => {
        if (t <= 0) return k === 0 ? 'hero' : 'wait';
        const d = k - (t - 1);
        return d <= -2 ? 'out' : d === -1 ? 'prev' : d === 0 ? 'main' : d === 1 ? 'next' : 'wait';
      };
      const inners = pics.map(p => p.firstChild);

      /* ----- initial state ----- */
      pics.forEach((p, k) => gsap.set(p, { ...P(posAt(k, 0)), zIndex: N - k }));
      inners.forEach((im, k) => gsap.set(im, { scale: k === 0 ? 1 : 1.2 }));
      const heroEls = heroPieces;
      gsap.set(heroEls, { yPercent: 110, opacity: 0 });
      slides.forEach(s => gsap.set(s.pieces, { yPercent: 110, opacity: 0 }));
      gsap.set([corner, bar], { opacity: 0 });

      /* ----- A) the intro, scrubbed ----- */
      const secBg = getComputedStyle(homesSec).backgroundColor;
      const sectionBg = /rgba\(0, 0, 0, 0\)|transparent/.test(secBg) ? getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() : secBg;
      const introTl = gsap.timeline({ scrollTrigger: { trigger: stage, start: 'top top', end: '+=100%', scrub: 0.8, invalidateOnRefresh: true } });
      introTl
        .fromTo(pics[0], { clipPath: desk ? 'inset(24% 32% 24% 32% round 28px)' : 'inset(30% 8% 30% 8% round 28px)' },
          { clipPath: 'inset(0% 0% 0% 0% round 0px)', ease: 'power2.inOut', duration: 1 }, 0)
        .fromTo(inners[0], { scale: 1.3 }, { scale: 1, ease: 'power2.inOut', duration: 1 }, 0)
        .fromTo(stage, { backgroundColor: '#FFFFFF' }, { backgroundColor: sectionBg, duration: 0.4 }, 0.6);

      /* ----- B) the master timeline ----- */
      const master = gsap.timeline({ paused: true });
      master.addLabel('hidden', 0);
      master.fromTo(heroEls, { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.8, stagger: 0.09, ease: 'power3.out', immediateRender: false }, 0);
      master.addLabel('s0', 1);
      for (let e = 1; e <= N; e++) {
        const T = 1 + (e - 1) * 1.2;
        pics.forEach((p, k) => {
          const a = posAt(k, e - 1), b = posAt(k, e);
          if (a === b) return;
          const at = (e === 1 && a === 'wait' && b === 'next') ? T + 0.6 : T;
          master.fromTo(p, P(a), { ...P(b), duration: (k === 0 && e === 1) ? 1.1 : 0.9, ease: 'power3.inOut', immediateRender: false }, at);
        });
        const wasMain = e === 1 ? 0 : e - 2, nowMain = e - 1;
        inners.forEach((im, k) => {
          const was = k === wasMain ? 1 : 1.2, now = k === nowMain ? 1 : 1.2;
          if (was !== now) master.fromTo(im, { scale: was }, { scale: now, duration: 0.9, ease: 'power3.inOut', immediateRender: false }, T);
        });
        if (e > 1) {
          master.set(pics[nowMain], { zIndex: 3 }, T);
          master.set(pics[wasMain], { zIndex: 2 }, T);
        }
        if (e === 1) {
          master.fromTo(heroEls, { yPercent: 0, opacity: 1 }, { yPercent: -110, opacity: 0, duration: 0.4, stagger: 0.05, ease: 'power2.in', immediateRender: false }, T);
          master.fromTo(shade, { opacity: 1 }, { opacity: 0, duration: 0.4, ease: 'power2.in', immediateRender: false }, T);
        } else {
          // the way out moves each piece's mask, not the piece: the first slide's staggered way in (from T + 0.55) is
          // still running when this starts, and two tweens on one element would let the later-ending one win
          master.fromTo(slides[e - 2].pieces.map(p => p.parentElement), { yPercent: 0, opacity: 1 }, { yPercent: -110, opacity: 0, duration: 0.2, stagger: 0.03, ease: 'power2.in', immediateRender: false }, T);
        }
        master.fromTo(slides[e - 1].pieces, { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.7, stagger: 0.06, ease: 'power3.out', immediateRender: false }, T + (e === 1 ? 0.55 : 0.35));
        if (e === 1) master.fromTo([corner, bar], { opacity: 0 }, { opacity: 1, duration: 0.6, immediateRender: false }, T + 0.6);
        else master.fromTo(odoCol, { yPercent: -(100 / N) * (e - 2) }, { yPercent: -(100 / N) * (e - 1), duration: 0.6, ease: 'power3.inOut', immediateRender: false }, T);
        master.addLabel('s' + e, T + 1.2);
      }

      /* ----- state shown outside the timeline: which slide is live, the corner label, dimming ----- */
      let current = -2, tween = null;
      const show = step => {
        const slideIdx = step >= 1 ? step - 1 : -1;
        stage.classList.toggle('is-hero', step <= 0);
        // hidden pieces are inert too, so the Tab key never lands on a control nobody can see
        hero.setAttribute('aria-hidden', step === 0 ? 'false' : 'true');
        hero.inert = step !== 0;
        slides.forEach((s, k) => { s.el.setAttribute('aria-hidden', k === slideIdx ? 'false' : 'true'); s.el.inert = k !== slideIdx; });
        corner.inert = bar.inert = step <= 0;
        slides.forEach((s, k) => s.el.classList.toggle('is-active', k === slideIdx));
        const shown = Math.max(0, slideIdx);
        collName.textContent = DATA[shown].collection;
        tickBtns.forEach((b, k) => { b.classList.toggle('is-current', k === shown); b.setAttribute('aria-current', k === shown ? 'true' : 'false'); });
        pics.forEach((p, k) => p.classList.toggle('is-main', k === (slideIdx < 0 ? 0 : slideIdx)));
        if (slideIdx >= 0) [slideIdx, slideIdx + 1, slideIdx + 2].forEach(k => { if (inners[k]) inners[k].loading = 'eager'; });
      };

      /* ----- C) scroll control, step-based ----- */
      const st = ScrollTrigger.create({
        trigger: stage, start: 'top top', end: '+=' + HC_TOTAL + '%', pin: true, anticipatePin: 1,
        onUpdate: self => {
          const i = self.progress * HC_TOTAL;
          const a = (i - HC_INTRO) / HC_STEP;
          const step = a >= 0.6 ? Math.min(N, Math.floor(a - 0.6) + 1) : (i >= 90 ? 0 : -1);
          if (step === current) return;
          current = step;
          show(step);
          if (tween) tween.kill();
          tween = master.tweenTo(step < 0 ? 'hidden' : 's' + step, { ease: 'none' });
        }
      });
      show(-1);
      const scrollToSlide = s => {   // slide s (0-based) is step s + 1
        const e = s + 1;
        const top = st.start + ((HC_INTRO + HC_STEP * (e - 0.2)) / HC_TOTAL) * (st.end - st.start);
        glide(top);
      };

      /* ----- personas ----- */
      const allChips = $$('.homes__chip', stage);
      const fits = (k, v) => !!v && DATA[k].fits.includes(v);
      const paint = v => {
        allChips.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.who === v)));
        pill.textContent = `For: ${v ? lower(LABEL[v]) : 'everyone'} ▾`;
        DATA.forEach((d, k) => {
          const m = fits(k, v);
          slides[k].el.classList.toggle('is-fit', m);
          slides[k].fit.textContent = m ? `Good fit for ${lower(LABEL[v])}` : '';
          let nextK = -1;
          if (v) for (let j = k + 1; j < N; j++) if (fits(j, v)) { nextK = j; break; }
          slides[k].next.dataset.to = nextK;
          slides[k].el.classList.toggle('has-next', nextK >= 0);
          tickBtns[k].classList.toggle('is-match', m);
          pics[k].classList.toggle('is-dim', !!v && !m);
        });
      };
      const pick = v => {
        const nv = v === who ? null : v;      // the same chip again clears
        setWho(nv);                           // updates the list too, and the address; whoListeners repaint us
        if (nv) { const first = DATA.findIndex((_, k) => fits(k, nv)); if (first >= 0) scrollToSlide(first); }
      };
      whoListeners.push(paint);
      paint(who);
      allChips.forEach(b => b.addEventListener('click', () => { pick(b.dataset.who); closeMenu(); }));
      slides.forEach(s => s.next.addEventListener('click', () => { const to = +s.next.dataset.to; if (to >= 0) scrollToSlide(to); }));
      tickBtns.forEach((b, k) => b.addEventListener('click', () => scrollToSlide(k)));
      heroMore.addEventListener('click', () => scrollToSlide(0));
      const openList = () => {
        homesSec.classList.add('homes--list-open');
        closeMenu();
        ScrollTrigger.refresh();
        const target = $('.collections');
        glide(target.getBoundingClientRect().top + window.scrollY - 120);
      };
      listLink.addEventListener('click', openList);
      menuList.addEventListener('click', openList);
      function closeMenu() { menu.hidden = true; pill.setAttribute('aria-expanded', 'false'); }
      pill.addEventListener('click', () => { const open = menu.hidden; menu.hidden = !open; pill.setAttribute('aria-expanded', String(open)); });
      const onKey = e => { if (e.key === 'Escape' && !menu.hidden) { closeMenu(); pill.focus(); } };
      const onDoc = e => { if (!menu.hidden && !bar.contains(e.target)) closeMenu(); };
      document.addEventListener('keydown', onKey);
      document.addEventListener('click', onDoc);

      return () => {
        if (tween) tween.kill();
        const i = whoListeners.indexOf(paint); if (i >= 0) whoListeners.splice(i, 1);
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('click', onDoc);
        stage.remove();
        homesSec.classList.remove('homes--carousel', 'homes--list-open');
      };
    });
  }

  /* ---------- finishes slider (GSAP + ScrollTrigger, assets/vendor) ----------
     The stage pins for (N - 1) * FIN.step + FIN.lead % of the window height (310% with six slides). Scrolling past each threshold plays the
     next slide change as one timed animation (not scrubbed), and scrolling back plays it in reverse:
       - the one shared picture card slides sideways to the column the new slide's picture belongs in
         (two-column layout only),
       - inside it the old picture drops out downwards while the new one drops in from the top, each photo
         moving against the wipe,
       - the new text card rises into the half the picture just left, then its three lines and its counter
         and copy come up.
     Every change is a stretch of one paused master timeline between labels s0 … s5; tweenTo() plays to the
     label for the slide the scroll position asks for. With reduced motion or no script, nothing here runs
     and the slides stay stacked. gsap.matchMedia undoes everything when the layout or the setting changes. */
  const FIN = { step: 50, lead: 60, threshold: 0.3, gap: 12 };   // step: % of a screen of scroll per slide; lead: extra hold after the last one
  const fin = $('.finishes');
  if (fin && window.gsap && window.ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);
    const stage = $('.finishes__stage', fin), track = $('.finishes__track', fin);
    const slides = $$('.finishes__slide', fin);
    const N = slides.length;
    const mm = gsap.matchMedia();
    mm.add({
      live: '(prefers-reduced-motion: no-preference)',
      two: '(min-width: 1024px), (max-height: 500px) and (orientation: landscape)',
      phone: '(max-width: 767px), (max-height: 500px) and (orientation: landscape)'   // phones get the stacked cards: a held slider fights a finger flick
    }, ctx => {
      const { live, two, phone } = ctx.conditions;
      if (!live || phone) return;
      fin.classList.add('finishes--live', two ? 'finishes--two' : 'finishes--stack');

      // one shared picture card, holding every slide's <img> (moved, not copied, so the alt text goes with it)
      const media = document.createElement('div');
      media.className = 'finishes__media';
      const firstSide = slides[0].dataset.side;
      if (firstSide === 'left') media.classList.add('is-left');
      const items = slides.map((s, i) => {
        const item = document.createElement('div');
        item.className = 'finishes__item';
        item.style.zIndex = i + 1;
        item.append($('img', s));
        media.append(item);
        s.style.zIndex = i + 1;
        return item;
      });
      track.append(media);
      const imgs = items.map(it => $('img', it));
      const cards = slides.map(s => $('.finishes__card', s));
      const lines = slides.map(s => $$('.line', s));
      const foots = slides.map(s => [$('.finishes__count', s), $('.finishes__copy', s)]);
      const preload = k => { if (imgs[k] && imgs[k].loading === 'lazy') imgs[k].loading = 'eager'; };
      const setActive = k => slides.forEach((s, i) => {
        const on = i === k;
        s.classList.toggle('is-active', on);
        if (on) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true');
        items[i].setAttribute('aria-hidden', on ? 'false' : 'true');
      });
      setActive(0);

      // where everything waits: slide 1 for the intro, slides 2 … N for the scroll
      gsap.set(cards[0], { yPercent: 105 });
      gsap.set(media, { yPercent: 105 });
      gsap.set(imgs[0], { scale: 1.25 });
      gsap.set(lines[0], { yPercent: 110, opacity: 0 });
      gsap.set(foots[0], { y: 16, opacity: 0 });
      gsap.set(items.slice(1), { yPercent: -100 });
      gsap.set(imgs.slice(1), { scale: 1.35, yPercent: 15 });
      gsap.set(cards.slice(1), { yPercent: 105 });
      gsap.set(lines.slice(1).flat(), { yPercent: 110, opacity: 0 });
      gsap.set(foots.slice(1).flat(), { y: 16, opacity: 0 });

      // the intro, once, when the stage's top reaches 75% of the window
      const intro = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } })
        .to(cards[0], { yPercent: 0, duration: 1.1 }, 0)
        .to(media, { yPercent: 0, duration: 1.1 }, 0.12)
        .to(imgs[0], { scale: 1, duration: 1.6 }, 0.12)
        .to(lines[0], { yPercent: 0, opacity: 1, duration: 0.8, stagger: 0.08 }, 0.5)
        .to(foots[0], { y: 0, opacity: 1, duration: 0.7, stagger: 0.1 }, 0.9);
      ScrollTrigger.create({ trigger: stage, start: 'top 75%', once: true, onEnter: () => { preload(0); preload(1); intro.play(); } });

      // the master timeline: one stretch per slide change, labelled s0 … s(N-1)
      const master = gsap.timeline({ paused: true });
      master.addLabel('s0', 0);
      const offX = (away) => away ? (firstSide === 'right' ? -100 : 100) : 0;
      const offPx = (away) => away ? (firstSide === 'right' ? -FIN.gap : FIN.gap) : 0;
      for (let t = 1; t < N; t++) {
        const r = (t - 1) * 1.1;
        if (two) {
          const was = slides[t - 1].dataset.side !== firstSide, now = slides[t].dataset.side !== firstSide;
          master.fromTo(media, { xPercent: offX(was), x: offPx(was) }, { xPercent: offX(now), x: offPx(now), duration: 0.9, ease: 'power3.inOut', immediateRender: false }, r);
        }
        master
          .fromTo(items[t - 1], { yPercent: 0 }, { yPercent: 100, duration: 0.8, ease: 'power3.inOut', immediateRender: false }, r + 0.05)
          .fromTo(items[t], { yPercent: -100 }, { yPercent: 0, duration: 0.8, ease: 'power3.inOut', immediateRender: false }, r + 0.05)
          .fromTo(imgs[t], { scale: 1.35, yPercent: 15 }, { scale: 1, yPercent: 0, duration: 0.9, ease: 'power2.out', immediateRender: false }, r + 0.05)
          .fromTo(imgs[t - 1], { scale: 1, yPercent: 0 }, { scale: 1.35, yPercent: -15, duration: 0.8, ease: 'power2.in', immediateRender: false }, r + 0.05)
          .fromTo(cards[t], { yPercent: 105 }, { yPercent: 0, duration: 0.9, ease: 'power3.inOut', immediateRender: false }, r)
          .fromTo(lines[t], { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.5, stagger: 0.06, ease: 'power3.out', immediateRender: false }, r + 0.5)
          .fromTo(foots[t], { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, stagger: 0.08, ease: 'power3.out', immediateRender: false }, r + 0.65)
          .addLabel('s' + t, r + 1.1);
      }

      // scroll control: pinned, step-based. Past each threshold, play to that slide's label (backwards too)
      const span = (N - 1) * FIN.step + FIN.lead;
      let index = 0, tween = null;

      // ‹ › in the top right corner, for anyone who would rather click than scroll: each press scrolls the
      // page to the next (or previous) slide's place in the pin, so the scroll and the slide never disagree
      const arrows = document.createElement('div');
      arrows.className = 'finishes__arrows';
      arrows.setAttribute('role', 'group');
      arrows.setAttribute('aria-label', 'Browse the finishes');
      const chevron = d => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      arrows.innerHTML =
        `<button type="button" class="finishes__arrow" data-dir="-1" aria-label="Previous finish">${chevron('M15 5l-7 7 7 7')}</button>` +
        `<button type="button" class="finishes__arrow" data-dir="1" aria-label="Next finish">${chevron('M9 5l7 7-7 7')}</button>`;
      track.append(arrows);
      const [prevBtn, nextBtn] = $$('.finishes__arrow', arrows);
      let aim = null, aimAt = 0;   // where a press is heading, so quick double presses add up
      const syncArrows = () => {
        const at = aim !== null ? aim : index;
        prevBtn.setAttribute('aria-disabled', at === 0 ? 'true' : 'false');
        nextBtn.setAttribute('aria-disabled', at === N - 1 ? 'true' : 'false');
      };
      arrows.addEventListener('click', e => {
        const b = e.target.closest('.finishes__arrow');
        if (!b || b.getAttribute('aria-disabled') === 'true') return;
        if (aim !== null && performance.now() - aimAt > 1500) aim = null;
        const k = Math.max(0, Math.min(N - 1, (aim !== null ? aim : index) + Number(b.dataset.dir)));
        aim = k; aimAt = performance.now();
        syncArrows();
        // the middle of slide k's stretch of the pin (see onUpdate below)
        const p = k === 0 ? 0 : k - 0.2;
        glide(pinST.start + p * FIN.step / 100 * window.innerHeight);
      });

      const go = k => {
        if (k === index) return;
        if (intro.progress() < 1) intro.progress(1);   // a fast scroll finishes the intro first
        index = k;
        if (aim === k) aim = null;
        syncArrows();
        setActive(k);
        preload(k); preload(k + 1);
        if (tween) tween.kill();
        tween = master.tweenTo('s' + k, { ease: 'none' });
      };
      syncArrows();
      const pinST = ScrollTrigger.create({
        trigger: stage, start: 'top top', end: '+=' + span + '%', pin: true, anticipatePin: 1,
        onUpdate: self => {
          const p = self.progress * span / FIN.step;
          go(p < FIN.threshold ? 0 : Math.min(N - 1, Math.floor(p - FIN.threshold) + 1));
        }
      });

      return () => {
        if (tween) tween.kill();
        // put every picture back in its own slide, and the slides back as they were
        slides.forEach((s, i) => {
          $('.finishes__pic', s).append(imgs[i]);
          s.style.zIndex = '';
          s.removeAttribute('aria-hidden');
          s.classList.remove('is-active');
        });
        media.remove();
        arrows.remove();
        fin.classList.remove('finishes--live', 'finishes--two', 'finishes--stack');
      };
    });
  }

  /* ---------- start ---------- */
  measure();
  onScroll();
  shown = target;
  plumbShown = plumbTarget;
  if (reduced) pinToFinalStates();
  else if (io) revealEls.forEach(el => io.observe(el));
  else revealEls.forEach(reveal);
  render();
  const startLoad = () => {
    if (reduced) return;
    loadStart = performance.now();
    loadRunning = true;
    kick();
  };
  // the hero's first move starts as the loader lifts (assets/motion.js)
  const fontsIn = document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1200))]) : Promise.resolve();
  Promise.all([fontsIn, window.AveroMotion ? window.AveroMotion.ready : null]).then(startLoad);
  loadVideo();
  window.addEventListener('load', queueMeasure);
})();
