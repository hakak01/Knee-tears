// knee-tears repair R5: outside-in maths (js/outsidemath.js) + the foam windows (tools/template/oiwindow.mjs) with the real
// knee, tears, skin and danger structures, the knee placed in the small box (docs/box_template.json) exactly as the app places
// it (tools/template/boxfit.mjs). Needs `npm install` in tools/parts. Run from the repo root:  node tests/outside.test.mjs
// Checks: the window places in the app = the template (docs/oiwindow.json); windows clear of the holes and inside the walls;
// rectangle from 4 corner touches (any start corner / direction; bad touches refused); the rod-through-window test; the box
// hole lock on a window crossing (js/boxmath.js HoleLock `only`); feed rules; needle spacing; Rodeo hints; and, through
// each window, a straight needle (from the window) that crosses a longitudinal tear of the meniscus it is for, clear of bone,
// out of the skin, read like an inside-out pass (surface, crossing, bites, nearest danger structure); two needles 4 mm apart
// = a mattress stitch.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { fitAll } from '../tools/template/boxfit.mjs';
import { readSkin } from '../tools/parts/kneeglb.mjs';
import { segHit, skinPose, pushOut, spreadPush, skinGraph, pinPortals, decodeSkin, KIND } from '../js/skinmath.js';
import { decodeDanger, poseDanger, skinGrid } from '../js/dangermath.js';
import { vertexNormals as vNormals, invRigid } from '../js/posefit.js';
import { apply4 } from '../js/kneemath.js';
import { tearModel, fragLineAt, tearDist, V } from '../js/tearmath.js';
import { analysePass, makeStitch, tearLocal } from '../js/repairmath.js';
import { HoleLock } from '../js/boxmath.js';
import { OI, OI_WINDOWS_MM, WIN_IDS, rectOf, defaultWindow, windowFromTouches, windowToRoom, windowEntry, passPath, feedReady, apartMM, hint, within, STEPS, STEP_TEXT, STEP_ROD } from '../js/outsidemath.js';
import { parseSDF } from '../js/sdf.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const f1 = x => (x === null || x === undefined || !Number.isFinite(x) ? '—' : x.toFixed(1));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);


// ---------- 1. the windows: app = template, clear of the holes, inside the walls ----------
const T = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/oiwindow.json'), 'utf8'));
const BOX = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/box_template.json'), 'utf8'));
{
  const same = WIN_IDS.every(id => JSON.stringify(T.windows[id].corners) === JSON.stringify(OI_WINDOWS_MM[id].corners) && JSON.stringify(T.windows[id].n) === JSON.stringify(OI_WINDOWS_MM[id].n));
  ok(same, 'js/outsidemath.js OI_WINDOWS_MM = docs/oiwindow.json (tools/template/oiwindow.mjs)');
  const xL = -BOX.alFromLeftMM, xR = xL + BOX.insideMM.width, yT = BOX.alFromTopMM, yB = yT - BOX.insideMM.height, zB = -BOX.insideMM.depth;
  const holes = Object.values(BOX.holesMM);
  let holeMin = Infinity, inWall = true;
  for (const id of WIN_IDS) {
    const C = OI_WINDOWS_MM[id].corners, w = OI_WINDOWS_MM[id].wall;
    for (const p of C) inWall = inWall && p[0] >= xL && p[0] <= xR && p[1] >= yB + 10 - 1e-9 && p[1] <= yT - 10 + 1e-9 && p[2] <= 0 && p[2] >= zB;
    inWall = inWall && C.every(p => (w === 'front' ? p[2] === 0 : w === 'right' ? p[0] === xR : p[0] === xL));
    if (w === 'front') for (const h of holes) {
      const lo = [Math.min(...C.map(p => p[0])), Math.min(...C.map(p => p[1]))], hi = [Math.max(...C.map(p => p[0])), Math.max(...C.map(p => p[1]))];
      holeMin = Math.min(holeMin, Math.hypot(Math.max(0, lo[0] - h[0], h[0] - hi[0]), Math.max(0, lo[1] - h[1], h[1] - hi[1])));
    }
  }
  ok(inWall, `windows lie on their walls, ≥ 10 mm from the top / floor (box ${xL}..${xR} × ${yB}..${yT} × ${zB}..0 mm)`);
  ok(holeMin >= 12, `front windows' edges ≥ 12 mm from every hole centre (${f1(holeMin)} mm)`);
  const sizes = WIN_IDS.map(id => { const r = defaultWindow(id); return `${id} ${f1(r.w * 1000)}×${f1(r.h * 1000)}`; });
  ok(WIN_IDS.every(id => { const r = defaultWindow(id); return r.w > 0.025 && r.h > 0.025 && Math.abs(Math.hypot(...r.n) - 1) < 1e-9 && V.dot(r.n, OI_WINDOWS_MM[id].n) > 0.999; }),
    `window rectangles (mm): ${sizes.join(', ')}; normals point into the box`);
}

