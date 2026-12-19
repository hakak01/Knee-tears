// knee-tears repair R1: the shared repair engine (js/repairmath.js + the hold in js/tearmath.js). Needs `npm install` in
// tools/parts (reads the Draco files). Run from the repo root: node tests/repair.test.mjs
// Checks: needle pass analysis (enters / leaves, surface, crosses the tear, bites, angle, capsule exit), stitch kinds
// (vertical / horizontal / oblique), spacing, the tie hold (mesh, touch distance, probe drag), bucket-handle only reduced,
// radial tears, needle haptics, the suture loop, speed.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { readKnee, readTear } from '../tools/parts/kneeglb.mjs';
import { parseSDF } from '../js/sdf.js';
import { tearModel, tearDist, vertexOffset, dragStep, pointAt, fragLineAt, V } from '../js/tearmath.js';
import { analysePass, makeStitch, spacingOf, holdFn, needleBuzz, debugPasses, loopPath, tearLocal, REPAIR } from '../js/repairmath.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL', msg); } };
const f1 = x => (x === null || x === undefined ? '—' : x.toFixed(1));
const { add, sub, mul, nrm, crs, dot } = V;

const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/tears.json'), 'utf8'));
const { sdf } = await readKnee();
const M = sdf.fields.menisci, men = q => M.dist(q[0], q[1], q[2]);
const raw = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'models/knee/soft_cavity.bin')));
const CAV = parseSDF(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)).fields.cavity, cavity = k => CAV.dist(k[0], k[1], k[2]);
const env = (m, state, shiftZ = 0) => ({ m, state, men, shiftZ, cavity });
const distOf = (m, state) => r => tearDist(m, state, r, men).d;
/** The meniscus along n through b: { lo, hi, T } (rest points on its lower / upper surface). */
function column(dist, b, nn) {
  let best = null, cur = null;
  for (let h = -0.01; h <= 0.0101; h += 0.0001) {
    const inside = dist(add(b, mul(nn, h))) < 0;
    if (inside) { if (!cur) cur = [h, h]; else cur[1] = h; }
    else if (cur) { if (!best || cur[1] - cur[0] > best[1] - best[0]) best = cur; cur = null; }
  }
  return best && { lo: add(b, mul(nn, best[0])), hi: add(b, mul(nn, best[1])), T: best[1] - best[0] };
}
const fragAxes = (m, a) => { const L = fragLineAt(m, a); return { p: L.p, out: mul(nrm(crs(m.n, L.t)), m.frag.orient) }; };

