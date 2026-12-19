// Node test: box mode maths (js/boxmath.js). Run: node tests/box.test.mjs
import fs from 'fs';
import { boxFrame, fulcrum, inHole, HoleLock, Sampler, distText, dist, segDist, kneePlacement, tibiaFrame, tibPoint, PORTAL_DEFAULT_MM, swapOf, siteFor,
  toAnchor, fromAnchor, dirToAnchor, dirFromAnchor, linePivot, swingGrade, LineSampler, SWING, wallFix, legFrame, WALL } from '../js/boxmath.js';
import { defaults } from '../js/settings.js';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) < t;

// v4.4: AL, AM, LOW on the front wall (z = -0.5, user at z = +0.5); LOW straight below AL
const al = [0, 1.0, -0.5], am = [0.05, 0.95, -0.5], low = [0, 0.95, -0.5], eye = [0, 1.5, 0.5];   // AL–LOW 50 mm (AL–AM 71)
const f = boxFrame(al, am, low, eye);
ok(near(f.x[1], 0) && near(Math.hypot(...f.x), 1), 'x = AL->AM flattened (horizontal, unit)');
ok(near(f.holes.al.n[2], -1) && near(f.holes.al.n[1], 0) && f.holes.low.n === f.holes.al.n, 'front inward (AL, AM, LOW) = horizontal, away from the user');
ok(near(f.alAmM, Math.hypot(0.05, 0.05)), 'AL–AM = 71 mm');
ok(boxFrame(al, am, [0, 1.0 - 0.071, -0.5], eye).warn === false, 'AL–LOW within 10 mm of AL–AM, LOW straight below AL: no warning');
ok(f.warn === true && /WARNING: AL–LOW differs/.test(distText(f)), 'AL–LOW differing > 10 mm: warning text');
{ const fo = boxFrame(al, am, [0.03, 1.0 - 0.064, -0.5], eye);   // 71 mm from AL, but 30 mm to the side
  ok(fo.warn && /LOW is 30 mm off the line straight below AL/.test(distText(fo)), 'LOW 30 mm to the side of AL: warning text'); }
// inside of the box: the rod direction while calibrating (it goes INTO the holes), else away from the head
{ const fr = boxFrame(al, am, low, eye, null, [0.1, -0.2, -1]), fb = boxFrame(al, am, low, [0, 1.5, -1.5], null, [0.1, -0.2, -1]);
  const fe = boxFrame(al, am, low, [0, 1.5, -1.5]);
  ok(fr.inBy === 'rod' && fr.holes.al.n[2] === -1 && boxFrame(al, am, low, eye, null, [0, -0.2, 1]).holes.al.n[2] === 1, 'the rod direction decides the inside');
  ok(fb.inBy === 'rod' && fb.holes.al.n[2] === -1, 'rod direction wins even with the user behind the box');
  ok(fe.inBy === 'eye' && fe.holes.al.n[2] === 1, 'no rod hint: away from the user'); }
// optional holes in box coordinates: LOW-AM (front, inward like AL), TOP + TOP-AM (inward = down)
{ const fx = boxFrame(al, am, low, eye, { lam: [0.071, -0.071, 0], top: [0, 0.05, 0.05], tam: [0.071, 0.05, 0.05], extraNotAHole: [1, 1, 1] });
  ok(fx.holes.lam && fx.holes.lam.n === fx.holes.al.n && fx.holes.top.n[1] === -1 && fx.holes.tam.n[1] === -1 && !fx.holes.extraNotAHole, 'LOW-AM inward like AL; TOP, TOP-AM inward = down');
  ok(fx.pairs.map(q => q.name).join() === 'AL–LOW,AM–LOW-AM,TOP–TOP-AM', 'pairs checked: AL–LOW, AM–LOW-AM, TOP–TOP-AM'); }

// fulcrum: handle 30 cm in front of the hole, rod 40 cm long -> depth 10 cm along the line handle->hole
const H = [0.01, 1.05, -0.2], hole = al, L = 0.4, r = fulcrum(H, L, hole);
ok(near(r.depth, L - dist(H, hole)), 'depth = L - |hole - H|');
ok(near(dist(r.tip, [H[0] + r.d[0] * L, H[1] + r.d[1] * L, H[2] + r.d[2] * L]), 0), 'tip = H + d·L');
ok(segDist(hole, H, r.tip) < 1e-9, 'rod passes exactly through the hole');
ok(fulcrum(H, 0.1, hole).depth === 0, 'rod too short: depth 0');

