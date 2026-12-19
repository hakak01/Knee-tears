// knee-tears repair R2: the skin (models/knee/skin.glb + skin.json from tools/parts/skin.mjs, js/skinmath.js). Needs
// `npm install` in tools/parts (reads the Draco knee). Run from the repo root: node tests/skin.test.mjs
// Checks: the file (closed surface, weights, kinds, incisions), every knee part inside the skin as built, the skin maths
// (dual-quaternion blend), the 5 knee positions (nothing pokes through, stab incisions stay on the portals, no tearing or
// crumpling), the skin exit of a repair needle pass, speed.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readKnee, readSkin, surfaceGap } from '../tools/parts/kneeglb.mjs';
import { buildPoseModel, solvePose, vertexNormals, pickNormals, poseParams, useShaft, shaftDir, useTable, invRigid, POSE_IDS, POSE_SHORT } from '../js/posefit.js';
import { lineWeights, blendLine, portalWeight, portalNow, portalDropMM, FLUID, apply4 } from '../js/kneemath.js';
import { skinPose, pushOut, spreadPush, skinGraph, pinPortals, decodeSkin, segHit, dqOf, KIND } from '../js/skinmath.js';
import { tearModel, fragLineAt, V as V3 } from '../js/tearmath.js';
import { analysePass, REPAIR } from '../js/repairmath.js';
const PUSH_M = 0.003, PIN_SIGMA_M = 0.008;   // as js/skin.js (it imports three.js, so not imported here)
import { parseSDF } from '../js/sdf.js';
import zlib from 'zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const f1 = x => (x === null || x === undefined ? '—' : x.toFixed(1));

const K = await readKnee(), P = K.parts, B = K.sdf.fields, tib = K.man.tibia, n = K.man.numbers;
const S = await readSkin(), info = S.info, N = S.pos.length / 3;
const { W, kind } = decodeSkin(S.raw, N);

// ---------- 1. the file ----------
ok(info.vertices === N && info.triangles === S.idx.length / 3 && fs.statSync(path.join(ROOT, 'models/knee', info.file)).size === info.bytes,
  `skin.glb: ${N} vertices, ${info.triangles} triangles, ${(info.bytes / 1e6).toFixed(2)} MB (as skin.json says)`);
let wBad = 0; for (let i = 0; i < N; i++) if (Math.abs(W[3 * i] + W[3 * i + 1] + W[3 * i + 2] - 1) > 0.01) wBad++;
const kinds = new Set(kind);
ok(wBad === 0 && [0, 1, 2, 3, 4, 5, 6].every(k => kinds.has(k)), `weights (tibia + femur + patella) add up to 1 at every point; kinds ${[...kinds].sort().join(',')} (skin, wound lip, wound floor, cut-end rim, muscle, cortex, marrow)`);
const G = skinGraph(S.pos, S.idx), edges = new Map();   // points at the same place joined (wound edges, cut ends: copies)
for (let t = 0; t < S.idx.length; t += 3) for (let e = 0; e < 3; e++) {
  const a = G.node[S.idx[t + e]], b = G.node[S.idx[t + (e + 1) % 3]], k = a < b ? a * G.m + b : b * G.m + a; edges.set(k, (edges.get(k) || 0) + (a < b ? 1 : -1));
}
let open = 0; for (const v of edges.values()) if (v !== 0) open++;
ok(open === 0, `closed surface, faces all one way (${edges.size} edges, ${open} unpaired; ${N - G.m} copied points for colour edges)`);
{ const yb = info.yBotMM / 1000, yt = info.yTopMM / 1000, p = S.pos, I = S.idx; let bad = 0, n2 = 0;
  for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2], y0 = p[a + 1];
    if (!(Math.abs(y0 - yb) < 1e-5 || Math.abs(y0 - yt) < 1e-5) || Math.abs(p[b + 1] - y0) > 1e-5 || Math.abs(p[c + 1] - y0) > 1e-5) continue;
    const ny = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]); n2++; if ((ny > 0) !== (y0 > 0)) bad++; }
  ok(n2 > 1000 && bad === 0, `cut ends flat and facing out (${n2} faces, ${bad} wrong)`); }
