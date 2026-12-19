// knee-tears repair R4: inside-out cannula + needle maths (js/insidemath.js) with the real knee, tears, skin and danger
// structures, the knee posed at 90° (as tests/danger.test.mjs: skin posed, pinned on the portals, pushed off bone;
// structures bent with it). Needs `npm install` in tools/parts (reads the Draco knee). Run from the repo root:
//   node tests/inside.test.mjs
// Checks: the curved cannula end (ends at the tip, bends by the zone's angle toward the chosen side; anterior < middle <
// posterior); the needle runs straight, bone stops it, the spoon stops it; a needle from the opposite portal through a medial
// posterior-horn longitudinal tear: crosses the tear, buzzes only in the meniscus, counts once out of the joint, the
// assistant takes it out of the skin; two such passes make a vertical stitch; SPEC "make testable": for a posterior horn
// tear, the cannula in the OPPOSITE portal aims the needle away from the back of the knee (midline nerve and vessels) compared
// with the same-side portal; live analysis speed.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { readKnee, readSkin } from '../tools/parts/kneeglb.mjs';
import { segHit, skinPose, pushOut, spreadPush, skinGraph, pinPortals, decodeSkin, KIND } from '../js/skinmath.js';
import { decodeDanger, incisionLine, spoonFrame, nearest, poseDanger, skinGrid } from '../js/dangermath.js';
import { buildPoseModel, solvePose, vertexNormals as vNormals, pickNormals, poseParams, useShaft, shaftDir, useTable, invRigid } from '../js/posefit.js';
import { lineWeights, portalWeight, portalNow, portalDropMM, FLUID, apply4 } from '../js/kneemath.js';
import { tearModel, fragLineAt, tearDist, V } from '../js/tearmath.js';
import { analysePass, makeStitch, needleBuzz, debugPasses } from '../js/repairmath.js';
import { cannulaFrame, advance, needleAt, passReady, takeReady, liveLines, along, ZONES, ZONE_IDS, IO, CURVES } from '../js/insidemath.js';
import { hookFrame } from '../js/probemath.js';
import { parseSDF } from '../js/sdf.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const f1 = x => (x === null || x === undefined || !Number.isFinite(x) ? '—' : x.toFixed(1));
const deg = (a, b) => Math.acos(Math.max(-1, Math.min(1, V.dot(V.nrm(a), V.nrm(b))))) * 180 / Math.PI;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const K = await readKnee(), B = K.sdf.fields, man = K.man, P = K.parts, tib = man.tibia, n = man.numbers;
const S = await readSkin(), info = S.info, { W, kind } = decodeSkin(S.raw, S.pos.length / 3);
const D = decodeDanger(JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/danger.json'), 'utf8')), 1);
const raw = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'models/knee/soft_cavity.bin')));
const CAV = parseSDF(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)).fields.cavity;
const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/tears.json'), 'utf8'));
const fibGap = null;
// the knee at 90° (as tests/danger.test.mjs section 3, one position)
const PUSH_M = 0.003, PIN_SIGMA_M = 0.008, SLIDE_M = (0.0054 + 0.0038) / 2;   // js/skin.js; js/knee.js medial meniscus slide
const cat = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
const VC = P.femoral_cartilage.pos;
const pm = buildPoseModel({ tib, cartV: VC, cartN: pickNormals(VC, vNormals(VC, P.femoral_cartilage.idx), tib), femV: P.femur.pos, tibV: P.tibia.pos,
  patV: cat(P.patella.pos, P.patellar_cartilage.pos), patCartV: P.patellar_cartilage.pos, level: true,
  tibDist: (x, y, z) => B.tibia.dist(x, y, z), femDist: (x, y, z) => B.femur.dist(x, y, z) });
