// knee-tears repair R2: the SKIN around the oks008 knee (SPEC "R2 Skin and the smaller box"). Dev tool (Node), run once:
//   cd tools/parts && node skin.mjs        (~30 s)         -> models/knee/skin.glb + skin.json (commit them)
// Source: SPEC option 1 (the oks008 MRI) needs simtk.org, which this build container cannot reach. So option 2: a smooth
// made-up envelope round the bones, ligaments and tendons of THIS knee (knee frame, MRI pose = straight knee), with a thin
// soft-tissue layer (oks008: male, 40 y, BMI 20): thin over the patella, patellar tendon and tibial tubercle (they show),
// a little thicker at the sides (the joint lines show as shallow grooves), and a made-up thigh / calf / popliteal fossa
// (the donor's posterior skin, fat and muscle were removed for imaging, so the back of the knee is invented either way).
// How: per height (rings, 1–2.5 mm apart) and angle (192 round the leg), a ray from the leg's centre line finds the outer
// surface of  smooth-union( every part's distance − its tissue thickness ,  a made-up limb ellipse );  the radii are
// smoothed, kept ≥ 2 mm off every part, and dimpled so the skin passes through the AL and AM portal points (the box holes:
// the rubber on the box wall is the skin there). Small vertical stab incisions (5 mm) open at the two portals, with a
// wound lip and floor. Both ends are cut flat at heights clear of the bone scans and closed by a cut section (skin edge,
// fat, muscle, bone ring). Each vertex carries weights (tibia, femur, patella) for js/skinmath.js skinPose: a smooth heat
// spread between fixed zones (leg end = tibia, thigh end = femur, skin over the kneecap = patella, at a portal = the patellar
// tendon's own weight there, as js/knee.js portalsNow moves the portal), so the skin bends over the whole knee at 90°.
// Output (no Draco: it would drop the custom _SKIN attribute): POSITION (m, knee frame), TEXCOORD_0 (round the leg, up the
// leg), _SKIN (uint8 × 4: tibia, femur, patella weight, kind × 8; js/skinmath.js KIND). Built on Open Knee(s) oks008
// (CC BY 4.0, see CREDITS.md).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { Document, NodeIO } from '@gltf-transform/core';
import { readKnee } from './kneeglb.mjs';
import { makeWinding } from './sdfbuild.mjs';
import { lineWeights, portalWeight } from '../../js/kneemath.js';
import { KIND, KIND_N } from '../../js/skinmath.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), OUT = path.join(ROOT, 'models/knee');
const log = (...a) => console.log(...a), t0 = Date.now(), r1 = x => +x.toFixed(1);
const DEG = Math.PI / 180;

// ---------- the numbers (mm, knee frame: +x medial, +y up the tibia, +z front) ----------
const SK = {
  yTop: 116, yBot: -74,                    // flat cut ends: clear of the bone scans (femur ends at 112, tibia at −71 mm)
  bands: [[-74, 2.5], [-40, 1.5], [-6, 1], [26, 1.5], [60, 2.5]],   // ring spacing from each height up
  K: 192,                                  // points round the leg (1.9 mm apart at 6 cm)
  // soft tissue over each part (skin + fat + capsule; thin: BMI 20)
  thick: { femur: 7, femoral_cartilage: 7, tibia: 5, tibial_cartilage_m: 6, tibial_cartilage_l: 6, fibula: 6.5, patella: 5,
    patellar_cartilage: 5, meniscus_m: 7, meniscus_l: 7, mcl: 5.5, lcl: 5.5, patellar_tendon: 4.5, quadriceps_tendon: 6 },
  kParts: 16, kCore: 14,                    // smooth-union widths (fill the creases between parts / with the made-up limb)
  minGap: 2,                               // the skin stays at least this far off every part
  smooth: 40,
  wTibMM: -30, wFemMM: [75, 100],           // follow weights: tibia below −30 mm; femur above 75 mm (100 mm at the front)
  wPatMM: 9, wPortalMM: 3,                  // ... patella: skin within 9 mm of it; the tendon's weight within 3 mm of a portal
  wSweeps: 2500,                            // ... over-relaxed sweeps of the heat spread in between                              // smoothing rounds of the radii (the bones' small bumps do not show through)
  // made-up limb (thigh muscles, popliteal fossa, calf) as an ellipse per height: [y, centre x, centre z, half width,
  // half depth to the front, to the back]. Its front lies inside the patella / tendon / tibial crest (they make the front).
  core: [[-74, -6, -22, 48, 42, 56], [-50, -5, -20, 46, 40, 54], [-25, -3, -6, 47, 38, 52], [0, 0, 4, 46, 40, 50],
    [25, 1, 8, 47, 40, 54], [50, -2, 14, 50, 40, 56], [80, -6, 22, 56, 46, 56], [116, -9, 26, 60, 48, 60]],
  portalSigma: 7,                          // the dimple that takes the skin through a portal point (Gaussian, mm)
  slitMM: 6, gapMM: 1.6, lipMM: 2.5,       // stab incision: length, gap in its middle, depth of the wound edge
  drape: { topMM: 85, botMM: -45 },        // "prepped and draped": cloth above / below these heights (js/skin.js)
};
const PARTS = Object.keys(SK.thick);
const BANDS = { patellar_tendon: ['tibia', 'patella'], quadriceps_tendon: ['femur', 'patella'], mcl: ['tibia', 'femur'], lcl: ['tibia', 'femur'] };
const BONE_OF = { femur: 'F', femoral_cartilage: 'F', tibia: 'T', tibial_cartilage_m: 'T', tibial_cartilage_l: 'T', fibula: 'T', meniscus_m: 'T',
  meniscus_l: 'T', patella: 'P', patellar_cartilage: 'P' };

