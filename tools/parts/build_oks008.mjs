// knee-tears: build the knee from Open Knee(s) specimen oks008 (RIGHT knee, male, 40 y), smoothed surfaces (*LVTIT*.stl).
// Adapted from Kn33-box tools/parts/trueknee.mjs (oks003). Differences: NO mirroring (oks008 is already a right knee), full
// LVTIT detail for what is shown EXCEPT lighter copies of the fibula, quadriceps tendon, MCL, LCL, patellar tendon and tibial shaft
// (step 5b, owner OK), 16 parts (+ fibula, quadriceps tendon), and separate simplified
// INVISIBLE collision copies (bone + cartilage, menisci) from which the distance fields are made.
// Steps: read the STLs (mm, MRI frame of oks008: +x lateral, +y anterior, +z proximal) -> ONE rigid move into the app frame
// (all parts together: they stay registered) -> portal points -> files:
//   models/knee/knee.glb        what you SEE: every part at full detail (Draco compressed, 16-bit positions ≈ 3 µm)
//   models/knee/collision.glb   invisible collision copies (simplified, ≤ 0.15 mm from the real surface)
//   models/knee/knee_sdf.bin    signed distance fields made from the collision copies (scope / probe stop, meniscus touch)
//   models/knee/manifest.json   frame, portal points, numbers
// App frame (metres): origin J = joint centre (middle of the two tibial plateau centres), +x medial, +y up the tibia
// (tibial long axis), +z front. The MRI pose is the rest pose.
// Run (≈3–6 min): cd tools/parts && npm install && npm run build   (build = this file, then motion008.mjs, soft.mjs)
// Prints numbers only.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';
import { readSTL } from './stl.mjs';
import { edgeStats } from './close.mjs';
import { makeDistance, buildField, packSDF, boxOf } from './sdfbuild.mjs';
import { parseSDF } from '../../js/sdf.js';
import { PORTAL, portalsFrom } from './portalrule.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = path.join(ROOT, 'assets/oks008/stl'), OUT = path.join(ROOT, process.env.KNEE_OUT || 'models/knee');
const t0 = Date.now(), log = s => console.log(s);

// part name -> STL file (assets/oks008/stl/oks008_<file>.stl). All 16 smoothed (LVTIT) surfaces of oks008.
const PARTS = {
  femur: 'MRC_FMB_SKC_LVTIT_01', femoral_cartilage: 'MRC_FMC_SKC_LVTIT_01',
  tibia: 'MRC_TBB_SKC_LVTIT_01', tibial_cartilage_m: 'MRC_TBC-M_SKC_02_LVTIT', tibial_cartilage_l: 'MRC_TBC-L_SKC_LTIT_01',
  fibula: 'MRC_FBB_SKC_LVTIT_01',
  patella: 'MRC_PTB_RWC_01_LVTIT', patellar_cartilage: 'MRC_PTC_SKC_LVTIT_01',
  meniscus_m: 'MRC_MNS-M_TFB_02_LVTIT', meniscus_l: 'MRC_MNS-L_TMO_02_LVTIT',
  acl: 'MRG_ACL_SKC_LVTIT_01_05', pcl: 'MRG_PCL_SKC_LVTIT_01_05', mcl: 'MRG_MCL_SKC_02_LVTIT_07', lcl: 'MRG_LCL_SKC_02_LVTIT_05',
  patellar_tendon: 'MRG_PTL_SKC_LVTIT_01', quadriceps_tendon: 'MRG_QAT_SKC_LVTIT_01',
};
// SDF fields = the hard surfaces that stop an instrument (+ the menisci, for touch). Each moves with its bone.
const FIELDS = { femur: ['femur', 'femoral_cartilage'], tibia: ['tibia', 'tibial_cartilage_m', 'tibial_cartilage_l', 'fibula'],
  patella: ['patella', 'patellar_cartilage'], menisci: ['meniscus_m', 'meniscus_l'] };
const COLLIDE = [...new Set(Object.values(FIELDS).flat())];   // parts that get an invisible collision copy
const COLLIDE_ERR_MM = 0.15;                                   // collision copy: at most this far from the real surface
const AXIS_MM = { tibia: 25, femur: 45 };   // shaft lengths used for the axes (tibia: lowest part of the scan, below the tubercle)

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => mul(a, 1 / Math.hypot(...a));
const vtx = (V, i) => [V[3 * i], V[3 * i + 1], V[3 * i + 2]];

