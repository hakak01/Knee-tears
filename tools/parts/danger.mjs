// knee-tears repair R3: DANGER STRUCTURES round the oks008 knee (SPEC "R3 Danger structures, posterior incision, spoon,
// assistant view"). Dev tool (Node), run once:  cd tools/parts && node danger.mjs   (~20 s) -> models/knee/danger.json
// APPROXIMATE: Open Knee(s) has no nerves, vessels or muscles. They are placed by hand from textbook / cadaver-study
// anatomy (Patterson 2019 Knee 26:660; Atbasi 2019 Ulus Travma Acil Cerrahi Derg 25:555; Chahla 2016 Arthrosc Tech 5:e163)
// relative to THIS knee's bones and its made-up skin (tools/parts/skin.mjs, MRI pose = straight knee).
// Each structure is a centre line through hand-placed control points: (angle round the leg, height, depth under the skin)
// for the superficial ones, or knee-frame points for the deep ones. The line is smoothed, then pushed so that it lies
// inside the skin, off the bones and menisci, and outside the joint capsule (soft-tissue cavity wall + 2 mm), each with
// room for its own radius. Nerves 2-3 mm and vessels 5-7 mm across (SPEC) are tubes; muscles and tendons are flat bands
// lying parallel to the skin. glide = +1 (medial) / −1 (lateral): it glides back round the knee in flexion (js/dangermath.js
// GLIDE). Each point carries the weights (tibia, femur, patella) of the nearest skin point, so it bends
// with the knee exactly as the skin round it (js/skinmath.js skinPose; js/danger.js).
// Also: a POSTERIOR CAPSULE patch (the cavity wall + 2 mm behind the joint, for the assistant view and the spoon), and the
// landmarks for the posterior incisions (collateral ligament back edges, adductor tubercle, posteromedial tibial plateau,
// Gerdy's tubercle, fibular head). Angles: 0° = front, +90° = medial, ±180° = back, −90° = lateral (a RIGHT knee).
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { readKnee, readSkin, surfaceGap } from './kneeglb.mjs';
import { decodeSkin, segHit, KIND } from '../../js/skinmath.js';
import { parseSDF } from '../../js/sdf.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), OUT = path.join(ROOT, 'models/knee');
const t0 = Date.now(), DEG = Math.PI / 180, r1 = x => +x.toFixed(1), r3 = x => +x.toFixed(3);
const log = (...a) => console.log(...a);