// ---------- the knee ----------
const K = await readKnee(), B = K.sdf.fields, man = K.man;
const portals = man.portalsMM;                                   // { al, am } mm (MRI pose)
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
// per part: BVH (mm), bounding box, follow weights per vertex [tibia, femur, patella]
const P = {};
for (const key of PARTS) {
  const src = K.parts[key], pos = Float32Array.from(src.pos, x => x * 1000), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(src.idx), 1));
  const bvh = new MeshBVH(g);                                      // reorders g.index: faceIndex reads it
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], pos[i + a]); hi[a] = Math.max(hi[a], pos[i + a]); }
  const n = pos.length / 3, W = new Float32Array(3 * n);
  if (BANDS[key]) {
    const [stay, move] = BANDS[key], w = lineWeights(src.pos, p => B[stay].dist(...p) - B[move].dist(...p));
    const slot = { tibia: 0, femur: 1, patella: 2 };
    for (let i = 0; i < n; i++) { W[3 * i + slot[stay]] = 1 - w[i]; W[3 * i + slot[move]] += w[i]; }
    P[key] = { bvh, g, lo, hi, W, w, base: src.pos };
  } else {
    const s = { T: 0, F: 1, P: 2 }[BONE_OF[key]];
    for (let i = 0; i < n; i++) W[3 * i + s] = 1;
    P[key] = { bvh, g, lo, hi, W };
  }
}
const v3 = new THREE.Vector3(), hit = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
const boxDist = (p, q) => Math.hypot(...[0, 1, 2].map(a => Math.max(q.lo[a] - p[a], 0, p[a] - q.hi[a])));
/** Distance (mm) from p (mm) to part key, or null beyond maxD; also the face (for its weights). */
function partHit(key, p, maxD = Infinity) {
  v3.set(p[0], p[1], p[2]);
  const h = P[key].bvh.closestPointToPoint(v3, hit, 0, maxD);
  return h ? { d: hit.distance, face: hit.faceIndex } : null;
}
// made-up limb ellipse at height y (Catmull-Rom through SK.core)
function coreAt(y) {
  const C = SK.core, n = C.length;
  let i = 0; while (i < n - 2 && y > C[i + 1][0]) i++;
  const t = Math.min(1, Math.max(0, (y - C[i][0]) / (C[i + 1][0] - C[i][0])));
  const g = k => C[Math.max(0, Math.min(n - 1, k))];
  const out = [];
  for (let c = 1; c < 6; c++) {
    const p0 = g(i - 1)[c], p1 = g(i)[c], p2 = g(i + 1)[c], p3 = g(i + 2)[c];
    out.push(0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t));
  }
  const [cx, cz, a, bF, bB] = out;
  return { cx, cz, a, bF, bB };
}
const dirOf = th => [Math.sin(th), 0, Math.cos(th)];             // θ = 0 front (+z), 90° medial (+x)
/** Radius of the limb ellipse at angle θ. */
const coreR = (c, th) => { const s = Math.sin(th), co = Math.cos(th), b = co >= 0 ? c.bF : c.bB; return 1 / Math.hypot(s / c.a, co / b); };
/** The skin field at p (mm): < 0 inside. */
function field(p, c) {
  let f = Infinity;
  for (const key of PARTS) {
    const q = P[key], t = SK.thick[key];
    if (boxDist(p, q) - t > f + SK.kParts) continue;
    const h = partHit(key, p, f + SK.kParts + t);
    if (h) f = f === Infinity ? h.d - t : smin(f, h.d - t, SK.kParts);
  }
  const dx = p[0] - c.cx, dz = p[2] - c.cz, rho = Math.hypot(dx, dz), th = Math.atan2(dx, dz), core = rho - coreR(c, th);
  return f === Infinity ? core : smin(f, core, SK.kCore);
}
/** Plain distance (mm) to the nearest part (for the 2 mm rule), capped at cap. */
function nearest(p, cap = 30) {
  let d = cap;
  for (const key of PARTS) { if (boxDist(p, P[key]) > d) continue; const h = partHit(key, p, d); if (h && h.d < d) d = h.d; }
  return d;
}
/** Outermost radius (mm, from the centre line) where f(point) ≤ 0 along angle θ at height y; start = a guess outside. */
function trace(f, y, c, th, start) {
  const d = dirOf(th), at = r => [c.cx + d[0] * r, y, c.cz + d[2] * r];
  let r = start, v = f(at(r));
  for (let k = 0; k < 30 && v <= 0; k++) { r += 10; v = f(at(r)); }
  let rOut = r;
  for (let it = 0; it < 400 && v > 0.01 && r > 0; it++) { rOut = r; r -= Math.max(0.85 * v, 0.05); v = f(at(r)); }
  let a = r, b = rOut;                                              // f(a) ≤ ~0, f(b) > 0
  for (let it = 0; it < 14; it++) { const m = (a + b) / 2; if (f(at(m)) > 0) b = m; else a = m; }
  return (a + b) / 2;
}