// ---------- 1. debug vertical stitch on every longitudinal / bucket-handle tear ----------
let worstMs = 0;
for (const t of list.tears.filter(x => x.type === 'long' || x.type === 'bucket')) {
  const m = tearModel(t, 1), st = m.rest.slice(), F = m.frag, a = (F.a0 + F.a1) / 2;
  const t0 = performance.now();
  const P = debugPasses(m, distOf(m, st), a), R = P ? P.map(p => analysePass(env(m, st), p)) : [];
  worstMs = Math.max(worstMs, (performance.now() - t0) / 2);
  ok(P && R.every(r => r.ok), `${t.id}: debug passes found and analysed`);
  if (!P || !R.every(r => r.ok)) continue;
  const [u, l] = R, s = makeStitch(m, u, l);
  ok(u.surface === 'upper' && l.surface === 'lower', `${t.id}: passes enter the upper / lower surface (${u.surface} / ${l.surface})`);
  ok(u.crosses && l.crosses, `${t.id}: both passes cross the tear`);
  ok(R.every(r => r.cross.bites[0].side === 'move' && r.cross.bites[1].side === 'rim'), `${t.id}: through the inner part, then the rim`);
  ok(R.every(r => Math.abs(r.cross.bites[0].mm - 3) < 0.5 && r.cross.bites[1].mm > 0.5), `${t.id}: bites inner ${R.map(r => f1(r.cross.bites[0].mm)).join('/')} mm (3 asked), rim ${R.map(r => f1(r.cross.bites[1].mm)).join('/')} mm`);
  ok(R.every(r => r.cross.angleDeg > 85), `${t.id}: straight across the tear (${R.map(r => f1(r.cross.angleDeg)).join('/')}°)`);
  ok(R.every(r => Math.abs(r.cross.a - a) < 0.0003 && Math.abs(r.a - a) < 0.0006), `${t.id}: crosses where asked along the tear`);
  ok(R.every(r => r.capsule && r.capsuleMM > 0 && r.capsuleMM < 25 && cavity(r.capsule) > 0.0015), `${t.id}: capsule exit ${R.map(r => f1(r.capsuleMM)).join('/')} mm past the meniscus`);
  ok(R.every(r => r.inMM > 2 && r.inMM < 15 && r.skin === null), `${t.id}: ${R.map(r => f1(r.inMM)).join('/')} mm inside the meniscus; no skin yet (R2)`);
  ok(s.kind === 'vertical' && s.holds && !s.warn.length, `${t.id}: vertical stitch that holds (${s.kind}, ${s.warn.join('; ')})`);
  // the suture loop: round the free edge, never inside the tissue, continuous
  const dist = distOf(m, st), L = tearLocal(m, u.track[0]), loop = loopPath(dist, u.track[0], l.track[0], false, mul(L.out, -1), 0.0002);
  const minD = Math.min(...loop.slice(1, -1).map(dist)), maxStep = Math.max(...loop.slice(1).map((p, i) => Math.hypot(...sub(p, loop[i])))), inner = Math.min(...loop.map(p => tearLocal(m, p).g));
  ok(minD > 0.0001 && maxStep < 0.0008, `${t.id}: suture loop outside the tissue (closest ${f1(minD * 1000)} mm) and continuous (step ${f1(maxStep * 1000)} mm)`);
  ok(inner < L.g - 0.002, `${t.id}: loop goes round the inner part's free edge (${f1(-inner * 1000)} mm from the tear)`);
}
ok(worstMs < 60, `pass analysis ${f1(worstMs)} ms per pass (Node)`);

// ---------- 2. other passes on the medial body longitudinal tear ----------
const tL = list.tears.find(x => x.id === 'long-m-body'), mL = tearModel(tL, 1), stL = [0], FL = mL.frag, aMid = (FL.a0 + FL.a1) / 2, dL = distOf(mL, stL);
{
  const miss = analysePass(env(mL, stL), [[0, 0.03, 0.02], [0.01, 0.03, 0.03]]);
  ok(!miss.ok && /misses/.test(miss.why), `a pass far away misses the meniscus (${miss.why})`);
  // straight down through the inner part only (no crossing)
  const { p, out } = fragAxes(mL, aMid), b = add(p, mul(out, -0.003));
  const down = analysePass(env(mL, stL), [add(b, mul(mL.n, 0.008)), add(b, mul(mL.n, -0.008))]);
  ok(down.ok && !down.crosses && down.entry.surface === 'upper' && down.exit.surface === 'lower', `a vertical pass through the inner part: enters upper, leaves lower, does not cross (${down.entry.surface} / ${down.exit.surface}, crosses ${down.crosses})`);
  // across the rim beyond the tear's end (intact meniscus): no crossing
  const e = fragAxes(mL, FL.a0 - 0.004), c = column(dL, e.p, mL.n), mid = add(c.lo, mul(mL.n, c.T / 2));
  const end = analysePass(env(mL, stL), [add(mid, mul(e.out, -0.008)), add(mid, mul(e.out, 0.02))]);
  ok(end.ok && !end.crosses, `a pass 4 mm beyond the tear's end does not cross it (crosses ${end.crosses})`);
  // stitch kinds
  const P0 = debugPasses(mL, dL, aMid), P15 = debugPasses(mL, dL, aMid + 0.0015), P4 = debugPasses(mL, dL, aMid + 0.004);
  const A = (P, i) => analysePass(env(mL, stL), P[i]);
  const s15 = makeStitch(mL, A(P0, 0), A(P15, 1)), sH = makeStitch(mL, A(P0, 0), A(P4, 0)), sO = makeStitch(mL, A(P0, 0), A(P4, 1));
  ok(s15.kind === 'vertical', `upper + lower bites 1.5 mm apart = vertical (${s15.kind}, ${f1(s15.alongMM)} mm)`);
  ok(sH.kind === 'horizontal' && sH.holds && Math.abs(sH.hi - sH.lo - 0.004) < 0.0003, `two upper bites 4 mm apart = horizontal (${sH.kind}), spans ${f1((sH.hi - sH.lo) * 1000)} mm`);
  ok(sO.kind === 'oblique' && sO.warn.some(w => /vertical/.test(w)), `upper + lower bites 4 mm apart = oblique (${sO.kind}: ${sO.warn.join('; ')})`);
  const sX = makeStitch(mL, A(P0, 0), down);
  ok(!sX.holds && sX.warn.some(w => /pass 2 does not cross/.test(w)), `a stitch with a pass that misses the tear does not hold (${sX.warn.join('; ')})`);
  // horizontal stitch loop: straight on the upper surface, outside the tissue
  const p1 = A(P0, 0), p2 = A(P4, 0), lp = loopPath(dL, p1.track[0], p2.track[0], true, [0, 0, 0], 0.0002);
  ok(Math.min(...lp.slice(1, -1).map(dL)) > 0.0001 && lp.length > 5, 'horizontal stitch loop lies on the surface, outside the tissue');
}

