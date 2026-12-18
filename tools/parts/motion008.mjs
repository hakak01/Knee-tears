// knee-tears: knee motion table (models/knee/motion.json) for oks008, made from the oks003 robot motion that Kn33-box uses
// (tools/motion/oks003_motion.json = Kn33-box models/knee/motion.json, from tools/motion/oksmotion.py there).
// oks008 has no motion data in this repo, so its femur follows the same MOTION as oks003, fitted to oks008's own bones:
//  1. Per row (every 5° of bone flexion, 0–90°): oks003's femoral rotation, and the path of oks003's flexion facet centre
//     (FFC midpoint) scaled to this knee's size, applied about oks008's OWN flexion facet centre (FFC: sagittal circle on
//     the posterior condyles, as oksmotion.py: Iwaki 2000, Freeman & Pinskerova 2005). A fixed turn about the medial axis
//     first takes oks008's MRI flexion to oks003's, so "0°" and "90°" mean the same bone flexion.
//  2. Contact (as oksmotion.py step 3): per row the height along the tibial axis and a small coronal tilt (≤ 3°) are set
//     so both compartments just touch (deepest femoral-on-tibial cartilage overlap 0.1 mm), and a front-back shift so the
//     middle of the two contact centres follows oks003's front-back contact path (rollback) scaled to this knee.
//  Laxity (valgus / varus degrees at 0/30/60/90°), tibial rotation and valgus angle: oks003's numbers.
// Same format as Kn33-box motion.json (js/kneemotion.js reads it). Prints numbers only.
// Run after build_oks008.mjs: cd tools/parts && node motion008.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { readKnee } from './kneeglb.mjs';
import { makeDistance } from './sdfbuild.mjs';
import { qt4, mul4, turnAbout } from '../../js/kneemotion.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/motion/oks003_motion.json'), 'utf8'));
const OUT = path.join(ROOT, 'models/knee/motion.json');
// oks003 numbers (Kn33-box models/knee/manifest.json): MRI flexion of the femoral shaft, condyle + plateau width (mm)
const OKS003 = { mriFlexionDeg: 0.7, condyleWidthMM: 77.1, plateauWidthMM: 70.7 };
const TARGET_MM = 0.1, TILT_MAX = 3.0, DEG = Math.PI / 180;
const log = s => console.log(s);

const { man, parts } = await readKnee();
const n = man.numbers, size = (n.condyleWidthMM / OKS003.condyleWidthMM + n.plateauWidthMM / OKS003.plateauWidthMM) / 2;

// collision copies (invisible, simplified): tibial cartilage per compartment, tibia + femur bone for the bone check
const io = new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const cdoc = await io.read(path.join(ROOT, 'models/knee', man.collision.file)), C = {};
for (const mesh of cdoc.getRoot().listMeshes()) { const p = mesh.listPrimitives()[0]; C[mesh.getName()] = { pos: new Float32Array(p.getAttribute('POSITION').getArray()), idx: new Uint32Array(p.getIndices().getArray()) }; }
const SD = { med: makeDistance(C.tibial_cartilage_m.pos, C.tibial_cartilage_m.idx), lat: makeDistance(C.tibial_cartilage_l.pos, C.tibial_cartilage_l.idx) };
const tibBone = makeDistance(C.tibia.pos, C.tibia.idx);

const ap = (M, p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
const shift = t => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0], t[1], t[2], 1];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

// ---------- oks008 flexion facet centres (full-detail femoral cartilage, MRI pose, mm) ----------
const FC = parts.femoral_cartilage, FV = FC.pos, FI = FC.idx;
function ffcOf(sg) {
  const P = [];   // triangle centres on the posterior condylar arc of this side (normal 20..110° from down toward back)
  for (let t = 0; t < FI.length; t += 3) {
    const a = [0, 1, 2].map(k => [FV[3 * FI[t + k]], FV[3 * FI[t + k] + 1], FV[3 * FI[t + k] + 2]].map(v => v * 1000));
    const u = [0, 1, 2].map(i => a[1][i] - a[0][i]), w = [0, 1, 2].map(i => a[2][i] - a[0][i]);
    const N = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], L = Math.hypot(...N);
    if (!L) continue;
    const ang = Math.atan2(-N[2] / L, -N[1] / L) / DEG, c = [0, 1, 2].map(i => (a[0][i] + a[1][i] + a[2][i]) / 3);
    if (ang > 20 && ang < 110 && Math.abs(N[0] / L) < 0.5 && sg * c[0] > 8) P.push(c);
  }
  const xs = P.map(p => p[0]).sort((a, b) => a - b), xc = xs[xs.length >> 1], S = P.filter(p => Math.abs(p[0] - xc) < 2.5);
  // circle in the (y, z) plane: least squares on 2y·a + 2z·b + c = y² + z²
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0];
  for (const p of S) { const r = [2 * p[1], 2 * p[2], 1], v = p[1] ** 2 + p[2] ** 2; for (let i = 0; i < 3; i++) { B[i] += r[i] * v; for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; } }
  const sol = solve3(A, B), rad = Math.sqrt(sol[2] + sol[0] ** 2 + sol[1] ** 2);
  const rms = Math.sqrt(S.reduce((s, p) => s + (Math.hypot(p[1] - sol[0], p[2] - sol[1]) - rad) ** 2, 0) / S.length);
  return { c: [xc / 1000, sol[0] / 1000, sol[1] / 1000], rad, rms, n: S.length };
}
function solve3(A, b) {   // Cramer
  const d = M => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  const D = d(A);
  return [0, 1, 2].map(k => d(A.map((r, i) => r.map((x, j) => (j === k ? b[i] : x)))) / D);
}
const ffc = { med: ffcOf(1), lat: ffcOf(-1) };
const c8 = mid(ffc.med.c, ffc.lat.c), c3 = mid(SRC.ffc.med, SRC.ffc.lat);

