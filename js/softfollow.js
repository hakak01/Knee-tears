// Kn33-box phase 3 (plain JS, no three.js; tests/soft.test.mjs): how the soft tissue (built around the STRAIGHT knee, MRI
// pose) bends when the knee moves. Each tissue point follows the three bones part way:
//   weights (tibia, femur, patella) = 1 / distance to each bone, normalised (inside a bone: that bone only). The menisci
//   count as tibia. Same rule as Kn33-arthos js/posemath.js femurWeight (dT / (dT + dF)), with the patella added.
//   moved point = partial(F, wF + wP) · partial(Q, wP / (wF + wP)) · point,  Q = F⁻¹·P (the patella's move on the femur),
//   partial = js/posemath.js partialPose (turn part way about the flexion axis point, so the capsule bends round the knee).
// Tables of partial poses (TABLE_N + 1 steps) keep thousands of vertices cheap.
import { partialPose, invRigid, mul4, apply4 } from './posemath.js';

export const TABLE_N = 128;

/** Weights [tibia, femur, patella] from signed distances (m) to the three bones. */
export function boneWeights(dT, dF, dP) {
  if (dF <= 0) return [0, 1, 0];
  if (dP <= 0) return [0, 0, 1];
  if (dT <= 0) return [1, 0, 0];
  const e = 1e-4, a = 1 / Math.max(dT, e), b = 1 / Math.max(dF, e), c = 1 / Math.max(dP, e), s = a + b + c;
  return [a / s, b / s, c / s];
}

/** Partial-pose tables for femur F and patella P (column-major 4×4 arrays, as built -> posed) about pivot. */
export function followTables(F, P, pivot, n = TABLE_N) {
  const Q = mul4(invRigid(F), P);
  const TF = [], TQ = [];
  for (let k = 0; k <= n; k++) { TF.push(partialPose(F, pivot, k / n)); TQ.push(partialPose(Q, pivot, k / n)); }
  return { F, P, Q, TF, TQ, n, inv: null };
}

/** Table indexes for weights w = [wT, wF, wP]: s = how much the point follows the femur chain, r = the patella part of it. */
export function tableIdx(T, w) {
  const s = w[1] + w[2], r = s > 1e-9 ? w[2] / s : 0;
  return [Math.round(Math.min(1, s) * T.n), Math.round(r * T.n)];
}

/** Rest point p -> posed, with weights w. */
export function followPt(T, p, w) {
  const [i, j] = tableIdx(T, w);
  return apply4(T.TF[i], apply4(T.TQ[j], p));
}

/** Posed point q -> rest (inverse of followPt), with weights w guessed at q. */
export function restPt(T, q, w) {
  if (!T.inv) T.inv = { TF: T.TF.map(invRigid), TQ: T.TQ.map(invRigid) };
  const [i, j] = tableIdx(T, w);
  return apply4(T.inv.TQ[j], apply4(T.inv.TF[i], q));
}

/** Move a flat x,y,z array: out[i] = followPt(base[i], weights W[3i..3i+2]). */
export function followArray(T, base, W, out) {
  for (let i = 0, n = base.length / 3; i < n; i++) {
    const [a, b] = tableIdx(T, [W[3 * i], W[3 * i + 1], W[3 * i + 2]]), M = T.TF[a], N = T.TQ[b];
    const x = base[3 * i], y = base[3 * i + 1], z = base[3 * i + 2];
    const qx = N[0] * x + N[4] * y + N[8] * z + N[12], qy = N[1] * x + N[5] * y + N[9] * z + N[13], qz = N[2] * x + N[6] * y + N[10] * z + N[14];
    out[3 * i] = M[0] * qx + M[4] * qy + M[8] * qz + M[12]; out[3 * i + 1] = M[1] * qx + M[5] * qy + M[9] * qz + M[13]; out[3 * i + 2] = M[2] * qx + M[6] * qy + M[10] * qz + M[14];
  }
  return out;
}

/** Neighbour lists of a triangle mesh (index array, vertex count). */
export function neighbours(idx, n) {
  const nb = Array.from({ length: n }, () => []);
  for (let t = 0; t < idx.length; t += 3) for (const [i, j] of [[idx[t], idx[t + 1]], [idx[t + 1], idx[t + 2]], [idx[t + 2], idx[t]]]) { nb[i].push(j); nb[j].push(i); }
  return nb;
}

/** Weights (flat, 3 per vertex) evened out over the sheet: `rounds` of half-own / half-neighbours averaging (Kn33-arthos
 *  'smooth': a wide sheet like the synovium bends evenly instead of folding). fixed[i] = keep vertex i's weights (attached
 *  to a bone: it stays on that bone). */
export function smoothWeights(W, nb, rounds = 80, fixed = null) {
  let cur = W;
  for (let k = 0; k < rounds; k++) {
    const o = new Float32Array(cur.length);
    for (let i = 0; i < nb.length; i++) {
      const L = nb[i];
      if (fixed && fixed[i]) { for (let c = 0; c < 3; c++) o[3 * i + c] = cur[3 * i + c]; continue; }
      for (let c = 0; c < 3; c++) { let s = 0; for (const j of L) s += cur[3 * j + c]; o[3 * i + c] = L.length ? 0.5 * cur[3 * i + c] + 0.5 * s / L.length : cur[3 * i + c]; }
    }
    cur = o;
  }
  return cur;
}

/** One weight per connected piece (its mean): the fronds move whole. */
export function pieceWeights(W, nb) {
  const n = nb.length, comp = new Int32Array(n).fill(-1), out = new Float32Array(W.length);
  for (let s0 = 0; s0 < n; s0++) {
    if (comp[s0] >= 0) continue;
    const stack = [s0], mem = []; comp[s0] = 1;
    while (stack.length) { const i = stack.pop(); mem.push(i); for (const j of nb[i]) if (comp[j] < 0) { comp[j] = 1; stack.push(j); } }
    const m = [0, 0, 0];
    for (const i of mem) for (let c = 0; c < 3; c++) m[c] += W[3 * i + c] / mem.length;
    for (const i of mem) out.set(m, 3 * i);
  }
  return out;
}

/** Band along its main axis (ligamentum mucosum): the weights go straight from one end's to the other end's.
 *  axis = { c, ax } (centre, unit axis); ends = weights at the two ends [lo, hi]. */
export function lineWeightsW(V, axis, ends) {
  const n = V.length / 3, t = new Float32Array(n), out = new Float32Array(3 * n);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { t[i] = (V[3 * i] - axis.c[0]) * axis.ax[0] + (V[3 * i + 1] - axis.c[1]) * axis.ax[1] + (V[3 * i + 2] - axis.c[2]) * axis.ax[2]; lo = Math.min(lo, t[i]); hi = Math.max(hi, t[i]); }
  for (let i = 0; i < n; i++) { const s = (t[i] - lo) / Math.max(1e-9, hi - lo); for (let c = 0; c < 3; c++) out[3 * i + c] = ends[0][c] * (1 - s) + ends[1][c] * s; }
  return { W: out, lo, hi };
}