useShaft(pm, shaftDir(tib, n.mriFlexionDeg, n.femurCoronalDeg));
pm.motion = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/motion.json'), 'utf8')); useTable(true);
pm.tibDistCart = (x, y, z) => B.tibia.dist(x, y, z); pm.fluidMM = FLUID.gapMM;
const cfg = { id: 'flex90', valgusMM: 4, varusMM: 4, valgusFlexDeg: 25, level: true, fluidMM: 6, pmFlexDeg: 10, erDeg: 10, pieCrust: false, flexDeg: 90, stressPct: 100 };
const POSE = process.env.POSE || 'valgus', pr = solvePose(pm, poseParams(POSE, { ...cfg, id: POSE }, pm.restFlex)), Fi = invRigid(pr.F), Pi = invRigid(pr.P);
const bone = (x, y, z) => Math.min(B.tibia.dist(x, y, z), B.femur.dist(...apply4(Fi, [x, y, z])), B.patella.dist(...apply4(Pi, [x, y, z])), B.menisci.dist(x, y, z));
const ptBase = P.patellar_tendon.pos, ptw = lineWeights(ptBase, q => B.tibia.dist(...q) - B.patella.dist(...q));
const drop = portalDropMM(pr.flexDeg + n.mriFlexionDeg, FLUID.gapMM);
const pn = s => { const q = portalNow(info.incisions[s].portalMM, portalWeight(info.incisions[s].portalMM, ptBase, ptw), pr.P); return [q[0], q[1], q[2] - drop]; };
const sk = new Float32Array(S.pos.length);
skinPose(S.pos, W, pr.F, pr.P, sk);
pinPortals(sk, S.pos, ['al', 'am'].map(s => ({ ids: [...info.incisions[s].verts.left, ...info.incisions[s].verts.right], rest: info.incisions[s].portalMM.map(x => x / 1000), to: pn(s).map(x => x / 1000) })), PIN_SIGMA_M);
{ const skip = Uint8Array.from(kind, k => (k === KIND.skin ? 0 : 1)), before = sk.slice();
  if (pushOut(sk, bone, PUSH_M, skip)) { spreadPush(sk, before, skinGraph(S.pos, S.idx)); pushOut(sk, bone, PUSH_M, skip); }
  const kF = Math.min(1, Math.max(0, (pr.flexDeg + n.mriFlexionDeg) / 90));
  poseDanger(D, pr.F, pr.P, bone, { pos: sk, nrm: vNormals(sk, S.idx), grid: skinGrid(sk), skip }, kF); }
const kFlex = Math.min(1, Math.max(0, (pr.flexDeg + n.mriFlexionDeg) / 90)), shiftZ = kFlex * SLIDE_M;
const portal = s => pn(s).map(x => x / 1000);
const hard = p => Math.min(B.tibia.dist(...p), B.femur.dist(...apply4(Fi, p)), B.patella.dist(...apply4(Pi, p)));   // bone + cartilage
const skinHit = (a, b) => segHit(sk, S.idx, a, b);
const toKnee = r => [r[0], r[1], r[2] - shiftZ];
console.log(`knee: ${POSE} ${f1(pr.flexDeg)}° (motion table), meniscus slide ${f1(shiftZ * 1000)} mm`);

