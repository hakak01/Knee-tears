// knee-tears repair R5: outside-in (OI) maths (plain JS, no three.js; Node-tested by tests/outside.test.mjs).
// SPEC "R5 Outside-in in MR".
//  - WINDOWS: 4 rectangles cut out of the small box (tools/template/oiwindow.mjs -> docs/oiwindow_template.pdf), foam behind,
//    rubber over them: front wall beside AL (lateral anterior horn) and AM (medial anterior horn), right wall at the medial
//    joint line and left wall at the lateral joint line (meniscus bodies; knee at 90° / Valgus). Without a window calibration
//    the app uses the template's places (OI_WINDOWS_MM, box frame); "Window ..." + 4 scope-tip corner touches calibrate one.
//  - The OI NEEDLE is the left rod pushed through a window: a straight spinal needle. Where the rod crosses the window it is
//    held (foam) like a rod in a box hole (js/boxmode.js: the crossing point becomes the 'oi' hole); bone stops the drawn
//    needle as it stops the scope; the meniscus does NOT stop it (it passes through). Its path for the repair engine runs
//    from the tip (in the joint) back out to the window (js/repairmath.js analysePass, as an inside-out pass), so the same
//    crossing checks, capsule / skin exit (= the puncture) and danger distances apply.
//  - SEQUENCE (Menge 2016; SPEC): needle 1 across the tear -> Feed suture (its end appears in the joint) -> rod out (needle 1
//    stays, virtual) -> rod = Grasper, through a portal, trigger near the end = grab -> pull it out through the portal ->
//    needle 1 removed -> needle 2 a few mm away -> Feed loop -> the grasper (carrying the end) puts it through the loop ->
//    Pull loop -> mattress stitch -> Tie over capsule (Menge ties at 90° flexion).
//  - HINTS (Rodeo 2000): lateral meniscus in flexion (common peroneal nerve falls back); posterior part of the medial
//    meniscus near full extension (saphenous nerve). Shown with the distances; never blocks.
import { REPAIR } from './repairmath.js';

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// From tools/template/oiwindow.mjs (box frame mm: origin AL hole, x = AL -> AM, y up, z toward you; n = into the box).
export const OI_WINDOWS_MM = {"fal":{"wall":"front","corners":[[-42,-26,0],[-12,-26,0],[-12,4,0],[-42,4,0]],"n":[0,0,-1]},"fam":{"wall":"front","corners":[[45,-42,0],[75,-42,0],[75,-12,0],[45,-12,0]],"n":[0,0,-1]},"med":{"wall":"right","corners":[[90,-59,-65],[90,-59,-10],[90,1,-10],[90,1,-65]],"n":[-1,0,0]},"lat":{"wall":"left","corners":[[-84,-57,-60],[-84,-57,-10],[-84,3,-10],[-84,3,-60]],"n":[1,0,0]}};
export const WIN_IDS = ['fal', 'fam', 'med', 'lat'];
export const WIN_NAME = { fal: 'Front-AL', fam: 'Front-AM', med: 'Medial', lat: 'Lateral' };
export const WIN_LONG = { fal: 'front wall beside AL (lateral anterior horn)', fam: 'front wall beside AM (medial anterior horn)',
  med: 'right wall, medial joint line (medial body)', lat: 'left wall, lateral joint line (lateral body)' };
export const OI = {
  pastM: 0.008,      // the rod tip must be this far past the window plane to be "in" it (as a box hole: PAST_WALL_M)
  marginM: 0.006,    // ...and cross the plane within the window + this (tracking error, rubber edge)
  needleR: 0.00065,  // 18 G spinal needle (1.27 mm across)
  freeMM: 0.4,       // Feed: the needle tip must be this far out of the meniscus (in the joint)
  grabMM: 5,         // grasper trigger within this of the suture end = grab
  loopMM: 5,         // ...within this of the loop centre = the end goes through the loop
  loopR: 0.0025,     // the wire loop's radius (5 mm across)
  tailMM: 8,         // the suture end hangs this far from the needle tip
  aimMM: [3, 5],     // needle 2: 3-5 mm from needle 1 along the tear (stitch spacing aim, js/repairmath.js REPAIR.aimMM)
  corner: { maxOffMM: 4, minMM: 15, maxMM: 120, diagMM: 12 },   // window calibration checks
};