// lock: free rod aimed at AL, tip 3 cm past the wall -> in; pulled back to depth < 0.5 cm -> out
const lock = new HoleLock(), dir = [0, 0, -1], Hs = [0.003, 1.004, 0.1];
let s = lock.step(Hs, dir, 0.63, f, () => false);
ok(s.id === 'al' && s.changed && near(s.f.depth, 0.03, 1e-3), 'rod 3 cm past AL: locked in AL');
s = lock.step([0.05, 1.1, 0.2], dir, 0.9, f, () => false);
ok(s.id === 'al' && !s.changed, 'stays locked while the handle moves (even > 1 cm off the line)');
s = lock.step(Hs, dir, 0.603 - 0.003 + 0.0, f, () => false);  // 0.6 m = distance to the hole: depth ~0
ok(s.id === null && s.changed, 'depth ~0 (< 3 mm): leaves the hole');
ok(!inHole(Hs, [0.003, 1.004, -0.4999 + 0.0], hole, f.holes.al.n), 'tip not past the wall: not in');
ok(!inHole([0.2, 1.0, 0.1], [0.2, 1.0, -0.4], hole, f.holes.al.n), 'rod 20 cm away from the hole: not in');
const l2 = new HoleLock();
ok(l2.step(Hs, dir, 0.63, f, id => id === 'al').id !== 'al', 'one instrument per hole: AL taken -> not locked');

// v20.2: gap between "in" (tip 8 mm past the wall) and "out" (depth < 3 mm): hand tremor near the limit does not buzz on/off
const dH = dist(Hs, hole), l3 = new HoleLock();
ok(l3.step(Hs, dir, dH + 0.006, f, () => false).id === null, 'tip 6 mm past the wall: not in yet (enter at 8 mm)');
ok(l3.step(Hs, dir, dH + 0.009, f, () => false).id === 'al', 'tip 9 mm past: in');
ok(l3.step(Hs, dir, dH + 0.005, f, () => false).id === 'al', 'back to 5 mm: still in (no on/off buzz)');
ok(l3.step(Hs, dir, dH + 0.002, f, () => false).id === null, 'depth 2 mm: out');

// v20.2: anchor frame (column-major 4×4 like XRRigidTransform.matrix): turned 30° about y and moved
{
  const c = Math.cos(Math.PI / 6), sn = Math.sin(Math.PI / 6);
  const M = [c, 0, -sn, 0, 0, 1, 0, 0, sn, 0, c, 0, 0.3, -0.1, 0.7, 1];
  const p = [0.12, 1.03, -0.45], q = toAnchor(M, p), back = fromAnchor(M, q);
  ok(dist(back, p) < 1e-12, 'room -> anchor -> room: same point');
  ok(near(dist(q, [0, 0, 0]), dist(p, [0.3, -0.1, 0.7])), 'anchor frame keeps distances');
  const n = [0, 0, -1], m = dirFromAnchor(M, dirToAnchor(M, n));
  ok(dist(m, n) < 1e-12 && near(Math.hypot(...dirToAnchor(M, n)), 1), 'directions: rotation only, unit kept');
  // room moved between sessions: same anchor-frame points, new anchor pose -> holes move with the anchor
  const M2 = [...M]; M2[12] += 0.05;
  ok(near(fromAnchor(M2, q)[0] - p[0], 0.05), 'new session, anchor 5 cm away: the saved hole follows it');
}