// ---------- 1. the cannula's curved end ----------
{
  const tip = [0.01, -0.02, -0.2], d = V.nrm([0, -0.1, -1]), hf = hookFrame(tip, CURVES.left, undefined, d), hr = hookFrame(tip, CURVES.right, undefined, d);
  const bends = ZONE_IDS.map(z => { const c = cannulaFrame(tip, hf.d, hf.h, z); return { z, c, ang: deg(c.e, d), toward: V.dot(V.sub(c.e, V.mul(d, V.dot(c.e, d))), hf.h) }; });
  const endsOK = bends.every(b => dist(b.c.arc[b.c.arc.length - 1], tip) < 1e-9 && Math.abs(V.dot(V.sub(b.c.corner, tip), V.nrm(V.crs(d, hf.h)))) < 1e-9);
  let arcOK = true;
  for (const b of bends) { let L = 0; for (let i = 1; i < b.c.arc.length; i++) L += dist(b.c.arc[i], b.c.arc[i - 1]); arcOK = arcOK && Math.abs(L * 1000 - ZONES[b.z].arcMM) < 0.1; }
  ok(endsOK && arcOK, 'cannula: the curve ends exactly at the calibrated tip and has the zone\'s arc length');
  ok(bends.every(b => Math.abs(b.ang - ZONES[b.z].deg) < 0.01 && b.toward > 0) && bends[0].ang < bends[1].ang && bends[1].ang < bends[2].ang,
    `needle leaves the tip bent toward the chosen side: anterior ${f1(bends[0].ang)}°, middle ${f1(bends[1].ang)}°, posterior ${f1(bends[2].ang)}°`);
  const L = cannulaFrame(tip, hf.d, hf.h, 'post'), R = cannulaFrame(tip, hr.d, hr.h, 'post');
  ok(V.dot(hf.h, hr.h) < -0.999 && deg(L.e, R.e) > 89, `curve left vs right: mirror images about the shaft (${f1(deg(L.e, R.e))}° apart)`);
  ok(dist(V.add(tip, [0, 0, 0]), L.corner) * 1000 < 12 && dist(tip, L.corner) * 1000 > 9, `posterior cannula: bend starts ${f1(dist(tip, L.corner) * 1000)} mm from the tip`);
}

// ---------- 2. the needle runs straight; bone and the spoon stop it ----------
{
  const plane = p => p[1];                                           // "bone" below y = 0
  const r = advance([0, 0.01, 0], V.nrm([0, -1, 0]), 0, 0.03, plane, null);
  ok(r.stop === 'bone' && Math.abs(r.L - 0.01) <= IO.checkMM * 0.001 + 1e-9, `bone stops the needle at the surface (${f1(r.L * 1000)} mm of 10 mm)`);
  const r2 = advance([0, 0.01, 0], [1, 0, 0], 0, 0.03, plane, null), r3 = advance([0, 0.01, 0], [1, 0, 0], 0.02, 0.005, plane, null);
  ok(r2.stop === null && Math.abs(r2.L - 0.03) < 1e-9 && r3.L === 0.005 && r3.stop === null, 'no bone in the way: it goes the whole way; pulling back is never stopped');
  const tipAt = needleAt([1, 2, 3], [0, 0, 1], 0.5);
  ok(tipAt[2] === 3.5 && Math.abs(along([1, 2, 3], [0, 0, 1], [1, 5, 3.25]) - 0.25) < 1e-12, 'needle tip / along helpers');
}

