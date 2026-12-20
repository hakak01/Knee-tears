// knee-tears repair R2: where the joint cavity (where the scope / probe tips can go) and the skin lie in the box, in the 5
// knee positions, placed EXACTLY as the app places them (js/boxmath.js kneePlacement, siteFor; js/posefit.js solvePose with
// the motion table; js/softfollow.js to move the cavity with the bones; js/skinmath.js to bend the skin). Used by
// tools/template/box.mjs (the smaller box and its 1:1 template). Needs `npm install` in tools/parts.
// Box frame (mm): origin = the AL hole; x = AL -> AM (your right); y = up; z = toward you (the front wall is z = 0; inside z < 0).
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { readKnee, readSkin } from '../parts/kneeglb.mjs';
import { parseSDF } from '../../js/sdf.js';
import { buildPoseModel, solvePose, vertexNormals, pickNormals, poseParams, useShaft, shaftDir, useTable, POSE_IDS, POSE_SHORT } from '../../js/posefit.js';
import { boxFrame, kneePlacement, siteFor, legFrame, toBox } from '../../js/boxmath.js';
import { lineWeights, portalWeight, portalNow, portalDropMM, FLUID } from '../../js/kneemath.js';
import { followTables, followPt, boneWeights } from '../../js/softfollow.js';
import { invRigid } from '../../js/posefit.js';
import { apply4 } from '../../js/kneemath.js';
import { skinPose, decodeSkin } from '../../js/skinmath.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** Box holes (mm, box frame) -> the app's box frame (metres, room = box frame). top / tam optional. */
export function makeFrame(holes) {
  const m = v => v.map(x => x / 1000);
  const extra = {};
  for (const id of ['lam', 'top', 'tam']) if (holes[id]) extra[id] = m(holes[id]);
  return boxFrame(m(holes.al), m(holes.am), m(holes.low), [0, 0.3, 0.6], extra, null);   // you stand in front (+z)
}