// ---------- the structures (mm, degrees). th = angle round the leg, y = height (joint line ~0), d = depth under the skin.
// Deep ones as knee-frame points p: [x, y, z]. r = tube radius; band: w = width, t = thickness. ----------
const NERVE = '#f2d64b', ART = '#d0262b', VEIN = '#3a4fb4', MUSCLE = '#a8423c', TENDON = '#e9e4d2';
export const DANGER = [
  // medial: saphenous nerve (its sartorial branch below the split ~5 cm above the epicondyle, Patterson 2019): deep under
  // the sartorius in the thigh, out between the sartorius and gracilis near the joint line, then down the leg with the
  // great saphenous vein. 1-4 posteromedial branches from 5.3 cm above to 3.0 cm below the joint line (Patterson 2019): 3 here.
  { id: 'saph', glide: 1, name: 'saphenous nerve', kind: 'nerve', side: 'medial', r: 1.25, color: NERVE,
    pts: [[128, 116, 15], [134, 80, 11], [141, 50, 6], [145, 22, 4], [146, 0, 3.5], [141, -22, 3], [131, -45, 3], [124, -74, 3]] },
  { id: 'saphB1', glide: 1, name: 'saphenous nerve branch', kind: 'nerve', side: 'medial', r: 1.0, color: NERVE, branchOf: 'saph',
    pts: [[143, 42, 5], [137, 35, 6], [132, 29, 7]] },
  { id: 'saphB2', glide: 1, name: 'saphenous nerve branch', kind: 'nerve', side: 'medial', r: 1.0, color: NERVE, branchOf: 'saph',
    pts: [[146, 12, 4], [139, 6, 5.5], [133, 1, 7]] },
  { id: 'saphB3', glide: 1, name: 'saphenous nerve branch', kind: 'nerve', side: 'medial', r: 1.0, color: NERVE, branchOf: 'saph',
    pts: [[142, -20, 3], [135, -25, 4.5], [129, -29, 6]] },
  // knee-tears repair R5 (SPEC): the INFRAPATELLAR BRANCH of the saphenous nerve (approximate): leaves the saphenous nerve
  // near the joint line, runs forward and down across the anteromedial knee below the patella, toward the tibial tubercle
  // (at risk with the AM portal and anteromedial outside-in needles). Subcutaneous; no flexion glide.
  { id: 'ipbsn', name: 'infrapatellar branch of the saphenous nerve', kind: 'nerve', side: 'medial', r: 1.0, color: NERVE,
    pts: [[143, 16, 4], [128, 10, 3], [108, 1, 2.5], [86, -9, 2.2], [62, -17, 2], [40, -23, 2], [20, -27, 2]] },
  { id: 'gsv', glide: 1, name: 'great saphenous vein', kind: 'vessel', side: 'medial', r: 2.5, color: VEIN,
    pts: [[124, 116, 3], [129, 60, 3], [136, 22, 3], [138, 0, 3], [133, -22, 3], [124, -45, 3], [117, -74, 3]] },
  { id: 'sart', glide: 1, name: 'sartorius', kind: 'muscle', side: 'medial', w: 16, t: 5, color: MUSCLE,
    pts: [[122, 116, 6.5], [128, 60, 6.5], [135, 25, 7], [138, 0, 7], [131, -22, 6], [114, -38, 4.5], [100, -50, 4]] },
  { id: 'grac', glide: 1, name: 'gracilis', kind: 'tendon', side: 'medial', w: 8, t: 4.5, color: TENDON,
    pts: [[140, 116, 9], [147, 60, 8.5], [151, 25, 8.5], [152, 0, 8.5], [144, -22, 6.5], [123, -38, 5], [106, -52, 4]] },
  { id: 'semimem', glide: 1, name: 'semimembranosus', kind: 'muscle', side: 'medial', w: 13, t: 6, color: MUSCLE,
    pts: [[152, 116, 17], [154, 60, 13], [150, 25, 10], [141, 5, 9], [133, -9, 8]] },
  { id: 'gastM', name: 'medial gastrocnemius', kind: 'muscle', side: 'medial', w: 18, t: 6, color: MUSCLE,
    p: [[31, 40, -24], [27, 16, -33], [23, 0, -37], [20, -30, -47], [17, -60, -58], [16, -74, -61]] },
  // lateral: iliotibial band to Gerdy's tubercle; biceps femoris tendon to the fibular head; the common peroneal nerve behind
  // (medial to) the biceps, round the fibular neck; lateral gastrocnemius.
  { id: 'itb', glide: -1, name: 'iliotibial band', kind: 'tendon', side: 'lateral', w: 22, t: 2.5, color: TENDON,
    pts: [[-96, 116, 3], [-93, 60, 3], [-88, 30, 3], [-80, 5, 3], [-70, -14, 3.5], [-64, -21, 4]] },
  { id: 'biceps', glide: -1, name: 'biceps femoris', kind: 'tendon', side: 'lateral', w: 10, t: 5, color: TENDON,
    pts: [[-142, 116, 8], [-133, 60, 7], [-126, 25, 6], [-121, 0, 6], [-114, -17, 6]] },
  { id: 'cpn', glide: -1, name: 'common peroneal nerve', kind: 'nerve', side: 'lateral', r: 1.5, color: NERVE,
    pts: [[-154, 116, 13], [-150, 60, 11], [-144, 25, 9], [-141, 0, 8.5], [-131, -20, 6.5], [-115, -32, 4.5], [-106, -39, 4], [-94, -47, 4], [-84, -55, 4.5]] },
  { id: 'gastL', name: 'lateral gastrocnemius', kind: 'muscle', side: 'lateral', w: 16, t: 6, color: MUSCLE,
    p: [[-26, 38, -23], [-24, 15, -31], [-22, 0, -37], [-20, -30, -47], [-18, -60, -57], [-16, -74, -60]] },
  // midline, behind the capsule: popliteal artery (deepest), popliteal vein, tibial nerve (most superficial)
  { id: 'popA', name: 'popliteal artery', kind: 'vessel', side: 'mid', r: 3.0, color: ART,
    p: [[6, 116, 2], [3, 80, -8], [0, 50, -20], [-2, 25, -30], [-3, 0, -33], [-3, -25, -37], [-4, -50, -40], [-4, -74, -42]] },
  { id: 'popV', name: 'popliteal vein', kind: 'vessel', side: 'mid', r: 3.5, color: VEIN,
    p: [[3, 116, -5], [-1, 80, -15], [-4, 50, -27], [-6, 25, -36], [-7, 0, -39], [-7, -25, -44], [-7, -50, -48], [-7, -74, -50]] },
  { id: 'tibN', name: 'tibial nerve', kind: 'nerve', side: 'mid', r: 1.5, color: NERVE,
    p: [[-2, 116, -10], [-5, 80, -21], [-8, 50, -32], [-10, 25, -40], [-10, 0, -43], [-10, -25, -48], [-9, -50, -54], [-9, -74, -57]] },
];
const ROOM = { skin: 1.0, bone: 1.0, capsule: 3.5 };   // mm kept clear (beyond the structure's own radius / half thickness); capsule: room for the spoon (1 mm off it)
const ROOM_BAND = { skin: 0.5, bone: 0.5, capsule: 0.3 };   // muscles / tendons may lie on the capsule (the ITB does)
const CAPSULE_MM = 2;                                     // capsule = the cavity wall + this (as js/repairmath.js REPAIR.capsuleMM)
const STEP = 2;                                           // mm between centre-line points