// ---------- 2. window calibration from 4 corner touches ----------
{
  const id = 'med', C = OI_WINDOWS_MM[id].corners.map(p => p.map(x => x / 1000)), noisy = C.map((p, i) => p.map((x, k) => x + [0.0012, -0.0008, 0.0005, -0.001][(i + k) % 4]));
  const a = windowFromTouches(id, noisy), b = windowFromTouches(id, [C[2], C[3], C[0], C[1]]), c = windowFromTouches(id, [C[0], C[3], C[2], C[1]]);
  const d0 = defaultWindow(id);
  ok(a.ok && dist(a.win.c, d0.c) < 0.002 && Math.abs(a.win.w - d0.w) < 0.003 && b.ok && c.ok && V.dot(c.win.n, d0.n) > 0.999 && V.dot(b.win.n, d0.n) > 0.999,
    `4 corners (1 mm noise, any start corner, either way round) -> the window (${a.text})`);
  const bent = C.map((p, i) => (i === 2 ? [p[0] - 0.02, p[1], p[2]] : p)), cross = [C[0], C[2], C[1], C[3]], tiny = C.map(p => [p[0], p[1] * 0.1, p[2] * 0.1]);
  const r1 = windowFromTouches(id, bent), r2 = windowFromTouches(id, cross), r3 = windowFromTouches(id, tiny);
  ok(!r1.ok && !r2.ok && !r3.ok, `bad touches refused: not flat ("${r1.text.slice(0, 40)}…"), crossed order, too small`);
  // box -> room: a box turned 30° about y and moved: the window moves with it
  const th = Math.PI / 6, f = { origin: [0.3, 0.9, -0.4], x: [Math.cos(th), 0, -Math.sin(th)], y: [0, 1, 0], z: [Math.sin(th), 0, Math.cos(th)] };
  const wr = windowToRoom(f, d0), back = [V.dot(V.sub(wr.c, f.origin), f.x), V.dot(V.sub(wr.c, f.origin), f.y), V.dot(V.sub(wr.c, f.origin), f.z)];
  ok(dist(back, d0.c) < 1e-9 && Math.abs(V.dot(wr.n, wr.u)) < 1e-9, 'window box frame -> room (turned + moved box)');
}

// ---------- 3. rod through a window; the hole lock holds it there ----------
{
  const w = defaultWindow('fal'), out = V.add(w.c, V.mul(w.n, -0.15)), tipIn = V.add(w.c, V.mul(w.n, 0.03));
  const X = windowEntry(w, out, tipIn), short = windowEntry(w, out, V.add(w.c, V.mul(w.n, 0.004)));
  const beside = windowEntry(w, V.add(out, V.mul(w.u, 0.04)), V.add(tipIn, V.mul(w.u, 0.04))), back = windowEntry(w, tipIn, out);
  ok(X && dist(X, w.c) < 1e-9 && !short && !beside && !back, 'rod through the window: crossing found; tip only 4 mm in, beside the window or the wrong way: not in');
  const oblique = windowEntry(w, V.add(out, V.mul(w.u, 0.05)), V.add(tipIn, V.mul(w.u, -0.01)));
  ok(!!oblique && Math.abs(V.dot(V.sub(oblique, w.c), w.n)) < 1e-9, 'an oblique rod: the crossing is on the window plane');
  const lock = new HoleLock(), frame = { holes: {} }, dir = V.nrm(V.sub(tipIn, out)), L = dist(out, tipIn);
  const r = lock.step(out, dir, L, frame, () => false, { oi: { p: X, n: w.n } });
  const H2 = V.add(out, V.mul(w.u, 0.01)), d2 = V.nrm(V.sub(V.add(tipIn, V.mul(w.u, -0.005)), H2)), r2 = lock.step(H2, d2, L, frame, () => false, { oi: { p: X, n: w.n } });
  const r3 = lock.step(V.add(out, V.mul(w.n, -0.03)), dir, L, frame, () => false, { oi: { p: X, n: w.n } });
  ok(r.id === 'oi' && r2.id === 'oi' && dist(r2.f.tip, V.add(X, V.mul(r2.f.d, r2.f.depth))) < 1e-9 && dist(V.add(X, V.mul(r2.f.d, -dist(H2, X))), H2) < 1e-9 && r3.id === null,
    `hole lock on the window crossing: the rod turns about it (fulcrum), leaves when pulled out (depth ${f1(r.f.depth * 1000)} -> < 3 mm)`);
  const r4 = new HoleLock().step(out, dir, L, { holes: { al: { p: X, n: w.n } } }, () => false, {});
  ok(r4.id === null, 'OI needle: the box holes are not looked at (only the windows)');
}

