/* Avero Residences by Zain Properties. Vanilla JS, no build step. */
(() => {
  'use strict';

  /* ---------- settings ---------- */
  // Hero video: the sketch-to-building clip (9:16, 720x1280, 7 s, keyframe every 8 frames for smooth scrubbing).
  // Set to null to fall back to the sheet's scroll wipe from the pencil drawing to the render.
  const HERO_VIDEO = 'assets/video/hero.mp4';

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
  const video = $('.scrub');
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
        if (w !== lastWipe) {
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
  bands.forEach(b => b.el.addEventListener('focusin', () => {
    if (isStatic) return;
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
  menuBtn.addEventListener('click', () => {
    if (typeof menu.showModal === 'function') menu.showModal(); else menu.setAttribute('open', '');
    menuBtn.setAttribute('aria-expanded', 'true');
  });
  const closeMenu = () => { if (typeof menu.close === 'function') menu.close(); else menu.removeAttribute('open'); };
  menu.addEventListener('close', () => menuBtn.setAttribute('aria-expanded', 'false'));
  $('.menu-close').addEventListener('click', closeMenu);
  menu.addEventListener('click', e => { if (e.target === menu) closeMenu(); });
  $$('.menu-list a').forEach(a => a.addEventListener('click', e => {
    const hash = a.getAttribute('href');
    const dest = document.querySelector(hash);
    if (!dest) return;
    e.preventDefault();
    closeMenu();
    requestAnimationFrame(() => {
      if (!dest.hasAttribute('tabindex')) dest.setAttribute('tabindex', '-1');
      dest.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      dest.focus({ preventScroll: true });
      history.replaceState(null, '', hash);
    });
  }));

  /* ---------- who's moving in? ---------- */
  const NOTES = {
    solo: 'Living on your own? Start with a studio, a mini 1 bed or a loft.',
    couple: 'For two: a 1 bed, a loft, or a 1 bed duplex with the bedroom upstairs.',
    family: 'Room to grow: a 2 bed, or a 2 or 3 bed duplex across two floors.',
    invest: 'Buying to let? Look at the compact homes: the studio, the mini 1 bed and the 1 bed. Every home’s price is in the list below.'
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
  function applyWho(v) {
    let o = 0;
    coll.classList.toggle('filtering', !!v);
    rows.forEach(r => {
      const m = !!v && r.dataset.for.split(' ').includes(v);
      r.classList.toggle('match', m);
      r.style.setProperty('--o', m && !reduced ? o++ : 0);
    });
    note.textContent = v ? NOTES[v] : defaultNote;
    clearBtn.hidden = !v;
  }
  radios.forEach(r => r.addEventListener('change', () => applyWho(r.value)));
  clearBtn.addEventListener('click', () => {
    radios.forEach(r => { r.checked = false; });
    applyWho(null);
    radios[0].focus();
  });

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
    function choose(i) {
      chosen = i;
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

    function render() {
      const fl = fSel.value;
      const scope = homes.filter(h => (!fl || h.floor === fl) && (!ty || h.type === ty));
      const open = scope.filter(isOpen);
      const shown = openBox.checked ? open : scope;
      const low = lowest(open);
      const line = `${fl || 'All floors'}, ${ty ? plural[ty] : 'all types'}: ${open.length} of ${scope.length} available` +
        (low ? `, from ${priceText(low)}.` : '.');
      sum.textContent = line;
      if (cap) cap.textContent = line;
      drawPlan(scope);
      avTable.classList.toggle('all-floors', !fl);
      if (!shown.length) {
        body.innerHTML = '<tr class="avail-empty"><td colspan="7">None available here. Choose another floor or type of home.</td></tr>';
        return;
      }
      body.replaceChildren(...shown.map(h => {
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
    }
    fSel.addEventListener('change', () => { drawTypes(); render(); });
    openBox.addEventListener('change', render);
    // "35 of 48 available" on a type of home opens the plan and the list on that type, available homes only
    $$('.type-avail').forEach(a => a.addEventListener('click', () => {
      fSel.value = '';
      ty = a.dataset.show;
      openBox.checked = true;
      drawTypes();
      render();
    }));
    drawTypes();
    render();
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

  /* ---------- rooftop slides ---------- */
  // Right half of the picture goes forward, left half goes back, and it loops. The names under the
  // picture jump straight to a space. Arrow keys work while focus is inside; a sideways swipe works on touch.
  const deck = $('.slides');
  if (deck) {
    const slides = $$('.slide', deck);
    const names = $$('.slide-names button', deck);
    const prevBtn = $('.slide-prev', deck), nextBtn = $('.slide-next', deck);
    const status = $('[aria-live]', deck);
    const titles = names.map(b => b.textContent.trim());
    const n = slides.length;
    let cur = 0;

    function show(k, announce) {
      cur = (k + n) % n;
      slides.forEach((s, j) => {
        const on = j === cur;
        s.classList.toggle('is-on', on);
        s.setAttribute('aria-hidden', on ? 'false' : 'true');
        s.inert = !on;
      });
      names.forEach((b, j) => b.setAttribute('aria-current', j === cur ? 'true' : 'false'));
      prevBtn.setAttribute('aria-label', 'Previous: ' + titles[(cur - 1 + n) % n]);
      nextBtn.setAttribute('aria-label', 'Next: ' + titles[(cur + 1) % n]);
      if (announce) status.textContent = `${titles[cur]}, ${cur + 1} of ${n}`;
      // fetch the neighbours now so the next click shows a ready picture
      [cur + 1, cur - 1].forEach(j => { const im = $('img', slides[(j + n) % n]); if (im.loading === 'lazy') im.loading = 'eager'; });
    }

    [prevBtn, nextBtn, $('.slide-names', deck)].forEach(el => { el.hidden = false; });
    prevBtn.addEventListener('click', () => show(cur - 1, true));
    nextBtn.addEventListener('click', () => show(cur + 1, true));
    names.forEach((b, j) => b.addEventListener('click', () => show(j, true)));
    deck.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') { e.preventDefault(); show(cur + 1, true); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); show(cur - 1, true); }
    });

    // swipe: a clear sideways drag changes slide and swallows the tap that follows it
    const stage = $('.slides-stage', deck);
    let sx = 0, sy = 0, swiped = false;
    stage.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') { sx = e.clientX; sy = e.clientY; swiped = false; } });
    stage.addEventListener('pointerup', e => {
      if (e.pointerType === 'mouse') return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped = true; show(cur + (dx < 0 ? 1 : -1), true); }
    });
    stage.addEventListener('click', e => { if (swiped) { e.stopPropagation(); e.preventDefault(); swiped = false; } }, true);

    show(0, false);
  }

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
    pinsFull: 0.25, pinsGone: 0.42    // a name shows fully within this share of the screen's width from the middle, and is gone beyond the second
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
      title.style.setProperty('--o', o.toFixed(3));
      title.style.setProperty('--rise', ((1 - o) * 2).toFixed(3) + 'rem');
      aNote.style.setProperty('--o', o.toFixed(3));
      const grow = 1 + ABOVE.grow * atP;
      clouds.forEach(c => {
        const left = W / 2 + pan * c.speed * (c.at - atP) - c.w / 2;
        c.el.style.transform = `translate3d(${left.toFixed(1)}px, 0, 0) scale(${grow.toFixed(4)})`;
      });
      names.forEach(n => {
        const d = Math.abs(x + n.x * frameW - W / 2) / W;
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
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1200))]).then(startLoad);
  } else startLoad();
  loadVideo();
  window.addEventListener('load', queueMeasure);
})();
