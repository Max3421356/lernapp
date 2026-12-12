/* Lernapp – Mathe-Eingaben prüfen: Zahlen, Lösungsmengen, Punkte und Funktionsterme werden nachgerechnet,
   nicht als Text verglichen. 2(x-3)²+1, 2*(x−3)^2+1 und 2x²-12x+19 sind also gleich viel wert –
   außer die Aufgabe verlangt eine bestimmte Form (Scheitelpunkt-, Nullstellen- oder Hauptform). */
const MathCheck = (() => {
  const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
  const SUB = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };

  // Schreibweisen vereinheitlichen (ohne „f(x) =“ vorne)
  function clean(s) {
    let t = String(s == null ? '' : s).trim();
    t = t.replace(/[−–—]/g, '-').replace(/[·•×⋅∙]/g, '*').replace(/÷/g, '/').replace(/\s+/g, ' ');
    t = t.replace(/[₀-₉]/g, (c) => SUB[c]);
    t = t.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => '^' + [...m].map((c) => SUP[c]).join(''));
    t = t.replace(/X/g, 'x');
    t = t.replace(/^\s*[a-zA-Z]\s*(\(\s*x\s*\))?\s*=\s*/, '');   // f(x) = …, y = …
    return t.trim();
  }

  // ---------- Termparser: + - * / ^, Klammern, Malpunkt darf fehlen (2x, 3(x-1), (x-1)(x+2), x2 = x²)
  function tokens(src) {
    const out = [];
    let i = 0;
    const s = src;
    while (i < s.length) {
      const c = s[i];
      if (c === ' ') { i++; continue; }
      const m = /^(\d+(?:[.,]\d+)?|[.,]\d+)/.exec(s.slice(i));
      if (m) { out.push({ k: 'n', v: parseFloat(m[1].replace(',', '.')) }); i += m[1].length; continue; }
      if (c === 'x') {
        out.push({ k: 'x' });
        i++;
        // x2 / x3 direkt dahinter = Hochzahl (auf dem Handy ohne ²)
        const e = /^\d/.exec(s.slice(i));
        if (e) { out.push({ k: 'op', v: '^' }); out.push({ k: 'n', v: parseInt(s[i], 10) }); i++; }
        continue;
      }
      if (c === '√') { out.push({ k: 'op', v: '√' }); i++; continue; }
      if (/^wurzel/i.test(s.slice(i))) { out.push({ k: 'op', v: '√' }); i += 6; continue; }
      if ('+-*/^()'.includes(c)) { out.push({ k: c === '(' || c === ')' ? c : 'op', v: c }); i++; continue; }
      if (c === ':') { out.push({ k: 'op', v: '/' }); i++; continue; }
      throw new Error('Zeichen ' + c);
    }
    return out;
  }
  function parse(src) {
    const tk = tokens(src);
    let p = 0;
    const peek = () => tk[p];
    const isOp = (v) => peek() && peek().k === 'op' && peek().v === v;
    function expr() {
      let n = term();
      while (isOp('+') || isOp('-')) { const op = tk[p++].v; n = { k: 'bin', op, l: n, r: term() }; }
      return n;
    }
    // Faktoren hintereinander ohne * werden multipliziert
    function startsFactor(t) { return t && (t.k === 'n' || t.k === 'x' || t.k === '(' || (t.k === 'op' && t.v === '√')); }
    function term() {
      let n = unary();
      for (;;) {
        if (isOp('*') || isOp('/')) { const op = tk[p++].v; n = { k: 'bin', op, l: n, r: unary() }; }
        else if (startsFactor(peek())) n = { k: 'bin', op: '*', l: n, r: isOp('√') ? (p++, { k: 'sqrt', e: power() }) : power() };
        else break;
      }
      return n;
    }
    function unary() {
      if (isOp('-')) { p++; return { k: 'neg', e: unary() }; }
      if (isOp('+')) { p++; return unary(); }
      if (isOp('√')) { p++; return { k: 'sqrt', e: power() }; }
      return power();
    }
    function power() {
      const b = atom();
      if (isOp('^')) { p++; const e = isOp('-') ? (p++, { k: 'neg', e: atom() }) : atom(); return { k: 'pow', b, e }; }
      return b;
    }
    function atom() {
      const t = tk[p++];
      if (!t) throw new Error('Ende');
      if (t.k === 'n') return { k: 'n', v: t.v };
      if (t.k === 'x') return { k: 'x' };
      if (t.k === '(') { const e = expr(); if (!peek() || peek().k !== ')') throw new Error('Klammer'); p++; return e; }
      throw new Error('Zeichen ' + (t.v || t.k));
    }
    const r = expr();
    if (p !== tk.length) throw new Error('Rest');
    return r;
  }
  function ev(n, x) {
    switch (n.k) {
      case 'n': return n.v;
      case 'x': return x;
      case 'neg': return -ev(n.e, x);
      case 'sqrt': return Math.sqrt(ev(n.e, x));
      case 'pow': return Math.pow(ev(n.b, x), ev(n.e, x));
      case 'bin': {
        const a = ev(n.l, x), b = ev(n.r, x);
        return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : a / b;
      }
    }
    return NaN;
  }
  const hasX = (n) => n.k === 'x' || (n.e && hasX(n.e)) || (n.b && hasX(n.b)) || (n.l && hasX(n.l)) || (n.r && hasX(n.r));
  function fn(s) {
    try { const a = parse(clean(s)); return { ast: a, f: (x) => ev(a, x) }; } catch (e) { return null; }
  }
  // eine Zahl ohne x: 2,5  -3  1/4  -0,25
  function num(s, big) {
    let t = clean(s).replace(/^[a-z]\s*_?\d*\s*=\s*/, '').replace(/\s*(m|cm|GE|ME|€|Euro|Stück|%|Prozent)\.?\s*$/i, '');
    // Tausenderpunkte (2.160.000 oder 3.466,80); mit ex.big auch 18.800 – sonst bleibt 2.625 ein Dezimalpunkt (Mathe)
    if (/^-?\d{1,3}(\.\d{3}){2,}(,\d+)?$/.test(t) || /^-?\d{1,3}(\.\d{3})+,\d+$/.test(t) || (big && /^-?\d{1,3}(\.\d{3})+$/.test(t))) t = t.replace(/\./g, '');
    if (!t) return null;
    try { const a = parse(t); if (hasX(a)) return null; const v = ev(a, 0); return Number.isFinite(v) ? v : null; } catch (e) { return null; }
  }
  const close = (a, b, tol) => Math.abs(a - b) <= (tol == null ? 1e-6 : tol) + 1e-9 * Math.max(1, Math.abs(b));

  // ---------- Lösungsmengen: „4; -2“, „x1 = 4, x2 = -2“, „4 und -2“, „keine“
  function list(s) {
    let t = clean(s).toLowerCase();
    if (/kein|leer|∅|\{\s*\}/.test(t)) return [];
    t = t.replace(/x\s*_?\s*\d+\s*=/g, ';').replace(/x\s*=/g, ';').replace(/\b(und|oder)\b/g, ';').replace(/,\s+/g, ';').replace(/[{}]/g, ' ');
    const parts = t.split(';').map((x) => x.trim()).filter(Boolean);
    const vals = [];
    for (const x of parts) {
      // ±√3 oder +-2 → beide Lösungen
      const pm = /^(±|\+\s*-|-\s*\+)\s*(.+)$/.exec(x);
      const v = num(pm ? pm[2] : x);
      if (v === null) return null;
      vals.push(v);
      if (pm) vals.push(-v);
    }
    return vals;
  }
  const uniq = (vals, tol) => vals.filter((v, i) => vals.findIndex((w) => close(w, v, tol)) === i);
  function sameSet(a, b, tol) {
    const A = uniq(a, tol), B = uniq(b, tol);
    return A.length === B.length && A.every((v) => B.some((w) => close(v, w, tol)));
  }

  // ---------- Punkte: „(4|16)“, „(4 | 16); (-2|-2)“, „4|16“
  function points(s) {
    const t = clean(s);
    if (/kein/i.test(t)) return [];
    let groups = [...t.matchAll(/\(([^()]*)\)/g)].map((m) => m[1]);
    if (!groups.length) groups = [t.replace(/^[A-Za-z]\d*\s*/, '')];
    const out = [];
    for (const g of groups) {
      const xy = g.split(/\s*[|;/]\s*|\s+,\s*|,\s+/).filter((x) => x.trim() !== '');
      if (xy.length !== 2) return null;
      const a = num(xy[0]), b = num(xy[1]);
      if (a === null || b === null) return null;
      out.push([a, b]);
    }
    return out;
  }
  function samePoints(a, b, tol) {
    return a.length === b.length && a.every((p) => b.some((q) => close(p[0], q[0], tol) && close(p[1], q[1], tol)));
  }

  // ---------- Terme: an mehreren Stellen gleich?
  const XS = [-3.7, -2.15, -1.3, -0.45, 0.4, 1.15, 1.9, 2.6, 3.35, 5.3];
  function sameFn(a, b) {
    let n = 0;
    for (const x of XS) {
      const u = a.f(x), v = b.f(x);
      if (!Number.isFinite(v)) continue;
      if (!Number.isFinite(u) || Math.abs(u - v) > 1e-6 * Math.max(1, Math.abs(v))) return false;
      n++;
    }
    return n >= 5;
  }
  // Form eines Terms: 'hf' (nur ax^n-Summanden), 'sp' (a(x−d)² + e), 'nf' (Produkt aus a, x und (x − c))
  function summands(n, sign, out) {
    if (n.k === 'bin' && (n.op === '+' || n.op === '-')) { summands(n.l, sign, out); summands(n.r, n.op === '-' ? -sign : sign, out); }
    else if (n.k === 'neg') summands(n.e, -sign, out);
    else out.push(n);
    return out;
  }
  function factors(n, out) {
    if (n.k === 'bin' && n.op === '*') { factors(n.l, out); factors(n.r, out); }
    else if (n.k === 'neg') factors(n.e, out);
    else out.push(n);
    return out;
  }
  const isConst = (n) => !hasX(n);
  // x oder x ± c
  function isShift(n) {
    if (n.k === 'x') return true;
    if (n.k === 'bin' && (n.op === '+' || n.op === '-')) return (n.l.k === 'x' && isConst(n.r)) || (n.op === '+' && n.r.k === 'x' && isConst(n.l));
    return false;
  }
  const isMono = (n) => factors(n, []).every((f) => isConst(f) || f.k === 'x' || (f.k === 'pow' && f.b.k === 'x' && isConst(f.e)));
  function formOf(s) {
    let a;
    try { a = parse(clean(s)); } catch (e) { return null; }
    const ss = summands(a, 1, []);
    const forms = new Set();
    if (ss.every(isMono)) forms.add('hf');
    const withX = ss.filter(hasX);
    if (withX.length === 1) {
      const fs = factors(withX[0], []);
      const sq = fs.filter(hasX);
      if (sq.length === 1 && sq[0].k === 'pow' && isShift(sq[0].b) && !hasX(sq[0].e) && ev(sq[0].e, 0) === 2) forms.add('sp');
      if (sq.length === 1 && sq[0].k === 'pow' && sq[0].b.k === 'x' && ev(sq[0].e, 0) === 2) forms.add('sp');
      if (ss.length === 1 && sq.length >= 1 && sq.every((f) => isShift(f) || (f.k === 'pow' && isShift(f.b) && isConst(f.e)))) forms.add('nf');
    }
    return forms;
  }
  const FORM_NAME = { hf: 'Hauptform a·x² + b·x + c', sp: 'Scheitelpunktform a(x − d)² + e', nf: 'Nullstellenform a(x − x₁)(x − x₂)' };

  // ---------- eine Eingabe gegen eine Lösung prüfen
  // ex.math: 'zahl' | 'menge' | 'punkt' | 'term'; ex.tol (Toleranz, z. B. 0,01 bei gerundeten Ergebnissen); ex.form ('sp'/'nf'/'hf')
  // Ergebnis: 'ok' | 'form' (richtiger Wert, falsche Form) | 'wrong' | 'invalid' (nicht lesbar)
  function judge(ex, input, answer) {
    const kind = ex.math, tol = ex.tol;
    const ans = answer == null ? (ex.answers || [])[0] : answer;
    if (kind === 'zahl') {
      const v = num(input, ex.big), w = num(ans, ex.big);
      if (v === null) return 'invalid';
      return w !== null && close(v, w, tol) ? 'ok' : 'wrong';
    }
    if (kind === 'menge') {
      const v = list(input), w = list(ans);
      if (v === null) return 'invalid';
      return w !== null && sameSet(v, w, tol) ? 'ok' : 'wrong';
    }
    if (kind === 'punkt') {
      const v = points(input), w = points(ans);
      if (v === null) return 'invalid';
      return w !== null && samePoints(v, w, tol) ? 'ok' : 'wrong';
    }
    if (kind === 'term') {
      const v = fn(input), w = fn(ans);
      if (!v) return 'invalid';
      if (!w || !sameFn(v, w)) return 'wrong';
      if (ex.form) { const f = formOf(input); if (!f || !f.has(ex.form)) return 'form'; }
      return 'ok';
    }
    return 'wrong';
  }
  // alle richtigen Lösungen durchgehen (bestes Ergebnis zählt)
  function judgeAll(ex, input) {
    let best = 'wrong', anyValid = false;
    for (const a of ex.answers || []) {
      const r = judge(ex, input, a);
      if (r !== 'invalid') anyValid = true;
      if (r === 'ok') return 'ok';
      if (r === 'form') best = 'form';
    }
    return anyValid || best === 'form' ? best : 'invalid';
  }
  // passt die Eingabe zu einer typischen falschen Antwort?
  function knownWrong(ex, input) {
    return (ex.wrong || []).find((w) => judge(Object.assign({}, ex, { form: null }), input, w.t) === 'ok') || null;
  }
  const HELP = {
    zahl: 'Tippe eine Zahl ein, z. B. 2,5 oder -3 oder 1/4.',
    menge: 'Tippe die Zahlen mit Semikolon getrennt ein, z. B. 4; -2. Gibt es keine, tippe „keine“.',
    punkt: 'Tippe den Punkt so ein: (4|16). Mehrere Punkte mit Semikolon: (4|16); (-2|-2).',
    term: 'Tippe den Term ein, z. B. 2(x-3)²+1 oder -0,5x²+3x. Das Malzeichen darf fehlen.',
  };
  const PH = { zahl: 'Zahl eintippen', menge: 'z. B. 4; -2', punkt: 'z. B. (4|16)', term: 'Term eintippen, z. B. 2x²-3' };
  return { clean, parse, fn, num, list, points, formOf, judge, judgeAll, knownWrong, FORM_NAME, HELP, PH };
})();
if (typeof module !== 'undefined') module.exports = MathCheck;
