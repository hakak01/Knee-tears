// Kn33-box adapter for the knee positions (plain JS, no three.js: Node tests import it). posemath.js (copied from
// Kn33-arthos) was made for a Sawbones scan lying at ~90° flexion. THIS knee (oks003 MRI) rests in extension (0.7°), so:
// - poseParams: 90° flexion = turn the femur to 90° (not "as scanned"); extension = as scanned (the MRI pose, exact).
// - pickNormals: posemath finds the flexion axis from the femoral cartilage that FACES THE TIBIA (at 90° = the posterior
//   condyles, the flexion facets). In extension those face backwards, so we hand it normals that mark only the outer
//   posterior condyle surface: it then fits its circles there (only used to choose the points; no point is moved).
// - vertexNormals: smooth normals of a mesh (flat arrays), as three.js computeVertexNormals.
// - Phase 2b: with models/knee/motion.json loaded (m.motion, set in js/main.js), solvePose takes the femur from oks003's
//   own robot motion (js/kneemotion.js) at ANY flexion 0–90°, and `open` is a valgus / varus STRESS (+1 = the full valgus
//   laxity, −1 = the full varus laxity of this knee at that flexion). The patella is solved as in posemath (tendon length
//   kept, seated in the trochlea). Without the table: posemath's own maths (flexion about the condyle axis, mm opening).
// js/kneepose.js imports from here instead of ./posemath.js (that is the only change to it).
export * from './posemath.js';
import { dir4, rotLine, mul4, apply4, shift4, gaps, solvePose as solveFlexAxis, PAT_RATIO, buildPoseModel as buildBase } from './posemath.js';
import { stressedAt, motionAt } from './kneemotion.js';
import { FLUID, extFade } from './kneemath.js';

const DEG = Math.PI / 180;
// knee-tears: a 5th position, 'pmh' = posteromedial (PM horn) access: slight flexion (10°, more with the buttons / left stick),
// valgus stress, the tibia turned OUT (external rotation), optional MCL pie-crusting (more medial opening). Same holes as valgus.
export const POSE_IDS = ['flex90', 'ext', 'valgus', 'fig4', 'pmh'];
export const POSE_NAMES = { flex90: 'Flexion', ext: 'Full extension (0°)', valgus: 'Valgus stress (opens medial)', fig4: 'Figure-of-4 (varus, opens lateral)',
  pmh: 'PM horn (valgus + tibia turned out)' };
export const POSE_SHORT = { flex90: 'Flexion', ext: 'Extension', valgus: 'Valgus', fig4: 'Figure-of-4', pmh: 'PM horn' };
// knee-tears PM horn position: start flexion (°), tibial external rotation steps (°, Position page button), and the extra
// medial opening of MCL pie-crusting at full valgus stress (mm): +3.2 mm at 20° flexion under valgus (2.5 -> 5.7 mm, Han 2020,
// BMC Musculoskelet Disord, doi:10.1186/s12891-020-03336-9), mean +3.2 mm (2–5) (Erdem 2021, Arthrosc Sports Med Rehabil,
// doi:10.1016/j.asmr.2020.08.005). Valgus + tibial external rotation in slight flexion for the posteromedial compartment:
// Shaver & Johnson 2008, Orthopedics, doi:10.3928/01477447-20081201-22.
export const PM = { flexDeg: 10, erDeg: 10, erSteps: [0, 5, 10, 15, 20], pieMM: 3 };

