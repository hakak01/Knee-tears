// Box mode maths (plain JS, no three.js, so Node tests can import it). Metres, room frame (y up).
// Points and directions are [x, y, z] arrays.
import { eigSym3 } from './calibmath.js';
// v4.4: the box is calibrated on 3 FRONT-wall holes: AL, AM and LOW (straight below AL, the knee's AL–AM spacing lower).
// Hole names are for a RIGHT knee seen from the front (AL on your left, AM on your right). Optional holes, stored in BOX
// coordinates (relative to AL / AM, so they stay right when the box is calibrated again or comes back by its Quest anchor):
// LOW-AM = straight below AM; TOP + TOP-AM = on the top surface. Right knee: AL + AM; figure-of-4 (medial side up) on LOW (AL
// portal) + AL (AM portal). Left knee = the same holes mirrored (swapOf): AM + AL; figure-of-4 on LOW-AM (AL portal) + AM.
// Extension / valgus lie on their back on TOP + TOP-AM when both are cut.
export const HOLE_IDS = ['al', 'am', 'low', 'lam', 'top', 'tam'];
export const EXTRA_IDS = ['lam', 'top', 'tam'];
export const HOLE_NAMES = { al: 'AL', am: 'AM', low: 'LOW', lam: 'LOW-AM', top: 'TOP', tam: 'TOP-AM', oi: 'OI window' };   // knee-tears repair R5: oi = a foam window
export const IN_RADIUS_M = 0.01;    // rod must pass this close to the hole point
export const PAST_WALL_M = 0.008;   // ... and its tip must be this far past the wall (enter at 8 mm)
export const LEAVE_DEPTH_M = 0.003; // instrument leaves the hole when depth < 3 mm (gap 3-8 mm: no on/off buzzing from hand tremor)
export const WARN_DIFF_M = 0.01;    // each portal pair should be spaced like AL–AM (within 1 cm)

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a); return l > 1e-9 ? mul(a, 1 / l) : [0, 0, 0]; };
export const dist = (a, b) => len(sub(a, b));

/** A rod direction must be at least this sideways (across the wall) to tell the inside of the box. */
export const ROD_IN_MIN = 0.25;
/**
 * Box frame from the three FRONT-wall hole centres AL, AM, LOW (v4.4). origin = AL; x = AL->AM flattened to horizontal;
 * y = up; z = x × y. Inward direction of the front holes (into the box) = horizontal, perpendicular to x, toward the INSIDE:
 * 1. `inward` = the rod direction (handle -> tip) while the holes were calibrated (the rod goes INTO the hole), else 2. away
 * from `eye` (the headset position). extra = { lam, top, tam }: optional holes in box coordinates (toBox), or null.
 * f.inBy = 'rod' | 'eye' (what decided the inside).
 */
export function boxFrame(al, am, low, eye = null, extra = null, inward = null) {
  let x = unit([am[0] - al[0], 0, am[2] - al[2]]);
  if (len(x) < 0.5) x = [1, 0, 0];                  // AL and AM straight above each other: should not happen
  const y = [0, 1, 0], z = cross(x, y), sRod = inward ? dot(unit(inward), z) : 0;
  let n = z, inBy = 'eye';                          // horizontal and perpendicular to AL->AM
  if (Math.abs(sRod) >= ROD_IN_MIN) { inBy = 'rod'; if (sRod < 0) n = mul(n, -1); }        // the way the rod went in
  else if (eye && dot(n, sub(al, eye)) < 0) n = mul(n, -1);                                 // away from the user
  const f = { origin: [...al], x, y, z, inBy, holes: { al: { p: [...al], n }, am: { p: [...am], n }, low: { p: [...low], n } } };
  for (const id of EXTRA_IDS) if (extra && extra[id]) f.holes[id] = { p: fromBox(f, extra[id]), n: id === 'lam' ? n : [0, -1, 0] };
  return pairCheck(f);
}

// ---------- v4.5: the front wall from 2 scope-tip touches ----------
// A hole found by swinging the scope is good sideways but its DEPTH (along the rod) can be 5–10 mm off. With AL and AM 45 mm
// apart that turns the AL–AM line, the wall drawn and the knee by up to ~10° (seen on the headset: knee turned outwards,
// tibia oblique to the wall). Two touches on the outside of the front wall give the true wall; the holes move onto it.
export const WALL = { minApartM: 0.06, maxTurnDeg: 35, maxOffM: 0.03 };
/**
 * holes = { id: room point } (AL, AM, LOW, LOW-AM…), w1, w2 = the scope tip on the OUTSIDE of the front wall (room points, m)
 * on either side of the holes. The wall = the upright plane through w1 and w2. Returns { ok, text } and, when ok,
 * holes (each moved straight onto the wall), turnDeg (wall line vs the old AL->AM line, level), moveMM { id: mm }.
 */
