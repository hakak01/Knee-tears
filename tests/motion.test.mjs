// Node test, Kn33-box phase 2b: knee motion from oks003's robot data (models/knee/motion.json, js/kneemotion.js,
// js/posefit.js solvePose with the table). Reads knee.glb: needs `cd tools/parts && npm install`. Run: node tests/motion.test.mjs
import { readFileSync } from 'node:fs';
import { readKnee } from '../tools/parts/kneeglb.mjs';
import { buildPoseModel, solvePose, vertexNormals, pickNormals, poseParams, useShaft, shaftDir, useTable, mul4, invRigid, lerpParams, POSE_IDS, PM } from '../js/posefit.js';
import { motionAt, laxityAt, stressedAt, slerp } from '../js/kneemotion.js';
import { apply4 } from '../js/kneemath.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const motion = JSON.parse(readFileSync(new URL('../models/knee/motion.json', import.meta.url)));
const k = await readKnee(), P = k.parts, F = k.sdf.fields, tib = k.man.tibia, n = k.man.numbers;
const cat = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
const V = P.femoral_cartilage.pos;
const m = buildPoseModel({ tib, cartV: V, cartN: pickNormals(V, vertexNormals(V, P.femoral_cartilage.idx), tib), femV: P.femur.pos, tibV: P.tibia.pos,
  patV: cat(P.patella.pos, P.patellar_cartilage.pos), patCartV: P.patellar_cartilage.pos, level: false,
  tibDist: (x, y, z) => F.tibia.dist(x, y, z), femDist: (x, y, z) => F.femur.dist(x, y, z) });
useShaft(m, shaftDir(tib, n.mriFlexionDeg, n.femurCoronalDeg));
m.motion = motion; useTable(true);

// 1. the table: 19 rows 0..90°, unit quaternions, laxity at 0/30/60/90
const R = motion.rows;
ok(R.length === 19 && R[0].flex === 0 && R[18].flex === 90 && R.every(r => Math.abs(Math.hypot(...r.q) - 1) < 1e-5), `table: ${R.length} rows, 0–90° every 5°`);
ok(motion.laxity.flex.join() === '0,30,60,90' && motion.laxity.valgusDeg.every(v => v > 1 && v < 12) && motion.laxity.varusDeg.every(v => v > 1 && v < 12),
  `laxity valgus ${motion.laxity.valgusDeg.join(' / ')}°, varus ${motion.laxity.varusDeg.join(' / ')}° at 0/30/60/90°`);

// 2. every 5°: both compartments touch (femoral cartilage on the tibia + its cartilage): overlap ≤ 0.5 mm, gap ≤ 1 mm
const comp = Fm => { const r = { med: Infinity, lat: Infinity };
  for (let i = 0; i < V.length; i += 3) { const q = apply4(Fm, [V[i], V[i + 1], V[i + 2]]); if (Math.hypot(q[0], q[2]) > 0.04 || q[1] > 0.02) continue;
    const d = F.tibia.dist(...q), s = V[i] >= 0 ? 'med' : 'lat'; if (d < r[s]) r[s] = d; }
  return { med: r.med * 1000, lat: r.lat * 1000 }; };
let worstOv = 0, worstGap = 0;
for (let f = 0; f <= 90; f += 5) { const c = comp(motionAt(motion, f).F); worstOv = Math.max(worstOv, -c.med, -c.lat); worstGap = Math.max(worstGap, c.med, c.lat); }
ok(worstOv <= 0.5 && worstGap <= 1, `every 5°: deepest overlap ${worstOv.toFixed(2)} mm (≤ 0.5), largest gap ${worstGap.toFixed(2)} mm (≤ 1) (knee SDF)`);

// 3. blending between rows: halfway pose lies between its neighbours
const h = motionAt(motion, 42.5), a = motionAt(motion, 40), b = motionAt(motion, 45);
const between = [0, 1, 2].every(i => h.F[12 + i] >= Math.min(a.F[12 + i], b.F[12 + i]) - 1e-9 && h.F[12 + i] <= Math.max(a.F[12 + i], b.F[12 + i]) + 1e-9);
const c425 = comp(h.F);
ok(between && Math.abs(h.flex - 42.5) < 1e-9 && -c425.med <= 0.5 && -c425.lat <= 0.5, `42.5° = blend of 40° and 45° (overlap ${Math.max(-c425.med, -c425.lat).toFixed(2)} mm)`);

