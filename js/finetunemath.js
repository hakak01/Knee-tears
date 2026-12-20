// knee-tears fine-tune (owner request 20 Dec 2026, like the hip simulator's "Fine-tune tool"): small hand corrections on top
// of a rod calibration, so the virtual scope / probe / needle lies exactly on the real rod. Plain JS (no three.js), Node-tested.
// A rod in its controller's grip frame = tip (m) + axis (unit, controller -> tip). The correction is stored as
//   adjMM  [x, y, z] = tip shift in the grip frame (mm)
//   adjDeg [tilt, turn] = the axis turned about the tip: tilt toward u, turn toward r (basis of the calibrated axis d0, below).
// The same correction is used by the scope (settings.calib) and the left rod (settings.probe: probe, IO cannula, OI needle,
// grasper: one real rod). A new tip calibration zeroes adjMM, a new direction calibration zeroes adjDeg.

const DEG = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const norm = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const n = norm(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const perp = (v, d) => sub(v, mul(d, dot(v, d)));   // v without its part along unit d

/** Step sizes: fine 1 mm / 0.5°, coarse 5 mm / 2° (as the hip simulator). Limits keep a bad drag from running away. */
export const STEP = { mm: 1, deg: 0.5, coarseMM: 5, coarseDeg: 2 };
export const LIMIT = { mm: 50, deg: 45 };
/** The rows of the Fine-tune page. along = tip further out (+) / back; up, right = as seen from the head now;
 *  endUp, endRight = the hand end of the rod moves up / right (+), the rod turns about its tip. */
export const ROWS = ['along', 'up', 'right', 'endUp', 'endRight'];

/** Right / up unit vectors at right angles to the calibrated axis d0 (grip frame: +y up, -z forward). */
export function basis(d0) {
  const d = unit(d0);
  let r = cross(d, [0, 1, 0]);
  if (norm(r) < 1e-3) r = perp([1, 0, 0], d);
  r = unit(r);
  return { d, r, u: cross(r, d) };
}

/** The calibrated axis d0 turned by adjDeg [tilt, turn] (degrees). */
export function adjAxis(d0, adjDeg = [0, 0]) {
  const { d, r, u } = basis(d0), t = (adjDeg[0] || 0) * DEG, b = (adjDeg[1] || 0) * DEG;
  return unit(add(mul(add(mul(d, Math.cos(t)), mul(u, Math.sin(t))), Math.cos(b)), mul(r, Math.sin(b))));
}

/** Calibrated tip0 (m) + axis d0, with the fine-tune applied -> { tip, axis } (grip frame). */
export function applyAdj(tip0, d0, adjMM = [0, 0, 0], adjDeg = [0, 0]) {
  return { tip: tip0.map((x, i) => x + (adjMM[i] || 0) / 1000), axis: adjAxis(d0, adjDeg) };
}

/** Back from a wanted rod pose (tip, axis; grip frame) to { adjMM, adjDeg } on top of tip0 / d0 (clamped, rounded). */
export function adjFrom(tip0, d0, tip, axis) {
  let mm = sub(tip, tip0).map(x => x * 1000);
  const n = norm(mm);
  if (n > LIMIT.mm) mm = mul(mm, LIMIT.mm / n);
  const { d, r, u } = basis(d0), v = unit(axis);
  const clamp = x => Math.max(-LIMIT.deg, Math.min(LIMIT.deg, x));
  const tilt = clamp(Math.atan2(dot(v, u), dot(v, d)) / DEG), turn = clamp(Math.asin(Math.max(-1, Math.min(1, dot(v, r)))) / DEG);
  const r2 = x => Math.round(x * 100) / 100 + 0;   // + 0: no -0
  return { adjMM: mm.map(r2), adjDeg: [r2(tilt), r2(turn)] };
}

/** How far the fine-tune moved the rod: tip shift (mm) and axis turn (degrees). */
export function adjSize(adjMM = [0, 0, 0], adjDeg = [0, 0]) {
  const a = adjAxis([0, 0, -1], adjDeg);
  return { mm: norm(adjMM), deg: Math.acos(Math.max(-1, Math.min(1, -a[2]))) / DEG };
}

/**
 * One step of a row. tip / axis = the rod now (grip frame, m / unit); sign +1 / -1; view = { up, right } = the head's screen
 * up / right in the grip frame (unit). Returns { tip, axis, ok } (ok false: the rod points along that screen direction,
 * so the hand end cannot go that way: nothing changed).
 */
export function stepPose(tip, axis, row, sign, coarse, view) {
  const mm = (coarse ? STEP.coarseMM : STEP.mm) * sign / 1000, a = (coarse ? STEP.coarseDeg : STEP.deg) * sign * DEG;
  const d = unit(axis);
  if (row === 'along') return { tip: add(tip, mul(d, mm)), axis: d, ok: true };
  if (row === 'up' || row === 'right') return { tip: add(tip, mul(unit(view[row]), mm)), axis: d, ok: true };
  if (row === 'endUp' || row === 'endRight') {
    const p = perp(view[row === 'endUp' ? 'up' : 'right'], d);
    if (norm(p) < 0.2) return { tip: [...tip], axis: d, ok: false };
    // the hand end (tip - L·axis) moves along +p: the axis turns toward -p, about the tip
    return { tip: [...tip], axis: unit(sub(mul(d, Math.cos(a)), mul(unit(p), Math.sin(a)))), ok: true };
  }
  return { tip: [...tip], axis: d, ok: false };
}