export function wallFix(holes, w1, w2) {
  const v = [w2[0] - w1[0], 0, w2[2] - w1[2]], L = len(v);
  if (L < WALL.minApartM) return { ok: false, text: `The 2 wall touches are only ${(L * 1000).toFixed(0)} mm apart: touch about 10 cm apart, one each side of the holes.` };
  let x = mul(v, 1 / L);
  const h = unit([holes.am[0] - holes.al[0], 0, holes.am[2] - holes.al[2]]);
  if (dot(x, h) < 0) x = mul(x, -1);
  const turnDeg = Math.acos(Math.min(1, dot(x, h))) * 180 / Math.PI;
  if (turnDeg > WALL.maxTurnDeg) return { ok: false, text: `The wall touches make a line ${turnDeg.toFixed(0)}° from AL–AM: touch the FRONT wall (the one with the holes).` };
  const n = cross(x, [0, 1, 0]), mid = mul(add(w1, w2), 0.5), out = {}, moveMM = {};   // n level: heights do not matter
  for (const [id, p] of Object.entries(holes)) {
    const d = dot(sub(p, mid), n);
    if (Math.abs(d) > WALL.maxOffM) return { ok: false, text: `The ${HOLE_NAMES[id]} hole is ${(Math.abs(d) * 1000).toFixed(0)} mm off the touched wall: touch the OUTSIDE of the front wall, scope straight at it.` };
    out[id] = sub(p, mul(n, d)); moveMM[id] = Math.abs(d) * 1000;
  }
  const moved = Object.entries(moveMM).map(([id, m]) => `${HOLE_NAMES[id]} ${m.toFixed(1)}`).join(', ');
  return { ok: true, holes: out, turnDeg, moveMM, text: `Wall touched: the box turned ${turnDeg.toFixed(1)}°; holes moved onto the wall (${moved} mm).` };
}

/** Room point -> box coordinates [along x, up, along z] from AL (m). */
export const toBox = (f, p) => { const v = sub(p, f.origin); return [dot(v, f.x), dot(v, f.y), dot(v, f.z)]; };
/** Box coordinates -> room point. */
export const fromBox = (f, b) => add(f.origin, add(mul(f.x, b[0]), add(mul(f.y, b[1]), mul(f.z, b[2]))));

/** Level (sideways) distance between two points (m): a LOW hole should be straight below its upper hole. */
const levelDist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/**
 * Spacing of each portal pair vs AL–AM (the knee's portal spacing): AL–LOW (figure-of-4), AM–LOW-AM (figure-of-4, other
 * side), TOP–TOP-AM (extension, valgus); and how far each LOW hole is off the line straight below its upper hole (offs).
 * Adds alAmM, pairs [{ name, m, diffM }], offs [{ name, m }], warn.
 */
function pairCheck(f) {
  const H = f.holes, alAm = dist(H.al.p, H.am.p);
  const pairs = [{ name: 'AL–LOW', m: dist(H.al.p, H.low.p) }], offs = [{ name: 'LOW', up: 'AL', m: levelDist(H.low.p, H.al.p) }];
  if (H.lam) { pairs.push({ name: 'AM–LOW-AM', m: dist(H.am.p, H.lam.p) }); offs.push({ name: 'LOW-AM', up: 'AM', m: levelDist(H.lam.p, H.am.p) }); }
  if (H.top && H.tam) pairs.push({ name: 'TOP–TOP-AM', m: dist(H.top.p, H.tam.p) });
  for (const q of pairs) q.diffM = Math.abs(q.m - alAm);
  return Object.assign(f, { alAmM: alAm, pairs, offs, warn: pairs.some(q => q.diffM > WARN_DIFF_M) || offs.some(q => q.m > WARN_DIFF_M) });
}

// ---------- Quest anchor (v20.2): the saved box follows the real room across MR sessions ----------
// M = the anchor pose as a 4×4 column-major matrix (XRRigidTransform.matrix). Points/directions into and out of the anchor frame.
/** Room point -> anchor frame (rigid inverse: Rᵀ (p − t)). */
export function toAnchor(M, p) {
  const d = [p[0] - M[12], p[1] - M[13], p[2] - M[14]];
  return [0, 1, 2].map(c => M[c * 4] * d[0] + M[c * 4 + 1] * d[1] + M[c * 4 + 2] * d[2]);
}
/** Anchor-frame point -> room (R p + t). */
export function fromAnchor(M, p) {
  return [0, 1, 2].map(r => M[r] * p[0] + M[4 + r] * p[1] + M[8 + r] * p[2] + M[12 + r]);
}
/** Directions: rotation only. */
export const dirToAnchor = (M, v) => toAnchor(M, [v[0] + M[12], v[1] + M[13], v[2] + M[14]]);
export const dirFromAnchor = (M, v) => fromAnchor(M, v).map((x, i) => x - M[12 + i]);

/** Text for the distances (mm), with the 10 mm warnings. */
export function distText(f) {
  if (!f) return 'Box not calibrated.';
  const mm = v => (v * 1000).toFixed(0), bad = f.pairs.filter(q => q.diffM > WARN_DIFF_M), off = f.offs.filter(q => q.m > WARN_DIFF_M);
  const warn = [...bad.map(q => `${q.name} differs from AL–AM by more than 10 mm`), ...off.map(q => `${q.name} is ${mm(q.m)} mm off the line straight below ${q.up}`)];
  return `AL–AM ${mm(f.alAmM)} mm · ` + f.pairs.map(q => `${q.name} ${mm(q.m)} mm`).join(' · ') +
    (warn.length ? `\nWARNING: ${warn.join('; ')}. Move the hole or calibrate again.` : '\nDistances match (within 10 mm).');
}

/** Fulcrum: handle point H (rod axis at the controller), rod length L (handle to tip), hole point. */
export function fulcrum(H, L, hole) {
  const v = sub(hole, H), dh = len(v), d = unit(v);
  const depth = Math.max(0, L - dh);
  return { d, depth, distToHole: dh, tip: add(hole, mul(d, depth)) };
}