// v21.0 swing calibration: rod lines through a hole point; the hole = point closest to all lines
{
  const P = [0.02, 1.1, -0.5], L = 0.30, inside = 0.03;           // rod 30 cm, tip 3 cm past the hole
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const cone = (deg, noiseM = 0, n = 40, planar = false) => Array.from({ length: n }, (_, k) => {
    const a = 2 * Math.PI * k / n, th = deg * Math.PI / 180;
    const d0 = planar ? [Math.sin(th * Math.cos(a)), 0, -Math.cos(th * Math.cos(a))] : [Math.sin(th) * Math.cos(a), Math.sin(th) * Math.sin(a), -Math.cos(th)];
    const H = [0, 1, 2].map(i => P[i] - d0[i] * (L - inside) + rnd() * 2 * noiseM);   // handle point
    return { a: H, d: d0 };
  });
  let r = linePivot(cone(10));
  ok(r && dist(r.p, P) < 1e-9 && near(r.spreadDeg, 10, 0.01) && r.rmsMM < 1e-6, `cone swing 10°: hole found exactly, swing ${r.spreadDeg.toFixed(1)}°`);
  ok(near(L - r.along, inside, 1e-9) && swingGrade(r, L).ok, 'tip 30 mm inside: grade ok (' + swingGrade(r, L).text + ')');
  r = linePivot(cone(8, 0.0005));
  ok(dist(r.p, P) * 1000 < 0.5 && r.rmsMM < 1, `hand noise 0.5 mm: hole within ${(dist(r.p, P) * 1000).toFixed(2)} mm, lines meet ${r.rmsMM.toFixed(2)} mm`);
  r = linePivot(cone(8, 0, 40, true));
  ok(r && dist(r.p, P) < 1e-6, 'side-to-side swing only (one plane): hole still found');
  // tip length error: the hole does not move (only the rod LINE is used)
  const long = cone(8).map(({ a, d }) => ({ a: a.map((x, i) => x - d[i] * 0.01), d }));   // handle point 10 mm further back
  ok(dist(linePivot(long).p, P) < 1e-9, 'rod 10 mm longer than calibrated: hole point unchanged');
  ok(!swingGrade(linePivot(cone(3)), L).ok && /too small/.test(swingGrade(linePivot(cone(3)), L).text), 'swing 3°: too small');
  ok(!swingGrade(linePivot(cone(8, 0.006)), L).ok && /do not meet/.test(swingGrade(linePivot(cone(8, 0.006)), L).text), 'box/rod slipping (6 mm): lines do not meet');
  ok(!swingGrade(linePivot(cone(8)), L - 0.028).ok, 'tip only 2 mm past the turning point: rejected');
  ok(linePivot(cone(0)) === null && !swingGrade(null, L).ok, 'no swing at all: no result');
  const ls = new LineSampler(); ls.start(0); let out = null;
  for (let i = 0; i <= 40 && !out; i++) out = ls.add(i * 0.1, [0, 1, 0], [0, 0, -2]);
  ok(out && out.length === 31 && near(out[0].d[2], -1), `line sampler: ${SWING.seconds} s recorded (31 lines), directions made unit`);
  ls.start(0); out = null; for (let i = 0; i <= 3 && !out; i++) out = ls.add(i * 1.0, [0, 1, 0], [0, 0, -1]);
  ok(Array.isArray(out) && out.length === 0, 'too few lines in 3 s (slow tracking): empty -> "too few"');
}

// sampler: still hand averages; shaky hand fails
const sm = new Sampler(0.5, 0.003); sm.start(0); let res = null;
for (let i = 0; i <= 60 && !res; i++) res = sm.add(i / 100, [1 + (i % 2) * 0.0005, 2, 3]);
ok(res && res.ok && near(res.mean[0], 1.00025, 1e-4), 'still samples: ok, mean');
sm.start(0); res = null;
for (let i = 0; i <= 60 && !res; i++) res = sm.add(i / 100, [1 + i * 0.001, 2, 3]);
ok(res && !res.ok, 'moving hand: not ok');