// ---------- 1. rings ----------
const Y = [];
for (let y = SK.yBot; y < SK.yTop - 0.4;) {
  Y.push(+y.toFixed(3));
  let s = SK.bands[0][1]; for (const [y0, st] of SK.bands) if (y >= y0 - 1e-9) s = st;
  y += s;
}
Y.push(SK.yTop);
const N = Y.length, KA = SK.K, TH = Array.from({ length: KA }, (_, j) => 2 * Math.PI * j / KA);
const C = Y.map(coreAt);
log(`rings: ${N} (y ${SK.yBot} .. ${SK.yTop} mm), ${KA} points each`);

// ---------- 2. radii: the envelope, then smoothing, the 2 mm rule ----------
let t1 = Date.now();
const R = Y.map(() => new Float64Array(KA)), Rmin = Y.map(() => new Float64Array(KA));
for (let i = 0; i < N; i++) {
  let guess = 150;
  for (let j = 0; j < KA; j++) {
    R[i][j] = trace(p => field(p, C[i]), Y[i], C[i], TH[j], Math.min(160, guess + 12));
    Rmin[i][j] = trace(p => nearest(p) - SK.minGap, Y[i], C[i], TH[j], R[i][j] + 2);
    guess = R[i][j];
  }
}
log(`envelope traced in ${((Date.now() - t1) / 1000).toFixed(0)} s`);
const smoothR = (iters, lam) => {
  for (let it = 0; it < iters; it++) {
    const O = R.map(r => r.slice());
    for (let i = 0; i < N; i++) for (let j = 0; j < KA; j++) {
      const nb = [R[i][(j + 1) % KA], R[i][(j + KA - 1) % KA]];
      if (i > 0) nb.push(R[i - 1][j]); if (i < N - 1) nb.push(R[i + 1][j]);
      const m = nb.reduce((s, x) => s + x, 0) / nb.length;
      O[i][j] = Math.max(Rmin[i][j], R[i][j] + lam * (m - R[i][j]));
    }
    for (let i = 0; i < N; i++) R[i].set(O[i]);
  }
};
smoothR(SK.smooth, 0.5);

