/* Avero: the tower, level by level (the building section, #levels).
   The night render (hero-night-*.webp) with every level traced on it. Point at the tower, click a level number,
   or use the arrow keys on the numbers, and that level lights up and the panel says what is on it.
   Phones and upright tablets get up and down buttons instead of the numbers.
   Home counts, sizes and prices come from assets/availability-data.js.

   The traced levels are in the render's own pixels (5504 x 3072, review/renders/tower-night-4k-final.png).
   The floor lines were measured on the front face of the right-hand block (x 4060), where they run level:
   R lists them from the top of the podium (floor 1's floor) up to the roof slab, then the top of the crown. */
(() => {
  'use strict';
  const root = document.getElementById('levels');
  if (!root) return;
  const AV = window.AVERO_AVAILABILITY;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const gsap = window.gsap;
  const NS = 'http://www.w3.org/2000/svg';
  const W = 5504, H = 3072;

  const R = [2521, 2416, 2314, 2219, 2120, 2023, 1917, 1810, 1698, 1588, 1474, 1364, 1243, 1145, 1035, 918, 808, 700, 593, 483, 371, 240];
  const yAt = i => R[i];
  const FACE = [3615, 4125];      // the lit band: the front face of the right-hand block
  const SPAN = [2930, 4420];      // pointing anywhere across the tower picks the level
  const LINE = [2930, 4440];      // the level line runs across the tower to its number
  const PODIUM = [3000, 4380];

  // one quad per level: [x, y] corners, top left first, clockwise
  const between = (a, b, [x0, x1]) => [[x0, yAt(b)], [x1, yAt(b)], [x1, yAt(a)], [x0, yAt(a)]];
  const box = (y0, y1, [x0, x1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

  /* ---------- what is on each level ---------- */
  const num = n => n.toLocaleString('en-US');
  const price = kes => `KES ${num(kes)}<small>USD ${num(Math.round(kes / AV.kesPerUsd))}</small>`;
  const TYPES = {
    apt: 'Studios, mini 1 beds, 1 beds and 2 beds',
    dpx: 'Lofts and 1, 2 and 3 bed duplexes'
  };
  function homesOn(f) {
    const lay = AV.layouts[f.layout];
    const open = f.kes.map((k, i) => ({ k, no: String(f.first * 100 + i + 1) }))
      .filter(h => h.k && !AV.status[h.no]).map(h => h.k);
    const sizes = lay.map(l => l[3]);
    return { total: lay.length, open: open.length, from: open.length ? Math.min(...open) : null, min: Math.min(...sizes), max: Math.max(...sizes) };
  }

  const levels = [];
  levels.push({
    key: 'R', name: 'Rooftop', label: 'Rooftop', kind: 'Shared by everyone who lives here',
    facts: [['Space', '422&nbsp;m²'], ['On it', 'An infinity pool, a padel court, a gym, a sauna and a fire-pit lounge']],
    link: ['#rooftop', 'See the rooftop'],
    band: between(20, 21, FACE), hit: between(20, 21, SPAN)
  });
  if (AV) {
    // floors 13 to 20: four duplex levels, two floors each
    AV.floors.filter(f => f.layout === 'dpx').slice().reverse().forEach(f => {
      const h = homesOn(f), a = f.first - 1, b = f.first + 1;
      levels.push({
        key: `${f.first}–${f.first + 1}`, name: f.label, label: f.label, kind: 'Duplexes and lofts, each over two floors',
        facts: [['Homes', String(h.total)], ['Types', TYPES.dpx], ['Sizes', `${h.min} to ${h.max}&nbsp;m²`],
          ['For sale', h.open ? `${h.open} of ${h.total}` : 'None left'], ...(h.from ? [['From', price(h.from)]] : [])],
        link: ['#availability', `See the homes on ${f.label.toLowerCase()}`, f.label],
        band: between(a, b, FACE), hit: between(a, b, SPAN)
      });
    });
    // floors 1 to 12: apartments
    AV.floors.filter(f => f.layout === 'apt').slice().reverse().forEach(f => {
      const h = homesOn(f), a = f.first - 1, b = f.first;
      levels.push({
        key: String(f.first), name: f.label, label: f.label, kind: 'Apartments',
        facts: [['Homes', String(h.total)], ['Types', TYPES.apt], ['Sizes', `${h.min} to ${h.max}&nbsp;m²`],
          ['For sale', h.open ? `${h.open} of ${h.total}` : 'None left'], ...(h.from ? [['From', price(h.from)]] : [])],
        link: ['#availability', `See the homes on ${f.label.toLowerCase()}`, f.label],
        band: between(a, b, FACE), hit: between(a, b, SPAN)
      });
    });
  }
  levels.push({
    key: 'M', name: 'Mezzanines', label: 'Mezzanines', kind: 'Parking for residents',
    facts: [['Parking', 'On the mezzanines and in the basements below']],
    band: box(2527, 2690, PODIUM), hit: box(2527, 2690, SPAN)
  });
  levels.push({
    key: 'G', name: 'Ground floor', label: 'Ground floor', kind: 'Where you arrive',
    facts: [['Drop-off', 'A covered, landscaped court'], ['Reception', 'The lobby, the lifts and co-working'], ['Shops', 'A café, a mini-mart and a pharmacy']],
    band: box(2690, 2845, PODIUM), hit: box(2690, 2845, SPAN)
  });
  // each level's line runs through the middle of its band; its number sits beside it
  levels.forEach(lv => {
    const [tl, tr, br, bl] = lv.band;
    const k = x => (x - tl[0]) / (tr[0] - tl[0]);
    lv.lineAt = x => (tl[1] + (tr[1] - tl[1]) * k(x) + bl[1] + (br[1] - bl[1]) * k(x)) / 2;
    lv.railTop = tr[1] / H * 100;
    lv.railH = (br[1] - tr[1]) / H * 100;
  });

  /* ---------- build ---------- */
  const view = root.querySelector('.tw-view');
  const boxEl = root.querySelector('.tw-box');
  const panel = root.querySelector('.tw-panel');
  const el = (tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
  const pts = q => q.map(p => `${Math.round(p[0])},${Math.round(p[1])}`).join(' ');

  const scrim = document.createElement('div');
  scrim.className = 'tw-scrim';
  scrim.setAttribute('aria-hidden', 'true');
  view.insertBefore(scrim, boxEl.nextSibling);

  const svg = el('svg', { class: 'tw-svg', viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'none' });
  const clip = el('clipPath', { id: 'tw-clip' });
  const clipShape = el('polygon');
  clip.append(clipShape);
  const defs = el('defs');
  defs.append(clip);
  const line = el('line', { class: 'tw-line' });
  const band = el('polygon', { class: 'tw-band' });
  const sheen = el('rect', { class: 'tw-sheen', 'clip-path': 'url(#tw-clip)', x: -400, y: 0, width: 120, height: H });
  const hits = el('g');
  levels.forEach((lv, i) => {
    const p = el('polygon', { class: 'tw-hit', points: pts(lv.hit) });
    p.dataset.i = i;
    hits.append(p);
  });
  svg.append(defs, line, band, sheen, hits);
  boxEl.append(svg);

  // the level numbers, a radio group: arrow keys move between levels
  const rail = document.createElement('div');
  rail.className = 'tw-rail';
  rail.setAttribute('role', 'radiogroup');
  rail.setAttribute('aria-label', 'Levels of the building');
  const btns = levels.map((lv, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tw-lv';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', lv.label);
    b.style.top = `${lv.railTop}%`;
    b.style.height = `${lv.railH}%`;
    b.textContent = lv.key;
    b.dataset.i = i;
    rail.append(b);
    return b;
  });
  boxEl.append(rail);

  const card = document.createElement('div');
  card.className = 'tw-card';
  const live = document.createElement('p');
  live.className = 'sr-only';
  live.setAttribute('aria-live', 'polite');
  const step = document.createElement('div');
  step.className = 'tw-step';
  const chev = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  step.innerHTML = `<button type="button" data-step="-1">${chev('M6 15l6-6 6 6')}Level above</button>` +
    `<button type="button" data-step="1">${chev('M6 9l6 6 6-6')}Level below</button>`;
  panel.append(card, step, live);

  /* ---------- state ---------- */
  let sel = 0, shown = -1, sweeping = null;
  const motion = () => !reduced.matches && !!gsap;

  function draw(i, dur) {
    const lv = levels[i];
    const q = pts(lv.band);
    const lineAttrs = { x1: LINE[0], y1: Math.round(lv.lineAt(LINE[0])), x2: LINE[1], y2: Math.round(lv.lineAt(LINE[1])) };
    svg.classList.add('is-on');
    if (motion() && dur > 0) {
      gsap.to(band, { attr: { points: q }, duration: dur, ease: 'power3.out', overwrite: true });
      gsap.to(clipShape, { attr: { points: q }, duration: dur, ease: 'power3.out', overwrite: true });
      gsap.to(line, { attr: lineAttrs, duration: dur, ease: 'power3.out', overwrite: true });
    } else {
      band.setAttribute('points', q);
      clipShape.setAttribute('points', q);
      for (const k in lineAttrs) line.setAttribute(k, lineAttrs[k]);
    }
  }
  function shine(i) {
    if (!motion()) return;
    const ys = levels[i].band.map(p => p[1]);
    const x0 = Math.min(...levels[i].band.map(p => p[0])), x1 = Math.max(...levels[i].band.map(p => p[0]));
    gsap.fromTo(sheen, { attr: { x: x0 - 160, y: Math.min(...ys) - 20, height: Math.max(...ys) - Math.min(...ys) + 40 } },
      { attr: { x: x1 + 40 }, duration: .75, ease: 'power2.inOut', delay: .08, overwrite: true });
  }
  function fill(i) {
    if (i === shown) return;
    shown = i;
    const lv = levels[i];
    const facts = lv.facts.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('');
    const link = lv.link ? `<a class="tw-link" href="${lv.link[0]}"${lv.link[2] ? ` data-av-floor="${lv.link[2]}"` : ''}>${lv.link[1]}</a>` : '';
    card.innerHTML = `<p class="tw-name">${lv.name}</p><p class="tw-kind">${lv.kind}</p><dl class="tw-facts">${facts}</dl>${link}`;
    if (!reduced.matches) { card.classList.remove('is-new'); void card.offsetWidth; card.classList.add('is-new'); }
    btns.forEach((b, j) => b.classList.toggle('is-peek', j === i && j !== sel));
  }
  function select(i, { announce = false, focus = false, dur = .45 } = {}) {
    i = Math.max(0, Math.min(levels.length - 1, i));
    stopSweep();
    sel = i;
    btns.forEach((b, j) => {
      b.setAttribute('aria-checked', String(j === i));
      b.tabIndex = j === i ? 0 : -1;
    });
    if (focus) btns[i].focus({ preventScroll: true });
    const [up, down] = step.querySelectorAll('button');
    up.disabled = i === 0;
    down.disabled = i === levels.length - 1;
    draw(i, dur);
    fill(i);
    shine(i);
    if (announce) {
      const f = levels[i].facts.find(x => x[0] === 'For sale');
      live.textContent = `${levels[i].label}${f ? `: ${f[1]} for sale` : ''}`;
    }
  }
  function peek(i) {
    if (sweeping) return;
    draw(i, .3);
    fill(i);
  }

  /* ---------- pointing at the tower ---------- */
  // browsers send a mouse move when the page scrolls under a still pointer: only a real move previews a level
  let lx = -1, ly = -1;
  const moved = e => { const m = e.clientX !== lx || e.clientY !== ly; lx = e.clientX; ly = e.clientY; return m; };
  hits.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || !moved(e)) return;
    const i = Number(e.target.dataset.i);
    if (!Number.isNaN(i) && i !== shown) peek(i);
  });
  hits.addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse' && shown !== sel && !sweeping) { draw(sel, .3); fill(sel); }
  });
  hits.addEventListener('click', e => {
    const i = Number(e.target.dataset.i);
    if (!Number.isNaN(i)) select(i, { announce: true });
  });

  /* ---------- the level numbers and the up and down buttons ---------- */
  rail.addEventListener('click', e => {
    const b = e.target.closest('.tw-lv');
    if (b) select(Number(b.dataset.i), { announce: true });
  });
  rail.addEventListener('mousemove', e => {
    if (!moved(e)) return;
    const b = e.target.closest('.tw-lv');
    if (b && Number(b.dataset.i) === shown) return;
    if (b) peek(Number(b.dataset.i));
  });
  rail.addEventListener('mouseleave', () => { if (shown !== sel && !sweeping) { draw(sel, .3); fill(sel); } });
  rail.addEventListener('keydown', e => {
    const k = { ArrowUp: sel - 1, ArrowLeft: sel - 1, ArrowDown: sel + 1, ArrowRight: sel + 1, Home: 0, End: levels.length - 1 }[e.key];
    if (k === undefined) return;
    e.preventDefault();
    select(k, { announce: true, focus: true });
  });
  step.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b && !b.disabled) select(sel + Number(b.dataset.step), { announce: true });
  });

  /* ---------- first view: the light runs up the tower from the street to the roof ---------- */
  function stopSweep() { if (sweeping) { sweeping.kill(); sweeping = null; } }
  function sweep() {
    if (!motion()) return;
    const tl = gsap.timeline({ onComplete: () => { sweeping = null; select(0, { dur: .35 }); } });
    for (let i = levels.length - 1; i >= 1; i--) tl.call(() => draw(i, .1), null, (levels.length - 1 - i) * .065);
    sweeping = tl;
  }

  select(0, { dur: 0 });
  shown = 0;
  if (motion() && 'IntersectionObserver' in window) {
    svg.classList.remove('is-on');
    const io = new IntersectionObserver(entries => {
      if (!entries.some(en => en.isIntersecting)) return;
      io.disconnect();
      sweep();
    }, { threshold: .55 });
    io.observe(view);
  }
})();