// ---------- load ----------
const K = await readKnee(), B = K.sdf.fields, P = K.parts;
const S = await readSkin(), N = S.pos.length / 3, { W: SW, kind: SKIND } = decodeSkin(S.raw, N);
const skinGap = await surfaceGap(S.pos, S.idx);                       // m: + inside the skin
const raw = zlib.gunzipSync(fs.readFileSync(path.join(OUT, 'soft_cavity.bin')));
const CAV = parseSDF(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)).fields.cavity;
const fibBVH = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P.fibula.pos, 3)); g.setIndex(new THREE.BufferAttribute(P.fibula.idx, 1)); return new MeshBVH(g); })();
const v3 = new THREE.Vector3(), hit = {};
const fib = (x, y, z) => { v3.set(x, y, z); fibBVH.closestPointToPoint(v3, hit); return hit.distance; };   // unsigned (outside is all we need)
const bone = (x, y, z) => Math.min(B.femur.dist(x, y, z), B.tibia.dist(x, y, z), B.patella.dist(x, y, z), B.menisci.dist(x, y, z), fib(x, y, z));
const capsule = (x, y, z) => CAV.dist(x, y, z) - CAPSULE_MM / 1000;   // + outside the capsule
const grad = (f, p, h = 0.0004) => { const g = [0, 1, 2].map(i => { const a = p.slice(), b = p.slice(); a[i] += h; b[i] -= h; return f(...a) - f(...b); }); const l = Math.hypot(...g) || 1; return g.map(x => x / l); };

