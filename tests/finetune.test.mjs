// knee-tears fine-tune (owner request 20 Dec 2026): the maths of js/finetunemath.js + its use by the probe (probemath
// effective) and the hand swap (hands.js). No npm install needed. Run from the repo root:  node tests/finetune.test.mjs
// Checks: no fine-tune = the calibration exactly; adjFrom reads back any applied fine-tune; each step row moves the rod the
// right way by 1 mm / 0.5° (coarse 5 mm / 2°), the "hand end" rows keep the tip; a rod pointing along the screen direction is
// refused; limits; the probe uses the same fine-tune; the hand swap bakes the fine-tune in and brings it back.
import { STEP, LIMIT, ROWS, basis, adjAxis, applyAdj, adjFrom, adjSize, stepPose } from '../js/finetunemath.js';
import { effective, baseOf } from '../js/probemath.js';
import { swapHands, scopeFromProbe, probeFromScope } from '../js/hands.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, e = 1e-9) => a.every((x, i) => Math.abs(x - b[i]) <= e);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => a.map((x, i) => x - b[i]);
const len = a => Math.hypot(...a);
const deg = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / len(a) / len(b)))) * 180 / Math.PI;
const unit = a => a.map(x => x / len(a));

// a scope rod: tip 165 mm out, pointing forward and a little down
const tip0 = [0.004, -0.03, -0.16], d0 = unit([0.02, -0.25, -1]);

// ---- 1. no fine-tune = the calibration
const e0 = applyAdj(tip0, d0);
ok(near(e0.tip, tip0) && near(e0.axis, d0, 1e-12), 'no fine-tune: tip and axis exactly as calibrated');
const B = basis(d0);
ok(Math.abs(dot(B.r, B.d)) < 1e-12 && Math.abs(dot(B.u, B.d)) < 1e-12 && Math.abs(dot(B.r, B.u)) < 1e-12 && B.u[1] > 0.9, 'basis: right / up at right angles to the rod, up ~ grip up');
ok(near(basis([0, 1, 0]).r.map(Math.abs), [1, 0, 0], 1e-12), 'basis: a rod along grip up still gets a basis');

// ---- 2. read back
let worst = 0;
for (const [mm, an] of [[[1, -2, 3], [0.5, -1]], [[-10, 4, 0.3], [7, 12]], [[0, 0, 0], [-20, 3.5]], [[25, -30, 12], [0, 0]]]) {
  const e = applyAdj(tip0, d0, mm, an), r = adjFrom(tip0, d0, e.tip, e.axis);
  worst = Math.max(worst, ...r.adjMM.map((x, i) => Math.abs(x - mm[i])), ...r.adjDeg.map((x, i) => Math.abs(x - an[i])));
}
ok(worst < 0.006, `adjFrom reads back the applied fine-tune (worst ${worst.toFixed(4)}, rounding 0.01)`);
ok(Math.abs(deg(adjAxis(d0, [10, 0]), d0) - 10) < 1e-9 && Math.abs(deg(adjAxis(d0, [0, -7]), d0) - 7) < 1e-9, 'tilt 10° / turn −7° turn the rod by exactly that');
ok(dot(sub(adjAxis(d0, [5, 0]), d0), B.u) > 0 && dot(sub(adjAxis(d0, [0, 5]), d0), B.r) > 0, 'tilt + = tip direction up, turn + = right');
const big = adjFrom(tip0, d0, tip0.map((x, i) => x + [0.2, 0, 0][i]), adjAxis(d0, [80, 0]));
ok(Math.abs(len(big.adjMM) - LIMIT.mm) < 0.01 && big.adjDeg[0] === LIMIT.deg, `limits: shift ≤ ${LIMIT.mm} mm, angles ≤ ${LIMIT.deg}°`);
const z = adjSize([3, 4, 0], [0, 0]);
ok(Math.abs(z.mm - 5) < 1e-12 && z.deg < 1e-6 && Math.abs(adjSize([0, 0, 0], [3, 4]).deg - deg(adjAxis([0, 0, -1], [3, 4]), [0, 0, -1])) < 1e-9, 'adjSize: 5 mm shift, angle of the turn');