// ---------- windows ----------
/** A rectangle from 4 corners (any frame, metres; in order round it): { c, u, v, n, w, h } (u along 0->1, v along 0->3,
 *  n = u x v turned to point like `inward` if given). */
export function rectOf(C, inward = null) {
  const c = mul(C.reduce((s, p) => add(s, p), [0, 0, 0]), 0.25);
  let u = nrm(add(sub(C[1], C[0]), sub(C[2], C[3]))), v = add(sub(C[3], C[0]), sub(C[2], C[1]));
  v = nrm(sub(v, mul(u, dot(v, u))));
  let n = nrm(crs(u, v));
  if (inward && dot(n, inward) < 0) n = mul(n, -1);
  const w = (len(sub(C[1], C[0])) + len(sub(C[2], C[3]))) / 2, h = (len(sub(C[3], C[0])) + len(sub(C[2], C[1]))) / 2;
  return { c, u, v, n, w, h };
}
/** The template window id in the box frame (metres). */
export function defaultWindow(id) {
  const W = OI_WINDOWS_MM[id];
  return { id, ...rectOf(W.corners.map(p => mul(p, 0.001)), W.n), corners: W.corners.map(p => mul(p, 0.001)), cal: false };
}
/**
 * 4 touched corners (box frame, metres) -> { ok, win, text }. Checks: each corner within maxOffMM of the corners' plane,
 * sides minMM..maxMM, the two diagonals within diagMM (a rectangle). The touches may start at any corner and go either way.
 */
export function windowFromTouches(id, C) {
  const K = OI.corner, W = OI_WINDOWS_MM[id];
  if (!C || C.length !== 4) return { ok: false, text: 'Need 4 corners.' };
  const r = rectOf(C, W.n), off = Math.max(...C.map(p => Math.abs(dot(sub(p, r.c), r.n)))) * 1000;
  const sides = [0, 1, 2, 3].map(i => len(sub(C[(i + 1) % 4], C[i])) * 1000), d1 = len(sub(C[2], C[0])) * 1000, d2 = len(sub(C[3], C[1])) * 1000;
  if (off > K.maxOffMM) return { ok: false, text: `The 4 corners are not flat (${off.toFixed(1)} mm off): touch them again, in order round the window.` };
  if (Math.min(...sides) < K.minMM || Math.max(...sides) > K.maxMM) return { ok: false, text: `Sides ${sides.map(x => x.toFixed(0)).join(' / ')} mm: touch the 4 corners in order round the window.` };
  const turn = [0, 1, 2, 3].map(i => dot(crs(sub(C[(i + 1) % 4], C[i]), sub(C[(i + 2) % 4], C[(i + 1) % 4])), W.n));   // convex, not crossed
  if (!(turn.every(x => x > 0) || turn.every(x => x < 0))) return { ok: false, text: 'The corners were not touched in order round the window (crossed): touch them again, in order.' };
  if (Math.abs(d1 - d2) > K.diagMM) return { ok: false, text: `Not a rectangle (diagonals ${d1.toFixed(0)} / ${d2.toFixed(0)} mm): touch the corners in order round the window.` };
  const def = rectOf(W.corners.map(p => mul(p, 0.001)), W.n), moved = len(sub(r.c, def.c)) * 1000;
  return { ok: true, win: { id, ...r, corners: C.map(p => p.slice()), cal: true },
    text: `${WIN_NAME[id]} window saved: ${(r.w * 1000).toFixed(0)} x ${(r.h * 1000).toFixed(0)} mm, ${moved.toFixed(0)} mm from the template place.` };
}
/** A window (box frame) -> the room, with the box frame f (js/boxmath.js boxFrame: origin, x, y, z). */
export function windowToRoom(f, w) {
  const P = b => add(f.origin, add(mul(f.x, b[0]), add(mul(f.y, b[1]), mul(f.z, b[2])))), Dv = b => add(mul(f.x, b[0]), add(mul(f.y, b[1]), mul(f.z, b[2])));
  return { ...w, c: P(w.c), u: Dv(w.u), v: Dv(w.v), n: Dv(w.n), corners: w.corners.map(P) };
}
/**
 * Is the rod (handle H -> tip, room) going through window w (room)? The handle outside (in front of the wall), the tip at
 * least OI.pastM past it, and the crossing point inside the window (+ OI.marginM). Returns the crossing point or null.
 */
