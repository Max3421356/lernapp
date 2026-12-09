/* Lernapp – Zettel: ein kleines kariertes Blatt unter jeder Mathe-Aufgabe (und in der Mathe-Probeklausur) zum Rechnen
   mit Apple Pencil oder Finger. Rückgängig, Leeren, Größer. Nichts wird gespeichert – wie ein Schmierzettel. */
(function (root) {
  'use strict';
  const { el, icon } = root.UI;
  const CELL = 20;        // Kästchen in CSS-Pixeln (etwa wie 5 mm auf dem iPad)
  const INK = 2.4;        // Strichdicke in CSS-Pixeln
  let penUntil = 0;       // nach dem Stift kurz keine Finger annehmen (Handballen)

  function drawPath(g, pts) {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 1) g.lineTo(pts[0][0] + 0.01, pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], n = pts[i + 1];
      g.quadraticCurveTo(p[0], p[1], (p[0] + n[0]) / 2, (p[1] + n[1]) / 2);
    }
    if (pts.length > 1) { const e = pts[pts.length - 1]; g.lineTo(e[0], e[1]); }
    g.stroke();
  }

  function make(opts) {
    opts = opts || {};
    const strokes = [];
    let cur = null, active = null, raf = 0;
    const cv = el('canvas', { class: 'zt-cv', 'aria-label': 'Zettel zum Rechnen' });
    const draw = () => {
      raf = 0;
      const r = cv.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#FFFFFF';
      g.fillRect(0, 0, r.width, r.height);
      g.strokeStyle = '#DCE5F0';
      g.lineWidth = 1;
      g.beginPath();
      for (let x = CELL; x < r.width; x += CELL) { g.moveTo(Math.round(x) + 0.5, 0); g.lineTo(Math.round(x) + 0.5, r.height); }
      for (let y = CELL; y < r.height; y += CELL) { g.moveTo(0, Math.round(y) + 0.5); g.lineTo(r.width, Math.round(y) + 0.5); }
      g.stroke();
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = '#1F2A44';
      g.lineWidth = INK;
      for (const s of strokes) drawPath(g, s);
      if (cur && cur.length) drawPath(g, cur);
    };
    const redraw = () => { if (!raf) raf = requestAnimationFrame(draw); };
    const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', (e) => {
      if (active !== null || e.button > 0) return;
      if (e.pointerType === 'pen') penUntil = Date.now() + 4000;
      else if (e.pointerType === 'touch' && Date.now() < penUntil) return;
      e.preventDefault();
      active = e.pointerId;
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* egal */ }
      cur = [at(e)];
      redraw();
    });
    cv.addEventListener('pointermove', (e) => {
      if (e.pointerId !== active || !cur) return;
      e.preventDefault();
      if (e.pointerType === 'pen') penUntil = Date.now() + 4000;
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of (list.length ? list : [e])) {
        const p = at(ev), l = cur[cur.length - 1];
        if (Math.hypot(p[0] - l[0], p[1] - l[1]) >= 1) cur.push(p);
      }
      redraw();
    });
    const end = (e) => {
      if (e.pointerId !== active) return;
      active = null;
      if (!cur) return;
      if (cur.length === 1) cur.push([cur[0][0] + 0.5, cur[0][1]]);
      strokes.push(cur);
      cur = null;
      redraw();
      update();
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    // iPad: kein Scrollen und kein Lupen-Menü, solange man auf dem Zettel schreibt
    cv.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

    const undoBtn = el('button', { class: 'btn small-btn zt-btn zt-undo', type: 'button', 'aria-label': 'Rückgängig', title: 'Rückgängig', onclick: () => { strokes.pop(); redraw(); update(); } }, icon('undo'));
    const clearBtn = el('button', { class: 'btn small-btn zt-btn', type: 'button', onclick: () => { strokes.length = 0; redraw(); update(); } }, 'Leeren');
    const sizeBtn = el('button', { class: 'btn small-btn zt-btn', type: 'button', onclick: () => { node.classList.toggle('big'); update(); redraw(); } });
    const wrap = el('div', { class: 'zt-wrap' }, cv);
    const node = el(opts.inline ? 'div' : 'section', { class: 'zettel' + (opts.inline ? ' inline' : ' card') },
      el('div', { class: 'zt-head' }, icon('grid'), el('b', { text: 'Zettel' }), el('span', { class: 'small muted zt-hint', text: 'zum Rechnen' }),
        el('span', { class: 'zt-gap' }), undoBtn, clearBtn, sizeBtn),
      wrap);
    function update() {
      undoBtn.disabled = clearBtn.disabled = !strokes.length;
      sizeBtn.textContent = node.classList.contains('big') ? 'Kleiner' : 'Größer';
    }
    update();
    if (window.ResizeObserver) new ResizeObserver(redraw).observe(cv);
    requestAnimationFrame(draw);
    node.zettel = { strokes, redraw };
    return node;
  }

  root.Zettel = { make };
})(window);