// ---------- step 2: knee placement ----------
{
  const tib = JSON.parse(fs.readFileSync(new URL('../models/knee/manifest.json', import.meta.url), 'utf8')).tibia;   // Kn33-box knee
  // box seen from the front: user at z=+1 looking toward -z; AL left, AM right (x = AL->AM = +x), 48 mm apart, LOW 48 mm below AL
  const al = [0, 1, 0], am = [0.048, 1, 0], low = [0, 1 - 0.048, 0];
  const fb = boxFrame(al, am, low, [0.02, 1.3, 1.0]);
  const p = kneePlacement(fb, tib);
  ok(p && !p.swap && !p.warn, 'knee placed (right knee, AL left of AM seen from the front)');
  // rotation is a proper rotation
  const R = p.R, det = R[0] * (R[4] * R[8] - R[5] * R[7]) - R[1] * (R[3] * R[8] - R[5] * R[6]) + R[2] * (R[3] * R[7] - R[4] * R[6]);
  ok(near(det, 1, 1e-6), 'rotation matrix has det +1');
  const ap = v => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2] + p.t[0], R[3] * v[0] + R[4] * v[1] + R[5] * v[2] + p.t[1], R[6] * v[0] + R[7] * v[1] + R[8] * v[2] + p.t[2]];
  const rot = v => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
  const pa = tibPoint(tib, PORTAL_DEFAULT_MM.al), pm = tibPoint(tib, PORTAL_DEFAULT_MM.am);
  ok(dist(ap(pa), al) * 1000 < 1 && dist(ap(pm), am) * 1000 < 1, 'portal points land on the AL / AM holes (< 1 mm, spacing 48 mm = knee 48 mm)');
  const up = rot(tib.u), ant = rot(tib.e1), med = rot(tib.e2);
  ok(near(up[1], 1, 1e-6), 'tibia proximal axis (plateau normal) points up');
  ok(near(ant[2], 1, 1e-6), 'front of the knee points toward the user (+z here)');
  ok(near(med[0], 1, 1e-6), 'medial direction = AL->AM');
  // v4.0: the AL portal sits exactly on its hole (the scope's hole); the whole spacing difference shows at AM; > 10 mm: warning
  const f55 = boxFrame(al, [0.055, 1, 0], low, [0.02, 1.3, 1.0]), p55 = kneePlacement(f55, tib);
  ok(near(p55.errMM.al, 0, 1e-6) && near(p55.errMM.am, 7, 0.2) && !p55.warn, '55 mm box spacing: AL exact, AM 7 mm, no warning');
  const f80 = boxFrame(al, [0.08, 1, 0], low, [0.02, 1.3, 1.0]), p80 = kneePlacement(f80, tib);
  ok(near(p80.errMM.al, 0, 1e-6) && near(p80.errMM.am, 32, 0.2) && p80.warn && /Cut a new AM hole 48 mm from AL/.test(p80.text), '80 mm box spacing: AL exact, AM 32 mm, warning + how far apart to cut');
  // v4.4: holes named the other way (AL on the right): a right knee then uses them mirrored (AL portal on AM), no warning
  const fs_ = boxFrame([0.048, 1, 0], [0, 1, 0], [0.048, 1 - 0.048, 0], [0.02, 1.3, 1.0]), ps = kneePlacement(fs_, tib);
  ok(ps.swap && !ps.warn && ps.ids.al === 'am' && near(ps.errMM.am, 0, 1) && /AL portal exactly on the AM hole/.test(ps.text), 'AL/AM named the other way: right knee uses AM for its AL portal');
  // v4.4 one box for both knees: left knee in the same (right-named) box = AL portal on AM, AM portal on AL, det −1
  const pl = kneePlacement(fb, tib, PORTAL_DEFAULT_MM, 'front', { side: 'left' }), Rl = pl.R;
  const detl = Rl[0] * (Rl[4] * Rl[8] - Rl[5] * Rl[7]) - Rl[1] * (Rl[3] * Rl[8] - Rl[5] * Rl[6]) + Rl[2] * (Rl[3] * Rl[7] - Rl[4] * Rl[6]);
  ok(swapOf(fb, 'left') && !swapOf(fb, 'right') && pl.swap && !pl.warn && pl.ids.al === 'am' && pl.ids.am === 'al' && near(detl, -1, 1e-6) && pl.errMM.am < 1,
    `left knee in the same box: AL portal on AM, AM portal on AL (${pl.errMM.am.toFixed(1)} mm), mirrored`);
  ok(/holes named for a right knee/.test(pl.text), 'left knee text says the holes are named for a right knee');
  // figure-of-4 sites: right knee LOW + AL; left knee LOW-AM + AM (only when LOW-AM is cut, straight below AM)
  const fl = boxFrame(al, am, low, [0.02, 1.3, 1.0], { lam: [0.048, -0.048, 0] });
  ok(siteFor('fig4', fb, 0.048, false) === 'low' && siteFor('fig4', fb, 0.048, true) === 'front' && siteFor('fig4', fl, 0.048, true) === 'low', 'figure-of-4 site: LOW for the right knee; LOW-AM (when cut) for the left');
  ok(siteFor('ext', fl, 0.048) === 'front' && siteFor('ext', boxFrame(al, am, low, null, { top: [0, 0.05, -0.05], tam: [0.048, 0.05, -0.05] }), 0.048) === 'top', 'extension: TOP + TOP-AM only when both are cut');
  { const ft = boxFrame(al, am, low, null, { top: [0, 0.05, -0.05], tam: [0.048, 0.05, -0.05] });   // knee-tears PM horn: as valgus
    ok(siteFor('pmh', fl, 0.048) === 'front' && siteFor('pmh', ft, 0.048) === 'top' && siteFor('valgus', ft, 0.048) === 'top', 'PM horn position: AL + AM, or TOP + TOP-AM when both are cut (as valgus)'); }
  const f4r = kneePlacement(fl, tib, PORTAL_DEFAULT_MM, 'low', { turn: 1 }), f4l = kneePlacement(fl, tib, PORTAL_DEFAULT_MM, 'low', { side: 'left', turn: 1 });
  const medUp = q => [0, 3, 6].map(r => q.R[r] * tib.e2[0] + q.R[r + 1] * tib.e2[1] + q.R[r + 2] * tib.e2[2])[1];
  ok(f4r.ids.al === 'low' && f4r.ids.am === 'al' && f4r.errMM.al < 1e-6 && f4r.errMM.am < 1 && medUp(f4r) > 0.99, `right figure-of-4: AL portal in LOW, AM portal on AL (${f4r.errMM.am.toFixed(1)} mm), medial up`);
  ok(f4l.ids.al === 'lam' && f4l.ids.am === 'am' && f4l.errMM.al < 1e-6 && f4l.errMM.am < 1 && medUp(f4l) > 0.99, `left figure-of-4: AL portal in LOW-AM, AM portal on AM (${f4l.errMM.am.toFixed(1)} mm), medial up`);
  const f4n = kneePlacement(fb, tib, PORTAL_DEFAULT_MM, 'front', { side: 'left', turn: 1 });
  ok(f4n.turned && f4n.warn && /No LOW-AM hole 48 mm straight below AM/.test(f4n.text), 'left figure-of-4 without LOW-AM: turned on AM, hint to cut LOW-AM');
  ok(kneePlacement(null, tib) === null && kneePlacement(fb, null) === null, 'no frame / no atlas: null');
  // default portals sit outside the bones and menisci of the atlas SDF (clear entry)
}