/** Closest distance from point P to the segment A–B (metres). */
export function segDist(P, A, B) {
  const ab = sub(B, A), l2 = dot(ab, ab);
  const t = l2 > 1e-12 ? Math.max(0, Math.min(1, dot(sub(P, A), ab) / l2)) : 0;
  return dist(P, add(A, mul(ab, t)));
}

/** Is the rod (segment H -> tip) "in" this hole? Within 1 cm of the hole point AND the tip is past the wall. */
export function inHole(H, tip, hole, n) {
  return segDist(hole, H, tip) <= IN_RADIUS_M && dot(sub(tip, hole), n) >= PAST_WALL_M && dot(sub(H, hole), n) < 0;
}

/**
 * Lock state for ONE instrument. Call step() every frame with the handle, rod direction and length.
 * `taken(id)` says whether another instrument holds that hole. Returns { id|null, fulcrum|null, changed }.
 */
export class HoleLock {
  constructor() { this.id = null; }
  reset() { this.id = null; }
  step(H, dir, L, frame, taken, only = null) {   // knee-tears repair R5: only = { id: { p, n } } = look at these holes alone
    let changed = false;
    if (!frame) { changed = this.id !== null; this.id = null; return { id: null, f: null, changed }; }
    const holes = only || frame.holes;
    if (this.id) {                                   // inside: stay until the depth is below 0.5 cm
      const h = holes[this.id], f = h && fulcrum(H, L, h.p);
      if (!h || f.depth < LEAVE_DEPTH_M) { this.id = null; changed = true; } else return { id: this.id, f, changed };   // !h: hole forgotten
    }
    const tip = add(H, mul(dir, L));                 // free rod: is it going into a hole?
    for (const id of only ? Object.keys(only) : HOLE_IDS) {
      const h = holes[id];
      if (!h || taken(id)) continue;                 // optional holes (LOW, TOP-AM) may not be cut
      if (inHole(H, tip, h.p, h.n)) { this.id = id; changed = true; return { id, f: fulcrum(H, L, h.p), changed }; }
    }
    return { id: null, f: null, changed };
  }
}

/** Averages ~0.5 s of still samples. add() returns null while sampling, then { ok, mean, spreadMM }. */
export class Sampler {
  constructor(seconds = 0.5, maxSpreadM = 0.003) { this.sec = seconds; this.max = maxSpreadM; this.reset(); }
  reset() { this.t0 = null; this.pts = []; }
  get active() { return this.t0 !== null; }
  start(t) { this.t0 = t; this.pts = []; }
  add(t, p) {
    if (this.t0 === null) return null;
    this.pts.push(p);
    if (t - this.t0 < this.sec || this.pts.length < 3) return null;
    const n = this.pts.length, mean = this.pts.reduce((a, q) => add(a, q), [0, 0, 0]).map(v => v / n);
    const spread = Math.max(...this.pts.map(q => dist(q, mean)));
    this.reset();
    return { ok: spread <= this.max, mean, spreadMM: spread * 1000 };
  }
}

// ---------- v21.0 swing calibration: the hole = the point the rod turns about ----------
// The scope is pushed through the hole and the handle swung in a small circle for 3 s. Every frame gives one rod line
// (a = handle point, d = unit direction handle -> tip, raw grip). The hole point = the point closest to ALL lines (least squares).
// Better than touching the centre by eye: it finds the real fulcrum, and an error in the tip LENGTH does not change it.
export const SWING = { seconds: 3, minLines: 15, minSwingDeg: 5, maxRmsMM: 2, minInsideM: 0.005 };

/** Point closest to all lines. Returns { p, rmsMM, maxMM, spreadDeg (rms swing about the mean direction), dir, along } or null. */
export function linePivot(lines) {
  const n = lines.length;
  if (n < 2) return null;
  const A = [0, 0, 0, 0, 0, 0, 0, 0, 0], b = [0, 0, 0];
  let md = [0, 0, 0];
  for (const { a, d } of lines) {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const P = (i === j ? 1 : 0) - d[i] * d[j];      // projection across the line
      A[i * 3 + j] += P / n; b[i] += P * a[j] / n;
    }
    md = add(md, d);
  }
  const e = eigSym3(A);                               // eigenvalues 0..1; the smallest ≈ mean sin² of the swing angle
  if (e[0].value < 1e-6) return null;                 // all lines parallel: no swing at all
  let p = [0, 0, 0];
  for (const { value, vector } of e) p = add(p, mul(vector, dot(vector, b) / value));
  const res = lines.map(({ a, d }) => { const v = sub(p, a); return len(sub(v, mul(d, dot(v, d)))); });
  const dir = unit(md), along = lines.reduce((s, { a, d }) => s + dot(sub(p, a), d), 0) / n;
  return { p, dir, along, rmsMM: Math.sqrt(res.reduce((s, r) => s + r * r, 0) / n) * 1000, maxMM: Math.max(...res) * 1000,
    spreadDeg: Math.asin(Math.min(1, Math.sqrt(e[0].value))) * 180 / Math.PI };
}