// ---------- contact: per compartment, deepest signed distance (mm) + contact centre (femoral cartilage, knee frame m) ----------
const FCV = [];
for (let i = 0; i < FV.length; i += 3) FCV.push([FV[i], FV[i + 1], FV[i + 2]]);
function contact(F, want = 0.5) {
  const r = {};
  for (const [k, f] of Object.entries(SD)) {
    let best = Infinity; const hits = [];
    for (const v of FCV) { const p = ap(F, v), d = f(p[0], p[1], p[2], 0.006); if (d !== null) { hits.push([d, p]); if (d < best) best = d; } }
    const near = hits.filter(h => h[0] < best + want / 1000);
    r[k] = { d: best * 1000, c: near.length ? near.reduce((s, h) => [s[0] + h[1][0] / near.length, s[1] + h[1][1] / near.length, s[2] + h[1][2] / near.length], [0, 0, 0]) : null };
  }
  return r;
}
/** Deepest femur-bone point inside the tibia bone (mm, + = clear) for femur pose F (collision copies). */
function boneClear(F) {
  const V = C.femur.pos; let best = Infinity;
  for (let i = 0; i < V.length; i += 3) { const p = ap(F, [V[i], V[i + 1], V[i + 2]]), d = tibBone(p[0], p[1], p[2], 0.01); if (d !== null && d < best) best = d; }
  return best * 1000;
}

