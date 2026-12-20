// knee-tears repair R3: danger structures, posterior incision, spoon (js/dangermath.js, models/knee/danger.json from
// tools/parts/danger.mjs). Needs `npm install` in tools/parts (reads the Draco knee). Run from the repo root:
//   node tests/danger.test.mjs
// Checks: the file (17 structures (repair R5: + the infrapatellar branch of the saphenous nerve): nerves 2-3 mm, vessels 5-7 mm, muscles / tendons, weights, capsule patch); every
// structure inside the skin, off the bones and (nerves / vessels) outside the capsule as built AND in the 5 knee positions
// (bent like the skin); the Atbasi 2019 check: the nearest nerve to the capsule exit of an inside-out needle (from the
// opposite portal) through a posterior-horn longitudinal tear, medial and lateral, at 90° and in extension (±5 mm of the
// cadaver means 17.3 / 13.7 / 11 / 8 mm); the incisions (Chahla 2016 defaults, sliders, warnings, opening); the spoon
// stops the needles; knot warning; speed.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { readKnee, readSkin, surfaceGap } from '../tools/parts/kneeglb.mjs';
import { buildPoseModel, solvePose, vertexNormals as vNormals, pickNormals, poseParams, useShaft, shaftDir, useTable, invRigid, POSE_IDS, POSE_SHORT } from '../js/posefit.js';
import { lineWeights, portalWeight, portalNow, portalDropMM, FLUID, apply4 } from '../js/kneemath.js';
import { skinPose, pushOut, spreadPush, skinGraph, pinPortals, decodeSkin, segHit, KIND } from '../js/skinmath.js';
import { decodeDanger, poseDanger, skinGrid, surfDist, nearest, nearestTo, halfT, incisionLine, cutValue, incisionWarnings, spoonFrame, spoonHit,
  stopAtSpoon, knotWarning, STEPS, DANGER_KINDS } from '../js/dangermath.js';
import { tearModel, fragLineAt, V } from '../js/tearmath.js';
import { analysePass, debugPasses } from '../js/repairmath.js';
import { tearDist } from '../js/tearmath.js';
import { parseSDF } from '../js/sdf.js';
const PUSH_M = 0.003, PIN_SIGMA_M = 0.008, MEN_SLIDE = { meniscus_m: [0.0054, 0.0038], meniscus_l: [0.0063, 0.0040] };   // as js/skin.js, js/knee.js

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const f1 = x => (x === null || x === undefined || !Number.isFinite(x) ? '—' : x.toFixed(1));

const K = await readKnee(), P = K.parts, B = K.sdf.fields, tib = K.man.tibia, n = K.man.numbers;
const S = await readSkin(), info = S.info, N = S.pos.length / 3, { W, kind } = decodeSkin(S.raw, N);
const json = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/danger.json'), 'utf8'));
const D = decodeDanger(json, 1);
const raw = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'models/knee/soft_cavity.bin')));
const CAV = parseSDF(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)).fields.cavity;
const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/tears.json'), 'utf8'));

