// knee-tears pull-out (owner request 20 Dec 2026): the maths of taking the knee (or only its tibia part) out of the box with
// a controller, holding it in the air, zooming it with both hands and putting it back. Node-tested (tests/pull.test.mjs).
// Plain arrays, no three.js: 4×4 matrices are column-major (as THREE.Matrix4.elements), quaternions [x, y, z, w].
// A knee placement M = knee frame -> room: a turn, a move and ONE size (zoom; 1 = true size; never a mirror here).
// - Hold with one hand: M = H · off, off = H0⁻¹ · M0 (H = the hand's grip pose at the grab), so the knee turns with the hand.
// - Both hands: the knee follows the middle of the hands, turns as the line between them turns, and grows / shrinks as they
//   move apart / together (zoom PULL.zoomMin .. PULL.zoomMax of the true size).
// - Let go within PULL.homeM of its place in the box: it glides home (PULL.glideS) to its exact place and true size.

export const PULL = {
  homeM: 0.10,        // let go with the knee centre this close to its place in the box: it goes home
  glideS: 0.4,        // ...in this time (s)
  zoomMin: 0.5, zoomMax: 5,
  iconR: 0.014,       // the handle ball (m)
  hitR: 0.035,        // the laser takes the handle within this radius (m)
  iconOverTopM: 0.03, // at home: the handle is at least this far above the top of the box (handle move, owner 20 Dec 2026)
  alToTopM: 0.081,    // the AL hole lies this far below the inside top of the small box (docs/box_template.json alFromTopMM)
  touchR: 0.06,       // handle move (owner 20 Dec 2026): a grip squeezed with the controller this close to the handle takes it (no laser)
  grabR: 0.09,        // second hand: its laser or its controller within this distance (× zoom) of the knee centre takes it
};
// Owner: the TIBIA PART = tibia + fibula, both menisci (with the tear), both tibial cartilages, ACL, PCL, MCL, LCL and the
// danger structures (nerves / vessels, js/danger.js). The femur, patella, their cartilages, the patellar tendon and the
// quadriceps tendon stay in the box (FEMUR_SIDE). The skin hides while the tibia part is away.
export const TIBIA_PART = ['tibia', 'fibula', 'tibial_cartilage_m', 'tibial_cartilage_l', 'meniscus_m', 'meniscus_l', 'acl', 'pcl', 'mcl', 'lcl'];
export const FEMUR_SIDE = ['femur', 'femoral_cartilage', 'patella', 'patellar_cartilage', 'patellar_tendon', 'quadriceps_tendon'];
export const PULL_PARTS = ['knee', 'tibia'];
export const PULL_NAME = { knee: 'whole knee', tibia: 'tibia part' };

// ---------- small vector / quaternion / matrix helpers ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
export const dist3 = (a, b) => len(sub(a, b));

/** Quaternion of the shortest turn from direction a to direction b (any length). */
export function qFromTo(a, b) {
  const u = mul(a, 1 / (len(a) || 1)), v = mul(b, 1 / (len(b) || 1)), c = dot(u, v);
  if (c < -0.999999) {                              // opposite: half a turn about any axis square to a
    let ax = cross([1, 0, 0], u); if (len(ax) < 1e-6) ax = cross([0, 1, 0], u);
    ax = mul(ax, 1 / len(ax));
    return [ax[0], ax[1], ax[2], 0];
  }
  const x = cross(u, v), q = [x[0], x[1], x[2], 1 + c], L = Math.hypot(...q);
  return q.map(k => k / L);
}
export function qMul(a, b) {
  return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
export function qSlerp(a, b, t) {
  let c = dot(a, b) + a[3] * b[3], bb = b;
  if (c < 0) { c = -c; bb = b.map(x => -x); }
  if (c > 0.9995) { const q = a.map((x, i) => x + (bb[i] - x) * t), L = Math.hypot(...q); return q.map(x => x / L); }
  const th = Math.acos(c), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return a.map((x, i) => wa * x + wb * bb[i]);
}
/** Rotation matrix (3×3, column-major) of a unit quaternion. */
function rotOf(q) {
  const [x, y, z, w] = q;
  return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
}
/** Unit quaternion of a rotation matrix (3×3 column-major). */
function quatOf(m) {
  const [m00, m10, m20, m01, m11, m21, m02, m12, m22] = m, tr = m00 + m11 + m22;
  let q;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]; }
  const L = Math.hypot(...q);
  return q.map(x => x / L);
}