// ---------- 3. spacing ----------
{
  const mk = (...as) => as.map(a => ({ a }));
  const s4 = spacingOf(mk(0.010, 0.014, 0.018)), s8 = spacingOf(mk(0.010, 0.018, 0.026)), sU = spacingOf(mk(0.018, 0.010, 0.014));
  ok(s4.every(x => x.ok) && Math.abs(s4[1].prevMM - 4) < 1e-6 && Math.abs(s4[1].nextMM - 4) < 1e-6 && s4[0].prevMM === null, 'stitches 4 mm apart: spacing 4 mm, within the aim');
  ok(s8.every(x => !x.ok), 'stitches 8 mm apart: outside the aim (3-5 mm)');
  ok(Math.abs(sU[0].prevMM - 4) < 1e-6 && sU[0].nextMM === null && sU[1].prevMM === null, 'spacing follows the place along the tear, not the order made');
}

// ---------- 4. the hold: numbers ----------
{
  const h = holdFn([{ tied: true, holds: true, lo: 0.02, hi: 0.02 }, { tied: false, holds: true, lo: 0.04, hi: 0.04 }, { tied: true, holds: false, lo: 0.06, hi: 0.06 }]);
  ok(h(0.02) === 1 && h(0.0224) === 1 && h(0.0176) === 1, 'tied stitch holds within 2.5 mm');
  ok(h(0.0227) > 0 && h(0.0227) < 1 && h(0.0231) === 0, `then free within ${REPAIR.rampMM} mm (2.7 mm: ${h(0.0227).toFixed(2)}, 3.1 mm: ${h(0.0231)})`);
  ok(h(0.04) === 0 && h(0.06) === 0, 'untied stitches and stitches that miss the tear hold nothing');
  ok(holdFn([{ tied: false, holds: true, lo: 0, hi: 0 }]) === null, 'no tied stitch: no hold');
}