// ---------- 1. the file ----------
{
  const st = D.structures, kinds = {}; for (const s of st) kinds[s.kind] = (kinds[s.kind] || 0) + 1;
  const need = ['saph', 'gsv', 'sart', 'grac', 'semimem', 'gastM', 'itb', 'biceps', 'cpn', 'gastL', 'popA', 'popV', 'tibN'];
  ok(st.length === 17 && need.every(id => st.some(s => s.id === id)) && st.filter(s => s.branchOf === 'saph').length >= 1 && st.filter(s => s.branchOf === 'saph').length <= 4,
    `danger.json: ${st.length} structures (${Object.entries(kinds).map(([k, v]) => `${v} ${k}s`).join(', ')}), ${st.filter(s => s.branchOf).length} posteromedial saphenous branches`);
  // repair R5: the infrapatellar branch of the saphenous nerve: anteromedial, below the joint line in front, not a posteromedial branch
  const ip = st.find(s => s.id === 'ipbsn'), ipp = [];
  if (ip) for (let i = 0; i < ip.base.length; i += 3) ipp.push([ip.base[i], ip.base[i + 1], ip.base[i + 2]]);
  const ipFront = ipp.filter(p => p[2] > 0 && Math.atan2(p[0], p[2]) < 60 * Math.PI / 180), ipLow = ipFront.length ? Math.max(...ipFront.map(p => p[1])) : 1;
  ok(ip && ip.kind === 'nerve' && !ip.branchOf && ipFront.length > 10 && ipFront.every(p => p[0] > -0.005) && ipLow < 0.0,
    `infrapatellar branch (repair R5): ${ipp.length} points, ${ipFront.length} anteromedial (< 60° from the front), all medial, highest in front ${f1(ipLow * 1000)} mm (below the joint line)`);
  const nervesOK = st.filter(s => s.kind === 'nerve').every(s => s.r * 2000 >= 2 - 1e-6 && s.r * 2000 <= 3 + 1e-6);
  const vesselsOK = st.filter(s => s.kind === 'vessel').every(s => s.r * 2000 >= 5 - 1e-6 && s.r * 2000 <= 7 + 1e-6);
  ok(nervesOK && vesselsOK, 'nerves 2-3 mm, vessels 5-7 mm across (SPEC)');
  let wBad = 0; for (const s of st) for (let i = 0; i < s.W.length; i += 3) if (Math.abs(s.W[i] + s.W[i + 1] + s.W[i + 2] - 1) > 0.01) wBad++;
  ok(wBad === 0 && json.note.includes('APPROXIMATE'), 'weights add up to 1 everywhere; the file says APPROXIMATE');
  // Patterson 2019: posteromedial branches from 5.3 cm above to 3.0 cm below the joint line
  const ys = st.filter(s => s.branchOf === 'saph').map(s => s.base[1] * 1000);
  ok(Math.max(...ys) <= 53 && Math.min(...ys) >= -30, `saphenous branches leave the nerve between ${f1(Math.max(...ys))} and ${f1(Math.min(...ys))} mm (Patterson: +53 to −30 mm)`);
  ok(D.capsule.nTh * D.capsule.nY * 3 === D.capsule.base.length, `capsule patch ${D.capsule.nTh} × ${D.capsule.nY} points`);
}

// ---------- 2. as built: inside the skin, off bone, nerves / vessels outside the capsule ----------
const gap0 = await surfaceGap(S.pos, S.idx);
const fibGap = await surfaceGap(P.fibula.pos, P.fibula.idx);
function clearances(D, skinGap, boneD) {
  const r = {};
  for (const s of D.structures) {
    let sk = Infinity, bn = Infinity, cp = Infinity;
    for (let i = 0; i < s.pos.length; i += 3) {
      const p = [s.pos[i], s.pos[i + 1], s.pos[i + 2]];
      sk = Math.min(sk, skinGap(...p) - halfT(s)); bn = Math.min(bn, boneD(...p) - halfT(s));
      if (boneD === bone0) cp = Math.min(cp, CAV.dist(...p) - 0.002 - halfT(s));
    }
    r[s.id] = { sk: sk * 1000, bn: bn * 1000, cp: cp * 1000 };
  }
  return r;
}
const bone0 = (x, y, z) => Math.min(B.femur.dist(x, y, z), B.tibia.dist(x, y, z), B.patella.dist(x, y, z), B.menisci.dist(x, y, z), -fibGap(x, y, z));
{
  const c = clearances(D, gap0, bone0), v = Object.values(c);
  const sk = Math.min(...v.map(x => x.sk)), bn = Math.min(...v.map(x => x.bn));
  const cpNV = Math.min(...D.structures.filter(s => DANGER_KINDS[s.kind]).map(s => c[s.id].cp));
  ok(sk >= 0.3 && bn >= 0.3, `as built: every structure inside the skin (≥ ${f1(sk)} mm) and off the bones / menisci (≥ ${f1(bn)} mm)`);
  ok(cpNV >= 1.5, `as built: nerves and vessels outside the capsule (≥ ${f1(cpNV)} mm beyond the cavity wall + 2 mm)`);
}

// ---------- 3. the 5 knee positions (as tests/skin.test.mjs: the skin posed, pinned, pushed off bone) ----------
const cat = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
const VC = P.femoral_cartilage.pos;
const m = buildPoseModel({ tib, cartV: VC, cartN: pickNormals(VC, vNormals(VC, P.femoral_cartilage.idx), tib), femV: P.femur.pos, tibV: P.tibia.pos,
  patV: cat(P.patella.pos, P.patellar_cartilage.pos), patCartV: P.patellar_cartilage.pos, level: true,
  tibDist: (x, y, z) => B.tibia.dist(x, y, z), femDist: (x, y, z) => B.femur.dist(x, y, z) });