/** Is a swing result good? L = rod length handle -> tip (m). { ok, text } (text = the reason, or a short summary when ok). */
export function swingGrade(r, L) {
  if (!r) return { ok: false, text: 'Too few rod positions recorded (tracking lost?). Press the trigger and swing again.' };
  if (r.spreadDeg < SWING.minSwingDeg) return { ok: false, text: `Swing too small (${r.spreadDeg.toFixed(1)}°, need ${SWING.minSwingDeg}° or more). Swing the handle in a wider circle and press the trigger again.` };
  if (r.rmsMM > SWING.maxRmsMM) return { ok: false, text: `The rod lines do not meet at one point (${r.rmsMM.toFixed(1)} mm, limit ${SWING.maxRmsMM} mm). Did the box or the rod in its clamp move? Try again.` };
  const inside = L - r.along;
  if (r.along <= 0 || inside < SWING.minInsideM) return { ok: false, text: `The turning point is not between the handle and the tip (tip ${Math.round(inside * 1000)} mm past it). Push the tip at least 1 cm into the box and try again.` };
  return { ok: true, text: `lines meet within ${r.rmsMM.toFixed(1)} mm, swing ${r.spreadDeg.toFixed(0)}°, tip ${Math.round(inside * 1000)} mm inside` };
}

/** Records rod lines for SWING.seconds. add() returns null while recording, then the list of lines. */
export class LineSampler {
  constructor(seconds = SWING.seconds) { this.sec = seconds; this.reset(); }
  reset() { this.t0 = null; this.lines = []; }
  get active() { return this.t0 !== null; }
  start(t) { this.t0 = t; this.lines = []; }
  elapsed(t) { return this.t0 === null ? 0 : t - this.t0; }
  add(t, a, d) {
    if (this.t0 === null) return null;
    if (this.lines.length < 2000) this.lines.push({ a: [...a], d: unit(d) });
    if (t - this.t0 < this.sec) return null;
    const out = this.lines; this.reset();
    return out.length >= SWING.minLines ? out : [];
  }
}

/** Depth line for the panel: 'in AL, depth 7.3 cm (73 mm)' or 'free'. note (v25.0) = which knee portal this hole is now. */
export function depthText(id, f, note = '') {
  if (!id || !f) return 'free (not in a hole)';
  return `in ${HOLE_NAMES[id]}${note ? ` (${note})` : ''}, depth ${(f.depth * 100).toFixed(1)} cm (${Math.round(f.depth * 1000)} mm)`;
}

// ---------- Step 2: the atlas knee in the box ----------
// Default portal points in the TIBIA frame (mm): [medial, proximal, anterior] from the joint centre J.
// AL = lateral (negative medial), AM = medial; about 12 mm above the joint line and 32 mm in front of its centre (skin side).
export const PORTAL_DEFAULT_MM = { al: [-24, 12, 32], am: [24, 12, 32] };
/** Tibia frame in the scan frame (metres): J = joint centre, e2 = medial, u = proximal (plateau normal), e1 = anterior. */
export function tibiaFrame(frameM, frameL) {
  const J = [0, 1, 2].map(i => (frameM.c[i] + frameL.c[i]) / 2);
  return { J, e2: frameM.e2, u: frameM.u, e1: frameM.e1 };
}
/** v4.5: the frame the leg holder holds: tib turned about its medial axis e2 by leanDeg (js/kneemath.js shaftLean: the tibial
 *  shaft's forward lean vs the plateau normal = the posterior slope), so u = up the SHAFT. kneePlacement then hangs the shaft
 *  plumb at 90° (the front of the tibia along the wall) and lays it parallel to the wall in figure-of-4. */
export function legFrame(tib, leanDeg = 0) {
  if (!tib || !leanDeg) return tib;
  const a = leanDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  // plateau = the knee's own frame: points given in knee mm (portals) are read in it (tibPoint), not in the shaft frame
  return { ...tib, u: add(mul(tib.u, c), mul(tib.e1, s)), e1: sub(mul(tib.e1, c), mul(tib.u, s)), leanDeg, plateau: tib.plateau || tib };
}
/** Scan-frame point of tibia-frame coordinates [medial, proximal, anterior] in mm. */
export function tibPoint(tib, mm) {
  const f = tib.plateau || tib;   // v4.5: a legFrame reads knee mm in its plateau frame (the frame the mm are given in)
  return [0, 1, 2].map(i => f.J[i] + (mm[0] * f.e2[i] + mm[1] * f.u[i] + mm[2] * f.e1[i]) / 1000);
}
// ---------- which hole pair carries the knee's AL / AM portals ----------
// front = AL + AM (front wall: flexion 0–90°, extension, valgus; figure-of-4 when its LOW hole is missing). top = TOP (AL
// portal) + TOP-AM (AM portal): extension / valgus with the instruments from above, used only when both are cut. low = LOW
// (AL portal) + AL (AM portal): figure-of-4, medial side up, used only when LOW is in its place (straight below AL, lowOK).
// SWAP (v4.4) = the same holes for the other knee side (a left knee in a box named for a right knee): AM + AL, TOP-AM + TOP,
// and figure-of-4 on LOW-AM (straight below AM) + AM.
export const SITES = { front: { al: 'al', am: 'am' }, top: { al: 'top', am: 'tam' }, low: { al: 'low', am: 'al' } };
export const SITES_SWAP = { front: { al: 'am', am: 'al' }, top: { al: 'tam', am: 'top' }, low: { al: 'lam', am: 'am' } };
/** The user's right in the room (level), seen from the front of the box. */
const userRight = frame => { const n = unit([frame.holes.al.n[0], 0, frame.holes.al.n[2]]); return cross(n, [0, 1, 0]); };
/** v4.4: true when this knee side's LATERAL side is on the AM hole's side (a left knee in a box whose AL hole is on your
 *  left, as named for a right knee; or the reverse): its AL portal then goes on AM, its AM portal on AL (SITES_SWAP). */