/** The skin point at angle th (deg), height y (mm) along a ray from the leg's axis (x 0, z 0): knee point (m) or null. */
function skinAt(th, y) {
  const d = [Math.sin(th * DEG), 0, Math.cos(th * DEG)], o = [0, y / 1000, 0];
  const h = segHit(S.pos, S.idx, o, [d[0] * 0.2, o[1], d[2] * 0.2]);
  return h ? h.p : null;
}
/** th, y, depth (mm) -> knee point (m): depth under the skin along the ray (toward the axis). */
function underSkin(th, y, d) {
  const s = skinAt(th, y); if (!s) throw new Error(`no skin at ${th}° ${y} mm`);
  const L = Math.hypot(s[0], s[2]);
  return [s[0] * (1 - d / 1000 / L), s[1], s[2] * (1 - d / 1000 / L)];
}

// ---------- centre lines: Catmull-Rom through the control points, every STEP mm; then pushed into place ----------
function catmull(C) {
  const out = [];
  for (let i = 0; i < C.length - 1; i++) {
    const p0 = C[Math.max(0, i - 1)], p1 = C[i], p2 = C[i + 1], p3 = C[Math.min(C.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(...p2.map((x, k) => x - p1[k])) * 1000 / 0.5));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map(c => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
    }
  }
  out.push(C[C.length - 1]);
  return out;
}
function resample(L, step) {
  const cum = [0]; for (let i = 1; i < L.length; i++) cum.push(cum[i - 1] + Math.hypot(...L[i].map((x, k) => x - L[i - 1][k])));
  const n = Math.max(2, Math.round(cum[cum.length - 1] / step)), out = [];
  for (let j = 0, i = 0; j <= n; j++) {
    const s = cum[cum.length - 1] * j / n; while (i < L.length - 2 && cum[i + 1] < s) i++;
    const t = (s - cum[i]) / Math.max(1e-12, cum[i + 1] - cum[i]);
    out.push(L[i].map((x, k) => x + (L[i + 1][k] - x) * t));
  }
  return out;
}
/** Push each point inside the skin, off bone and outside the capsule (room for its own radius rr, m); smooth a little. */
function settle(L, rr, R = ROOM, fixedEnds = true) {
  const need = { skin: rr + R.skin / 1000, bone: rr + R.bone / 1000, cap: rr + R.capsule / 1000 };
  for (let it = 0; it < 14; it++) {
    for (let i = 0; i < L.length; i++) {
      let p = L[i];
      for (let k = 0; k < 3; k++) {
        const bg = bone(...p); if (bg < need.bone) { const g = grad(bone, p); p = p.map((x, c) => x + g[c] * (need.bone - bg)); }
        const cg = capsule(...p); if (cg < need.cap) { const g = grad(capsule, p); p = p.map((x, c) => x + g[c] * (need.cap - cg)); }
        const sg = skinGap(...p); if (sg < need.skin) { const g = grad(skinGap, p); p = p.map((x, c) => x + g[c] * (need.skin - sg)); }   // last: never out of the skin
      }
      L[i] = p;
    }
    if (it < 10) for (let i = 1; i < L.length - 1; i++) L[i] = L[i].map((x, c) => 0.5 * x + 0.25 * (L[i - 1][c] + L[i + 1][c]));   // smooth
  }
  // the cut ends stay on the cut planes (y = the skin's ends) where they started there
  if (fixedEnds) for (const i of [0, L.length - 1]) { const y0 = L[i][1]; if (Math.abs(y0 * 1000 - S.info.yTopMM) < 3 || Math.abs(y0 * 1000 - S.info.yBotMM) < 3) L[i][1] = y0; }
  return L;
}
/** The nearest plain skin point's weights (tibia, femur, patella). */
const skinIds = []; for (let i = 0; i < N; i++) if (SKIND[i] === KIND.skin) skinIds.push(i);
function weightsAt(p) {
  let b = -1, bd = Infinity;
  for (const i of skinIds) { const d = (S.pos[3 * i] - p[0]) ** 2 + (S.pos[3 * i + 1] - p[1]) ** 2 + (S.pos[3 * i + 2] - p[2]) ** 2; if (d < bd) { bd = d; b = i; } }
  return [SW[3 * b], SW[3 * b + 1], SW[3 * b + 2]];
}