useShaft(m, shaftDir(tib, n.mriFlexionDeg, n.femurCoronalDeg));
m.motion = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/motion.json'), 'utf8')); useTable(true);
m.tibDistCart = (x, y, z) => B.tibia.dist(x, y, z); m.fluidMM = FLUID.gapMM;
const cfg = { id: 'flex90', valgusMM: 4, varusMM: 4, valgusFlexDeg: 25, level: true, fluidMM: 6, pmFlexDeg: 10, erDeg: 10, pieCrust: false, flexDeg: 90, stressPct: 100 };
const G = skinGraph(S.pos, S.idx), skip = Uint8Array.from(kind, k => (k === KIND.skin ? 0 : 1));
const ptBase = P.patellar_tendon.pos, ptw = lineWeights(ptBase, p => B.tibia.dist(...p) - B.patella.dist(...p));
const posed = {};
let worstMs = 0;
for (const id of POSE_IDS) {
  const prm = poseParams(id, { ...cfg, id }, m.restFlex), r = solvePose(m, prm), F = r.F, Pm = r.P, Fi = invRigid(F), Pi = invRigid(Pm);
  const bone = (x, y, z) => Math.min(B.tibia.dist(x, y, z), B.femur.dist(...apply4(Fi, [x, y, z])), B.patella.dist(...apply4(Pi, [x, y, z])), B.menisci.dist(x, y, z));
  const boneF = (x, y, z) => Math.min(bone(x, y, z), -fibGap(x, y, z));
  const drop = portalDropMM(r.flexDeg + n.mriFlexionDeg, FLUID.gapMM);
  const pn = s => { const q = portalNow(info.incisions[s].portalMM, portalWeight(info.incisions[s].portalMM, ptBase, ptw), Pm); return [q[0], q[1], q[2] - drop]; };
  const sk = new Float32Array(S.pos.length);
  skinPose(S.pos, W, F, Pm, sk);
  pinPortals(sk, S.pos, ['al', 'am'].map(s => ({ ids: [...info.incisions[s].verts.left, ...info.incisions[s].verts.right], rest: info.incisions[s].portalMM.map(x => x / 1000), to: pn(s).map(x => x / 1000) })), PIN_SIGMA_M);
  const before = sk.slice(), pushed = pushOut(sk, bone, PUSH_M, skip);
  if (pushed) { spreadPush(sk, before, G); pushOut(sk, bone, PUSH_M, skip); }
  const t0 = performance.now();
  const kFlex = Math.min(1, Math.max(0, (r.flexDeg + n.mriFlexionDeg) / 90));
  poseDanger(D, F, Pm, bone, { pos: sk, nrm: vNormals(sk, S.idx), grid: skinGrid(sk), skip }, kFlex);
  worstMs = Math.max(worstMs, performance.now() - t0);
  const sg = await surfaceGap(sk, S.idx), c = clearances(D, sg, boneF), v = Object.entries(c);
  const skMin = Math.min(...v.map(x => x[1].sk)), bnMin = Math.min(...v.map(x => x[1].bn));
  const skW = v.find(x => x[1].sk === skMin)[0], bnW = v.find(x => x[1].bn === bnMin)[0];
  // nerves and vessels must stay inside (their surface); muscle bands may touch the skin from inside (they lie under it)
  const isNV = k => DANGER_KINDS[D.structures.find(s => s.id === k).kind];
  const nvSk = Math.min(...v.filter(([k]) => isNV(k)).map(x => x[1].sk)), nvBn = Math.min(...v.filter(([k]) => isNV(k)).map(x => x[1].bn));
  // muscle / tendon bands may be squeezed a little onto bone where the skin creases behind the bent knee
  ok(nvSk >= 0 && skMin >= -1 && nvBn >= -0.3 && bnMin >= -2.5, `${POSE_SHORT[id]} (${f1(r.flexDeg)}°): nerves / vessels inside the skin (≥ ${f1(nvSk)} mm) and off the bones (≥ ${f1(nvBn)} mm); bands ≥ ${f1(skMin)} mm inside (${skW}), ≥ ${f1(bnMin)} mm off bone (${bnW})`);
  posed[id] = { F, Pm, sk, flex: r.flexDeg, pn, bone, k: Math.min(1, Math.max(0, (r.flexDeg + n.mriFlexionDeg) / 90)), danger: D.structures.map(s => s.pos.slice()), caps: D.capsule.pos.slice() };
}
ok(worstMs < 80, `posing the structures + pushing them off bone + into the skin (once the knee has arrived): ${worstMs.toFixed(1)} ms (Node)`);
const usePose = id => { const q = posed[id]; D.structures.forEach((s, i) => s.pos.set(q.danger[i])); D.capsule.pos.set(q.caps); return q; };

