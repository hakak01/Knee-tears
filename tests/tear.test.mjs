// knee-tears step 2A: meniscal tears (tools/parts/tears.mjs -> models/knee/tears*, js/tearmath.js). Needs `npm install` in
// tools/parts (reads the Draco files). Run from the repo root: node tests/tear.test.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readKnee, readTear } from '../tools/parts/kneeglb.mjs';
import { tearModel, vertexOffset, tearDist, dragStep, pointAt, fragRegion, fragReach, DRAG } from '../js/tearmath.js';
import { meniscusBuzz, MEN_BUZZ } from '../js/contactmath.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL', msg); } };
const mm = x => (x * 1000).toFixed(2);

const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/tears.json'), 'utf8'));
const { sdf } = await readKnee();
const M = sdf.fields.menisci, men = q => M.dist(q[0], q[1], q[2]);

ok(list.tears.length === 18, `18 tears (3 types × 2 menisci × 3 places), got ${list.tears.length}`);
const edgeCheck = idx => { const und = new Map(); for (let t = 0; t < idx.length; t += 3) for (const [u, v] of [[idx[t], idx[t + 1]], [idx[t + 1], idx[t + 2]], [idx[t + 2], idx[t]]]) { const k = u < v ? u * 4194304 + v : v * 4194304 + u; und.set(k, (und.get(k) || 0) + 1); } let bad = 0; for (const c of und.values()) if (c !== 2) bad++; return bad; };

for (const t of list.tears) {
  const { pos: P, uv: UV, idx } = await readTear(t.file);
  const nv = P.length / 3, W = new Float32Array(nv), A = new Float32Array(nv);
  for (let i = 0; i < nv; i++) { W[i] = UV[2 * i]; A[i] = UV[2 * i + 1] * 0.1; }   // a/100 mm -> m
  ok(edgeCheck(idx) === 0, `${t.id}: closed surface after Draco`);
  ok(t.counts.tris >= t.counts.origTris, `${t.id}: no triangles lost (${t.counts.tris} >= ${t.counts.origTris})`);
  const moving = W.reduce((s, w) => s + (w !== 0), 0);
  ok(moving > 1000, `${t.id}: moving part ${moving} vertices`);
  for (const disp of t.type === 'bucket' ? [false, true] : [false]) {
    const m = tearModel(t, 1, disp), stLo = m.rest.slice(), stHi = m.radial ? [1, 1] : [disp ? 0 : 1];
    if (m.frag) fragReach(m, P, W, A);   // as js/tear.js (the "far from the fragment" shortcut)
    // the drawn surface vs the touch distance: moved vertices lie on the torn meniscus surface (±0.8 mm: field accuracy).
    // free = the touch says "no tissue" where tissue is drawn (the probe would pass through it): under 1.5 %. inside = a
    // drawn point lies inside other torn tissue (the displaced handle folds over itself where it turns at its ends): under 5 %.
    for (const st of [stLo, stHi]) {
      let worst = 0, cnt = 0, free = 0, inside = 0;
      for (let i = 0; i < nv; i += 7) {
        if (W[i] === 0) continue;
        const p = [P[3 * i], P[3 * i + 1], P[3 * i + 2]], off = vertexOffset(m, st, p, W[i], A[i]), q = [p[0] + off[0], p[1] + off[1], p[2] + off[2]];
        const d = tearDist(m, st, q, men).d; cnt++;
        if (d > 0.0008) { free++; worst = Math.max(worst, d); } else if (d < -0.0008) inside++;
      }
      ok(free / cnt < 0.015 && inside / cnt < 0.05, `${t.id}${disp ? ' displaced' : ''} state ${st}: moved surface vs touch distance: free ${(100 * free / cnt).toFixed(1)} % (worst ${mm(worst)} mm), inside ${(100 * inside / cnt).toFixed(1)} %`);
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
// haptics: moving a held torn part buzzes (on its own); nothing held, nothing touched: no buzz
ok(meniscusBuzz({}, 1, 0, 20) !== null, 'buzz while a held torn part moves');
ok(meniscusBuzz({}, 1, 0, 0) === null, 'no buzz without meniscus contact or movement');
ok(DRAG.releaseM > DRAG.takeM, 'let-go distance > take distance');

console.log(`${n - fails}/${n} tear checks passed`);
process.exit(fails ? 1 : 0);