// ---------- 4. sequence helpers, feed rules, spacing, hints ----------
{
  ok(STEPS.every(s => STEP_TEXT[s] && STEP_ROD[s] !== undefined) && STEPS.length === 6, `sequence: ${STEPS.join(' -> ')} (Menge 2016)`);
  const a = feedReady({ ok: true }, 0.2), b = feedReady({ ok: true }, 1), c = feedReady({ ok: false, why: 'the needle misses the meniscus' }, 3), d = feedReady(null, 3);
  ok(!a.ok && b.ok && !c.ok && !d.ok && /meniscus/.test(a.why), 'Feed only once the needle has crossed the meniscus and its tip is free in the joint');
  ok(Math.abs(apartMM({ ok: true, a: 0.010 }, { ok: true, a: 0.0141 }) - 4.1) < 1e-9 && apartMM(null, { ok: true, a: 0 }) === null, 'needle 2 distance along the tear');
  const hl = hint('l', 'body', 90), hl0 = hint('l', 'body', 10), hm = hint('m', 'post', 5), hm90 = hint('m', 'post', 90), ha = hint('m', 'ant', 90);
  ok(hl.ok && !hl0.ok && hm.ok && !hm90.ok && ha.ok && /FLEXION/.test(hl.text) && /EXTENSION/.test(hm.text), 'Rodeo 2000 hints: lateral in flexion, medial posterior / body near extension (shown, never blocks)');
  ok(within([0, 0, 0], [0.004, 0, 0], OI.grabMM) && !within([0, 0, 0], [0.006, 0, 0], OI.grabMM) && !within(null, [0, 0, 0], 5), `grab within ${OI.grabMM} mm of the end`);
  const pp = passPath([1, 2, 3], [4, 5, 6]);
  ok(pp[0][0] === 1 && pp[1][2] === 6, 'pass path: from the tip (joint) back out to the window (read like an inside-out pass)');
}