// ---------- 4. Atbasi 2019: inside-out needle from the OPPOSITE portal through the middle of a posterior-horn longitudinal
// tear (the rim at half its height), straight on: the nearest nerve to where it leaves the capsule ----------
const ATBASI = { m: { flex90: 17.3, ext: 13.7, nerve: 'saphenous nerve' }, l: { flex90: 11, ext: 8, nerve: 'common peroneal nerve' } };
const res = {};
for (const side of ['m', 'l']) for (const id of ['flex90', 'ext']) {
  const q = usePose(id), t = list.tears.find(x => x.id === `long-${side}-post`), mt = tearModel(t, 1), key = side === 'm' ? 'meniscus_m' : 'meniscus_l';
  const shiftZ = q.k * (MEN_SLIDE[key][0] + MEN_SLIDE[key][1]) / 2, Fr = mt.frag, L = fragLineAt(mt, (Fr.a0 + Fr.a1) / 2);
  const tearK = [L.p[0], L.p[1], L.p[2] - shiftZ], portal = q.pn(side === 'm' ? 'al' : 'am').map(x => x / 1000);
  const dir = V.nrm(V.sub(tearK, portal)), end = V.add(tearK, V.mul(dir, 0.03));
  const env = { m: mt, state: [0], men: r => B.menisci.dist(...r), shiftZ, cavity: k => CAV.dist(...k), skinHit: (a, b) => segHit(q.sk, S.idx, a, b), danger: D };
  const r = analysePass(env, [portal, end]);
  // Atbasi measured to the nerve trunk (saphenous / common peroneal); the small posteromedial branches are reported apart
  const want = ATBASI[side][id], got = r.capsule && nearestTo(D, r.capsule, s => s.id === (side === 'm' ? 'saph' : 'cpn'));
  res[`${side}${id}`] = got && got.mm;
  ok(r.ok && r.crosses && r.capsule && got && Math.abs(got.mm - want) <= 5,
    `Atbasi ${side === 'm' ? 'medial' : 'lateral'} ${POSE_SHORT[id]}: capsule exit -> ${got ? got.name : '—'} ${f1(got && got.mm)} mm (cadaver ${want} ± 5); nearest nerve of all: ${r.exitNerve ? r.exitNerve.name + ' ' + f1(r.exitNerve.mm) : '—'} mm; the needle line passes ${f1(r.near && r.near.mm)} mm from the ${r.near ? r.near.name : '—'}`);
}
ok(res.mflex90 > res.mext && res.lflex90 > res.lext, `more room at 90° than in extension (medial ${f1(res.mflex90)} vs ${f1(res.mext)}, lateral ${f1(res.lflex90)} vs ${f1(res.lext)} mm), as Atbasi`);

