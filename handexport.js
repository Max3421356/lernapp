/* Lernapp – Export der Handschrift.
   .goodnotes: eine echte GoodNotes-Datei (ZIP mit Protobuf-Einträgen). Jede Linie ist ein Kugelschreiber-Strich, jede Markierung
   ein Textmarker-Strich – in GoodNotes kann man sie radieren, verschieben, umfärben. Aufbau nachgebaut nach einer echten
   GoodNotes-Datei und dem MIT-lizenzierten Projekt goodnotes-codec (Taylor Nilsen), siehe docs dort.
   PDF: dieselben Striche als Vektor-Pfade, für alle anderen Apps und zum Drucken.
   Maße in GoodNotes-Seiteneinheiten: 1 PDF-Punkt = 11/6 Einheiten, 1 mm = 5,197 Einheiten. */
(function (root) {
  'use strict';
  const te = new TextEncoder();
  const SCALE = 11 / 6;
  const MM = 72 / 25.4 * SCALE;
  const A4 = [210 * MM, 297 * MM];

  // ---------- Bytes ----------
  function concat(parts) {
    let n = 0;
    for (const p of parts) n += p.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  const bytesOf = (v) => (typeof v === 'string' ? te.encode(v) : v);

  // ---------- Protobuf (nur Schreiben) ----------
  function varint(n) {
    if (typeof n === 'number' && n >= 0 && n < 0x10000000) {
      const out = [];
      do { let b = n & 0x7F; n = Math.floor(n / 128); if (n) b |= 0x80; out.push(b); } while (n);
      return Uint8Array.from(out);
    }
    let v = BigInt(n);
    if (v < 0n) v += 1n << 64n;
    const out = [];
    do { let b = Number(v & 0x7Fn); v >>= 7n; if (v) b |= 0x80; out.push(b); } while (v);
    return Uint8Array.from(out);
  }
  class Msg {
    constructor() { this.f = []; }
    int(n, v) { this.f.push([n, 0, v]); return this; }
    f32(n, v) { this.f.push([n, 5, v]); return this; }
    f64(n, v) { this.f.push([n, 1, v]); return this; }
    bytes(n, v) { this.f.push([n, 2, v]); return this; }
    encode() {
      const parts = [];
      for (const [n, wt, v] of this.f) {
        parts.push(varint(n * 8 + wt));
        if (wt === 0) parts.push(varint(v));
        else if (wt === 5) { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v, true); parts.push(b); }
        else if (wt === 1) { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v, true); parts.push(b); }
        else { const b = v instanceof Msg ? v.encode() : bytesOf(v); parts.push(varint(b.length), b); }
      }
      return concat(parts);
    }
  }
  const delimited = (msgs) => concat(msgs.flatMap((m) => { const b = m instanceof Msg ? m.encode() : m; return [varint(b.length), b]; }));

  // ---------- Zufall und IDs ----------
  const rand32 = () => crypto.getRandomValues(new Uint32Array(1))[0];
  const rand63 = () => { const a = crypto.getRandomValues(new Uint32Array(2)); return ((BigInt(a[0] & 0x7FFFFFFF) << 32n) | BigInt(a[1])) || 1n; };
  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID().toUpperCase();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0F) | 0x40; b[8] = (b[8] & 0x3F) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return (h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20)).toUpperCase();
  }
  // Die Striche einer Seite liegen in notes/<Seiten-ID + 1> (128-Bit-Zahl)
  function uuidPlus(u, n) {
    const v = (BigInt('0x' + u.replace(/-/g, '')) + BigInt(n)) % (1n << 128n);
    const h = v.toString(16).padStart(32, '0');
    return (h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20)).toUpperCase();
  }
  // {1 Zähler, 2 Zufall}: so versioniert GoodNotes fast jeden Wert
  const stamp = (counter) => { const m = new Msg(); if (counter) m.int(1, counter); return m.int(2, rand32()); };
  function lww(value, counter) {
    const m = new Msg();
    if (typeof value === 'string') m.bytes(1, value);
    else if (value) m.int(1, value === true ? 1 : value);
    return m.bytes(2, stamp(counter));
  }
  const point = (x, y) => { const m = new Msg(); if (x) m.f32(1, x); if (y) m.f32(2, y); return m; };
  const color = (rgba) => { const m = new Msg(); rgba.forEach((c, i) => { if (c) m.f32(i + 1, c); }); return m; };

  // ---------- Strich-Geometrie ----------
  // Linienzug -> Pfad aus Quadratkurven (Mittelpunkt-Glättung), wie GoodNotes selbst speichert:
  // ['M', x, y] und ['Q', kx, ky, x, y]
  function smoothCmds(pts) {
    const n = pts.length;
    if (!n) return [];
    const out = [['M', pts[0][0], pts[0][1]]];
    if (n === 1) { out.push(['Q', pts[0][0] + 0.15, pts[0][1], pts[0][0] + 0.3, pts[0][1]]); return out; }
    if (n === 2) { const [a, b] = pts; out.push(['Q', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, b[0], b[1]]); return out; }
    for (let i = 1; i < n - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      out.push(['Q', p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
    }
    const last = out[out.length - 1], e = pts[n - 1];
    out.push(['Q', (last[3] + e[0]) / 2, (last[4] + e[1]) / 2, e[0], e[1]]);
    return out;
  }

  // 'tpl'-Körper eines Kugelschreiber-Strichs, Schema vuA(v)A(S(uu))A(S(uuuu))vA(f)
  const PSTROKE = 'vuA(v)A(S(uu))A(S(uuuu))vA(f)';
  function tplStroke(cmds, thickness) {
    const moves = cmds.filter((c) => c[0] === 'M'), quads = cmds.filter((c) => c[0] === 'Q');
    const schema = te.encode(PSTROKE + '\0');
    const bodyLen = 2 + 4 + 4 + 2 * cmds.length + 4 + 8 * moves.length + 4 + 16 * quads.length + 2 + 4;
    const total = 8 + schema.length + bodyLen;
    const out = new Uint8Array(total);
    const dv = new DataView(out.buffer);
    out.set(te.encode('tpl\0'), 0);
    dv.setUint32(4, total, true);
    out.set(schema, 8);
    let o = 8 + schema.length;
    dv.setUint16(o, 2, true); o += 2;
    dv.setFloat32(o, thickness, true); o += 4;
    dv.setUint32(o, cmds.length, true); o += 4;
    for (const c of cmds) { dv.setUint16(o, c[0] === 'M' ? 0 : 1, true); o += 2; }
    dv.setUint32(o, moves.length, true); o += 4;
    for (const c of moves) { dv.setFloat32(o, c[1], true); dv.setFloat32(o + 4, c[2], true); o += 8; }
    dv.setUint32(o, quads.length, true); o += 4;
    for (const c of quads) { for (let k = 1; k <= 4; k++) { dv.setFloat32(o, c[k], true); o += 4; } }
    dv.setUint16(o, 1, true); o += 2;
    dv.setUint32(o, 0, true); o += 4;
    return out;
  }
  // bv41-Container: LZ4-Blöcke à höchstens 32 KiB. Ein Block nur aus „Literalen“ ist gültiges LZ4 (ohne Kompression).
  function lz4Literals(raw) {
    const n = raw.length;
    if (n < 15) return concat([Uint8Array.of(n << 4), raw]);
    const rest = n - 15, ext = [];
    for (let k = 0; k < Math.floor(rest / 255); k++) ext.push(255);
    ext.push(rest % 255);
    return concat([Uint8Array.of(0xF0), Uint8Array.from(ext), raw]);
  }
  function bv41(body) {
    const parts = [];
    for (let i = 0; i < Math.max(body.length, 1); i += 32768) {
      const chunk = body.subarray(i, i + 32768), payload = lz4Literals(chunk);
      const head = new Uint8Array(12);
      head.set(te.encode('bv41'));
      new DataView(head.buffer).setUint32(4, chunk.length, true);
      new DataView(head.buffer).setUint32(8, payload.length, true);
      parts.push(head, payload);
    }
    parts.push(te.encode('bv4$'));
    return concat(parts);
  }

  // ---------- ZIP ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(d) { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  async function deflateRaw(data) {
    if (typeof CompressionStream === 'undefined') return null;
    try {
      const s = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(s).arrayBuffer());
    } catch (e) { return null; }
  }
  async function zlibDeflate(data) {
    if (typeof CompressionStream === 'undefined') return null;
    try {
      const s = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'));
      return new Uint8Array(await new Response(s).arrayBuffer());
    } catch (e) { return null; }
  }
  async function zip(entries, opts) {
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const locals = [], central = [];
    let offset = 0;
    for (const [name, raw] of entries) {
      const nb = te.encode(name), crc = crc32(raw);
      let data = raw, method = 0;
      if (opts && opts.deflate && raw.length > 64) { const z = await deflateRaw(raw); if (z && z.length < raw.length) { data = z; method = 8; } }
      const h = new Uint8Array(30), v = new DataView(h.buffer);
      v.setUint32(0, 0x04034B50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, method, true);
      v.setUint16(10, time, true); v.setUint16(12, date, true); v.setUint32(14, crc, true);
      v.setUint32(18, data.length, true); v.setUint32(22, raw.length, true); v.setUint16(26, nb.length, true); v.setUint16(28, 0, true);
      locals.push(h, nb, data);
      const c = new Uint8Array(46), w = new DataView(c.buffer);
      w.setUint32(0, 0x02014B50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true); w.setUint16(10, method, true);
      w.setUint16(12, time, true); w.setUint16(14, date, true); w.setUint32(16, crc, true); w.setUint32(20, data.length, true); w.setUint32(24, raw.length, true);
      w.setUint16(28, nb.length, true); w.setUint32(42, offset, true);
      central.push(c, nb);
      offset += 30 + nb.length + data.length;
    }
    const cd = concat(central);
    const end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0, 0x06054B50, true); e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true);
    e.setUint32(12, cd.length, true); e.setUint32(16, offset, true);
    return concat([concat(locals), cd, end]);
  }

  // ---------- PDF ----------
  const num = (x) => { const s = (Math.round(x * 100) / 100).toFixed(2); return s.replace(/\.?0+$/, '') || '0'; };
  // Papier (Hintergrund) als PDF-Befehle; y von unten, in Punkt
  const LINE_RGB = [0.75, 0.78, 0.82];
  function paperOps(paper, wPt, hPt) {
    const ops = ['1 1 1 rg 0 0 ' + num(wPt) + ' ' + num(hPt) + ' re f'];
    if (!paper || paper.kind === 'blanko') return ops.join('\n');
    ops.push(LINE_RGB.map(num).join(' ') + ' RG');
    if (paper.kind === 'kariert') {
      const g = paper.grid / SCALE;
      ops.push('0.4 w');
      for (let y = g; y < hPt; y += g) ops.push('0 ' + num(hPt - y) + ' m ' + num(wPt) + ' ' + num(hPt - y) + ' l');
      for (let x = g; x < wPt; x += g) ops.push(num(x) + ' 0 m ' + num(x) + ' ' + num(hPt) + ' l');
      ops.push('S');
    } else if (paper.kind === 'liniert') {
      ops.push('0.6 w');
      for (const y of paper.lines) ops.push('0 ' + num(hPt - y / SCALE) + ' m ' + num(wPt) + ' ' + num(hPt - y / SCALE) + ' l');
      ops.push('S');
    }
    return ops.join('\n');
  }
  function pathOps(cmds, hPt) {
    const out = [];
    let cx = 0, cy = 0;
    for (const c of cmds) {
      if (c[0] === 'M') { cx = c[1] / SCALE; cy = c[2] / SCALE; out.push(num(cx) + ' ' + num(hPt - cy) + ' m'); continue; }
      // Quadratkurve -> kubische Kurve
      const qx = c[1] / SCALE, qy = c[2] / SCALE, x = c[3] / SCALE, y = c[4] / SCALE;
      const c1x = cx + 2 / 3 * (qx - cx), c1y = cy + 2 / 3 * (qy - cy), c2x = x + 2 / 3 * (qx - x), c2y = y + 2 / 3 * (qy - y);
      out.push(num(c1x) + ' ' + num(hPt - c1y) + ' ' + num(c2x) + ' ' + num(hPt - c2y) + ' ' + num(x) + ' ' + num(hPt - y) + ' c');
      cx = x; cy = y;
    }
    return out.join(' ');
  }
  // Seiten-Inhalt: erst Papier, dann Textmarker (halb durchsichtig, „multiplizieren“), dann Tinte
  // Hintergrund einer Seite: Bild (Arbeitsblatt, über die ganze Seite) oder Papier
  const bgOps = (wPt, hPt) => '1 1 1 rg 0 0 ' + num(wPt) + ' ' + num(hPt) + ' re f\nq ' + num(wPt) + ' 0 0 ' + num(hPt) + ' 0 0 cm /Bg Do Q';
  const backOps = (page, paper, wPt, hPt) => (page && page.bg ? bgOps(wPt, hPt) : paperOps(paper, wPt, hPt));
  const pageImages = (page) => (page && page.bg ? [{ name: 'Bg', jpeg: page.bg.jpeg, w: page.bg.w, h: page.bg.h }] : []);
  function pageContent(page, size, paper) {
    size = page.size || size;
    const wPt = size[0] / SCALE, hPt = size[1] / SCALE;
    const ops = [backOps(page, paper, wPt, hPt), '1 J 1 j'];
    const groups = new Map();
    for (const s of page.strokes) {
      const key = (s.hl ? 'h' : 'p') + s.rgba.map((c) => c.toFixed(3)).join(',') + '/' + s.width.toFixed(2);
      if (!groups.has(key)) groups.set(key, { s, list: [] });
      groups.get(key).list.push(s);
    }
    const sorted = [...groups.values()].sort((a, b) => (b.s.hl ? 1 : 0) - (a.s.hl ? 1 : 0));
    for (const { s, list } of sorted) {
      ops.push('q');
      if (s.hl) ops.push('/HL gs');
      ops.push(s.rgba.slice(0, 3).map(num).join(' ') + ' RG ' + num(s.width / SCALE) + ' w');
      for (const st of list) ops.push(pathOps(st.cmds || smoothCmds(st.pts), hPt) + ' S');
      ops.push('Q');
    }
    return ops.join('\n');
  }
  async function pdfStream(dict, text, compress) {
    let data = te.encode(text);
    if (compress) { const z = await zlibDeflate(data); if (z) { data = z; dict += ' /Filter /FlateDecode'; } }
    return concat([te.encode('<< ' + dict + ' /Length ' + data.length + ' >>\nstream\n'), data, te.encode('\nendstream')]);
  }
  // JPEG als Bild-Objekt (die Bytes bleiben, wie sie sind)
  const imageObj = (img) => concat([te.encode('<< /Type /XObject /Subtype /Image /Width ' + img.w + ' /Height ' + img.h +
    ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + img.jpeg.length + ' >>\nstream\n'), img.jpeg, te.encode('\nendstream')]);
  // pages: [string | { content, size?, images?: [{ name, jpeg, w, h }] }] -> PDF-Bytes
  async function buildPdf(pageContents, size, compress, title) {
    const objs = [];
    const add = (o) => { objs.push(o); return objs.length; };
    const catalog = add(null), pages = add(null);
    const gs = add(te.encode('<< /Type /ExtGState /CA 0.5 /ca 0.5 /BM /Multiply >>'));
    const kids = [];
    for (const pc of pageContents) {
      const pg = typeof pc === 'string' ? { content: pc } : pc;
      const sz = pg.size || size, wPt = sz[0] / SCALE, hPt = sz[1] / SCALE;
      const c = add(await pdfStream('', pg.content, compress));
      const xo = (pg.images || []).map((img) => '/' + img.name + ' ' + add(imageObj(img)) + ' 0 R').join(' ');
      kids.push(add(te.encode('<< /Type /Page /Parent ' + pages + ' 0 R /MediaBox [0 0 ' + num(wPt) + ' ' + num(hPt) + '] /Contents ' + c +
        ' 0 R /Resources << /ExtGState << /HL ' + gs + ' 0 R >>' + (xo ? ' /XObject << ' + xo + ' >>' : '') + ' >> >>')));
    }
    objs[catalog - 1] = te.encode('<< /Type /Catalog /Pages ' + pages + ' 0 R >>');
    objs[pages - 1] = te.encode('<< /Type /Pages /Count ' + kids.length + ' /Kids [' + kids.map((k) => k + ' 0 R').join(' ') + '] >>');
    const info = title ? add(te.encode('<< /Title (' + String(title).replace(/[()\\]/g, '').replace(/[^\x20-\x7E]/g, '?') + ') /Producer (Lernapp) >>')) : 0;
    const parts = [te.encode('%PDF-1.7\n%âãÏÓ\n')];
    let pos = parts[0].length;
    const offsets = [];
    objs.forEach((o, i) => {
      const chunk = concat([te.encode((i + 1) + ' 0 obj\n'), o, te.encode('\nendobj\n')]);
      offsets.push(pos); parts.push(chunk); pos += chunk.length;
    });
    let xref = 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
    for (const off of offsets) xref += String(off).padStart(10, '0') + ' 00000 n \n';
    xref += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + catalog + ' 0 R' + (info ? ' /Info ' + info + ' 0 R' : '') + ' >>\nstartxref\n' + pos + '\n%%EOF\n';
    parts.push(te.encode(xref));
    return concat(parts);
  }

  // Ganzes Dokument als PDF (mit Papier und Strichen)
  async function toPdf(doc) {
    return buildPdf(doc.pages.map((p) => ({ content: pageContent(p, doc.size, doc.paper), size: p.size || doc.size, images: pageImages(p) })), doc.size, true, doc.title);
  }

  // ---------- .goodnotes ----------
  const VERSION = 24; // steht in jedem Eintrag, den GoodNotes schreibt
  // doc: { title, size: [w, h], paper, pages: [{ strokes: [{ cmds|pts, width, rgba, hl }], size?, bg?: { jpeg, w, h } }] }, thumb: JPEG-Bytes oder null
  async function toGoodnotes(doc, thumb) {
    const [W, H] = doc.size;
    const device = rand63();
    const now = Date.now();
    let clock = now - 300000;
    const tick = () => (clock += 1 + (rand32() % 3));
    const did = uuid(), tid = uuid(), aid = uuid(), folder = uuid();
    const events = [];
    const ev = (target, kind, body) => events.push(new Msg().bytes(1, target).bytes(kind, body));

    // 30: Dokument
    ev(did, 30, new Msg().bytes(1, did).bytes(2, lww(doc.title || 'Handschrift', 1)).bytes(3, lww(folder, 1))
      .bytes(6, lww(W <= H ? 'P' : 'L', 1)).bytes(7, lww(folder, 1)).bytes(9, 'auto')
      .f64(10, now).bytes(11, uuid()).int(13, device).int(14, tick())
      .bytes(17, '').bytes(18, '').bytes(19, new Msg().bytes(2, stamp(1))).int(20, VERSION));

    // Hintergrund als PDF (Anhang): eine Seite Papier für alle – oder bei Arbeitsblättern eine PDF-Seite je Seite
    const withBg = doc.pages.some((p) => p.bg);
    const bgPages = withBg ? doc.pages.map((p) => { const sz = p.size || doc.size; return { content: backOps(p, doc.paper, sz[0] / SCALE, sz[1] / SCALE), size: sz, images: pageImages(p) }; })
      : [paperOps(doc.paper, W / SCALE, H / SCALE)];
    const paperPdf = await buildPdf(bgPages, doc.size, false, '');
    // 6: Anhang hinzugefügt
    // 12 = Seitenbereich {erste Seite, Anzahl Seiten}: alle Seiten des PDFs (sonst fehlen bei mehrseitigen Blättern Hintergründe)
    ev(aid, 6, new Msg().bytes(1, aid).bytes(2, aid).int(5, paperPdf.length).bytes(6, did)
      .f64(10, now + 8).bytes(11, uuid()).bytes(12, new Msg().int(1, 1).int(2, bgPages.length)).int(14, device).int(15, tick()).int(16, VERSION));

    // 2: Papier-Ebene (Vorlage): Feld 4 = Anhang, 5 = Seite im PDF (ab 1), 8 = Seitengröße
    const std = [834.24, 1078.825];
    const layer = (lid, pdfPage, sz, k) => {
      const [w, h] = sz;
      const mx = 44.0 * w / std[0], my = 58.6667 * h / std[1];
      const area = new Msg().bytes(1, new Msg().bytes(1, point(mx, my)).bytes(2, point(w - 2 * mx, h - 2 * my)))
        .f32(2, 28.416668).f32(3, 0.9166667).int(5, 1);
      ev(lid, 2, new Msg().bytes(1, did).bytes(2, lid).bytes(4, aid).int(5, pdfPage).int(6, 1).f64(7, 29.33333396911621)
        .bytes(8, point(w, h)).f64(10, now + 10 + k).bytes(11, uuid())
        .bytes(12, new Msg().f64(1, 29.33333396911621).bytes(2, stamp(1))).bytes(13, lww(true, 1))
        .int(15, device).int(16, tick()).bytes(17, lww(1, 1)).bytes(18, area).bytes(19, new Msg().bytes(2, stamp(1))).int(21, VERSION));
    };
    const layerIds = withBg ? doc.pages.map(() => uuid()) : [tid];
    if (withBg) layerIds.forEach((lid, i) => layer(lid, i + 1, doc.pages[i].size || doc.size, i)); else layer(tid, 1, doc.size, 0);

    // 54: Seiten (Reihenfolge über Schlüssel "40", "41", …)
    const KEYS = '!-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz~';
    let key = null;
    const nextKey = (k) => {
      if (!k) return '40';
      const d = [...k].map((c) => Math.max(0, KEYS.indexOf(c)));
      for (let i = d.length - 1; i >= 0; i--) {
        if (d[i] < KEYS.length - 1) return d.slice(0, i).map((x) => KEYS[x]).join('') + KEYS[d[i] + 1] + KEYS[1].repeat(d.length - i - 1);
      }
      return k + KEYS[KEYS.length >> 1];
    };
    const pages = doc.pages.map((p, i) => {
      const pid = uuid();
      key = nextKey(key);
      const canvas = new Msg().bytes(2, new Msg().bytes(1, color([0.8667, 0.8667, 0.8667, 1])).bytes(2, color([1, 1, 1, 1])));
      ev(pid, 54, new Msg().bytes(1, did).bytes(2, pid).bytes(3, lww(withBg ? layerIds[i] : tid, 1)).bytes(4, lww(key, 1))
        .f64(10, now + 12 + i).bytes(11, uuid()).int(13, device).int(14, tick()).int(15, VERSION)
        .bytes(17, new Msg().bytes(1, canvas).bytes(2, stamp(1))));
      return { pid, nid: uuidPlus(pid, 1), page: p };
    });
    // 10: aktuelle Seite
    ev(did, 10, new Msg().bytes(1, did).bytes(2, pages[0].pid).bytes(3, 'PagingViewServiceUpdater:' + uuid())
      .f64(10, now + 1600).bytes(11, uuid()).int(13, device).int(14, tick()).int(15, VERSION));

    const storeEv = (nid, version, t) => {
      const m = new Msg().int(1, 1).bytes(2, did).bytes(4, nid);
      if (version) m.int(5, version);
      ev(nid, 105, m.bytes(6, 'auto').f64(10, t).bytes(11, uuid()).int(13, device).int(14, tick()).int(15, VERSION));
    };
    const indexEv = (nid, version, t) => {
      const m = new Msg().bytes(1, did).bytes(2, nid).f64(10, t).bytes(11, uuid());
      if (version) m.int(12, version);
      ev(nid, 104, m.bytes(13, 'auto').int(14, 1).bytes(15, uuid()).int(17, device).int(18, tick()).int(19, VERSION));
    };
    // 105/104: Notizen-Gruppe jeder Seite angelegt
    for (const p of pages) { storeEv(p.nid, 0, now + 6000); indexEv(p.nid, 0, now + 6001); }
    // 105: Suchindex für das Papier-PDF
    ev(aid, 105, new Msg().bytes(2, did).bytes(3, aid).f64(10, now + 12600).bytes(11, uuid()).int(13, device).int(14, tick()).int(15, VERSION));

    // Striche: je Strich ein Metadaten-Eintrag und der Strich selbst (Reihenfolge = Zeichenreihenfolge)
    let seq = 0;
    const notes = new Map();
    for (const p of pages) {
      const recs = [];
      for (const s of p.page.strokes) {
        const cmds = s.cmds || smoothCmds(s.pts);
        if (cmds.length < 2) continue;
        const sid = uuid(), R = rand32();
        seq++;
        recs.push(new Msg().bytes(1, sid).bytes(2, new Msg().int(1, 2).int(2, R)).int(8, device).int(9, seq).int(14, 5381).int(16, VERSION));
        const b = new Msg().bytes(1, sid).bytes(2, bv41(tplStroke(cmds, s.width))).bytes(4, color(s.rgba));
        if (s.hl) b.int(5, 1);
        b.bytes(6, '').bytes(7, new Msg().bytes(1, new Msg().int(1, seq).int(2, rand32()))).bytes(9, '')
          .bytes(15, new Msg().int(1, 2).int(2, R)).bytes(20, '').int(21, VERSION);
        recs.push(new Msg().bytes(7, b));
      }
      notes.set(p.nid, delimited(recs));
      // neue Version der Gruppe, sobald Striche darin sind
      if (recs.length) { const v = rand63(); storeEv(p.nid, v, now + 13000); indexEv(p.nid, v, now + 13001); }
    }
    // 102: Notizen geändert
    for (const p of pages) {
      ev(p.nid, 102, new Msg().bytes(1, p.nid).f64(10, now + 33000).bytes(11, uuid()).int(13, device).int(14, tick()).int(15, VERSION).bytes(16, did));
    }

    const files = [
      ['document.info.pb', new Uint8Array(0)],
      ['index.search.pb', delimited([new Msg().bytes(1, aid).bytes(2, 'search/' + aid).int(3, 1)])],
      ['index.notes.pb', delimited(pages.map((p) => new Msg().bytes(1, p.nid).bytes(2, 'notes/' + p.nid)))],
      ['search/' + aid, Uint8Array.of(0x04, 0x10, 0x01, 0x1A, 0x00)],
      ...pages.map((p) => ['notes/' + p.nid, notes.get(p.nid)]),
      ['index.events.pb', delimited(events)],
    ];
    if (thumb && thumb.length) files.push(['thumbnail.jpg', thumb]);
    files.push(['index.attachments.pb', delimited([new Msg().bytes(1, aid).bytes(2, 'attachments/' + aid)])]);
    files.push(['attachments/' + aid, paperPdf]);
    files.push(['schema.pb', new Msg().int(1, 25).encode()]);
    return zip(files, { deflate: true });
  }

  root.HandExport = { SCALE, MM, A4, smoothCmds, toGoodnotes, toPdf, zip, crc32, _tplStroke: tplStroke, _bv41: bv41, _varint: varint, _uuidPlus: uuidPlus };
})(window);