export function swapOf(frame, side = 'right') {
  return !!frame && (dot(frame.x, userRight(frame)) > 0) === (side === 'left');
}
/** Hole points of a site: { al, am (room points), n (inward direction of the AL-portal hole's wall), ids } or null (hole missing). */
export function sitePair(frame, site, swap = false) {
  const ids = (swap ? SITES_SWAP : SITES)[site], a = frame && ids && frame.holes[ids.al], b = frame && ids && frame.holes[ids.am];
  return a && b ? { al: a.p, am: b.p, n: a.n, ids } : null;
}
/** A figure-of-4 hole counts only near its place: straight below its upper hole (LOW below AL; swap: LOW-AM below AM) by the
 *  knee's AL–AM spacing (v4.3 true size 45 mm; belowM = the spacing at the knee size in use), within 25 mm. */
export const LOW_BELOW_M = 0.045, LOW_TOL_M = 0.025;
export function lowOK(frame, belowM = LOW_BELOW_M, swap = false) {
  const L = frame && frame.holes[swap ? 'lam' : 'low'], A = frame && frame.holes[swap ? 'am' : 'al'];
  return !!(L && A && dist(L.p, sub(A.p, [0, belowM, 0])) <= LOW_TOL_M);
}
/** The site a knee position uses: extension / valgus (knee-tears: and PM horn) on TOP + TOP-AM when both are cut, figure-of-4 on its LOW hole when
 *  that is in its place, everything else on AL + AM. */
export function siteFor(id, frame, belowM = LOW_BELOW_M, swap = false) {
  if (!frame) return 'front';
  if ((id === 'ext' || id === 'valgus' || id === 'pmh') && frame.holes.top && frame.holes.tam) return 'top';   // knee-tears: + PM horn
  if (id === 'fig4' && lowOK(frame, belowM, swap)) return 'low';
  return 'front';
}
/** v turned about the unit axis k by a radians (Rodrigues). */
function turnAbout(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a), kv = cross(k, v), d = dot(k, v) * (1 - c);
  return [0, 1, 2].map(i => v[i] * c + kv[i] * s + k[i] * d);
}

/**
 * Where the knee (scan frame) sits in the room (v4.0). opt = { side: 'right' | 'left', flexDeg: flexion now (0–90, default
 * 90), turn: figure-of-4 turn now (0..1) }.
 * front / low sites = a LEG HOLDER: the femur stays level, pointing into the box. At 90° the tibia hangs (proximal up, front
 * of the knee toward the user); with less flexion the tibia comes up toward the user, so at 0° the knee lies flat on its
 * back (supine: patella up, foot toward the user). Figure-of-4 (turn 1) then turns the knee 90° about the femur so the
 * MEDIAL side is up (lateral side down), whatever the LOW hole's place.
 * top site: front of the knee up (out of TOP), medial = the knee's AL-portal hole -> AM-portal hole.
 * v4.4: one box serves both knee sides: when the knee's lateral side is on the AM hole's side (swapOf) its portals use the
 * mirrored holes (SITES_SWAP), so a left knee in a box named for a right knee has its AL portal on the AM hole.
 * The AL portal sits EXACTLY on its hole (the scope's hole); the AM portal lies toward the AM hole. The knee is never
 * stretched (v4.2: one uniform size, js/kneescale.js), so when the box holes are not spaced like its portals the AM portal
 * misses its hole (errMM.am, warning above 10 mm). portalsMM = the portals in the pose NOW (js/knee.js portalsNow).
 * A LEFT knee is drawn mirrored (R has det −1). Returns { R (9, row-major), t (3), errMM: {al, am}, swap,
 * text, warn, portals (room), scan: { al, am } (portal points, scan frame), site, ids, side, turned }.
 */