// ---------- 1. read (full detail, no mirror) ----------
await MeshoptSimplifier.ready;
const M = {};
for (const [name, file] of Object.entries(PARTS)) {
  const f = path.join(SRC, `oks008_${file}.stl`);
  if (!fs.existsSync(f)) throw new Error(`missing assets/oks008/stl/oks008_${file}.stl`);
  const { pos, idx } = readSTL(f);
  M[name] = { V: Float64Array.from(pos), T: Uint32Array.from(idx) };
}

// ---------- 2. app frame (oks008 MRI: medial = -x, anterior = +y, proximal = +z) ----------
/** Area-weighted centre of the faces whose normal points along `dir` (cos > 0.5): the articular top of a cartilage. */
function faceCentre(m, dir) {
  let A = 0, c = [0, 0, 0];
  for (let t = 0; t < m.T.length; t += 3) {
    const a = vtx(m.V, m.T[t]), b = vtx(m.V, m.T[t + 1]), d = vtx(m.V, m.T[t + 2]), n = cross(sub(b, a), sub(d, a)), L = Math.hypot(...n);
    if (L === 0 || dot(n, dir) / L < 0.5) continue;
    A += L / 2; c = add(c, mul(add(add(a, b), d), L / 6));
  }
  return mul(c, 1 / A);
}
/** Middle of the bone's cross-section at height h along axis a (length-weighted middle of the cut lines). */
function sliceCentre(m, a, h) {
  let c = [0, 0, 0], L = 0;
  for (let t = 0; t < m.T.length; t += 3) {
    const q = [];
    for (let k = 0; k < 3; k++) {
      const p = vtx(m.V, m.T[t + k]), r = vtx(m.V, m.T[t + (k + 1) % 3]);
      if ((p[a] - h) * (r[a] - h) < 0) q.push(add(p, mul(sub(r, p), (h - p[a]) / (r[a] - p[a]))));
    }
    if (q.length === 2) { const l = Math.hypot(...sub(q[1], q[0])); c = add(c, mul(add(q[0], q[1]), l / 2)); L += l; }
  }
  return mul(c, 1 / L);
}
/** Shaft axis: least-squares line through the slice middles from h0 to h1 along axis a (1 mm apart). Unit, pointing up a. */
function shaftAxis(m, a, h0, h1) {
  const P = []; for (let h = h0; h <= h1; h += 1) P.push(sliceCentre(m, a, h));
  const hm = P.reduce((s, p) => s + p[a], 0) / P.length, d = [0, 0, 0];
  for (const b of [0, 1, 2]) {
    if (b === a) { d[b] = 1; continue; }
    const bm = P.reduce((s, p) => s + p[b], 0) / P.length;
    d[b] = P.reduce((s, p) => s + (p[a] - hm) * (p[b] - bm), 0) / P.reduce((s, p) => s + (p[a] - hm) ** 2, 0);
  }
  return unit(d);
}
const range = (m, a) => { let lo = Infinity, hi = -Infinity; for (let i = a; i < m.V.length; i += 3) { lo = Math.min(lo, m.V[i]); hi = Math.max(hi, m.V[i]); } return [lo, hi]; };

const upMRI = [0, 0, 1];
const cM = faceCentre(M.tibial_cartilage_m, upMRI), cL = faceCentre(M.tibial_cartilage_l, upMRI);
if (!(cM[0] < cL[0])) throw new Error('side check failed: the medial plateau is not at -x (expected a right knee)');
const J = mul(add(cM, cL), 0.5);                                             // joint centre (mm, MRI frame)
const [tz0] = range(M.tibia, 2);
const Y = shaftAxis(M.tibia, 2, tz0 + 3, tz0 + 3 + AXIS_MM.tibia);          // up the tibia: shaft below the tubercle
let X = sub(cM, cL); X = unit(sub(X, mul(Y, dot(X, Y))));                    // medial, square to Y
const Z = cross(X, Y);                                                       // front (right knee: medial × up = front)
const toApp = p => { const v = sub(p, J); return [dot(v, X) / 1000, dot(v, Y) / 1000, dot(v, Z) / 1000]; };   // mm -> m
const patFront = toApp(faceCentre(M.patella, [0, 1, 0]))[2];
if (!(patFront > 0)) throw new Error('side check failed: the patella is not in front');
const fibSide = toApp(faceCentre(M.fibula, [1, 0, 0]))[0];
if (!(fibSide < 0)) throw new Error('side check failed: the fibula is not lateral');
for (const m of Object.values(M)) for (let i = 0; i < m.V.length; i += 3) { const q = toApp([m.V[i], m.V[i + 1], m.V[i + 2]]); m.V[i] = q[0]; m.V[i + 1] = q[1]; m.V[i + 2] = q[2]; }