// settings defaults: box on (Kn33-box: the only mode), saved calibration shape
const d = defaults();
ok(d.box.portals.al.length === 3 && d.box.portals.am[0] === 24, 'settings.box.portals default');
ok(d.box.method === 'swing', 'settings.box.method default: swing');
ok(d.box.on === true && d.box.cal.has === false && d.box.cal.al.length === 3, 'settings.box default off');
// v4.4: an older calibration (TOP hole, no LOW) is cleared on load; a new one (lowCal) is kept
{ const old = defaults(); old.box.cal.has = true; old.box.cal.extra.tamHas = true; delete old.box.cal.lowCal; delete old.box.cal.low;
  const nw = defaults(); nw.box.cal.has = true; nw.box.cal.lowCal = true; nw.box.cal.extra.lamHas = true;
  const S = await import('../js/settings.js'), got = [];
  for (const o of [old, nw]) { globalThis.localStorage = { getItem: () => JSON.stringify(o), setItem() {} }; S.load(); got.push(JSON.parse(JSON.stringify(S.settings.box.cal))); }
  ok(!got[0].has && !got[0].extra.tamHas && got[1].has && got[1].extra.lamHas, 'old TOP calibration cleared on load (calibrate again); a v4.4 one kept'); }
// v4.5: the front wall from 2 scope-tip touches. True wall: z = -0.5 (holes 45 mm apart). The swing found AM 7 mm too deep
// and AL 2 mm too shallow (depth along the rod is the weak direction): the hole line is turned ~11° until the wall is touched.
{ const tAL = [0, 1.0, -0.5], tAM = [0.045, 0.997, -0.5], tLO = [0, 0.955, -0.5];
  const mAL = [0, 1.0, -0.498], mAM = [0.045, 0.997, -0.507], mLO = [0.001, 0.955, -0.503];
  const bad = boxFrame(mAL, mAM, mLO, eye), turn0 = Math.atan2(Math.abs(bad.x[2]), bad.x[0]) * 180 / Math.PI;
  const r = wallFix({ al: mAL, am: mAM, low: mLO }, [-0.06, 0.98, -0.5], [0.11, 0.97, -0.5]);
  const g = boxFrame(r.holes.al, r.holes.am, r.holes.low, eye), turn1 = Math.atan2(Math.abs(g.x[2]), g.x[0]) * 180 / Math.PI;
  ok(turn0 > 10 && r.ok && Math.abs(r.turnDeg - turn0) < 0.01 && turn1 < 1e-6 && near(g.holes.al.n[2], -1),
    `wall touch: box turned ${turn0.toFixed(1)}° by hole depth errors -> ${turn1.toFixed(1)}° (inward still away from the user)`);
  ok(['al', 'am', 'low'].every(id => near(r.holes[id][2], -0.5) && near(r.holes[id][0], { al: tAL, am: tAM, low: tLO }[id][0], 1.1e-3)) && near(r.moveMM.am, 7, 1e-6),
    `holes moved straight onto the wall (AL ${r.moveMM.al.toFixed(1)}, AM ${r.moveMM.am.toFixed(1)}, LOW ${r.moveMM.low.toFixed(1)} mm), sideways kept`);
  const near2 = wallFix({ al: mAL, am: mAM, low: mLO }, [0, 0.98, -0.5], [0.04, 0.97, -0.5]);
  const side = wallFix({ al: mAL, am: mAM, low: mLO }, [-0.06, 0.98, -0.5], [-0.06, 0.98, -0.65]);
  const off = wallFix({ al: mAL, am: mAM, low: mLO }, [-0.06, 0.98, -0.45], [0.11, 0.97, -0.45]);
  ok(!near2.ok && /apart/.test(near2.text) && !side.ok && /FRONT wall/.test(side.text) && !off.ok && /off the touched wall/.test(off.text) && WALL.maxOffM === 0.03,
    'wall touch refused: touches too close, a side wall, or 5 cm off the holes'); }