// ---------- 5. the hold on the drawn mesh, the touch distance and the probe drag (longitudinal, medial body) ----------
{
  const { pos: P, uv: UV } = await readTear(tL.file);
  const nv = P.length / 3, W = new Float32Array(nv), A = new Float32Array(nv);
  for (let i = 0; i < nv; i++) { W[i] = UV[2 * i]; A[i] = UV[2 * i + 1] * 0.1; }
  const tie = sp => { const S = [-1, 0, 1].map(k => ({ tied: true, holds: true, lo: aMid + k * sp, hi: aMid + k * sp })); mL.hold = holdFn(S); };
  const moveAt = (lo, hi) => { let mx = 0; for (let i = 0; i < nv; i += 3) { if (!(W[i] > 0.3) || A[i] < lo || A[i] > hi) continue; mx = Math.max(mx, Math.hypot(...vertexOffset(mL, [1], [P[3 * i], P[3 * i + 1], P[3 * i + 2]], W[i], A[i]))); } return mx * 1000; };
  const free0 = moveAt(aMid + 0.0035, aMid + 0.0045);
  tie(0.004);
  const held4 = moveAt(aMid - 0.0065, aMid + 0.0065);
  tie(0.008);
  const held8 = moveAt(aMid - 0.0025, aMid + 0.0025), gap8 = moveAt(aMid + 0.0037, aMid + 0.0043);
  ok(free0 > 1, `no stitches: the inner part lifts (${f1(free0)} mm)`);
  ok(held4 === 0, `3 tied stitches 4 mm apart: nothing moves between them (${f1(held4)} mm)`);
  ok(held8 === 0 && gap8 > 0.8 * free0, `3 tied stitches 8 mm apart: held at each (${f1(held8)} mm), opens between them (${f1(gap8)} of ${f1(free0)} mm)`);
  // touch distance at state 1 (lifted): at a held place the inner part is still in its bed; in the gap it has lifted out
  const bedAt = a => { const { p, out } = fragAxes(mL, a), c = column(dL, add(p, mul(out, -0.002)), mL.n); return add(c.lo, mul(mL.n, c.T / 2)); };
  const bH = bedAt(aMid + 0.008), bG = bedAt(aMid + 0.004);
  ok(tearDist(mL, [1], bH, men).d < 0, `lifted, tied: the inner part at a stitch is still solid in its bed (${f1(tearDist(mL, [1], bH, men).d * 1000)} mm)`);
  ok(tearDist(mL, [1], bG, men).d > 0, `lifted, tied 8 mm apart: half way between stitches its bed is empty (${f1(tearDist(mL, [1], bG, men).d * 1000)} mm)`);
  // probe drag: a tip on top of the held inner part is not taken; between stitches it is
  const st = { state: [0], take: null, speed: 0 }, dist = p => tearDist(mL, st.state, p, men);
  const topAt = a => { const { p, out } = fragAxes(mL, a), c = column(dL, add(p, mul(out, -0.002)), mL.n); return add(c.hi, mul(mL.n, -0.0002)); };
  let ev = dragStep(mL, st, topAt(aMid), 1 / 72, dist);
  ok(!ev.includes('take'), `the probe cannot take the inner part at a tied stitch (${ev})`);
  dragStep(mL, st, null, 1 / 72, dist);
  ev = dragStep(mL, st, topAt(aMid + 0.004), 1 / 72, dist);
  ok(ev.includes('take'), `...but takes it half way between stitches 8 mm apart (${ev})`);
  if (st.take) {
    const q = st.take.q, a = st.take.a;
    for (let f = 1; f <= 30; f++) dragStep(mL, st, pointAt(mL, 0, f / 30, q, a), 1 / 72, dist);
    ok(st.state[0] > 0.5, `...and lifts it there (state ${st.state[0].toFixed(2)})`);
  }
  mL.hold = null;
  ok(Math.abs(moveAt(aMid + 0.0035, aMid + 0.0045) - free0) < 1e-9, 'hold removed: moves as before');
}

