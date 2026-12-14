/* Spring trails: a bundle of thin steel-blue lines that follow the mouse with springy motion.
   An extra layer drawn on a canvas above the page. The normal cursor stays as it is.
   Plain JavaScript, no libraries. Loaded with <script src="assets/cursor-trails.js" defer>. */
(() => {
  'use strict';

  /* ---------- settings: change these to adjust the look ---------- */
  const CONFIG = {
    color: 'hsla(196, 28%, 50%, 0.2)', // soft, see-through steel blue
    lineWidth: 1,                      // in CSS pixels
    trails: 10,                        // how many lines
    nodesPerTrail: 10,                 // points along each line (more = longer, smoother tail)
    friction: 0.5,                     // share of speed kept each frame (lower = calmer)
    frictionJitter: 0.005,             // each line's friction varies by up to this much, either way
    spring: 0.4,                       // how hard the head of a line is pulled to the mouse
    springStep: 0.025,                 // later lines get a little more spring than earlier ones
    springJitterMin: -0.02,            // random spring variation per line, low end...
    springJitterMax: 0.08,             // ...and high end. This is what fans the lines out.
    tension: 0.98,                     // spring is multiplied by this at each point down the line
    dampening: 0.1,                    // share of the leading point's speed each point inherits
    zIndex: 9999,                      // sits above page content
    // Only on wide screens with a mouse or trackpad. Phones and tablets never run it.
    enableQuery: '(min-width: 1121px) and (pointer: fine)',
  };

  const mqEnable = matchMedia(CONFIG.enableQuery);
  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');

  let canvas = null;   // created only when the effect is switched on
  let ctx = null;
  let trails = [];     // filled on the first mouse move, so nothing flies in from a corner
  let mouse = null;    // last known mouse position, in CSS pixels
  let frame = 0;       // id from requestAnimationFrame, 0 when the loop is stopped
  let enabled = false;

  /* ---------- building the lines ---------- */
  const between = (a, b) => a + Math.random() * (b - a);

  // One trail = a chain of points, all starting where the mouse is.
  function makeTrail(index, x, y) {
    const nodes = [];
    for (let i = 0; i < CONFIG.nodesPerTrail; i++) nodes.push({ x, y, vx: 0, vy: 0 });
    return {
      nodes,
      spring: CONFIG.spring + (index / CONFIG.trails) * CONFIG.springStep
        + between(CONFIG.springJitterMin, CONFIG.springJitterMax),
      friction: CONFIG.friction + between(-CONFIG.frictionJitter, CONFIG.frictionJitter),
    };
  }

  /* ---------- physics: one step per frame ---------- */
  function step(trail) {
    let spring = trail.spring;
    const nodes = trail.nodes;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      // What this point chases: the mouse for the first point, the point in front for the rest.
      const target = i === 0 ? mouse : nodes[i - 1];
      // Spring pull: the further away the target, the harder the pull.
      node.vx += (target.x - node.x) * spring;
      node.vy += (target.y - node.y) * spring;
      // Followers also borrow a little of the leader's speed, so the line moves as one.
      if (i > 0) {
        node.vx += target.vx * CONFIG.dampening;
        node.vy += target.vy * CONFIG.dampening;
      }
      // Friction takes some speed away every frame, so the wobble settles down.
      node.vx *= trail.friction;
      node.vy *= trail.friction;
      // Move the point by its speed.
      node.x += node.vx;
      node.y += node.vy;
      // The next point down the chain gets a slightly weaker spring: a looser tail.
      spring *= CONFIG.tension;
    }
  }

  /* ---------- drawing ---------- */
  // One smooth curve through the points: each point is a control point and the
  // curve passes through the midpoints between neighbours, so there are no sharp corners.
  function draw(trail) {
    const n = trail.nodes;
    ctx.beginPath();
    ctx.moveTo(n[0].x, n[0].y);
    for (let i = 1; i < n.length - 2; i++) {
      const midX = (n[i].x + n[i + 1].x) / 2;
      const midY = (n[i].y + n[i + 1].y) / 2;
      ctx.quadraticCurveTo(n[i].x, n[i].y, midX, midY);
    }
    const a = n[n.length - 2], b = n[n.length - 1];
    ctx.quadraticCurveTo(a.x, a.y, b.x, b.y);
    ctx.stroke();
  }

  // True once every point has caught up with the mouse and stopped moving.
  function settled() {
    for (const t of trails) {
      for (const p of t.nodes) {
        if (Math.abs(p.vx) > 0.01 || Math.abs(p.vy) > 0.01) return false;
        if (Math.abs(p.x - mouse.x) > 0.5 || Math.abs(p.y - mouse.y) > 0.5) return false;
      }
    }
    return true;
  }

  function tick() {
    frame = 0;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.globalCompositeOperation = 'lighter'; // where lines cross they add up and glow a little
    ctx.strokeStyle = CONFIG.color;
    ctx.lineWidth = CONFIG.lineWidth;
    for (const t of trails) { step(t); draw(t); }
    ctx.globalCompositeOperation = 'source-over';
    // Keep going while anything is still moving. Once the lines have collapsed onto
    // a still mouse, stop and wait for the next move, so an idle page costs nothing.
    if (!settled()) start();
  }

  function start() {
    if (!frame && enabled && trails.length && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  /* ---------- canvas size: crisp on high-resolution screens ---------- */
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    // The buffer has one pixel per physical screen pixel; the element stays at CSS size.
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    // Scale the drawing so all coordinates above can stay in CSS pixels.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    start(); // resizing wipes the canvas, so draw once more if lines are showing
  }

  /* ---------- events ---------- */
  function onMove(e) {
    mouse = { x: e.clientX, y: e.clientY };
    if (!trails.length) {
      for (let i = 0; i < CONFIG.trails; i++) trails.push(makeTrail(i, mouse.x, mouse.y));
    }
    start();
  }
  function onVisibility() {
    if (document.hidden) stop(); else start();
  }

  /* ---------- switching the whole effect on and off ---------- */
  function enable() {
    if (enabled) return;
    enabled = true;
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    // Fixed over the whole window, and never in the way of clicks, scrolling or selecting text.
    canvas.style.cssText = `position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:${CONFIG.zIndex};`;
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    resize();
    addEventListener('mousemove', onMove, { passive: true });
    addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
  }

  function disable() {
    if (!enabled) return;
    enabled = false;
    stop();
    removeEventListener('mousemove', onMove);
    removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.remove();
    canvas = ctx = null;
    trails = []; // start fresh at the mouse next time it is switched on
    mouse = null;
  }

  // On only for wide screens with a fine pointer, and never when the visitor has asked
  // their system for reduced motion. Re-checked live when either of those changes.
  function update() {
    if (mqEnable.matches && !mqReduce.matches) enable(); else disable();
  }
  const watch = (mq) => (mq.addEventListener ? mq.addEventListener('change', update) : mq.addListener(update));
  watch(mqEnable);
  watch(mqReduce);
  update();
})();
