// knee-tears step 2A: meniscal tears (tools/parts/tears.mjs -> models/knee/tears*, js/tearmath.js). Needs `npm install` in
// tools/parts (reads the Draco files). Run from the repo root: node tests/tear.test.mjs
// Step 2B: + flap, horizontal cleavage, complex / degenerative (tools/parts/tears2b.mjs): 36 tears.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readKnee, readTear } from '../tools/parts/kneeglb.mjs';
import { tearModel, vertexOffset, tearDist, dragStep, pointAt, fragRegion, fragReach, sheetGap, DRAG } from '../js/tearmath.js';
import { meniscusBuzz, MEN_BUZZ } from '../js/contactmath.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL', msg); } };
const mm = x => (x * 1000).toFixed(2);
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/tears.json'), 'utf8'));
const { sdf } = await readKnee();
const M = sdf.fields.menisci, men = q => M.dist(q[0], q[1], q[2]);

ok(list.tears.length === 36, `36 tears (6 types × 2 menisci × 3 places), got ${list.tears.length}`);
const NEW2B = { flap: 1, horiz: 1, complex: 1 };
const edgeCheck = idx => { const und = new Map(); for (let t = 0; t < idx.length; t += 3) for (const [u, v] of [[idx[t], idx[t + 1]], [idx[t + 1], idx[t + 2]], [idx[t + 2], idx[t]]]) { const k = u < v ? u * 4194304 + v : v * 4194304 + u; und.set(k, (und.get(k) || 0) + 1); } let bad = 0; for (const c of und.values()) if (c !== 2) bad++; return bad; };

for (const t of list.tears) {
  const { pos: P, uv: UV, idx } = await readTear(t.file);
  const nv = P.length / 3, W = new Float32Array(nv), A = new Float32Array(nv);
  for (let i = 0; i < nv; i++) { W[i] = UV[2 * i]; A[i] = UV[2 * i + 1] * 0.1; }   // a/100 mm -> m
  if (NEW2B[t.type]) for (let i = 0; i < nv; i++) if (Math.abs(W[i]) < 0.001) W[i] = 0;   // as js/tear.js (Draco rounding)
  ok(edgeCheck(idx) === 0, `${t.id}: closed surface after Draco`);
  ok(t.counts.tris >= t.counts.origTris, `${t.id}: no triangles lost (${t.counts.tris} >= ${t.counts.origTris})`);
  const moving = W.reduce((s, w) => s + (w !== 0), 0);
  ok(moving > (t.type === 'flap' ? 600 : 1000), `${t.id}: moving part ${moving} vertices`);
  if (NEW2B[t.type]) ok(moving < nv / 3, `${t.id}: only the torn part moves (${moving} of ${nv} vertices)`);
  for (const disp of t.type === 'bucket' ? [false, true] : [false]) {
    const m = tearModel(t, 1, disp), stLo = m.rest.slice();
    const stHi = m.radial ? [1, 1] : m.complex ? m.rest.map(() => 1) : t.type === 'flap' ? [0] : [disp ? 0 : 1];
    if (m.frag) fragReach(m, P, W, A);   // as js/tear.js (the "far from the fragment" shortcut)
    // the drawn surface vs the touch distance: moved vertices lie on the torn meniscus surface (±0.8 mm: field accuracy).
    // free = the touch says "no tissue" where tissue is drawn (the probe would pass through it): under 1.5 %. inside = a
    // drawn point lies inside other torn tissue (the displaced handle folds over itself where it turns at its ends): under 5 %.
    // Step 2B: a CLOSED flap bed / horizontal split has its torn faces inside the solid (they touch): "inside" is not checked
    // there; complex: under 8 % (4 clefts, each closed at its deep end).
    for (const st of m.bend ? [stLo, [0.5], stHi] : [stLo, stHi]) {
      const closed = NEW2B[t.type] && (t.type === 'flap' ? st[0] === 0 : st.every(x => x === 0) && t.type === 'horiz');
      let worst = 0, cnt = 0, free = 0, inside = 0;
      for (let i = 0; i < nv; i += 7) {
        if (W[i] === 0) continue;
        const p = [P[3 * i], P[3 * i + 1], P[3 * i + 2]], off = vertexOffset(m, st, p, W[i], A[i]), q = [p[0] + off[0], p[1] + off[1], p[2] + off[2]];
        const d = tearDist(m, st, q, men).d; cnt++;
        if (d > 0.0008) { free++; worst = Math.max(worst, d); } else if (d < -0.0008) inside++;
      }
      ok(free / cnt < 0.015 && (closed || inside / cnt < (t.type === 'complex' ? 0.08 : 0.05)), `${t.id}${disp ? ' displaced' : ''} state ${st}: moved surface vs touch distance: free ${(100 * free / cnt).toFixed(1)} % (worst ${mm(worst)} mm), inside ${(100 * inside / cnt).toFixed(1)} %`);
    }
    if (m.frag && t.type === 'bucket') {
      // displaced: the handle's old place is free (inside the old place, away from the rim: no meniscus), the notch is not
      const F = m.frag, mid = F.bins[Math.floor(F.bins.length / 2)];
      const old = mid.cen, dOld1 = tearDist(m, [1], old, men).d, dOld0 = tearDist(m, [0], old, men).d;
      const moved = pointAt(m, 0, 1, mid.cen, mid.a), dNew = tearDist(m, [1], moved, men).d;
      ok(dOld0 < 0 && dOld1 > 0.0005, `${t.id}: old handle place solid in place (${mm(dOld0)}), free when displaced (${mm(dOld1)} mm)`);
      ok(dNew < 0, `${t.id}: displaced handle solid in the notch (${mm(dNew)} mm)`);
      const dx = moved[0] - mid.cen[0];
      ok(Math.sign(dx) === (t.men === 'meniscus_m' ? -1 : 1) && Math.abs(dx) > 0.012, `${t.id}: handle goes toward the notch ${mm(dx)} mm in x`);
      ok(Math.abs(moved[0]) < 0.015, `${t.id}: displaced handle centre in the notch (x ${mm(moved[0])} mm)`);
    }
  }
}