// ---------- 3. numbers (app frame, mm) ----------
const mmOf = m => Array.from(m.V, v => v * 1000);
function verts(m, keep) { const P = []; for (let i = 0; i < m.V.length; i += 3) { const p = [m.V[i] * 1000, m.V[i + 1] * 1000, m.V[i + 2] * 1000]; if (keep(p)) P.push(p); } return P; }
const span = (P, a) => { let lo = Infinity, hi = -Infinity; for (const p of P) { lo = Math.min(lo, p[a]); hi = Math.max(hi, p[a]); } return hi - lo; };
const jlM = faceCentre({ V: Float64Array.from(mmOf(M.tibial_cartilage_m)), T: M.tibial_cartilage_m.T }, [0, 1, 0])[1];
const jlL = faceCentre({ V: Float64Array.from(mmOf(M.tibial_cartilage_l)), T: M.tibial_cartilage_l.T }, [0, 1, 0])[1];
const condyleW = span(verts(M.femur, p => p[1] < 45), 0);                    // widest across the condyles (up to 45 mm above J)
const plat = verts(M.tibia, p => p[1] > -10);                                // top 10 mm of the tibia
const plateauW = span(plat, 0), plateauD = span(plat, 2);
const fm = { V: Float64Array.from(mmOf(M.femur)), T: M.femur.T }, [, fy1] = range(fm, 1);
const fAx = shaftAxis(fm, 1, fy1 - 3 - AXIS_MM.femur, fy1 - 3);
const flexDeg = Math.atan2(-fAx[2], fAx[1]) * 180 / Math.PI;                 // 0 = straight, + = flexed (femur shaft tilts back)
const varusDeg = Math.atan2(-fAx[0], fAx[1]) * 180 / Math.PI;                // coronal tilt of the femoral shaft (+ = toward lateral)

// ---------- 4. portal points (app frame, mm): patellar tendon cut at each height (portalrule.mjs, as Kn33-box) ----------
const r1 = v => +v.toFixed(1), tm = M.patellar_tendon, portals = (({ al, am }) => ({ al, am }))(portalsFrom(tm.V, tm.T, jlM, jlL));
const alAm = Math.hypot(...sub(portals.al, portals.am));

// ---------- 5. invisible collision copies (simplified; never drawn) ----------
const C = {}, collideErr = {};
for (const k of COLLIDE) {
  const pos = Float32Array.from(M[k].V), scale = MeshoptSimplifier.getScale(pos, 3);
  const [I, err] = MeshoptSimplifier.simplify(M[k].T, pos, 3, 0, COLLIDE_ERR_MM / 1000 / scale, ['LockBorder']);
  const used = new Int32Array(pos.length / 3).fill(-1), V = [], T = new Uint32Array(I.length);
  for (let j = 0; j < I.length; j++) { const v = I[j]; if (used[v] < 0) { used[v] = V.length / 3; V.push(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]); } T[j] = used[v]; }
  C[k] = { V: Float64Array.from(V), T };
  collideErr[k] = +(err * scale * 1000).toFixed(3);
}

// ---------- 5b. knee-tears (owner OK, 18 Dec 2026, FPS 50–60 on the Quest): lighter SHOWN copies of parts never seen up
// close: the whole fibula, quadriceps tendon, MCL, LCL, patellar tendon, and the tibial SHAFT only (femur: see below). The joint ends (everything the
// scope sees: the whole femur, the plateau and its rim, the tubercle down to 30 mm below the joint line) keep every triangle.
// A shaft triangle = all 3 corners past the cut height; it is simplified with its border locked, so it joins the untouched
// joint end at the same vertices (no crack). Collision copies, SDF, portals and axes use the full meshes (M).
const SHOWN_ERR_MM = 0.05;                                  // lighter copies: at most this far from the real surface
const LIGHT = {                                            // part -> keep full detail where keep(y mm) is true
  fibula: () => false, quadriceps_tendon: () => false,
  mcl: () => false, lcl: () => false, patellar_tendon: () => false,   // outside the capsule: the scope never sees them (owner OK 19 Dec)
  // femur: NOT lightened. The scan ends 111.8 mm up, only ~11 mm above the pouch top (patella top 60.5 + 40 mm): ~2,000
  // triangles at most, not worth any risk in the pouch.
  tibia: y => y > -30,                                      // 30 mm below the joint line and up
};
const S = { ...M }, lightInfo = {};
for (const [k, keep] of Object.entries(LIGHT)) {
  const m = M[k], pos = Float32Array.from(m.V), scale = MeshoptSimplifier.getScale(pos, 3);
  const kept = [], shaft = [];
  for (let t = 0; t < m.T.length; t += 3) {
    const far = [0, 1, 2].every(j => !keep(m.V[3 * m.T[t + j] + 1] * 1000));
    (far ? shaft : kept).push(m.T[t], m.T[t + 1], m.T[t + 2]);
  }
  const [I, err] = MeshoptSimplifier.simplify(Uint32Array.from(shaft), pos, 3, 0, SHOWN_ERR_MM / 1000 / scale, ['LockBorder']);
  const all = [...kept, ...I], used = new Int32Array(pos.length / 3).fill(-1), V = [], T = new Uint32Array(all.length);
  for (let j = 0; j < all.length; j++) { const v = all[j]; if (used[v] < 0) { used[v] = V.length / 3; V.push(m.V[3 * v], m.V[3 * v + 1], m.V[3 * v + 2]); } T[j] = used[v]; }
  S[k] = { V: Float64Array.from(V), T };
  lightInfo[k] = { fullTris: m.T.length / 3, keptTris: kept.length / 3, shaftTris: shaft.length / 3, shaftNowTris: I.length / 3,
    errMM: +(err * scale * 1000).toFixed(3) };
}