// ---------- 3. dimples: the skin passes through the AL / AM portal points ----------
/** Radius at (θ, y) by bilinear interpolation of the grid. */
function radiusAt(th, y) {
  let i = 0; while (i < N - 2 && Y[i + 1] < y) i++;
  const ty = Math.min(1, Math.max(0, (y - Y[i]) / (Y[i + 1] - Y[i]))), u = ((th / (2 * Math.PI)) % 1 + 1) % 1 * KA, j = Math.floor(u) % KA, tj = u - Math.floor(u);
  const a = R[i][j] * (1 - tj) + R[i][(j + 1) % KA] * tj, b = R[i + 1][j] * (1 - tj) + R[i + 1][(j + 1) % KA] * tj;
  return a * (1 - ty) + b * ty;
}
const PORT = {};
for (const id of ['al', 'am']) {
  const p = portals[id], c = coreAt(p[1]), th = Math.atan2(p[0] - c.cx, p[2] - c.cz), rp = Math.hypot(p[0] - c.cx, p[2] - c.cz);
  const rs = radiusAt(th, p[1]);
  PORT[id] = { p, th, rp, depth: rs - rp };
}
for (const id of ['al', 'am']) {
  const { p, th, rp } = PORT[id], delta = rp - radiusAt(th, p[1]);
  for (let i = 0; i < N; i++) for (let j = 0; j < KA; j++) {
    let dth = TH[j] - th; dth = Math.atan2(Math.sin(dth), Math.cos(dth));
    const s2 = (dth * rp) ** 2 + (Y[i] - p[1]) ** 2;
    if (s2 > 36 * SK.portalSigma ** 2) continue;
    R[i][j] += delta * Math.exp(-s2 / (2 * SK.portalSigma ** 2));
  }
}
for (const id of ['al', 'am']) log(`${id.toUpperCase()} portal ${portals[id].join(' / ')} mm: ${PORT[id].depth >= 0 ? `${r1(PORT[id].depth)} mm under the envelope (dimple in)` : `${r1(-PORT[id].depth)} mm outside the envelope (skin raised to it)`}`);