// ---------- probe drag (js/tearmath.js dragStep) ----------
{
  const t = list.tears.find(x => x.id === 'bucket-m-body'), m = tearModel(t, 1, false), F = m.frag, mid = F.bins[Math.floor(F.bins.length / 2)];
  const st = { state: [0], take: null, speed: 0 }, dist = p => tearDist(m, st.state, p, men);
  // tip on top of the handle (0.5 mm above its centre line top): takes it
  let tip = [mid.cen[0], mid.cen[1] + 0.0005, mid.cen[2]];
  for (let k = 0; k < 20 && dist(tip).d > 0; k++) tip = [tip[0], tip[1] - 0.0004, tip[2]];
  let ev = dragStep(m, st, tip, 1 / 72, dist);
  ok(ev.includes('take') && st.take, `bucket: the tip on the handle takes it (${ev})`);
  // follow the handle's own path into the notch (as a hand would), in 60 frames
  const q = st.take.q, a = st.take.a;
  let flips = 0, maxSpeed = 0;
  for (let f = 1; f <= 60; f++) { const goal = pointAt(m, 0, f / 60, q, a); ev = dragStep(m, st, goal, 1 / 72, dist); if (ev.includes('flip')) flips++; maxSpeed = Math.max(maxSpeed, st.speed); }
  ok(st.state[0] > 0.97 && st.take, `bucket: pulled into the notch (state ${st.state[0].toFixed(2)})`);
  ok(flips === 1, `bucket: one 'past half way' pulse (${flips})`);
  ok(maxSpeed * 1000 > MEN_BUZZ.moveMMs, `bucket: moving it is fast enough to buzz (${(maxSpeed * 1000).toFixed(0)} mm/s)`);
  // tip moves away -> let go, it stays in the notch
  ev = dragStep(m, st, [tip[0], tip[1] + 0.02, tip[2]], 1 / 72, dist);
  ok(ev.includes('drop') && !st.take, 'bucket: tip away = let go');
  for (let f = 0; f < 100; f++) dragStep(m, st, null, 1 / 72, dist);
  ok(st.state[0] === 1, `bucket: stays in the notch (${st.state[0]})`);
  // let go at 30 % -> back in place
  st.state[0] = 0.3; st.take = null;
  for (let f = 0; f < 100; f++) dragStep(m, st, null, 1 / 72, dist);
  ok(st.state[0] === 0, `bucket: let go at 30 % -> settles back in place (${st.state[0]})`);
}
{
  const t = list.tears.find(x => x.id === 'radial-m-body'), m = tearModel(t, 1), r = m.radial;
  const st = { state: [0, 0], take: null, speed: 0 }, dist = p => tearDist(m, st.state, p, men);
  // a point on the + lip near the free edge, top surface: walk down until on the surface
  const base = [r.M0[0] + r.N[0] * (r.aIn + 0.0015) + r.T[0] * 0.0008, r.M0[1] + 0.006, r.M0[2] + r.N[2] * (r.aIn + 0.0015) + r.T[2] * 0.0008];
  let tip = base; for (let k = 0; k < 60 && dist(tip).d > 0.0005; k++) tip = [tip[0], tip[1] - 0.0003, tip[2]];
  const ev = dragStep(m, st, tip, 1 / 72, dist);
  ok(ev.includes('take') && st.take && st.take.dof === 0, `radial: tip on the + lip takes it (${ev}, d ${mm(dist(tip).d)})`);
  for (let f = 1; f <= 20; f++) dragStep(m, st, [tip[0] + r.T[0] * 0.0001 * f, tip[1] + r.T[1] * 0.0001 * f, tip[2] + r.T[2] * 0.0001 * f], 1 / 72, dist);
  ok(st.state[0] > 0.3 && st.state[1] === 0, `radial: drawing the + lip 2 mm away from the cut opens it (${st.state.map(x => x.toFixed(2))})`);
  // in the gap now: free
  const gapPt = [r.M0[0] + r.N[0] * (r.aIn + 0.001), r.M0[1], r.M0[2] + r.N[2] * (r.aIn + 0.001)];
  ok(tearDist(m, st.state, gapPt, men).d > 0, `radial: the open gap at the free edge is free (${mm(tearDist(m, st.state, gapPt, men).d)} mm; closed: ${mm(tearDist(m, [0, 0], gapPt, men).d)})`);
  dragStep(m, st, [tip[0], tip[1] + 0.02, tip[2]], 1 / 72, dist);
  for (let f = 0; f < 200; f++) dragStep(m, st, null, 1 / 72, dist);
  ok(st.state[0] === 0, 'radial: let go -> closes');
}
{
  const t = list.tears.find(x => x.id === 'long-l-post'), m = tearModel(t, 1), F = m.frag, mid = F.bins[Math.floor(F.bins.length / 2)];
  const st = { state: [0], take: null, speed: 0 }, dist = p => tearDist(m, st.state, p, men);
  let tip = [mid.cen[0], mid.cen[1] + 0.004, mid.cen[2]]; for (let k = 0; k < 40 && dist(tip).d > 0.0005; k++) tip = [tip[0], tip[1] - 0.0003, tip[2]];
  ok(fragRegion(m, mid.cen) < 0, 'longitudinal: the fragment centre is inside its place');
  dragStep(m, st, tip, 1 / 72, dist);
  ok(st.take, `longitudinal: tip on the inner part takes it (d ${mm(dist(tip).d)})`);
  const q = st.take && st.take.q, a = st.take && st.take.a;
  if (q) for (let f = 1; f <= 30; f++) dragStep(m, st, pointAt(m, 0, f / 30, q, a), 1 / 72, dist);
  ok(st.state[0] > 0.95, `longitudinal: lifted (${st.state[0].toFixed(2)})`);
  dragStep(m, st, [tip[0], tip[1] + 0.02, tip[2]], 1 / 72, dist);
  for (let f = 0; f < 200; f++) dragStep(m, st, null, 1 / 72, dist);
  ok(st.state[0] === 0, 'longitudinal: let go -> back in place');
}
// ---------- step 2B ----------
const loadW = async t => {
  const { pos: P, uv: UV } = await readTear(t.file), nv = P.length / 3, W = new Float32Array(nv), A = new Float32Array(nv);
  for (let i = 0; i < nv; i++) { W[i] = Math.abs(UV[2 * i]) < 0.001 ? 0 : UV[2 * i]; A[i] = UV[2 * i + 1] * 0.1; }
  return { P, W, A, nv };
};
const poly2 = (poly, q) => {   // signed distance to a polygon (2D), < 0 inside (as js/tearmath.js)
  let d = Infinity, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j], ex = b[0] - a[0], ey = b[1] - a[1], ll = ex * ex + ey * ey, tt = ll ? Math.max(0, Math.min(1, ((q[0] - a[0]) * ex + (q[1] - a[1]) * ey) / ll)) : 0;
    d = Math.min(d, Math.hypot(a[0] + ex * tt - q[0], a[1] + ey * tt - q[1]));
    if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside ? -d : d;
};
for (const id of ['flap-m-body', 'flap-l-post', 'flap-m-ant']) {
  const t = list.tears.find(x => x.id === id), m = tearModel(t, 1), { P, W, A, nv } = await loadW(t), B = m.bend;
  ok(m.rest[0] === 1 && m.bistable, `${id}: starts flipped under (hidden), settles like a bucket-handle`);
  const plane = p => { const d = sub3(p, B.o); return [dot3(d, B.ex), dot3(d, B.ez)]; };
  // its own place (well inside the outline, inside the meniscus, past the fold at its base) is FREE while it is hidden, solid
  // once it is out
  const idx = []; for (let i = 0; i < nv; i++) if (W[i] === 1) idx.push(i);
  let freeHidden = 0, solidOut = 0, cnt = 0;
  for (let k = 0; k < idx.length; k++) {
    const i = idx[k], c = [P[3 * i] - m.n[0] * 0.0006, P[3 * i + 1] - m.n[1] * 0.0006, P[3 * i + 2] - m.n[2] * 0.0006];
    if (!(men(c) < -0.0002 && poly2(B.poly, plane(c)) < -0.0005 && dot3(sub3(c, B.axis.H), B.axis.e1) > B.blend + 0.001)) continue;   // past the fold
    cnt++;
    if (tearDist(m, [1], c, men).d > 0) freeHidden++;
    if (tearDist(m, [0], c, men).d < 0) solidOut++;
  }
  ok(cnt > 20 && freeHidden / cnt > 0.9, `${id}: hidden: its place on top is free (${freeHidden}/${cnt})`);
  ok(solidOut / cnt > 0.95, `${id}: out: its place is solid (${solidOut}/${cnt})`);
  // hidden = under the meniscus: straight above most flipped flap points there is meniscus (not the flap itself)
  let covered = 0, nq = 0;
  for (let k = 0; k < idx.length; k += 7) {
    const i = idx[k], p = [P[3 * i], P[3 * i + 1], P[3 * i + 2]], off = vertexOffset(m, [1], p, W[i], A[i]), q = [p[0] + off[0], p[1] + off[1], p[2] + off[2]];
    nq++;
    for (let h = 0.0002; h < 0.012; h += 0.0002) { const r = tearDist(m, [1], [q[0] + m.n[0] * h, q[1] + m.n[1] * h, q[2] + m.n[2] * h], men); if (r.part === '' && r.d < 0) { covered++; break; } }
  }
  ok(covered / nq > 0.75, `${id}: hidden: meniscus over the flipped flap (${covered}/${nq})`);
  // probe: touch the hidden flap -> take; pull it out along its own path -> one pulse; let go out = stays out
  const st = { state: [1], take: null, speed: 0 }, dist = p => tearDist(m, st.state, p, men);
  let tip = null;
  for (let k = 0; k < idx.length && !tip; k += 3) {
    const i = idx[k], p = [P[3 * i], P[3 * i + 1], P[3 * i + 2]], off = vertexOffset(m, [1], p, W[i], A[i]), q = [p[0] + off[0], p[1] + off[1], p[2] + off[2]], r = dist(q);
    if (r.part === 'frag' && r.w > 0.9 && Math.abs(r.d) < 0.0005) tip = q;
  }
  ok(!!tip, `${id}: a point on the hidden flap's surface`);
  if (tip) {
    let ev = dragStep(m, st, tip, 1 / 72, dist);
    ok(ev.includes('take') && st.take, `${id}: the tip on the hidden flap takes it (${ev})`);
    const q = st.take && st.take.q, a = st.take ? st.take.a : 0;
    let flips = 0;
    if (q) for (let f = 1; f <= 60; f++) { ev = dragStep(m, st, pointAt(m, 0, 1 - f / 60, q, a), 1 / 72, dist); if (ev.includes('flip')) flips++; }
    ok(st.state[0] < 0.03 && flips === 1, `${id}: pulled out (state ${st.state[0].toFixed(2)}), one half-way pulse (${flips})`);
    dragStep(m, st, [tip[0], tip[1] + 0.03, tip[2]], 1 / 72, dist);
    for (let f = 0; f < 100; f++) dragStep(m, st, null, 1 / 72, dist);
    ok(!st.take && st.state[0] === 0, `${id}: let go out -> stays out (${st.state[0]})`);
    st.state[0] = 0.7;
    for (let f = 0; f < 100; f++) dragStep(m, st, null, 1 / 72, dist);
    ok(st.state[0] === 1, `${id}: let go at 70 % under -> flips back under (${st.state[0]})`);
  }
}
for (const id of ['horiz-m-body', 'horiz-l-post']) {
  const t = list.tears.find(x => x.id === id), m = tearModel(t, 1), B = m.bend, ax = B.axes[Math.floor(B.axes.length / 2)];
  const st = { state: [0], take: null, speed: 0 }, dist = p => tearDist(m, st.state, p, men);
  // a point at share f of the split's depth (from its deep end toward the free edge), `up` m above the split surface
  const inSplit = (f, up = 0) => { const b = [0, 1, 2].map(j => ax.H[j] + ax.e1[j] * ax.depth * f), g = sheetGap(B, b); return b.map((x, j) => x + m.n[j] * (up - g)); };
  // on top of the meniscus (not in the split): no take
  let top = inSplit(0.6); top = [top[0], top[1] + 0.006, top[2]];
  for (let k = 0; k < 60 && dist(top).d > 0.0004; k++) top[1] -= 0.0002;
  dragStep(m, st, top, 1 / 72, dist);
  ok(!st.take, `${id}: a tip on top of the leaf does not take it (d ${mm(dist(top).d)} mm)`);
  st.take = null;
  // in the split (at the leaves' level, near the free edge): takes the upper leaf
  const tip = inSplit(0.75, 0.00005);
  let ev = dragStep(m, st, tip, 1 / 72, dist);
  ok(ev.includes('take') && st.take, `${id}: the tip in the split takes the upper leaf (${ev})`);
  const q = st.take && st.take.q, a = st.take ? st.take.a : 0;
  if (q) for (let f = 1; f <= 40; f++) dragStep(m, st, pointAt(m, 0, f / 40, q, a), 1 / 72, dist);
  ok(st.state[0] > 0.95, `${id}: lifted (${st.state[0].toFixed(2)})`);
  const mouth = inSplit(0.7, 0.0003), dOpen = tearDist(m, [1], mouth, men).d, dShut = tearDist(m, [0], mouth, men).d;
  ok(dShut < -0.0002 && dOpen > 0.0002, `${id}: between the leaves: solid when closed (${mm(dShut)}), free when lifted (${mm(dOpen)} mm)`);
  const lip = inSplit(0.95, 0.0001), up = pointAt(m, 0, 1, lip, ax.a), rise = dot3(sub3(up, lip), m.n);
  ok(rise > 0.0015, `${id}: the leaf's edge rises ${mm(rise)} mm at full lift`);
  dragStep(m, st, [tip[0], tip[1] + 0.03, tip[2]], 1 / 72, dist);
  for (let f = 0; f < 200; f++) dragStep(m, st, null, 1 / 72, dist);
  ok(st.state[0] === 0, 'horizontal: let go -> the leaf goes back down');
}
{
  const t = list.tears.find(x => x.id === 'complex-m-body'), m = tearModel(t, 1), C = m.complex;
  ok(C.clefts.length >= 3 && m.rest.length === 2 * C.clefts.length, `complex: ${C.clefts.length} small tears, 2 lips each`);
  // the worn free edge: where the edge was is now free (the most worn degree)
  let bi = 0; for (let b = 0; b < 360; b++) if (C.e[b] > C.e[bi]) bi = b;
  const th = bi * Math.PI / 180, r = C.rin[bi] + 0.3 * C.e[bi], u = C.c[0] + r * Math.cos(th), v = C.c[1] + r * Math.sin(th);
  let p = null, best = Infinity;
  for (let h = -0.004; h <= 0.008; h += 0.0002) { const q = [0, 1, 2].map(j => C.o[j] + C.ex[j] * u + C.ez[j] * v + m.n[j] * h); const d = men(q); if (d < best) { best = d; p = q; } }
  const dW = tearDist(m, m.rest, p, men).d;
  ok(C.e[bi] > 0.0008 && best < 0 && dW > 0, `complex: worn edge ${mm(C.e[bi])} mm: the old edge was solid (${mm(best)}), is free now (${mm(dW)} mm)`);
  // probe one cleft's lip (as the radial tear): only that cleft opens
  const k = 1, R = C.clefts[k], st = { state: m.rest.slice(), take: null, speed: 0 }, dist = q => tearDist(m, st.state, q, men);
  let tip = [R.M0[0] + R.N[0] * (R.aIn + 0.002) + R.T[0] * 0.0006, R.M0[1] + 0.006, R.M0[2] + R.N[2] * (R.aIn + 0.002) + R.T[2] * 0.0006];
  for (let j = 0; j < 60 && dist(tip).d > 0.0005; j++) tip = [tip[0], tip[1] - 0.0003, tip[2]];
  const ev = dragStep(m, st, tip, 1 / 72, dist);
  ok(ev.includes('take') && st.take && st.take.dof === 2 * k, `complex: tip on the + lip of small tear ${k + 1} takes it (${ev}, dof ${st.take && st.take.dof})`);
  for (let f = 1; f <= 20; f++) dragStep(m, st, [tip[0] + R.T[0] * 0.0001 * f, tip[1] + R.T[1] * 0.0001 * f, tip[2] + R.T[2] * 0.0001 * f], 1 / 72, dist);
  ok(st.state[2 * k] > 0.3 && st.state.every((x, j) => j === 2 * k || x === 0), `complex: drawing that lip opens only that tear (${st.state.map(x => x.toFixed(2))})`);
  dragStep(m, st, [tip[0], tip[1] + 0.02, tip[2]], 1 / 72, dist);
  for (let f = 0; f < 200; f++) dragStep(m, st, null, 1 / 72, dist);
  ok(st.state.every(x => x === 0), 'complex: let go -> closes');
}

// haptics: moving a held torn part buzzes (on its own); nothing held, nothing touched: no buzz
ok(meniscusBuzz({}, 1, 0, 20) !== null, 'buzz while a held torn part moves');
ok(meniscusBuzz({}, 1, 0, 0) === null, 'no buzz without meniscus contact or movement');
ok(DRAG.releaseM > DRAG.takeM, 'let-go distance > take distance');

console.log(`${n - fails}/${n} tear checks passed`);
process.exit(fails ? 1 : 0);