// ---------- 6. GLB files (Draco) ----------
fs.mkdirSync(OUT, { recursive: true });
const io = new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(), 'draco3d.decoder': await draco3d.createDecoderModule() });
async function writeGLB(file, meshes, sceneName) {
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(sceneName);
  doc.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({ method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER, quantizationBits: { POSITION: 16 } });
  for (const [name, m] of Object.entries(meshes)) {
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(m.V)).setBuffer(buf))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(m.T)).setBuffer(buf));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  }
  const glb = await io.writeBinary(doc);
  fs.writeFileSync(path.join(OUT, file), glb);
  return glb.length;
}
const glbBytes = await writeGLB('knee.glb', S, 'knee');   // knee-tears: S = M with the lighter copies (5b)
const colBytes = await writeGLB('collision.glb', C, 'collision');

// ---------- 7. SDF fields from the collision copies (tools/parts/sdfbuild.mjs, as Kn33-box) ----------
const dist = {};
for (const k of COLLIDE) dist[k] = makeDistance(Float32Array.from(C[k].V), C[k].T);
const fields = [];
for (const [key, parts] of Object.entries(FIELDS)) {
  const box = boxOf(parts.map(k => C[k].V), 0.01);
  fields.push({ key, parts, box, ...buildField(parts.map(k => dist[k]), box) });
}
const raw = packSDF(fields, { date: new Date().toISOString().slice(0, 10), source: 'oks008 right (build_oks008.mjs, collision copies)' });
const sdf = parseSDF(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
// check against the FULL-detail surfaces (what is seen): error of the field near the real surface
const full = {};
for (const k of COLLIDE) full[k] = makeDistance(Float32Array.from(M[k].V), M[k].T);
let seed = 9; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const errs = []; let sideOK = 0, sideN = 0;
for (const [key, parts] of Object.entries(FIELDS)) {
  const exact = (x, y, z) => Math.min(...parts.map(k => full[k](x, y, z)));
  for (const k of parts) for (let s = 0; s < 300; s++) {
    const V = M[k].V, i = Math.floor(rnd() * V.length / 3), off = (rnd() * 2 - 1) * 0.003;
    const p = [V[3 * i] + off * (rnd() - 0.5), V[3 * i + 1] + off * (rnd() - 0.5), V[3 * i + 2] + off];
    const ex = exact(...p), st = sdf.fields[key].dist(...p);
    errs.push(Math.abs(ex - st) * 1000);
    if (Math.abs(ex) > 0.0003) { sideN++; if (Math.sign(ex) === Math.sign(st)) sideOK++; }
  }
}
errs.sort((a, b) => a - b);
const meanErr = errs.reduce((s, e) => s + e, 0) / errs.length, p99 = errs[Math.floor(errs.length * 0.99)];
const gz = zlib.gzipSync(raw, { level: 9 });
fs.writeFileSync(path.join(OUT, 'knee_sdf.bin'), gz);

// ---------- 8. manifest ----------
const triCount = S => Object.fromEntries(Object.entries(S).map(([k, m]) => [k, m.T.length / 3]));
const tris = triCount(S), fullTris = triCount(M), ctris = triCount(C);
const closed = Object.fromEntries(Object.entries(S).map(([k, m]) => { const T = []; for (let t = 0; t < m.T.length; t += 3) T.push([m.T[t], m.T[t + 1], m.T[t + 2]]); return [k, edgeStats(T).open]; }));
// shaftLeanDeg: lean of the tibial shaft vs the frame's +y. Here +y IS the shaft axis (slice centres above), so 0. The app's
// own estimate (js/kneemath.js shaftLean: vertex centroids at the cut end) reads the oblique cut end of this scan (−8°).
const numbers = { condyleWidthMM: r1(condyleW), plateauWidthMM: r1(plateauW), plateauDepthMM: r1(plateauD), mriFlexionDeg: r1(flexDeg),
  femurCoronalDeg: r1(varusDeg), alAmMM: r1(alAm), jointLineMM: { medial: r1(jlM), lateral: r1(jlL) }, shaftLeanDeg: 0 };
const man = {
  source: 'Open Knee(s) oks008 (right knee, male, 40 y), smoothed surfaces *_LVTIT*.stl, Open Knee(s) Development Team, doi:10.18735/b0zv-n395, CC BY 4.0',
  side: 'right (as scanned, not mirrored; the app mirrors it for a left knee)',
  frame: 'metres; origin = joint centre (middle of the two tibial plateau centres); +x medial, +y up the tibia, +z front; MRI pose = rest pose',
  tibia: { J: [0, 0, 0], e2: [1, 0, 0], u: [0, 1, 0], e1: [0, 0, 1] },
  // MRI (mm, oks008) -> app: p_app = [X·(p−J), Y·(p−J), Z·(p−J)] / 1000 (no mirror)
  mriFrame: { mirrorX: false, J: J.map(v => +v.toFixed(6)), X: X.map(v => +v.toFixed(9)), Y: Y.map(v => +v.toFixed(9)), Z: Z.map(v => +v.toFixed(9)) },
  portalsMM: portals, portalRule: PORTAL, numbers, tris, openEdges: closed,
  lighter: { maxErrMM: SHOWN_ERR_MM, fullTris: Object.values(fullTris).reduce((a, b) => a + b, 0), parts: lightInfo,
    note: 'shown copies of the fibula, quadriceps tendon, MCL, LCL, patellar tendon and the tibial shaft below -30 mm (femur and joint untouched); owner OK 18-19 Dec 2026' },
  glb: { file: 'knee.glb', bytes: glbBytes, parts: Object.keys(PARTS) },
  collision: { file: 'collision.glb', bytes: colBytes, maxErrMM: COLLIDE_ERR_MM, errMM: collideErr, tris: ctris, note: 'invisible; only for the distance fields' },
  sdf: { file: 'knee_sdf.bin', bytes: gz.length, fields: fields.map(f => ({ key: f.key, parts: f.parts })),
    meanErrMM: +meanErr.toFixed(3), p99ErrMM: +p99.toFixed(3), sideRightPct: +(100 * sideOK / sideN).toFixed(1) },
};
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(man, null, 2) + '\n');

