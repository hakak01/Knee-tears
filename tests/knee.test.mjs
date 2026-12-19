// Node test, Kn33-box: the knee files (manifest numbers, SDF), the left-knee mirror and the v4.0 leg holder (js/boxmath.js).
// Run: node tests/knee.test.mjs
import fs from 'fs';
import zlib from 'zlib';
import { boxFrame, kneePlacement, tibPoint, dist } from '../js/boxmath.js';
import { det3, toKnee } from '../js/kneemath.js';
import { parseSDF } from '../js/sdf.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const man = JSON.parse(fs.readFileSync(new URL('../models/knee/manifest.json', import.meta.url), 'utf8'));
const n = man.numbers, P = man.portalsMM;

// ---- knee files: real-size numbers in the normal range for an adult female knee
ok(n.condyleWidthMM > 80 && n.condyleWidthMM < 95, `condyle width ${n.condyleWidthMM} mm (oks008, big male knee)`);
ok(n.plateauWidthMM > 60 && n.plateauWidthMM < 85 && n.plateauDepthMM > 40 && n.plateauDepthMM < 60, `plateau ${n.plateauWidthMM} × ${n.plateauDepthMM} mm`);
ok(Math.abs(n.mriFlexionDeg) < 20, `MRI flexion ${n.mriFlexionDeg}°`);
ok(P.al[0] < 0 && P.am[0] > 0 && P.al[1] > 0 && P.am[1] > 0 && P.al[2] > 25 && P.am[2] > 25, 'AL lateral, AM medial, both above the joint line and in front');
ok(n.alAmMM > 40 && n.alAmMM < 50, `AL–AM ${n.alAmMM} mm (v4.3: AL 1 cm lateral to the tendon, AM 1 cm medial)`);
const total = Object.values(man.tris).reduce((s, x) => s + x, 0);
ok(total === 356172 && man.lighter && man.lighter.fullTris === 515970 && Object.keys(man.tris).length === 16 && man.collision && Object.keys(man.collision.tris).length === 10,
  `${total} triangles in 16 parts (full LVTIT detail except lighter fibula, quad tendon, MCL, LCL, patellar tendon, tibial shaft: owner OK); collision copies: ${Object.keys(man.collision ? man.collision.tris : {}).length} parts`);