for (const s of ['al', 'am']) {
  const c = info.incisions[s];
  ok(c && c.lengthMM >= 4 && c.lengthMM <= 8 && c.verts.left.length && c.verts.floor.length, `${s.toUpperCase()} stab incision: ${c.lengthMM} mm long, ${c.gapMM} mm open, at portal ${c.portalMM.join(' / ')} mm`);
}

// ---------- 2. every part inside the skin as built (the MRI pose) ----------
const gap0 = await surfaceGap(S.pos, S.idx);
const gapsOf = (gap, parts) => { const r = {}; for (const [k, pos] of Object.entries(parts)) { let m = Infinity; for (let i = 0; i < pos.length; i += 6) m = Math.min(m, gap(pos[i], pos[i + 1], pos[i + 2])); r[k] = m * 1000; } return r; };
const rest = gapsOf(gap0, Object.fromEntries(Object.entries(P).map(([k, p]) => [k, p.pos])));
const restMin = Math.min(...Object.values(rest)), restPart = Object.keys(rest).find(k => rest[k] === restMin);
ok(Object.keys(rest).length === 16 && restMin >= 2 && Math.abs(restMin - info.smallestGapMM) < 0.3,
  `all 16 parts inside the skin as built: smallest gap ${f1(restMin)} mm (${restPart}); skin.json says ${info.smallestGapMM} mm`);
console.log('     ' + Object.entries(rest).map(([k, g]) => `${k} ${f1(g)}`).join(', '));

// ---------- 3. skin maths ----------
{
  const I = dqOf(null), R90 = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0.01, 0.02, 0.03, 1];   // 90° about y, then moved
  const D = dqOf(R90), Rb = dqOf(invRigid(R90));
  ok(I.r.join() === '0,0,0,1' && I.d.every(x => x === 0) && Math.abs(Math.hypot(...D.r) - 1) < 1e-9 && D.r[3] >= 0 && Rb.r[3] >= 0, 'dual quaternions: identity, unit rotation part, short way round');
  const base = new Float32Array([0.05, 0.01, 0.02, -0.03, 0.04, 0.01]), out = new Float32Array(6);
  skinPose(base, new Float32Array([0, 1, 0, 0, 0, 1]), R90, R90, out);
  const want = [...apply4(R90, [0.05, 0.01, 0.02]), ...apply4(R90, [-0.03, 0.04, 0.01])];
  ok(want.every((x, i) => Math.abs(x - out[i]) < 1e-6), 'a point all on the femur / patella moves exactly with it');
  skinPose(base, new Float32Array([1, 0, 0, 1, 0, 0]), R90, R90, out);
  ok(out.every((x, i) => x === base[i]), 'a point all on the tibia stays');
  // halfway blend of a 90° turn about the x axis (a bending knee): the point keeps its distance from the axis (no "candy wrapper")
  const Rx = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1], b2 = new Float32Array([0, 0.03, 0.04]), o2 = new Float32Array(3);
  skinPose(b2, new Float32Array([0.5, 0.5, 0]), Rx, null, o2);
  ok(Math.abs(Math.hypot(o2[1], o2[2]) - 0.05) < 1e-6, `half on the tibia, half on the bent femur: distance from the hinge kept (${(Math.hypot(o2[1], o2[2]) * 1000).toFixed(3)} mm of 50)`);
  const hit = segHit(S.pos, S.idx, [0, 0, 0], [0, 0, 0.2]);
  ok(hit && hit.p[2] > 0.04 && hit.p[2] < 0.08 && gap0(...hit.p) > -1e-4 && gap0(...hit.p) < 1e-4, `a line straight forward from the joint centre meets the skin ${f1(hit && hit.p[2] * 1000)} mm in front`);
}

// ---------- 4. the 5 knee positions (as the app: js/kneepose.js, js/knee.js, js/kneeparts.js) ----------
const cat = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
const VC = P.femoral_cartilage.pos;
const m = buildPoseModel({ tib, cartV: VC, cartN: pickNormals(VC, vertexNormals(VC, P.femoral_cartilage.idx), tib), femV: P.femur.pos, tibV: P.tibia.pos,
  patV: cat(P.patella.pos, P.patellar_cartilage.pos), patCartV: P.patellar_cartilage.pos, level: true,
  tibDist: (x, y, z) => B.tibia.dist(x, y, z), femDist: (x, y, z) => B.femur.dist(x, y, z) });
