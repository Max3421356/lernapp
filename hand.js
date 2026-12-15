/* Lernapp – Handschrift. Man schreibt jedes Zeichen 3× (Apple Pencil oder Finger), danach wird jeder Text in dieser Schrift
   geschrieben: mit Überschriften, Textmarker, Unterstreichen, farbigem Stift, Listen und Tabellen. Ein Foto von einem Text wird
   erst erkannt (Texterkennung, Tabellen mit ihren Linien) und dann genauso umgewandelt. Arbeitsblätter (PDF, Foto oder eine
   Lernapp-Datei mit Antworten) bekommen die Antworten in deiner Schrift, das Blatt bleibt der Hintergrund.
   Hat eine KI das Blatt in blauer Schrift ausgefüllt, wird die blaue Schrift vom Blatt genommen und in deiner Schrift geschrieben. Speichern als .goodnotes (echte Stiftstriche, in GoodNotes
   bearbeitbar) oder als PDF. Die Schrift bleibt auf dem Gerät (localStorage), man kann sie als Datei sichern. */
(function (root) {
  'use strict';
  const { el, icon, toast } = root.UI;
  const X = root.HandExport;
  let ctx = null; // { screen, go } aus app.js

  const HKEY = 'lernapp.hand.v1', OKEY = 'lernapp.handopts.v1', TKEY = 'lernapp.handtext.v1';
  const GROUPS = [
    ['Kleinbuchstaben', 'abcdefghijklmnopqrstuvwxyzäöüß'],
    ['Großbuchstaben', 'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ'],
    ['Ziffern', '0123456789'],
    ['Satzzeichen', '.,:;!?-()"\'/+=%→'],
    ['Sonderzeichen', '§€$&@#*<>[]°²³'],
  ];
  const CHARS = GROUPS.flatMap(([, s]) => [...s]);
  const SAMPLES = 3;
  const NAMES = { '.': 'Punkt', ',': 'Komma', ':': 'Doppelpunkt', ';': 'Semikolon', '!': 'Ausrufezeichen', '?': 'Fragezeichen',
    '-': 'Bindestrich', '(': 'Klammer auf', ')': 'Klammer zu', '"': 'Anführungszeichen', "'": 'Apostroph', '/': 'Schrägstrich',
    '+': 'Plus', '=': 'Gleich', '%': 'Prozent', '→': 'Pfeil', '§': 'Paragraf', '€': 'Euro', '$': 'Dollar', '&': 'Und-Zeichen',
    '@': 'At-Zeichen', '#': 'Raute', '*': 'Sternchen', '<': 'Kleiner als', '>': 'Größer als', '[': 'Eckige Klammer auf',
    ']': 'Eckige Klammer zu', '°': 'Grad', '²': 'Hoch 2', '³': 'Hoch 3' };
  const HINTS = { '"': 'Gilt für „ und “. Schreib es so, wie du es meistens machst.', '→': 'Für Pfeile in deinen Notizen. Tippen kannst du -> oder →.',
    'ß': 'Wenn du es auslässt, wird „ss“ geschrieben.', '§': 'Für Gesetze wie § 433 BGB.',
    '²': 'Klein und hoch, wie in x². Tippen kannst du x^2 oder x².', '³': 'Klein und hoch, wie in cm³. Tippen kannst du ^3 oder ³.' };

  // Hilfslinien im Schreibfeld (Anteil der Feldhöhe): Oberlänge, Mittellinie, Grundlinie, Unterlänge
  const G = { top: 0.18, xh: 0.40, base: 0.66, desc: 0.86 };
  const U = G.base - G.top; // Höhe eines Großbuchstabens = 1 Einheit
  const INK_U = 0.075;      // Strichdicke im Verhältnis zur Buchstabenhöhe

  // Graue Vorlage im Schreibfeld: Druckschrift als Mittellinie. Maße: Grundlinie y = 0, Mittellinie −50,
  // Oberlänge −92, Unterlänge +38 (passt genau auf die Hilfslinien G). [Breite, SVG-Pfad]
  const GUIDE = {
    a: [34, 'M34,-25A17,25 0 1 0 0,-25A17,25 0 1 0 34,-25M34,-50L34,0'],
    b: [34, 'M0,-92L0,0M0,-25A17,25 0 1 1 34,-25A17,25 0 1 1 0,-25'],
    c: [32, 'M31,-43A18,25 0 1 0 31,-7'],
    d: [34, 'M34,-92L34,0M34,-25A17,25 0 1 0 0,-25A17,25 0 1 0 34,-25'],
    e: [35, 'M1,-25L35,-25A17,25 0 1 0 31,-8.9'],
    f: [30, 'M12,0L12,-76Q12,-92 28,-90M0,-50L26,-50'],
    g: [34, 'M34,-25A17,25 0 1 0 0,-25A17,25 0 1 0 34,-25M34,-50L34,20Q34,38 16,38Q5,38 0,32'],
    h: [32, 'M0,-92L0,0M0,-30Q2,-50 17,-50Q32,-50 32,-32L32,0'],
    i: [6, 'M3,-50L3,0M3,-70L3,-69.5'],
    j: [18, 'M16,-50L16,24Q16,38 4,38Q0,38 -2,35M16,-70L16,-69.5'],
    k: [32, 'M0,-92L0,0M30,-50L2,-22M11,-30L32,0'],
    l: [6, 'M3,-92L3,0'],
    m: [48, 'M0,-50L0,0M0,-32Q1,-50 13,-50Q24,-50 24,-34L24,0M24,-34Q25,-50 37,-50Q48,-50 48,-34L48,0'],
    n: [32, 'M0,-50L0,0M0,-30Q2,-50 17,-50Q32,-50 32,-32L32,0'],
    o: [36, 'M36,-25A18,25 0 1 0 0,-25A18,25 0 1 0 36,-25'],
    p: [34, 'M0,-50L0,38M0,-25A17,25 0 1 1 34,-25A17,25 0 1 1 0,-25'],
    q: [34, 'M34,-50L34,38M34,-25A17,25 0 1 0 0,-25A17,25 0 1 0 34,-25'],
    r: [24, 'M0,-50L0,0M0,-28Q3,-50 24,-48'],
    s: [30, 'M29,-43C25,-50 14,-51 8,-48C1,-45 1,-33 9,-29L21,-23C30,-18 31,-7 24,-2C17,2 5,1 1,-7'],
    t: [28, 'M10,-72L10,-10Q10,0 20,0Q26,0 28,-4M0,-50L24,-50'],
    u: [32, 'M0,-50L0,-18Q0,0 16,0Q32,0 32,-18M32,-50L32,0'],
    v: [32, 'M0,-50L16,0L32,-50'],
    w: [48, 'M0,-50L12,0L24,-40L36,0L48,-50'],
    x: [30, 'M0,-50L30,0M30,-50L0,0'],
    y: [33, 'M0,-50L17,-2M33,-50L13,28Q9,38 1,37'],
    z: [32, 'M2,-50L30,-50L0,0L32,0'],
    'ß': [36, 'M0,0L0,-74Q0,-92 17,-92Q32,-92 32,-76Q32,-60 16,-56Q36,-52 36,-26Q36,0 14,0L10,0'],
    A: [46, 'M0,0L23,-92L46,0M8,-30L38,-30'],
    B: [44, 'M0,0L0,-92L22,-92Q40,-92 40,-70Q40,-48 20,-48L0,-48M20,-48L24,-48Q44,-48 44,-24Q44,0 22,0L0,0'],
    C: [50, 'M47.8,-78.5A28,46 0 1 0 47.8,-13.5'],
    D: [46, 'M0,0L0,-92L16,-92Q46,-92 46,-46Q46,0 16,0L0,0'],
    E: [38, 'M38,-92L0,-92L0,0L38,0M0,-47L32,-47'],
    F: [38, 'M38,-92L0,-92L0,0M0,-47L32,-47'],
    G: [56, 'M47.8,-78.5A28,46 0 1 0 55.6,-38L32,-38'],
    H: [42, 'M0,0L0,-92M42,0L42,-92M0,-47L42,-47'],
    I: [6, 'M3,0L3,-92'],
    J: [30, 'M30,-92L30,-22Q30,0 15,0Q2,0 0,-14'],
    K: [42, 'M0,0L0,-92M40,-92L2,-40M14,-55L42,0'],
    L: [34, 'M0,-92L0,0L34,0'],
    M: [54, 'M0,0L2,-92L27,-30L52,-92L54,0'],
    N: [42, 'M0,0L0,-92L42,0L42,-92'],
    O: [60, 'M60,-46A30,46 0 1 0 0,-46A30,46 0 1 0 60,-46'],
    P: [42, 'M0,0L0,-92L22,-92Q42,-92 42,-69Q42,-46 22,-46L0,-46'],
    Q: [60, 'M60,-46A30,46 0 1 0 0,-46A30,46 0 1 0 60,-46M36,-20L58,6'],
    R: [44, 'M0,0L0,-92L22,-92Q42,-92 42,-69Q42,-46 22,-46L0,-46M20,-46L44,0'],
    S: [46, 'M44,-80C38,-92 22,-94 12,-90C1,-86 0,-68 10,-60C18,-54 32,-50 38,-44C48,-36 48,-12 36,-4C24,4 6,2 0,-12'],
    T: [46, 'M0,-92L46,-92M23,-92L23,0'],
    U: [44, 'M0,-92L0,-30Q0,0 22,0Q44,0 44,-30L44,-92'],
    V: [46, 'M0,-92L23,0L46,-92'],
    W: [64, 'M0,-92L15,0L32,-70L49,0L64,-92'],
    X: [44, 'M0,-92L44,0M44,-92L0,0'],
    Y: [44, 'M0,-92L22,-46L44,-92M22,-46L22,0'],
    Z: [44, 'M2,-92L42,-92L0,0L44,0'],
    0: [44, 'M44,-46A22,46 0 1 0 0,-46A22,46 0 1 0 44,-46'],
    1: [30, 'M6,-70L26,-92L26,0'],
    2: [42, 'M2,-72Q4,-92 22,-92Q40,-92 40,-72Q40,-56 26,-42L0,0L42,0'],
    3: [40, 'M2,-84Q10,-92 20,-92Q38,-92 38,-71Q38,-50 18,-50Q40,-50 40,-25Q40,0 20,0Q6,0 0,-10'],
    4: [44, 'M32,0L32,-92L0,-28L44,-28'],
    5: [40, 'M38,-92L6,-92L2,-52Q10,-58 20,-58Q40,-58 40,-29Q40,0 20,0Q6,0 0,-10'],
    6: [42, 'M34,-88Q28,-92 22,-92Q2,-92 1,-50L1,-30Q1,0 21,0Q41,0 41,-28Q41,-56 21,-56Q5,-56 1,-40'],
    7: [40, 'M0,-92L40,-92L14,0M10,-46L34,-46'],
    8: [40, 'M36,-70A16,22 0 1 0 4,-70A16,22 0 1 0 36,-70M40,-24A20,24 0 1 0 0,-24A20,24 0 1 0 40,-24'],
    9: [42, 'M41,-62A20,30 0 1 0 1,-62A20,30 0 1 0 41,-62L41,-30Q40,0 18,0Q8,0 3,-6'],
    '.': [4, 'M2,-1L2,-0.5'],
    ',': [6, 'M4,-1Q4,8 -1,13'],
    ':': [4, 'M2,-44L2,-43.5M2,-1L2,-0.5'],
    ';': [6, 'M4,-44L4,-43.5M4,-1Q4,8 -1,13'],
    '!': [6, 'M3,-92L3,-24M3,-1L3,-0.5'],
    '?': [36, 'M2,-74Q4,-92 20,-92Q36,-92 36,-74Q36,-60 22,-52Q18,-48 18,-36L18,-26M18,-1L18,-0.5'],
    '-': [22, 'M0,-27L22,-27'],
    '(': [16, 'M16,-96Q-4,-45 16,6'],
    ')': [16, 'M0,-96Q20,-45 0,6'],
    '"': [16, 'M4,-92L2,-76M14,-92L12,-76'],
    "'": [5, 'M3,-92L2,-76'],
    '/': [30, 'M30,-96L0,6'],
    '+': [36, 'M0,-30L36,-30M18,-48L18,-12'],
    '=': [34, 'M0,-38L34,-38M0,-20L34,-20'],
    '%': [46, 'M40,-92L4,0M18,-76A8,12 0 1 0 2,-76A8,12 0 1 0 18,-76M44,-16A8,12 0 1 0 28,-16A8,12 0 1 0 44,-16'],
    '→': [50, 'M0,-28L50,-28M38,-40L50,-28L38,-16'],
    '§': [30, 'M26,-82C23,-92 5,-93 5,-80C5,-66 27,-64 27,-50C27,-39 10,-38 6,-45M4,-12C7,0 26,0 26,-12C26,-26 3,-28 3,-42C3,-54 21,-54 24,-47'],
    '€': [50, 'M48,-80A26,46 0 1 0 48,-12M0,-56L34,-56M0,-38L30,-38'],
    '$': [46, 'M44,-80C38,-92 22,-94 12,-90C1,-86 0,-68 10,-60C18,-54 32,-50 38,-44C48,-36 48,-12 36,-4C24,4 6,2 0,-12M22,-102L22,10'],
    '&': [46, 'M44,0L14,-58C6,-72 10,-92 24,-92C38,-92 40,-74 30,-64L10,-44C0,-34 2,-2 22,-2C34,-2 40,-12 44,-26'],
    '@': [50, 'M33,-44C30,-54 16,-54 15,-42C14,-30 30,-28 32,-38M34,-52L32,-30C31,-22 40,-20 44,-28C50,-40 46,-64 26,-68C8,-70 -2,-52 0,-36C2,-16 20,-6 38,-10'],
    '#': [40, 'M14,-80L8,-12M32,-80L26,-12M2,-58L40,-58M0,-34L38,-34'],
    '*': [34, 'M17,-92L17,-60M3,-84L31,-68M31,-84L3,-68'],
    '<': [34, 'M34,-56L0,-30L34,-4'],
    '>': [34, 'M0,-56L34,-30L0,-4'],
    '[': [16, 'M16,-96L2,-96L2,6L16,6'],
    ']': [16, 'M0,-96L14,-96L14,6L0,6'],
    '°': [24, 'M20,-82A8,9 0 1 0 4,-82A8,9 0 1 0 20,-82'],
    '²': [22, 'M1,-86Q2,-96 11,-96Q20,-96 20,-86Q20,-78 13,-71L0,-50L21,-50'],
    '³': [21, 'M1,-92Q5,-96 10,-96Q19,-96 19,-85.5Q19,-75 9,-75Q20,-75 20,-62.5Q20,-50 10,-50Q3,-50 0,-55'],
  };
  // Umlaute: Grundbuchstabe mit zwei Punkten
  for (const [u, b, y] of [['ä', 'a', -68], ['ö', 'o', -68], ['ü', 'u', -68], ['Ä', 'A', -106], ['Ö', 'O', -106], ['Ü', 'U', -106]]) {
    const [w, d] = GUIDE[b], c = w / 2;
    GUIDE[u] = [w, d + 'M' + (c - 8) + ',' + y + 'L' + (c - 8) + ',' + (y + 0.5) + 'M' + (c + 8) + ',' + y + 'L' + (c + 8) + ',' + (y + 0.5)];
  }
  const GUIDE_XH = 50; // Mittellinie in Vorlage-Einheiten
  const guidePaths = new Map();
  // Vorlage ins Schreibfeld malen (W×H Pixel), mittig, hellgrau, etwas dicker als die Tinte
  function drawGuide(g, ch, W, H) {
    const gl = GUIDE[ch];
    if (!gl || typeof Path2D === 'undefined') return;
    if (!guidePaths.has(ch)) guidePaths.set(ch, new Path2D(gl[1]));
    const k = (G.base - G.xh) * H / GUIDE_XH;
    g.save();
    g.translate(W / 2 - gl[0] / 2 * k, G.base * H);
    g.scale(k, k);
    g.setLineDash([]);
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = '#C3C9D2';
    g.lineWidth = INK_U * U * H * 1.35 / k;
    g.stroke(guidePaths.get(ch));
    g.restore();
  }

  // =====================================================================
  // Speicher
  // =====================================================================
  let FONT = null;
  const cache = new Map();
  function loadFont() {
    if (FONT) return FONT;
    try { FONT = JSON.parse(localStorage.getItem(HKEY) || 'null'); } catch (e) { FONT = null; }
    if (!FONT || FONT.v !== 1 || typeof FONT.g !== 'object') FONT = { v: 1, g: {} };
    return FONT;
  }
  function saveFont() {
    try { localStorage.setItem(HKEY, JSON.stringify(FONT)); return true; } catch (e) { toast('Gerätespeicher voll – Schrift nicht gespeichert'); return false; }
  }
  const rawSamples = (ch) => (loadFont().g[ch] || []);
  const doneCount = () => CHARS.filter((c) => rawSamples(c).length).length;
  // gespeichert: { w, s: [[x, y, x, y, …], …] } in Hundertstel der Buchstabenhöhe, y relativ zur Grundlinie (negativ = oben)
  function decode(smp) { return { w: smp.w / 100, s: smp.s.map((a) => { const p = []; for (let i = 0; i + 1 < a.length; i += 2) p.push([a[i] / 100, a[i + 1] / 100]); return p; }) }; }
  function samplesOf(ch) {
    if (!cache.has(ch)) cache.set(ch, rawSamples(ch).map(decode));
    return cache.get(ch);
  }

  const OPT_DEF = { guide: true, paper: 'kariert', size: 'mittel', pen: 'schwarz', accent: 'blau', marker: 'gelb', mess: 'normal', width: 'normal', gap: 'normal', seed: 7 };
  function loadOpts() { let o = null; try { o = JSON.parse(localStorage.getItem(OKEY) || 'null'); } catch (e) { o = null; } return Object.assign({}, OPT_DEF, o || {}); }
  function saveOpts(o) { try { localStorage.setItem(OKEY, JSON.stringify(o)); } catch (e) { /* egal */ } }
  const loadText = () => { try { return localStorage.getItem(TKEY) || ''; } catch (e) { return ''; } };
  const saveText = (t) => { try { localStorage.setItem(TKEY, t); } catch (e) { /* egal */ } };

  // =====================================================================
  // Linien glätten und vereinfachen
  // =====================================================================
  function simplify(pts, eps) {
    if (pts.length < 3) return pts.slice();
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const [ax, ay] = pts[a], [bx, by] = pts[b];
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      let best = -1, bi = -1;
      // Abstand zur Strecke (nicht zur Geraden): sonst fällt ein geschlossener Bogen (o, a, 0) zu einem Punkt zusammen
      for (let i = a + 1; i < b; i++) {
        const px = pts[i][0] - ax, py = pts[i][1] - ay;
        const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
        const d = Math.hypot(px - t * dx, py - t * dy);
        if (d > best) { best = d; bi = i; }
      }
      if (best > eps) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  // Glatte Striche zum Schreiben: eine weiche Kurve (zentripetaler Catmull-Rom-Spline) genau durch die gespeicherten Punkte,
  // dazwischen so viele Zwischenpunkte, dass man auch stark vergrößert keine Ecken sieht. Die Form bleibt gleich – die Kurve
  // geht durch jeden Originalpunkt. Einheit: Buchstabenhöhe.
  const SMOOTH_TOL = 0.0006;
  function densify(pts) {
    const n = pts.length;
    if (n < 3) return pts.slice();
    const out = [pts[0]];
    const P = (i) => (i < 0 ? [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]]
      : i >= n ? [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]] : pts[i]);
    const dd = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])); // |b − a| ^ 0,5
    for (let i = 0; i < n - 1; i++) {
      const p0 = P(i - 1), p1 = pts[i], p2 = pts[i + 1], p3 = P(i + 2);
      const d1 = dd(p0, p1), d2 = dd(p1, p2), d3 = dd(p2, p3);
      if (d2 < 1e-9) continue;
      // Bezier-Kontrollpunkte des Segments p1 → p2
      const c1 = d1 < 1e-9 ? p1 : [0, 1].map((k) => (d1 * d1 * p2[k] - d2 * d2 * p0[k] + (2 * d1 * d1 + 3 * d1 * d2 + d2 * d2) * p1[k]) / (3 * d1 * (d1 + d2)));
      const c2 = d3 < 1e-9 ? p2 : [0, 1].map((k) => (d3 * d3 * p1[k] - d2 * d2 * p3[k] + (2 * d3 * d3 + 3 * d3 * d2 + d2 * d2) * p2[k]) / (3 * d3 * (d3 + d2)));
      // wie weit die Kurve von der geraden Linie abweicht -> Anzahl Zwischenpunkte
      const dx = p2[0] - p1[0], dy = p2[1] - p1[1], L = Math.hypot(dx, dy);
      const off = (c) => Math.abs((c[0] - p1[0]) * dy - (c[1] - p1[1]) * dx) / L;
      const steps = Math.max(1, Math.min(16, Math.ceil(Math.sqrt(Math.max(off(c1), off(c2)) / SMOOTH_TOL))));
      for (let k = 1; k <= steps; k++) {
        const t = k / steps, u = 1 - t;
        const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
        out.push(k === steps ? p2 : [a * p1[0] + b * c1[0] + c * c2[0] + d * p2[0], a * p1[1] + b * c1[1] + c * c2[1] + d * p2[1]]);
      }
    }
    return out;
  }
  const smoothed = new WeakMap();
  function smoothGlyph(g) {
    let r = smoothed.get(g);
    if (!r) { r = { w: g.w, s: g.s.map(densify) }; smoothed.set(g, r); }
    return r;
  }
  const q100 = (v) => Math.round(v * 100);
  function toSample(strokes) {
    const S = strokes.map((st) => simplify(st.map(([fx, fy]) => [fx / U, (fy - G.base) / U]), 0.008));
    let minX = Infinity, maxX = -Infinity;
    for (const st of S) for (const [x] of st) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
    return { w: q100(Math.max(0.06, maxX - minX)), s: S.map((st) => st.flatMap(([x, y]) => [q100(x - minX), q100(y)])) };
  }
  function sampleToBox(smp) {
    const off = (1 - smp.w * U) / 2;
    return smp.s.map((st) => st.map(([x, y]) => [off + x * U, G.base + y * U]));
  }

  // =====================================================================
  // Schreibfeld (ein Kästchen mit Hilfslinien)
  // =====================================================================
  let penUntil = 0; // nach Stift-Benutzung kurz keine Finger (Handballen) annehmen
  function drawPath(g, pts, sx, sy) {
    g.beginPath();
    g.moveTo(pts[0][0] * sx, pts[0][1] * sy);
    if (pts.length === 1) g.lineTo(pts[0][0] * sx + 0.01, pts[0][1] * sy);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], n = pts[i + 1];
      g.quadraticCurveTo(p[0] * sx, p[1] * sy, (p[0] + n[0]) / 2 * sx, (p[1] + n[1]) / 2 * sy);
    }
    if (pts.length > 1) { const e = pts[pts.length - 1]; g.lineTo(e[0] * sx, e[1] * sy); }
    g.stroke();
  }
  function makeBox(initial, onChange, guide) {
    const box = { strokes: initial.map((s) => s.slice()), cur: null };
    const cv = el('canvas', { class: 'hw-cv', 'aria-label': 'Schreibfeld' });
    let raf = 0;
    const draw = () => {
      raf = 0;
      const r = cv.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const g = cv.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      const line = (y, color, dash, lw) => { g.setLineDash(dash ? [6 * dpr, 6 * dpr] : []); g.strokeStyle = color; g.lineWidth = lw * dpr; g.beginPath(); g.moveTo(0, y * H); g.lineTo(W, y * H); g.stroke(); };
      line(G.top, '#D5DBE5', false, 1);
      line(G.xh, '#B8CDEB', true, 1);
      line(G.base, '#7F9BC4', false, 1.6);
      line(G.desc, '#D5DBE5', false, 1);
      g.setLineDash([]);
      const gch = guide && guide();
      if (gch) drawGuide(g, gch, W, H);
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = '#1E1B1B';
      g.lineWidth = INK_U * U * H;
      for (const s of box.strokes) drawPath(g, s, W, H);
      if (box.cur && box.cur.length) drawPath(g, box.cur, W, H);
    };
    box.redraw = () => { if (!raf) raf = requestAnimationFrame(draw); };
    box.drawNow = draw;
    let active = null;
    const at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    cv.addEventListener('pointerdown', (e) => {
      if (active !== null) return;
      if (e.pointerType === 'pen') penUntil = Date.now() + 4000;
      else if (e.pointerType === 'touch' && Date.now() < penUntil) return;
      if (e.button > 0) return;
      e.preventDefault();
      active = e.pointerId;
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* egal */ }
      box.cur = [at(e)];
      box.redraw();
    });
    cv.addEventListener('pointermove', (e) => {
      if (e.pointerId !== active || !box.cur) return;
      e.preventDefault();
      if (e.pointerType === 'pen') penUntil = Date.now() + 4000;
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of (list.length ? list : [e])) {
        const p = at(ev), l = box.cur[box.cur.length - 1];
        if (Math.hypot(p[0] - l[0], p[1] - l[1]) >= 0.004) box.cur.push(p);
      }
      box.redraw();
    });
    const end = (e) => {
      if (e.pointerId !== active) return;
      active = null;
      if (!box.cur) return;
      const s = box.cur;
      box.cur = null;
      if (s.length === 1) s.push([s[0][0] + 0.004, s[0][1]]);
      box.strokes.push(s);
      box.redraw();
      onChange(box, 'add');
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    // iPad: kein Scrollen, kein Lupen-Menü beim Schreiben
    cv.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    const clear = el('button', { class: 'hw-clear', type: 'button', 'aria-label': 'Feld leeren', onclick: () => { box.strokes = []; box.redraw(); onChange(box, 'clear'); } }, icon('close'));
    box.node = el('div', { class: 'hw-box' }, cv, clear);
    // neu zeichnen, sobald das Feld seine Größe ändert (erstes Anzeigen, iPad drehen, Größe in den Einstellungen)
    if (window.ResizeObserver) new ResizeObserver(() => box.redraw()).observe(cv);
    return box;
  }

  // =====================================================================
  // Schrift anlernen: Zeichen für Zeichen, je 3 Felder
  // =====================================================================
  const charLabel = (ch) => NAMES[ch] ? NAMES[ch] + ' ' + ch : (ch === ch.toUpperCase() && ch !== ch.toLowerCase() ? 'groß ' : ch !== ch.toUpperCase() ? 'klein ' : '') + ch;
  function viewLearn(i) {
    loadFont();
    i = Math.max(0, Math.min(CHARS.length - 1, i | 0));
    const ch = CHARS[i];
    const existing = samplesOf(ch).map(sampleToBox);
    const undoStack = [];
    const store = () => {
      const samples = boxes.filter((b) => b.strokes.length).map((b) => toSample(b.strokes));
      if (samples.length) FONT.g[ch] = samples; else delete FONT.g[ch];
      cache.delete(ch);
      saveFont();
      updateUi();
    };
    let showGuide = loadOpts().guide !== false;
    const guideCh = () => showGuide ? ch : null;
    const boxes = [0, 1, 2].map((k) => makeBox(existing[k] || [], (b, what) => { if (what === 'add') undoStack.push(b); store(); }, guideCh));
    const tip = el('span', { class: 'small muted' });
    const guideBtn = el('button', { class: 'link-sm hw-guide-btn', type: 'button', onclick: () => {
      showGuide = !showGuide;
      const o = loadOpts(); o.guide = showGuide; saveOpts(o);
      boxes.forEach((b) => b.redraw());
      updateUi();
    } });
    const filled = () => boxes.filter((b) => b.strokes.length).length;
    const nextBtn = el('button', { class: 'btn primary hw-next', type: 'button', onclick: () => go(i + 1) });
    const undoBtn = el('button', { class: 'btn ghost', type: 'button', onclick: () => {
      const b = undoStack.pop() || [...boxes].reverse().find((x) => x.strokes.length);
      if (!b) return;
      b.strokes.pop(); b.redraw(); store();
    } }, 'Rückgängig');
    const note = el('p', { class: 'small muted hw-note' });
    function updateUi() {
      const n = filled();
      const sub = document.querySelector('.hw-page-learn .top-sub');
      if (sub) sub.textContent = 'Zeichen ' + (i + 1) + ' von ' + CHARS.length + ' · ' + doneCount() + ' fertig';
      const bar = document.querySelector('.hw-page-learn .hw-bar i');
      if (bar) bar.style.width = Math.round(100 * doneCount() / CHARS.length) + '%';
      nextBtn.textContent = i === CHARS.length - 1 ? (n ? 'Fertig' : 'Überspringen und fertig') : n ? 'Weiter' : 'Überspringen';
      undoBtn.disabled = !boxes.some((b) => b.strokes.length);
      guideBtn.textContent = showGuide ? 'Graue Vorlage ausblenden' : 'Graue Vorlage zeigen';
      tip.textContent = showGuide && GUIDE[ch] ? 'Schreib über das graue Zeichen, dann stimmt die Größe.' : 'Auf der dicken Linie stehen, Kleinbuchstaben bis zur gestrichelten Linie.';
      note.textContent = n >= SAMPLES ? 'Super – 3 Varianten machen die Schrift natürlich.' : n ? 'Noch ' + (SAMPLES - n) + '× – dann sieht es weniger gleich aus.' : (HINTS[ch] || 'Schreib das Zeichen in jedes Feld – so, wie du es immer schreibst.');
    }
    function go(j) {
      if (j >= CHARS.length) { toast('Alle Zeichen durch'); return ctx.go('#/schrift/zeichen'); }
      location.replace('#/schrift/lernen/' + Math.max(0, j));
    }
    const done = doneCount();
    const main = ctx.screen({ title: 'Schrift anlernen', sub: 'Zeichen ' + (i + 1) + ' von ' + CHARS.length + ' · ' + done + ' fertig', back: '#/schrift', color: '#2F6FDE', cls: 'hw-page-learn' },
      el('div', { class: 'hw-bar' }, el('i', { style: { width: Math.round(100 * done / CHARS.length) + '%' } })),
      el('section', { class: 'card hw-learn' },
        el('div', { class: 'hw-prompt' },
          el('span', { class: 'hw-ref', text: ch }),
          el('span', { class: 'hw-prompt-t' }, el('b', { text: 'Schreib: ' + charLabel(ch) }), tip)),
        el('div', { class: 'hw-boxes' }, boxes.map((b) => b.node)),
        note,
        el('div', { class: 'row-btns hw-btns' }, el('button', { class: 'btn ghost', type: 'button', disabled: i === 0, onclick: () => go(i - 1) }, 'Zurück'), undoBtn, nextBtn)),
      el('div', { class: 'hw-links' },
        guideBtn,
        el('a', { class: 'link-sm', href: '#/schrift/zeichen' }, 'Alle Zeichen ansehen'),
        el('a', { class: 'link-sm', href: '#/schrift' }, 'Später weitermachen')));
    updateUi();
    requestAnimationFrame(() => boxes.forEach((b) => b.drawNow()));
    const onResize = () => boxes.forEach((b) => b.redraw());
    window.addEventListener('resize', onResize);
    const off = () => { window.removeEventListener('resize', onResize); window.removeEventListener('hashchange', off); };
    window.addEventListener('hashchange', off);
    return main;
  }

  // Übersicht aller Zeichen
  function glyphSvg(smp, cls) {
    const pad = 0.15;
    const minY = -1.15, maxY = 0.5;
    const w = Math.max(smp.w, 0.6);
    const off = (w - smp.w) / 2;
    const d = smp.s.map((st) => 'M' + st.map(([x, y]) => (x + off + pad).toFixed(3) + ' ' + y.toFixed(3)).join('L')).join('');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', [0, minY, w + 2 * pad, maxY - minY].join(' '));
    svg.setAttribute('class', cls || 'hw-glyph');
    svg.innerHTML = '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="' + INK_U + '" stroke-linecap="round" stroke-linejoin="round"/>';
    return svg;
  }
  function viewChars() {
    loadFont();
    const done = doneCount();
    const groups = GROUPS.map(([name, chars]) => el('section', { class: 'card hw-grid-card' },
      el('b', { text: name }),
      el('div', { class: 'hw-grid' }, [...chars].map((ch) => {
        const ss = samplesOf(ch), idx = CHARS.indexOf(ch);
        return el('a', { class: 'hw-tile' + (ss.length ? ' ok' : ''), href: '#/schrift/lernen/' + idx, 'aria-label': charLabel(ch) + (ss.length ? ', ' + ss.length + '× geschrieben' : ', fehlt') },
          ss.length ? glyphSvg(ss[0]) : el('span', { class: 'hw-tile-ch', text: ch }),
          el('span', { class: 'hw-tile-n', text: ss.length ? ss.length + '×' : '–' }));
      }))));
    const firstMissing = CHARS.findIndex((c) => !rawSamples(c).length);
    ctx.screen({ title: 'Deine Schrift', sub: done + ' von ' + CHARS.length + ' Zeichen', back: '#/schrift', color: '#2F6FDE' },
      el('p', { class: 'small muted', text: 'Tippe ein Zeichen an, um es neu zu schreiben.' }),
      firstMissing >= 0 ? el('a', { class: 'btn primary block', href: '#/schrift/lernen/' + firstMissing }, 'Weiterschreiben: ' + charLabel(CHARS[firstMissing])) : null,
      groups,
      el('section', { class: 'card' }, el('b', { text: 'Schrift sichern' }),
        el('p', { class: 'small muted', text: 'Deine Schrift ist nur auf diesem Gerät gespeichert. Als Datei kannst du sie sichern oder auf dein iPad holen.' }),
        el('div', { class: 'row-btns' },
          el('button', { class: 'btn ghost', type: 'button', disabled: !done, onclick: exportFont }, 'Als Datei sichern'),
          el('button', { class: 'btn ghost', type: 'button', onclick: importFont }, 'Datei laden'))),
      done ? el('button', { class: 'btn ghost block hw-danger', type: 'button', onclick: () => {
        if (!confirm('Deine ganze Schrift löschen? Das geht nicht rückgängig.')) return;
        FONT = { v: 1, g: {} }; cache.clear(); saveFont(); toast('Schrift gelöscht'); ctx.go('#/schrift');
      } }, 'Schrift löschen') : null);
  }
  function exportFont() {
    const data = JSON.stringify({ app: 'lernapp-schrift', v: 1, saved: new Date().toISOString().slice(0, 10), g: loadFont().g });
    deliver(new TextEncoder().encode(data), 'meine-schrift.json', 'application/json');
  }
  function importFont() {
    pickFile('.json,application/json', async (file) => {
      try {
        const o = JSON.parse(await file.text());
        if (!o || o.app !== 'lernapp-schrift' || typeof o.g !== 'object') throw new Error('kein Schrift-Datei');
        const g = {};
        for (const ch of Object.keys(o.g)) {
          const list = (o.g[ch] || []).filter((s) => s && typeof s.w === 'number' && Array.isArray(s.s) && s.s.every((a) => Array.isArray(a) && a.every(Number.isFinite)));
          if (list.length) g[ch] = list.slice(0, SAMPLES);
        }
        if (!Object.keys(g).length) throw new Error('leer');
        if (doneCount() && !confirm('Die geladene Schrift ersetzt deine jetzige. Weiter?')) return;
        FONT = { v: 1, g }; cache.clear(); saveFont();
        toast('Schrift geladen: ' + Object.keys(g).length + ' Zeichen');
        ctx.go('#/schrift');
      } catch (e) { toast('Das ist keine Schrift-Datei aus der Lernapp'); }
    });
  }
  function pickFile(accept, fn) {
    const inp = el('input', { type: 'file', accept, style: { display: 'none' } });
    inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; inp.remove(); if (f) fn(f); });
    document.body.appendChild(inp);
    inp.click();
  }

  // =====================================================================
  // Text -> Handschrift (Seitenaufbau)
  // =====================================================================
  const MM = X.MM;
  const RGB = {
    schwarz: [0.118, 0.106, 0.106], blau: [0.09, 0.27, 0.72], rot: [0.84, 0.14, 0.14], gruen: [0.08, 0.52, 0.24], lila: [0.48, 0.24, 0.74],
  };
  const MARK = { gelb: [1, 1, 0.212], gruen: [0.52, 1, 0.42], pink: [1, 0.5, 0.82], blau: [0.45, 0.8, 1], orange: [1, 0.68, 0.28] };
  const SIZE_F = { klein: 0.4, mittel: 0.48, gross: 0.56 };
  const WIDTH_F = { fein: 0.055, normal: 0.075, dick: 0.1 };
  const MESS_F = { ordentlich: 0.45, normal: 1, locker: 1.7 };
  const GAP_F = { eng: [0.03, 0.85], normal: [0.1, 1], weit: [0.18, 1.2] };

  function paperSpec(kind) {
    const [W, H] = X.A4;
    if (kind === 'kariert') { const grid = 5 * MM; return { kind, grid, pitch: 2 * grid, first: 6 * grid, left: 4 * grid, right: W - 3 * grid, bottom: H - 3 * grid }; }
    const pitch = 9 * MM, first = 30 * MM, bottom = H - 15 * MM;
    const lines = [];
    for (let y = first; y <= bottom + 0.01; y += pitch) lines.push(y);
    return { kind: kind === 'liniert' ? 'liniert' : 'blanko', pitch, first, left: 20 * MM, right: W - 15 * MM, bottom, lines };
  }
  function mulberry32(a) {
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // Zeichen ohne eigene Vorlage: Ersatz (z. B. „ -> ", ä -> a mit zwei Punkten)
  const SAME = { '„': '"', '“': '"', '”': '"', '«': '"', '»': '"', '‚': "'", '‘': "'", '’': "'", '`': "'", '´': "'", '–': '-', '—': '-', '−': '-', '‐': '-', '×': 'x', '·': '.', 'ı': 'i' };
  const UML = { 'ä': 'a', 'ö': 'o', 'ü': 'u', 'Ä': 'A', 'Ö': 'O', 'Ü': 'U' };
  function withDots(smp) {
    let minY = 0;
    for (const st of smp.s) for (const [, y] of st) minY = Math.min(minY, y);
    const y = minY - 0.2, c = smp.w / 2;
    const dot = (x) => [[x, y], [x + 0.025, y + 0.01]];
    return { w: smp.w, s: smp.s.concat([dot(c - 0.13), dot(c + 0.13)]) };
  }
  function variantsFor(ch) {
    let v = samplesOf(ch);
    if (v.length) return v.map(smoothGlyph);
    if (SAME[ch]) { v = samplesOf(SAME[ch]); if (v.length) return v.map(smoothGlyph); }
    if (UML[ch]) { v = samplesOf(UML[ch]); if (v.length) return v.map(smoothGlyph).map(withDots); }
    return null;
  }
  function prepText(t) {
    t = t.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/ /g, ' ').replace(/…/g, '...');
    if (!rawSamples('ß').length) t = t.replace(/ß/g, 'ss');
    if (rawSamples('→').length) t = t.replace(/->/g, '→'); else t = t.replace(/→/g, '->');
    // x^2, cm^3 -> x², cm³ (wenn diese Zeichen geschrieben sind)
    for (const [c, n] of [['²', '2'], ['³', '3']]) if (rawSamples(c).length) t = t.replace(new RegExp('\\^' + n + '(?!\\d)', 'g'), c);
    return t;
  }
  // eine Zeile Markup in Zeichen mit Stil zerlegen: ==markiert==, __unterstrichen__, **farbig**
  function parseInline(s) {
    const out = [];
    const st = { hl: false, ul: false, col: false };
    const marks = { '==': 'hl', '__': 'ul', '**': 'col' };
    // Zeichen, die keinen Partner haben, bleiben normaler Text
    const count = {};
    for (const m of Object.keys(marks)) count[m] = (s.split(m).length - 1);
    const used = { '==': 0, '__': 0, '**': 0 };
    for (let i = 0; i < s.length; i++) {
      const two = s.substr(i, 2);
      if (marks[two] && (used[two] < count[two] - (count[two] % 2))) {
        used[two]++;
        st[marks[two]] = !st[marks[two]];
        i++;
        continue;
      }
      out.push({ ch: s[i], hl: st.hl, ul: st.ul, col: st.col });
    }
    return out;
  }

  // Ein „Stift“: zufällige Varianten, leichtes Wackeln, Textmarker, Unterstreichen und Linien.
  // u = Grundgröße (Höhe eines Großbuchstabens); jede Zeile kann eine eigene Größe s haben.
  function makePen(opts, u) {
    const rnd = mulberry32(opts.seed * 7919 + 13);
    const gauss = () => { let a = 0; for (let k = 0; k < 4; k++) a += rnd(); return (a - 2) * 1.732; };
    const mess = MESS_F[opts.mess] || 1;
    const penW = u * (WIDTH_F[opts.width] || 0.075);
    const [lgap, wgap] = GAP_F[opts.gap] || GAP_F.normal;
    const ink = RGB[opts.pen] || RGB.schwarz, acc = RGB[opts.accent] || RGB.blau, mk = MARK[opts.marker] || MARK.gelb;
    const docSlant = gauss() * 0.02 * mess;
    const missing = new Set();
    const last = {};

    // eine Glyphe (zufällige Variante, leicht verwackelt) -> Striche relativ zu (0, Grundlinie)
    function glyph(ch, s) {
      const vs = variantsFor(ch);
      if (!vs) return null;
      let k = Math.floor(rnd() * vs.length);
      if (vs.length > 1 && k === last[ch]) k = (k + 1 + Math.floor(rnd() * (vs.length - 1))) % vs.length;
      last[ch] = k;
      const smp = vs[k];
      const sc = s * (1 + gauss() * 0.03 * mess);
      const rot = gauss() * 0.018 * mess, sh = docSlant + gauss() * 0.022 * mess;
      const dy = gauss() * 0.028 * mess * s;
      const cx = smp.w / 2, cos = Math.cos(rot), sin = Math.sin(rot);
      const strokes = smp.s.map((st) => st.map(([x0, y0]) => {
        const x1 = x0 - cx - y0 * sh;
        return [(x1 * cos - y0 * sin + cx) * sc, (x1 * sin + y0 * cos) * sc + dy];
      }));
      return { strokes, w: smp.w * sc };
    }
    // ungefähre Breite (Zeilenumbruch, Tabellenspalten)
    const avg = new Map();
    function charW(ch, s) {
      if (ch === ' ') return s * 0.5 * wgap;
      if (!avg.has(ch)) { const vs = variantsFor(ch); avg.set(ch, vs ? vs.reduce((a, v) => a + v.w, 0) / vs.length : -1); }
      const w = avg.get(ch);
      return w < 0 ? s * 0.62 : (w + lgap) * s;
    }
    const measure = (chars, s) => chars.reduce((a, c) => a + charW(c.ch, s), 0);
    // Zeichen in Zeilen teilen, die höchstens maxW breit sind (zu lange Wörter werden geteilt)
    function wrap(chars, maxW, s) {
      const words = [];
      let cur = null;
      for (const c of chars) {
        if (c.ch === ' ') { if (cur) cur.sp.push(c); continue; }
        if (!cur || cur.sp.length) { cur = { ch: [], sp: [] }; words.push(cur); }
        cur.ch.push(c);
      }
      const lines = [[]];
      let lw = 0;
      const nl = () => { lines.push([]); lw = 0; };
      for (const w of words) {
        const ww = measure(w.ch, s);
        if (lines[lines.length - 1].length && lw + ww > maxW) nl();
        if (ww > maxW) {
          for (const c of w.ch) { const cw = charW(c.ch, s); if (lines[lines.length - 1].length && lw + cw > maxW) nl(); lines[lines.length - 1].push(c); lw += cw; }
        } else { lines[lines.length - 1].push(...w.ch); lw += ww; }
        lines[lines.length - 1].push(...w.sp);
        lw += measure(w.sp, s);
      }
      return lines.map((l) => { while (l.length && l[l.length - 1].ch === ' ') l.pop(); return l; });
    }
    // eine Zeile schreiben, Grundlinie by; Striche kommen in target.hl / target.ink / target.ph
    function write(chars, x0, by, s, target, slope) {
      const placed = [];
      let x = x0;
      const sz = s / u;
      const yAt = (xx) => by + (xx - x0) * (slope || 0);
      for (const c of chars) {
        const yy = yAt(x);
        if (c.ch === ' ') {
          const w = s * (0.5 + gauss() * 0.06 * mess) * wgap;
          placed.push({ x0: x, x1: x + w, c, sz, by: yy, space: true });
          x += w;
          continue;
        }
        const g = glyph(c.ch, s);
        if (g) {
          const col = c.col ? acc : ink;
          for (const st of g.strokes) target.ink.push({ pts: st.map(([px, py]) => [px + x, py + yy]), width: penW * (c.bold ? 1.1 : 1), rgba: [...col, 1] });
          placed.push({ x0: x, x1: x + g.w, c, sz, by: yy });
          x += g.w + s * (lgap + gauss() * 0.025 * mess);
        } else {
          missing.add(c.ch);
          target.ph.push([x, yy - s, s * 0.5, s]);
          placed.push({ x0: x, x1: x + s * 0.5, c, sz, by: yy });
          x += s * 0.62;
        }
      }
      decorate(placed, target);
      return x;
    }
    // Markierungen und Unterstreichungen einer Zeile
    function decorate(placed, target) {
      // zusammenhängende Stücke mit diesem Stil, ohne Leerzeichen am Anfang und Ende
      const runs = (key) => {
        const out = [];
        let run = null;
        for (const p of placed) {
          if (p.c[key]) { if (!run) { run = []; out.push(run); } run.push(p); } else run = null;
        }
        return out.map((r) => { while (r.length && r[0].space) r.shift(); while (r.length && r[r.length - 1].space) r.pop(); return r; })
          .filter((r) => r.length).map((r) => ({ a: r[0], b: r[r.length - 1] }));
      };
      for (const r of runs('hl')) {
        const s = u * r.a.sz;
        const x0 = r.a.x0 - s * 0.12, x1 = r.b.x1 + s * 0.12;
        const n = Math.max(2, Math.round((x1 - x0) / (s * 2.5)));
        const pts = [];
        for (let k = 0; k <= n; k++) pts.push([x0 + (x1 - x0) * k / n, r.a.by - s * 0.3 + gauss() * 0.035 * s * mess + (r.b.by - r.a.by) * k / n]);
        target.hl.push({ pts, width: s * 0.9, rgba: [...mk, 0.5], hl: true });
      }
      for (const r of runs('ul')) {
        const s = u * r.a.sz;
        const x0 = r.a.x0 - s * 0.05, x1 = r.b.x1 + s * 0.08;
        const yy = (k) => r.a.by + (r.b.by - r.a.by) * k + s * 0.2 + gauss() * 0.02 * s * mess;
        const pts = [[x0, yy(0)], [(x0 + x1) / 2, yy(0.5) + s * 0.03 * mess], [x1, yy(1) - s * 0.02]];
        target.ink.push({ pts, width: penW * 0.95, rgba: [...(r.a.c.col ? acc : ink), 1] });
      }
    }
    // gerade Linie von Hand (Tabellen): leicht gebogen und wackelig
    function rule(target, x0, y0, x1, y1) {
      const len = Math.hypot(x1 - x0, y1 - y0) || 1, n = Math.max(2, Math.round(len / (u * 3)));
      const nx = -(y1 - y0) / len, ny = (x1 - x0) / len, bow = gauss() * 0.05 * u * mess;
      const pts = [];
      for (let k = 0; k <= n; k++) {
        const t = k / n, off = bow * Math.sin(t * Math.PI) + gauss() * 0.012 * u * mess;
        pts.push([x0 + (x1 - x0) * t + nx * off, y0 + (y1 - y0) * t + ny * off]);
      }
      target.ink.push({ pts, width: penW * 0.9, rgba: [...ink, 1] });
    }
    return { gauss, mess, penW, ink, measure, wrap, write, rule, missing };
  }

  // Markdown-Tabelle: Zeilen „| a | b |“; Trennzeilen wie |---|---| werden übersprungen
  function parseTable(block) {
    const rows = [];
    for (const l of block) {
      const cells = l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      if (cells.some((c) => c) && cells.every((c) => !c || /^:?-{2,}:?$/.test(c))) continue;
      rows.push(cells);
    }
    return rows;
  }
  const isTableLine = (l) => /^\s*\|/.test(l);

  function layout(text, opts) {
    loadFont();
    const size = X.A4, paper = paperSpec(opts.paper);
    const u = paper.pitch * (SIZE_F[opts.size] || 0.42);
    const pen = makePen(opts, u);
    const { gauss, mess } = pen;
    const pages = [];
    let page, y, lineHasInk, lastBlank = true;

    const newPage = () => { page = { hl: [], ink: [], ph: [] }; pages.push(page); y = paper.first; lineHasInk = false; };
    newPage();
    const nextLine = () => { y += paper.pitch; lineHasInk = false; if (y > paper.bottom + 0.01) newPage(); };

    // Tabelle mit Linien; jede Zeile ist eine oder mehrere Heftzeilen hoch
    function table(rows) {
      const n = Math.max(...rows.map((r) => r.length));
      const P = paper.pitch, up = 0.66 * P, down = P - up, pad = u * 0.45;
      const cells = rows.map((r) => Array.from({ length: n }, (_, c) => parseInline(r[c] || '')));
      const avail = paper.right - paper.left;
      const nat = Array.from({ length: n }, (_, c) => Math.max(u * 1.4, ...cells.map((r) => pen.measure(r[c], u))) + 2 * pad + u * 0.2);
      const widths = nat.slice();
      if (nat.reduce((a, b) => a + b, 0) > avail) {
        // schmale Spalten behalten ihre Breite, die anderen teilen sich den Rest
        const fixed = new Array(n).fill(false);
        for (;;) {
          const free = widths.map((_, c) => c).filter((c) => !fixed[c]);
          const share = (avail - widths.reduce((a, w, c) => a + (fixed[c] ? w : 0), 0)) / free.length;
          const fit = free.filter((c) => nat[c] <= share);
          if (!fit.length) { free.forEach((c) => { widths[c] = share; }); break; }
          fit.forEach((c) => { fixed[c] = true; });
        }
      }
      const xs = [paper.left];
      for (const w of widths) xs.push(xs[xs.length - 1] + w);
      const wrapped = cells.map((r) => r.map((ch, c) => pen.wrap(ch, widths[c] - 2 * pad, u)));
      let top = null;
      wrapped.forEach((r, ri) => {
        const k = Math.max(1, ...r.map((ls) => ls.length));
        // passt die Zeile nicht mehr: senkrechte Linien abschließen, weiter auf der nächsten Seite
        if (y + (k - 1) * P > paper.bottom + 0.01 && y > paper.first + 0.01) {
          if (top !== null) xs.forEach((x) => pen.rule(page, x, top, x, y - up));
          newPage();
          top = null;
        }
        if (top === null) { top = y - up; pen.rule(page, xs[0], top, xs[n], top); }
        r.forEach((ls, c) => ls.forEach((ln, j) => {
          if (ln.length) pen.write(ln, xs[c] + pad + Math.abs(gauss()) * 0.06 * u * mess, y + j * P + gauss() * 0.015 * u * mess, u, page, gauss() * 0.003 * mess);
        }));
        const bottom = y + (k - 1) * P + down;
        pen.rule(page, xs[0], bottom, xs[n], bottom);
        if (ri === wrapped.length - 1) { xs.forEach((x) => pen.rule(page, x, top, x, bottom)); y += (k - 1) * P; } else y += k * P;
      });
      lineHasInk = true;
    }

    const lines = prepText(text).split('\n');
    for (let li = 0; li < lines.length; li++) {
      let line = lines[li];
      if (isTableLine(line)) {
        const block = [];
        while (li < lines.length && isTableLine(lines[li])) block.push(lines[li++]);
        li--;
        const rows = parseTable(block);
        if (!rows.length) continue;
        if (lineHasInk) nextLine();
        table(rows);
        lastBlank = false;
        continue;
      }
      let head = 0, bullet = false;
      const hm = /^(#{1,2})\s+/.exec(line);
      if (hm) { head = hm[1].length; line = line.slice(hm[0].length); }
      const lm = !head && /^\s*([-*•])\s+/.exec(line);
      if (lm) { bullet = true; line = line.slice(lm[0].length); }
      if (!line.trim()) {
        if (lineHasInk) nextLine();
        nextLine();
        lastBlank = true;
        continue;
      }
      if (lineHasInk) nextLine();
      // vor einer Überschrift eine Zeile frei (außer oben auf der Seite)
      if (head && !lastBlank && y > paper.first + 0.01) nextLine();
      lastBlank = false;
      const s = u * (head === 1 ? 1.3 : head === 2 ? 1.12 : 1);
      const chars = parseInline(line.replace(/\s+$/, ''));
      if (head) chars.forEach((c) => { c.col = true; c.bold = true; if (head === 1) c.ul = true; });
      const indent = bullet ? u * 0.75 : 0;
      const rows = pen.wrap(chars, paper.right - paper.left - indent - u * 0.3, s);
      rows.forEach((row, k) => {
        if (k > 0) nextLine();
        if (bullet && k === 0) {
          const bx = paper.left + u * 0.15, by = y - u * 0.32, r = u * 0.05, dot = [];
          for (let q = 0; q <= 7; q++) dot.push([bx + Math.cos(q / 7 * Math.PI * 2) * r, by + Math.sin(q / 7 * Math.PI * 2) * r]);
          page.ink.push({ pts: dot, width: pen.penW * 1.3, rgba: [...pen.ink, 1] });
        }
        pen.write(row, paper.left + indent + Math.abs(gauss()) * 0.12 * u * mess, y + gauss() * 0.02 * u * mess, s, page, gauss() * 0.006 * mess);
      });
      lineHasInk = true;
    }

    for (const p of pages) p.strokes = p.hl.concat(p.ink);
    // leere letzte Seiten weglassen
    while (pages.length > 1 && !pages[pages.length - 1].strokes.length && !pages[pages.length - 1].ph.length) pages.pop();
    return { size, paper, pages, missing: pen.missing, u };
  }

  // Arbeitsblatt: Antworten in Felder schreiben. Felder in PDF-Punkt (oben links = 0, 0):
  // { p: Seite, x, y, w, h, text, kind: 'line' (steht auf einer Linie) | 'box' (mittig), pitch?: Zeilenabstand der Linien, align?, size? }
  const FIELD_MM = { klein: 3.1, mittel: 3.8, gross: 4.5 };
  function layoutSheet(sheet, opts) {
    loadFont();
    const S = X.SCALE;
    const u = (FIELD_MM[opts.size] || 3.8) * MM;
    const pen = makePen(opts, u);
    const { gauss, mess } = pen;
    const pages = sheet.pages.map((p) => ({ hl: [], ink: [], ph: [], size: [p.w * S, p.h * S] }));
    const over = [];
    (sheet.fields || []).forEach((f, i) => {
      const page = pages[f.p | 0];
      const text = prepText(String(f.text || '')).replace(/\s+$/, '');
      if (!page || !text.trim()) return;
      const bx = f.x * S, by = f.y * S, bw = Math.max(4, f.w * S), bh = Math.max(4, f.h * S);
      const pitch = f.pitch > 0 ? f.pitch * S : f.kind === 'line' ? bh : 0;
      const paras = text.split('\n');
      const minS = Math.max(u * 0.5, 1.4 * MM);
      let s = Math.max(minS, Math.min(u, f.size > 0 ? f.size * S : u, pitch ? pitch * 0.68 : bh * 0.62));
      let lines = [], padX = 0, ok = false;
      for (let t = 0; t < 14; t++) {
        padX = Math.min(bw * 0.06, s * 0.3);
        lines = paras.flatMap((par) => pen.wrap(parseInline(par), bw - 2 * padX, s));
        const need = pitch ? lines.length * pitch : s * 1.35 + (lines.length - 1) * s * 1.9;
        const room = pitch ? Math.max(1, Math.round(bh / pitch)) * pitch : bh;
        if (need <= room + 0.5) { ok = true; break; }
        if (s <= minS + 0.01) break;
        s = Math.max(minS, s * 0.9);
      }
      if (!ok) over.push(i);
      const lp = pitch || s * 1.9;
      const blockH = s * 1.35 + (lines.length - 1) * lp;
      let base0;
      if (f.base > 0) base0 = by + f.base * S; // Grundlinie der blauen Schrift (f.base ist in Punkt wie f.y)
      else if (pitch) base0 = by + pitch - Math.min(pitch * 0.14, s * 0.25);
      else if (lines.length === 1 || bh < lp * 4) base0 = by + Math.max(s * 1.05, (bh - blockH) / 2 + s);
      else base0 = by + s * 1.4;
      lines.forEach((ln, j) => {
        if (!ln.length) return;
        const lw = pen.measure(ln, s);
        const x0 = bx + (f.align === 'center' ? Math.max(padX, (bw - lw) / 2) : padX) + Math.abs(gauss()) * 0.05 * s * mess;
        pen.write(ln, x0, base0 + j * lp + gauss() * 0.02 * s * mess, s, page, gauss() * 0.004 * mess);
      });
    });
    for (const p of pages) p.strokes = p.hl.concat(p.ink);
    return { size: pages.length ? pages[0].size : X.A4, paper: { kind: 'blanko' }, pages, missing: pen.missing, over, u };
  }

  // =====================================================================
  // Vorschau (SVG) und Dateien
  // =====================================================================
  const f1 = (v) => (Math.round(v * 10) / 10).toString();
  function cmdsPath(cmds) {
    let d = '';
    for (const c of cmds) d += c[0] === 'M' ? 'M' + f1(c[1]) + ' ' + f1(c[2]) : 'Q' + f1(c[1]) + ' ' + f1(c[2]) + ' ' + f1(c[3]) + ' ' + f1(c[4]);
    return d;
  }
  const rgbCss = (c) => 'rgb(' + c.slice(0, 3).map((v) => Math.round(v * 255)).join(',') + ')';
  function paperSvg(paper, W, H) {
    if (paper.kind === 'kariert') {
      let d = '';
      for (let yy = paper.grid; yy < H; yy += paper.grid) d += 'M0 ' + f1(yy) + 'H' + f1(W);
      for (let xx = paper.grid; xx < W; xx += paper.grid) d += 'M' + f1(xx) + ' 0V' + f1(H);
      return '<path d="' + d + '" stroke="#C3CAD3" stroke-width="0.75" fill="none"/>';
    }
    if (paper.kind === 'liniert') return '<path d="' + paper.lines.map((yy) => 'M0 ' + f1(yy) + 'H' + f1(W)).join('') + '" stroke="#BFC7D1" stroke-width="1.1" fill="none"/>';
    return '';
  }
  // Striche einer Seite als SVG-Inhalt (Textmarker „multiplizieren“, fehlende Zeichen als rote Kästchen)
  function strokesBody(page, withPh) {
    const groups = new Map();
    for (const s of page.strokes) {
      const k = (s.hl ? 'h' : 'p') + rgbCss(s.rgba) + '|' + s.width.toFixed(2);
      if (!groups.has(k)) groups.set(k, { s, d: '' });
      groups.get(k).d += cmdsPath(X.smoothCmds(s.pts));
    }
    let body = '';
    for (const { s, d } of groups.values()) {
      body += '<path d="' + d + '" fill="none" stroke="' + rgbCss(s.rgba) + '" stroke-width="' + s.width.toFixed(2) + '" stroke-linecap="round" stroke-linejoin="round"' +
        (s.hl ? ' stroke-opacity="0.5" style="mix-blend-mode:multiply"' : '') + '/>';
    }
    if (withPh) for (const [x, y, w, h] of page.ph) body += '<rect x="' + f1(x) + '" y="' + f1(y) + '" width="' + f1(w) + '" height="' + f1(h) + '" fill="#FDECEC" stroke="#D93A30" stroke-width="1.2" stroke-dasharray="4 3" rx="3"/>';
    return body;
  }
  // forImage: Breite in Pixeln (für das Vorschaubild); ohne Papier, wenn transparent (Arbeitsblatt: Bild liegt darunter)
  function pageSvg(page, L, forImage, transparent) {
    const [W, H] = page.size || L.size;
    const back = transparent ? '' : '<rect width="' + f1(W) + '" height="' + f1(H) + '" fill="#fff"/>' + paperSvg(L.paper, W, H);
    const size = forImage ? ' width="' + Math.round(forImage) + '" height="' + Math.round(forImage * H / W) + '"' : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + f1(W) + ' ' + f1(H) + '"' + size + '>' + back + strokesBody(page, !forImage) + '</svg>';
  }
  const loadImg = (src) => new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => bad(new Error('Bild')); im.src = src; });
  // kleines JPEG der ersten Seite (GoodNotes zeigt es in der Übersicht); bgSrc = Bild des Arbeitsblatts
  async function thumbnail(page, L, bgSrc) {
    try {
      const [W, H] = page.size || L.size;
      const w = 360, h = Math.round(w * H / W);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      if (bgSrc) g.drawImage(await loadImg(bgSrc), 0, 0, w, h);
      const url = URL.createObjectURL(new Blob([pageSvg(page, L, w, !!bgSrc)], { type: 'image/svg+xml' }));
      try { g.drawImage(await loadImg(url), 0, 0, w, h); } finally { URL.revokeObjectURL(url); }
      const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.8));
      return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
    } catch (e) { return null; }
  }
  function docOf(L, title) {
    return { title, size: L.size, paper: L.paper, pages: L.pages.map((p) => ({ strokes: p.strokes.map((s) => ({ cmds: X.smoothCmds(s.pts), width: s.width, rgba: s.rgba, hl: !!s.hl })) })) };
  }
  function titleOf(text) {
    const first = text.split('\n').map((l) => l.replace(/^#{1,2}\s+|^\s*[-*•]\s+/, '').replace(/==|__|\*\*/g, '').trim()).find(Boolean) || 'Handschrift';
    return first.length > 40 ? first.slice(0, 40).replace(/\s+\S*$/, '') : first;
  }
  const fileBase = (t) => (t.replace(/[\\/:*?"<>|#%]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Handschrift');

  // Datei teilen (iPad: „In GoodNotes öffnen“) oder herunterladen
  function canShareFile(file) { try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [file] })); } catch (e) { return false; } }
  function download(file) {
    const url = URL.createObjectURL(file);
    const a = el('a', { href: url, download: file.name, style: { display: 'none' } });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function deliver(bytes, name, type) {
    const file = new File([bytes], name, { type });
    if (canShareFile(file)) {
      navigator.share({ files: [file], title: name }).catch((e) => { if (e && e.name !== 'AbortError') download(file); });
    } else download(file);
    return file;
  }
  // Fertige Datei: Knöpfe „Teilen“ und „Speichern“ (Teilen muss direkt auf einen Tipp folgen)
  function readySheet(file, what) {
    const close = () => ov.remove();
    const share = canShareFile(file);
    const kb = file.size > 1e6 ? (file.size / 1e6).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(file.size / 1000)) + ' KB';
    const sheet = el('div', { class: 'hw-sheet', role: 'dialog', 'aria-label': 'Datei fertig' },
      el('div', { class: 'hw-file' }, icon('book'), el('span', {}, el('b', { text: file.name }), el('span', { class: 'small muted', text: kb }))),
      what === 'gn' ? el('p', { class: 'small', text: share ? 'Tippe auf „Teilen“ und wähle GoodNotes. Die Schrift sind echte Stiftstriche: radieren, verschieben, Farbe ändern geht.'
        : 'Die Datei wird gespeichert. Öffne sie dann mit GoodNotes (Dateien-App → Datei antippen → Teilen → GoodNotes).' }) : null,
      share ? el('button', { class: 'btn primary block', type: 'button', onclick: () => { navigator.share({ files: [file], title: file.name }).then(close, (e) => { if (e && e.name !== 'AbortError') download(file); }); } }, 'Teilen') : null,
      el('button', { class: 'btn ' + (share ? 'ghost' : 'primary') + ' block', type: 'button', onclick: () => { download(file); if (!share) close(); } }, 'Speichern'),
      el('button', { class: 'btn ghost block', type: 'button', onclick: close }, 'Schließen'));
    const ov = el('div', { class: 'menu-ov show hw-ov', onclick: (e) => { if (e.target === ov) close(); } }, sheet);
    document.body.appendChild(ov);
    return ov;
  }

  // =====================================================================
  // Foto -> Text (Texterkennung mit Tesseract, wird erst bei Bedarf geladen)
  // =====================================================================
  const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  function loadScript(src, globalName) {
    return new Promise((ok, bad) => {
      if (root[globalName]) return ok();
      const s = document.createElement('script');
      s.src = src; s.crossOrigin = 'anonymous';
      s.onload = () => (root[globalName] ? ok() : bad(new Error('Laden fehlgeschlagen')));
      s.onerror = () => { s.remove(); bad(new Error('Laden fehlgeschlagen')); };
      document.head.appendChild(s);
    });
  }
  // Bild (richtig gedreht, höchstens 2200 px) auf eine Leinwand
  function imageCanvas(file) {
    return new Promise((ok, bad) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
        const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url); ok(cv);
      };
      img.onerror = () => { URL.revokeObjectURL(url); bad(new Error('Bild')); };
      img.src = url;
    });
  }
  function cleanOcr(t) {
    return String(t || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n')
      .replace(/(\w)-\n(?=[a-zäöüß])/g, '$1')
      .replace(/([^\n])\n(?!\n)/g, '$1 ')
      .replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  // ---------- Tabellen auf Fotos ----------
  // Sucht lange waagerechte und senkrechte Linien, die sich kreuzen. Liefert die Tabellen (Zeilen- und Spaltengrenzen,
  // auch leicht schräg) und eine Kopie des Bildes ohne diese Linien – dann liest die Texterkennung keine | und _ mit.
  function findTables(cv) {
    const W = cv.width, H = cv.height, N = W * H;
    const d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const gray = new Uint8Array(N);
    for (let i = 0, j = 0; i < N; i++, j += 4) gray[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    // örtliche Schwelle über ein Integralbild: Schatten auf Fotos stören nicht
    const W1 = W + 1, ii = new Uint32Array(W1 * (H + 1));
    for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += gray[y * W + x]; ii[(y + 1) * W1 + x + 1] = ii[y * W1 + x + 1] + row; } }
    const R = Math.max(8, Math.round(Math.min(W, H) / 50));
    const dark = new Uint8Array(N);
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - R), y1 = Math.min(H, y + R + 1);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R + 1);
        const sum = ii[y1 * W1 + x1] - ii[y0 * W1 + x1] - ii[y1 * W1 + x0] + ii[y0 * W1 + x0];
        const v = gray[y * W + x];
        if (v < 200 && v * (x1 - x0) * (y1 - y0) < sum * 0.8) dark[y * W + x] = 1;
      }
    }
    // Läufe dunkler Pixel (Lücken bis 3 px erlaubt): [Zeile bzw. Spalte, Anfang, Ende]
    function runs(horiz, minLen) {
      const out = [];
      const A = horiz ? W : H, B = horiz ? H : W, step = horiz ? 1 : W;
      for (let b = 0; b < B; b++) {
        const start = horiz ? b * W : b;
        let a = 0;
        while (a < A) {
          if (!dark[start + a * step]) { a++; continue; }
          let e = a, k = a + 1, gap = 0;
          while (k < A && gap <= 3) { if (dark[start + k * step]) { e = k; gap = 0; } else gap++; k++; }
          if (e - a + 1 >= minLen) out.push([b, a, e]);
          a = e + 1;
        }
      }
      return out;
    }
    // benachbarte, überlappende Läufe -> eine Linie b = m·a + q
    function lines(segs, minLen) {
      const open = [], done = [];
      for (const s of segs) {
        const [b, a0, a1] = s;
        let hit = null;
        for (let k = open.length - 1; k >= 0; k--) {
          const L = open[k];
          if (b - L.bLast > 2) { done.push(L); open.splice(k, 1); continue; }
          if (!hit && a0 <= L.a1 + 12 && a1 >= L.a0 - 12) hit = L;
        }
        if (hit) { hit.segs.push(s); hit.bLast = b; hit.a0 = Math.min(hit.a0, a0); hit.a1 = Math.max(hit.a1, a1); } else open.push({ segs: [s], bLast: b, a0, a1 });
      }
      done.push(...open);
      return done.filter((L) => L.a1 - L.a0 >= minLen).map((L) => {
        // Neigung aus dem linken und dem rechten Drittel
        const len = L.a1 - L.a0, c1 = L.a0 + len / 3, c2 = L.a1 - len / 3;
        let wl = 0, bl = 0, wr = 0, br = 0, bmin = Infinity, bmax = -Infinity;
        for (const [b, a0, a1] of L.segs) {
          const l = Math.min(a1, c1) - a0; if (l > 0) { wl += l; bl += l * b; }
          const r = a1 - Math.max(a0, c2); if (r > 0) { wr += r; br += r * b; }
          bmin = Math.min(bmin, b); bmax = Math.max(bmax, b);
        }
        const yl = wl ? bl / wl : (bmin + bmax) / 2, yr = wr ? br / wr : yl;
        const al = (L.a0 + c1) / 2, ar = (c2 + L.a1) / 2;
        const m = wl && wr && ar > al ? Math.max(-0.08, Math.min(0.08, (yr - yl) / (ar - al))) : 0;
        const q = yl - m * al;
        return { a0: L.a0, a1: L.a1, m, q, segs: L.segs, at: (a) => m * a + q };
      });
    }
    const hs = lines(runs(true, Math.max(25, W * 0.025)), Math.max(60, W * 0.08));
    const vs = lines(runs(false, Math.max(20, H * 0.015)), Math.max(30, H * 0.02));
    const tol = 6 + Math.round(Math.min(W, H) * 0.003);
    // Schnittpunkt einer waagerechten (y = m·x + q) mit einer senkrechten Linie (x = m·y + q)
    const cross = (h, v) => {
      const x = (v.m * h.q + v.q) / (1 - v.m * h.m), y = h.m * x + h.q;
      return x >= h.a0 - tol && x <= h.a1 + tol && y >= v.a0 - tol && y <= v.a1 + tol;
    };
    const adj = hs.map((h) => vs.map((v) => cross(h, v)));
    // Linien ohne Partner weglassen: eine Spaltenlinie reicht von einer Tabellenlinie zur nächsten
    let hOn = hs.map(() => true), vOn = vs.map(() => true);
    for (let changed = true; changed;) {
      changed = false;
      vs.forEach((_, j) => { if (vOn[j] && hs.filter((_, i) => hOn[i] && adj[i][j]).length < 2) { vOn[j] = false; changed = true; } });
      hs.forEach((_, i) => { if (hOn[i] && !vs.some((_, j) => vOn[j] && adj[i][j])) { hOn[i] = false; changed = true; } });
    }
    // zusammenhängende Gruppen = Tabellen
    const seenH = new Set(), seenV = new Set(), tables = [];
    hs.forEach((_, i0) => {
      if (!hOn[i0] || seenH.has(i0)) return;
      const H1 = [], V1 = [], todo = [['h', i0]];
      seenH.add(i0);
      while (todo.length) {
        const [t, k] = todo.pop();
        if (t === 'h') { H1.push(hs[k]); vs.forEach((_, j) => { if (vOn[j] && adj[k][j] && !seenV.has(j)) { seenV.add(j); todo.push(['v', j]); } }); } else { V1.push(vs[k]); hs.forEach((_, i) => { if (hOn[i] && adj[i][k] && !seenH.has(i)) { seenH.add(i); todo.push(['h', i]); } }); }
      }
      if (H1.length < 2 || V1.length < 2 || (H1.length < 3 && V1.length < 3)) return;
      const left = Math.min(...H1.map((h) => h.a0)), right = Math.max(...H1.map((h) => h.a1));
      const top = Math.min(...V1.map((v) => v.a0)), bottom = Math.max(...V1.map((v) => v.a1));
      const cx = (left + right) / 2, cy = (top + bottom) / 2;
      // doppelte Linien zusammenfassen
      const uniq = (list, pos) => {
        const out = [];
        for (const l of list.slice().sort((a, b) => pos(a) - pos(b))) { if (!out.length || pos(l) - pos(out[out.length - 1]) > 2 * tol + 4) out.push(l); }
        return out;
      };
      const rows = uniq(H1, (h) => h.at(cx)).map((h) => h.at);
      const cols = uniq(V1, (v) => v.at(cy)).map((v) => v.at);
      // Tabelle ohne Außenrahmen: Rand aus den Enden der Linien
      if (cols[0](cy) - left > 3 * tol) cols.unshift(() => left);
      if (right - cols[cols.length - 1](cy) > 3 * tol) cols.push(() => right);
      if (rows[0](cx) - top > 3 * tol) rows.unshift(() => top);
      if (bottom - rows[rows.length - 1](cx) > 3 * tol) rows.push(() => bottom);
      if (rows.length < 2 || cols.length < 2) return;
      tables.push({ rows, cols, top: rows[0](cx), lines: H1.concat(V1).map((l) => ({ segs: l.segs, h: H1.includes(l) })) });
    });
    // Kopie ohne Tabellenlinien
    const clean = document.createElement('canvas');
    clean.width = W; clean.height = H;
    const g = clean.getContext('2d');
    g.drawImage(cv, 0, 0);
    g.fillStyle = '#fff';
    for (const T of tables) for (const l of T.lines) for (const [b, a0, a1] of l.segs) {
      if (l.h) g.fillRect(a0 - 1, b - 1, a1 - a0 + 3, 3); else g.fillRect(b - 1, a0 - 1, 3, a1 - a0 + 3);
    }
    return { tables: tables.map(({ rows, cols, top }) => ({ rows, cols, top })), clean };
  }
  // in welcher Zelle liegt ein Punkt? -> [Zeile, Spalte] oder null
  function cellOf(T, x, y) {
    const R = T.rows, C = T.cols;
    if (y < R[0](x) - 2 || y > R[R.length - 1](x) + 2 || x < C[0](y) - 2 || x > C[C.length - 1](y) + 2) return null;
    let r = 0; while (r < R.length - 2 && y > R[r + 1](x)) r++;
    let c = 0; while (c < C.length - 2 && x > C[c + 1](y)) c++;
    return [r, c];
  }
  // Ergebnis der Texterkennung + Tabellen -> Text, Tabellen als | a | b |
  function tableText(data, tables) {
    const items = [];
    const grids = tables.map((T) => ({ T, cells: T.rows.slice(1).map(() => T.cols.slice(1).map(() => [])) }));
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) {
      const out = [];
      let y0 = Infinity;
      for (const l of p.lines || []) {
        const keep = [];
        for (const w of l.words || []) {
          const t = String(w.text || '').trim();
          if (!t || !w.bbox) continue;
          const bb = w.bbox, cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
          let placed = false;
          for (const G of grids) { const rc = cellOf(G.T, cx, cy); if (rc) { G.cells[rc[0]][rc[1]].push({ t, x: bb.x0, y: cy, h: bb.y1 - bb.y0 }); placed = true; break; } }
          if (!placed) { keep.push(t); y0 = Math.min(y0, bb.y0); }
        }
        if (keep.length) out.push(keep.join(' '));
      }
      if (out.length) items.push({ y: y0, text: cleanOcr(out.join('\n')) });
    }
    for (const G of grids) {
      const rows = G.cells.map((r) => r.map((ws) => {
        // Wörter einer Zelle: erst nach Zeilen, dann von links nach rechts
        ws.sort((a, b) => a.y - b.y);
        const lines = [];
        for (const w of ws) { const L = lines[lines.length - 1]; if (L && Math.abs(w.y - L.y) < Math.max(w.h, L.h) * 0.6) L.ws.push(w); else lines.push({ y: w.y, h: w.h, ws: [w] }); }
        return lines.map((L) => L.ws.sort((a, b) => a.x - b.x).map((w) => w.t).join(' ')).join(' ').replace(/\|/g, '/');
      }));
      items.push({ y: G.T.top, text: rows.map((r) => '| ' + r.join(' | ') + ' |').join('\n') });
    }
    items.sort((a, b) => a.y - b.y);
    return items.map((it) => it.text).filter(Boolean).join('\n\n');
  }
  async function ocr(file, onProgress) {
    const cv = await imageCanvas(file);
    let found = null;
    try { found = findTables(cv); } catch (e) { found = null; }
    const withT = !!(found && found.tables.length);
    await loadScript(TESS, 'Tesseract');
    const worker = await root.Tesseract.createWorker('deu', 1, { logger: (m) => { if (m && m.status === 'recognizing text') onProgress(m.progress || 0); } });
    try {
      const res = await worker.recognize(withT ? found.clean : cv, {}, { text: true, blocks: withT });
      const data = (res && res.data) || {};
      if (withT && data.blocks) return tableText(data, found.tables);
      return cleanOcr(data.text);
    } finally { worker.terminate(); }
  }

  // =====================================================================
  // Hauptseite: Text eingeben, Aussehen wählen, Vorschau, speichern
  // =====================================================================
  function viewIntro() {
    ctx.screen({ title: 'Handschrift', back: '#/', color: '#2F6FDE' },
      el('section', { class: 'card hw-intro' },
        el('div', { class: 'hw-intro-ic' }, icon('pencil')),
        el('h2', { text: 'Text in deiner Handschrift' }),
        el('p', { text: 'Du schreibst jedes Zeichen 3× auf dem iPad oder Handy. Danach schreibt die Lernapp jeden Text in deiner Schrift – mit Überschriften, Textmarker und Unterstreichen.' }),
        el('p', { text: 'Als GoodNotes-Datei sind es echte Stiftstriche: Du kannst sie radieren, verschieben und umfärben.' }),
        el('p', { class: 'small muted', text: 'Dauert etwa 15 Minuten. Du kannst jederzeit aufhören und später weitermachen. Mit Apple Pencil wird es am schönsten.' }),
        el('a', { class: 'btn primary block', href: '#/schrift/lernen/0' }, 'Schrift anlernen'),
        el('button', { class: 'btn ghost block', type: 'button', onclick: importFont }, 'Gesicherte Schrift laden')));
  }

  const SEGS = [
    ['paper', 'Papier', [['kariert', 'Kariert'], ['liniert', 'Liniert'], ['blanko', 'Blanko']]],
    ['size', 'Größe', [['klein', 'Klein'], ['mittel', 'Mittel'], ['gross', 'Groß']]],
    ['pen', 'Stift', [['schwarz', 'Schwarz'], ['blau', 'Blau']]],
    ['accent', 'Farbig', [['blau', 'Blau'], ['rot', 'Rot'], ['gruen', 'Grün'], ['lila', 'Lila']]],
    ['marker', 'Marker', [['gelb', 'Gelb'], ['gruen', 'Grün'], ['pink', 'Pink'], ['blau', 'Blau'], ['orange', 'Orange']]],
    ['mess', 'Schrift', [['ordentlich', 'Ordentlich'], ['normal', 'Normal'], ['locker', 'Locker']]],
    ['width', 'Stiftdicke', [['fein', 'Fein'], ['normal', 'Normal'], ['dick', 'Dick']]],
    ['gap', 'Abstand', [['eng', 'Eng'], ['normal', 'Normal'], ['weit', 'Weit']]],
  ];

  // Karte „Aussehen“ (aufklappbar) mit Knopfreihen; onChange zeichnet neu
  function optCard(segs, opts, onChange) {
    const rows = segs.map(([key, label, choices]) => el('div', { class: 'hw-opt' },
      el('span', { class: 'hw-opt-l', text: label }),
      el('div', { class: 'seg hw-seg' + (key === 'marker' || key === 'accent' ? ' swatches' : '') }, choices.map(([id, txt]) => {
        const b = el('button', { class: 'seg-btn' + (opts[key] === id ? ' on' : ''), type: 'button', 'data-k': key, 'data-v': id, onclick: () => {
          opts[key] = id; saveOpts(opts);
          b.parentNode.querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('on', x === b));
          onChange();
        } }, key === 'marker' ? el('span', { class: 'hw-sw', style: { background: rgbCss(MARK[id]) } }) : key === 'accent' ? el('span', { class: 'hw-sw ink', style: { background: rgbCss(RGB[id]) } }) : null, txt);
        return b;
      }))));
    const hasPaper = segs.some(([k]) => k === 'paper');
    return el('details', { class: 'card hw-opts' }, el('summary', {}, el('b', { text: 'Aussehen' }), el('span', { class: 'small muted', text: hasPaper ? 'Papier, Größe, Farben' : 'Größe, Farben' })), rows,
      el('button', { class: 'btn ghost block', type: 'button', onclick: () => { opts.seed = (opts.seed % 100000) + 1 + Math.floor(Math.random() * 999); saveOpts(opts); onChange(); } }, 'Anders mischen'));
  }

  function viewMain() {
    loadFont();
    const done = doneCount();
    if (!done) return viewIntro();
    const opts = loadOpts();
    let L = null;
    const ta = el('textarea', { class: 'hw-text', rows: 9, spellcheck: 'true', placeholder: 'Text hier eintippen oder einfügen …\n\n# Überschrift\nDas ist ==wichtig== und das __unterstrichen__.\n- erster Punkt\n- zweiter Punkt' });
    ta.value = loadText();
    const pagesBox = el('div', { class: 'hw-pages' });
    const info = el('p', { class: 'small muted hw-info' });
    const warn = el('div', { class: 'hw-warn', hidden: true });
    let timer = 0;
    const refresh = () => {
      timer = 0;
      saveText(ta.value);
      L = layout(ta.value, opts);
      pagesBox.innerHTML = '';
      const hasText = ta.value.trim().length > 0;
      if (hasText) L.pages.forEach((p, k) => pagesBox.appendChild(el('div', { class: 'hw-sheetpage', html: pageSvg(p, L), 'aria-label': 'Seite ' + (k + 1) })));
      info.textContent = hasText ? L.pages.length + (L.pages.length === 1 ? ' Seite' : ' Seiten') + ' · A4' : 'Hier erscheint dein Text in deiner Schrift.';
      const miss = [...L.missing];
      warn.hidden = !miss.length;
      warn.innerHTML = '';
      if (miss.length) {
        const first = CHARS.indexOf(miss.find((c) => CHARS.includes(c)));
        warn.append(...[icon('alert'), el('span', {}, el('b', { text: 'Noch nicht geschrieben: ' }), miss.slice(0, 12).join('  ') + (miss.length > 12 ? ' …' : '')),
          first >= 0 ? el('a', { class: 'link-sm', href: '#/schrift/lernen/' + first }, 'Jetzt schreiben') : null].filter(Boolean));
      }
      exportBtns.forEach((b) => { b.disabled = !hasText; });
    };
    const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(refresh, 250); };
    ta.addEventListener('input', schedule);

    // Werkzeugleiste: Auswahl einrahmen oder Zeilenanfang ändern
    const wrapSel = (mk) => {
      const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
      const before = v.slice(0, s), sel = v.slice(s, e), after = v.slice(e);
      if (before.endsWith(mk) && after.startsWith(mk)) {
        ta.value = before.slice(0, -mk.length) + sel + after.slice(mk.length);
        ta.setSelectionRange(s - mk.length, e - mk.length);
      } else if (sel.startsWith(mk) && sel.endsWith(mk) && sel.length >= 2 * mk.length) {
        ta.value = before + sel.slice(mk.length, -mk.length) + after;
        ta.setSelectionRange(s, e - 2 * mk.length);
      } else {
        // Leerzeichen am Rand der Auswahl draußen lassen
        const lead = /^\s*/.exec(sel)[0], trail = /\s*$/.exec(sel)[0];
        const core = sel.slice(lead.length, sel.length - trail.length);
        ta.value = before + lead + mk + core + mk + trail + after;
        const a = s + lead.length + mk.length;
        ta.setSelectionRange(a, a + core.length);
      }
      ta.focus(); schedule();
    };
    const linePrefix = (re, pre) => {
      const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
      const a = v.lastIndexOf('\n', s - 1) + 1;
      let b = v.indexOf('\n', Math.max(e - (e > s && v[e - 1] === '\n' ? 1 : 0), s));
      if (b < 0) b = v.length;
      const lines = v.slice(a, b).split('\n');
      const allOn = lines.every((l) => !l.trim() || re.test(l));
      const out = lines.map((l) => (!l.trim() ? l : allOn ? l.replace(re, '') : pre + l.replace(/^#{1,2}\s+|^\s*[-*•]\s+/, ''))).join('\n');
      ta.value = v.slice(0, a) + out + v.slice(b);
      ta.setSelectionRange(a, a + out.length);
      ta.focus(); schedule();
    };
    // Tabelle einfügen: markierte Zeilen (Spalten mit Tab oder ;) werden zur Tabelle, sonst eine leere Vorlage
    const insertTable = () => {
      const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
      const sel = v.slice(s, e).replace(/\n+$/, '');
      const lines = sel.split('\n').filter((l) => l.trim());
      if (lines.length && lines.every(isTableLine)) return;
      const tbl = lines.length ? lines.map((l) => '| ' + l.split(/\t|;| {2,}/).map((c) => c.trim()).join(' | ') + ' |').join('\n') : '| Begriff | Erklärung |\n|  |  |\n|  |  |';
      const before = v.slice(0, s), after = v.slice(s + sel.length);
      const pre = before && !before.endsWith('\n') ? '\n' : '', post = after && !after.startsWith('\n') ? '\n' : '';
      ta.value = before + pre + tbl + post + after;
      const a0 = before.length + pre.length;
      ta.setSelectionRange(a0, a0 + tbl.length);
      ta.focus(); schedule();
    };
    const tool = (cls, label, fn, title) => el('button', { class: 'hw-tool ' + cls, type: 'button', title: title || label, onmousedown: (e) => e.preventDefault(), onclick: fn }, label);
    const photoBtn = el('button', { class: 'btn ghost hw-photo', type: 'button', onclick: () => pickFile('image/*', runOcr) }, icon('image'), 'Text aus Foto');
    const ocrState = el('div', { class: 'hw-ocr', hidden: true });
    async function runOcr(file) {
      photoBtn.disabled = true;
      ocrState.hidden = false;
      const bar = el('i');
      ocrState.innerHTML = '';
      ocrState.append(el('span', { class: 'small', text: 'Text wird erkannt …' }), el('span', { class: 'hw-bar' }, bar));
      try {
        const text = await ocr(file, (p) => { bar.style.width = Math.round(p * 100) + '%'; });
        if (!text) { toast('Kein Text gefunden'); return; }
        const v = ta.value, s = ta.selectionStart;
        const ins = (s > 0 && v[s - 1] !== '\n' ? '\n\n' : '') + text + '\n';
        ta.value = v.slice(0, s) + ins + v.slice(s);
        toast('Text erkannt – bitte kurz prüfen');
        schedule();
      } catch (e) {
        toast(navigator.onLine === false ? 'Für „Text aus Foto“ braucht die App Internet' : 'Texterkennung hat nicht geklappt');
      } finally { photoBtn.disabled = false; ocrState.hidden = true; }
    }

    const optsCard = optCard(SEGS, opts, refresh);

    const busy = (btn, on) => { btn.disabled = on; btn.classList.toggle('busy', on); };
    const gnBtn = el('button', { class: 'btn primary block', type: 'button', onclick: async () => {
      if (!L) refresh();
      busy(gnBtn, true);
      try {
        const title = titleOf(ta.value);
        const thumb = await thumbnail(L.pages[0], L);
        const bytes = await X.toGoodnotes(docOf(L, title), thumb);
        const file = new File([bytes], fileBase(title) + '.goodnotes', { type: 'application/octet-stream' });
        readySheet(file, 'gn');
      } catch (e) { console.error(e); toast('Datei konnte nicht erstellt werden'); } finally { busy(gnBtn, false); }
    } }, icon('book'), 'Für GoodNotes speichern');
    const pdfBtn = el('button', { class: 'btn ghost block', type: 'button', onclick: async () => {
      if (!L) refresh();
      busy(pdfBtn, true);
      try {
        const title = titleOf(ta.value);
        const bytes = await X.toPdf(docOf(L, title));
        readySheet(new File([bytes], fileBase(title) + '.pdf', { type: 'application/pdf' }), 'pdf');
      } catch (e) { console.error(e); toast('PDF konnte nicht erstellt werden'); } finally { busy(pdfBtn, false); }
    } }, 'Als PDF speichern');
    const exportBtns = [gnBtn, pdfBtn];

    ctx.screen({ title: 'Handschrift', sub: 'Deine Schrift: ' + done + ' von ' + CHARS.length + ' Zeichen', back: '#/', color: '#2F6FDE', cls: 'hw-page-main',
      right: el('a', { class: 'icon-btn', href: '#/schrift/zeichen', 'aria-label': 'Deine Schrift bearbeiten' }, icon('pencil')) },
      done < CHARS.length ? el('a', { class: 'card hw-more', href: '#/schrift/lernen/' + Math.max(0, CHARS.findIndex((c) => !rawSamples(c).length)) },
        el('span', {}, el('b', { text: 'Noch ' + (CHARS.length - done) + ' Zeichen schreiben' }), el('span', { class: 'small muted', text: 'Fehlende Zeichen bleiben sonst leer.' })), icon('chev', 'chev')) : null,
      el('a', { class: 'card hw-more hw-blatt-link', href: '#/schrift/blatt' }, el('span', { class: 'hw-blatt-ic' }, icon('cards')),
        el('span', {}, el('b', { text: 'Arbeitsblatt ausfüllen' }), el('span', { class: 'small muted', text: 'Antworten in deiner Schrift auf ein PDF oder Foto – auch blau von einer KI ausgefüllt' })), icon('chev', 'chev')),
      el('section', { class: 'card hw-editor' },
        el('div', { class: 'hw-tools' },
          tool('t-head', 'Überschrift', () => linePrefix(/^#{1,2}\s+/, '# ')),
          tool('t-hl', 'Markieren', () => wrapSel('==')),
          tool('t-ul', 'Unterstreichen', () => wrapSel('__')),
          tool('t-col', 'Farbig', () => wrapSel('**')),
          tool('t-list', '• Liste', () => linePrefix(/^\s*[-*•]\s+/, '- ')),
          tool('t-table', 'Tabelle', insertTable)),
        ta,
        el('p', { class: 'small muted hw-help', text: 'Text markieren, dann oben antippen. Oder selbst tippen: # Überschrift · ==markiert== · __unterstrichen__ · **farbig** · - Liste · | Tabelle | mit | Strichen |' }),
        photoBtn, ocrState),
      warn,
      optsCard,
      el('div', { class: 'row-head' }, el('h2', { text: 'Vorschau' }), info),
      pagesBox,
      el('section', { class: 'card hw-export' }, gnBtn, pdfBtn,
        el('p', { class: 'small muted', text: 'GoodNotes: Datei teilen → GoodNotes. Es wird ein neues Notizbuch. Seiten oder Teile kannst du mit dem Lasso in andere Notizbücher kopieren.' })));
    refresh();
  }

  // =====================================================================
  // Arbeitsblatt ausfüllen: Antworten in deiner Schrift auf ein PDF, ein Foto oder eine Lernapp-Datei
  // =====================================================================
  // Speicher für das Blatt (Bilder sind zu groß für localStorage)
  const idb = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((ok, bad) => {
      const r = indexedDB.open('lernapp-hand', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => { dbp = null; bad(r.error); };
    }));
    const run = (mode, fn) => open().then((db) => new Promise((ok, bad) => {
      const t = db.transaction('kv', mode), req = fn(t.objectStore('kv'));
      t.oncomplete = () => ok(req.result);
      t.onerror = () => bad(t.error);
    }));
    return { get: (k) => run('readonly', (s) => s.get(k)), set: (k, v) => run('readwrite', (s) => s.put(v, k)), del: (k) => run('readwrite', (s) => s.delete(k)) };
  })();
  let SHEET = null;
  const A4PT = [595.28, 841.89];
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';

  function bytesOfDataUrl(u) {
    const b = atob(u.slice(u.indexOf(',') + 1)), out = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
    return out;
  }
  // große Leinwand gleich freigeben (iPad: sonst ist der Speicher für Leinwände schnell voll)
  const freeCanvas = (cv) => { try { cv.width = cv.height = 0; } catch (e) { /* egal */ } };
  // Seiten von PDFs und Fotos: so groß, dass gedruckte Schrift auch auf dem iPad in GoodNotes scharf ist (A4: etwa 250 dpi)
  const PAGE_PX = 3000, PAGE_Q = 0.9;
  // hat die Seite blaue Schrift? Dann bekommt sie zusätzlich ein verlustfreies Bild (PNG): darauf wird die blaue Schrift
  // gesucht und entfernt – ein JPEG verschmiert Blau in die Umgebung, das bliebe als blasse Schlieren auf dem Blatt
  function blueLossless(g, cv, page) {
    try {
      const d = g.getImageData(0, 0, cv.width, cv.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 12) if (inkBlue(d, i) && ++n > 40) { page.src = cv.toDataURL('image/png'); return; }
    } catch (e) { /* ohne: dann eben das JPEG */ }
  }
  // Seite aus einem Bild: neu als JPEG (höchstens maxPx), Größe in PDF-Punkt (ohne Angabe: A4, wenn es ungefähr passt)
  async function pageFromImage(src, wPt, hPt, maxPx, lossless) {
    const im = await loadImg(src);
    const k = Math.min(1, (maxPx || 2200) / Math.max(im.naturalWidth, im.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height);
    if (!(wPt > 0 && hPt > 0)) {
      const r = cv.height / cv.width, a4 = A4PT[1] / A4PT[0];
      if (Math.abs(r - a4) / a4 < 0.08) [wPt, hPt] = A4PT;
      else if (Math.abs(1 / r - a4) / a4 < 0.08) [hPt, wPt] = A4PT;
      else { wPt = A4PT[0]; hPt = A4PT[0] * r; }
    }
    const page = { w: wPt, h: hPt, img: cv.toDataURL('image/jpeg', lossless ? PAGE_Q : 0.85), px: cv.width, py: cv.height };
    if (lossless) blueLossless(g, cv, page);
    freeCanvas(cv);
    return page;
  }
  async function pagesFromPdf(file, onProgress) {
    await loadScript(PDFJS, 'pdfjsLib');
    const lib = root.pdfjsLib;
    lib.GlobalWorkerOptions.workerSrc = PDFJS.replace('pdf.min.js', 'pdf.worker.min.js');
    const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    const out = [], n = Math.min(pdf.numPages, 12);
    for (let i = 1; i <= n; i++) {
      const pg = await pdf.getPage(i);
      const v1 = pg.getViewport({ scale: 1 });
      const v = pg.getViewport({ scale: Math.min(4, PAGE_PX / Math.max(v1.width, v1.height)) });
      const cv = document.createElement('canvas');
      cv.width = Math.round(v.width); cv.height = Math.round(v.height);
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvasContext: g, viewport: v }).promise;
      // Textschicht (für blaue Antworten: der genaue Text, ohne Texterkennung); y = Oberkante, alles in Punkt
      const txt = [];
      try {
        const tc = await pg.getTextContent();
        for (const it of tc.items || []) {
          const str = String(it.str || '');
          if (!str.trim() || !it.transform) continue;
          const t = lib.Util.transform(v1.transform, it.transform), h = Math.hypot(t[2], t[3]);
          if (!(h > 0) || Math.abs(t[1]) > Math.abs(t[0]) * 0.2) continue; // gedrehten Text auslassen
          txt.push({ s: str, x: t[4], y: t[5] - h * 0.8, w: it.width > 0 ? it.width : h * 0.5 * str.length, h, base: t[5] });
        }
      } catch (e) { /* ohne Textschicht: Texterkennung */ }
      const page = { w: v1.width, h: v1.height, img: cv.toDataURL('image/jpeg', PAGE_Q), px: cv.width, py: cv.height, txt };
      blueLossless(g, cv, page);
      freeCanvas(cv);
      out.push(page);
      if (onProgress) onProgress(i / n);
    }
    try { pdf.destroy(); } catch (e) { /* egal */ }
    return out;
  }
  // Datei -> Blatt { title, pages: [{ w, h, img, px, py }], fields: [...] }
  async function readSheetFile(file, onProgress) {
    const name = String(file.name || '');
    const title = name.replace(/\.[^.]+$/, '').replace(/\.lernblatt$/i, '').trim() || 'Arbeitsblatt';
    const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 8).arrayBuffer()));
    if (head.startsWith('%PDF')) return { title, pages: await pagesFromPdf(file, onProgress), fields: [] };
    if (head.trim().startsWith('{') || /\.json$/i.test(name)) {
      const data = JSON.parse(await file.text());
      if (!data || data.app !== 'lernapp-blatt' || !Array.isArray(data.pages) || !data.pages.length) throw new Error('kein Blatt');
      const pages = [];
      for (const p of data.pages.slice(0, 20)) {
        if (!/^data:image\/(jpeg|png|webp);base64,/.test(String(p.img || ''))) throw new Error('kein Blatt');
        pages.push(await pageFromImage(p.img, +p.w, +p.h, 2200));
        if (onProgress) onProgress(pages.length / data.pages.length);
      }
      const num = (v) => (Number.isFinite(+v) ? +v : 0);
      const fields = (Array.isArray(data.fields) ? data.fields : []).filter((f) => f && typeof f === 'object').map((f) => {
        const p = Math.max(0, Math.min(pages.length - 1, num(f.p) | 0));
        const o = { p, x: num(f.x), y: num(f.y), w: Math.max(4, num(f.w) || 100), h: Math.max(4, num(f.h) || 16), text: String(f.text == null ? '' : f.text), kind: f.kind === 'line' ? 'line' : 'box' };
        if (num(f.pitch) > 0) o.pitch = num(f.pitch);
        if (num(f.size) > 0) o.size = num(f.size);
        if (num(f.base) > 0) o.base = num(f.base);
        if (f.align === 'center') o.align = 'center';
        return o;
      });
      return { title: String(data.title || title).slice(0, 80), pages, fields };
    }
    if (/^image\//.test(file.type) || /\.(jpe?g|png|heic|heif|webp|gif)$/i.test(name)) {
      const url = URL.createObjectURL(file);
      try { return { title, pages: [await pageFromImage(url, 0, 0, PAGE_PX, true)], fields: [] }; } finally { URL.revokeObjectURL(url); }
    }
    throw new Error('Dateityp');
  }
  // =====================================================================
  // Von einer KI ausgefüllt: blaue Schrift -> deine Handschrift
  // Die KI schreibt die Antworten blau aufs Blatt. Die blaue Schrift wird gesucht, vom Blatt entfernt (alles andere
  // bleibt, wie es war) und als Felder mit ihrem Text angelegt – die schreibt dann deine Handschrift. Den Text liefert
  // die Textschicht des PDFs, sonst (Foto, Bild-PDF) die Texterkennung auf einem Bild nur aus der blauen Schrift.
  // =====================================================================
  const KI_PROMPT = 'Fülle bitte alle Lücken und Aufgaben auf diesem Arbeitsblatt aus. Schreib deine Antworten in blauer Schrift ' +
    '(Farbe #1F4FD8, normale Schriftgröße) direkt in die Lücken, Kästchen, Tabellen und auf die Linien. Verändere sonst nichts am Blatt: ' +
    'gleiche Seiten, gleiche Größe, nichts verschieben, nichts anderes blau färben, keine Erklärungen auf das Blatt. ' +
    'Gib mir das ausgefüllte Blatt als PDF zurück.';
  // blaue Tinte: deutlich blauer als Rot und Grün und kräftig (helles Blau von Kästchen oder Papier zählt nicht)
  const inkBlue = (d, i) => { const r = d[i], g = d[i + 1], b = d[i + 2]; return b > 60 && b - Math.max(r, g) > 35 && b - Math.min(r, g) > 0.3 * b; };
  const darkPx = (d, i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 < 150;
  async function pixelsOf(src) {
    const im = await loadImg(src);
    const cv = document.createElement('canvas');
    cv.width = im.naturalWidth; cv.height = im.naturalHeight;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0);
    return { cv, g, img: g.getImageData(0, 0, cv.width, cv.height) };
  }
  const boxOf = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), n: a.n + b.n });
  const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

  // Blaue Schrift auf einer Seite -> Blöcke (zusammenhängender Text), jeder mit seinen Zeilen (Kasten, Grundlinie). Alles in Pixeln.
  function findBlue(img) {
    const { width: W, height: H, data: d } = img;
    const core = new Uint8Array(W * H);
    let n = 0;
    for (let i = 0, j = 0; j < W * H; i += 4, j++) if (inkBlue(d, i)) { core[j] = 1; n++; }
    const none = { core, blocks: [] };
    if (n < 30) return none;
    // zusammenhängende Flecken (Buchstaben)
    const comps = [], stack = [], seen = new Uint8Array(W * H);
    for (let j = 0; j < W * H; j++) {
      if (!core[j] || seen[j]) continue;
      let x0 = W, y0 = H, x1 = 0, y1 = 0, c = 0;
      seen[j] = 1; stack.push(j);
      while (stack.length) {
        const q = stack.pop(), x = q % W, y = (q - x) / W;
        c++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy; if (ny < 0 || ny >= H) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx; if (nx < 0 || nx >= W) continue;
            const k = ny * W + nx; if (core[k] && !seen[k]) { seen[k] = 1; stack.push(k); }
          }
        }
      }
      const w = x1 + 1 - x0, h = y1 + 1 - y0;
      // Rauschen, blaue Flächen und lange Linien sind keine Schrift
      if (c < 3 || w > W * 0.5 || h > H * 0.12 || (w * h > 2500 && c > 0.55 * w * h) || (w > 40 && h < 4 && c > 0.6 * w * h)) continue;
      comps.push({ x0, y0, x1: x1 + 1, y1: y1 + 1, n: c });
    }
    if (!comps.length) return none;
    // Buchstaben -> Wörter/Zeilen: nebeneinander, gleiche Höhe
    // words: Wörter auf derselben Zeile (weit überlappend) dürfen weiter auseinander stehen – nach „Zelle: “ ist die Lücke
    // größer, wenn die Punkte des Doppelpunkts im unscharfen Bild nicht mehr als blau zählen
    const near = (a, b, words) => {
      const ha = a.y1 - a.y0, hb = b.y1 - b.y0;
      const vo = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      const gap = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1);
      return vo > 0.3 * Math.min(ha, hb) && gap < (words && vo > 0.6 * Math.min(ha, hb) ? 1.3 : 0.9) * Math.max(ha, hb);
    };
    comps.sort((a, b) => a.x0 - b.x0);
    const par = comps.map((_, i) => i);
    const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    const hMax = Math.max(...comps.map((c) => c.y1 - c.y0));
    for (let i = 0; i < comps.length; i++) {
      for (let j = i + 1; j < comps.length && comps[j].x0 <= comps[i].x1 + 0.9 * hMax; j++) {
        if (near(comps[i], comps[j])) { const a = find(i), b = find(j); if (a !== b) par[b] = a; }
      }
    }
    const byRoot = new Map();
    comps.forEach((c, i) => { const r = find(i); byRoot.set(r, byRoot.has(r) ? boxOf(byRoot.get(r), c) : Object.assign({}, c)); });
    let groups = [...byRoot.values()];
    for (let changed = true; changed;) {
      changed = false;
      outer: for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
        if (near(groups[i], groups[j], true)) { groups[i] = boxOf(groups[i], groups[j]); groups.splice(j, 1); changed = true; break outer; }
      }
    }
    // i-Punkte, Umlaut-Punkte, Kommas: kleine Reste an die nächste Zeile hängen
    const mh = median(groups.map((g) => g.y1 - g.y0));
    const small = (g) => g.y1 - g.y0 < 0.5 * mh && g.x1 - g.x0 < 1.2 * mh;
    const big = groups.filter((g) => !small(g)), rest = groups.filter(small);
    for (const s of rest) {
      let best = null, bd = Infinity;
      for (const g of big) {
        const gh = g.y1 - g.y0;
        const hx = Math.max(g.x0 - s.x1, s.x0 - g.x1), vy = Math.max(g.y0 - s.y1, s.y0 - g.y1, 0);
        if (hx > 0.3 * gh || vy > 0.6 * gh) continue;
        const dd = vy + Math.max(0, hx);
        if (dd < bd) { bd = dd; best = g; }
      }
      if (best) Object.assign(best, boxOf(best, s));
    }
    // Zeilen: Grundlinie und Mittellinie aus der Dichte je Pixelzeile
    const lines = big.filter((g) => g.n >= 12).map((g) => {
      const rows = [];
      for (let y = g.y0; y < g.y1; y++) { let c = 0; for (let x = g.x0, k = y * W + g.x0; x < g.x1; x++, k++) c += core[k] ? 1 : 0; rows.push(c); }
      const mx = Math.max(...rows);
      let base = g.y1, xTop = g.y0;
      for (let k = rows.length - 1; k >= 0; k--) if (rows[k] >= 0.35 * mx) { base = g.y0 + k + 1; break; }
      for (let k = 0; k < rows.length; k++) if (rows[k] >= 0.35 * mx) { xTop = g.y0 + k; break; }
      const cap = Math.max(base - g.y0, (base - xTop) * 1.45);
      return Object.assign(g, { base, xTop, cap });
    }).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    // waagerechter Strich (Tabelle) zwischen zwei Zeilen?
    const ruled = (a, b) => {
      const x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1);
      if (x1 - x0 < 4) return false;
      for (let y = Math.max(0, a.base + 2); y < Math.min(H, b.y0); y++) {
        let c = 0;
        for (let x = x0; x < x1; x++) { const k = y * W + x; if (!core[k] && darkPx(d, k * 4)) c++; }
        if (c > 0.6 * (x1 - x0)) return true;
      }
      return false;
    };
    // Zeilen -> Blöcke (Absätze)
    const blocks = [];
    for (const ln of lines) {
      const h = ln.y1 - ln.y0;
      const b = blocks.find((B) => {
        const last = B.lines[B.lines.length - 1], lh = last.y1 - last.y0;
        if (ln.y0 <= last.y0 + lh * 0.5) return false;
        if (ln.y0 - last.y1 > 0.7 * Math.max(lh, last.cap) || h > lh * 1.5 || lh > h * 1.5) return false;
        if (Math.min(ln.x1, B.x1) <= Math.max(ln.x0, B.x0) || Math.abs(ln.x0 - B.x0) > 3 * last.cap) return false;
        return !ruled(last, ln);
      });
      if (b) { b.lines.push(ln); Object.assign(b, boxOf(b, ln)); } else blocks.push(Object.assign({ lines: [ln] }, { x0: ln.x0, y0: ln.y0, x1: ln.x1, y1: ln.y1, n: ln.n }));
    }
    // freier Platz rechts (bis zum nächsten Gedruckten oder zum Rand) und – bei mehreren Zeilen – darunter
    const free = (x0, y0, x1, y1) => {
      x0 = Math.max(0, Math.round(x0)); x1 = Math.min(W, Math.round(x1)); y0 = Math.max(0, Math.round(y0)); y1 = Math.min(H, Math.round(y1));
      for (let y = y0; y < y1; y++) for (let x = x0, k = y * W + x0; x < x1; x++, k++) if (core[k] || darkPx(d, k * 4)) return false;
      return true;
    };
    const limit = W - Math.max(8, W * 0.04);
    for (const B of blocks) {
      let xr = limit;
      for (const ln of B.lines) {
        const y0 = Math.round(ln.base - ln.cap * 0.9), y1 = Math.round(ln.base - ln.cap * 0.15);
        for (let x = Math.ceil(ln.x1 + ln.cap * 0.3); x < xr; x++) {
          if (!free(x, y0, x + 1, y1)) { xr = Math.min(xr, x - ln.cap * 0.35); break; }
        }
      }
      B.xr = Math.max(B.x1, Math.min(xr, limit));
      B.cap = median(B.lines.map((l) => l.cap));
      B.pitch = B.lines.length > 1 ? (B.lines[B.lines.length - 1].base - B.lines[0].base) / (B.lines.length - 1) : 0;
      B.extra = 0;
      if (B.pitch) {
        let base = B.lines[B.lines.length - 1].base;
        while (B.extra < 3 && free(B.x0, base + B.pitch - B.cap * 0.9, B.xr, base + B.pitch - B.cap * 0.15) && base + B.pitch < H - B.cap) { B.extra++; base += B.pitch; }
      }
    }
    return { core, blocks };
  }

  // Text der blauen Zeilen aus der Textschicht des PDFs (sc = Pixel je Punkt); true, wenn jede Zeile Text bekam
  function blueTextFromPdf(found, txt, img, sc) {
    const { width: W, data: d } = img, core = found.core;
    const inRow = (l, cy) => cy >= l.y0 - (l.y1 - l.y0) * 0.3 && cy <= l.y1 + (l.y1 - l.y0) * 0.3;
    const items = [];
    for (const it of txt || []) {
      const x0 = Math.max(0, Math.floor(it.x * sc)), x1 = Math.min(W, Math.ceil((it.x + it.w) * sc));
      const y0 = Math.max(0, Math.floor(it.y * sc)), y1 = Math.min(img.height, Math.ceil((it.base + it.h * 0.22) * sc));
      let blue = 0, dk = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const k = y * W + x; if (core[k]) blue++; else if (darkPx(d, k * 4)) dk++; }
      if (blue < 4 || blue < 1.5 * dk) continue;
      items.push({ s: it.s, x0, x1, h: it.h * sc, cy: (it.base - it.h * 0.3) * sc });
    }
    // ein Textstück, das über mehrere erkannte Zeilenstücke geht, ist eine Zeile: Stücke zusammenlegen
    // (sonst bekäme ein Stück den ganzen Text und das andere ihn noch einmal von der Texterkennung)
    for (const it of items) {
      const hit = [];
      for (const B of found.blocks) for (const l of B.lines) {
        const ov = Math.min(it.x1, l.x1) - Math.max(it.x0, l.x0);
        if (inRow(l, it.cy) && ov > 0.3 * (l.x1 - l.x0)) hit.push({ B, l });
      }
      for (let k = 1; k < hit.length; k++) {
        const { B, l } = hit[k], A = hit[0];
        if (l === A.l) continue;
        Object.assign(A.l, boxOf(A.l, l), { base: Math.max(A.l.base, l.base), cap: Math.max(A.l.cap, l.cap) });
        Object.assign(A.B, boxOf(A.B, A.l), { xr: Math.max(A.B.xr, B.xr) });
        B.lines.splice(B.lines.indexOf(l), 1);
        if (B.lines.length) Object.assign(B, B.lines.reduce((a, b) => boxOf(a, b), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, n: 0 }));
      }
    }
    found.blocks = found.blocks.filter((B) => B.lines.length);
    const all = found.blocks.flatMap((B) => B.lines);
    for (const ln of all) { ln.items = []; ln.cover = 0; }
    for (const it of items) {
      const cx = (it.x0 + it.x1) / 2;
      const ln = all.find((l) => cx >= l.x0 - 2 && cx <= l.x1 + 2 && inRow(l, it.cy));
      if (ln) { ln.items.push(it); ln.cover += it.x1 - it.x0; }
    }
    let ok = true;
    for (const ln of all) {
      ln.items.sort((a, b) => a.x0 - b.x0);
      let t = '', last = null;
      for (const it of ln.items) {
        if (last && it.x0 - last.x1 > 0.15 * it.h && !/\s$/.test(t) && !/^\s/.test(it.s)) t += ' ';
        t += it.s; last = it;
      }
      ln.text = t.replace(/\s+/g, ' ').trim();
      if (!ln.text || ln.cover < 0.7 * (ln.x1 - ln.x0)) { ln.text = ''; ok = false; }
    }
    return ok;
  }
  // Texterkennung auf einem Bild nur aus der blauen Schrift (schwarz auf weiß) – für Zeilen ohne Text
  async function blueTextFromOcr(found, img, worker) {
    const { width: W, height: H } = img, core = found.core;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), out = g.createImageData(W, H), o = out.data, d = img.data;
    // Graustufen nach „wie blau“ (mit Kantenglättung liest die Texterkennung besser als nur schwarz/weiß)
    for (let j = 0, i = 0; j < W * H; j++, i += 4) {
      const v = core[j] ? 0 : Math.max(0, Math.min(255, 255 - (d[i + 2] - Math.max(d[i], d[i + 1]) - 6) * 4));
      o[i] = o[i + 1] = o[i + 2] = v; o[i + 3] = 255;
    }
    g.putImageData(out, 0, 0);
    let res;
    try { res = await worker.recognize(cv, {}, { text: true, blocks: true }); } finally { freeCanvas(cv); }
    const data = (res && res.data) || {};
    const todo = found.blocks.flatMap((B) => B.lines).filter((l) => !l.text);
    for (const l of todo) l.words = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const w of l.words || []) {
      const t = String(w.text || '').trim();
      if (!t || !w.bbox) continue;
      const cx = (w.bbox.x0 + w.bbox.x1) / 2, cy = (w.bbox.y0 + w.bbox.y1) / 2;
      const ln = todo.find((L) => cx >= L.x0 - 3 && cx <= L.x1 + 3 && cy >= L.y0 - 3 && cy <= L.y1 + 3);
      if (ln) ln.words.push({ t, x: w.bbox.x0 });
    }
    for (const l of todo) l.text = l.words.sort((a, b) => a.x - b.x).map((w) => w.t).join(' ').trim();
  }
  // Block -> Text: Zeilen, die bis zum rechten Rand gehen, laufen weiter (umbrechen neu), sonst neue Zeile
  function blockText(B) {
    const w = B.x1 - B.x0;
    let t = '';
    B.lines.forEach((l, i) => {
      if (!l.text) return;
      if (t) {
        const prev = B.lines[i - 1];
        const flow = prev && prev.x1 >= B.x0 + 0.75 * w && Math.abs(l.x0 - B.x0) < B.cap;
        if (flow && /[A-Za-zÄÖÜäöüß]-$/.test(t) && /^[a-zäöüß]/.test(l.text)) t = t.slice(0, -1);
        else t += flow ? ' ' : '\n';
      }
      t += l.text;
    });
    return t.trim();
  }
  // Pixel, die höchstens R weit von einer markierten Stelle entfernt sind (schnell: gleitendes Fenster, erst Zeilen, dann Spalten)
  function dilate(a, w, h, R) {
    const t = new Uint8Array(w * h), out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let c = 0;
      for (let x = 0; x < Math.min(R, w); x++) c += a[o + x];
      for (let x = 0; x < w; x++) {
        if (x + R < w) c += a[o + x + R];
        if (x - R - 1 >= 0) c -= a[o + x - R - 1];
        t[o + x] = c > 0 ? 1 : 0;
      }
    }
    for (let x = 0; x < w; x++) {
      let c = 0;
      for (let y = 0; y < Math.min(R, h); y++) c += t[y * w + x];
      for (let y = 0; y < h; y++) {
        if (y + R < h) c += t[(y + R) * w + x];
        if (y - R - 1 >= 0) c -= t[(y - R - 1) * w + x];
        out[y * w + x] = c > 0 ? 1 : 0;
      }
    }
    return out;
  }
  // blaue Schrift in den Kästen (Pixel) entfernen. rects: [x0, y0, x1, y1, R] – R = wie weit um die Schrift herum auch blasse
  // Reste (Kantenglättung, Unschärfe, JPEG) verschwinden. Dort bleibt nur Gedrucktes (dunkel und farblos), direkt unter der
  // blauen Schrift auch das nicht; die Lücken werden aus den Nachbarn links/rechts gefüllt (so bleiben Linien ganz).
  function eraseBlue(img, rects) {
    const { width: W, height: H, data: d } = img;
    const m = new Uint8Array(W * H);
    const lum = (i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    const chroma = (i) => Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    const boxes = [];
    for (const r of rects) {
      const x0 = Math.max(0, Math.floor(r[0])), y0 = Math.max(0, Math.floor(r[1])), x1 = Math.min(W, Math.ceil(r[2])), y1 = Math.min(H, Math.ceil(r[3]));
      const rw = x1 - x0, rh = y1 - y0;
      if (rw < 3 || rh < 3) continue;
      const R = Math.max(2, Math.min(16, Math.round(r[4] || 6)));
      // Papier am Rand des Kastens: diese Farbe hat hier der Untergrund (Fotos: gelbliches, graues Papier)
      const er = [], eg = [], eb = [];
      const take = (k) => { er.push(d[k * 4]); eg.push(d[k * 4 + 1]); eb.push(d[k * 4 + 2]); };
      for (let x = x0; x < x1; x += 2) { take(y0 * W + x); take((y1 - 1) * W + x); }
      for (let y = y0; y < y1; y += 2) { take(y * W + x0); take(y * W + x1 - 1); }
      const paper = [median(er), median(eg), median(eb)], bl = paper[0] * 0.3 + paper[1] * 0.59 + paper[2] * 0.11;
      const core = new Uint8Array(rw * rh);
      for (let y = 0; y < rh; y++) for (let x = 0, k = (y0 + y) * W + x0; x < rw; x++, k++) if (inkBlue(d, k * 4)) core[y * rw + x] = 1;
      const near = dilate(core, rw, rh, R), ring = dilate(core, rw, rh, 1);
      // gedruckt = dunkel und wirklich farblos; unscharfe blaue Schrift im JPEG ist oft nur noch grau-bläulich, die muss weg
      const keep = new Uint8Array(rw * rh), stack = [];
      for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
        const j = y * rw + x;
        if (!near[j]) continue;
        const k = (y0 + y) * W + x0 + x, i = k * 4;
        if (!ring[j] && lum(i) < bl - 80 && chroma(i) < 32 && d[i + 2] - d[i] < 16) keep[j] = 1; else m[k] = 1;
      }
      // Gedrucktes bleibt nur, wenn es über die Stelle der blauen Schrift hinausgeht (Linie, Tabellenrand, gedruckter Text);
      // graue Krümel mitten in der Schrift sind Reste von ihr
      const seen = new Uint8Array(rw * rh);
      for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
        const j = y * rw + x;
        if (!keep[j]) continue;
        if (x === 0 || y === 0 || x === rw - 1 || y === rh - 1 || !near[j - 1] || !near[j + 1] || !near[j - rw] || !near[j + rw]) { seen[j] = 1; stack.push(j); }
      }
      while (stack.length) {
        const j = stack.pop(), x = j % rw, y = (j - x) / rw;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= rw || ny >= rh) continue;
          const q = ny * rw + nx;
          if (keep[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
        }
      }
      for (let j = 0; j < rw * rh; j++) if (keep[j] && !seen[j]) { const x = j % rw, y = (j - x) / rw; m[(y0 + y) * W + x0 + x] = 1; }
      boxes.push([x0, y0, x1, y1, bl, paper]);
    }
    for (let y = 0; y < H; y++) {
      let x = 0;
      while (x < W) {
        if (!m[y * W + x]) { x++; continue; }
        let e = x; while (e < W && m[y * W + e]) e++;
        // Farbe links und rechts der Lücke (Mittel aus bis zu 3 Pixeln, gegen Bildrauschen)
        const side = (from, step) => {
          const c = [0, 0, 0]; let n = 0;
          for (let k = from; k >= 0 && k < W && n < 3 && !m[y * W + k]; k += step, n++) { const i = (y * W + k) * 4; c[0] += d[i]; c[1] += d[i + 1]; c[2] += d[i + 2]; }
          return n ? c.map((v) => v / n) : null;
        };
        let a = side(x - 1, -1), b = side(e, 1);
        if (!a) a = b; if (!b) b = a;
        const len = e - x, lm = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
        // lange Lücke mit dunklem Nachbarn: mit dem hellen Untergrund füllen (sonst verschmiert Gedrucktes daneben)
        if (a && len > 12 && Math.abs(lm(a) - lm(b)) > 30) { if (lm(a) > lm(b)) b = a; else a = b; }
        for (let k = x; k < e; k++) {
          const i = (y * W + k) * 4, t = (k - x + 1) / (len + 1);
          for (let c = 0; c < 3; c++) d[i + c] = a ? Math.round(a[c] * (1 - t) + b[c] * t) : 255;
        }
        x = e;
      }
    }
    // was an Stelle der Schrift fast wie Papier aussieht, bekommt genau die Papierfarbe (keine blassen Reste);
    // auf weißem (digitalem) Papier wird auch das leise JPEG-Rauschen daneben weiß
    for (const [x0, y0, x1, y1, bl, paper] of boxes) {
      const white = Math.min(...paper) >= 248;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const k = y * W + x, i = k * 4, lo = Math.min(d[i], d[i + 1], d[i + 2]), ch = Math.max(d[i], d[i + 1], d[i + 2]) - lo;
        if (m[k] ? lum(i) > bl - 34 : white && lo > 232 && ch < 14) { d[i] = paper[0]; d[i + 1] = paper[1]; d[i + 2] = paper[2]; }
      }
    }
  }
  // Bild der Seite ohne die blaue Schrift der Felder (rects in Punkt: [x, y, w, h, Rand um die Schrift])
  function cleanPixels(px, p, rectsPt) {
    const { g, img } = px, sc = img.width / p.w;
    eraseBlue(img, rectsPt.map((r) => [r[0] * sc, r[1] * sc, (r[0] + r[2]) * sc, (r[1] + r[3]) * sc, r[4] > 0 ? r[4] * sc : 6]));
    g.putImageData(img, 0, 0);
    const out = g.canvas.toDataURL('image/jpeg', PAGE_Q);
    freeCanvas(g.canvas);
    return out;
  }
  const cleanedImg = async (src, p, rectsPt) => cleanPixels(await pixelsOf(src), p, rectsPt);
  // Blatt mit blauer Schrift -> Felder; die Seiten bekommen das Bild ohne Blau (das Original bleibt in p.orig)
  async function readBlue(sh, onProgress) {
    const fields = [];
    let worker = null;
    try {
      for (let pi = 0; pi < sh.pages.length; pi++) {
        const p = sh.pages[pi];
        const prog = (f) => { if (onProgress) onProgress((pi + f) / sh.pages.length); };
        prog(0);
        // verlustfreies Bild (PDF, Foto), sonst das JPEG
        const src = p.src || p.img;
        const px = await pixelsOf(src), { img } = px;
        try {
          const found = findBlue(img);
          if (!found.blocks.length) continue;
          const sc = img.width / p.w, k = 1 / sc;
          if (!blueTextFromPdf(found, p.txt, img, sc)) {
            if (!worker) {
              await loadScript(TESS, 'Tesseract');
              worker = await root.Tesseract.createWorker('deu', 1, { logger: (m) => { if (m && m.status === 'recognizing text') prog(0.1 + 0.85 * (m.progress || 0)); } });
            }
            await blueTextFromOcr(found, img, worker);
          }
          const rects = [];
          for (const B of found.blocks) {
            const text = blockText(B);
            if (!text) continue;
            const pad = B.cap * 0.45;
            const x = B.x0 - 2, y = B.y0 - pad, l0 = B.lines[0];
            const bottom = B.y1 + pad * 0.6 + B.extra * B.pitch;
            const f = { p: pi, x: x * k, y: y * k, w: (B.xr - x) * k, h: (bottom - y) * k, text, kind: B.pitch ? 'line' : 'box', size: B.cap * 1.05 * k, base: (l0.base - y) * k };
            if (B.pitch) f.pitch = B.pitch * k;
            // was vom Blatt weg muss: die blaue Schrift und ein Rand R um sie herum (blasse Reste), alles in Punkt
            const R = Math.max(4, Math.min(18, Math.round(B.cap * 0.45))), mg = R + 3;
            f.blue = [(B.x0 - mg) * k, (B.y0 - mg) * k, (B.x1 - B.x0 + 2 * mg) * k, (B.y1 - B.y0 + 2 * mg) * k, R * k];
            fields.push(f);
            rects.push(f.blue);
          }
          if (rects.length) {
            // Original fürs Zurückholen (Feld gelöscht): verlustfrei, solange es nicht zu groß wird
            p.orig = src.length < 4e6 ? src : px.cv.toDataURL('image/jpeg', 0.95);
            p.img = cleanPixels(px, p, rects);
          }
        } finally { freeCanvas(px.cv); }
        prog(1);
      }
    } finally {
      if (worker) worker.terminate();
      for (const p of sh.pages) { delete p.txt; delete p.src; }
    }
    return fields;
  }

  const saveSheetNow = () => idb.set('sheet', SHEET).catch(() => toast('Blatt konnte auf dem Gerät nicht gespeichert werden'));
  let sheetTimer = 0;
  const saveSheet = () => { clearTimeout(sheetTimer); sheetTimer = setTimeout(saveSheetNow, 400); };
  function sheetDoc(L, sheet) {
    return { title: sheet.title || 'Arbeitsblatt', size: L.size, paper: L.paper, pages: L.pages.map((p, k) => {
      const sp = sheet.pages[k];
      return { size: p.size, bg: { jpeg: bytesOfDataUrl(sp.img), w: sp.px, h: sp.py }, strokes: p.strokes.map((s) => ({ cmds: X.smoothCmds(s.pts), width: s.width, rgba: s.rgba, hl: !!s.hl })) };
    }) };
  }

  // Datei wählen und als Blatt öffnen
  function openSheet(btn) {
    pickFile('', async (file) => {
      if (btn) { btn.disabled = true; btn.classList.add('busy'); }
      let wait = null;
      try {
        const sh = await readSheetFile(file, null);
        let blue = 0;
        if (!sh.fields.length) {
          // von einer KI blau ausgefüllt? Dann die blaue Schrift in Felder verwandeln
          const bar = el('i');
          wait = el('div', { class: 'menu-ov show hw-ov' }, el('div', { class: 'hw-sheet', role: 'status' },
            el('p', { class: 'small', text: 'Blaue Schrift wird gesucht und gelesen …' }), el('span', { class: 'hw-bar' }, bar)));
          document.body.appendChild(wait);
          try {
            sh.fields = await readBlue(sh, (f) => { bar.style.width = Math.round(f * 100) + '%'; });
            blue = sh.fields.length;
          } catch (e) {
            console.error(e);
            toast(navigator.onLine === false ? 'Zum Lesen der blauen Schrift braucht die App einmal Internet' : 'Blaue Schrift konnte nicht gelesen werden');
          }
        }
        SHEET = sh;
        await saveSheetNow();
        if (blue) toast(blue + (blue === 1 ? ' blaue Antwort' : ' blaue Antworten') + ' in deiner Handschrift – bitte kurz prüfen');
        else if (!wait || sh.fields.length) toast(sh.fields.length ? 'Blatt geöffnet: ' + sh.fields.length + (sh.fields.length === 1 ? ' Antwort' : ' Antworten') : 'Blatt geöffnet – tippe auf „+ Feld“');
        else toast('Keine blaue Schrift gefunden – tippe auf „+ Feld“');
        sheetEditor();
      } catch (e) {
        const known = e && (e.message === 'Dateityp' || e.message === 'kein Blatt' || e instanceof SyntaxError);
        if (!known) console.error(e);
        toast(e && e.message === 'Dateityp' ? 'Bitte ein PDF, ein Foto oder eine Arbeitsblatt-Datei wählen'
          : e && e.message === 'kein Blatt' || e instanceof SyntaxError ? 'Diese Datei ist kein Arbeitsblatt'
            : navigator.onLine === false ? 'Für PDFs braucht die App einmal Internet' : 'Datei konnte nicht geöffnet werden');
      } finally { if (wait) wait.remove(); if (btn) { btn.disabled = false; btn.classList.remove('busy'); } }
    });
  }
  // Auftrag für die KI in die Zwischenablage
  function copyPrompt() {
    const done = () => toast('Auftrag kopiert – jetzt bei der KI einfügen');
    const fallback = () => {
      const ta = el('textarea', { style: { position: 'fixed', top: '-1000px' } });
      ta.value = KI_PROMPT; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      if (ok) done(); else toast('Kopieren ging nicht – bitte den Text oben markieren');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(KI_PROMPT).then(done, fallback); else fallback();
  }
  function kiCard() {
    return el('details', { class: 'card hw-ki' },
      el('summary', {}, el('b', { text: 'Von einer KI ausfüllen lassen' }), el('span', { class: 'small muted', text: 'Blaue Schrift wird zu deiner Handschrift' })),
      el('ol', { class: 'hw-ki-steps' },
        el('li', {}, el('span', { text: 'Schick das Arbeitsblatt (PDF oder Foto) an eine KI, zusammen mit diesem Auftrag:' }),
          el('blockquote', { class: 'hw-ki-prompt small', text: KI_PROMPT }),
          el('button', { class: 'btn ghost', type: 'button', onclick: copyPrompt }, 'Auftrag kopieren')),
        el('li', { text: 'Das ausgefüllte Blatt (PDF oder Bild) hier öffnen. Die blaue Schrift verschwindet vom Blatt und steht in deiner Handschrift da – alles andere bleibt genau, wie es war.' }),
        el('li', { text: 'Kurz prüfen, dann „Für GoodNotes speichern“.' })));
  }
  async function viewSheet() {
    loadFont();
    if (!doneCount()) return viewIntro();
    const hash = location.hash;
    if (!SHEET) { try { SHEET = (await idb.get('sheet')) || null; } catch (e) { SHEET = null; } }
    if (location.hash !== hash) return;
    if (!SHEET || !SHEET.pages || !SHEET.pages.length) { SHEET = null; return sheetStart(); }
    sheetEditor();
  }
  function sheetStart() {
    const btn = el('button', { class: 'btn primary block', type: 'button', onclick: () => openSheet(btn) }, 'Datei öffnen');
    ctx.screen({ title: 'Arbeitsblatt', back: '#/schrift', color: '#2F6FDE', cls: 'hw-page-main' },
      el('section', { class: 'card hw-intro' },
        el('div', { class: 'hw-intro-ic' }, icon('cards')),
        el('h2', { text: 'Arbeitsblatt ausfüllen' }),
        el('p', { text: 'Öffne ein Arbeitsblatt als PDF oder Foto. Du tippst die Antworten ein, und sie stehen in deiner Handschrift auf dem Blatt – in Lücken, Kästchen und Tabellen.' }),
        el('p', { class: 'small muted', text: 'Hast du eine fertige Arbeitsblatt-Datei (.json) mit Antworten, öffne einfach diese.' }),
        btn),
      kiCard());
  }

  function sheetEditor() {
    const opts = loadOpts();
    const sh = SHEET;
    let L = null, sel = -1, adding = false, show = true, timer = 0;
    const pageEls = sh.pages.map((p, pi) => {
      const ink = el('div', { class: 'hw-bl-ink' });
      const boxes = el('div', { class: 'hw-bl-boxes' });
      const bg = el('img', { class: 'hw-bl-bg', src: p.img, alt: '', draggable: 'false' });
      const wrap = el('div', { class: 'hw-bl-page', style: { aspectRatio: p.w + ' / ' + p.h }, 'aria-label': 'Seite ' + (pi + 1) }, bg, ink, boxes);
      // Tippen ins Blatt: neues Feld (wenn „+ Feld“ an ist), sonst Auswahl aufheben
      boxes.addEventListener('click', (e) => {
        if (e.target !== boxes) return;
        if (!adding) { if (sel >= 0) select(-1); return; }
        const r = boxes.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width * p.w, y = (e.clientY - r.top) / r.height * p.h;
        const h = 22, w = Math.max(40, Math.min(p.w * 0.36, p.w - x - 6));
        sh.fields.push({ p: pi, x: Math.max(0, Math.min(p.w - w, x - 4)), y: Math.max(0, Math.min(p.h - h, y - h / 2)), w, h, text: '', kind: 'box' });
        setAdding(false);
        sel = sh.fields.length - 1;
        saveSheet(); renderList(); refresh(); focusEdit();
      });
      return { wrap, ink, boxes, bg };
    });
    const list = el('div', { class: 'hw-bl-list' });
    const warn = el('div', { class: 'hw-warn', hidden: true });
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const boxStyle = (b, f) => { const p = sh.pages[f.p]; Object.assign(b.style, { left: f.x / p.w * 100 + '%', top: f.y / p.h * 100 + '%', width: f.w / p.w * 100 + '%', height: f.h / p.h * 100 + '%' }); };

    function renderBoxes() {
      pageEls.forEach((pe) => { pe.boxes.querySelectorAll('.hw-fbox').forEach((n) => n.remove()); pe.boxes.classList.toggle('adding', adding); });
      sh.fields.forEach((f, i) => {
        const pe = pageEls[f.p];
        if (!pe) return;
        const cls = 'hw-fbox' + (i === sel ? ' sel' : '') + (show || i === sel ? ' show' : '') + (!String(f.text).trim() ? ' empty' : '') + (L && L.over.includes(i) ? ' over' : '');
        const b = el('div', { class: cls, 'data-i': i }, el('span', { class: 'hw-fnum', text: String(i + 1) }), i === sel ? el('span', { class: 'hw-fsize', 'aria-label': 'Größe ändern' }) : null);
        boxStyle(b, f);
        pe.boxes.insertBefore(b, edit.parentNode === pe.boxes ? edit : null);
        dragify(b, i);
      });
      placeEditor();
    }
    // kleiner Editor direkt unter (oder über) dem gewählten Feld: Antwort tippen, ohne zur Liste zu springen
    const editTa = el('textarea', { class: 'hw-fedit-ta', rows: 1, spellcheck: 'true', 'aria-label': 'Antwort' });
    const edit = el('div', { class: 'hw-fedit', hidden: true },
      editTa,
      el('div', { class: 'hw-fedit-btns' },
        el('button', { class: 'btn ghost hw-fedit-del', type: 'button', onclick: () => removeField(sel) }, 'Löschen'),
        el('button', { class: 'btn primary hw-fedit-ok', type: 'button', onclick: () => { editTa.blur(); select(-1); } }, 'Fertig')));
    edit.addEventListener('click', (e) => e.stopPropagation());
    editTa.addEventListener('input', () => {
      const f = sh.fields[sel];
      if (!f) return;
      f.text = editTa.value;
      grow(editTa);
      const row = list.querySelector('.hw-bl-row[data-i="' + sel + '"] textarea');
      if (row) { row.value = f.text; grow(row); }
      saveSheet(); schedule();
    });
    function placeEditor() {
      const f = sh.fields[sel];
      if (!f || adding) { edit.hidden = true; return; }
      const pe = pageEls[f.p], p = sh.pages[f.p];
      if (edit.parentNode !== pe.boxes) pe.boxes.appendChild(edit);
      edit.hidden = false;
      if (document.activeElement !== editTa) { editTa.value = f.text; grow(editTa); }
      const below = (f.y + f.h) / p.h < 0.78;
      const pw = pe.wrap.clientWidth || 300, ew = Math.min(330, pw - 8);
      Object.assign(edit.style, { width: ew + 'px', left: clamp(f.x / p.w * pw, 4, pw - ew - 4) + 'px', top: below ? (f.y + f.h) / p.h * 100 + '%' : '', bottom: below ? '' : (1 - f.y / p.h) * 100 + '%' });
      edit.classList.toggle('above', !below);
    }
    function removeField(i) {
      const f = sh.fields[i];
      if (!f) return;
      sh.fields.splice(i, 1);
      sel = sel === i ? -1 : sel > i ? sel - 1 : sel;
      saveSheet(); renderList(); refresh();
      // Feld aus blauer Schrift gelöscht: die blaue Schrift kommt wieder aufs Blatt
      const p = sh.pages[f.p];
      if (f.blue && p && p.orig) {
        const rects = sh.fields.filter((g) => g.p === f.p && g.blue).map((g) => g.blue);
        cleanedImg(p.orig, p, rects).then((img) => { p.img = img; pageEls[f.p].bg.src = img; saveSheet(); }).catch((e) => console.error(e));
      }
    }
    // ausgewähltes Feld verschieben, an der Ecke größer/kleiner ziehen
    function dragify(b, i) {
      let st = null, moved = false;
      b.addEventListener('pointerdown', (e) => {
        if (i !== sel || adding || e.button > 0) return;
        e.preventDefault(); e.stopPropagation();
        const f = sh.fields[i], p = sh.pages[f.p], r = pageEls[f.p].wrap.getBoundingClientRect();
        st = { id: e.pointerId, x: e.clientX, y: e.clientY, f0: Object.assign({}, f), k: p.w / r.width, resize: e.target.classList.contains('hw-fsize'), p };
        moved = false;
        try { b.setPointerCapture(e.pointerId); } catch (err) { /* egal */ }
      });
      b.addEventListener('pointermove', (e) => {
        if (!st || e.pointerId !== st.id) return;
        const dx = (e.clientX - st.x) * st.k, dy = (e.clientY - st.y) * st.k, f = sh.fields[i];
        if (Math.abs(dx) + Math.abs(dy) > 1.5) moved = true;
        if (st.resize) { f.w = clamp(st.f0.w + dx, 10, st.p.w - f.x); f.h = clamp(st.f0.h + dy, 8, st.p.h - f.y); } else { f.x = clamp(st.f0.x + dx, 0, st.p.w - f.w); f.y = clamp(st.f0.y + dy, 0, st.p.h - f.h); }
        boxStyle(b, f);
        placeEditor();
      });
      const end = (e) => { if (!st || e.pointerId !== st.id) return; st = null; if (moved) { saveSheet(); refresh(); } };
      b.addEventListener('pointerup', end);
      b.addEventListener('pointercancel', end);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (adding) return;
        if (moved) { moved = false; return; }
        if (sel !== i) select(i); else focusEdit();
      });
    }
    function select(i) {
      sel = i;
      renderBoxes();
      list.querySelectorAll('.hw-bl-row').forEach((r) => r.classList.toggle('sel', +r.dataset.i === i));
    }
    function focusEdit() { if (!edit.hidden) { editTa.focus({ preventScroll: true }); edit.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }
    function focusRow(i) {
      const ta = list.querySelector('.hw-bl-row[data-i="' + i + '"] textarea');
      if (ta) { ta.focus({ preventScroll: true }); ta.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    }
    const grow = (ta) => { ta.style.height = 'auto'; ta.style.height = Math.max(44, ta.scrollHeight + 2) + 'px'; };
    function renderList() {
      list.innerHTML = '';
      if (!sh.fields.length) list.appendChild(el('p', { class: 'small muted', text: 'Noch keine Felder. Tippe auf „+ Feld“ und dann auf die Stelle im Blatt, wo die Antwort hin soll.' }));
      sh.fields.forEach((f, i) => {
        const ta = el('textarea', { class: 'hw-bl-text', rows: 1, spellcheck: 'true', placeholder: 'Antwort ' + (i + 1), 'aria-label': 'Antwort ' + (i + 1) });
        ta.value = f.text;
        ta.addEventListener('input', () => { f.text = ta.value; grow(ta); if (sel === i) { editTa.value = f.text; grow(editTa); } saveSheet(); schedule(); });
        ta.addEventListener('focus', () => { if (sel !== i) select(i); });
        const del = el('button', { class: 'icon-btn hw-bl-del', type: 'button', 'aria-label': 'Feld ' + (i + 1) + ' löschen', onclick: () => removeField(i) }, icon('close'));
        list.appendChild(el('div', { class: 'hw-bl-row' + (i === sel ? ' sel' : ''), 'data-i': i }, el('span', { class: 'hw-fnum', text: String(i + 1) }), ta, del));
      });
      requestAnimationFrame(() => list.querySelectorAll('textarea').forEach(grow));
    }
    function refresh() {
      timer = 0;
      L = layoutSheet(sh, opts);
      L.pages.forEach((pg, k) => { pageEls[k].ink.innerHTML = pageSvg(pg, L, 0, true); });
      renderBoxes();
      const miss = [...L.missing];
      warn.innerHTML = '';
      const parts = [];
      if (miss.length) {
        const first = CHARS.indexOf(miss.find((c) => CHARS.includes(c)));
        parts.push(el('span', {}, el('b', { text: 'Noch nicht geschrieben: ' }), miss.slice(0, 12).join('  ')), first >= 0 ? el('a', { class: 'link-sm', href: '#/schrift/lernen/' + first }, 'Jetzt schreiben') : null);
      }
      if (L.over.length) parts.push(el('span', {}, el('b', { text: 'Zu wenig Platz: ' }), 'Feld ' + L.over.map((i) => i + 1).join(', ') + ' – Feld antippen und an der Ecke größer ziehen.'));
      warn.hidden = !parts.length;
      if (parts.length) warn.append(...[icon('alert')].concat(parts).filter(Boolean));
      exportBtns.forEach((b) => { b.disabled = !sh.fields.some((f) => String(f.text).trim()); });
    }
    const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(refresh, 250); };
    const addBtn = el('button', { class: 'hw-tool t-add', type: 'button', onclick: () => setAdding(!adding) }, '+ Feld');
    function setAdding(on) {
      adding = on;
      addBtn.classList.toggle('on', on);
      if (on) { sel = -1; editTa.blur(); toast('Tippe auf die Stelle im Blatt, wo die Antwort hin soll'); }
      renderBoxes();
    }
    const showBtn = el('button', { class: 'hw-tool t-show on', type: 'button', onclick: () => { show = !show; showBtn.classList.toggle('on', show); renderBoxes(); } }, 'Felder zeigen');
    const fileBtn = el('button', { class: 'hw-tool', type: 'button', onclick: () => openSheet(fileBtn) }, 'Anderes Blatt');

    const busy = (btn, on) => { btn.disabled = on; btn.classList.toggle('busy', on); };
    const gnBtn = el('button', { class: 'btn primary block', type: 'button', onclick: async () => {
      if (!L) refresh();
      busy(gnBtn, true);
      try {
        const doc = sheetDoc(L, sh);
        const thumb = await thumbnail(L.pages[0], L, sh.pages[0].img);
        const bytes = await X.toGoodnotes(doc, thumb);
        readySheet(new File([bytes], fileBase(doc.title) + '.goodnotes', { type: 'application/octet-stream' }), 'gn');
      } catch (e) { console.error(e); toast('Datei konnte nicht erstellt werden'); } finally { busy(gnBtn, false); }
    } }, icon('book'), 'Für GoodNotes speichern');
    const pdfBtn = el('button', { class: 'btn ghost block', type: 'button', onclick: async () => {
      if (!L) refresh();
      busy(pdfBtn, true);
      try {
        const doc = sheetDoc(L, sh);
        readySheet(new File([await X.toPdf(doc)], fileBase(doc.title) + '.pdf', { type: 'application/pdf' }), 'pdf');
      } catch (e) { console.error(e); toast('PDF konnte nicht erstellt werden'); } finally { busy(pdfBtn, false); }
    } }, 'Als PDF speichern');
    const exportBtns = [gnBtn, pdfBtn];

    ctx.screen({ title: 'Arbeitsblatt', sub: sh.title || 'Arbeitsblatt', back: '#/schrift', color: '#2F6FDE', cls: 'hw-page-main' },
      el('section', { class: 'card hw-bl-head' },
        el('div', { class: 'hw-tools' }, addBtn, showBtn, fileBtn),
        el('p', { class: 'small muted', text: 'Feld antippen: Antwort ändern, Feld verschieben oder an der Ecke unten rechts größer ziehen.' + (sh.fields.some((f) => f.blue) ? ' Löschst du ein Feld aus blauer Schrift, steht die blaue Schrift wieder auf dem Blatt.' : '') })),
      warn,
      el('div', { class: 'hw-bl-pages' }, pageEls.map((pe) => pe.wrap)),
      el('section', { class: 'card hw-bl-answers' }, el('h2', { class: 'hw-h', text: 'Antworten' }), list),
      optCard(SEGS.filter(([k]) => k !== 'paper' && k !== 'gap'), opts, refresh),
      el('section', { class: 'card hw-export' }, gnBtn, pdfBtn,
        el('p', { class: 'small muted', text: 'Das Blatt ist in GoodNotes der Hintergrund, deine Antworten sind echte Stiftstriche.' })),
      kiCard());
    renderList();
    refresh();
  }

  // =====================================================================
  // Navigation
  // =====================================================================
  function route(parts) {
    const [a, b] = parts;
    if (a === 'lernen') return viewLearn(b === undefined ? Math.max(0, CHARS.findIndex((c) => !rawSamples(c).length)) : +b);
    if (a === 'zeichen') return viewChars();
    if (a === 'blatt') return viewSheet();
    return viewMain();
  }
  function init(c) { ctx = c; }

  root.Hand = {
    init, route, CHARS, GROUPS,
    // für Tests
    _debug: {
      layout: (text, o) => layout(text, Object.assign({}, OPT_DEF, o || {})),
      setFont: (g) => { FONT = { v: 1, g }; cache.clear(); saveFont(); },
      font: () => loadFont(),
      toSample, sampleToBox, parseInline, cleanOcr, GUIDE, drawGuide, G, densify,
      goodnotes: async (text, o) => { const L = layout(text, Object.assign({}, OPT_DEF, o || {})); const thumb = await thumbnail(L.pages[0], L); return X.toGoodnotes(docOf(L, titleOf(text)), thumb); },
      pdf: async (text, o) => { const L = layout(text, Object.assign({}, OPT_DEF, o || {})); return X.toPdf(docOf(L, titleOf(text))); },
      parseTable, findTables: (cv) => findTables(cv).tables.map((T) => ({ rows: T.rows.length - 1, cols: T.cols.length - 1, top: T.top })),
      sheetLayout: (sh, o) => layoutSheet(sh, Object.assign({}, OPT_DEF, o || {})),
      openSheetFile: async (file) => { SHEET = await readSheetFile(file, null); await saveSheetNow(); return SHEET; },
      sheet: () => SHEET,
      findBlue, readBlue, KI_PROMPT,
      sheetGoodnotes: async (o) => { const L = layoutSheet(SHEET, Object.assign({}, OPT_DEF, o || {})); return X.toGoodnotes(sheetDoc(L, SHEET), await thumbnail(L.pages[0], L, SHEET.pages[0].img)); },
      sheetPdf: async (o) => { const L = layoutSheet(SHEET, Object.assign({}, OPT_DEF, o || {})); return X.toPdf(sheetDoc(L, SHEET)); },
    },
  };
})(window);