export function windowEntry(w, H, tip, past = OI.pastM, margin = OI.marginM) {
  const s0 = dot(sub(H, w.c), w.n), s1 = dot(sub(tip, w.c), w.n);
  if (!(s0 < 0) || s1 < past) return null;
  const X = add(H, mul(sub(tip, H), -s0 / (s1 - s0))), q = sub(X, w.c);
  if (Math.abs(dot(q, w.u)) > w.w / 2 + margin || Math.abs(dot(q, w.v)) > w.h / 2 + margin) return null;
  return X;
}

// ---------- the needle ----------
/** The needle's path for the repair engine: from the tip (in the joint) back out to where it went in (the window point),
 *  so it is read like an inside-out pass: surface where it comes out into the joint, crosses the tear, rim, capsule, skin. */
export const passPath = (tip, entry) => [tip.slice(), entry.slice()];
/** Can the suture / loop be fed now? an = analysePass of passPath (or null), freeMM = the tip's distance out of the meniscus. */
export function feedReady(an, freeMM) {
  if (!an || !an.ok) return { ok: false, why: an && an.why ? an.why : 'the needle has not gone through the meniscus yet' };
  if (!(freeMM >= OI.freeMM)) return { ok: false, why: 'the needle tip is still in the meniscus: push it on into the joint' };
  return { ok: true, why: '' };
}
/** Distance (mm) between the two needles along the tear (an.a = place along the tear, m), or null. */
export const apartMM = (a1, a2) => (a1 && a2 && a1.ok && a2.ok && Number.isFinite(a1.a) && Number.isFinite(a2.a) ? Math.abs(a2.a - a1.a) * 1000 : null);

// ---------- the sequence ----------
export const STEPS = ['needle1', 'grab', 'pullout', 'needle2', 'thread', 'pull'];
export const STEP_TEXT = {
  needle1: 'Needle 1: left rod = OI needle, through a window across the tear into the joint. Then "Feed suture".',
  grab: 'Suture end in the joint. Rod out of the window (needle 1 stays). Left rod = Grasper, in a portal: trigger at the end = grab.',
  pullout: 'Holding the end: pull the grasper out of the portal (the end comes out; needle 1 is then removed).',
  needle2: 'Needle 2: OI needle again, a few mm (3-5) from needle 1 along the tear. Then "Feed loop".',
  thread: 'Loop in the joint. Grasper (it carries the end) in the portal: trigger at the loop = the end goes through it.',
  pull: 'End through the loop: press "Pull loop" (the loop brings the end out by needle 2: a mattress stitch).',
};
/** Rod mode each step wants (the page says so; it never blocks). */
export const STEP_ROD = { needle1: 'oi', grab: 'grasp', pullout: 'grasp', needle2: 'oi', thread: 'grasp', pull: null };
/** Grab / thread test: grasper tip within mm of the point. */
export const within = (a, b, mm) => !!(a && b) && len(sub(a, b)) <= mm * 0.001;

// ---------- hints (Rodeo 2000) ----------
/** Hint for the tear's meniscus / place and the knee flexion now (deg): { text, ok }. men 'm' | 'l', loc 'ant' | 'body' | 'post'. */
export function hint(men, loc, flexDeg) {
  if (men === 'l') return { text: `Lateral meniscus: pass the needles in FLEXION (Rodeo 2000: the common peroneal nerve falls back). Knee now ${Math.round(flexDeg)}°.`, ok: flexDeg >= 60 };
  if (loc === 'post' || loc === 'body') return { text: `Medial ${loc === 'post' ? 'posterior horn' : 'body'}: pass needles NEAR FULL EXTENSION (Rodeo 2000: saphenous nerve). Knee now ${Math.round(flexDeg)}°.`, ok: flexDeg <= 30 };
  return { text: `Medial anterior horn: outside-in suits the anterior horn (Rodeo 2000). Knee now ${Math.round(flexDeg)}°.`, ok: true };
}
export { REPAIR };