// ---------- numbers only ----------
const sum = o => Object.values(o).reduce((s, n) => s + n, 0);
log(`shown: ${sum(tris)} triangles (${Object.entries(tris).map(([k, n]) => `${k} ${n}`).join(', ')})`);
log(`lighter (≤ ${SHOWN_ERR_MM} mm): ${Object.entries(lightInfo).map(([k, o]) => `${k} ${o.fullTris} -> ${o.keptTris + o.shaftNowTris} (kept ${o.keptTris}, ${o.errMM} mm)`).join(', ')}`);
log(`collision copies: ${sum(ctris)} triangles (${Object.entries(ctris).map(([k, n]) => `${k} ${n} (${collideErr[k]} mm)`).join(', ')})`);
log(`open edges: ${Object.entries(closed).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}`);
log(`condyle width ${r1(condyleW)} mm · plateau width ${r1(plateauW)} mm, depth ${r1(plateauD)} mm`);
log(`MRI flexion ${r1(flexDeg)}° (femur coronal tilt ${r1(varusDeg)}°) · joint line medial ${r1(jlM)} mm, lateral ${r1(jlL)} mm`);
log(`portals (mm, x medial, y up, z front): AL ${portals.al.join(', ')} · AM ${portals.am.join(', ')} · AL–AM ${r1(alAm)} mm`);
log(`SDF vs full-detail surface: mean error ${meanErr.toFixed(3)} mm, 99 % ≤ ${p99.toFixed(3)} mm, side right ${(100 * sideOK / sideN).toFixed(1)} %`);
log(`wrote knee.glb ${(glbBytes / 1e6).toFixed(2)} MB, collision.glb ${(colBytes / 1e6).toFixed(2)} MB, knee_sdf.bin ${(gz.length / 1e6).toFixed(2)} MB · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