export function kneePlacement(frame, tib, portalsMM = PORTAL_DEFAULT_MM, site = 'front', opt = {}) {
  if (!frame || !tib) return null;
  const left = opt.side === 'left', up = [0, 1, 0], swap = swapOf(frame, opt.side);
  const pr = sitePair(frame, site, swap);
  if (!pr) return null;
  const flex = Number.isFinite(opt.flexDeg) ? Math.min(90, Math.max(0, opt.flexDeg)) : 90;
  const turn = site === 'top' || !Number.isFinite(opt.turn) ? 0 : Math.min(1, Math.max(0, opt.turn));
  let M, P, A;                                               // room directions of the knee's medial, proximal, anterior
  if (site === 'top') {
    A = unit(mul(pr.n, -1));                                 // front of the knee out of the top (up)
    const v = sub(pr.am, pr.al);
    M = unit(sub(v, mul(A, dot(v, A))));                     // medial: AL-portal hole -> AM-portal hole, across the top
    if (len(M) < 0.5) M = unit(cross(up, A));
    P = left ? cross(M, A) : cross(A, M);                    // right knee: medial × proximal = anterior
  } else {
    const n = unit([frame.holes.al.n[0], 0, frame.holes.al.n[2]]);   // into the box, level
    const toward = mul(n, -1), uR = userRight(frame);
    const M0 = left ? mul(uR, -1) : uR;                      // right knee: medial = your right (left knee: your left)
    const tilt = (90 - flex) * Math.PI / 180, k1 = unit(cross(toward, up));   // front of the knee: toward you (90°) -> up (0°)
    const fig = turn * Math.PI / 2, k2 = unit(cross(M0, up));                 // figure-of-4: medial -> up, about the femur
    const R2 = v => turnAbout(turnAbout(v, k1, tilt), k2, fig);
    M = R2(M0); P = R2(up); A = R2(toward);
  }
  // R = [M P A] · [e2 u e1]ᵀ (scan -> room), row-major
  const Rm = [M, P, A], Sm = [tib.e2, tib.u, tib.e1], R = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) R.push(Rm[0][r] * Sm[0][c] + Rm[1][r] * Sm[1][c] + Rm[2][r] * Sm[2][c]);
  const ap = m => [R[0] * m[0] + R[1] * m[1] + R[2] * m[2], R[3] * m[0] + R[4] * m[1] + R[5] * m[2], R[6] * m[0] + R[7] * m[1] + R[8] * m[2]];
  const pal = tibPoint(tib, portalsMM.al), pam = tibPoint(tib, portalsMM.am);
  const t = sub(pr.al, ap(pal));                             // the AL portal exactly on its hole
  const al = add(ap(pal), t), am = add(ap(pam), t);
  const errMM = { al: dist(al, pr.al) * 1000, am: dist(am, pr.am) * 1000 };
  const hAL = HOLE_NAMES[pr.ids.al], hAM = HOLE_NAMES[pr.ids.am], Side = left ? 'Left' : 'Right';
  const boxMM = dist(pr.al, pr.am) * 1000, kneeMM = dist(pal, pam) * 1000, turned = site === 'front' && turn > 0.01;
  const far = errMM.am > WARN_DIFF_M * 1000, warn = far || turned;
  const lowId = swap ? 'lam' : 'low', named = swap ? ` (holes named for a ${left ? 'right' : 'left'} knee)` : '';
  const text = turned ? `${Side} knee, figure-of-4 (medial side up): AL portal exactly on the ${hAL} hole. No ${HOLE_NAMES[lowId]} hole ${kneeMM.toFixed(0)} mm straight below ${hAL} for the AM portal: see the Pos page.`
    : `${Side} knee: AL portal exactly on the ${hAL} hole, AM portal ${errMM.am.toFixed(1)} mm from the ${hAM} hole${named}` +
      (!far ? '.' : `. WARNING: your ${hAL} and ${hAM} holes are ${boxMM.toFixed(0)} mm apart, this knee's portals ${kneeMM.toFixed(0)} mm (never stretched). ` +
        (site === 'low' ? `Cut the ${hAL} hole ${kneeMM.toFixed(0)} mm straight below ${hAM}.` : `Cut a new ${hAM} hole ${kneeMM.toFixed(0)} mm from ${hAL} for the probe.`));
  return { R, t, errMM, swap, text, warn, portals: { al, am }, scan: { al: pal, am: pam }, site, ids: pr.ids, side: left ? 'left' : 'right', turned };
}

// ---------- v25.0: moving the knee from one hole pair to another (1 s animation) ----------
/** Row-major rotation matrix -> unit quaternion [x, y, z, w]. */
export function quatOf(R) {
  const [a, b, c, d, e, f, g, h, i] = R, tr = a + e + i;
  let q;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); q = [(h - f) * s, (c - g) * s, (d - b) * s, 0.25 / s]; }
  else if (a > e && a > i) { const s = 2 * Math.sqrt(1 + a - e - i); q = [0.25 * s, (b + d) / s, (c + g) / s, (h - f) / s]; }
  else if (e > i) { const s = 2 * Math.sqrt(1 + e - a - i); q = [(b + d) / s, 0.25 * s, (f + h) / s, (c - g) / s]; }
  else { const s = 2 * Math.sqrt(1 + i - a - e); q = [(c + g) / s, (f + h) / s, 0.25 * s, (d - b) / s]; }
  const l = Math.hypot(...q); return q.map(v => v / l);
}
/** Unit quaternion -> row-major rotation matrix. */
export function matOf([x, y, z, w]) {
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
}
/** Row-major 3×3 determinant (−1 = mirrored left knee). */
const det9 = R => R[0] * (R[4] * R[8] - R[5] * R[7]) - R[1] * (R[3] * R[8] - R[5] * R[6]) + R[2] * (R[3] * R[7] - R[4] * R[6]);
/** R · diag(−1, 1, 1): turns a mirrored R into a rotation and back. */
const flipX = R => R.map((v, i) => (i % 3 === 0 ? -v : v));
/** Shortest-way blend of two unit quaternions, k = 0..1. */
export function slerp(a, b, k) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) { b = b.map(v => -v); d = -d; }
  if (d > 0.9995) { const q = a.map((v, i) => v + (b[i] - v) * k), l = Math.hypot(...q); return q.map(v => v / l); }
  const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - k) * th) / s, wb = Math.sin(k * th) / s;
  return a.map((v, i) => v * wa + b[i] * wb);
}
/**
 * Placement part way (k = 0..1) from a to b: the knee turns about its portal midpoint while that midpoint slides straight
 * from its place in a to its place in b (so it does not swing wide through the room). Returns b's fields with R, t, portals.
 */
