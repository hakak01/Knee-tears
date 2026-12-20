// knee-tears pull-out (owner request 20 Dec 2026): the maths of js/pullmath.js (no npm install needed). Run from the repo root:
//   node tests/pull.test.mjs
// Checks: matrices (turn + move + zoom) and their inverses; a zoomed placement read back by js/kneemath.js toKnee; one hand
// holds the knee (it moves and turns with the hand, size kept); both hands (follows the middle, turns with the line between
// the hands, zoom = hand spread, kept in ×0.5 .. ×5); the glide home; "near home" = 10 cm; the handle above the box; the
// femur side's place while the tibia part is out (M · D = home); tibia part + femur side = all 16 parts, no part in both.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PULL, TIBIA_PART, FEMUR_SIDE, qFromTo, qMul, compose, decompose, invSim, mul4, apply, placeMatrix, matrixPlace, holdOffset, held,
  twoHand, blendM, nearHome, zoomOf, iconHome, iconOut, rayDist, awayMatrix, dist3 } from '../js/pullmath.js';
import { toKnee } from '../js/kneemath.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, e = 1e-6) => a.every((x, i) => Math.abs(x - b[i]) <= e);
const maxDiff = (A, B) => Math.max(...A.map((x, i) => Math.abs(x - B[i])));
const I = compose([0, 0, 0], [0, 0, 0, 1], 1);
const qAxis = (ax, deg) => { const h = deg * Math.PI / 360, L = Math.hypot(...ax); return [...ax.map(x => x / L * Math.sin(h)), Math.cos(h)]; };

// ---- 1. matrices
const M0 = compose([0.3, 1.0, -0.4], qAxis([0.2, 1, 0.3], 70), 1);
const Mz = compose([0.1, 0.9, -0.5], qAxis([1, 0.4, -0.2], -40), 2.5);
ok(maxDiff(mul4(Mz, invSim(Mz)), I) < 1e-9 && maxDiff(mul4(invSim(M0), M0), I) < 1e-9, 'inverse of a turn + move + zoom matrix');
const dz = decompose(Mz);
ok(Math.abs(dz.s - 2.5) < 1e-9 && maxDiff(compose(dz.t, dz.q, dz.s), Mz) < 1e-9, `decompose / compose round trip (zoom ${dz.s.toFixed(3)})`);
ok(Math.abs(zoomOf(Mz) - 2.5) < 1e-12 && Math.abs(zoomOf(M0) - 1) < 1e-12, 'zoom read from the matrix');

// ---- 2. placements: js/boxmath.js { R row-major, t } <-> matrix; zoomed placement read back by toKnee
const place0 = matrixPlace(M0), back = placeMatrix(place0);
ok(maxDiff(back, M0) < 1e-12, 'placement <-> matrix round trip');
const pz = matrixPlace(Mz), kp = [0.012, -0.03, 0.025], room = apply(Mz, kp);
ok(near(toKnee(pz, room), kp, 1e-9), `zoomed placement: room point -> knee frame exact (toKnee divides by zoom²) ${toKnee(pz, room).map(x => (x * 1000).toFixed(2))} mm`);
ok(near(toKnee(place0, apply(M0, kp)), kp, 1e-9), 'unzoomed placement: toKnee unchanged');
ok(Math.abs(dist3(apply(Mz, [0, 0, 0]), apply(Mz, [0.01, 0, 0])) - 0.025) < 1e-9, '10 mm of knee = 25 mm in the room at ×2.5');

// ---- 3. one hand
const H0 = compose([0.25, 1.1, -0.3], qAxis([0, 1, 0], 20), 1), off = holdOffset(H0, M0);
ok(maxDiff(held(H0, off), M0) < 1e-12, 'grab: the knee stays where it was');
const G = compose([0.2, 0.15, -0.1], qAxis([1, 0, 0], 60), 1), H1 = mul4(G, H0), M1 = held(H1, off);
ok(maxDiff(M1, mul4(G, M0)) < 1e-9, 'hand moves + turns 60°: the knee moves + turns the same way with it');
ok(Math.abs(zoomOf(M1) - 1) < 1e-9 && Math.abs(dist3(apply(H1, [0, 0, 0]), apply(M1, [0, 0, 0])) - dist3(apply(H0, [0, 0, 0]), apply(M0, [0, 0, 0]))) < 1e-9,
  'one hand: true size kept, knee centre stays as far from the hand');