// ---------- 3. a real pass: from the opposite (AL) portal through a medial posterior-horn longitudinal tear ----------
const t = list.tears.find(x => x.id === 'long-m-post'), m = tearModel(t, 1), F = m.frag, mid = (F.a0 + F.a1) / 2, Lt = fragLineAt(m, mid);
const men = r => B.menisci.dist(...r);
const incM = incisionLine(D, 'medial', null, skinHit), spM = spoonFrame(D, incM, incM.C);
const env = { m, state: [0], men, shiftZ, cavity: k => CAV.dist(...k), skinHit, spoon: null, danger: D };
const meniscusAt = p => tearDist(m, [0], [p[0], p[1], p[2] + shiftZ], men).d;
/** Drive one needle like js/inside.js: 10 mm presses until it counts / stops / is taken. Returns the run. */
function run(B0, e, spoon = null, maxPress = 16) {
  let L = 0, stop = null, an = null, rec = null, buzzIn = 0, buzzOut = 0, taken = false, last = null;
  for (let k = 0; k < maxPress && !taken; k++) {
    const want = Math.min(IO.maxMM * 0.001, L + IO.stepMM * 0.001);
    for (let l = L; l < want - 1e-9 && !stop;) {                      // small steps (frames at 60 mm/s, 72 fps ~ 0.8 mm)
      const r = advance(B0, e, l, Math.min(want, l + 0.0008), hard, spoon);
      l = L = r.L; stop = r.stop;
      const tip = needleAt(B0, e, L), b = last ? needleBuzz(meniscusAt(tip) * 1000, dist(tip, last) * 1000 / (1 / 72)) : null;
      if (b) { if (meniscusAt(tip) < 0) buzzIn++; else buzzOut++; }
      last = tip;
    }
    an = analysePass({ ...env, spoon }, [B0, needleAt(B0, e, L)]);
    if (!rec && passReady(an, L, stop, B0, true)) rec = an;
    if (rec && takeReady(L, stop, B0, rec.skin)) taken = true;
    if (stop) break;
  }
  return { L, stop, an, rec, buzzIn, buzzOut, taken };
}
const target = (h, g = 0.0004) => { const nn = m.n, ow = V.mul(V.nrm(V.crs(nn, Lt.t)), F.orient); return toKnee(V.add(V.add(Lt.p, V.mul(ow, g)), V.mul(nn, h))); };
{
  // the needle line from the AL portal (the opposite portal) through the tear at 2 heights of the rim; the cannula tip sits
  // 6 mm in front of the meniscus on that line (a curved cannula reaches round the condyle; a straight line from the portal
  // would graze it)
  const AL = portal('al');
  const line = h => {
    const aim = target(h), e = V.nrm(V.sub(aim, AL));
    let entry = null; for (let l = 0; l < 0.12 && !entry; l += 0.0002) if (meniscusAt(needleAt(AL, e, l)) < 0) entry = l;
    let back = 0.006; while (back > 0.002 && hard(needleAt(AL, e, entry - back)) < 0.001) back -= 0.0005;   // the tip clear of bone
    return { e, B0: needleAt(AL, e, entry - back), entry, back };
  };
  const res = [0.0025, 0.001].map(h => { const L0 = line(h); return { ...L0, r: run(L0.B0, L0.e), clear: hard(L0.B0) }; });
  const r = res[0].r;
  if (process.env.DBG) for (const x of res) console.log('  dbg', f1(x.entry * 1000), f1(x.clear * 1000), f1(x.r.L * 1000), x.r.stop, x.r.an && x.r.an.why, x.r.an && x.r.an.capsule, x.r.taken);
  ok(res.every(x => x.clear > 0), `cannula tips ${res.map(x => f1(x.back * 1000)).join(' / ')} mm in front of the meniscus, clear of bone (${res.map(x => f1(x.clear * 1000)).join(' / ')} mm)`);
  ok(r.rec && r.rec.ok && r.rec.crosses, `opposite portal (AL) -> medial posterior horn (${POSE}, ${f1(pr.flexDeg)}°): the pass counts (${r.rec ? r.rec.surface : '—'} surface, crosses the tear: ${r.rec && r.rec.crosses ? 'yes' : 'no'}, bites ${r.rec && r.rec.cross ? r.rec.cross.bites.map(b => f1(b.mm)).join(' / ') : '—'} mm, ${r.rec && r.rec.cross ? Math.round(r.rec.cross.angleDeg) : '—'}° to the tear)`);
  ok(r.rec && r.rec.capsule && !r.stop, `it counts once it has left the joint (capsule exit ${f1(r.rec && r.rec.capsuleMM)} mm past the meniscus); no bone in the way`);
  ok(r.buzzIn > 0 && r.buzzOut === 0, `buzz only while the tip is in the meniscus (${r.buzzIn} frames in, ${r.buzzOut} outside)`);
  ok(r.taken && r.rec && r.rec.skin, `the assistant takes it once it is ${IO.takeMM} mm out of the skin (needle ${f1(r.L * 1000)} mm, skin at ${f1(r.rec && r.rec.skin && along(res[0].B0, res[0].e, r.rec.skin) * 1000)} mm)`);
  const lines = liveLines({ locked: true, L: r.L, stop: r.stop, recorded: 1 }, r.an);
  ok(lines.length >= 3 && /crosses the tear: YES/.test(lines[1]) && /mm/.test(lines[2]), `live text: ${lines.join(' | ')}`);
  const both = res.every(x => x.r.rec && x.r.rec.crosses), st = both ? makeStitch(m, res[0].r.rec, res[1].r.rec) : null;
  ok(st && st.holds, `two needles 1.5 mm apart in height -> ${st ? st.kind : '—'} stitch that holds the tear (${st ? f1(st.alongMM) : '—'} mm apart along it)`);
  // the spoon (medial incision, Chahla default) stops the same needle behind the capsule: still a pass (safe)
  const rs = run(res[0].B0, res[0].e, spM);
  ok(rs.stop === 'spoon' && rs.rec && rs.rec.crosses && rs.taken, `spoon in: the needle stops on the spoon (${f1(rs.L * 1000)} mm out), the pass still counts, the assistant takes it`);
  // aimed 5 mm below the meniscus from the same cannula tip: the tibia stops it, no pass
  const eB = V.nrm(V.sub(toKnee(V.add(Lt.p, V.mul(m.n, -0.005))), res[0].B0)), rb = run(res[0].B0, eB);
  ok(rb.stop === 'bone' && !rb.rec, `aimed 5 mm below the meniscus: bone stops the needle at ${f1(rb.L * 1000)} mm, no pass`);
}

