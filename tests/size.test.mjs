// Node test, Kn33-box v4.3: knee SIZE (js/kneescale.js: true size = average woman, 'man' = 1.12×, one uniform scale of
// every knee file), the portal rule (tools/parts/portalrule.mjs: AL 1 cm lateral to the patellar tendon, AM 1 cm medial,
// both just BEHIND the tendon) and the portals in the pose now (js/kneemath.js portalNow: they follow the tendon, so at 90°
// the patella / tendon / tibia touch the box wall).
// Reads knee.glb, so it needs `cd tools/parts && npm install` first. Run: node tests/size.test.mjs
import { readFileSync } from 'fs';
import { readKnee } from '../tools/parts/kneeglb.mjs';
import { tendonSection } from '../tools/parts/portalrule.mjs';
import { scaleFor, setKneeSize, scaleSDF, scaleMotion, scaleArray, KS, MAN_SCALE, SIZES } from '../js/kneescale.js';
import { buildPoseModel, solvePose, vertexNormals, pickNormals, poseParams, useShaft, shaftDir, useTable } from '../js/posefit.js';
import { lineWeights, blendLine, apply4, portalWeight, portalNow, shaftLean, portalDropMM, FLUID } from '../js/kneemath.js';
import { boxFrame, kneePlacement, tibPoint, dist, legFrame } from '../js/boxmath.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const f1 = x => x.toFixed(1);

// ---- 1. the size setting
const T = 49.0;   // knee-tears: oks008 AL–AM (mm)
ok(SIZES.join() === 'true,man' && scaleFor('true') === 1 && scaleFor('man') === MAN_SCALE && MAN_SCALE === 0.95, 'sizes: true (×1) and average man (×0.95)');
ok(setKneeSize('sawbone', T).mode === 'true' && KS.s === 1 && setKneeSize('box', T).s === 1 && setKneeSize('man', T).s === 0.95 && Math.abs(KS.alAmMM - 46.55) < 0.1,
  `old 'sawbone' / 'box' settings = true size; average man AL–AM ${f1(KS.alAmMM)} mm`);
setKneeSize('true', T);

// ---- 2. the files, true size and average-man size (knee-tears: s = 0.95)
const k1 = await readKnee(), k2 = await readKnee(), s = scaleFor('man');
const cw = k1.man.numbers.condyleWidthMM, pw = k1.man.numbers.plateauWidthMM;
ok(Math.abs(cw - 85.9) < 6 && Math.abs(pw - 79.2) < 5 && Math.abs(cw * s - 85.9) < 1 && Math.abs(pw * s - 79.2) < 1.5,
  `true size = a big man (oks008: condyles ${cw}, plateau ${pw} mm), ×0.95 = an average man (${f1(cw * s)} / ${f1(pw * s)}; men 85.9 / 79.2)`);