// ---------- 4. vertices: the tube ----------
const V = [], UV = [], KINDS = [], SRC = [];                     // SRC = the grid vertex whose weights a vertex takes
const vid = Y.map(() => new Int32Array(KA));
const pt = (i, j, r = R[i][j]) => { const d = dirOf(TH[j]); return [C[i].cx + d[0] * r, Y[i], C[i].cz + d[2] * r]; };
const addV = (p, uv, kind, src) => { V.push(...p); UV.push(...uv); KINDS.push(kind); SRC.push(src); return V.length / 3 - 1; };
for (let i = 0; i < N; i++) for (let j = 0; j < KA; j++) vid[i][j] = addV(pt(i, j), [j / KA, (Y[i] - SK.yBot) / (SK.yTop - SK.yBot)], KIND.skin, i * KA + j);
const nGrid = N * KA;
// each portal's slit: column jS, rows iA..iB (ends shared); move the patch so the slit's middle is the portal point exactly
const T = [];
const left = new Map(), right = new Map();                       // grid vertex -> its copy for the quads left / right of the slit
const SLIT = {};
for (const id of ['al', 'am']) {
  const { p, th } = PORT[id], jS = Math.round(th / (2 * Math.PI) * KA + KA) % KA;
  const rows = []; for (let i = 0; i < N; i++) if (Math.abs(Y[i] - p[1]) <= SK.slitMM / 2 + 1e-6) rows.push(i);
  const iA = rows[0], iB = rows[rows.length - 1], iM = rows.reduce((b, i) => (Math.abs(Y[i] - p[1]) < Math.abs(Y[b] - p[1]) ? i : b), iA);
  const off = [0, 1, 2].map(a => p[a] - V[3 * vid[iM][jS] + a]);   // patch shift: Gaussian, 0 far away
  for (let i = 0; i < N; i++) for (let j = 0; j < KA; j++) {
    const q = V.slice(3 * vid[i][j], 3 * vid[i][j] + 3), s2 = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
    if (s2 > 400) continue;
    const g = Math.exp(-s2 / (2 * 4 * 4));
    for (let a = 0; a < 3; a++) V[3 * vid[i][j] + a] += off[a] * g;
  }
  // open: interior rows duplicated, left copies go −tangent, right +tangent (lens), neighbours follow part way
  const tan = [Math.cos(TH[jS]), 0, -Math.sin(TH[jS])], nrm = dirOf(TH[jS]);
  const L = [vid[iA][jS]], Rr = [vid[iA][jS]];
  for (let i = iA + 1; i < iB; i++) {
    const g = SK.gapMM / 2 * Math.sin(Math.PI * (Y[i] - Y[iA]) / (Y[iB] - Y[iA])), v = vid[i][jS], q = V.slice(3 * v, 3 * v + 3);
    const lv = addV(q.map((x, a) => x - tan[a] * g), [jS / KA, UV[2 * v + 1]], KIND.skin, SRC[v]);
    for (let a = 0; a < 3; a++) V[3 * v + a] = q[a] + tan[a] * g;   // the grid vertex becomes the right copy
    left.set(v, lv); L.push(lv); Rr.push(v);
    for (const [dj, k] of [[1, 0.45], [2, 0.15]]) {
      for (const [jj, sg] of [[(jS + dj) % KA, 1], [(jS - dj + KA) % KA, -1]]) { const w = vid[i][jj]; for (let a = 0; a < 3; a++) V[3 * w + a] += sg * tan[a] * g * k; }
    }
  }
  L.push(vid[iB][jS]); Rr.push(vid[iB][jS]);
  SLIT[id] = { jS, iA, iB, L, R: Rr, tan, nrm, p };
}
// quads (outward: A C B, A D C)
for (let i = 0; i < N - 1; i++) for (let j = 0; j < KA; j++) {
  const j1 = (j + 1) % KA;
  let A = vid[i][j], Bv = vid[i + 1][j], Cv = vid[i + 1][j1], D = vid[i][j1];
  // quads LEFT of a slit column use its left copies (their j1 side is the slit column)
  if (left.has(D)) D = left.get(D);
  if (left.has(Cv)) Cv = left.get(Cv);
  T.push(A, Cv, Bv, A, D, Cv);
}
// wound: 5 chains from the left skin edge through the lip and floor to the right edge (ends shared), all facing the opening
for (const id of ['al', 'am']) {
  const S = SLIT[id], n = S.L.length, chains = [[], [], [], [], []];
  for (let k = 0; k < n; k++) {
    const end = k === 0 || k === n - 1, l = V.slice(3 * S.L[k], 3 * S.L[k] + 3), r = V.slice(3 * S.R[k], 3 * S.R[k] + 3);
    const s = Math.sin(Math.PI * k / (n - 1)), dep = SK.lipMM * (0.35 + 0.65 * s), mid = l.map((x, a) => (x + r[a]) / 2);
    const src = SRC[S.R[k]];
    if (end) { const e = S.L[k]; for (const c of chains) c.push(e); continue; }
    chains[0].push(addV(l, [S.jS / KA, UV[2 * S.R[k] + 1]], KIND.lip, src));   // own copies: a sharp wound edge
    chains[1].push(addV(l.map((x, a) => x - S.nrm[a] * dep * 0.7 + (mid[a] - x) * 0.35), [0, 0], KIND.lip, src));
    chains[2].push(addV(mid.map((x, a) => x - S.nrm[a] * dep), [0, 0], KIND.floor, src));
    chains[3].push(addV(r.map((x, a) => x - S.nrm[a] * dep * 0.7 + (mid[a] - x) * 0.35), [0, 0], KIND.lip, src));
    chains[4].push(addV(r, [S.jS / KA, UV[2 * S.R[k] + 1]], KIND.lip, src));
  }
  const W3 = [];
  for (let c = 0; c < 4; c++) for (let k = 0; k < n - 1; k++) {
    const a = chains[c][k], b = chains[c][k + 1], cc = chains[c + 1][k + 1], d = chains[c + 1][k];
    const tri = (x, y, z) => { if (x !== y && y !== z && z !== x) W3.push(x, y, z); };
    tri(a, b, cc); tri(a, cc, d);
  }
  // the wound must face out (area-weighted mean normal along the skin normal there: the lips face each other, the floor out)
  let dn = 0;
  for (let t = 0; t < W3.length; t += 3) {
    const q = k => V.slice(3 * W3[t + k], 3 * W3[t + k] + 3), e1 = q(1).map((x, a) => x - q(0)[a]), e2 = q(2).map((x, a) => x - q(0)[a]);
    dn += (e1[1] * e2[2] - e1[2] * e2[1]) * S.nrm[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * S.nrm[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * S.nrm[2];
  }
  if (dn < 0) for (let t = 0; t < W3.length; t += 3) [W3[t + 1], W3[t + 2]] = [W3[t + 2], W3[t + 1]];
  T.push(...W3);
  S.chains = chains;
}
// ---------- 5. cut ends: a flat section (skin edge, fat, muscle; the bone where it would be) ----------
/** Bone section near a cut end: [centre x, z, radius by angle] from the part's vertices within 6 mm of yS. */
function boneSection(keys, yS) {
  const pts = [];
  for (const k of keys) { const V0 = K.parts[k].pos; for (let i = 0; i < V0.length; i += 3) if (Math.abs(V0[i + 1] * 1000 - yS) < 6) pts.push([V0[i] * 1000, V0[i + 2] * 1000]); }
  if (!pts.length) return null;
  const c = pts.reduce((s, q) => [s[0] + q[0] / pts.length, s[1] + q[1] / pts.length], [0, 0]), rad = new Float64Array(36);
  for (const q of pts) { const a = Math.atan2(q[0] - c[0], q[1] - c[1]), j = ((Math.round(a / (2 * Math.PI) * 36) % 36) + 36) % 36; rad[j] = Math.max(rad[j], Math.hypot(q[0] - c[0], q[1] - c[1])); }
  return { c, rad };
}
const inBone = (secs, x, z) => {
  for (const s of secs) {
    if (!s) continue;
    const a = Math.atan2(x - s.c[0], z - s.c[1]), j = ((Math.round(a / (2 * Math.PI) * 36) % 36) + 36) % 36, r = Math.hypot(x - s.c[0], z - s.c[1]);
    if (r < s.rad[j] * 0.95) return r < s.rad[j] * 0.55 ? 'marrow' : 'cortex';
  }
  return null;
};
const CAPS = [{ i: N - 1, up: 1, bone: boneSection(['femur'], 106) }, { i: 0, up: -1, bone: boneSection(['tibia'], -66) }];   // fibula: muscle colour (small)
const FR = [1, 0.985, 0.93, 0.86];                          // skin edge, fat, muscle: fractions of the skin radius
/** Radius of a bone section toward angle th (smoothed over its 36 bins; empty bins filled). */
function radAt(sec, th) {
  if (!sec.sm) {
    const r = Array.from(sec.rad), n = r.length;
    for (let k = 0; k < n; k++) if (!r[k]) r[k] = Math.max(r[(k + 1) % n], r[(k + n - 1) % n]);
    sec.sm = r.map((_, k) => (r[(k + n - 1) % n] + 2 * r[k] + r[(k + 1) % n]) / 4 * 0.95);
  }
  const f = ((th / (2 * Math.PI)) * 36 % 36 + 36) % 36, k = Math.floor(f), t = f - k;
  return sec.sm[k] * (1 - t) + sec.sm[(k + 1) % 36] * t;
}
for (const cap of CAPS) {
  const { i } = cap, c = C[i], rows = [];
  const ring = (f, kindOf) => Array.from({ length: KA }, (_, j) => {
    const q = pt(i, j, R[i][j] * f);
    if (f === 1) { const s0 = V.slice(3 * vid[i][j], 3 * vid[i][j] + 3); q[0] = s0[0]; q[2] = s0[2]; }
    return [q, kindOf(q)];
  });
  for (let f = 0; f < FR.length; f++) rows.push(ring(FR[f], () => (f <= 2 ? KIND.capRim : KIND.cap)));
  const B = cap.bone, out = rows[rows.length - 1];
  // bone outline: kept inside 80 % of the way from its centre to the muscle ring (no folded faces where the bone is near the skin)
  // each bone point lies toward its muscle-ring point as seen from the bone's centre (no twist when the centres differ)
  const thB = out.map(([q]) => Math.atan2(q[0] - B.c[0], q[2] - B.c[1]));
  const lim = Array.from({ length: KA }, (_, j) => 0.8 * Math.hypot(out[j][0][0] - B.c[0], out[j][0][2] - B.c[1]));
  const boneRing = (k, kind) => Array.from({ length: KA }, (_, j) => { const r = Math.min(radAt(B, thB[j]), lim[j]) * k; return [[B.c[0] + r * Math.sin(thB[j]), Y[i], B.c[1] + r * Math.cos(thB[j])], kind]; });
  const edge = boneRing(1, 0);
  for (const t of [0.3, 0.6, 0.85]) rows.push(out.map(([q], j) => [q.map((x, a) => x + (edge[j][0][a] - x) * t), KIND.cap]));
  const segs = [rows, [boneRing(1, 5), boneRing(0.8, 5), boneRing(0.58, 5)], [boneRing(0.58, 6), boneRing(0.3, 6)]];   // muscle | cortex | marrow
  segs[0].push(boneRing(1, KIND.cap));
  for (let sI = 0; sI < segs.length; sI++) {
    const ids = segs[sI].map(r => r.map(([q, kind], j) => addV(q, [0, 0], kind, i * KA + j)));
    for (let f = 0; f < ids.length - 1; f++) for (let j = 0; j < KA; j++) {
      const j1 = (j + 1) % KA, a0 = ids[f][j], b0 = ids[f][j1], c0 = ids[f + 1][j1], d0 = ids[f + 1][j];
      if (cap.up > 0) T.push(a0, b0, c0, a0, c0, d0); else T.push(a0, c0, b0, a0, d0, c0);
    }
    if (sI === segs.length - 1) {   // the marrow's centre
      const last = ids[ids.length - 1], ctr = addV([B.c[0], Y[i], B.c[1]], [0, 0], 6, i * KA);
      for (let j = 0; j < KA; j++) { const j1 = (j + 1) % KA; if (cap.up > 0) T.push(last[j], last[j1], ctr); else T.push(last[j], ctr, last[j1]); }
    }
  }
}
// check the faces point out: signed volume > 0
{
  let s = 0;
  for (let t = 0; t < T.length; t += 3) {
    const a = V.slice(3 * T[t], 3 * T[t] + 3), b = V.slice(3 * T[t + 1], 3 * T[t + 1] + 3), c = V.slice(3 * T[t + 2], 3 * T[t + 2] + 3);
    s += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  log(`skin volume ${Math.round(s / 6 / 1000)} ml (faces ${s > 0 ? 'out: OK' : 'IN: WRONG'})`);
}

// ---------- 6. follow weights (tibia, femur, patella) ----------
// A smooth "heat spread" between fixed zones, so the skin bends over the whole knee (no kinks or twists at 90°): the leg end
// follows the tibia, the thigh end the femur, the skin over the kneecap the patella, the stab incisions the patellar tendon
// there (js/knee.js portalsNow moves the portals like the tendon). In between: harmonic (each point = the average of its
// neighbours, distances in mm), solved by over-relaxed sweeps.
const nV = V.length / 3, WG = new Float64Array(3 * nGrid), FIX = new Uint8Array(nGrid);
const PT = P.patellar_tendon;
for (const id of ['al', 'am']) SLIT[id].w = portalWeight(portals[id], PT.base, PT.w);
for (let i = 0; i < N; i++) for (let j = 0; j < KA; j++) {
  const g = i * KA + j, v = vid[i][j], p = V.slice(3 * v, 3 * v + 3), front = Math.max(0, Math.cos(TH[j])) ** 2;
  let w = null;
  if (Y[i] <= SK.wTibMM) w = [1, 0, 0];
  else if (Y[i] >= SK.wFemMM[0] + (SK.wFemMM[1] - SK.wFemMM[0]) * front) w = [0, 1, 0];
  else if (['patella', 'patellar_cartilage'].some(k => { const h = partHit(k, p, SK.wPatMM); return h && h.d <= SK.wPatMM; })) w = [0, 0, 1];
  for (const id of ['al', 'am']) if (Math.hypot(p[0] - portals[id][0], p[1] - portals[id][1], p[2] - portals[id][2]) <= SK.wPortalMM) w = [1 - SLIT[id].w, 0, SLIT[id].w];
  if (w) { FIX[g] = 1; WG.set(w, 3 * g); } else WG.set([Y[i] > 20 ? 0 : 1, Y[i] > 20 ? 1 : 0, 0], 3 * g);
}
{
  const nb = [], wt = [];   // 4 neighbours each, weight 1 / distance² (mm)
  const at = g => V.slice(3 * vid[Math.floor(g / KA)][g % KA], 3 * vid[Math.floor(g / KA)][g % KA] + 3);
  for (let g = 0; g < nGrid; g++) {
    const i = Math.floor(g / KA), j = g % KA, q = at(g), L = [i * KA + (j + 1) % KA, i * KA + (j + KA - 1) % KA];
    if (i > 0) L.push((i - 1) * KA + j); if (i < N - 1) L.push((i + 1) * KA + j);
    nb.push(L); wt.push(L.map(k => { const r = at(k); return 1 / Math.max(0.25, (r[0] - q[0]) ** 2 + (r[1] - q[1]) ** 2 + (r[2] - q[2]) ** 2); }));
  }
  for (let it = 0; it < SK.wSweeps; it++) for (let g = 0; g < nGrid; g++) {
    if (FIX[g]) continue;
    const L = nb[g], W1 = wt[g]; let s = 0;
    for (let a = 0; a < 3; a++) { let m = 0; s = 0; for (let k = 0; k < L.length; k++) { m += W1[k] * WG[3 * L[k] + a]; s += W1[k]; } WG[3 * g + a] += 1.9 * (m / s - WG[3 * g + a]); }
  }
  for (let g = 0; g < nGrid; g++) {   // clean: 0..1, sum 1
    const w = [0, 1, 2].map(a => Math.max(0, WG[3 * g + a])), s = w[0] + w[1] + w[2] || 1;
    WG.set(w.map(x => x / s), 3 * g);
  }
}
const SKB = new Uint8Array(4 * nV);
for (let v = 0; v < nV; v++) {
  const g = SRC[v], w = [WG[3 * g], WG[3 * g + 1], WG[3 * g + 2]], q = w.map(x => Math.round(x * 255));
  const diff = 255 - (q[0] + q[1] + q[2]); q[q.indexOf(Math.max(...q))] += diff;   // bytes sum to 255
  SKB.set([...q, Math.round(KINDS[v] / KIND_N * 255)], 4 * v);
}

// ---------- 7. numbers: gap to every part, sections ----------
const gs = new THREE.BufferGeometry();
gs.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(V), 3));
gs.setIndex(new THREE.BufferAttribute(Uint32Array.from(T), 1));
gs.computeVertexNormals();
const sbvh = new MeshBVH(gs, { indirect: true }), wind = makeWinding(Float64Array.from(V), Uint32Array.from(T));
/** Signed gap (mm) from p to the skin: + inside (winding number: the skin is closed). */
function skinGap(p) {
  v3.set(p[0], p[1], p[2]);
  sbvh.closestPointToPoint(v3, hit);
  return wind(p[0], p[1], p[2]) > 0.5 ? hit.distance : -hit.distance;
}
const gaps = {};
let worst = { mm: Infinity, part: '' };
for (const key of Object.keys(K.parts)) {
  const pos = K.parts[key].pos;
  let m = Infinity;
  for (let i = 0; i < pos.length; i += 6) { const g = skinGap([pos[i] * 1000, pos[i + 1] * 1000, pos[i + 2] * 1000]); if (g < m) m = g; }
  gaps[key] = r1(m);
  if (m < worst.mm) worst = { mm: m, part: key };
}
log(`smallest gap part -> skin (MRI pose): ${r1(worst.mm)} mm (${worst.part}); ` + Object.entries(gaps).map(([k, g]) => `${k} ${g}`).join(', '));
const sections = [-60, -30, -10, 0, 10, 30, 60, 100].map(y => {
  let i = 0; while (i < N - 1 && Y[i] < y) i++;
  const ring = Array.from({ length: KA }, (_, j) => V.slice(3 * vid[i][j], 3 * vid[i][j] + 3));
  const xs = ring.map(q => q[0]), zs = ring.map(q => q[2]);
  let circ = 0; for (let j = 0; j < KA; j++) { const a = ring[j], b = ring[(j + 1) % KA]; circ += Math.hypot(a[0] - b[0], a[2] - b[2]); }
  return { yMM: Y[i], widthMM: r1(Math.max(...xs) - Math.min(...xs)), xMM: [r1(Math.min(...xs)), r1(Math.max(...xs))], depthMM: r1(Math.max(...zs) - Math.min(...zs)),
    zMM: [r1(Math.min(...zs)), r1(Math.max(...zs))], circumferenceMM: Math.round(circ) };
});
for (const s of sections) log(`section y ${s.yMM}: width ${s.widthMM} (x ${s.xMM.join('..')}), depth ${s.depthMM} (z ${s.zMM.join('..')}), round ${s.circumferenceMM} mm`);
const incisions = {};
for (const id of ['al', 'am']) {
  const S = SLIT[id];
  incisions[id] = { portalMM: portals[id], lengthMM: r1(Y[S.iB] - Y[S.iA]), gapMM: SK.gapMM, column: S.jS, rows: [S.iA, S.iB], envelopeMM: r1(PORT[id].depth),
    tendonWeight: +S.w.toFixed(3), verts: { left: S.L, right: S.R, floor: S.chains[2] } };
}

// ---------- 8. GLB + json ----------
const doc = new Document(), buf = doc.createBuffer();
const idx = nV < 65536 ? Uint16Array.from(T) : Uint32Array.from(T);
const prim = doc.createPrimitive()
  .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(V, x => x / 1000)).setBuffer(buf))
  .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(Float32Array.from(UV)).setBuffer(buf))
  .setAttribute('_SKIN', doc.createAccessor().setType('VEC4').setArray(SKB).setNormalized(true).setBuffer(buf))
  .setIndices(doc.createAccessor().setType('SCALAR').setArray(idx).setBuffer(buf));
doc.createScene('skin').addChild(doc.createNode('skin').setMesh(doc.createMesh('skin').addPrimitive(prim)));
await new NodeIO().write(path.join(OUT, 'skin.glb'), doc);
const bytes = fs.statSync(path.join(OUT, 'skin.glb')).size;
const info = {
  version: 1, date: new Date().toISOString().slice(0, 10), file: 'skin.glb', bytes, triangles: T.length / 3, vertices: nV,
  source: 'made-up envelope (SPEC R2 option 2) by tools/parts/skin.mjs round the Open Knee(s) oks008 knee, MRI pose (built on CC BY 4.0 data, see CREDITS.md); the oks008 MRI was not reachable',
  rings: N, around: KA, yTopMM: SK.yTop, yBotMM: SK.yBot, minGapMM: SK.minGap, thicknessMM: SK.thick, drape: SK.drape,
  smallestGapMM: r1(worst.mm), smallestGapPart: worst.part, gapMM: gaps, sections, incisions,
};
fs.writeFileSync(path.join(OUT, 'skin.json'), JSON.stringify(info, null, 1));
log(`wrote skin.glb: ${T.length / 3} triangles, ${nV} vertices, ${(bytes / 1e6).toFixed(2)} MB · done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
