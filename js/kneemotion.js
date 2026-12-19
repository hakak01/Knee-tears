// Kn33-box phase 2b: knee motion from oks003's own robot data (plain JS, no three.js: Node tests import it).
// models/knee/motion.json (tools/motion/oksmotion.py): one row every 5° of bone flexion 0–90°, each = the femur pose
// (as built -> posed, knee frame, metres; quaternion q [x,y,z,w] + translation t) with both compartments just touching,
// the medial / lateral contact centres (cM, cL), tibial rotation and valgus (Grood-Suntay, relative to 0°), and the
// valgus / varus laxity at 0/30/60/90° (robot laxity test limits). Any angle in between = blend of the two nearest rows.

const DEG = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const lerp3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** Spherical blend of two unit quaternions [x,y,z,w] (shortest way). */
export function slerp(a, b, k) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1;
  if (d < 0) { d = -d; s = -1; }
  let ka = 1 - k, kb = k;
  if (d < 0.9995) { const th = Math.acos(d), sn = Math.sin(th); ka = Math.sin((1 - k) * th) / sn; kb = Math.sin(k * th) / sn; }
  const q = [0, 1, 2, 3].map(i => ka * a[i] + kb * s * b[i]), l = Math.hypot(...q);
  return q.map(x => x / l);
}

/** Column-major 4×4 from quaternion [x,y,z,w] + translation. */
export function qt4(q, t) {
  const [x, y, z, w] = q;
  return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    t[0], t[1], t[2], 1];
}

/** The two rows around flexion f (degrees) and the blend k between them. */
function around(rows, f) {
  const lo = rows[0].flex, hi = rows[rows.length - 1].flex, x = clamp(f, lo, hi);
  let i = 0;
  while (i < rows.length - 2 && rows[i + 1].flex < x) i++;
  const a = rows[i], b = rows[i + 1];
  return { a, b, k: (x - a.flex) / (b.flex - a.flex) };
}

/** Femur pose at flexion f (degrees, 0–90): { F (column-major 4×4), cM, cL (contact centres, knee frame m), rotDeg, valgusDeg }. */
export function motionAt(motion, f) {
  const { a, b, k } = around(motion.rows, f);
  return { F: qt4(slerp(a.q, b.q, k), lerp3(a.t, b.t, k)), cM: lerp3(a.cM, b.cM, k), cL: lerp3(a.cL, b.cL, k),
    rotDeg: lerp(a.rotDeg, b.rotDeg, k), valgusDeg: lerp(a.valgusDeg, b.valgusDeg, k), flex: lerp(a.flex, b.flex, k) };
}

/** Valgus / varus laxity (degrees) at flexion f, straight between the measured angles (0/30/60/90°). */
export function laxityAt(motion, f) {
  const L = motion.laxity, n = L.flex.length, x = clamp(f, L.flex[0], L.flex[n - 1]);
  let i = 0;
  while (i < n - 2 && L.flex[i + 1] < x) i++;
  const k = (x - L.flex[i]) / (L.flex[i + 1] - L.flex[i]);
  return { valgus: lerp(L.valgusDeg[i], L.valgusDeg[i + 1], k), varus: lerp(L.varusDeg[i], L.varusDeg[i + 1], k) };
}

/** Turn about the line through p along d by ang (radians), column-major 4×4 (Rodrigues). */
export function turnAbout(p, d, ang) {
  const l = Math.hypot(...d), [x, y, z] = d.map(v => v / l), c = Math.cos(ang), s = Math.sin(ang), C = 1 - c;
  const R = [c + x * x * C, y * x * C + z * s, z * x * C - y * s, x * y * C - z * s, c + y * y * C, z * y * C + x * s,
    x * z * C + y * s, y * z * C - x * s, c + z * z * C];
  const t = [p[0] - (R[0] * p[0] + R[3] * p[1] + R[6] * p[2]), p[1] - (R[1] * p[0] + R[4] * p[1] + R[7] * p[2]), p[2] - (R[2] * p[0] + R[5] * p[1] + R[8] * p[2])];
  return [R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, t[0], t[1], t[2], 1];
}

/** Column-major 4×4 product A·B. */
export function mul4(A, B) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[4 * c + r] = A[r] * B[4 * c] + A[4 + r] * B[4 * c + 1] + A[8 + r] * B[4 * c + 2] + A[12 + r] * B[4 * c + 3];
  return o;
}

/**
 * Femur pose at flexion f with a valgus / varus stress: stress +1 = the full valgus laxity (medial opens: the femur turns
 * about the front-back axis through the LATERAL contact), −1 = the full varus laxity (lateral opens, pivot = medial
 * contact); in between = that part of it. Returns motionAt(...) plus laxDeg (+ valgus, − varus).
 * knee-tears: erDeg = tibial external rotation (degrees) before the stress, extraMM = extra medial opening (MCL pie-crusting);
 * both 0 = exactly as before. Also returns erDeg.
 */
export function stressedAt(motion, f, stress = 0, erDeg = 0, extraMM = 0) {
  const r = motionAt(motion, f), L = laxityAt(motion, f), s = clamp(stress, -1, 1);
  // knee-tears PM horn position: first the tibia turns OUT by erDeg (external rotation) about its long axis (+y) through the
  // middle of the two contact centres = the femur turns IN on the tibia. The lateral contact turns with the femur.
  let F = r.F, cL = r.cL;
  if (erDeg) {
    const E = turnAbout([(r.cM[0] + r.cL[0]) / 2, 0, (r.cM[2] + r.cL[2]) / 2], [0, 1, 0], erDeg * DEG);
    F = mul4(E, F);
    cL = [0, 1, 2].map(i => E[i] * r.cL[0] + E[4 + i] * r.cL[1] + E[8 + i] * r.cL[2] + E[12 + i]);
  }
  // knee-tears: extraMM (MCL pie-crusting) = this much more medial opening at full valgus stress (an extra turn about the
  // lateral contact that lifts the medial contact centre by extraMM)
  const extra = extraMM > 0 ? Math.atan(extraMM / 1000 / Math.abs(r.cM[0] - r.cL[0])) / DEG : 0;
  const deg = s >= 0 ? s * (L.valgus + extra) : s * L.varus;   // + valgus: the medial side of the femur rises (turn +z)
  if (Math.abs(deg) < 1e-6) return { ...r, F, laxDeg: 0, erDeg };
  const T = turnAbout(deg > 0 ? cL : r.cM, [0, 0, 1], deg * DEG);
  return { ...r, F: mul4(T, F), laxDeg: deg, erDeg };
}