for (const p of Object.values(k2.parts)) scaleArray(p.pos, s);
scaleSDF(k2.sdf, s);
const motion1 = JSON.parse(readFileSync(new URL('../models/knee/motion.json', import.meta.url)));
const motion2 = scaleMotion(JSON.parse(readFileSync(new URL('../models/knee/motion.json', import.meta.url))), s);
let worst = 0;
for (const key of ['femur', 'tibia', 'patella', 'menisci']) for (let i = 0; i < 200; i++) {
  const p = [(Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.12];
  worst = Math.max(worst, Math.abs(k2.sdf.fields[key].dist(p[0] * s, p[1] * s, p[2] * s) - s * k1.sdf.fields[key].dist(...p)));
}
ok(worst < 1e-6, `scaled distance fields: d(s·p) = s·d(p) (worst ${(worst * 1000).toFixed(4)} mm, 800 points)`);
ok(Math.abs(motion2.rows[18].t[2] - s * motion1.rows[18].t[2]) < 1e-12 && motion2.rows[18].q.join() === motion1.rows[18].q.join(), 'motion table: translations × s, turns kept');

// ---- 2b. the portal rule in the files (MRI pose): 10 mm beside the tendon, 2 mm behind its back
const PM = k1.man.portalsMM, tt = k1.parts.patellar_tendon, sAL = tendonSection(tt.pos, tt.idx, PM.al[1]), sAM = tendonSection(tt.pos, tt.idx, PM.am[1]);
ok(Math.abs(sAL.lat - PM.al[0] - 10) < 0.15 && Math.abs(PM.am[0] - sAM.med - 10) < 0.15, `AL ${f1(sAL.lat - PM.al[0])} mm lateral to the tendon, AM ${f1(PM.am[0] - sAM.med)} mm medial to it`);
ok(Math.abs(sAL.backLat - PM.al[2] - 2) < 0.15 && Math.abs(sAM.backMed - PM.am[2] - 2) < 0.15 && sAL.front - PM.al[2] > 5,
  `seen from the side both lie just BEHIND the tendon (AL ${f1(sAL.backLat - PM.al[2])} mm behind its back, ${f1(sAL.front - PM.al[2])} mm behind its front)`);

// ---- 3. knee positions on the man-size knee: the same motion, s times larger
function model(k, motion, scale) {
  const P = k.parts, F = k.sdf.fields, tib = { ...k.man.tibia }, n = k.man.numbers;
  const cat = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  const V = P.femoral_cartilage.pos;
  const m = buildPoseModel({ tib, cartV: V, cartN: pickNormals(V, vertexNormals(V, P.femoral_cartilage.idx), tib), femV: P.femur.pos, tibV: P.tibia.pos,
    patV: cat(P.patella.pos, P.patellar_cartilage.pos), patCartV: P.patellar_cartilage.pos, level: false, scale,
    tibDist: (x, y, z) => Math.min(F.tibia.dist(x, y, z), F.menisci.dist(x, y, z)), femDist: (x, y, z) => F.femur.dist(x, y, z) });
  useShaft(m, shaftDir(tib, n.mriFlexionDeg, n.femurCoronalDeg));
  m.motion = motion; m.tibDistCart = (x, y, z) => F.tibia.dist(x, y, z);
  return m;
}
useTable(true);
const m1 = model(k1, motion1, 1), m2 = model(k2, motion2, s);
ok(!m1.error && !m2.error && m2.pat && Math.abs(m2.pat.Lt - s * m1.pat.Lt) < 0.0005, `pose model on the man-size knee: tendon ${f1(m2.pat.Lt * 1000)} mm = ${s.toFixed(2)} × ${f1(m1.pat.Lt * 1000)} mm`);
const R = {};
for (const flex of [0, 45, 90]) {
  const a = solvePose(m1, poseParams('flex90', { flexDeg: flex }, m1.restFlex)), b = solvePose(m2, poseParams('flex90', { flexDeg: flex }, m2.restFlex));
  const dT = Math.hypot(b.F[12] - s * a.F[12], b.F[13] - s * a.F[13], b.F[14] - s * a.F[14]) * 1000;
  const dR = Math.max(...[0, 1, 2, 4, 5, 6, 8, 9, 10].map(i => Math.abs(b.F[i] - a.F[i])));
  const pR = Math.max(...[0, 1, 2, 4, 5, 6, 8, 9, 10].map(i => Math.abs(b.P[i] - a.P[i])));
  ok(dT < 0.05 && dR < 1e-9 && pR < 0.02 && Math.abs(b.gapMM.med - s * a.gapMM.med) < 0.05,
    `${flex}°: femur moves the same (turn equal, shift ${dT.toFixed(3)} mm off s×), patella turn within ${(Math.asin(Math.min(1, pR)) * 180 / Math.PI).toFixed(1)}°, gap ${f1(b.gapMM.med)} mm`);
  R[flex] = { a, b };
}

// ---- 4. portals in the pose now: still 10 mm beside and just behind the tendon as it moves (true size), s times that (man)
function portals(k, r) {
  const sc = k === k2 ? s : 1, pt = k.parts.patellar_tendon.pos, F = k.sdf.fields, w = lineWeights(pt, p => F.tibia.dist(...p) - F.patella.dist(...p));
  const pm = { al: k.man.portalsMM.al.map(x => x * sc), am: k.man.portalsMM.am.map(x => x * sc) };
  const now = { al: portalNow(pm.al, portalWeight(pm.al, pt, w), r.P), am: portalNow(pm.am, portalWeight(pm.am, pt, w), r.P) };
  const tend = blendLine(pt, w, r.P, new Float32Array(pt.length)), sec = {};
  for (const key of ['al', 'am']) {                       // the tendon now at the portal's height (±1.5 mm): edge, back
    const S = [];
    for (let i = 0; i < tend.length; i += 3) if (Math.abs(tend[i + 1] * 1000 - now[key][1]) < 1.5 * sc) S.push([tend[i] * 1000, tend[i + 2] * 1000]);
    const lat = Math.min(...S.map(q => q[0])), med = Math.max(...S.map(q => q[0])), E = key === 'al' ? S.filter(q => q[0] < lat + 3) : S.filter(q => q[0] > med - 3);
    sec[key] = { side: key === 'al' ? lat - now.al[0] : now.am[0] - med, behind: Math.min(...E.map(q => q[1])) - now[key][2] };
  }
  return { pm, now, sec, tend };
}
const q = {}; for (const flex of [0, 45, 90]) q[flex] = portals(k1, R[flex].a);
const Q90 = portals(k2, R[90].b);
for (const flex of [45, 90]) {   // v4.5: in extension the portals lie lower on purpose (section 6)
  const c = q[flex].sec;
  ok(['al', 'am'].every(key => Math.abs(c[key].side - 10) < 2 && c[key].behind > 0.2 && c[key].behind < 3.5),   // knee-tears: oks008 AL 0.4 mm at 45°
    `${flex}°: AL ${f1(c.al.side)} mm lateral, ${f1(c.al.behind)} mm behind the tendon · AM ${f1(c.am.side)} mm medial, ${f1(c.am.behind)} mm behind`);
}
ok(q[90].now.al[1] === q[90].pm.al[1] && q[90].now.am[1] === q[90].pm.am[1] && q[90].pm.al[2] - q[90].now.al[2] > 8, `90°: portals keep their height, AL ${f1(q[90].pm.al[2] - q[90].now.al[2])} mm further back than in the MRI`);
const off = Math.max(...['al', 'am'].map(key => Math.hypot(...[0, 1, 2].map(i => Q90.now[key][i] - s * q[90].now[key][i]))));
ok(off < 0.6, `man size, 90°: portals = s × the true ones (within ${off.toFixed(2)} mm); AL–AM ${f1(dist(Q90.now.al, Q90.now.am))} mm`);

// ---- 5. in a box with the knee's own AL–AM (knee-tears; Kn33-box: 45 mm, AM 3 mm lower, as the portals): both portals on their holes at 90°, and the patella,
// tendon and tibia TOUCH the front wall (depth behind the wall plane, mm; − = a little through it, as under the skin)
// v4.5: the leg holder holds the tibial SHAFT (legFrame), so the front of the tibia lies along the wall
// knee-tears: oks008's frame +y IS the tibial shaft (build_oks008.mjs: shaftLeanDeg 0); shaftLean() reads its oblique cut end
const lean = k1.man.numbers.shaftLeanDeg, raw = shaftLean(k1.parts.tibia.pos);
// (the mesh estimate read −8° on the full mesh; the lighter tibial shaft (build_oks008.mjs 5b) moves it, and the app does not use it)
ok(lean === 0, `tibial shaft lean from the manifest ${f1(lean)}° (frame +y = shaft; the mesh estimate, not used, reads ${f1(raw)}°)`);
// box holes cut for THIS knee: AL–AM = its own AL–AM, AM as much lower as its portal
const hw = k1.man.numbers.alAmMM / 2000, hdy = (k1.man.portalsMM.al[1] - k1.man.portalsMM.am[1]) / 1000;
const tib = legFrame(k1.man.tibia, lean), eye = [0, 1.3, 1], fr = boxFrame([-hw, 1, 0], [hw, 1 - hdy, 0], [-hw, 0.955, 0], eye);
const P90 = q[90], pl = kneePlacement(fr, tib, P90.now, 'front', { flexDeg: 90 });
ok(pl.errMM.al < 1e-6 && pl.errMM.am < 3 && !pl.warn, `box AL–AM ${f1(hw * 2000)} mm, 90°: AL portal exactly on AL, AM ${f1(pl.errMM.am)} mm from AM (no warning)`);
const ap = v => [0, 1, 2].map(r => pl.R[3 * r] * v[0] + pl.R[3 * r + 1] * v[1] + pl.R[3 * r + 2] * v[2] + pl.t[r]);
const nn = fr.holes.al.n, depth = p => ((p[0] - fr.holes.al.p[0]) * nn[0] + (p[1] - fr.holes.al.p[1]) * nn[1] + (p[2] - fr.holes.al.p[2]) * nn[2]) * 1000;
const nearest = (a, M) => { let m = Infinity; for (let i = 0; i < a.length; i += 3) { const v = [a[i], a[i + 1], a[i + 2]]; m = Math.min(m, depth(ap(M ? apply4(M, v) : v))); } return m; };
// v4.5: shaft plumb, AL portal on its hole: the tibial tubercle comes ~4.5 mm through the wall plane (as the tendon, ~7 mm)
const dT = nearest(P90.tend), dP = nearest(k1.parts.patella.pos, R[90].a.P), dB = nearest(k1.parts.tibia.pos), dF = nearest(k1.parts.femur.pos, R[90].a.F);
// knee-tears (oks008, big knee): tendon −8.0, patella −7.0 (its front protrudes like the tendon), tibia +6.3, femur 15.5 mm
ok(dT > -10 && dT < 0 && dP > -9 && dP < 3 && dB > -6 && dB < 9 && dF > 5,
  `90°: tendon ${f1(dT)}, patella ${f1(dP)}, tibia ${f1(dB)} mm from the wall (touching; − = through it), femur ${f1(dF)} mm behind it`);
// the tibial shaft (centroids of 2 slices near its cut end) lies along the wall: at 90° and in figure-of-4 (medial side up)
const tv = k1.parts.tibia.pos; let lo = Infinity; for (let i = 1; i < tv.length; i += 3) lo = Math.min(lo, tv[i]);
const cen = (a, b) => { const c = [0, 0, 0, 0]; for (let i = 0; i < tv.length; i += 3) { const y = tv[i + 1] - lo; if (y >= a && y <= b) { c[0] += tv[i]; c[1] += tv[i + 1]; c[2] += tv[i + 2]; c[3]++; } } return c.slice(0, 3).map(x => x / c[3]); };
// knee-tears: oks008's cut end is oblique and its vertices uneven: middles of slices (cut lines, length-weighted) of the shaft
const ti = k1.parts.tibia.idx, slc = h => { const c = [0, 0, 0]; let L = 0;
  for (let t = 0; t < ti.length; t += 3) { const q = [];
    for (let k = 0; k < 3; k++) { const a = 3 * ti[t + k], b = 3 * ti[t + (k + 1) % 3], ya = tv[a + 1], yb = tv[b + 1];
      if ((ya - h) * (yb - h) < 0) { const u = (h - ya) / (yb - ya); q.push([0, 1, 2].map(i => tv[a + i] + (tv[b + i] - tv[a + i]) * u)); } }
    if (q.length === 2) { const l = Math.hypot(...q[1].map((x, i) => x - q[0][i])); for (let i = 0; i < 3; i++) c[i] += (q[0][i] + q[1][i]) / 2 * l; L += l; } }
  return c.map(x => x / L); };
const sA = slc(lo + 0.008), sB = slc(lo + 0.026);
const outDeg = P => { const ap2 = v => [0, 1, 2].map(r => P.R[3 * r] * v[0] + P.R[3 * r + 1] * v[1] + P.R[3 * r + 2] * v[2]);
  const d = ap2(sB.map((x, i) => x - sA[i])); return Math.asin(Math.abs(d[0] * nn[0] + d[1] * nn[1] + d[2] * nn[2]) / Math.hypot(...d)) * 180 / Math.PI; };
const plOld = kneePlacement(fr, k1.man.tibia, P90.now, 'front', { flexDeg: 90 }), pl4 = kneePlacement(fr, tib, P90.now, 'front', { flexDeg: 90, turn: 1 });
ok(outDeg(pl) < 1.5 && outDeg(pl4) < 1.5,   // knee-tears: oks008 frame = shaft (plOld = the same frame)
  `tibial shaft along the wall: 90° ${f1(outDeg(pl))}°, figure-of-4 ${f1(outDeg(pl4))}° (on the plateau, as v4.4: ${f1(outDeg(plOld))}°)`);

// ---- 6. v4.5 extension, distended knee: the patella floats off the trochlea (FLUID gap), the portals lie lower, at that
// gap, so the scope from the front wall passes between the patella and the trochlea; at 90° nothing changes
const inv4 = M => { const t = [M[12], M[13], M[14]];
  return [M[0], M[4], M[8], 0, M[1], M[5], M[9], 0, M[2], M[6], M[10], 0, -(M[0] * t[0] + M[1] * t[1] + M[2] * t[2]), -(M[4] * t[0] + M[5] * t[1] + M[6] * t[2]), -(M[8] * t[0] + M[9] * t[1] + M[10] * t[2]), 1]; };
const pcG = (r, M = r.P) => { const Fi = inv4(r.F), pc = k1.parts.patellar_cartilage.pos; let g = Infinity;
  for (let i = 0; i < pc.length; i += 3) g = Math.min(g, k1.sdf.fields.femur.dist(...apply4(Fi, apply4(M, [pc[i], pc[i + 1], pc[i + 2]])))); return g * 1000; };
m1.fluidMM = 0; m1.patR = undefined; const e0 = solvePose(m1, poseParams('ext', {}, m1.restFlex));
delete m1.fluidMM; m1.patR = undefined; const e6 = solvePose(m1, poseParams('ext', {}, m1.restFlex)), f90 = solvePose(m1, poseParams('flex90', { flexDeg: 90 }, m1.restFlex));
const lifted = pcG(e6) - pcG(e0), mv = Math.hypot(...[12, 13, 14].map(i => e6.P[i] - e0.P[i])) * 1000;
ok(FLUID.gapMM === 6 && Math.abs(lifted - 6) < 0.5 && Math.abs(e6.tendonErrMM) < 0.05 && f90.liftMM === 0 && Math.abs(pcG(f90) - pcG(R[90].a)) < 0.05,
  `extension: patella ${f1(lifted)} mm off the trochlea (fluid gap ${FLUID.gapMM} mm; moved ${f1(mv)} mm, tendon length kept); 90°: no lift`);
const pe = portals(k1, e6), drop = portalDropMM(0), Pe = { al: [...pe.now.al], am: [...pe.now.am] }; Pe.al[2] -= drop; Pe.am[2] -= drop;
const v44 = portals(k1, e0).now;   // v4.4: no fluid, portals on the tendon rule
// knee-tears (oks008): the drop (PORTAL_EXT) about cancels the tendon riding up with the lifted patella: within ±2 mm of v4.4
ok(Math.abs(Pe.al[2] - v44.al[2]) < 2 && Math.abs(Pe.am[2] - v44.am[2]) < 2 && portalDropMM(90) === 0,
  `extension: portals ${f1(v44.al[2] - Pe.al[2])} / ${f1(v44.am[2] - Pe.am[2])} mm lower than with no fluid (AL / AM), at the patella–trochlea gap; 90° unchanged`);
// the scope (4 mm) from each portal into the knee, pitched −15…+15° (+ = toward the front): bone clearance along 35 mm
const Pi = inv4(e6.P), Fi = inv4(e6.F), F_ = k1.sdf.fields;
const clr = (pmm, pitch) => { const p0 = pmm.map(x => x / 1000), d = [0, Math.cos(pitch * Math.PI / 180), Math.sin(pitch * Math.PI / 180)]; let c = Infinity;
  for (let t = 0; t <= 0.035; t += 0.001) { const qq = p0.map((x, i) => x + d[i] * t); c = Math.min(c, F_.femur.dist(...apply4(Fi, qq)), F_.patella.dist(...apply4(Pi, qq))); } return c * 1000; };
const best = pmm => { let b = { c: -1 }; for (let p = -15; p <= 15; p++) { const c = clr(pmm, p); if (c > b.c) b = { c, p }; } return b; };
// knee-tears (oks008): straight in from BOTH portals clear by more than the scope's radius (2 mm); tilted ≥ 5 mm
const bAL = best(Pe.al), bAM = best(Pe.am), straight = clr(Pe.al, lean), straightAM = clr(Pe.am, lean);
ok(bAL.c > 5 && bAM.c > 5 && straight > 2.2 && straightAM > 2.2,
  `extension: scope passes between patella and trochlea: going straight in AL ${f1(straight)} / AM ${f1(straightAM)} mm to bone; tilted: AL ${f1(bAL.c)} at ${bAL.p}°, AM ${f1(bAM.c)} mm at ${bAM.p}°`);
KS.s = 1;
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