// ---------- 5. real knee in the small box: needles through each window cross the tears ----------
const t0 = Date.now();
const { out } = await fitAll(BOX.holesMM, 4);
const S = await readSkin(), info = S.info, { W, kind } = decodeSkin(S.raw, S.pos.length / 3);
const D0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/danger.json'), 'utf8'));
const raw = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'models/knee/soft_cavity.bin')));
const CAV = parseSDF(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)).fields.cavity;
const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/knee/tears.json'), 'utf8'));
const { readKnee } = await import('../tools/parts/kneeglb.mjs');
const K = await readKnee(), B = K.sdf.fields, n = K.man.numbers;
const SLIDE = { m: (0.0054 + 0.0038) / 2, l: (0.0054 + 0.0038) / 2 }, PUSH_M = 0.003, PIN_SIGMA_M = 0.008;   // as tests/inside.test.mjs
const results = {};
for (const pid of ['flex90', 'valgus']) {
  const o = out[pid], Fi = invRigid(o.F), Pi = invRigid(o.P);
  const hard = p => Math.min(B.tibia.dist(...p), B.femur.dist(...apply4(Fi, p)), B.patella.dist(...apply4(Pi, p)));
  const bone = (x, y, z) => Math.min(hard([x, y, z]), B.menisci.dist(x, y, z));
  const sk = new Float32Array(S.pos.length);
  skinPose(S.pos, W, o.F, o.P, sk);
  pinPortals(sk, S.pos, ['al', 'am'].map(s => ({ ids: [...info.incisions[s].verts.left, ...info.incisions[s].verts.right], rest: info.incisions[s].portalMM.map(x => x / 1000), to: o.portals[s].map(x => x / 1000) })), PIN_SIGMA_M);
  const skip = Uint8Array.from(kind, k => (k === KIND.skin ? 0 : 1)), before = sk.slice();
  if (pushOut(sk, bone, PUSH_M, skip)) { spreadPush(sk, before, skinGraph(S.pos, S.idx)); pushOut(sk, bone, PUSH_M, skip); }
  const D = decodeDanger(D0, 1), kF = Math.min(1, Math.max(0, (o.flex + n.mriFlexionDeg) / 90));
  poseDanger(D, o.F, o.P, bone, { pos: sk, nrm: vNormals(sk, S.idx), grid: skinGrid(sk), skip }, kF);
  const skinHit = (a, b) => segHit(sk, S.idx, a, b);
  // box (m) -> knee frame: p = R^T (b - t)
  const R = o.R, tt = o.t, toKnee = b => { const q = [b[0] - tt[0], b[1] - tt[1], b[2] - tt[2]]; return [R[0] * q[0] + R[3] * q[1] + R[6] * q[2], R[1] * q[0] + R[4] * q[1] + R[7] * q[2], R[2] * q[0] + R[5] * q[1] + R[8] * q[2]]; };
  for (const [wid, men, loc] of [['med', 'm', 'body'], ['lat', 'l', 'body'], ['fam', 'm', 'ant'], ['fal', 'l', 'ant']]) {
    if (pid === 'valgus' && wid !== 'med') continue;   // front windows: 90° only; valgus stress closes the lateral side
    const tr = list.tears.find(x => x.id === `long-${men}-${loc}`), m = tearModel(tr, 1), shiftZ = kF * SLIDE[men];
    const env = { m, state: [0], men: r => B.menisci.dist(...r), shiftZ, cavity: k => CAV.dist(...k), skinHit, spoon: null, danger: D };
    const w = defaultWindow(wid), Fr = m.frag;
    let best = null, tried = 0;
    // aim points: the inner part 2.5 mm in from the tear (both sides of the tear's middle), the needle 6 mm on into the joint
    for (const a of [0.3, 0.4, 0.5, 0.6, 0.7].map(k => Fr.a0 + (Fr.a1 - Fr.a0) * k)) {
      const Lt = fragLineAt(m, a); if (!Lt) continue;
      for (const dy of [-0.0015, -0.0005, 0.0005, 0.0015]) {
        const aimRest = V.add(V.add(Lt.p, V.mul(tearLocal(m, Lt.p).out, -0.0025)), [0, dy, 0]), aim = [aimRest[0], aimRest[1], aimRest[2] - shiftZ];
        if (tearDist(m, [0], aimRest, env.men).d >= 0) continue;            // the aim point must be in the meniscus
        for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
          const wb = V.add(w.c, V.add(V.mul(w.u, (i / 4 - 0.5) * w.w * 0.9), V.mul(w.v, (j / 4 - 0.5) * w.h * 0.9)));
          const E = toKnee(wb), e = V.nrm(V.sub(aim, E)), tip = V.add(aim, V.mul(e, 0.006));
          tried++;
          let clear = true; const Lm = dist(E, tip);
          for (let s = 0; s <= Lm; s += 0.0005) if (hard(V.add(E, V.mul(e, s))) < OI.needleR) { clear = false; break; }
          if (!clear || tearDist(m, [0], [tip[0], tip[1], tip[2] + shiftZ], env.men).d < OI.freeMM * 0.001) continue;
          const an = analysePass(env, passPath(tip, E));
          if (!an.ok || !an.crosses || !an.skin) continue;
          const score = an.cross.angleDeg ?? 90;
          if (!best || score > best.score) best = { score, an, E, tip, e, a, wb };
        }
      }
    }
    results[`${pid}:${wid}`] = best;
    const an = best && best.an;
    ok(!!best, `${o.name} ${wid} window -> ${tr.id}: ${best ? `crosses (${an.surface} surface into the joint, bites ${an.cross.bites.map(b => f1(b.mm)).join(' / ')} mm, ${f1(an.cross.angleDeg)}° to the tear), skin puncture ${f1(dist(an.skin, best.E) * 1000)} mm from the window, nearest ${an.near ? `${an.near.name} ${f1(an.near.mm)} mm` : '—'}` : 'no clear needle line found'} (${tried} lines tried)`);
    // a second needle 4 mm along the tear from the best one: a mattress stitch
    if (best && pid === 'flex90' && wid === 'med') {
      const Lt2 = fragLineAt(m, best.a + 0.004), ar = V.add(V.add(Lt2.p, V.mul(tearLocal(m, Lt2.p).out, -0.0025)), [0, 0.0005, 0]), aim2 = [ar[0], ar[1], ar[2] - shiftZ];
      const E2 = V.add(best.E, V.sub(aim2, V.sub(best.tip, V.mul(best.e, 0.006)))), e2 = V.nrm(V.sub(aim2, E2)), tip2 = V.add(aim2, V.mul(e2, 0.006));
      const an2 = analysePass(env, passPath(tip2, E2)), sp = apartMM(an, an2), st = an2.ok ? makeStitch(m, an, an2) : null;
      ok(an2.ok && an2.crosses && sp >= 3 && sp <= 6 && st && st.holds, `needle 2 ~4 mm along the tear (${f1(sp)} mm): ${st ? st.kind : '—'} mattress stitch that holds the tear`);
    }
  }
}
console.log(`(real-knee part ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