// ---------- rows ----------
const flexFix = (n.mriFlexionDeg - OKS003.mriFlexionDeg) * DEG;   // + : oks008 rests more flexed than oks003 -> extend it
const FIX = turnAbout(c8, [1, 0, 0], flexFix);                    // about the medial axis through oks008's FFC midpoint
const rows = [], r3 = a => a.map(x => +x.toFixed(7)), report = [];
for (const s of SRC.rows) {
  const R3 = qt4(s.q, [0, 0, 0]), d = ap(qt4(s.q, s.t), c3).map((x, i) => (x - c3[i]) * size);   // oks003 FFC path, scaled
  const F0 = mul4(shift([c8[0] + d[0], c8[1] + d[1], c8[2] + d[2]]), mul4(R3, mul4(shift(c8.map(x => -x)), FIX)));
  // contact fit: height h (mm) + coronal tilt a (°); then shift front-back so the contact centres follow oks003's
  // front-back path (rollback), scaled to this knee; repeat (each AP shift changes the contact a little)
  const zWant = size * (s.cM[2] + s.cL[2]) / 2;
  let F0s = F0, h = 0, a = 0, piv = c8, c = null, dzSum = 0;
  const pose = () => mul4(shift([0, h / 1000, 0]), mul4(turnAbout(piv, [0, 0, 1], a * DEG), F0s));
  for (let pass = 0; pass < 8; pass++) {
    c = contact(pose());
    if (c.med.c && c.lat.c) piv = mid(c.med.c, c.lat.c);
    const w = c.med.c && c.lat.c ? Math.hypot(...[0, 1, 2].map(i => (c.med.c[i] - c.lat.c[i]) * 1000)) : 40;
    for (let it = 0; it < 15; it++) {   // Newton: lift moves both sides +1 mm/mm; tilt (+z turn lifts the medial side) ±w/2 mm per °
      c = contact(pose());
      const e = [c.med.d + TARGET_MM, c.lat.d + TARGET_MM];
      if (Math.max(Math.abs(e[0]), Math.abs(e[1])) < 0.01) break;
      const k = DEG * w / 2, det = -2 * k;   // Jacobian [[1, k], [1, -k]]
      h += (-e[0] * -k - k * -e[1]) / det; a += (1 * -e[1] - 1 * -e[0]) / det;
    }
    if (Math.abs(a) > TILT_MAX) {         // tilt capped: height alone puts the deeper side at the target
      a = Math.max(-TILT_MAX, Math.min(TILT_MAX, a));
      for (let it = 0; it < 10; it++) { c = contact(pose()); const e = Math.min(c.med.d, c.lat.d) + TARGET_MM; if (Math.abs(e) < 0.01) break; h -= e; }
    }
    c = contact(pose());
    if (!c.med.c || !c.lat.c) break;
    const dz = zWant - (c.med.c[2] + c.lat.c[2]) / 2;
    if (Math.abs(dz) < 0.00005) break;
    F0s = mul4(shift([0, 0, dz]), F0s); dzSum += dz;
  }
  const F = pose(); c = contact(F);
  // quaternion of F's rotation (column-major)
  const m = (r, cc) => F[4 * cc + r], tr = m(0, 0) + m(1, 1) + m(2, 2);
  let q;
  if (tr > 0) { const S = Math.sqrt(tr + 1) * 2; q = [(m(2, 1) - m(1, 2)) / S, (m(0, 2) - m(2, 0)) / S, (m(1, 0) - m(0, 1)) / S, S / 4]; }
  else if (m(0, 0) > m(1, 1) && m(0, 0) > m(2, 2)) { const S = Math.sqrt(1 + m(0, 0) - m(1, 1) - m(2, 2)) * 2; q = [S / 4, (m(0, 1) + m(1, 0)) / S, (m(0, 2) + m(2, 0)) / S, (m(2, 1) - m(1, 2)) / S]; }
  else if (m(1, 1) > m(2, 2)) { const S = Math.sqrt(1 + m(1, 1) - m(0, 0) - m(2, 2)) * 2; q = [(m(0, 1) + m(1, 0)) / S, S / 4, (m(1, 2) + m(2, 1)) / S, (m(0, 2) - m(2, 0)) / S]; }
  else { const S = Math.sqrt(1 + m(2, 2) - m(0, 0) - m(1, 1)) * 2; q = [(m(0, 2) + m(2, 0)) / S, (m(1, 2) + m(2, 1)) / S, S / 4, (m(1, 0) - m(0, 1)) / S]; }
  rows.push({ flex: s.flex, q: r3(q), t: r3([F[12], F[13], F[14]]), cM: r3(c.med.c || ffc.med.c), cL: r3(c.lat.c || ffc.lat.c),
    liftMM: +h.toFixed(2), tiltDeg: +a.toFixed(2), rotDeg: s.rotDeg, valgusDeg: s.valgusDeg });
  // bone flexion check: the femoral shaft (as built: up y, tilted by the MRI flexion) after the pose
  const sh = [0, Math.cos(n.mriFlexionDeg * DEG), -Math.sin(n.mriFlexionDeg * DEG)], sp = [F[4] * sh[1] + F[8] * sh[2], F[5] * sh[1] + F[9] * sh[2], F[6] * sh[1] + F[10] * sh[2]];
  report.push(`${String(s.flex).padStart(2)}°: shaft ${(Math.atan2(-sp[2], sp[1]) / DEG).toFixed(1)}° · lift ${h.toFixed(2)} mm · tilt ${a.toFixed(2)}° · AP shift ${(dzSum * 1000).toFixed(1)} mm · deepest med ${c.med.d.toFixed(2)} / lat ${c.lat.d.toFixed(2)} mm · contact AP med ${((c.med.c || [0, 0, NaN])[2] * 1000).toFixed(1)} / lat ${((c.lat.c || [0, 0, NaN])[2] * 1000).toFixed(1)} mm (oks003 ×size: ${(size * s.cM[2] * 1000).toFixed(1)} / ${(size * s.cL[2] * 1000).toFixed(1)}) · femur bone vs tibia bone ${boneClear(F).toFixed(1)} mm`);
}

const out = {
  source: 'oks003 robot motion (Kn33-box motion.json: Open Knee(s) oks003 joint_mechanics, CC BY-SA 3.0) fitted to Open Knee(s) oks008 bones (CC BY 4.0) by tools/parts/motion008.mjs',
  date: new Date().toISOString().slice(0, 10),
  frame: 'app knee frame (right knee, metres): femur as built -> posed; tibia fixed; q = [x,y,z,w], t = metres',
  method: `oks003 femoral rotations + its FFC path (×${size.toFixed(3)}) about oks008's own FFC, after a ${(-flexFix / DEG).toFixed(1)}° flexion fix; per row height + coronal tilt (max ${TILT_MAX}°) so both compartments just touch (deepest overlap ${TARGET_MM} mm) + front-back shift so the contact centres follow oks003's (scaled). rotDeg / valgusDeg / laxity: oks003.`,
  ffc: { med: r3(ffc.med.c), lat: r3(ffc.lat.c) },
  rows,
  laxity: SRC.laxity,
};
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
log(`size vs oks003 ×${size.toFixed(3)} · flexion fix ${(-flexFix / DEG).toFixed(1)}° · FFC med r ${ffc.med.rad.toFixed(1)} mm (rms ${ffc.med.rms.toFixed(2)}, n ${ffc.med.n}) at ${ffc.med.c.map(x => (x * 1000).toFixed(1)).join(', ')} · lat r ${ffc.lat.rad.toFixed(1)} mm (rms ${ffc.lat.rms.toFixed(2)}) at ${ffc.lat.c.map(x => (x * 1000).toFixed(1)).join(', ')}`);
for (const l of report) log(l);
log(`MRI pose: femur bone vs tibia bone ${boneClear([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).toFixed(1)} mm · wrote motion.json`);