/** The knee, its cavity points and skin, posed for every position: { id: { site, cavity [[x,y,z] mm box], skin [...] , portals } }. */
export async function fitAll(holes, step = 2) {
  const K = await readKnee(), P = K.parts, B = K.sdf.fields, man = K.man, tib = man.tibia, n = man.numbers;
  const raw = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'models/knee/soft_cavity.bin')));
  const CAV = parseSDF(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)).fields.cavity;
  // cavity points as built: inside the cavity, not in bone (+ cartilage) or a meniscus (where an instrument tip can be)
  const cav = [], o = CAV.o, cell = 1 / CAV.invC, dims = CAV.n;
  for (let x = o[0]; x < o[0] + dims[0] * cell; x += step / 1000) for (let y = o[1]; y < o[1] + dims[1] * cell; y += step / 1000)
    for (let z = o[2]; z < o[2] + dims[2] * cell; z += step / 1000) {
      if (CAV.dist(x, y, z) >= -0.0005) continue;
      if (B.tibia.dist(x, y, z) <= 0 || B.femur.dist(x, y, z) <= 0 || B.patella.dist(x, y, z) <= 0 || B.menisci.dist(x, y, z) <= 0) continue;
      cav.push([x, y, z]);
    }
  const cat = (a, b) => { const q = new Float32Array(a.length + b.length); q.set(a); q.set(b, a.length); return q; };
  const VC = P.femoral_cartilage.pos;
  const m = buildPoseModel({ tib, cartV: VC, cartN: pickNormals(VC, vertexNormals(VC, P.femoral_cartilage.idx), tib), femV: P.femur.pos, tibV: P.tibia.pos,
    patV: cat(P.patella.pos, P.patellar_cartilage.pos), patCartV: P.patellar_cartilage.pos, level: true,
    tibDist: (x, y, z) => B.tibia.dist(x, y, z), femDist: (x, y, z) => B.femur.dist(x, y, z) });
  useShaft(m, shaftDir(tib, n.mriFlexionDeg, n.femurCoronalDeg));
  m.motion = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/motion.json'), 'utf8')); useTable(true);
  m.tibDistCart = (x, y, z) => B.tibia.dist(x, y, z); m.fluidMM = FLUID.gapMM;
  const cfg = { valgusMM: 4, varusMM: 4, valgusFlexDeg: 25, level: true, fluidMM: FLUID.gapMM, pmFlexDeg: 10, erDeg: 10, pieCrust: false, flexDeg: 90, stressPct: 100 };
  const PT = P.patellar_tendon.pos, ptw = lineWeights(PT, p => B.tibia.dist(...p) - B.patella.dist(...p));
  const S = await readSkin(), { W } = decodeSkin(S.raw, S.pos.length / 3);
  const frame = makeFrame(holes), leg = legFrame(tib, n.shaftLeanDeg || 0), out = {};
  const restW = cav.map(p => boneWeights(B.tibia.dist(...p), B.femur.dist(...p), B.patella.dist(...p)));
  for (const id of POSE_IDS) {
    const prm = poseParams(id, { ...cfg, id }, m.restFlex), r = solvePose(m, prm);
    const drop = portalDropMM(r.flexDeg + n.mriFlexionDeg, FLUID.gapMM);
    const pn = {};
    for (const s of ['al', 'am']) { const q = portalNow(man.portalsMM[s], portalWeight(man.portalsMM[s], PT, ptw), r.P); pn[s] = [q[0], q[1], q[2] - drop]; }
    const site = siteFor(id, frame, 0.049), pl = kneePlacement(frame, leg, pn, site, { side: 'right', flexDeg: prm.flex, turn: prm.turn });
    const R = pl.R, t = pl.t, room = p => [R[0] * p[0] + R[1] * p[1] + R[2] * p[2] + t[0], R[3] * p[0] + R[4] * p[1] + R[5] * p[2] + t[1], R[6] * p[0] + R[7] * p[1] + R[8] * p[2] + t[2]];
    const box = p => toBox(frame, room(p)).map(x => x * 1000);
    const T = followTables(r.F, r.P, m.axis.p), posed = cav.map((p, i) => followPt(T, p, restW[i]));
    // reachable: a straight line from the AL or the AM portal to the point clear of bone, cartilage and menisci (the app
    // stops the drawn scope / probe on them; js/boxmath.js STOP)
    const Fi = invRigid(r.F), Pi = invRigid(r.P);
    const hard = q => Math.min(B.tibia.dist(...q), B.femur.dist(...apply4(Fi, q)), B.patella.dist(...apply4(Pi, q)), B.menisci.dist(...q));
    const ports = ['al', 'am'].map(s => pn[s].map(x => x / 1000));
    const seen = q => ports.some(a => { const d = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], L = Math.hypot(...d), k = Math.max(1, Math.ceil(L / 0.001));
      for (let j = 1; j < k; j++) { const u = j / k; if (hard([a[0] + d[0] * u, a[1] + d[1] * u, a[2] + d[2] * u]) < 0) return false; } return true; });
    const reach = posed.filter(seen);
    const cavity = posed.map(box), reachable = reach.map(box);
    const sk = new Float32Array(S.pos.length); skinPose(S.pos, W, r.F, r.P, sk);
    const skin = []; for (let i = 0; i < sk.length; i += 3) skin.push(box([sk[i], sk[i + 1], sk[i + 2]]));
    out[id] = { name: POSE_SHORT[id], flex: r.flexDeg, site, cavity, reachable, skin, alErrMM: pl.errMM.al, amErrMM: pl.errMM.am, ids: pl.ids,
      box, R, t, F: r.F, P: r.P, portals: pn };   // repair R5: knee point (m) -> box (mm) (= R p + t, m, with makeFrame); femur / patella pose; portals (mm)
  }
  return { out, nCavity: cav.length, frame, K };
}

export const ext = pts => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } return { lo, hi }; };

// run alone: print the cavity / skin extents per position for a box with AL, AM, LOW (+ TOP, TOP-AM if given as JSON)
if (process.argv[1] && process.argv[1].endsWith('boxfit.mjs')) {
  const holes = { al: [0, 0, 0], am: [49, 0, 0], low: [0, -49, 0], ...(process.argv[2] ? JSON.parse(process.argv[2]) : {}) };
  const { out, nCavity } = await fitAll(holes);
  console.log(`cavity: ${nCavity} points (2 mm grid); holes ${JSON.stringify(holes)}`);
  const f = v => v.map(x => x.toFixed(0)).join(' / ');
  for (const [id, o] of Object.entries(out)) {
    const c = ext(o.cavity), s = ext(o.skin.filter(p => p[2] < 0)), q = ext(o.reachable);
    console.log(`${o.name.padEnd(12)} ${o.flex.toFixed(0)}° on ${o.site} (${o.ids.al}+${o.ids.am}, AM err ${o.amErrMM.toFixed(1)} mm): cavity x ${f([c.lo[0], c.hi[0]])} y ${f([c.lo[1], c.hi[1]])} z ${f([c.lo[2], c.hi[2]])}` +
      `\n             reachable ${o.reachable.length}: x ${f([q.lo[0], q.hi[0]])} y ${f([q.lo[1], q.hi[1]])} z ${f([q.lo[2], q.hi[2]])} | skin in the box x ${f([s.lo[0], s.hi[0]])} y ${f([s.lo[1], s.hi[1]])}; reachable outside the front wall: ${o.reachable.filter(p => p[2] > 0).length}`);
  }
}