const structures = [], report = [];
const yTop = S.info.yTopMM / 1000 - 0.0005, yBot = S.info.yBotMM / 1000 + 0.0005;
for (const D of DANGER) {
  const ctrl = D.p ? D.p.map(q => q.map(x => x / 1000)) : D.pts.map(([th, y, d]) => underSkin(th, Math.max(S.info.yBotMM + 0.5, Math.min(S.info.yTopMM - 0.5, y)), d));
  for (const q of ctrl) q[1] = Math.max(yBot, Math.min(yTop, q[1]));
  const rr = (D.r ?? D.t / 2) / 1000;
  let L = resample(catmull(ctrl), STEP / 1000);
  L = settle(L, rr, D.w ? ROOM_BAND : ROOM);
  L = resample(L, STEP / 1000);
  for (const q of L) q[1] = Math.max(yBot, Math.min(yTop, q[1]));
  // clearances after settling (mm, beyond the radius)
  let cs = Infinity, cb = Infinity, cc = Infinity;
  for (const q of L) { cs = Math.min(cs, skinGap(...q) - rr); cb = Math.min(cb, bone(...q) - rr); cc = Math.min(cc, capsule(...q) - rr); }
  const pts = [], nrm = [], W = [];
  for (const q of L) {
    pts.push(...q.map(x => r1(x * 1000)));
    W.push(...weightsAt(q).map(r3));
    if (D.w) { const g = grad(skinGap, q); nrm.push(...g.map(x => r3(-x))); }   // band: lies parallel to the skin (normal = out)
  }
  const len = (L.length - 1) * STEP;
  structures.push({ id: D.id, name: D.name, kind: D.kind, side: D.side, ...(D.r ? { rMM: D.r } : { wMM: D.w, tMM: D.t }), color: D.color,
    ...(D.branchOf ? { branchOf: D.branchOf } : {}), ...(D.glide ? { glide: D.glide } : {}), pts, W, ...(D.w ? { nrm } : {}) });
  report.push(`${D.id.padEnd(8)} ${String(L.length).padStart(3)} pts ${String(len).padStart(4)} mm · clear of skin ${cs * 1000 < 0 ? 'NO ' : ''}${(cs * 1000).toFixed(1)}, bone ${(cb * 1000).toFixed(1)}, capsule ${(cc * 1000).toFixed(1)} mm`);
}
report.forEach(l => log(l));

// ---------- posterior capsule patch: for each angle (95° medial round the back to −95° lateral) and height, march in from
// the skin to the cavity wall + 2 mm (the capsule's outer face, as js/repairmath.js capsule exits) ----------
const CAPS = { th0: 95, th1: 265, dth: 2.5, y0: -14, y1: 26, dy: 2 };
const nTh = Math.round((CAPS.th1 - CAPS.th0) / CAPS.dth) + 1, nY = Math.round((CAPS.y1 - CAPS.y0) / CAPS.dy) + 1;
const cpts = [], cW = [];
for (let j = 0; j < nY; j++) for (let i = 0; i < nTh; i++) {
  const th = CAPS.th0 + i * CAPS.dth, y = CAPS.y0 + j * CAPS.dy, s = skinAt(th, y), L = Math.hypot(s[0], s[2]);
  let r = L, q = s;
  while (r > 0.004) { r -= 0.0002; q = [s[0] * r / L, s[1], s[2] * r / L]; if (capsule(...q) <= 0) break; }
  let lo = r, hi = r + 0.0002;   // bisection to 0.01 mm
  for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2, p = [s[0] * m / L, s[1], s[2] * m / L]; if (capsule(...p) <= 0) lo = m; else hi = m; }
  q = [s[0] * hi / L, s[1], s[2] * hi / L];
  cpts.push(...q.map(x => r1(x * 1000)));
  const wf = Math.min(1, Math.max(0, (q[1] * 1000 - 4) / 16)), sm = wf * wf * (3 - 2 * wf);   // tibia up to 4 mm above the joint line, femur from 20 mm
  cW.push(r3(1 - sm), r3(sm), 0);
}
log(`capsule patch ${nTh} × ${nY} points (${CAPS.th0}° to ${CAPS.th1 - 360}°, y ${CAPS.y0} to ${CAPS.y1} mm)`);