/** 4×4 product a · b (column-major). */
export function mul4(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
/** Matrix from move t, turn q, size s (uniform). */
export function compose(t, q, s = 1) {
  const R = rotOf(q);
  return [R[0] * s, R[1] * s, R[2] * s, 0, R[3] * s, R[4] * s, R[5] * s, 0, R[6] * s, R[7] * s, R[8] * s, 0, t[0], t[1], t[2], 1];
}
/** { t, q, s } of a turn + move + uniform size matrix. */
export function decompose(M) {
  const s = Math.hypot(M[0], M[1], M[2]) || 1;
  const R = [M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]].map(x => x / s);
  return { t: [M[12], M[13], M[14]], q: quatOf(R), s };
}
/** Inverse of a turn + move + uniform size matrix. */
export function invSim(M) {
  const { t, q, s } = decompose(M), qi = [-q[0], -q[1], -q[2], q[3]], R = rotOf(qi), k = 1 / s;
  const ti = [-(R[0] * t[0] + R[3] * t[1] + R[6] * t[2]) * k, -(R[1] * t[0] + R[4] * t[1] + R[7] * t[2]) * k, -(R[2] * t[0] + R[5] * t[1] + R[8] * t[2]) * k];
  return compose(ti, qi, k);
}
/** Room point of knee-frame point p under M. */
export function apply(M, p) {
  return [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
}

// ---------- placements: js/boxmath.js kneePlacement { R (row-major 3×3), t } <-> matrices ----------
/** Matrix of a placement { R (row-major 3×3, may hold the zoom), t }. */
export function placeMatrix(place) {
  const R = place.R, t = place.t;
  return [R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, t[0], t[1], t[2], 1];
}
/** Placement { R (row-major, × zoom), t, s (zoom), out: true } of a matrix (js/knee.js apply reads R and t;
 *  js/kneemath.js toKnee divides by s²). */
export function matrixPlace(M) {
  const s = Math.hypot(M[0], M[1], M[2]) || 1;
  return { R: [M[0], M[4], M[8], M[1], M[5], M[9], M[2], M[6], M[10]], t: [M[12], M[13], M[14]], s, out: true };
}

// ---------- holding ----------
/** One hand: the grab offset off = H0⁻¹ · M0 (H0 = the hand's grip pose, rigid). */
export const holdOffset = (H0, M0) => mul4(invSim(H0), M0);
/** ...and the knee now: H · off. */
export const held = (H, off) => mul4(H, off);

/**
 * Both hands (grip points a, b; start a0, b0 with the knee at M0): the knee moves with the middle of the hands, turns as the
 * line a -> b turns, and its size changes by |b − a| / |b0 − a0| (its zoom kept in zoomMin .. zoomMax). Returns the matrix.
 */
export function twoHand(a0, b0, a1, b1, M0, zMin = PULL.zoomMin, zMax = PULL.zoomMax) {
  const v0 = sub(b0, a0), v1 = sub(b1, a1), L0 = len(v0), L1 = len(v1);
  const s0 = decompose(M0).s;
  let k = L0 > 1e-4 ? L1 / L0 : 1;
  k = Math.min(zMax / s0, Math.max(zMin / s0, k));
  const m0 = mul(add(a0, b0), 0.5), m1 = mul(add(a1, b1), 0.5);
  const q = L0 > 1e-4 && L1 > 1e-4 ? qFromTo(v0, v1) : [0, 0, 0, 1];
  const T0 = compose(mul(m0, -1), [0, 0, 0, 1], 1), G = compose(m1, q, k);   // move to the middle, turn + size, move to the new middle
  return mul4(G, mul4(T0, M0));
}

/** Glide from A to B (k 0..1, eased): move + turn + size blended. */
export function blendM(A, B, k) {
  const e = k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k), a = decompose(A), b = decompose(B);
  return compose(a.t.map((x, i) => x + (b.t[i] - x) * e), qSlerp(a.q, b.q, e), a.s + (b.s - a.s) * e);
}

/** Let go here: does the knee go home? (its centre within PULL.homeM of its place in the box) */
export const nearHome = (M, Mhome, r = PULL.homeM) => dist3([M[12], M[13], M[14]], [Mhome[12], Mhome[13], Mhome[14]]) <= r;

/** Zoom of a matrix (1 = true size). */
export const zoomOf = M => Math.hypot(M[0], M[1], M[2]);

// knee-tears handle move (owner request 20 Dec 2026: the handle over the knee blocked the view): the handle sits on the line of
// the femoral shaft, ~3 cm past the top end of the femur scan (femur as built, knee frame mm: shaft centre (−9, 107, 25) at
// its top, (−5, 75, 23) lower down; scan top y 112 mm), so it moves with the knee position (flexion) and stays off the joint.
export const FEMUR_HANDLE_MM = [-11, 140, 27];
/** The handle point in the knee frame (m) with the femur posed by F (column-major 4×4 array, as built -> posed) or as built. */
export function handleKnee(F) {
  const p = FEMUR_HANDLE_MM.map(x => x / 1000);
  return F ? apply(F, p) : p;
}
/** The handle at home (M = the knee's place in the box): on the femoral shaft line, but never lower than PULL.iconOverTopM
 *  above the top of the box (from its AL hole), room y = up, so the hand can reach it outside the box. */
export function iconHome(M, alHole, F) {
  const p = apply(M, handleKnee(F));
  if (alHole) p[1] = Math.max(p[1], alHole[1] + PULL.alToTopM + PULL.iconOverTopM);
  return p;
}
/** ...out of the box: on the femoral shaft line (× zoom: it is part of the knee's frame). */
export const iconOut = (M, F) => apply(M, handleKnee(F));

/** Shortest distance from point p to the ray o + t·d (t ≥ 0, d unit). */
export function rayDist(o, d, p) {
  const v = sub(p, o), t = Math.max(0, dot(v, d));
  return len(sub(v, mul(d, t)));
}

/** Femur side away from home (tibia part out): D = M⁻¹ · Mhome = where the femur-side parts are drawn in the knee frame of
 *  the pulled tibia part (they stay in the box). null when the knee is home. */
export const awayMatrix = (M, Mhome) => mul4(invSim(M), Mhome);
