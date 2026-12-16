/* Avero motion: one vocabulary for the whole page.
   Loaded after GSAP, ScrollTrigger and Lenis, and before site.js.

   What it does, in plain words:
   - Smooth scroll (Lenis) on mouse and trackpad. Touch screens keep the phone's own scrolling.
   - The loader: a dark sheet with the logo that lifts away when the page is ready, and comes back
     down before you go to another page.
   - Shared effects, switched on by attributes in the HTML:
       data-reveal="words|chars|lines"   text rises in, piece by piece, the first time it scrolls into view
       data-image-reveal="left|up|down"  a picture wipes in from one side while it settles from 110% to 100%
       data-parallax="8"                 the picture inside drifts 8rem each way as its frame crosses the screen
       data-portrait-media               a faint background picture (or video) that drifts up as you scroll
       data-roll                         buttons and links whose label rolls up on hover (added to .btn and .nav-btn)
   - The new sections: the story, what's around, the way of living, the rooftop list, the payment plan
     and the footer wordmark.
   With reduced motion none of this moves: no smooth scroll, no pinning, no scrubbing, no blur,
   and everything shows in its final state. Without JavaScript everything shows as normal content.

   Speeds are all in MOTION below. */
(() => {
  'use strict';

  const MOTION = {
    lenis: { lerp: 0.1 },                         // smooth scroll: lower is smoother and slower to settle
    reveal: { y: '2rem', ySmall: '1rem', duration: 0.9, ease: 'power3.out', words: 0.03, chars: 0.02, lines: 0.1, start: 'top 85%' },
    image: { duration: 1.4, ease: 'expo.inOut', start: 'top 75%', scale: 1.1 },
    parallax: { phoneShare: 0.5 },                // phones use half the data-parallax distance
    loader: { minShow: 0.7, lift: 1.1, drop: 0.8, ease: 'expo.inOut' },
    story: { step: 100, phoneStep: 70 },          // vh of scrolling for each statement (plus one screen)
    living: { screens: 250, phoneScreens: 200 },  // vh for the whole way-of-living stage
    hoverDelay: 120                               // ms a pointer must rest on a row before it opens
  };

  const html = document.documentElement;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  const mqFine = matchMedia('(hover: hover) and (pointer: fine)');
  const mqPhone = matchMedia('(max-width: 767px)');
  const mqStack = matchMedia('(max-width: 767px), (max-width: 1023px) and (orientation: portrait)');   // list rows stacked under their photo
  const hasGsap = !!(window.gsap && window.ScrollTrigger);
  let reduced = mqReduce.matches;

  /* placeholders: anything marked data-placeholder stays hidden until it is filled in and the attribute
     removed. Add ?placeholders to the address to see them all while you review. */
  const showPlaceholders = new URLSearchParams(location.search).has('placeholders');
  if (showPlaceholders) html.classList.add('show-placeholders');
  const isOn = el => showPlaceholders || !el.closest('[data-placeholder]');

  /* ---------- public helpers (site.js uses these) ---------- */
  let resolveReady;
  const ready = new Promise(r => { resolveReady = r; });
  let lenis = null;
  const scrollPad = () => parseFloat(getComputedStyle(html).scrollPaddingTop) || 0;
  function scrollTo(target, opts = {}) {
    const top = typeof target === 'number' ? target
      : target.getBoundingClientRect().top + window.scrollY - (opts.pad === false ? 0 : scrollPad()) + (opts.offset || 0);
    if (lenis && !opts.immediate) {
      const dist = Math.abs(top - window.scrollY);
      lenis.scrollTo(top, { duration: Math.min(1.8, Math.max(0.8, dist / 4000)), easing: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), force: true });
    } else if (lenis) {
      lenis.scrollTo(top, { immediate: true, force: true });
    } else {
      window.scrollTo({ top, behavior: opts.immediate || reduced ? 'instant' : 'smooth' });
    }
  }
  window.AveroMotion = {
    ready, scrollTo,
    get lenis() { return lenis; },
    stop() { if (lenis) lenis.stop(); },
    start() { if (lenis) lenis.start(); }
  };

  if (!hasGsap) { resolveReady(); return; }
  const { gsap, ScrollTrigger } = window;
  gsap.registerPlugin(ScrollTrigger);
  gsap.ticker.lagSmoothing(0);
  html.classList.add('js-ready');

  /* ---------- smooth scroll ---------- */
  const lenisTick = t => { if (lenis) lenis.raf(t * 1000); };
  function lenisOn() {
    if (lenis || reduced || !mqFine.matches || !window.Lenis) return;
    lenis = new window.Lenis({ lerp: MOTION.lenis.lerp, smoothWheel: true, allowNestedScroll: true, autoRaf: false });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(lenisTick);
  }
  function lenisOff() {
    if (!lenis) return;
    gsap.ticker.remove(lenisTick);
    lenis.destroy();
    lenis = null;
  }
  lenisOn();
  const onMQ = (mq, fn) => (mq.addEventListener ? mq.addEventListener('change', fn) : mq.addListener(fn));
  onMQ(mqFine, () => (mqFine.matches ? lenisOn() : lenisOff()));

  // in-page links glide with the smooth scroll. Links that site.js already handles (it calls
  // preventDefault first) are left alone.
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.closest('.menu')) return;
    const hash = a.getAttribute('href');
    if (hash.length < 2) return;
    const dest = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!dest) return;                                   // touch screens (no Lenis) glide too: scrollTo below uses the browser's own smooth scroll
    e.preventDefault();
    scrollTo(dest);
    history.pushState(null, '', hash);
    if (!dest.hasAttribute('tabindex') && !dest.matches('a,button,input,select,textarea')) dest.setAttribute('tabindex', '-1');
    dest.focus({ preventScroll: true });
  });

  /* ---------- the loader and page transitions ---------- */
  const loader = $('.loader');
  function lift() {
    // too late (the CSS fallback has already hidden it) or not wanted: no loader
    if (!loader || reduced || performance.now() > 2300) { if (loader) loader.hidden = true; resolveReady(); return; }
    html.classList.add('loader-live');               // takes over from the CSS fallback
    if (lenis) lenis.stop();
    const fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    const minShow = new Promise(r => setTimeout(r, MOTION.loader.minShow * 1000));
    Promise.all([Promise.race([fonts, new Promise(r => setTimeout(r, 1500))]), minShow]).then(() => {
      gsap.timeline({
        onComplete: () => { loader.hidden = true; if (lenis) lenis.start(); }
      })
        .to($('.loader-logo', loader), { yPercent: -60, opacity: 0, duration: MOTION.loader.lift * 0.6, ease: 'power3.in' }, 0)
        .fromTo(loader, { clipPath: 'inset(0% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 100% 0%)', duration: MOTION.loader.lift, ease: MOTION.loader.ease }, 0.1)
        .add(() => resolveReady(), 0.35);
    });
  }
  function leaveTo(url) {
    if (!loader || reduced) { location.href = url; return; }
    loader.hidden = false;
    gsap.set($('.loader-logo', loader), { yPercent: 0, opacity: 1 });
    gsap.fromTo(loader, { clipPath: 'inset(100% 0% 0% 0%)' }, {
      clipPath: 'inset(0% 0% 0% 0%)', duration: MOTION.loader.drop, ease: MOTION.loader.ease,
      onComplete: () => { location.href = url; }
    });
  }
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
    if (url.pathname === location.pathname && url.search === location.search) return; // same page
    e.preventDefault();
    leaveTo(url.href);
  });
  // coming back with the browser's back button can show the page as it was left: lift the sheet again
  window.addEventListener('pageshow', e => { if (e.persisted && loader) { loader.hidden = true; gsap.set(loader, { clipPath: 'inset(0% 0% 100% 0%)' }); } });

  /* ---------- text splitting ----------
     A heading becomes a hidden readable copy (for screen readers) plus aria-hidden pieces that move.
     If it holds a link, it is split in place instead, so the link stays usable. */
  function split(el, mode) {
    if (el._split) return el._split;
    const words = [], chars = [];
    const wantChars = mode === 'chars';
    const walk = node => {
      Array.from(node.childNodes).forEach(n => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(part => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span');
            w.className = 'mw';
            if (wantChars) {
              Array.from(part).forEach(c => {
                const s = document.createElement('span');
                s.className = 'mc';
                s.textContent = c;
                w.appendChild(s);
                chars.push(s);
              });
            } else w.textContent = part;
            words.push(w);
            frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && n.tagName !== 'BR' && !n.classList.contains('sr-only')) walk(n);
      });
    };
    if (!el.querySelector('a, button, input, select, textarea')) {
      const text = el.textContent.replace(/\s+/g, ' ').trim();
      const sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = text;
      const vis = document.createElement('span');
      vis.className = 'm-vis';
      vis.setAttribute('aria-hidden', 'true');
      while (el.firstChild) vis.appendChild(el.firstChild);
      el.append(sr, vis);
      walk(vis);
    } else walk(el);
    el.classList.add('is-split');
    el._split = { words, chars };
    return el._split;
  }
  // words that sit on the same line, measured now
  function lines(words) {
    const out = [];
    let top = null, cur = null;
    words.forEach(w => {
      const t = Math.round(w.offsetTop);
      if (top === null || Math.abs(t - top) > 4) { cur = []; out.push(cur); top = t; }
      cur.push(w);
    });
    return out;
  }
  const isSmallText = el => parseFloat(getComputedStyle(el).fontSize) < 26;

  /* ---------- the shared effects ---------- */
  const mm = gsap.matchMedia();
  const built = [];   // things to undo when reduced motion is switched on

  function buildReveals() {
    $$('[data-reveal]').forEach(el => {
      const mode = el.dataset.reveal;
      if (mode === 'blur-words' || el.closest('[data-reveal-manual]')) return; // driven by their section
      const { words, chars } = split(el, mode);
      const pieces = mode === 'chars' ? chars : words;
      if (!pieces.length) return;
      const y = isSmallText(el) ? MOTION.reveal.ySmall : MOTION.reveal.y;
      gsap.set(pieces, { y, opacity: 0 });
      ScrollTrigger.create({
        trigger: el, start: MOTION.reveal.start, once: true, refreshPriority: -1,
        onEnter: () => {
          if (mode === 'lines') {
            lines(words).forEach((line, i) => gsap.to(line, { y: 0, opacity: 1, duration: MOTION.reveal.duration, ease: MOTION.reveal.ease, delay: i * MOTION.reveal.lines }));
          } else {
            gsap.to(pieces, { y: 0, opacity: 1, duration: MOTION.reveal.duration, ease: MOTION.reveal.ease, stagger: mode === 'chars' ? MOTION.reveal.chars : MOTION.reveal.words });
          }
        }
      });
    });
  }

  const INSETS = { left: 'inset(0% 100% 0% 0%)', right: 'inset(0% 0% 0% 100%)', up: 'inset(100% 0% 0% 0%)', down: 'inset(0% 0% 100% 0%)' };
  function buildImageReveals() {
    $$('[data-image-reveal]').forEach(w => {
      if (w.closest('[data-reveal-manual]')) return;
      const inner = w.querySelector('.m-scale') || w.querySelector('img, video');
      const tl = gsap.timeline({ scrollTrigger: { trigger: w, start: MOTION.image.start, once: true, refreshPriority: -1 } });
      tl.fromTo(w, { clipPath: INSETS[w.dataset.imageReveal] || INSETS.up }, { clipPath: 'inset(0% 0% 0% 0%)', duration: MOTION.image.duration, ease: MOTION.image.ease });
      if (inner) tl.fromTo(inner, { scale: MOTION.image.scale }, { scale: 1, duration: MOTION.image.duration, ease: MOTION.image.ease }, 0);
    });
  }

  function buildParallax() {
    $$('[data-parallax]').forEach(frame => {
      const media = frame.querySelector('.m-par') || frame.querySelector('img, video');
      if (!media) return;
      const amt = () => (parseFloat(frame.dataset.parallax) || 8) * parseFloat(getComputedStyle(html).fontSize) * (mqPhone.matches ? MOTION.parallax.phoneShare : 1);
      frame.classList.add('is-parallax');
      const set = () => { const a = amt(); media.style.top = -a + 'px'; media.style.height = `calc(100% + ${2 * a}px)`; };
      set();
      gsap.fromTo(media, { y: () => -amt() }, {
        y: () => amt(), ease: 'none',
        scrollTrigger: { trigger: frame, start: 'top bottom', end: 'bottom top', scrub: true, invalidateOnRefresh: true, refreshPriority: -1, onRefreshInit: set }
      });
    });
  }

  function buildPortraits() {
    $$('[data-portrait-media]').forEach(box => {
      const media = box.querySelector('img, video');
      if (!media) return;
      gsap.fromTo(media, { yPercent: 6 }, {
        yPercent: -14, ease: 'none',
        scrollTrigger: { trigger: box.parentElement, start: 'top bottom', end: 'bottom top', scrub: true, refreshPriority: -1 }
      });
      if (media.tagName === 'VIDEO' && 'IntersectionObserver' in window) {
        new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) media.play().catch(() => {}); else media.pause(); })).observe(box);
      }
    });
  }

  /* ---------- text roll on buttons ---------- */
  function addRoll(el) {
    if (el.querySelector('.roll')) return;
    const host = el.matches('.nav-menu') ? $('span', el) : el;
    if (!host || host.children.length) return;          // only plain-text labels
    const label = host.textContent.trim();
    if (!label) return;
    host.textContent = '';
    const roll = document.createElement('span');
    roll.className = 'roll';
    const a = document.createElement('span'); a.className = 'roll-a'; a.textContent = label;
    const b = document.createElement('span'); b.className = 'roll-b'; b.textContent = label; b.setAttribute('aria-hidden', 'true');
    roll.append(a, b);
    host.appendChild(roll);
    el.setAttribute('data-roll', '');
  }
  $$('.btn, .nav-btn, .pill').forEach(addRoll);

  /* ---------- placeholders out of the way ---------- */
  if (!showPlaceholders) $$('[data-placeholder]').forEach(el => { el.setAttribute('aria-hidden', 'true'); el.inert = true; });

  /* ---------- the story ---------- */
  const story = $('.story');
  if (story) {
    const sts = $$('.story__st', story).filter(isOn);
    const pics = $$('.story__pic', story).filter(p => sts.some(s => s.dataset.st === p.dataset.st));
    const counts = $$('.story__count li', story).filter(li => sts.some(s => s.dataset.st === li.dataset.st));
    $$('.story__count li', story).forEach(li => { if (!counts.includes(li)) li.hidden = true; });
    $$('.story__pic', story).forEach(p => { if (!pics.includes(p)) p.hidden = true; });
    story.style.setProperty('--n', sts.length);
    story.classList.toggle('story--single', sts.length < 2);
    const giant = $('.story__giant', story);
    sts.forEach(st => split($('.story__text', st), 'words'));
    const scroller = $('.story__scroller', story);

    mm.add({ live: '(prefers-reduced-motion: no-preference)', phone: '(max-width: 767px)' }, ctx => {
      if (!ctx.conditions.live) return;
      const step = ctx.conditions.phone ? MOTION.story.phoneStep : MOTION.story.step;
      story.classList.add('story--live');
      scroller.style.height = (100 + step * sts.length) + 'vh';
      const giantChars = split(giant, 'chars').chars;
      gsap.set(giantChars, { yPercent: 60, opacity: 0 });
      ScrollTrigger.create({
        trigger: scroller, start: 'top 60%', refreshPriority: -1,
        onEnter: () => gsap.to(giantChars, { yPercent: 0, opacity: 1, duration: 1.2, ease: 'power3.out', stagger: 0.06 }),
        onLeaveBack: () => gsap.to(giantChars, { yPercent: 60, opacity: 0, duration: 0.5, ease: 'power2.in', stagger: 0.03 })
      });
      gsap.fromTo($('.story__texture', story), { xPercent: -4, yPercent: 4 }, {
        xPercent: 4, yPercent: -6, ease: 'none',
        scrollTrigger: { trigger: scroller, start: 'top bottom', end: 'bottom top', scrub: true, refreshPriority: -1 }
      });

      // one scrubbed timeline: each statement sharpens word by word, then lifts away for the next
      const tl = gsap.timeline({ defaults: { ease: 'none' } });
      const marks = [];
      sts.forEach((st, i) => {
        const words = st._words || ($('.story__text', st)._split.words);
        const pill = $('.pill', st);
        const t0 = tl.duration();
        marks.push(t0);
        if (i > 0) tl.fromTo(st, { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.12 });
        tl.fromTo(words, { opacity: 0.15, filter: 'blur(4px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.05, stagger: 0.7 / Math.max(1, words.length) }, i > 0 ? '>' : 0);
        if (pill) tl.fromTo(pill, { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.1 });
        if (pics[i] && i > 0) tl.fromTo(pics[i], { autoAlpha: 0, scale: 1.08 }, { autoAlpha: 1, scale: 1, duration: 0.2 }, t0);
        tl.to({}, { duration: 0.15 });
        if (i < sts.length - 1) tl.to(st, { autoAlpha: 0, y: -50, duration: 0.12 });
      });
      if (sts.length > 1) gsap.set(sts.slice(1), { autoAlpha: 0 });
      if (pics.length > 1) gsap.set(pics.slice(1), { autoAlpha: 0 });
      let active = -1;
      const setActive = i => {
        if (i === active) return;
        active = i;
        counts.forEach((li, k) => li.classList.toggle('is-on', k === i));
      };
      setActive(0);
      ScrollTrigger.create({
        trigger: scroller, start: 'top top', end: 'bottom bottom', scrub: 0.6, animation: tl, refreshPriority: -1
      });
      // the number follows the timeline itself, which glides a little behind the scroll
      tl.eventCallback('onUpdate', () => {
        const t = tl.time();
        let i = 0;
        marks.forEach((m, k) => { if (t >= m) i = k; });
        setActive(i);
      });
      return () => {
        story.classList.remove('story--live');
        scroller.style.height = '';
        gsap.set([...sts, ...pics], { clearProps: 'all' });
        sts.forEach(st => gsap.set($('.story__text', st)._split.words, { clearProps: 'all' }));
      };
    });
  }

  /* ---------- list rows with a picture panel (what's around, the rooftop) ----------
     Each row is a button that opens its description and shows its picture. Hover (after a short rest),
     focus or a tap opens it; only one is open at a time. */
  function rowList(root, onPick) {
    const rows = $$('.rows__item', root).filter(isOn);
    const bar = $('.rows__bar', root);
    let cur = -1, hoverT = 0, hoverI = -1, settleUntil = 0;
    const placeBar = () => {
      if (!bar || cur < 0) return;
      const head = $('.rows__btn', rows[cur]);
      bar.style.transform = `translateY(${head.offsetTop}px)`;
      bar.style.height = head.offsetHeight + 'px';
    };
    const open = (i, instant) => {
      if (i === cur || i < 0) return;
      const prev = rows[cur];
      cur = i;
      settleUntil = performance.now() + 600;   // while the rows fold, hover waits
      clearTimeout(hoverT); hoverI = -1;
      rows.forEach((r, k) => {
        const btn = $('.rows__btn', r), body = $('.rows__body', r);
        const on = k === i;
        r.classList.toggle('is-on', on);
        btn.setAttribute('aria-expanded', on);
        if (on) {
          body.hidden = false;
          if (!instant && !reduced) gsap.fromTo(body, { height: 0, opacity: 0 }, { height: 'auto', opacity: 1, duration: 0.5, ease: 'power3.out' });
          else gsap.set(body, { height: 'auto', opacity: 1 });
        } else if (r === prev && !instant && !reduced) {
          gsap.to(body, { height: 0, opacity: 0, duration: 0.5, ease: 'power3.out', onComplete: () => { if (cur !== k) body.hidden = true; } });
        } else { body.hidden = true; gsap.set(body, { height: 0, opacity: 0 }); }
      });
      // the accent bar follows the open row while the rows above it fold and unfold
      const t0 = performance.now();
      const follow = () => { placeBar(); if (performance.now() - t0 < 650) requestAnimationFrame(follow); };
      follow();
      onPick(i, instant);
      // phones: the photo stays stuck above the list, so keep the opened row's name just below it
      if (!instant && mqStack.matches) {
        setTimeout(() => {
          const panel = $('.rows__panel', root), head = $('.rows__btn', rows[i]);
          const gap = head.getBoundingClientRect().top - panel.getBoundingClientRect().bottom - 12;
          if (gap < 0) scrollTo(window.scrollY + gap, { immediate: reduced });
        }, reduced ? 0 : 520);
      }
    };
    rows.forEach((r, i) => {
      const btn = $('.rows__btn', r);
      btn.addEventListener('click', () => open(i));
      btn.addEventListener('focus', () => open(i));
      // hover opens a row only when the pointer really moves onto it: when the rows fold, the list slides
      // under a still pointer, and that must not open the row that slid beneath it
      r.addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse' || i === cur || hoverI === i) return;
        if (!e.movementX && !e.movementY) return;
        if (performance.now() < settleUntil) return;
        clearTimeout(hoverT);
        hoverI = i;
        hoverT = setTimeout(() => { hoverI = -1; open(i); }, MOTION.hoverDelay);
      });
      r.addEventListener('pointerleave', () => { clearTimeout(hoverT); hoverI = -1; });
    });
    window.addEventListener('resize', placeBar);
    open(0, true);
    return { rows, open };
  }

  // what's around: the picture panel cross-fades to the chosen place
  const near = $('.near');
  if (near) {
    const pics = $$('.near__pic', near);
    rowList(near, (i, instant) => {
      pics.forEach((p, k) => {
        const on = k === i;
        p.classList.toggle('is-on', on);
        if (on && !instant && !reduced) gsap.fromTo($('img', p), { scale: 1.1 }, { scale: 1, duration: 1.2, ease: 'power3.out' });
      });
    });
  }

  // the rooftop: a sideways accordion of pictures, the chosen one opens to full width
  const amen = $('.amen');
  if (amen) {
    const panels = $$('.amen__panel', amen);
    rowList(amen, i => panels.forEach((p, k) => p.classList.toggle('is-on', k === i)));
  }

  /* ---------- the way of living ---------- */
  const living = $('.living');
  if (living) {
    const scroller = $('.living__scroller', living);
    const states = $$('.living__state', living);
    const counts = $$('.living__count li', living);
    const masks = $$('.living__mask', living);
    mm.add({ live: '(prefers-reduced-motion: no-preference)', phone: '(max-width: 767px)' }, ctx => {
      if (!ctx.conditions.live) return;
      living.classList.add('living--live');
      scroller.style.height = (ctx.conditions.phone ? MOTION.living.phoneScreens : MOTION.living.screens) + 'vh';
      const st = { trigger: scroller, start: 'top top', end: 'bottom bottom', scrub: 0.6, refreshPriority: -1 };
      gsap.fromTo($('.living__bg img', living), { yPercent: 10, scale: 1.3 }, { yPercent: 0, scale: 1, ease: 'none', scrollTrigger: Object.assign({}, st, { start: 'top bottom' }) });
      masks.forEach(m => {
        const speed = parseFloat(m.dataset.speed) || 1;
        gsap.fromTo(m, { yPercent: 30 * speed, '--ms': '90%' }, { yPercent: -30 * speed, '--ms': '100%', ease: 'none', scrollTrigger: Object.assign({}, st, { start: 'top bottom' }) });
      });
      // heading and first paragraph come in once, when the stage arrives
      const head = $('.living__title', living);
      const hc = split(head, 'chars').chars;
      gsap.set(hc, { yPercent: 100, opacity: 0 });
      ScrollTrigger.create({
        trigger: scroller, start: 'top 55%', once: true, refreshPriority: -1,
        onEnter: () => gsap.to(hc, { yPercent: 0, opacity: 1, duration: 0.9, ease: 'power3.out', stagger: 0.02 })
      });
      // two states, switched halfway
      states.forEach(s => split($('p', s), 'words'));
      gsap.set(states[1], { autoAlpha: 0 });
      let on = 0;
      const show = i => {
        if (i === on) return;
        const from = states[on], to = states[i];
        on = i;
        counts.forEach((li, k) => li.classList.toggle('is-on', k === i));
        gsap.to(from, { autoAlpha: 0, y: i > 0 ? -24 : 24, duration: 0.4, ease: 'power2.in' });
        gsap.fromTo(to, { autoAlpha: 0, y: i > 0 ? 24 : -24 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out', delay: 0.2 });
        gsap.fromTo(to._words || (to._words = $('p', to)._split.words), { y: '1rem', opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: 'power3.out', stagger: 0.03, delay: 0.25 });
      };
      counts.forEach((li, k) => li.classList.toggle('is-on', k === 0));
      ScrollTrigger.create(Object.assign({}, st, { scrub: false, onUpdate: self => show(self.progress >= 0.5 ? 1 : 0) }));
      return () => {
        living.classList.remove('living--live');
        scroller.style.height = '';
        on = 0;
        gsap.set(states, { clearProps: 'all' });
      };
    });
  }

  /* ---------- payment plan: the line draws down beside the steps ---------- */
  const plan = $('.payplan');
  if (plan && isOn(plan)) {
    const line = $('.payplan__line', plan);
    const steps = $$('.payplan__step', plan);
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.fromTo(line, { scaleY: 0 }, { scaleY: 1, ease: 'none', scrollTrigger: { trigger: $('.payplan__steps', plan), start: 'top 80%', end: 'bottom 60%', scrub: true, refreshPriority: -1 } });
      const chars = steps.map(s => $$('.payplan__pc, .payplan__label', s).map(el => split(el, 'chars').chars).flat());
      chars.forEach(c => gsap.set(c, { yPercent: 100, opacity: 0 }));
      ScrollTrigger.create({
        trigger: $('.payplan__steps', plan), start: 'top 80%', once: true, refreshPriority: -1,
        onEnter: () => chars.forEach((c, i) => gsap.to(c, { yPercent: 0, opacity: 1, duration: 0.8, ease: 'power3.out', stagger: 0.015, delay: i * 0.12 }))
      });
    });
  }

  /* ---------- hero: day to night ----------
     One scrubbed timeline across the pinned hero (185% of a screen), read as fractions of the scroll:
       0.04 to 0.43  the night picture fades in over golden hour (the lights come on)
       0.15 to 0.39  "Live true." drifts up 50 px and fades out, and its shade goes with it (to 0.43)
       0.66 to 1.00  the whole picture fades into the dark ground
       0.82 to 0.99  AVERO comes up in the middle
     On load, once the loader lifts, the picture fades in and the title rises word by word.
     The night picture is only fetched after the page has loaded, so it never slows the first paint. */
  const heroEl = $('.hero');
  if (heroEl && $('.hero-night', heroEl)) {
    const bg = $('.hero-bg', heroEl), pics = $('.hero-pics', heroEl), night = $('.hero-night', heroEl);
    const title = $('.hero-title', heroEl), heroMark = $('.hero-mark', heroEl), shade = $('.hero-shade', heroEl);
    const words = split(title, 'words').words;
    const loadNight = () => {
      if (night.src || reduced) return;
      night.srcset = night.dataset.srcset;
      night.src = night.dataset.src;
    };
    if (document.readyState === 'complete') setTimeout(loadNight, 200);
    else window.addEventListener('load', () => setTimeout(loadNight, 200), { once: true });

    mm.add('(prefers-reduced-motion: no-preference)', () => {
      // the entrance: only when the loader will play (the same test as lift() below), so the page never blinks out
      if (loader && !loader.hidden && performance.now() <= 2300) {
        gsap.set(pics, { opacity: 0 });
        gsap.set(words, { yPercent: 40, opacity: 0 });
        ready.then(() => {
          gsap.to(pics, { opacity: 1, duration: 1.25, ease: 'power2.inOut' });
          gsap.to(words, { yPercent: 0, opacity: 1, duration: 1, ease: 'power3.out', stagger: 0.09, delay: 0.35 });
        });
      }
      const tl = gsap.timeline({
        defaults: { immediateRender: false },
        scrollTrigger: { trigger: heroEl, start: 'top top', end: 'bottom bottom', scrub: 0.65, invalidateOnRefresh: true }
      });
      tl.fromTo(night, { opacity: 0 }, { opacity: 1, duration: 0.39, ease: 'sine.inOut' }, 0.04)
        .fromTo(title, { y: 0, opacity: 1 }, { y: -50, opacity: 0, duration: 0.24, ease: 'none' }, 0.15)
        .fromTo(shade, { opacity: 1 }, { opacity: 0, duration: 0.28, ease: 'none' }, 0.15)
        .fromTo(bg, { opacity: 1 }, { opacity: 0, duration: 0.34, ease: 'sine.inOut' }, 0.66)
        .fromTo(heroMark, { opacity: 0 }, { opacity: 1, duration: 0.17, ease: 'none' }, 0.82);
      return () => gsap.set([pics, words, night, title, shade, bg, heroMark], { clearProps: 'all' });
    });
  }

  /* ---------- rooftop slides (after Capezzone Architecture's project slider) ----------
     The stage holds still while the section scrolls past. One unit of scroll per space: the next space wipes up from the bottom
     (clip-path), its picture settling from 125% as it comes; the one beneath drifts up 14% and its words lift away;
     the new name rises out of its own line, then its two lines of text fade in. The counter turns over halfway through a wipe. */
  const roofs = $('.roofs');
  if (roofs) {
    const slides = $$('.roofs__slide', roofs);
    const media = slides.map(s => $('.roofs__media', s));
    const content = slides.map(s => $('.roofs__content', s));
    const names = slides.map(s => {
      const t = $('.roofs__title', s);
      const span = document.createElement('span');
      span.className = 'roofs__t';
      span.textContent = t.textContent;
      t.replaceChildren(span);
      return span;
    });
    const small = slides.map(s => $$('.roofs__chapeau, .roofs__text', s));
    const now = $('.roofs__now', roofs), fill = $('.roofs__line span', roofs);
    const n = slides.length, LEAD = .15;
    /* phones: one space at a time, changed with the two arrows or a sideways swipe, instead of holding the page still.
       The next space wipes in from the side it comes from, its picture settling from a slight zoom; the one it covers
       drifts the other way and its words leave; the new name rises out of its own line, then its text fades in. */
    const ARROW = d => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    function swipeRoofs() {
      roofs.classList.add('is-swipe');
      const stage = $('.roofs__stage', roofs);
      const nav = document.createElement('div');
      nav.className = 'roofs__nav';
      nav.innerHTML = `<button type="button" class="roofs__arrow" aria-label="Previous space">${ARROW('M15 5l-7 7 7 7')}</button>`
        + `<button type="button" class="roofs__arrow" aria-label="Next space">${ARROW('M9 5l7 7-7 7')}</button>`;
      const [prev, next] = $$('button', nav);
      const said = document.createElement('p');
      said.className = 'sr-only';
      said.setAttribute('aria-live', 'polite');
      stage.append(nav, said);
      let cur = 0, tl = null;
      const show = k => {
        slides.forEach((s, i) => { s.inert = i !== k; s.setAttribute('aria-hidden', i === k ? 'false' : 'true'); });
        prev.disabled = k === 0;
        next.disabled = k === n - 1;
        now.textContent = String(k + 1).padStart(2, '0');
        gsap.to(fill, { scaleX: (k + 1) / n, duration: .6, ease: 'power2.out', overwrite: true });
      };
      function go(k) {
        k = Math.max(0, Math.min(n - 1, k));
        if (k === cur) return;
        if (tl) tl.progress(1).kill();
        const from = cur, dir = k > from ? 1 : -1;
        cur = k;
        slides.forEach((s, i) => gsap.set(s, { zIndex: i === k ? 3 : i === from ? 2 : 1 }));
        show(k);
        said.textContent = `${$('.roofs__title', slides[k]).textContent}, ${k + 1} of ${n}`;
        tl = gsap.timeline({ defaults: { ease: 'power2.inOut' } })
          .fromTo(slides[k], { clipPath: dir > 0 ? 'inset(0% 0% 0% 100%)' : 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: .8 }, 0)
          .fromTo(media[k], { scale: 1.2, xPercent: dir * 8 }, { scale: 1, xPercent: 0, duration: 1, ease: 'power2.out' }, 0)
          .fromTo(media[from], { xPercent: 0 }, { xPercent: -dir * 14, duration: .8 }, 0)
          .fromTo(content[from], { x: 0, opacity: 1 }, { x: -dir * 40, opacity: 0, duration: .3, ease: 'power1.in' }, 0)
          .set(content[k], { x: 0, opacity: 1 }, 0)
          .fromTo(names[k], { yPercent: 110 }, { yPercent: 0, duration: .45, ease: 'power2.out' }, .4)
          .fromTo(small[k], { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: .35, stagger: .05, ease: 'power1.out' }, .5)
          .add(() => { gsap.set(media[from], { xPercent: 0 }); gsap.set(content[from], { x: 0, opacity: 1 }); });
      }
      prev.addEventListener('click', () => go(cur - 1));
      next.addEventListener('click', () => go(cur + 1));
      // a sideways swipe over the picture; up and down still scroll the page (touch-action: pan-y in site.css)
      let sx = 0, sy = 0, down = false;
      const onDown = e => { if (e.target.closest('.roofs__nav')) return; down = true; sx = e.clientX; sy = e.clientY; };
      const onUp = e => {
        if (!down) return;
        down = false;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) go(cur + (dx < 0 ? 1 : -1));
      };
      const onCancel = () => { down = false; };
      stage.addEventListener('pointerdown', onDown);
      stage.addEventListener('pointerup', onUp);
      stage.addEventListener('pointercancel', onCancel);
      slides.forEach((s, k) => gsap.set(s, { zIndex: k === 0 ? 3 : 1 }));
      show(0);
      requestAnimationFrame(() => ScrollTrigger.refresh());
      return () => {
        if (tl) tl.kill();
        stage.removeEventListener('pointerdown', onDown);
        stage.removeEventListener('pointerup', onUp);
        stage.removeEventListener('pointercancel', onCancel);
        nav.remove();
        said.remove();
        roofs.classList.remove('is-swipe');
        slides.forEach(s => { s.inert = false; s.removeAttribute('aria-hidden'); });
        gsap.set([...slides, ...media, ...content, ...names, ...small.flat(), fill], { clearProps: 'all' });
        now.textContent = '01';
        requestAnimationFrame(() => ScrollTrigger.refresh());
      };
    }
    mm.add({ live: '(prefers-reduced-motion: no-preference)', phone: '(max-width: 767px), (max-height: 500px) and (orientation: landscape)' }, ctx => {
      if (!ctx.conditions.live) return;
      if (ctx.conditions.phone) return swipeRoofs();   // phones: arrows and swipe, no held page
      roofs.classList.add('is-live');
      slides.forEach((s, k) => gsap.set(s, { zIndex: k + 1 }));
      let shown = -1;
      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        // a refresh (a resize, or the visit form opening) can put the timeline back quietly, so read it again then
        scrollTrigger: { trigger: roofs, start: 'top top', end: 'bottom bottom', scrub: .6, invalidateOnRefresh: true,
          onRefresh: () => requestAnimationFrame(count) },
        // the counter follows the timeline itself, so it turns over with the wipe rather than ahead of it
        onUpdate: () => count()
      });
      function count() {
        const t = Math.max(0, tl.time() - LEAD);
        const i = Math.min(n - 1, Math.floor(t + .6));
        if (i !== shown) { shown = i; now.textContent = String(i + 1).padStart(2, '0'); }
        gsap.set(fill, { scaleX: (Math.min(t, n - 1) + 1) / n });
      }
      for (let k = 1; k < n; k++) {
        const at = LEAD + k - 1;
        tl.fromTo(slides[k], { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: .8, ease: 'power1.inOut' }, at)
          .fromTo(media[k], { scale: 1.25 }, { scale: 1, duration: 1 }, at)
          .fromTo(media[k - 1], { yPercent: 0 }, { yPercent: -14, duration: .8, ease: 'power1.inOut' }, at)
          .fromTo(content[k - 1], { y: 0, opacity: 1 }, { y: -50, opacity: 0, duration: .35 }, at)
          .fromTo(names[k], { yPercent: 110 }, { yPercent: 0, duration: .35, ease: 'power2.out' }, at + .45)
          .fromTo(small[k], { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: .3, stagger: .05 }, at + .55);
      }
      tl.to({}, { duration: .25 });
      requestAnimationFrame(() => ScrollTrigger.refresh());
      return () => {
        roofs.classList.remove('is-live');
        gsap.set([...slides, ...media, ...content, ...names, ...small.flat(), fill], { clearProps: 'all' });
        now.textContent = '01';
        requestAnimationFrame(() => ScrollTrigger.refresh());
      };
    });
  }

  /* ---------- footer: the giant wordmark rises in ---------- */
  const mark = $('.foot-mark');
  if (mark) {
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const chars = split(mark, 'chars').chars;
      gsap.set(mark, { yPercent: 30 });
      gsap.set(chars, { yPercent: 40, opacity: 0 });
      const tl = gsap.timeline({ scrollTrigger: { trigger: '.foot', start: 'top 85%', once: true, refreshPriority: -1 } });
      tl.to(mark, { yPercent: 0, duration: 1.4, ease: 'expo.out' })
        .to(chars, { yPercent: 0, opacity: 1, duration: 1.1, ease: 'power3.out', stagger: 0.04 }, 0.05);
    });
  }

  /* ---------- the menu: links rise in letter by letter (site.js opens and closes it) ---------- */
  const menuLinks = $$('.menu-list a');
  menuLinks.forEach(a => split(a, 'chars'));
  window.AveroMotion.menuIn = () => {
    if (reduced) return;
    menuLinks.forEach((a, i) => gsap.fromTo(a._split.chars, { yPercent: 110 }, { yPercent: 0, duration: 0.7, ease: 'power3.out', stagger: 0.012, delay: 0.35 + i * 0.035, overwrite: true }));
  };

  /* ---------- build the shared effects (after site.js has built its sections) ---------- */
  function buildAll() {
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      buildReveals();
      buildImageReveals();
      buildParallax();
      buildPortraits();
      return () => {
        $$('[data-reveal] .mw, [data-reveal] .mc').forEach(el => gsap.set(el, { clearProps: 'all' }));
        $$('[data-image-reveal], [data-parallax] img, [data-portrait-media] img').forEach(el => gsap.set(el, { clearProps: 'all' }));
      };
    });
    ScrollTrigger.sort();
    ScrollTrigger.refresh();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => ScrollTrigger.refresh());
    window.addEventListener('load', () => ScrollTrigger.refresh());
  }
  onMQ(mqReduce, () => {
    reduced = mqReduce.matches;
    if (reduced) lenisOff(); else lenisOn();
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildAll);
  else buildAll();
  lift();
})();