// ---------- 5. incisions (rest skin) ----------
const restHit = (a, b) => segHit(S.pos, S.idx, a, b);
usePose('flex90');
const incM = incisionLine(D, 'medial', null, restHit), incL = incisionLine(D, 'lateral', null, restHit);
{
  const lm = D.landmarks, behind = (inc, lig) => Math.atan2(inc.C[0], inc.C[2]) - Math.atan2(lig[0], lig[2]);
  ok(incM && Math.abs(gap0(...incM.C)) < 0.0003 && behind(incM, lm.mclBack) > 0 && incM.A[1] > incM.B[1],
    `medial incision on the skin, ${f1(incM.prm.backMM)} mm behind the MCL, centre ${f1(incM.prm.upMM)} mm above the joint line, ${f1(incM.L * 1000)} mm long`);
  const tilt = Math.acos(Math.abs(incM.t[1])) / Math.PI * 180;
  ok(incM.B[1] * 1000 < -15 && incM.B[1] * 1000 > -25 && tilt < 35, `medial: oblique-vertical (${f1(tilt)}° off vertical), ends ${f1(-incM.B[1] * 1000)} mm below the joint line (Chahla: ~2 cm)`);
  ok(incL && Math.abs(gap0(...incL.C)) < 0.0003 && behind(incL, lm.lclBack) < 0 && Math.abs(incL.C[1] * 1000 - lm.jointLineMM.lateral * 1000) < 0.5 && incL.t[2] > 0,
    `lateral incision on the skin, behind the LCL, centred on the joint line, running down toward Gerdy's tubercle (front)`);
  // the cut: inside the ellipse > 0, the edge 0, outside < 0; a point on the far side of the knee is never cut
  const cutN = Array.from({ length: N }, (_, i) => cutValue(incM, [S.pos[3 * i], S.pos[3 * i + 1], S.pos[3 * i + 2]])).filter(x => x > 0).length;
  ok(cutValue(incM, incM.C) === 1 && cutValue(incM, incM.A) < 0.1 && cutN > 20 && cutN < 600 && cutValue(incM, [-incM.C[0], incM.C[1], incM.C[2]]) < 0,
    `the incision opens ${cutN} skin points (an ellipse ${f1(incM.L * 1000)} × ${f1(incM.open * 1000)} mm); none elsewhere`);
  // sliders
  const moved = incisionLine(D, 'medial', { backMM: 30, upMM: 5 }, restHit), up = incisionLine(D, 'medial', { backMM: 10, upMM: 15 }, restHit);
  ok(moved.th > incM.th + 15 && Math.abs(up.C[1] - incM.C[1] - 0.010) < 0.0005, `sliders: 20 mm further back = ${f1(moved.th - incM.th)}° round the leg; 10 mm up = ${f1((up.C[1] - incM.C[1]) * 1000)} mm`);
  ok(STEPS.backMM[0] === 0 && STEPS.upMM[1] === 20, 'slider ranges back 0-40 mm, up −20 to +20 mm');
  // warnings (posed at 90°: the rest incision ends are moved as the skin there, here: the nearest skin points)
  const near = q => { let b = 0, bd = Infinity; for (let i = 0; i < N; i++) { const d = (S.pos[3 * i] - q[0]) ** 2 + (S.pos[3 * i + 1] - q[1]) ** 2 + (S.pos[3 * i + 2] - q[2]) ** 2; if (d < bd) { bd = d; b = i; } } return [posed.flex90.sk[3 * b], posed.flex90.sk[3 * b + 1], posed.flex90.sk[3 * b + 2]]; };
  const wM = incisionWarnings(D, incM, near(incM.A), near(incM.B)), wL = incisionWarnings(D, incL, near(incL.A), near(incL.B));
  let backAt = null;
  for (let b = 0; b <= 40; b += 5) { const I = incisionLine(D, 'medial', { backMM: b, upMM: 5 }, restHit); if (incisionWarnings(D, I, near(I.A), near(I.B)).length) { backAt = b; break; } }
  let cpnAt = null;
  for (let b = 0; b <= 40; b += 5) { const I = incisionLine(D, 'lateral', { backMM: b, upMM: 0 }, restHit); if (incisionWarnings(D, I, near(I.A), near(I.B)).length) { cpnAt = b; break; } }
  ok(!wM.length && !wL.length && backAt !== null && backAt >= 15 && cpnAt !== null,
    `defaults give no warning; "too far back" from ${backAt} mm behind the MCL (saphenous nerve / vein); lateral "near the peroneal nerve" from ${cpnAt} mm behind the LCL`);
}