// ---------- 4. SPEC "make testable": opposite vs same-side portal for a posterior horn tear ----------
// Needle through the middle of the tear (rim at half height), straight on out of the skin. Distance from the needle (outside
// the meniscus) to the midline structures behind the knee (popliteal artery, vein, tibial nerve).
{
  const mid3 = S2 => S2.id === 'popA' || S2.id === 'popV' || S2.id === 'tibN';
  const res = {};
  for (const side of ['m', 'l']) {
    const tm = tearModel(list.tears.find(x => x.id === `long-${side}-post`), 1), Fr = tm.frag, Lp = fragLineAt(tm, (Fr.a0 + Fr.a1) / 2);
    const e2 = { ...env, m: tm };
    for (const pt of ['al', 'am']) {
      const Lk = toKnee(Lp.p), P0 = portal(pt), e = V.nrm(V.sub(Lk, P0)), an = analysePass(e2, [P0, V.add(Lk, V.mul(e, 0.03))]);
      const mm = an.ok && an.outPath ? nearest(D, an.outPath, mid3) : null;
      res[side + pt] = { an, mm: mm ? mm.mm : null, name: mm && mm.name, away: Math.atan2(e[0] * (side === 'm' ? 1 : -1), -e[2]) * 180 / Math.PI };
    }
  }
  for (const [side, opp, same] of [['m', 'al', 'am'], ['l', 'am', 'al']]) {
    const o = res[side + opp], s = res[side + same];
    ok(o.an.ok && s.an.ok && o.mm !== null && s.mm !== null && o.mm > s.mm && o.away > s.away + 10,
      `${side === 'm' ? 'medial' : 'lateral'} posterior horn: from the OPPOSITE portal (${opp.toUpperCase()}) the needle points ${f1(o.away)}° away from straight back (toward the ${side === 'm' ? 'medial' : 'lateral'} side) and passes ${f1(o.mm)} mm from the ${o.name}; from the same-side portal (${same.toUpperCase()}) ${f1(s.away)}°, ${f1(s.mm)} mm from the ${s.name}`);
  }
}

// ---------- 5. speed of the live analysis (js/inside.js runs it at most every IO.liveS) ----------
{
  const AL = portal('al'), e = V.nrm(V.sub(target(0.001), AL)), B0 = V.add(AL, V.mul(e, 0.02));
  const t0 = performance.now(); for (let i = 0; i < 5; i++) analysePass(env, [B0, needleAt(B0, e, 0.045)]); const ms = (performance.now() - t0) / 5;
  ok(ms < 40, `live pass analysis ${ms.toFixed(1)} ms (Node; run about 8 times a second while the needle moves)`);
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