// ---------- 6. bucket-handle: passes only when reduced ----------
{
  const t = list.tears.find(x => x.id === 'bucket-m-body'), m = tearModel(t, 1, true), F = m.frag, a = (F.a0 + F.a1) / 2;
  const P = debugPasses(tearModel(t, 1), distOf(tearModel(t, 1), [0]), a);
  const r = analysePass(env(m, [1]), P[0]);
  ok(!r.ok && /not reduced/.test(r.why), `displaced bucket-handle: the pass does not count (${r.why})`);
  ok(analysePass(env(m, [0]), P[0]).crosses, 'reduced bucket-handle: it counts and crosses the tear');
}

// ---------- 7. radial tear (medial body): a pass across the split ----------
{
  const t = list.tears.find(x => x.id === 'radial-m-body'), m = tearModel(t, 1), r = m.radial, st = [0, 0], d = distOf(m, st);
  const aS = r.aIn + 0.4 * (r.a1 - r.aIn), base = add(r.M0, mul(r.N, aS)), c0 = column(d, add(base, mul(r.T, 0.003)), m.n), c1 = column(d, add(base, mul(r.T, -0.003)), m.n), cm = column(d, add(base, mul(r.T, 0.0006)), m.n);
  const up = 0.001, path = [add(c0.hi, mul(m.n, up)), add(add(cm.lo, mul(m.n, cm.T * 0.5)), mul(r.T, -0.0006)), add(c1.hi, mul(m.n, up))];
  const p = analysePass(env(m, st), path);
  ok(p.ok && p.crosses && p.surface === 'upper', `radial: a pass from one lip to the other crosses the split (crosses ${p.crosses}, ${p.surface})`);
  ok(p.cross && p.cross.bites[0].side === 'plus' && p.cross.bites[1].side === 'minus', `radial: front lip then back lip (${p.cross && p.cross.bites.map(b => b.side)})`);
  ok(p.cross && p.cross.angleDeg > 80 && Math.abs(p.cross.a - aS) < 0.0005, `radial: ${f1(p.cross && p.cross.angleDeg)}° to the split, at ${f1(p.cross && (p.cross.a - r.aIn) * 1000)} mm from the free edge`);
  const beyond = add(r.M0, mul(r.N, r.a1 + 0.002)), cb = column(d, beyond, m.n), mid = add(cb.lo, mul(m.n, cb.T / 2));
  ok(!analysePass(env(m, st), [add(mid, mul(r.T, 0.006)), add(mid, mul(r.T, -0.006))]).crosses, 'radial: a pass beyond the crack tip (intact rim) does not cross');
  // the rest gap at the free edge closes where a tied stitch holds it
  const gapPt = add(add(r.M0, mul(r.N, r.aIn + 0.0008)), mul(m.n, 0)), cg = column(d, add(gapPt, mul(r.T, 0.002)), m.n), g0 = add(gapPt, mul(m.n, dot(sub(add(cg.lo, mul(m.n, cg.T / 2)), gapPt), m.n)));
  const open = tearDist(m, st, g0, men).d;
  m.hold = holdFn([{ tied: true, holds: true, lo: r.aIn + 0.0015, hi: r.aIn + 0.0015 }]);
  const shut = tearDist(m, st, g0, men).d, off = Math.hypot(...vertexOffset(m, st, add(g0, mul(r.T, 0.0005)), 0.9, r.aIn + 0.0008));
  ok(open > 0 && shut < 0 && off === 0, `radial: the split's rest gap at the free edge is open (${f1(open * 1000)} mm), tied = closed (${f1(shut * 1000)} mm), lip vertices stay (${off})`);
  m.hold = null;
}

// ---------- 8. needle haptics ----------
ok(needleBuzz(-0.5, 20) && needleBuzz(-0.5, 20)[0] > 0, 'needle inside the meniscus and moving: buzz');
ok(needleBuzz(-0.5, 1) === null && needleBuzz(0.5, 20) === null, 'needle still, or outside the meniscus: no buzz');

console.log(fails ? `${fails} of ${n} repair checks FAILED` : `${n}/${n} repair checks passed`);
process.exit(fails ? 1 : 0);