useShaft(m, shaftDir(tib, n.mriFlexionDeg, n.femurCoronalDeg));
m.motion = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/motion.json'), 'utf8')); useTable(true);
m.tibDistCart = (x, y, z) => B.tibia.dist(x, y, z); m.fluidMM = FLUID.gapMM;
const cfg = { id: 'flex90', valgusMM: 4, varusMM: 4, valgusFlexDeg: 25, level: true, fluidMM: 6, pmFlexDeg: 10, erDeg: 10, pieCrust: false, flexDeg: 90, stressPct: 100 };
// bands as js/knee.js (blend + sag), quadriceps tendon femur -> patella
const BANDS = [['acl', 'femur', [0, -1, 1]], ['pcl', 'femur', [0, 0, -1]], ['mcl', 'femur', [1, 0, 0]], ['lcl', 'femur', [-1, 0, 0]], ['patellar_tendon', 'patella', null]];
const follow = {};
for (const [k, other] of BANDS) {
  const base = P[k].pos, w = lineWeights(base, p => B.tibia.dist(...p) - B[other].dist(...p)), ends = [[0, 0, 0, 0], [0, 0, 0, 0]];
  for (let i = 0; i < w.length; i++) { const e = w[i] < 0.1 ? ends[0] : w[i] > 0.9 ? ends[1] : null; if (e) { e[0] += base[3 * i]; e[1] += base[3 * i + 1]; e[2] += base[3 * i + 2]; e[3]++; } }
  const a = ends[0].slice(0, 3).map(x => x / ends[0][3]), b = ends[1].slice(0, 3).map(x => x / ends[1][3]);
  follow[k] = { base, w, a, b, L0: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) };
}
function band(k, M, hint) {
  const f = follow[k], out = new Float32Array(f.base.length); blendLine(f.base, f.w, M, out);
  if (hint) {
    const q = apply4(M, f.b), ax = [q[0] - f.a[0], q[1] - f.a[1], q[2] - f.a[2]], L = Math.hypot(...ax);
    if (L < f.L0) {
      const sag = Math.min(Math.sqrt(3 * L * (f.L0 - L) / 8), 0.1 * L), u = ax.map(x => x / L);
      const h = hint.map((x, i) => x - u[i] * (hint[0] * u[0] + hint[1] * u[1] + hint[2] * u[2])), hl = Math.hypot(...h) || 1;
      for (let i = 0; i < f.w.length; i++) { const s = sag * 4 * f.w[i] * (1 - f.w[i]); for (let c = 0; c < 3; c++) out[3 * i + c] += s * h[c] / hl; }
    }
  }
  return out;
}
const qw = lineWeights(P.quadriceps_tendon.pos, p => B.femur.dist(...p) - B.patella.dist(...p));
function quad(F, Pm) {
  const fem = new Float32Array(qw.length * 3), out = new Float32Array(qw.length * 3);
  blendLine(P.quadriceps_tendon.pos, new Float32Array(qw.length).fill(1), F, fem);
  const rel = mulM(Pm, invRigid(F)); blendLine(fem, qw, rel, out);
  return out;
}
function mulM(a, b) { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[4 * c + r] += a[4 * k + r] * b[4 * c + k]; return o; }
const xf = (pos, M) => { const o = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) o.set(apply4(M, [pos[i], pos[i + 1], pos[i + 2]]), i); return o; };
const ptW = portalWeight(info.incisions.al.portalMM, follow.patellar_tendon.base, follow.patellar_tendon.w);
const ptWam = portalWeight(info.incisions.am.portalMM, follow.patellar_tendon.base, follow.patellar_tendon.w);
const slitCentre = (pos, s) => { const v = [...info.incisions[s].verts.left, ...info.incisions[s].verts.right], c = [0, 0, 0];
  for (const i of v) for (let k = 0; k < 3; k++) c[k] += pos[3 * i + k] / v.length; return c.map(x => x * 1000); };
const areas = (pos) => { const A = new Float32Array(S.idx.length / 3);
  for (let t = 0; t < A.length; t++) { const a = 3 * S.idx[3 * t], b = 3 * S.idx[3 * t + 1], c = 3 * S.idx[3 * t + 2];
    const e1 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], e2 = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    A[t] = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2; } return A; };