let TABLE = true;
/** js/main.js: is the motion table loaded (stress positions) or not (posemath's mm positions)? */
export function useTable(on) { TABLE = !!on; }
/** Target of a position: { flex (°), open, turn (0..1) }. With the motion table open = stress (−1..1), else mm. */
export function poseParams(id, cfg, restFlex, table = TABLE) {
  const flex = Number.isFinite(cfg.flexDeg) ? cfg.flexDeg : 90, st = (Number.isFinite(cfg.stressPct) ? cfg.stressPct : 100) / 100;
  if (id === 'ext') return { flex: table ? 0 : restFlex, open: 0, turn: 0 };   // table: the robot's 0°; else the MRI pose
  if (id === 'valgus') return { flex: cfg.valgusFlexDeg, open: table ? st : cfg.valgusMM, turn: 0 };
  if (id === 'fig4') return { flex: 90, open: table ? -st : -cfg.varusMM, turn: 1 };
  if (id === 'pmh') {   // knee-tears: er (° tibia turned out) and pc (mm extra medial opening) need the motion table
    const er = Number.isFinite(cfg.erDeg) ? cfg.erDeg : PM.erDeg;
    return { flex: Number.isFinite(cfg.pmFlexDeg) ? cfg.pmFlexDeg : PM.flexDeg, open: table ? st : cfg.valgusMM, turn: 0, er, pc: cfg.pieCrust ? PM.pieMM : 0 };
  }
  return { flex, open: 0, turn: 0 };                                // Flexion: the slider / left stick angle
}
/** knee-tears: posemath's smooth step between two positions, + the PM horn turn-out (er) and pie-crust opening (pc). */
export function lerpParams(a, b, k) {
  const e = k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k), L = (x, y) => (x || 0) + ((y || 0) - (x || 0)) * e;
  return { flex: L(a.flex, b.flex), open: L(a.open, b.open), turn: L(a.turn, b.turn), er: L(a.er, b.er), pc: L(a.pc, b.pc) };
}

/** posemath's model + a denser patellar cartilage sample (every 2nd vertex) for seating the patella on the trochlea:
 *  posemath's 300 points missed the deepest spot by ~0.5 mm on this patella. */
export function buildPoseModel(inp) {
  const m = buildBase(inp);
  m.u = inp.scale || 1;                      // knee size (js/kneescale.js): the patella search steps grow with it
  if (m.pat && inp.patCartV && inp.patCartV.length) {
    const V = inp.patCartV, PSd = [];
    for (let i = 0; i < V.length; i += 6) PSd.push([V[i], V[i + 1], V[i + 2]]);
    m.pat.PSd = PSd; m.pat.g0d = Math.min(...PSd.map(p => m.femDist(p[0], p[1], p[2])));
  }
  return m;
}

const PHI_NEAR = 20 * DEG;   // v4.4: the last frame's patella turn is a start only within 20° of the expected turn
/** Patella pose for femur pose F (posemath's step 3, copied: its helpers are private there). guess = start turn (rad).
 *  v4.5 lift = extra gap to the femur (m): the distended knee's patella floats off the trochlea (js/kneemath.js FLUID). */
