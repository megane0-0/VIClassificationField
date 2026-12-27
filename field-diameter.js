/**
 * Shared calculation: longest line through fixation in a visual field test.
 * Used by central.html, peripheral.html and class-estimation.html. A change here reaches all three.
 * 中心視野・周辺視野・参考クラス計算の3つのページで共通に使う、固視点を通る最大直径の計算。
 */
const FieldDiameter = (() => {
    const EPS = 1e-6, JOIN = 1e-4;

    // Horizontal and vertical lines are left out: they are the border of the seen area in hemianopia.
    // 半盲の境界線になる 0°・90°・180° は計算から除く。
    const isBorder = angle => angle % 90 === 0;

    // Part of the line at the given direction (c, s) that lies in the square around p (half width h)
    function squareInterval(p, h, c, s) {
        let lo = -Infinity, hi = Infinity;
        for (const [d, q] of [[c, p.x], [s, p.y]]) {
            if (Math.abs(d) < 1e-12) { if (Math.abs(q) > h) return null; continue; }
            const t1 = (q - h) / d, t2 = (q + h) / d;
            lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
        }
        return hi - lo > EPS ? [lo, hi] : null;
    }

    // Part of the line, up to the radius R, that is nearer to p than to any other test point
    function nearestInterval(p, points, R, c, s) {
        let lo = -R, hi = R;
        const pp = p.x * p.x + p.y * p.y;
        for (const q of points) {
            if (q === p) continue;
            const k = 2 * ((q.x - p.x) * c + (q.y - p.y) * s), m = q.x * q.x + q.y * q.y - pp;
            if (Math.abs(k) < 1e-12) { if (m < 0) return null; continue; }
            if (k > 0) hi = Math.min(hi, m / k); else lo = Math.max(lo, m / k);
            if (hi - lo <= EPS) return null;
        }
        return [lo, hi];
    }

    const cache = new WeakMap();
    function lines(points, area) {
        const key = `${area.half}|${area.radius}`, known = cache.get(points) || {};
        if (known[key]) return known[key];
        const step = area.half ? 0.25 : 0.5, out = [];
        for (let i = 1; i * step < 180; i++) {
            const angle = i * step;
            if (isBorder(angle)) continue;
            const r = angle * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), parts = [];
            points.forEach((p, k) => {
                const v = area.half ? squareInterval(p, area.half, c, s) : nearestInterval(p, points, area.radius, c, s);
                if (v) parts.push([v[0], v[1], k]);
            });
            parts.sort((u, v) => u[0] - v[0]);
            out.push({ angle, parts, lo: Math.min(...parts.map(v => v[0])), hi: Math.max(...parts.map(v => v[1])) });
        }
        known[key] = out;
        cache.set(points, known);
        return out;
    }

    /**
     * points: [{x, y}] in degrees (x + = right, y + = up); keep the same array while the test stays the same
     * seen:   one boolean per point
     * area:   { half } for grid tests (a square of this half width around each point), or
     *         { radius } for FF120 and Esterman (the area nearest to each point, up to this radius)
     * returns
     *   total       longest total seen length on one line through fixation (gaps are not counted)
     *   angle       direction of that line in degrees, or null when nothing is seen
     *   segs        its seen parts as [from, to], in degrees from fixation
     *   joined      longest single part that includes fixation
     *   reachesEdge true when the seen area runs up to the outer limit of the test
     */
    function measure(points, seen, area) {
        let best = { total: 0, angle: null, segs: [] }, joined = 0, reachesEdge = false;
        for (const L of lines(points, area)) {
            const segs = [];
            for (const [lo, hi, k] of L.parts) {
                if (!seen[k]) continue;
                const last = segs[segs.length - 1];
                if (last && lo - last[1] < JOIN) last[1] = Math.max(last[1], hi); else segs.push([lo, hi]);
            }
            if (!segs.length) continue;
            if (segs[0][0] - L.lo < JOIN || L.hi - segs[segs.length - 1][1] < JOIN) reachesEdge = true;
            const total = segs.reduce((t, g) => t + g[1] - g[0], 0);
            if (total > best.total + 1e-9) best = { total, angle: L.angle, segs };
            for (const g of segs) if (g[0] < JOIN && g[1] > -JOIN) joined = Math.max(joined, g[1] - g[0]);
        }
        return { ...best, joined, reachesEdge };
    }
    return { measure };
})();