const A0 = areas(S.pos), skip = Uint8Array.from(kind, k => (k === KIND.skin ? 0 : 1)), posed = {};
const backTri = Uint8Array.from({ length: A0.length }, (_, t) => { const a = 3 * S.idx[3 * t]; return Math.abs(Math.atan2(S.pos[a], S.pos[a + 2])) > Math.PI / 2 ? 1 : 0; });
let worstMs = 0;
const SK_STRETCH = 8;   // area ratio: at 90° the skin above the kneecap stretches ×4–5 and a few small triangles over the fibular head ×7
for (const id of POSE_IDS) {
  const prm = poseParams(id, { ...cfg, id }, m.restFlex), r = solvePose(m, prm), F = r.F, Pm = r.P;
  const Fi = invRigid(F), Pi = invRigid(Pm);
  // as js/skin.js setPose: bones + menisci (at rest here), push, spread the pushes, push again
  const bone = (x, y, z) => Math.min(B.tibia.dist(x, y, z), B.femur.dist(...apply4(Fi, [x, y, z])), B.patella.dist(...apply4(Pi, [x, y, z])), B.menisci.dist(x, y, z));
  // the portals as the app moves them (js/knee.js portalsNow: follow the tendon, keep their height, lower in extension)
  const drop = portalDropMM(r.flexDeg + n.mriFlexionDeg, FLUID.gapMM);
  const pn = s => { const q = portalNow(info.incisions[s].portalMM, s === 'al' ? ptW : ptWam, Pm); return [q[0], q[1], q[2] - drop]; };
  const sk = new Float32Array(S.pos.length), t0 = performance.now();
  skinPose(S.pos, W, F, Pm, sk);
  const pin = pinPortals(sk, S.pos, ['al', 'am'].map(s => ({ ids: [...info.incisions[s].verts.left, ...info.incisions[s].verts.right],
    rest: info.incisions[s].portalMM.map(x => x / 1000), to: pn(s).map(x => x / 1000) })), PIN_SIGMA_M);
  const before = sk.slice(), pushed = pushOut(sk, bone, PUSH_M, skip);
  if (pushed) { spreadPush(sk, before, G); pushOut(sk, bone, PUSH_M, skip); }
  worstMs = Math.max(worstMs, performance.now() - t0);
  posed[id] = { sk, F, Pm };
  const parts = { tibia: P.tibia.pos, tibial_cartilage_m: P.tibial_cartilage_m.pos, tibial_cartilage_l: P.tibial_cartilage_l.pos, fibula: P.fibula.pos,
    femur: xf(P.femur.pos, F), femoral_cartilage: xf(P.femoral_cartilage.pos, F), patella: xf(P.patella.pos, Pm), patellar_cartilage: xf(P.patellar_cartilage.pos, Pm),
    meniscus_m: P.meniscus_m.pos, meniscus_l: P.meniscus_l.pos, quadriceps_tendon: quad(F, Pm) };
  for (const [k, other, hint] of BANDS) parts[k] = band(k, other === 'femur' ? F : Pm, hint);
  const g = gapsOf(await surfaceGap(sk, S.idx), parts), mn = Math.min(...Object.values(g)), part = Object.keys(g).find(k => g[k] === mn);
  const off = s => { const c = slitCentre(sk, s), q = pn(s); return Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2]); };
  const A = areas(sk); let lo = Infinity, hi = 0, folds = 0, nb = 0;   // the front half may not crumple; behind the knee a crease may fold
  for (let t = 0; t < A.length; t++) { if (kind[S.idx[3 * t]] || kind[S.idx[3 * t + 1]] || kind[S.idx[3 * t + 2]]) continue; const q = A[t] / A0[t];
    hi = Math.max(hi, q); if (backTri[t]) { nb++; if (q < 0.1) folds++; } else lo = Math.min(lo, q); }
  ok(mn > 0, `${POSE_SHORT[id]} (${f1(r.flexDeg)}°): nothing pokes through: smallest gap ${f1(mn)} mm (${part}); ${pushed} skin points pushed off bone`);
  ok(off('al') < 0.5 && off('am') < 0.5, `${POSE_SHORT[id]}: incisions on the portals: AL ${f1(off('al'))} mm, AM ${f1(off('am'))} mm off (moved ${f1(pin * 1000)} mm onto them; portal ${f1(drop)} mm deeper in extension)`);
  ok(lo > 0.1 && hi < SK_STRETCH, `${POSE_SHORT[id]}: skin stretches ×${hi.toFixed(2)} at most (< ${SK_STRETCH}), front squeezed to ×${lo.toFixed(2)} at least; crease behind the knee: ${(100 * folds / nb).toFixed(1)} % of the back folded`);
}
ok(worstMs < 300, `posing the skin + pushing it off bone: ${worstMs.toFixed(0)} ms (Node; the app does this only when the knee has arrived)`);