function patellaFor(m, F, guess, lift = 0) {
  const { T, P0, Lt, rho } = m.pat;
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const rel = (phi, r) => mul4(rotLine(m.axis.p, m.axis.d, phi), shift4([rho[0] * r, rho[1] * r, rho[2] * r]));
  const PS = m.pat.PSd || m.pat.PS, g0 = m.pat.PSd ? m.pat.g0d : m.pat.g0;
  const gap = (phi, r) => { const M = rel(phi, r); let g = Infinity; for (const p of PS) { const q = apply4(M, p); g = Math.min(g, m.femDist(q[0], q[1], q[2])); } return g; };
  const f = (phi, r) => { const q = apply4(mul4(F, rel(phi, r)), P0); return len([q[0] - T[0], q[1] - T[1], q[2] - T[2]]) - Lt; };
  const rootPhi = r => {   // tendon length kept: the root of f nearest the guess (2° scan ±120°, then bisection)
    let best = null;
    for (let k = -60; k < 60; k++) {
      const a = guess + k * 2 * DEG, b = a + 2 * DEG, fa = f(a, r), fb = f(b, r);
      if (!(fa === 0 || fa * fb < 0)) continue;
      let lo = a, hi = b, flo = fa;
      for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2, fm = f(mid, r); if (flo * fm <= 0) hi = mid; else { lo = mid; flo = fm; } }
      const root = (lo + hi) / 2;
      if (best === null || Math.abs(root - guess) < Math.abs(best - guess)) best = root;
    }
    return best;
  };
  // radial shift r so the patella sits on the trochlea with the MRI's gap (the tendon turn is solved inside). v4.4: G(r) has
  // TWO roots: the right one (patella on the trochlea) and one ~8 cm further in, where the patella has passed through the
  // femur. posemath's secant (from the last shift) could jump to that one and stay there (patella 8 cm off, portals 4 cm off,
  // now and then, by frame timing). So: start from the last shift, step OUT until the patella is clear (G > 0), step IN
  // (≤ 5 mm a step) to the first sign change, then regula falsi inside that bracket: always the root met from outside.
  const G = r => { const ph = rootPhi(r); return { ph, g: ph === null ? NaN : gap(ph, r) - g0 - lift }; };
  const STEP = 0.005 * (m.u || 1), FAR = 0.05 * (m.u || 1), TOL = 2e-5;
  let r = Number.isFinite(m.patR) && Math.abs(m.patR) < FAR ? m.patR : 0, A = G(r);
  if (A.ph === null && r !== 0) { r = 0; A = G(0); }
  let phi = A.ph === null ? guess : A.ph;
  if (A.ph !== null && Math.abs(A.g) > TOL) {
    for (let i = 0; i < 30 && A.g <= 0; i++) { const B = G(r + STEP); if (B.ph === null) break; r += STEP; A = B; }   // out until clear
    let ro = r, go = A.g, ri = r, B = A;                     // ro: outside (G > 0); ri: going in
    for (let i = 0; i < 40 && B.ph !== null && B.g > TOL; i++) {
      let s = Math.min(STEP, Math.max(1.5 * B.g, TOL)), C = G(ri - s);   // a little past the slope-1 guess: brackets fast
      for (let h = 0; h < 6 && C.ph === null; h++) { s /= 2; C = G(ri - s); }   // no tendon solution there: a smaller step
      if (C.ph === null) break;
      if (C.g > 0) { ro = ri - s; go = C.g; }
      ri -= s; B = C;
    }
    if (B.ph !== null && Math.abs(B.g) <= TOL) { r = ri; phi = B.ph; A = B; }
    else if (B.ph !== null && B.g < 0 && go > 0) {         // bracket [ri, ro]: regula falsi (Illinois)
      let a = ri, ga = B.g, b = ro, gb = go, side = 0, best = B, rb = ri;
      for (let it = 0; it < 20; it++) {
        const c = (a * gb - b * ga) / (gb - ga), C = G(c);
        if (C.ph === null) break;
        best = C; rb = c;
        if (Math.abs(C.g) <= TOL) break;
        if (C.g < 0) { a = c; ga = C.g; if (side === -1) gb /= 2; side = -1; } else { b = c; gb = C.g; if (side === 1) ga /= 2; side = 1; }
      }
      r = rb; phi = best.ph; A = best;
    } else if (A.ph !== null) phi = A.ph;
  }
  if (A.ph !== null) m.patR = r;
  return { P: mul4(F, rel(phi, r)), phi, phiDeg: phi / DEG, tendonErrMM: f(phi, r) * 1000, patShiftMM: r * 1000, liftMM: lift * 1000 };
}

/**
 * Femur + patella for parameters { flex (°), open }. With m.motion: the femur from the robot motion table (+ valgus / varus
 * stress), the patella by the tendon; else posemath's solvePose. Returns posemath's fields (F, P, flexDeg, gapMM, openMM, phi,
 * phiDeg, tendonErrMM, patShiftMM) + rotDeg (tibial rotation, + = internal, vs 0°) and laxDeg (+ valgus, − varus).
 */