const raw = zlib.gunzipSync(fs.readFileSync(new URL('../models/knee/knee_sdf.bin', import.meta.url)));
const sdf = parseSDF(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
ok(sdf.fields.femur.dist(0, 0.06, 0.02) < -0.01 && sdf.fields.femur.dist(0, 0.06, 0) > 0 && sdf.fields.tibia.dist(0.018, -0.02, 0) < 0, 'femoral shaft 60 mm up sits 20 mm in front of J (behind it: outside); tibia field inside below the medial plateau');
const mm = v => v.map(x => x / 1000), clear = q => Math.min(...['femur', 'tibia', 'patella', 'menisci'].map(k => sdf.fields[k].dist(...mm(q)) * 1000));
ok(clear(P.al) > 2 && clear(P.am) > 2, `portals outside bone, cartilage and menisci (AL ${clear(P.al).toFixed(1)} mm, AM ${clear(P.am).toFixed(1)} mm clear)`);
ok(man.sdf.meanErrMM < 0.1 && man.sdf.p99ErrMM < 0.3 && man.sdf.sideRightPct > 99, `SDF (from the collision copies) vs the shown surface: mean ${man.sdf.meanErrMM} mm, 99 % ≤ ${man.sdf.p99ErrMM} mm, side right ${man.sdf.sideRightPct} %`);

// ---- right knee box (AL on the user's left; user at z = +1 looking to -z; LOW below AL) and left knee box (AL on the right)
const tib = man.tibia, sp = n.alAmMM / 1000, eye = [0, 1.3, 1];
const fR = boxFrame([-sp / 2, 1, 0], [sp / 2, 1, 0], [-sp / 2, 1 - sp, 0], eye);
const fL = boxFrame([sp / 2, 1, 0], [-sp / 2, 1, 0], [sp / 2, 1 - sp, 0], eye);
const pR = kneePlacement(fR, tib, P);
ok(!pR.swap && det3(pR.R) > 0.999, 'right knee in a right box: placed, det +1');
const both = kneePlacement(fR, tib, P, 'front', { side: 'left' });   // v4.4: one box for both knees
ok(both.swap && !both.warn && both.ids.al === 'am' && Math.abs(det3(both.R) + 1) < 1e-9, 'left knee in a right box (v4.4): AL portal on the AM hole, det −1');
const pL = kneePlacement(fL, tib, P, 'front', { side: 'left' });
ok(!pL.swap && !pL.warn && Math.abs(det3(pL.R) + 1) < 1e-9, 'left knee in a left box: placed, det −1 (mirror)');
const ap = (p, v) => [0, 1, 2].map(r => p.R[3 * r] * v[0] + p.R[3 * r + 1] * v[1] + p.R[3 * r + 2] * v[2] + p.t[r]);
const dir = (p, v) => [0, 1, 2].map(r => p.R[3 * r] * v[0] + p.R[3 * r + 1] * v[1] + p.R[3 * r + 2] * v[2]);
const al = ap(pL, tibPoint(tib, P.al)), am = ap(pL, tibPoint(tib, P.am));
ok(dist(al, fL.holes.al.p) < 1e-9 && dist(am, fL.holes.am.p) < 0.004, `left knee: AL portal exactly on its hole, AM ${pL.errMM.am.toFixed(1)} mm`);
ok(Math.abs(pL.errMM.am - pR.errMM.am) < 0.05, 'same portal error as the right knee in its mirrored box');
const med = dir(pL, tib.e2);
ok(med[0] < -0.99, 'left knee: medial points to the user\'s left (toward AM)');
const q = toKnee(pL, al);
ok(dist(q, tibPoint(tib, P.al)) < 1e-9, 'toKnee undoes the mirrored placement');

// ---- v4.0: the user's box (AL–AM 67 mm): AL exact, the AM miss told with the knee's own spacing
const f67 = boxFrame([0.067, 1, 0], [0, 1, 0], [0.067, 1 - sp, 0], eye), p67 = kneePlacement(f67, tib, P, 'front', { side: 'left' });
ok(p67.errMM.al < 1e-6 && p67.errMM.am > 15 && p67.warn && /Cut a new AM hole 49 mm from AL/.test(p67.text), `67 mm box: AL 0.0 mm, AM ${p67.errMM.am.toFixed(1)} mm, "Cut a new AM hole 49 mm from AL"`);

// ---- v4.0 leg holder (user at +z looking to −z): 90° hangs, 0° lies flat (patella up, foot toward you), femur level into the box
for (const [p, side, medX] of [[pR, 'right', 1], [pL, 'left', -1]]) {
  const f = side === 'left' ? fL : fR;
  ok(dir(p, tib.u)[1] > 0.99 && dir(p, tib.e1)[2] > 0.99, `${side} 90°: tibia proximal up, front of the knee toward you`);
  const e = kneePlacement(f, tib, P, 'front', { side, flexDeg: 0 });
  ok(dir(e, tib.e1)[1] > 0.99 && dir(e, tib.u)[2] < -0.99 && dir(e, tib.e2)[0] * medX > 0.99 && e.errMM.al < 1e-6,
    `${side} extension: flat on its back, patella UP, foot toward you, medial unchanged, AL on its hole`);
  const h = kneePlacement(f, tib, P, 'front', { side, flexDeg: 45 }), A = dir(h, tib.e1);
  ok(Math.abs(A[1] - Math.SQRT1_2) < 1e-6 && Math.abs(A[2] - Math.SQRT1_2) < 1e-6, `${side} 45°: patella half way (up and toward you)`);
  const g = kneePlacement(f, tib, P, 'front', { side, flexDeg: 90, turn: 1 });   // (as if LOW were not in its place)
  ok(dir(g, tib.e2)[1] > 0.99 && dir(g, tib.e1)[2] > 0.99 && g.turned && g.warn && /LOW/.test(g.text),
    `${side} figure-of-4 without LOW: MEDIAL side UP, front toward you, hint to cut LOW`);
  ok(Math.abs(det3(g.R) - (side === 'left' ? -1 : 1)) < 1e-9 && Math.abs(det3(e.R) - (side === 'left' ? -1 : 1)) < 1e-9, `${side}: still ${side === 'left' ? 'mirrored' : 'not mirrored'} after the turns`);
  // figure-of-4 on the LOW hole straight below AL: AL portal in LOW, AM portal on the AL hole, medial up
  const lo = kneePlacement(f, tib, P, 'low', { side, flexDeg: 90, turn: 1 });
  ok(lo.errMM.al < 1e-6 && lo.errMM.am < 5 && !lo.warn && dir(lo, tib.e2)[1] > 0.99, `${side} figure-of-4 on LOW + AL: medial up, AM portal ${lo.errMM.am.toFixed(1)} mm from the AL hole`);
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