// ---------- 6. the spoon: needles through a posterior-horn tear stop on it (safe); without it they reach the skin. Extension
// (≈ the MRI pose: the cavity field here is as built; the app reads it through the soft-tissue follow) ----------
{
  for (const [side, inc] of [['m', incM], ['l', incL]]) {
    const q = usePose('ext'), sp = spoonFrame(D, inc, inc.C);
    const t = list.tears.find(x => x.id === `long-${side}-post`), mt = tearModel(t, 1), key = side === 'm' ? 'meniscus_m' : 'meniscus_l';
    const shiftZ = q.k * (MEN_SLIDE[key][0] + MEN_SLIDE[key][1]) / 2, Fr = mt.frag;
    const dist = r => tearDist(mt, [0], r, rr => B.menisci.dist(...rr)).d;
    const env = { m: mt, state: [0], men: r => B.menisci.dist(...r), shiftZ, cavity: k => CAV.dist(...k), skinHit: (a, b) => segHit(q.sk, S.idx, a, b), danger: D };
    let stopped = 0, total = 0, outNear = Infinity, capOK = true, inNear = Infinity;
    const passes = [];
    for (const a of [-4, 0, 4]) for (const P2 of debugPasses(mt, dist, (Fr.a0 + Fr.a1) / 2 + a * 0.001)) {
      const pathK = P2.map(r => [r[0], r[1], r[2] - shiftZ]);
      const rIn = analysePass({ ...env, spoon: sp }, pathK), rOut = analysePass({ ...env, spoon: null }, pathK);
      total++; if (rIn.stop) stopped++;
      if (rIn.stop && rIn.capsule && rIn.stop.mm < rIn.capsuleMM) capOK = false;   // it stops outside the capsule
      if (process.env.DBG) console.log('   ', side, a, rIn.stop && f1(rIn.stop.mm), f1(rIn.capsuleMM), f1(rIn.skinMM), rIn.capsule && rIn.capsule.map(x => f1(x * 1000)).join(','));
      if (rOut.near) outNear = Math.min(outNear, rOut.near.mm);
      if (rIn.stop && rIn.near) inNear = Math.min(inNear, rIn.near.mm);
      passes.push(rOut);
    }
    const capC = CAV.dist(...sp.c) - 0.002;
    // (a needle that leaves the capsule only ~3 mm under the made-up skin may pass the spoon's edge: at most one)
    ok(stopped >= total - 1 && capOK && capC > 0, `${side === 'm' ? 'medial' : 'lateral'} spoon (${f1(sp.th)}°, ${f1(capC * 1000)} mm outside the capsule): ${stopped}/${total} debug needles through the posterior horn stop on it, after the capsule`);
    // the spoon lies on the capsule, deep to the nerves and vessels: a needle stopped on it does not touch one
    ok(inNear > 0.5, `${side === 'm' ? 'medial' : 'lateral'} spoon in: the stopped needles stay ${f1(inNear)} mm from the nearest nerve / vessel`);
    ok(Number.isFinite(outNear), `${side === 'm' ? 'medial' : 'lateral'} spoon out: the needles go on to the skin; nearest danger structure ${f1(outNear)} mm`);
    const kw = knotWarning(D, inc, [], false, passes), kwIn = knotWarning(D, inc, [], true, passes), kwBack = knotWarning(D, inc, [{ id: 'back' }], true, passes);
    ok(kw && /Knot may trap/.test(kw) && !kwIn && kwBack && /too far back/.test(kwBack), `knot warning: spoon out -> "${kw}"; spoon in: none; too far back: warns`);
  }
  // a line straight out through the spoon's centre hits it there; one beside it (past its edge) does not
  const sp = spoonFrame(D, incM, incM.C), out = V.nrm([sp.c[0], 0, sp.c[2]]), side = V.add(sp.c, V.mul(sp.e1, 0.02));
  const h1 = spoonHit(sp, V.add(sp.c, V.mul(out, -0.01)), V.add(sp.c, V.mul(out, 0.01))), h2 = spoonHit(sp, V.add(side, V.mul(out, -0.01)), V.add(side, V.mul(out, 0.01)));
  ok(h1 && Math.hypot(...V.sub(h1.p, sp.c)) < 0.0007 && !h2, `spoon hit test: straight out through it stops at its centre (${f1(h1 && Math.hypot(...V.sub(h1.p, sp.c)) * 1000)} mm), 2 cm beside it misses`);
}

// ---------- 7. distances ----------
{
  const s = D.structures.find(x => x.id === 'saph'), c = [s.pos[30], s.pos[31], s.pos[32]];
  const out = [c[0] + 0.01, c[1], c[2]], r = nearestTo(D, out, x => x.id === 'saph');
  ok(Math.abs(surfDist(s, c) + s.r) < 1e-6 && r && r.mm > 7 && r.mm < 9.01, `surface distance: centre = −radius; 10 mm off the centre line = ${f1(r && r.mm)} mm to the surface`);
  const t0 = performance.now(), nr = nearest(D, [c, out]); const ms = performance.now() - t0;
  ok(nr && nr.touch && ms < 50, `a needle through the saphenous nerve touches it (${nr && nr.name}); nearest() ${ms.toFixed(1)} ms`);
}

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
