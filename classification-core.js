/* Core rules and geometry. No network, no storage, no libraries. */
const CORE = (() => {
  // ---------- Test point layouts (degrees; x + = right of fixation, y + = up) ----------
  // Read from the files of the diameter tools (central-data.js, ff120-coordinates.js), so a correction there
  // reaches this page too. A layout that is missing or does not have the expected number of points is not offered.
  const read = (get, n) => {
    try {
      const p = get().map(({ x, y }) => ({ x: x + 0, y: y + 0 }));
      const good = p.length === n && p.every(q => Number.isFinite(q.x) && Number.isFinite(q.y)) && new Set(p.map(q => q.x + ',' + q.y)).size === n;
      return good ? p : null;
    } catch { return null; }
  };
  // The 10-2 has 68 points. The file also lists (9, 3), (-9, 3), (9, -3) and (-9, -3), which are not part of the test.
  const P10 = read(() => HUMPHREY_10_2_POINTS.filter(p => !(Math.abs(p.x) === 9 && Math.abs(p.y) === 3)), 68);
  const P30 = read(() => HUMPHREY_30_2_POINTS, 76);
  const EST = read(() => getVisualFieldCoordinates('esterman'), 120);
  const FFR = read(() => getVisualFieldCoordinates('ff120-right'), 120);
  const FFL = read(() => getVisualFieldCoordinates('ff120-left'), 120);
  // The 24-2 is the part of the 30-2 within 21 degrees, plus the two outermost nasal points
  const P24 = side => P30 && read(() => P30.filter(p => { const x = Math.abs(p.x), y = Math.abs(p.y); return (p.x * side === -27 && y === 3) || (y <= 21 && x <= 21 && x + y <= 30); }), 54);
  const all = {
    '10-2': { pts: P10, cell: 1, edge: null, limit: 11 },
    '30-2': { pts: P30, cell: 3, edge: null, limit: 33 },
    '24-2r': { pts: P24(1), cell: 3, edge: null, limit: 31 },
    '24-2l': { pts: P24(-1), cell: 3, edge: null, limit: 31 },
    'esterman': { pts: EST, cell: 0, edge: 60, limit: 78 },
    'ff120r': { pts: FFR, cell: 0, edge: 60, limit: 61 },
    'ff120l': { pts: FFL, cell: 0, edge: 60, limit: 61 }
  };
  const TESTS = Object.fromEntries(Object.entries(all).filter(([, v]) => v.pts)), MISSING = Object.keys(all).filter(k => !all[k].pts);
  const EPS = 1e-6;

  // ---------- Geometry: intervals of the line at angle a (through fixation) that lie in one point's cell ----------
  function squareInterval(p, h, c, s) {           // axis-aligned square of half-width h
    let lo = -Infinity, hi = Infinity;
    for (const [d, q] of [[c, p.x], [s, p.y]]) {
      if (Math.abs(d) < 1e-12) { if (Math.abs(q) > h) return null; continue; }
      const t1 = (q - h) / d, t2 = (q + h) / d;
      lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
    }
    return hi - lo > EPS ? [lo, hi] : null;
  }
  function nearestInterval(p, pts, R, c, s) {     // part of the line nearer to p than to any other point
    let lo = -R, hi = R;
    const pp = p.x * p.x + p.y * p.y;
    for (const q of pts) {
      if (q === p) continue;
      const k = 2 * ((q.x - p.x) * c + (q.y - p.y) * s), m = q.x * q.x + q.y * q.y - pp;   // k t <= m
      if (Math.abs(k) < 1e-12) { if (m < 0) return null; continue; }
      if (k > 0) hi = Math.min(hi, m / k); else lo = Math.max(lo, m / k);
      if (hi - lo <= EPS) return null;
    }
    return [lo, hi];
  }
  const cache = {};
  function lines(testId) {                        // per angle: every point's interval, computed once
    if (cache[testId]) return cache[testId];
    const T = TESTS[testId], step = T.cell ? 0.25 : 0.5, out = [];
    for (let i = 1; i * step < 180; i++) {
      const a = i * step;
      if (a === 90) continue;                     // horizontal and vertical meridians are left out (hemianopia border)
      const r = a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), iv = [];
      T.pts.forEach((p, k) => {
        const v = T.cell ? squareInterval(p, T.cell, c, s) : nearestInterval(p, T.pts, T.edge, c, s);
        if (v) iv.push([v[0], v[1], k]);
      });
      iv.sort((u, v) => u[0] - v[0]);
      out.push({ a, iv, lo: Math.min(...iv.map(v => v[0])), hi: Math.max(...iv.map(v => v[1])) });
    }
    return cache[testId] = out;
  }
  /* seen: array of booleans, one per point.
     total  = longest total seen length on one line through fixation (the method of the existing diameter tool)
     joined = longest single stretch that includes fixation
     reachesEdge = on some line the seen area runs up to the outer limit of the test */
  function diameter(testId, seen) {
    let best = { total: 0, angle: null, segs: [] }, joined = 0, reachesEdge = false;
    for (const L of lines(testId)) {
      const segs = [];
      for (const [lo, hi, k] of L.iv) {
        if (!seen[k]) continue;
        const last = segs[segs.length - 1];
        if (last && lo - last[1] < 1e-4) last[1] = Math.max(last[1], hi); else segs.push([lo, hi]);
      }
      if (!segs.length) continue;
      if (segs[0][0] - L.lo < 1e-4 || L.hi - segs[segs.length - 1][1] < 1e-4) reachesEdge = true;
      const total = segs.reduce((t, g) => t + g[1] - g[0], 0);
      if (total > best.total + 1e-9) best = { total, angle: L.a, segs };
      for (const g of segs) if (g[0] < 1e-4 && g[1] > -1e-4) joined = Math.max(joined, g[1] - g[0]);
    }
    return { ...best, joined, reachesEdge, count: seen.filter(Boolean).length };
  }

  // ---------- Visual acuity ----------
  const num = t => /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(t) ? parseFloat(t) : NaN;
  function normalise(t) {
    return String(t ?? '').normalize('NFKC').replace(/[\u2212\u2010-\u2015\u30FC]/g, '-').replace(/[\u2044\u2215]/g, '/')
      .replace(/\s+/g, '').replace(/(\d),(\d)/g, '$1.$2').replace(/^,(\d)/, '0.$1');
  }
  // Acuity without a number
  const NO_NUMBER = { cf: 'B2', hm: 'B2', lp: 'B1', nlp: 'B1' };
  /* unit: 'decimal' | 'fraction' | 'logmar' | 'cf' | 'hm' | 'lp' | 'nlp'
     returns { state:'unit'|'empty'|'error'|'ok', code, cls, logmar (rounded), raw } */
  function acuity(text, unit) {
    if (!unit) return { state: 'unit' };
    if (NO_NUMBER[unit]) return { state: 'ok', unit, cls: [NO_NUMBER[unit]], logmar: null };
    const t = normalise(text);
    if (!t) return { state: 'empty' };
    let raw;
    if (unit === 'fraction') {
      const m = t.split('/');
      if (m.length !== 2) return { state: 'error', code: 'needSlash' };
      const a = num(m[0]), b = num(m[1]);
      if (!(a > 0 && b > 0)) return { state: 'error', code: 'badNumber' };
      raw = Math.log10(b / a);
    } else {
      if (t.includes('/')) return { state: 'error', code: 'hasSlash' };
      const v = num(t);
      if (Number.isNaN(v)) return { state: 'error', code: 'badNumber' };
      if (unit === 'decimal') { if (v <= 0) return { state: 'error', code: 'zero' }; raw = -Math.log10(v); }
      else raw = v;
    }
    if (raw < -0.4 || raw > 3.5) return { state: 'error', code: 'range' };
    // Classes are set in steps of 0.1, so every value is rounded to one decimal place (0.05 rounds up)
    const logmar = Math.round(raw * 10 + 1e-9) / 10 + 0;
    return { state: 'ok', cls: acuityClass(logmar), logmar, raw };
  }
  // Rules v2, section 2.1. l is already rounded to one decimal place.
  function acuityClass(l) {
    const k = Math.round(l * 10);
    return [k > 26 ? 'B1' : k >= 15 ? 'B2' : k >= 10 ? 'B3' : k >= 5 ? 'B4' : 'NE'];
  }

  // ---------- Visual field ----------
  const band = d => { const r = Math.round(d * 10) / 10; return r < 10 ? 'lt10' : r < 40 ? 'lt40' : 'full'; };
  /* field: null | {type:'direct', d} | {type:'points', test, res}
     returns { state:'empty'|'error'|'ok', d, bands:[possible bands], why:[codes] } */
  function fieldBands(f) {
    if (!f) return { state: 'empty', bands: ['full', 'lt40', 'lt10'], why: [] };
    if (f.type === 'direct') {
      const t = normalise(f.text);
      if (!t) return { state: 'empty', bands: ['full', 'lt40', 'lt10'], why: [] };
      const d = num(t.replace(/[°度]$/, ''));
      if (!(d >= 0 && d <= 200)) return { state: 'error', bands: ['full', 'lt40', 'lt10'], why: [] };
      return { state: 'ok', d, bands: [d < 10 ? 'lt10' : d < 40 ? 'lt40' : 'full'], why: [] };
    }
    const { res, test } = f, set = new Set([band(res.total)]), why = [];
    // Outer limit: the field may go on beyond the area tested
    if (res.reachesEdge && band(res.total) !== 'full') {
      why.push('edge'); set.add('full'); if (band(res.total) === 'lt10') set.add('lt40');
    }
    // Spacing: these patterns have too few points near fixation to separate under 10 from 10 or more
    if ((/^(30-2|24-2.)$/.test(test) && res.total < 17) || (test === 'esterman' && res.total < 10)) { why.push('coarse'); set.add('lt10'); set.add('lt40'); }
    // Separate seen areas: v2 does not say whether they are added together
    if (res.joined > 0.05 && band(res.joined) !== band(res.total)) { why.push('islands'); set.add(band(res.joined)); }
    return { state: 'ok', d: res.total, bands: ['full', 'lt40', 'lt10'].filter(b => set.has(b)), why };
  }

  // ---------- Combination, rules v2 section 2.2 ----------
  const ORDER = ['NE', 'B4', 'B3', 'B2'];
  function combine(va, b) {
    if (va === 'B1') return 'B1';
    return ORDER[Math.min(3, ORDER.indexOf(va) + { full: 0, lt40: 1, lt10: 2 }[b])];
  }
  // ---------- Two eyes ----------
  // Better acuity: milder class first, then the smaller logMAR; CF before HM, LP before NLP. 0 = same
  const RANK = { cf: 90, hm: 91, lp: 92, nlp: 93 };
  function compareAcuity(a, b) {                  // negative: a is better
    const o = v => ['NE', 'B4', 'B3', 'B2', 'B1'].indexOf(v.cls[0]) * 1000 + (v.logmar === null ? RANK[v.unit] : v.raw);
    return Math.abs(o(a) - o(b)) < 1e-9 ? 0 : o(a) - o(b);
  }
  const WIDE = ['full', 'lt40', 'lt10'];
  // Possible bands of the wider field, given the possible bands of each eye
  function widerBands(x, y) {
    const s = new Set(); for (const a of x) for (const b of y) s.add(WIDE[Math.min(WIDE.indexOf(a), WIDE.indexOf(b))]);
    return WIDE.filter(w => s.has(w));
  }
  // Lowest dB value that counts as seen (Goldmann III/4e = 1000 asb), from the intensity of 0 dB
  const seenFrom = asb => asb >= 1000 ? Math.round(100 * Math.log10(asb / 1000)) / 10 : null;
  /* va, vf: { R, L, B } from acuity() and fieldBands(), as on the Medical Diagnostics Form (B = binocular).
     Acuity: the better of the right and left eye. Binocular is used only if neither eye is entered.
     Field:  the wider of the right and left eye. A binocular result settles what the single eyes leave open.
     returns { state:'need-va'|'error'|'one'|'several', classes, used:'R'|'L'|'same'|'B', missing, bands,
               eyeByEye, withBinocular }  the last two: the class under another reading, or null */
  function evaluate(va, vf) {
    const all = ['NE', 'B4', 'B3', 'B2', 'B1'], ok = v => v.state === 'ok';
    const out = { state: 'need-va', classes: [], missing: ['R', 'L'].filter(e => !ok(va[e])) };
    if ([...Object.values(va), ...Object.values(vf)].some(v => v.state === 'error')) return { ...out, state: 'error' };
    let used;
    if (!out.missing.length) { const d = compareAcuity(va.R, va.L); used = d === 0 ? 'same' : d < 0 ? 'R' : 'L'; }
    else if (out.missing.length === 2 && ok(va.B)) used = 'B';
    else return out;
    const best = va[used === 'same' ? 'R' : used];
    const single = widerBands(vf.R.bands, vf.L.bands), both = single.filter(b => vf.B.bands.includes(b));
    const bands = both.length ? both : single;
    const list = (cls, bs) => { const s = new Set(bs.map(b => combine(cls, b))); return all.filter(k => s.has(k)); };
    const classes = list(best.cls[0], bands), sure = v => ok(v) && v.bands.length === 1;
    const differs = k => k && k.length === 1 && classes.length === 1 && k[0] !== classes[0] ? k[0] : null;
    const eye = e => all.indexOf(combine(va[e].cls[0], vf[e].bands[0]));
    return { ...out, state: classes.length === 1 ? 'one' : 'several', classes, used, bands,
      eyeByEye: used !== 'B' && sure(vf.R) && sure(vf.L) ? differs([all[Math.min(eye('R'), eye('L'))]]) : null,
      withBinocular: differs(ok(va.B) || ok(vf.B) ? list((ok(va.B) ? va.B : best).cls[0], sure(vf.B) ? vf.B.bands : bands) : null) };
  }
  return { TESTS, MISSING, diameter, acuity, acuityClass, fieldBands, combine, evaluate, compareAcuity, widerBands, seenFrom, normalise, band, lines };
})();