export function blendPlacement(a, b, k) {
  if (!a || !b || k >= 1) return b;
  if (k <= 0) return { ...b, R: a.R, t: a.t, portals: a.portals };
  const da = det9(a.R), db = det9(b.R);
  if (da * db < 0) return b;                                 // knee side changed: no blend
  const f = db < 0 ? flipX : R => R;                         // left knee (mirror): blend R · diag(−1, 1, 1), a rotation
  const R = f(matOf(slerp(quatOf(f(a.R)), quatOf(f(b.R)), k)));
  const ap = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
  const mS = mul(add(b.scan.al, b.scan.am), 0.5);
  const ca = add(ap(a.R, mS), a.t), cb = add(ap(b.R, mS), b.t), c = add(ca, mul(sub(cb, ca), k));
  const t = sub(c, ap(R, mS));
  return { ...b, R, t, portals: { al: add(ap(R, b.scan.al), t), am: add(ap(R, b.scan.am), t) }, moving: true };
}

/** Room direction -> words seen by the user at the front ('toward you', 'away from you', 'to your right', 'to your left', 'up', 'down'). */
export function dirWords(frame, v) {
  const away = dot(v, frame.holes.al.n), right = dot(v, userRight(frame)), up = v[1];
  const m = Math.max(Math.abs(away), Math.abs(right), Math.abs(up));
  if (m === Math.abs(up)) return up > 0 ? 'up' : 'down';
  if (m === Math.abs(away)) return away > 0 ? 'away from you' : 'toward you';
  return right > 0 ? 'to your right' : 'to your left';
}

// ---------- Step 4: contact. Nothing real is inside the box, so the DRAWN instruments stop on the virtual knee ----------
// An instrument in a hole can only slide along the line hole -> tip (the hole is its fulcrum). Its drawn tip stops where
// that line meets bone or cartilage (scope: also the menisci; probe: a meniscus may be pressed in a little, so dents and
// lifts still work). The hand can go further: PUSH = how far the hand's tip is past the stop. With no force feedback in a
// box, the push stands for the force: the red picture edge and the "cartilage hit" grow from it.
export const STOP = {
  scopeGapM: 0.0005,  // scope lens stays 0.5 mm off the surface (the same gap as the scope stop rule, js/scope.js)
  probeR: 0.0007,     // probe hook leg + round tip radius (as js/contactmath.js)
  onM: 0.0005,        // a contact starts when the hand is 0.5 mm past the stop...
  offM: 0.0005,       // ...and ends when the hand's tip is 0.5 mm back in front of the surface (no on/off buzz from tremor)
  epsM: 0.00005,      // clearance below 0.05 mm = touching
  maxIter: 80,        // steps per frame (along a surface at a very flat angle it converges slowly: then it counts as stopped)
  buzzFromM: 0.001,   // resistance buzz while the hand is more than 1 mm past the stop
};

// Meniscus give (probe only): the meniscus is hard until the probe stops on it; then it is ENGAGED: the touching probe point
// may go `give` metres further in along the surface normal at the touch (n, out of the meniscus), measured from where it
// touched (E), whatever the meniscus thickness (a thin free edge cannot be passed through). Released when that point is back
// 0.3 mm out of the touch plane or 15 mm away (as js/dentmath.js, which draws the dent / lift).
export const MEN = { releaseM: 0.0003, farM: 0.015 };

const at = (hole, d, q, D) => [hole[0] + d[0] * D + q.o[0], hole[1] + d[1] * D + q.o[1], hole[2] + d[2] * D + q.o[2]];

/** Clearance terms of point i at depth D: { h (bone etc.), m (meniscus; Infinity when it does not count) }. */
function terms(pts, i, hole, d, hard, men, eng, D) {
  const q = pts[i], p = at(hole, d, q, D), h = hard(p[0], p[1], p[2]) - q.r;
  if (!q.men || (eng && i !== eng.k)) return { p, h, m: Infinity };     // engaged: the other hook points sink with the dent
  if (eng) return { p, h, m: eng.give + dot(sub(p, eng.E), eng.n) };     // engaged point: at most `give` in from the touch
  return { p, h, m: men(p[0], p[1], p[2]) - q.r };
}

/**
 * Clearance (m) of an instrument moved to depth D along the rod line. hole, d (unit) = the line, scan frame.
 * pts = [{ o: offset from the line point (scan frame), r: radius (m), men: the menisci stop it too }].
 * hard, men = signed distance functions (bone + cartilage + patella; menisci). eng = meniscus give state or null.
 */
export function clearance(pts, hole, d, hard, men, eng = null) {
  return D => {
    let c = Infinity;
    for (let i = 0; i < pts.length; i++) { const t = terms(pts, i, hole, d, hard, men, eng, D); c = Math.min(c, t.h, t.m); }
    return c;
  };
}

/** The instrument point nearest a surface at depth D: { i, p (scan frame), field 'hard' | 'men', c (clearance m) }. */
export function nearestPart(pts, hole, d, hard, men, D, eng = null) {
  let best = { i: 0, p: null, field: 'hard', c: Infinity };
  for (let i = 0; i < pts.length; i++) {
    const t = terms(pts, i, hole, d, hard, men, eng, D);
    if (t.h < best.c) best = { i, p: t.p, field: 'hard', c: t.h };
    if (t.m < best.c) best = { i, p: t.p, field: 'men', c: t.m };
  }
  return best;
}