// 4. solvePose with the table: flexion, contact, patella (tendon kept, not in the femur), stress positions
const cfg = { flexDeg: 60, stressPct: 100, valgusFlexDeg: 25 };
const ang = (Fm, Pm) => { const M = mul4(invRigid(Fm), Pm); return Math.acos(Math.min(1, (M[0] + M[5] + M[10] - 1) / 2)) * 180 / Math.PI; };
let tendon = 0, patIn = Infinity, prevPhi = null, prevAng = -1, mono = true;
const rows = [];
for (let f = 0; f <= 90; f += 10) {   // as the app: each solve starts from the last patella turn
  const r = solvePose(m, { flex: f, open: 0, turn: 0 }, { prevPhi }); prevPhi = r.phi;
  const pa = ang(r.F, r.P); if (pa < prevAng) mono = false; prevAng = pa;
  tendon = Math.max(tendon, Math.abs(r.tendonErrMM));
  const rel = mul4(invRigid(r.F), r.P);   // patella in the femur's own frame
  for (let i = 0; i < P.patellar_cartilage.pos.length; i += 6) { const q = apply4(rel, [P.patellar_cartilage.pos[i], P.patellar_cartilage.pos[i + 1], P.patellar_cartilage.pos[i + 2]]); patIn = Math.min(patIn, F.femur.dist(...q)); }
  rows.push(`${f}°: tibial rotation ${r.rotDeg.toFixed(1)}°, patella turned ${ang(r.F, r.P).toFixed(0)}° on the femur`);
}
console.log('     ' + rows.join('\n     '));
ok(tendon < 0.1, `patellar tendon length kept 0–90° (worst ${tendon.toFixed(3)} mm)`);
let pat0 = Infinity;   // the MRI patella on the femur, same dense samples
for (let i = 0; i < P.patellar_cartilage.pos.length; i += 6) pat0 = Math.min(pat0, F.femur.dist(P.patellar_cartilage.pos[i], P.patellar_cartilage.pos[i + 1], P.patellar_cartilage.pos[i + 2]));
ok(patIn > pat0 - 0.0005 && mono, `patella seated on the femur as in the MRI (deepest ${(patIn * 1000).toFixed(2)} mm, MRI ${(pat0 * 1000).toFixed(2)} mm), turning steadily`);
const fl = solvePose(m, poseParams('flex90', cfg, m.restFlex)), ex = solvePose(m, poseParams('ext', cfg, m.restFlex));
ok(Math.abs(fl.flexDeg - 60) < 1e-6 && Math.abs(ex.flexDeg) < 1e-6, `Flexion position follows the slider (60°); extension = the robot's 0°`);
const vg = solvePose(m, poseParams('valgus', cfg, m.restFlex)), L25 = laxityAt(motion, 25), cv = comp(vg.F);
ok(Math.abs(vg.laxDeg - L25.valgus) < 1e-6 && cv.med > 2 && cv.lat < 0.6, `valgus stress at 25°: ${vg.laxDeg.toFixed(1)}° (laxity), medial opens ${cv.med.toFixed(1)} mm, lateral ${cv.lat.toFixed(2)} mm`);
const f4 = solvePose(m, poseParams('fig4', cfg, m.restFlex)), c4 = comp(f4.F);
ok(Math.abs(f4.laxDeg + laxityAt(motion, 90).varus) < 1e-6 && c4.lat > 2 && c4.med < 0.6, `figure-of-4 at 90°: varus ${(-f4.laxDeg).toFixed(1)}°, lateral opens ${c4.lat.toFixed(1)} mm, medial ${c4.med.toFixed(2)} mm`);
const half = stressedAt(motion, 25, 0.5);
ok(Math.abs(half.laxDeg - L25.valgus / 2) < 1e-6, `stress 50 % = half the laxity (${half.laxDeg.toFixed(1)}°)`);
// femoral BONE never inside the tibia bone at any angle
let worst = Infinity;
for (let f = 0; f <= 90; f += 15) { const Fm = motionAt(motion, f).F; for (let i = 0; i < P.femur.pos.length; i += 15) worst = Math.min(worst, F.tibia.dist(...apply4(Fm, [P.femur.pos[i], P.femur.pos[i + 1], P.femur.pos[i + 2]]))); }
ok(worst > -0.0005, `femoral bone vs tibia (with its cartilage) 0–90°: closest ${(worst * 1000).toFixed(2)} mm`);
ok(Math.abs(slerp([0, 0, 0, 1], [0, 0, 0, 1], 0.3)[3] - 1) < 1e-12, 'slerp of equal quaternions');
// v4.4: the patella seat has a 2nd (wrong) solution ~8 cm further in (patella through the femur). Started from shifts in
// the valley between the two (as warm starts from earlier frames could leave it), it must always come back to the trochlea.
{ const cfg = { valgusMM: 4, varusMM: 4, valgusFlexDeg: 25, stressPct: 100 }, out = [];
  for (const id of ['ext', 'flex90']) {
    const prm = poseParams(id, cfg, m.restFlex);
    m.patR = 0; const ref = solvePose(m, prm).patShiftMM;
    for (const start of [-0.04, -0.06, -0.075, -0.09]) { m.patR = start; out.push([id, start * 1000, ref, solvePose(m, prm).patShiftMM]); }
  }
  // the patella turn: from a flipped start (the last frame's turn on the 2nd tendon root, ~80° off) it comes back
  const fl = [], dev = [];
  for (const [id, bad] of [['ext', 84], ['flex90', 161], ['fig4', 164]]) {
    const prm = poseParams(id, cfg, m.restFlex); m.patR = 0;
    const ref = solvePose(m, prm).phiDeg, got = solvePose(m, prm, { prevPhi: bad * Math.PI / 180 }).phiDeg;
    fl.push([id, ref, got]);
  }
  for (let f = 0; f <= 90; f += 10) { m.patR = 0; dev.push(solvePose(m, { flex: f, open: 0, turn: 0 }).phiDeg - 0.7 * m.sgn * -(f - m.restFlex)); }
  // knee-tears (oks008): smooth, ~0.8 × flexion + 10° (10° at 0°, 17° at 90°); a flip would be ~80° off
  ok(fl.every(([, ref, got]) => Math.abs(got - ref) < 0.5) && dev.every(d => Math.abs(d) < 20),
    `patella turn from a flipped start: ${fl.map(([id, ref, got]) => `${id} ${got.toFixed(1)}° (ref ${ref.toFixed(1)}°)`).join(', ')}; 0–90° within ${Math.max(...dev.map(Math.abs)).toFixed(1)}° of 0.7 × flexion`);
  ok(out.every(([, , ref, got]) => Math.abs(got - ref) < 0.3 && got > -30), `patella seat from far start shifts: ${out.map(([id, s, ref, got]) => `${id} ${s} -> ${got.toFixed(1)} mm (ref ${ref.toFixed(1)})`).join(', ')}`); }