// ---- 3. steps (screen up / right given in the grip frame; head looking along the rod, a little from the right)
const view = { up: unit([0.05, 1, -0.2]), right: unit([1, -0.02, 0.1]) };
const t1 = stepPose(tip0, d0, 'along', 1, false, view);
ok(near(sub(t1.tip, tip0), d0.map(x => x * 0.001), 1e-12) && near(t1.axis, d0, 1e-12), 'along +: tip 1 mm further out along the rod, same direction');
const t2 = stepPose(tip0, d0, 'up', -1, true, view);
ok(near(sub(t2.tip, tip0), view.up.map(x => -x * 0.005), 1e-12), 'up − coarse: tip 5 mm down the screen');
const t3 = stepPose(tip0, d0, 'right', 1, false, view);
ok(near(sub(t3.tip, tip0), view.right.map(x => x * 0.001), 1e-12), 'right +: tip 1 mm right on the screen');
for (const [row, v] of [['endUp', view.up], ['endRight', view.right]]) {
  const t = stepPose(tip0, d0, row, 1, false, view), L = 0.15;
  const end0 = tip0.map((x, i) => x - L * d0[i]), end1 = t.tip.map((x, i) => x - L * t.axis[i]);
  ok(near(t.tip, tip0) && Math.abs(deg(t.axis, d0) - STEP.deg) < 1e-9 && dot(sub(end1, end0), v) > 0,
    `${row} +: tip kept, rod turned ${STEP.deg}°, hand end moved the + way`);
}
const tc = stepPose(tip0, d0, 'endRight', -1, true, view);
ok(Math.abs(deg(tc.axis, d0) - STEP.coarseDeg) < 1e-9, `coarse turn = ${STEP.coarseDeg}°`);
const along = stepPose(tip0, d0, 'endUp', 1, false, { up: d0, right: view.right });
ok(!along.ok && near(along.axis, d0, 1e-12), 'rod pointing along screen up: "hand end up" refused, nothing changed');
ok(ROWS.length === 5 && ROWS.every(r => stepPose(tip0, d0, r, 1, false, view).ok), '5 rows, all work');
// steps add up through adjFrom (as the app does: step -> adjFrom -> applyAdj -> step ...)
let a = { adjMM: [0, 0, 0], adjDeg: [0, 0] };
for (let k = 0; k < 4; k++) { const n = applyAdj(tip0, d0, a.adjMM, a.adjDeg), s = stepPose(n.tip, n.axis, 'endUp', 1, false, view); a = adjFrom(tip0, d0, s.tip, s.axis); }
for (let k = 0; k < 3; k++) { const n = applyAdj(tip0, d0, a.adjMM, a.adjDeg), s = stepPose(n.tip, n.axis, 'right', 1, false, view); a = adjFrom(tip0, d0, s.tip, s.axis); }
const fin = applyAdj(tip0, d0, a.adjMM, a.adjDeg);
ok(Math.abs(deg(fin.axis, d0) - 2) < 0.02 && Math.abs(len(sub(fin.tip, tip0)) * 1000 - 3) < 0.02, `4 turn steps + 3 move steps = ${deg(fin.axis, d0).toFixed(2)}° and ${(len(sub(fin.tip, tip0)) * 1000).toFixed(2)} mm`);

// ---- 4. the probe (left rod) uses the same fine-tune
const p = { hasTip: true, tipM: [0.01, -0.02, -0.17], hookDeg: 0, tipRmsMM: 1, swingDeg: 30, tipSamples: 400, hasAxis: true, axis: unit([0.05, -0.1, -1]),
  axisErrDeg: 0.5, twistDeg: 90, offAxisMM: 0.2, lenM: 0.16, axisApartMM: 0, adjMM: [0, 0, 0], adjDeg: [0, 0], date: 'd', axisDate: '', axisBy: 'roll' };
const pe0 = effective(p);
ok(near(pe0.tip, p.tipM) && near(pe0.axis, p.axis, 1e-12), 'probe without fine-tune: as calibrated');
p.adjMM = [1, 2, -3]; p.adjDeg = [4, -2];
const pe = effective(p), want = applyAdj(baseOf(p).tip, baseOf(p).dir, p.adjMM, p.adjDeg);
ok(near(pe.tip, want.tip) && near(pe.axis, want.axis, 1e-12) && pe.lenM === 0.16, 'probe effective = base + the same fine-tune');
const pn = { ...p, hasAxis: false };
ok(near(baseOf(pn).dir, unit(p.tipM), 1e-12), 'probe without a measured shaft: base direction grip point -> tip');

// ---- 5. hand swap: each controller keeps its rod; fine-tunes are baked in when copied, restored when swapped back
const c = { use: true, hasTip: true, tipM: [...tip0], hasAxis: true, axis: [...d0], tipRmsMM: 0.8, swingDeg: 30, tipSamples: 500, axisErrDeg: 0.5,
  twistDeg: 120, offAxisMM: 0.3, date: 'd', adjMM: [2, 0, -1], adjDeg: [1, 0.5] };
const sp = scopeFromProbe(p), spe = applyAdj(sp.tipM, sp.axis, sp.adjMM, sp.adjDeg);
ok(near(spe.tip, pe.tip, 1e-6) && near(spe.axis, pe.axis, 1e-6) && sp.adjMM.every(x => x === 0), 'probe -> scope copy: fine-tune baked in (rod in the same place), new fine-tune zero');
const ps = probeFromScope(c), pse = effective(ps), ce = applyAdj(c.tipM, c.axis, c.adjMM, c.adjDeg);
ok(near(pse.tip, ce.tip, 1e-6) && near(pse.axis, ce.axis, 1e-6) && ps.adjMM.every(x => x === 0), 'scope -> probe copy: fine-tune baked in (rod in the same place)');
const s = { calib: JSON.parse(JSON.stringify(c)), probe: JSON.parse(JSON.stringify(p)), hands: { swap: false, other: null } };
swapHands(s); swapHands(s);
ok(near(s.calib.adjMM, c.adjMM) && near(s.calib.adjDeg, c.adjDeg) && near(s.probe.adjMM, p.adjMM) && near(s.probe.adjDeg, p.adjDeg), 'swap twice: both fine-tunes come back');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