// ---------- 5. repair: skin exit of a needle pass (js/repairmath.js analysePass + env.skinHit) ----------
{
  const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/tears.json'), 'utf8'));
  const raw = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'models/knee/soft_cavity.bin')));
  const CAV = parseSDF(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)).fields.cavity, M = B.menisci;
  const t = list.tears.find(x => x.id === 'long-m-body'), mt = tearModel(t, 1), st = [0], Fr = mt.frag, a = (Fr.a0 + Fr.a1) / 2;
  const L = fragLineAt(mt, a), out = V3.mul(V3.nrm(V3.crs(mt.n, L.t)), Fr.orient);
  // inside-out: from the inner part across the tear to the rim and on out (slightly down, as a needle aimed at the capsule)
  const start = V3.add(V3.add(L.p, V3.mul(out, -0.006)), V3.mul(mt.n, 0.0005)), end = V3.add(V3.add(L.p, V3.mul(out, 0.012)), V3.mul(mt.n, -0.001));
  const env = { m: mt, state: st, men: q => M.dist(q[0], q[1], q[2]), shiftZ: 0, cavity: k => CAV.dist(k[0], k[1], k[2]), skinHit: (p, q) => segHit(S.pos, S.idx, p, q) };
  const t0 = performance.now(), r = analysePass(env, [start, end]), ms = performance.now() - t0;
  ok(r.ok && r.crosses && r.skin && r.skinMM > (r.capsuleMM || 0) && r.skinMM < REPAIR.skinReachMM && r.skin[0] > 0.03,
    `inside-out pass through the medial body tear: capsule ${f1(r.capsuleMM)} mm, skin ${f1(r.skinMM)} mm past the meniscus, on the medial side (x ${f1(r.skin && r.skin[0] * 1000)} mm)`);
  ok(Math.abs(gap0(...r.skin)) < 0.0002 && ms < 80, `skin exit lies on the skin (${f1(Math.abs(gap0(...r.skin)) * 1000)} mm); pass analysis ${ms.toFixed(0)} ms`);
  const noSkin = analysePass({ ...env, skinHit: null }, [start, end]);
  ok(noSkin.skin === null, 'without the skin loaded: no skin exit (as R1)');
}

// ---------- 6. the smaller box (docs/box_template.json from tools/template/box.mjs): every reachable cavity point ≥ 10 mm
// from every wall in all 5 positions; holes AL, AM 49 mm right, LOW 49 mm below ----------
{
  const bx = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/box_template.json'), 'utf8')), { width: Wd, height: Ht, depth: Dp } = bx.insideMM;
  const xL = -bx.alFromLeftMM, xR = xL + Wd, yT = bx.alFromTopMM, yB = yT - Ht;
  const { fitAll } = await import('../tools/template/boxfit.mjs');
  const { out } = await fitAll(bx.holesMM);
  let worst = Infinity, where = '';
  for (const o of Object.values(out)) for (const p of o.reachable) { if (p[2] > 0) continue;
    const s = Math.min(p[0] - xL, xR - p[0], p[1] - yB, yT - p[1], p[2] + Dp); if (s < worst) { worst = s; where = o.name; } }
  ok(bx.holesMM.am[0] === 49 && bx.holesMM.low[1] === -49 && fs.existsSync(path.join(ROOT, 'docs/box_template.pdf')),
    `box template: ${Wd} × ${Ht} × ${Dp} mm inside, AM 49 mm right of AL, LOW 49 mm below AL, PDF there`);
  ok(worst >= 9.5, `every reachable cavity point ≥ 10 mm from the walls in all 5 positions (closest ${f1(worst)} mm, ${where})`);
}

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
