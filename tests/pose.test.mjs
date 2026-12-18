// Node test, Kn33-box phase 2: knee positions on the TRUE knee (js/posefit.js + js/posemath.js). Reads knee.glb, so it needs
// `cd tools/parts && npm install` first. Run: node tests/pose.test.mjs
import { readKnee } from '../tools/parts/kneeglb.mjs';
import { buildPoseModel, solvePose, vertexNormals, pickNormals, poseParams, useShaft, shaftDir, useTable } from '../js/posefit.js';
import { lineWeights, blendLine, apply4 } from '../js/kneemath.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const k = await readKnee(), P = k.parts, F = k.sdf.fields, tib = k.man.tibia, n = k.man.numbers;
const cat = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
const V = P.femoral_cartilage.pos;
const m = buildPoseModel({ tib, cartV: V, cartN: pickNormals(V, vertexNormals(V, P.femoral_cartilage.idx), tib), femV: P.femur.pos, tibV: P.tibia.pos,
  patV: cat(P.patella.pos, P.patellar_cartilage.pos), patCartV: P.patellar_cartilage.pos, level: false,
  tibDist: (x, y, z) => Math.min(F.tibia.dist(x, y, z), F.menisci.dist(x, y, z)), femDist: (x, y, z) => F.femur.dist(x, y, z) });
ok(!m.error, 'pose model built' + (m.error ? ': ' + m.error : ''));
const cm = m.centre.m, cl = m.centre.l;
ok(cm.r > 0.017 && cm.r < 0.029 && cl.r > 0.017 && cl.r < 0.029 && cm.rmsMM < 0.5 && cl.rmsMM < 0.5,   // knee-tears: oks008 is a big knee (26 / 25 mm)
  `flexion-facet circles: medial ${(cm.r * 1000).toFixed(1)} mm (fit ${cm.rmsMM.toFixed(2)}), lateral ${(cl.r * 1000).toFixed(1)} mm (fit ${cl.rmsMM.toFixed(2)})`);
useShaft(m, shaftDir(tib, n.mriFlexionDeg, n.femurCoronalDeg));
ok(Math.abs(m.restFlex - n.mriFlexionDeg) < 1.5, `rest flexion from the femoral shaft ${m.restFlex.toFixed(1)}° (MRI ${n.mriFlexionDeg}°)`);
useTable(false);   // posemath's own positions (no motion table: tests/motion.test.mjs checks the table)
const cfg = { valgusMM: 4, varusMM: 4, valgusFlexDeg: 25 }, R = {};
for (const id of ['flex90', 'valgus', 'fig4']) R[id] = solvePose(m, poseParams(id, cfg, m.restFlex));
const g = R.flex90.gapMM;
ok(Math.abs(R.flex90.flexDeg - 90) < 2 && g.med < 0.5 && g.lat < 0.5 && g.med > -0.6 && g.lat > -0.6, `90°: flexion ${R.flex90.flexDeg.toFixed(1)}°, both condyles in contact (${g.med.toFixed(2)} / ${g.lat.toFixed(2)} mm)`);
ok(Math.abs(R.flex90.tendonErrMM) < 0.1, `90°: patellar tendon length kept (${R.flex90.tendonErrMM.toFixed(2)} mm)`);
ok(Math.abs(R.valgus.openMM - 4) < 0.3 && Math.abs(R.valgus.flexDeg - 25) < 2, `valgus: medial opens ${R.valgus.openMM.toFixed(1)} mm at ${R.valgus.flexDeg.toFixed(0)}°`);
ok(Math.abs(R.fig4.openMM + 4) < 0.3, `figure-of-4: lateral opens ${(-R.fig4.openMM).toFixed(1)} mm`);
// the moved femur BONE does not enter the tibia; the patella stays clear of the tibia
let worst = Infinity, pt = Infinity;
for (let i = 0; i < P.femur.pos.length; i += 9) { const q = apply4(R.flex90.F, [P.femur.pos[i], P.femur.pos[i + 1], P.femur.pos[i + 2]]); worst = Math.min(worst, F.tibia.dist(...q)); }
for (let i = 0; i < P.patella.pos.length; i += 3) { const q = apply4(R.flex90.P, [P.patella.pos[i], P.patella.pos[i + 1], P.patella.pos[i + 2]]); pt = Math.min(pt, F.tibia.dist(...q)); }
ok(worst > 0 && pt > 0.005, `90°: femoral bone ${(worst * 1000).toFixed(1)} mm off the tibia, patella ${(pt * 1000).toFixed(1)} mm off it`);
// ACL: the tibial end stays, the femoral end follows the femur
const a = P.acl.pos, w = lineWeights(a, p => F.tibia.dist(...p) - F.femur.dist(...p)), out = blendLine(a, w, R.flex90.F, new Float32Array(a.length));
let moved = 0;
for (let i = 0; i < w.length; i++) moved = Math.max(moved, Math.hypot(out[3 * i] - a[3 * i], out[3 * i + 1] - a[3 * i + 1], out[3 * i + 2] - a[3 * i + 2]));
ok(moved > 0.005 && w.some(x => x < 0.05) && w.some(x => x > 0.95), `ACL follows the femur at one end (moves up to ${(moved * 1000).toFixed(0)} mm)`);
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