/**
 * Depth stop with the meniscus give (probe). Like stopDepth, plus: engage when stopped on a meniscus (give > 0), release
 * when backed out. normal(p) = unit normal of the meniscus at p (out of it). Returns { r (stopDepth result), eng }.
 */
export function giveStop(pts, hole, d, hard, men, prevD, want, give, eng, normal) {
  let r = stopDepth(clearance(pts, hole, d, hard, men, eng), prevD, want);
  if (eng) {
    const v = sub(at(hole, d, pts[eng.k], r.D), eng.E);
    if (give <= 0 || dot(v, eng.n) > MEN.releaseM || len(v) > MEN.farM) { eng = null; r = stopDepth(clearance(pts, hole, d, hard, men), r.D, want); }
  }
  if (!eng && give > 0 && r.stopped) {
    const nb = nearestPart(pts, hole, d, hard, men, r.D);
    if (nb.field === 'men' && nb.c < 4 * STOP.epsM) {
      eng = { k: nb.i, E: nb.p, n: normal(nb.p), give };
      r = stopDepth(clearance(pts, hole, d, hard, men, eng), r.D, want);
    }
  }
  if (eng) eng.give = give;
  return { r, eng };
}

/**
 * Depth stop along the rod line. clear(D) = clearance at depth D (≥ 0 = free; changes at most 1 m per m of D).
 * prevD = the drawn depth last frame (null when the instrument has just entered the hole: start at the hole);
 * want = the hand's depth. 1. A turn of the rod (or the knee moving) put it into something: slide back along the shaft.
 * 2. Go on toward the hand's depth; stop at the first contact. Returns { D, push, stopped, clear } (metres).
 */
export function stopDepth(clear, prevD, want) {
  want = Math.max(0, want);
  let D = prevD === null || prevD === undefined ? 0 : Math.min(prevD, want), c = clear(D), i = 0;
  while (c < 0 && D > 0 && i++ < STOP.maxIter) { D = Math.max(0, D - Math.max(-c, STOP.epsM)); c = clear(D); }
  let stopped = false;
  i = 0;
  while (D < want) {
    if (c < STOP.epsM || i++ >= STOP.maxIter) { stopped = true; break; }
    D = Math.min(want, D + c);       // never further than the clearance: no point can pass a surface
    c = clear(D);
  }
  return { D, push: stopped ? want - D : 0, stopped, clear: c };
}

/**
 * Contact and pushes of ONE instrument. update(s, hitM): s = stopDepth() result + { tissue }, or null (not in a hole).
 * A contact starts when the hand is STOP.onM past the stop and ends when its tip is STOP.offM back in front of the surface.
 * A HIT = the push reaches hitM during a contact (once; again only after the push went below hitM / 2), counted per tissue.
 * Returns the new events: [{ kind: 'start' | 'hit' | 'end', tissue }].
 */
export class PushTracker {
  constructor() { this.reset(); }
  reset() { this.hits = { cartilage: 0, bone: 0, meniscus: 0 }; this.maxPushM = 0; this.on = false; this.tissue = ''; this.armed = true; this.push = 0; }
  update(s, hitM) {
    const ev = [];
    const end = () => { if (this.on) ev.push({ kind: 'end', tissue: this.tissue }); this.on = false; this.armed = true; this.push = 0; return ev; };
    if (!s) return end();
    this.push = s.push;
    if (!this.on && s.push >= STOP.onM) { this.on = true; this.armed = true; this.tissue = s.tissue || ''; ev.push({ kind: 'start', tissue: this.tissue }); }
    else if (this.on && !s.stopped && s.clear > STOP.offM) return end();
    if (!this.on) return ev;
    if (s.stopped && s.tissue) this.tissue = s.tissue;        // slid onto another tissue
    this.maxPushM = Math.max(this.maxPushM, s.push);
    if (this.armed && s.push >= hitM) {
      this.armed = false;
      if (this.tissue in this.hits) this.hits[this.tissue]++;
      ev.push({ kind: 'hit', tissue: this.tissue });
    } else if (!this.armed && s.push < hitM / 2) this.armed = true;
    return ev;
  }
  /** Red picture edge, 0..1: 0 = no contact; 0.3 touching; 1 at the hit limit. */
  red(hitM) { return this.on ? 0.3 + 0.7 * Math.min(1, this.push / Math.max(hitM, 1e-4)) : 0; }
  /** Resistance buzz strength while pushing (0 = none): 0.1 at buzzFromM … 0.5 at the hit limit. */
  buzz(hitM) {
    if (!this.on || this.push <= STOP.buzzFromM) return 0;
    return 0.1 + 0.4 * Math.min(1, (this.push - STOP.buzzFromM) / Math.max(hitM - STOP.buzzFromM, 1e-4));
  }
}

/** Haptic pulse for a box contact event: [intensity 0..1, ms], or null. Cartilage hits strongest (tissue damage). */
export function pushPulse(e) {
  if (e.kind === 'hit') return { cartilage: [1, 90], bone: [0.8, 60], meniscus: [0.6, 50] }[e.tissue] || [0.8, 60];
  if (e.kind === 'start') return { bone: [0.55, 30], cartilage: [0.35, 25], meniscus: [0.2, 15] }[e.tissue] || [0.4, 25];
  return null;
}