// ---- 4. both hands
const a0 = [0.0, 1.0, -0.4], b0 = [0.2, 1.0, -0.4];
ok(maxDiff(twoHand(a0, b0, a0, b0, M0), M0) < 1e-12, 'both hands still: the knee does not move');
const T2 = twoHand(a0, b0, [-0.1, 1.0, -0.4], [0.3, 1.0, -0.4], M0);
ok(Math.abs(zoomOf(T2) - 2) < 1e-9, `hands twice as far apart: zoom ×${zoomOf(T2).toFixed(2)}`);
const mid = [0.1, 1.0, -0.4], c0 = apply(M0, [0, 0, 0]), c2 = apply(T2, [0, 0, 0]);
ok(near(c2, c0.map((x, i) => mid[i] + 2 * (x - mid[i])), 1e-9), 'zoom about the middle of the hands (the knee grows from between them)');
ok(Math.abs(zoomOf(twoHand(a0, b0, [-1, 1, -0.4], [1, 1, -0.4], M0)) - PULL.zoomMax) < 1e-9, `zoom stops at ×${PULL.zoomMax}`);
ok(Math.abs(zoomOf(twoHand(a0, b0, [0.09, 1, -0.4], [0.11, 1, -0.4], M0)) - PULL.zoomMin) < 1e-9, `zoom stops at ×${PULL.zoomMin}`);
const Tm = twoHand(a0, b0, [0.05, 1.1, -0.4], [0.25, 1.1, -0.4], M0);
ok(near(apply(Tm, [0, 0, 0]), c0.map((x, i) => x + [0.05, 0.1, 0][i]), 1e-9) && Math.abs(zoomOf(Tm) - 1) < 1e-9, 'both hands move together: the knee moves with them, same size');
const Tr = twoHand(a0, b0, [0.1, 1.0, -0.5], [0.1, 1.0, -0.3], M0);   // the line a->b turned 90° about up (x -> z)
const want = mul4(compose(mid, qFromTo([1, 0, 0], [0, 0, 1]), 1), mul4(compose(mid.map(x => -x), [0, 0, 0, 1], 1), M0));
ok(maxDiff(Tr, want) < 1e-9, 'the line between the hands turns 90°: the knee turns 90° about the middle');
const q90 = qFromTo([1, 0, 0], [0, 0, 1]), qq = qMul(q90, [0, 0, 0, 1]);
ok(Math.abs(Math.hypot(...qq) - 1) < 1e-12 && near(apply(compose([0, 0, 0], q90, 1), [1, 0, 0]), [0, 0, 1], 1e-12), 'shortest turn x -> z');

// ---- 5. back home
const Mh = compose([0.1, 0.8, -0.6], qAxis([0, 1, 0.2], 10), 1), Mo = compose([0.5, 1.2, -0.2], qAxis([1, 1, 0], 120), 3);
ok(maxDiff(blendM(Mo, Mh, 0), Mo) < 1e-9 && maxDiff(blendM(Mo, Mh, 1), Mh) < 1e-9, 'glide home: starts where it was let go, ends exactly at home');
const g5 = blendM(Mo, Mh, 0.5);
ok(Math.abs(zoomOf(g5) - 2) < 1e-9 && near(apply(g5, [0, 0, 0]), [0.3, 1.0, -0.4], 1e-9), 'half way: half way there, half the extra zoom');
const shift = d => compose([Mh[12] + d, Mh[13], Mh[14]], decompose(Mh).q, 1.7);
ok(nearHome(shift(0.09), Mh) && !nearHome(shift(0.11), Mh), `let go 9 cm from home: goes home; 11 cm: stays out (limit ${PULL.homeM * 100} cm)`);

// ---- 6. the handle
const al = [0.05, 0.9, -0.3], ih = iconHome([0.07, 0.86, -0.36], al);
ok(Math.abs(ih[1] - (al[1] + PULL.alToTopM + PULL.iconOverTopM)) < 1e-12 && ih[0] === 0.07 && ih[2] === -0.36,
  `handle at home: over the knee centre, ${(PULL.iconOverTopM * 100).toFixed(0)} cm above the top of the box`);
const io = iconOut(Mz);
ok(near(io, [Mz[12], Mz[13] + PULL.iconUpM * 2.5, Mz[14]], 1e-12), 'handle out of the box: above the knee centre (× zoom)');
ok(Math.abs(rayDist([0, 0, 0], [0, 0, -1], [0.03, 0, -1]) - 0.03) < 1e-12 && Math.abs(rayDist([0, 0, 0], [0, 0, -1], [0, 0.04, 0.5]) - Math.hypot(0.04, 0.5)) < 1e-12,
  'laser to knee centre distance (only in front of the controller)');

// ---- 7. tibia part out: the femur side stays home
const D = awayMatrix(Mo, Mh);
ok(maxDiff(mul4(Mo, D), Mh) < 1e-9, 'tibia part out (zoomed ×3): femur side drawn exactly at its place in the box');
ok(maxDiff(awayMatrix(Mh, Mh), I) < 1e-9, 'at home: femur side where it always is');
const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/manifest.json'), 'utf8'));
const all = man.glb.parts, both = TIBIA_PART.filter(k => FEMUR_SIDE.includes(k));
ok(both.length === 0 && [...TIBIA_PART, ...FEMUR_SIDE].sort().join() === [...all].sort().join(),
  `tibia part (${TIBIA_PART.length}) + femur side (${FEMUR_SIDE.length}) = all ${all.length} knee parts, none in both`);
ok(!TIBIA_PART.includes('patellar_tendon') && TIBIA_PART.includes('meniscus_m') && TIBIA_PART.includes('mcl') && TIBIA_PART.includes('fibula'),
  'owner: patellar tendon stays in the box; menisci, ligaments, fibula come out');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
