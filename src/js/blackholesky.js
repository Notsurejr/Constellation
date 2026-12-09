// Black hole sky: while the Black hole is on, the chat sits inside one. A black disc with a
// bright ring at its edge encloses the whole chat column, so nothing bright ever crosses a word.
// Around the ring an accretion disk glows (brighter on one side, where its matter comes toward
// you) and stars fall in toward it as streaks. The app's accent takes the color of the disk for
// as long as the mode lasts. Own canvas over the starfield. Nothing here is stored.
var Constellation = window.Constellation || (window.Constellation = {});

Constellation.blackholesky = (function () {
  const TAU = Math.PI * 2;
  const GOLD = '#ffc873';   // the disk's color, and the accent while the mode is on
  const SPAN = 250;         // how far the disk reaches out from the ring
  // The disk from its white-hot inner edge outward: distance from the ring, color.
  const PROFILE = [[0, 255, 246, 230, 0.95], [26, 255, 200, 115, 0.5], [90, 255, 150, 70, 0.2], [190, 255, 118, 56, 0.06], [250, 255, 110, 50, 0]];
  const N = 240;            // falling stars

  let canvas = null;
  let ctx = null;
  let glowLayer = null;     // the disk's light, brighter on one side (does not turn)
  let dustLayer = null;     // fine streaks of matter (turns slowly)
  let sprite = null;        // one falling star, drawn pointing along its path
  let half = 0;
  let running = false;
  let raf = 0;
  let still = false;
  let dpr = 1;
  let W = 0, H = 0, cx = 0, cy = 0, rh = 0;
  let parts = [];
  let saved = null;
  let t0 = 0;
  let last = 0;

  function relayout() {
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const col = document.querySelector('.composer');
    const colW = col ? col.getBoundingClientRect().width : Math.min(880, W - 32);
    cx = W / 2;
    cy = H / 2 - 12;
    rh = Math.max(120, colW) / 2 + 34;   // the ring sits just outside the chat column
    half = Math.ceil(rh + SPAN + 30);
    buildLayers();
    seed();
  }

  const rgba = (c, k) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + Math.max(0, Math.min(1, c[3] * k)).toFixed(3) + ')';
  const heatAt = (r) => Math.max(0, Math.min(1, (rh + SPAN - r) / SPAN));   // 0 at the rim, 1 at the ring

  // Both layers are drawn once, at the center of a square, and turned or placed each frame.
  function layer(draw) {
    const c = document.createElement('canvas');
    c.width = c.height = half * 2;
    const g = c.getContext('2d');
    draw(g, half);
    g.globalCompositeOperation = 'destination-out';   // nothing inside the ring
    g.fillStyle = '#000';   // opaque, or whatever was drawn with partly shows through the hole
    g.beginPath(); g.arc(half, half, rh + 1, 0, TAU); g.fill();
    return c;
  }

  function buildLayers() {
    // The light of the disk: the profile from the ring outward, and brighter where matter
    // comes toward you (one side of the ring).
    glowLayer = layer((g, m) => {
      const grad = g.createRadialGradient(m, m, rh, m, m, rh + SPAN);
      for (const [d, r, gg, b, a] of PROFILE) grad.addColorStop(Math.min(1, d / SPAN), 'rgba(' + r + ',' + gg + ',' + b + ',' + a + ')');
      g.fillStyle = grad;
      g.beginPath(); g.arc(m, m, rh + SPAN, 0, TAU); g.fill();
      if (g.createConicGradient) {
        const conic = g.createConicGradient(Math.PI, m, m);   // brightest on the left
        for (let i = 0; i <= 72; i++) {
          const k = 0.5 + 0.5 * Math.cos((i / 72) * TAU + Math.PI);   // 1 where the matter comes toward you
          conic.addColorStop(i / 72, 'rgba(255,255,255,' + (0.42 + 0.58 * k).toFixed(3) + ')');
        }
        g.globalCompositeOperation = 'destination-in';
        g.fillStyle = conic;
        g.beginPath(); g.arc(m, m, rh + SPAN, 0, TAU); g.fill();
      }
    });
    // Matter as fine streaks: dense and bright near the ring, sparse and faint far out.
    dustLayer = layer((g, m) => {
      for (let i = 0; i < 1500; i++) {
        const r = rh + 3 + Math.pow(Math.random(), 0.75) * (SPAN + 26);
        const heat = heatAt(r);
        const a0 = Math.random() * TAU;
        const len = 0.015 + Math.random() * 0.2;
        g.strokeStyle = 'rgba(255,236,206,' + (0.025 + 0.3 * heat * heat * Math.random()).toFixed(3) + ')';
        g.lineWidth = 0.5 + Math.random() * 1.1;
        g.beginPath(); g.arc(m, m, r, a0, a0 + len); g.stroke();
      }
    });
    // One falling star: a tapering streak with its bright head at the right end.
    sprite = document.createElement('canvas');
    sprite.width = 64; sprite.height = 8;
    const s = sprite.getContext('2d');
    const sg = s.createLinearGradient(0, 0, 64, 0);
    sg.addColorStop(0, 'rgba(255,200,115,0)');
    sg.addColorStop(0.6, 'rgba(255,214,150,0.55)');
    sg.addColorStop(1, 'rgba(255,250,240,1)');
    s.strokeStyle = sg; s.lineWidth = 1.6; s.lineCap = 'round';
    s.beginPath(); s.moveTo(1, 4); s.lineTo(63, 4); s.stroke();
  }

  function spawn(p, wide) {
    const heat = Math.random();
    p.r = rh + 6 + (wide ? Math.random() : 0.25 + Math.random() * 0.75) * (SPAN - 6);
    p.a = Math.random() * TAU;
    p.bright = 0.35 + Math.random() * 0.65;
    p.size = 0.5 + Math.random() * 0.7;
    return p;
  }
  function seed() {
    parts = [];
    for (let i = 0; i < N; i++) parts.push(spawn({}, true));
  }

  function frame(now) {
    raf = 0;
    if (!running) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    const g = ctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);

    // The hole: no stars inside the ring.
    g.fillStyle = '#000';
    g.beginPath(); g.arc(cx, cy, rh + 1, 0, TAU); g.fill();

    // The disk: its light, then its matter turning slowly around the ring.
    g.save(); g.translate(cx, cy);
    g.drawImage(glowLayer, -half, -half);
    g.rotate(still ? 0 : ((now - t0) / 90000) * TAU);
    g.drawImage(dustLayer, -half, -half);
    g.restore();

    // Stars falling in. Each turns toward the ring as it falls, faster the nearer it is.
    for (const p of parts) {
      const heat = heatAt(p.r);
      if (!still) {
        const spin = dt * (0.02 + 0.5 * heat * heat * heat);
        const fall = dt * (3 + 90 * heat * heat * heat);
        // Where it is headed: along its turn, and inward.
        const vx = -fall * Math.cos(p.a) - p.r * spin * Math.sin(p.a);
        const vy = -fall * Math.sin(p.a) + p.r * spin * Math.cos(p.a);
        p.rot = Math.atan2(vy, vx);
        p.a -= spin;
        p.r -= fall;
        if (p.r < rh + 3) spawn(p, false);
      }
      const x = cx + Math.cos(p.a) * p.r, y = cy + Math.sin(p.a) * p.r;
      g.save();
      g.translate(x, y);
      g.rotate(p.rot || p.a);
      g.globalAlpha = Math.min(1, (0.05 + 0.7 * heat * heat) * p.bright);
      const len = (14 + 46 * (1 - heat)) * p.size, hgt = 5 * p.size;
      g.drawImage(sprite, -len, -hgt / 2, len, hgt);
      g.restore();
    }

    // The ring: the edge of the hole.
    g.save();
    g.shadowBlur = 26; g.shadowColor = 'rgba(255,200,115,0.95)';
    g.strokeStyle = 'rgba(255,250,240,0.96)'; g.lineWidth = 1.8;
    g.beginPath(); g.arc(cx, cy, rh, 0, TAU); g.stroke();
    g.restore();
    g.strokeStyle = 'rgba(255,200,115,0.16)'; g.lineWidth = 1;
    g.beginPath(); g.arc(cx, cy, rh + 22, 0, TAU); g.stroke();

    if (!still) raf = requestAnimationFrame(frame);
  }

  // The accent, and the three tints Settings derives from it, are inline on the root element.
  // They are put aside here and given back when the mode ends.
  const TOKENS = ['--accent', '--accent-dim', '--user-bubble', '--glow'];
  function shiftAccent(on) {
    const s = document.documentElement.style;
    if (on) {
      saved = TOKENS.map((k) => [k, s.getPropertyValue(k)]);
      s.setProperty('--accent', GOLD);
      s.setProperty('--accent-dim', 'rgba(255, 200, 115, 0.5)');
      s.setProperty('--user-bubble', 'rgba(255, 200, 115, 0.16)');
      s.setProperty('--glow', '0 0 18px rgba(255, 200, 115, 0.25)');
      if (window.Constellation.starfield) window.Constellation.starfield.setAccent(GOLD);   // the sky takes a whisper of it
    } else {
      for (const [k, v] of saved || []) { if (v) s.setProperty(k, v); else s.removeProperty(k); }
      saved = null;
      if (window.Constellation.starfield) window.Constellation.starfield.setAccent(s.getPropertyValue('--accent').trim() || null);
    }
  }

  function onResize() { if (running) relayout(); }

  function start() {
    if (running) return;
    if (!canvas) canvas = document.getElementById('bhSky');
    if (!canvas) return;
    if (!ctx) {
      ctx = canvas.getContext('2d');
      window.addEventListener('resize', onResize);
    }
    running = true;
    canvas.classList.add('on');
    still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    relayout();
    shiftAccent(true);
    t0 = performance.now(); last = 0;
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf); raf = 0;
    if (canvas) { canvas.classList.remove('on'); ctx.clearRect(0, 0, canvas.width, canvas.height); }
    shiftAccent(false);
  }

  return { start: start, stop: stop, running: () => running, GOLD: GOLD, geometry: () => ({ cx, cy, rh, W, H }) };
})();