// knee-tears: PM horn position (posteromedial access): 10° flexion (adjustable), valgus stress, tibia turned OUT, MCL pie-crusting
{ m.tibDistCart = (x, y, z) => F.tibia.dist(x, y, z);   // as js/main.js: compartment gaps cartilage to cartilage
  const def = poseParams('pmh', { stressPct: 100 }, m.restFlex);
  ok(POSE_IDS.length === 5 && POSE_IDS[4] === 'pmh' && def.flex === 10 && def.er === PM.erDeg && def.pc === 0 && def.open === 1 && def.turn === 0,
    `PM horn defaults: flexion ${def.flex}°, tibia turned out ${def.er}°, full valgus stress, no pie-crust`);
  const pm = (flex, er, pie) => solvePose(m, poseParams('pmh', { pmFlexDeg: flex, erDeg: er, pieCrust: pie, stressPct: 100 }, m.restFlex));
  const v0 = pm(20, 0, false), vg20 = solvePose(m, poseParams('valgus', { valgusFlexDeg: 20, stressPct: 100 }, m.restFlex));
  ok(v0.F.every((x, i) => Math.abs(x - vg20.F[i]) < 1e-12), 'PM horn with no turn-out and no pie-crust = the Valgus position at that flexion');
  // the turn: F(er) · F(0)^-1 = a 10° turn about (nearly) the tibial long axis, femur turning IN on the tibia = tibia OUT
  const v10 = pm(20, 10, false), D = mul4(v10.F, invRigid(v0.F)), angD = Math.acos(Math.min(1, (D[0] + D[5] + D[10] - 1) / 2)) * 180 / Math.PI;
  const ax = [D[6] - D[9], D[8] - D[2], D[1] - D[4]], axL = Math.hypot(...ax), upDeg = Math.acos(ax[1] / axL) * 180 / Math.PI;
  ok(Math.abs(angD - 10) < 0.05 && upDeg < 12 && Math.abs(v10.rotDeg - (v0.rotDeg - 10)) < 1e-9 && v10.erDeg === 10,
    `turn-out 10°: femur turned ${angD.toFixed(2)}° in on the tibia, ${upDeg.toFixed(1)}° off the tibial long axis; tibial rotation ${v0.rotDeg.toFixed(1)}° -> ${v10.rotDeg.toFixed(1)}° (+ = internal)`);
  const rows = [], gap = {}; let worstLat = 0, worstBone = Infinity, worstTendon = 0;
  for (const flex of [10, 20, 30]) for (const er of PM.erSteps) for (const pie of [false, true]) {
    const r = pm(flex, er, pie), c = comp(r.F); gap[`${flex}/${er}/${pie}`] = c.med;
    worstLat = Math.max(worstLat, Math.abs(c.lat)); worstTendon = Math.max(worstTendon, Math.abs(r.tendonErrMM));
    for (let i = 0; i < P.femur.pos.length; i += 15) worstBone = Math.min(worstBone, F.tibia.dist(...apply4(r.F, [P.femur.pos[i], P.femur.pos[i + 1], P.femur.pos[i + 2]])));
    if (er === 0 || er === 10) rows.push(`${flex}° turn-out ${er}° pie-crust ${pie ? 'on ' : 'off'}: medial ${c.med.toFixed(1)} mm, lateral ${c.lat.toFixed(2)} mm`);
  }
  console.log('     ' + rows.join('\n     '));
  ok([10, 20, 30].every(f => PM.erSteps.every(er => gap[`${f}/${er}/false`] > 0.8)) && [10, 20, 30].every(f => gap[`${f}/0/false`] > 2), 'valgus opens the medial side (> 2 mm with no turn-out; > 0.8 mm at any turn-out)');
  const adds = [10, 20, 30].flatMap(f => PM.erSteps.map(er => gap[`${f}/${er}/true`] - gap[`${f}/${er}/false`]));
  ok(adds.every(d => d > 2.3 && d < 3.7), `MCL pie-crusting opens the medial side ${Math.min(...adds).toFixed(1)}–${Math.max(...adds).toFixed(1)} mm more (aim 3 mm: Han 2020, Erdem 2021)`);
  ok(worstLat < 0.4 && worstBone > -0.0005 && worstTendon < 0.1, `PM horn: lateral condyle stays on the tibia (worst ${worstLat.toFixed(2)} mm), femoral bone vs tibia closest ${(worstBone * 1000).toFixed(1)} mm, tendon length kept`);
  const half = lerpParams(def, { ...def, er: 0, pc: 3 }, 0.5);
  ok(Math.abs(half.er - def.er / 2) < 1e-9 && Math.abs(half.pc - 1.5) < 1e-9 && lerpParams({ flex: 0, open: 0, turn: 0 }, def, 1).er === def.er, 'moving into / out of PM horn blends the turn-out and the pie-crust opening'); }
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