// ---------- landmarks for the posterior incisions (mm) ----------
const best = (k, score, filt = () => true) => { const p = P[k].pos; let b = -1e9, bp = null; for (let i = 0; i < p.length; i += 3) { const q = [p[i], p[i + 1], p[i + 2]]; if (!filt(q)) continue; const s = score(q); if (s > b) { b = s; bp = q; } } return bp.map(x => r1(x * 1000)); };
const jl = K.man.numbers.jointLineMM;
const landmarks = {
  jointLineMM: { medial: jl.medial, lateral: jl.lateral },
  mclBack: best('mcl', q => -q[2], q => Math.abs(q[1] - jl.medial / 1000) < 0.003),          // back edge of the MCL at the joint line
  lclBack: best('lcl', q => -q[2], q => Math.abs(q[1] - jl.lateral / 1000) < 0.003),
  medialEpicondyle: best('femur', q => q[0]),
  adductorTubercle: best('femur', q => q[0] - 0.3 * q[2], q => Math.abs(q[1] - 0.045) < 0.002),
  pmTibia: best('tibia', q => q[0] - q[2], q => q[1] > -0.012),                                // posteromedial tibial plateau
  plTibia: best('tibia', q => -q[0] - q[2], q => q[1] > -0.012),
  gerdy: best('tibia', q => -q[0] + q[2], q => q[1] < -0.008 && q[1] > -0.03),
  fibHead: best('fibula', q => q[1]),
  itbBackTop: underSkin(-100, 60, 3).map(x => r1(x * 1000)),                                   // the ITB's back edge, 6 cm up
};
log('landmarks', JSON.stringify(landmarks));

const out = {
  version: 1, date: new Date().toISOString().slice(0, 10),
  note: 'APPROXIMATE danger structures (no nerves, vessels or muscles in Open Knee(s)): placed by hand from cadaver-study anatomy round the oks008 bones and the made-up skin (tools/parts/danger.mjs). Built on Open Knee(s) oks008 (CC BY 4.0, see CREDITS.md).',
  sources: ['Patterson 2019 Knee 26:660 (saphenous nerve, posteromedial branches 5.3 cm above to 3.0 cm below the joint line)',
    'Atbasi 2019 Ulus Travma Acil Cerrahi Derg 25:555 (needle exit to nerve: medial 17.3 / 13.7 mm, lateral 11 / 8 mm at 90° / extension)',
    'Chahla 2016 Arthrosc Tech 5:e163 (medial and lateral approaches)'],
  frame: 'mm, knee frame, MRI pose (+x medial, +y up, +z front); W = weights (tibia, femur, patella) of the nearest skin point',
  roomMM: ROOM, roomBandMM: ROOM_BAND, capsuleMM: CAPSULE_MM, stepMM: STEP,
  structures,
  capsule: { ...CAPS, nTh, nY, pts: cpts, W: cW },
  landmarks,
  incision: { medial: { backMM: 10, upMM: 5, lengthMM: 50, openMM: 9 }, lateral: { backMM: 5, upMM: 0, lengthMM: 50, openMM: 9 } },
  spoon: { widthMM: 30, lengthMM: 40, upMM: 5, offMM: 1.0, slideDeg: 20 },
};
fs.writeFileSync(path.join(OUT, 'danger.json'), JSON.stringify(out));
log(`models/knee/danger.json: ${structures.length} structures, ${(fs.statSync(path.join(OUT, 'danger.json')).size / 1024).toFixed(0)} kB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
