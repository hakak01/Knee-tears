// knee-tears fine-tune (owner request 20 Dec 2026): the maths of js/finetunemath.js + its use by the probe (probemath
// effective) and the hand swap (hands.js). No npm install needed. Run from the repo root:  node tests/finetune.test.mjs
// Checks: no fine-tune = the calibration exactly; adjFrom reads back any applied fine-tune; hip style arrows (red = right,
// green = up, blue = along the rod) at right angles; a move step = 1 mm (coarse 5 mm) along the arrow; a turn step keeps the
// tip and turns 0.5° (coarse 2°) the right way round the ring; limits; the probe uses the same fine-tune; the hand swap bakes the fine-tune in and brings it back.
import { STEP, LIMIT, MOVES, TURNS, basis, adjAxis, applyAdj, adjFrom, adjSize, arrows, moveStep, turnStep } from '../js/finetunemath.js';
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

// ---- 3. hip style arrows and steps
const A = arrows(d0);
ok(near(A.blue, d0, 1e-12) && Math.abs(dot(A.red, A.green)) < 1e-12 && Math.abs(dot(A.red, A.blue)) < 1e-12 && Math.abs(dot(A.green, A.blue)) < 1e-12,
  'arrows: blue along the rod (out), red / green at right angles');
ok(A.red[0] > 0.9 && A.green[1] > 0.9, 'arrows: rod pointing forward -> red = right, green = up (grip frame)');
for (const id of MOVES) {
  const t = moveStep(tip0, d0, id, 1, false), tc = moveStep(tip0, d0, id, -1, true);
  ok(near(sub(t.tip, tip0), A[id].map(x => x * 0.001), 1e-12) && near(t.axis, d0, 1e-12) && near(sub(tc.tip, tip0), A[id].map(x => -x * 0.005), 1e-12),
    `move ${id}: + = 1 mm the way the arrow points, coarse − = 5 mm back, direction kept`);
}
for (const [ring, way] of [['red', A.green], ['green', A.red]]) {
  const t = turnStep(tip0, d0, ring, 1, false), L = 0.15;
  const end0 = tip0.map((x, i) => x - L * d0[i]), end1 = t.tip.map((x, i) => x - L * t.axis[i]);
  ok(near(t.tip, tip0) && Math.abs(deg(t.axis, d0) - STEP.deg) < 1e-9 && dot(sub(end1, end0), way) > 0 && Math.abs(dot(t.axis, A[ring])) < 1e-12,
    `turn ${ring} ring +: tip kept, rod turned ${STEP.deg}° about the ${ring} arrow, hand end moved toward ${ring === 'red' ? 'green (up)' : 'red (right)'}`);
}
const tc = turnStep(tip0, d0, 'green', -1, true);
ok(Math.abs(deg(tc.axis, d0) - STEP.coarseDeg) < 1e-9, `coarse turn = ${STEP.coarseDeg}°`);
ok(MOVES.length === 3 && TURNS.length === 2, '3 arrows, 2 rings');
ok(near(arrows([0, 1, 0]).blue, [0, 1, 0]) && Math.abs(dot(arrows([0, 1, 0]).red, [0, 1, 0])) < 1e-12, 'a rod along grip up still gets arrows');
// steps add up through adjFrom (as the app does: step -> adjFrom -> applyAdj -> step ...)
let a = { adjMM: [0, 0, 0], adjDeg: [0, 0] };
for (let k = 0; k < 4; k++) { const n = applyAdj(tip0, d0, a.adjMM, a.adjDeg), s = turnStep(n.tip, n.axis, 'red', 1, false); a = adjFrom(tip0, d0, s.tip, s.axis); }
for (let k = 0; k < 3; k++) { const n = applyAdj(tip0, d0, a.adjMM, a.adjDeg), s = moveStep(n.tip, n.axis, 'red', 1, false); a = adjFrom(tip0, d0, s.tip, s.axis); }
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