export function solvePose(m, prm, { fast = false, prevPhi = null } = {}) {
  if (!m.motion) return solveFlexAxis(m, prm, { fast, prevPhi });
  const er = prm.er || 0, pc = prm.pc || 0, S = fast ? m.Sfast : m.S, M = m.tibDistCart ? { ...m, tibDist: m.tibDistCart } : m;
  const r = stressedAt(m.motion, prm.flex, prm.open, er, pc);
  if (er || pc) {   // knee-tears PM horn: the lateral condyle sits on the tibia as in the table (no sinking in, no lifting off)
    const want = gaps(M, motionAt(m.motion, prm.flex).F, S).lat;
    for (let it = 0; it < 4; it++) {
      const d = want - gaps(M, r.F, S).lat;
      if (!Number.isFinite(d) || Math.abs(d) < 2e-5) break;
      r.F = mul4(shift4(m.tib.u.map(x => x * d)), r.F);
    }
  }
  const g = gaps(M, r.F, S);
  // rotDeg: the table's tibial rotation (+ = internal, vs 0°) minus the PM horn turn-out; erDeg = that turn-out
  const out = { F: r.F, P: r.F, flexDeg: r.flex, rotDeg: r.rotDeg - er, erDeg: er, pcMM: pc, laxDeg: r.laxDeg, gapMM: { med: g.med * 1000, lat: g.lat * 1000 },
    openMM: (g.med - g.lat) * 1000, phi: 0, phiDeg: 0, tendonErrMM: 0, patShiftMM: 0 };
  // v4.4: the patella turn = the tendon-length root nearest the EXPECTED turn (PAT_RATIO × flexion). The last frame's turn is
  // used only while it is near that: from it alone a slow frame (a big flexion step) could land on a 2nd root ~80° further
  // (patella flipped over) and stay there (portals 4 cm off).
  const exp = -PAT_RATIO * m.sgn * (prm.flex - m.restFlex) * DEG;
  // v4.5 fluid: m.fluidMM (js/kneepose.js, Position page) or FLUID.gapMM, at the knee size, less with flexion (extFade)
  const lift = (Number.isFinite(m.fluidMM) ? m.fluidMM : FLUID.gapMM) / 1000 * (m.u || 1) * extFade(prm.flex);
  if (m.pat) Object.assign(out, patellaFor(m, r.F, prevPhi !== null && Math.abs(prevPhi - exp) < PHI_NEAR ? prevPhi : exp, lift));
  return out;
}

/** Smooth vertex normals (unit, flat x,y,z array) of an indexed mesh. */
export function vertexNormals(pos, idx) {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = 3 * idx[t], b = 3 * idx[t + 1], c = 3 * idx[t + 2];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;   // area weighted
    for (const i of [a, b, c]) { n[i] += nx; n[i + 1] += ny; n[i + 2] += nz; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

/** Normals that make posemath pick the POSTERIOR CONDYLES (flexion facets) of a knee at rest in extension: a femoral
 *  cartilage point behind the joint centre whose normal is between 70° below and 20° above "straight back" (the outer
 *  surface from the distal-posterior corner to the top of the posterior condyle) gets "facing the tibia" (−u); every other
 *  point (distal + front surfaces, the inner bone-side surface of the cartilage shell) gets +u and is not used. */
export function pickNormals(V, N, tib, loDeg = -70, hiDeg = 20) {
  const { J, u, e1 } = tib, o = new Float32Array(N.length);
  for (let i = 0; i < N.length; i += 3) {
    const ap = (V[i] - J[0]) * e1[0] + (V[i + 1] - J[1]) * e1[1] + (V[i + 2] - J[2]) * e1[2];
    const nu = N[i] * u[0] + N[i + 1] * u[1] + N[i + 2] * u[2], na = N[i] * e1[0] + N[i + 1] * e1[1] + N[i + 2] * e1[2];
    const a = Math.atan2(nu, -na) * 180 / Math.PI;   // 0 = facing straight back, −90 = facing down
    const k = ap < 0 && a >= loDeg && a <= hiDeg ? -1 : 1;
    for (let c = 0; c < 3; c++) o[i + c] = k * u[c];
  }
  return o;
}

/** Femoral shaft direction (toward the hip, knee frame) from the knee numbers: MRI flexion + coronal tilt (degrees). */
export function shaftDir(tib, flexDeg, coronalDeg) {
  const a = -Math.tan(coronalDeg * Math.PI / 180), c = -Math.tan(flexDeg * Math.PI / 180);
  const d = [0, 1, 2].map(k => a * tib.e2[k] + tib.u[k] + c * tib.e1[k]), l = Math.hypot(...d);
  return d.map(x => x / l);
}

/** posemath takes the hip direction from the farthest femur points; this MRI femur is short (its top is still near the
 *  axis), which reads as 10° of hyperextension. Use the real shaft axis instead: sets m.hip, m.restFlex, m.sgn. */
export function useShaft(m, hip) {
  const { axis, tib } = m, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const flexOf = h => { const k = dot(h, axis.d), hs = [0, 1, 2].map(i => h[i] - axis.d[i] * k); return Math.atan2(-dot(hs, tib.e1), dot(hs, tib.u)) * 180 / Math.PI; };
  m.hip = hip.slice();
  m.restFlex = flexOf(hip);
  m.sgn = flexOf(dir4(rotLine(axis.p, axis.d, Math.PI / 180), hip)) > m.restFlex ? 1 : -1;
  m.shaft = true;
  return m;
}