// v4.5: the leg holder holds the tibial shaft: tib frame turned about medial so up = the shaft (lean 6.8° forward)
{ const T = { J: [0, 0, 0], e2: [1, 0, 0], u: [0, 1, 0], e1: [0, 0, 1] }, L = legFrame(T, 6.8), a = 6.8 * Math.PI / 180;
  const crs = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], c = crs(L.e2, L.u);
  ok(near(L.u[1], Math.cos(a)) && near(L.u[2], Math.sin(a)) && c.every((x, i) => near(x, L.e1[i])) && legFrame(T, 0) === T,
    'legFrame: up = the tibial shaft (6.8° forward), still a right-handed frame; lean 0 = the plateau frame'); }
{ const T = { J: [0.001, 0.002, 0.003], e2: [1, 0, 0], u: [0, 1, 0], e1: [0, 0, 1] }, L = legFrame(T, 6.8), P = PORTAL_DEFAULT_MM;
  const fr = boxFrame([-0.0225, 1, 0], [0.0225, 1, 0], [-0.0225, 0.955, 0], [0, 1.3, 1]), k = kneePlacement(fr, L, P, 'front', { flexDeg: 90 });
  const back = q => [0, 1, 2].map(i => k.R[i] * (q[0] - k.t[0]) + k.R[3 + i] * (q[1] - k.t[1]) + k.R[6 + i] * (q[2] - k.t[2]));   // room -> scan (Rᵀ)
  ok(dist(k.scan.al, tibPoint(T, P.al)) < 1e-12 && dist(back(fr.holes.al.p), tibPoint(T, P.al)) < 1e-9,
    'v4.5 leg frame: the AL portal is read in the knee (plateau) frame and sits exactly on the AL hole (not 6.8° turned)'); }
console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
