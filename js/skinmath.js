// knee-tears repair R2: skin maths (plain JS, no three.js: Node tests import it). The skin (models/knee/skin.glb, made by
// tools/parts/skin.mjs) is built at the straight (MRI) pose. Each skin point carries weights (tibia, femur, patella): it
// follows the three bones by DUAL-QUATERNION blending (the femur's and the patella's moves blended as screw motions, so the
// skin turns round the knee instead of caving in, as a straight blend of positions would at 90°). Then any point that ended
// closer than `gap` to a bone is pushed back out (js/skin.js, with the knee's bone distance fields).
// Also: the first point where a straight line leaves the skin (repair passes: skin exit, js/repairmath.js analysePass).

/** Kinds of skin vertices (the 4th byte of the _SKIN attribute × 8). */
export const KIND = { skin: 0, lip: 1, floor: 2, capRim: 3, cap: 4 };
export const KIND_N = 8;

/** Unit quaternion [x, y, z, w] of the rotation in a column-major 4×4 rigid matrix. */
export function quatOfM(M) {
  const m00 = M[0], m01 = M[4], m02 = M[8], m10 = M[1], m11 = M[5], m12 = M[9], m20 = M[2], m21 = M[6], m22 = M[10], tr = m00 + m11 + m22;
  let q;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]; }
  const l = Math.hypot(...q);
  return q.map(v => v / l);
}

/** Dual quaternion { r: [x, y, z, w], d: [x, y, z, w] } of a column-major 4×4 rigid matrix (null = no move). The real part
 *  is taken with w ≥ 0 so blends with "no move" go the short way. */
export function dqOf(M) {
  if (!M) return { r: [0, 0, 0, 1], d: [0, 0, 0, 0] };
  let r = quatOfM(M);
  if (r[3] < 0) r = r.map(v => -v);
  const t = [M[12], M[13], M[14]];
  // d = ½ · (t, 0) ⊗ r
  const d = [0.5 * (t[0] * r[3] + t[1] * r[2] - t[2] * r[1]), 0.5 * (-t[0] * r[2] + t[1] * r[3] + t[2] * r[0]),
    0.5 * (t[0] * r[1] - t[1] * r[0] + t[2] * r[3]), -0.5 * (t[0] * r[0] + t[1] * r[1] + t[2] * r[2])];
  return { r, d };
}

/**
 * Move the skin: out[i] = blend of (tibia: stays, femur: F, patella: P) with weights W[3i..3i+2] (sum 1), dual-quaternion
 * blending. base, out: flat x,y,z arrays (m, knee frame). F, P: column-major 4×4 (null = that bone as built).
 */
export function skinPose(base, W, F, P, out) {
  if (!F && !P) { out.set(base); return out; }
  const f = dqOf(F), p = dqOf(P);   // P null = the patella as built (as js/knee.js setPose)
  for (let i = 0, n = base.length / 3; i < n; i++) {
    const wt = W[3 * i], wf = W[3 * i + 1], wp = W[3 * i + 2];
    let rx = wf * f.r[0] + wp * p.r[0], ry = wf * f.r[1] + wp * p.r[1], rz = wf * f.r[2] + wp * p.r[2], rw = wt + wf * f.r[3] + wp * p.r[3];
    let dx = wf * f.d[0] + wp * p.d[0], dy = wf * f.d[1] + wp * p.d[1], dz = wf * f.d[2] + wp * p.d[2], dw = wf * f.d[3] + wp * p.d[3];
    const l = Math.hypot(rx, ry, rz, rw) || 1;
    rx /= l; ry /= l; rz /= l; rw /= l; dx /= l; dy /= l; dz /= l; dw /= l;
    // translation t = 2 · (rw·dv − dw·rv + rv × dv)
    const tx = 2 * (rw * dx - dw * rx + ry * dz - rz * dy), ty = 2 * (rw * dy - dw * ry + rz * dx - rx * dz), tz = 2 * (rw * dz - dw * rz + rx * dy - ry * dx);
    // rotate the point: v' = v + 2 rv × (rv × v + rw v)
    const x = base[3 * i], y = base[3 * i + 1], z = base[3 * i + 2];
    const cx = ry * z - rz * y + rw * x, cy = rz * x - rx * z + rw * y, cz = rx * y - ry * x + rw * z;
    out[3 * i] = x + 2 * (ry * cz - rz * cy) + tx;
    out[3 * i + 1] = y + 2 * (rz * cx - rx * cz) + ty;
    out[3 * i + 2] = z + 2 * (rx * cy - ry * cx) + tz;
  }
  return out;
}

/**
 * Points closer than gap (m) to a bone go back out to gap: a few steps along the distance gradient. dist(x, y, z) = signed
 * distance (m) to the bones as posed. skip[i] = leave point i (wound lip / floor: they may lie deep). Returns how many moved.
 */
export function pushOut(a, dist, gap, skip = null) {
  const h = 0.0005;
  let moved = 0;
  for (let i = 0; i < a.length; i += 3) {
    if (skip && skip[i / 3]) continue;
    let did = false;
    for (let it = 0; it < 4; it++) {
      const x = a[i], y = a[i + 1], z = a[i + 2], d = dist(x, y, z);
      if (!(d < gap)) break;
      const gx = dist(x + h, y, z) - dist(x - h, y, z), gy = dist(x, y + h, z) - dist(x, y - h, z), gz = dist(x, y, z + h) - dist(x, y, z - h);
      const L = Math.hypot(gx, gy, gz);
      if (!(L > 0)) break;
      const k = (gap - d) / L;
      a[i] += gx * k; a[i + 1] += gy * k; a[i + 2] += gz * k; did = true;
    }
    if (did) moved++;
  }
  return moved;
}

/** knee-tears repair R2: keep each stab incision ON its portal (the box hole is there): pins = [{ ids (the incision's edge
 *  points), rest ([x, y, z] m, the portal as built), to ([x, y, z] m, the portal now: js/knee.js portalsNow) }]. The skin
 *  round it is shifted by the same amount, fading out (Gaussian, sigma m, by distance at rest). Returns the largest shift (m). */
export function pinPortals(a, rest, pins, sigma) {
  let most = 0;
  for (const pin of pins) {
    const c = [0, 0, 0];
    for (const i of pin.ids) for (let k = 0; k < 3; k++) c[k] += a[3 * i + k] / pin.ids.length;
    const d = [pin.to[0] - c[0], pin.to[1] - c[1], pin.to[2] - c[2]], s2 = 2 * sigma * sigma, r = pin.rest;
    most = Math.max(most, Math.hypot(...d));
    for (let i = 0, n = a.length / 3; i < n; i++) {
      const q = ((rest[3 * i] - r[0]) ** 2 + (rest[3 * i + 1] - r[1]) ** 2 + (rest[3 * i + 2] - r[2]) ** 2) / s2;
      if (q > 7) continue;
      const k = Math.exp(-q);
      a[3 * i] += k * d[0]; a[3 * i + 1] += k * d[1]; a[3 * i + 2] += k * d[2];
    }
  }
  return most;
}

/** knee-tears repair R2: neighbour lists of the skin with points at the same rest place joined (the wound edges and the cut
 *  ends are separate copies of the skin's points): { node (vertex -> joined point), m (count), off, adj (CSR) }. Built once. */
export function skinGraph(pos, idx) {
  const n = pos.length / 3, key = new Map(), node = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos[3 * i] * 1e6)},${Math.round(pos[3 * i + 1] * 1e6)},${Math.round(pos[3 * i + 2] * 1e6)}`;
    let j = key.get(k); if (j === undefined) { j = key.size; key.set(k, j); }
    node[i] = j;
  }
  const m = key.size, sets = Array.from({ length: m }, () => new Set());
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = node[idx[t + e]], b = node[idx[t + (e + 1) % 3]];
    if (a !== b) { sets[a].add(b); sets[b].add(a); }
  }
  const off = new Uint32Array(m + 1); for (let i = 0; i < m; i++) off[i + 1] = off[i] + sets[i].size;
  const adj = new Uint32Array(off[m]); for (let i = 0; i < m; i++) adj.set([...sets[i]], off[i]);
  return { node, m, off, adj };
}

/** knee-tears repair R2: spread the pushes (a − before) to the skin round them, as soft tissue bulges instead of one point
 *  poking out: rounds of neighbour averaging, the pushed points kept at least as far out as pushed. Moves every vertex
 *  (wound edges and cut ends too, with their twins). Returns the largest push (m). */
export function spreadPush(a, before, G, rounds = 30) {
  const m = G.m, P = new Float32Array(3 * m), pl = new Float32Array(m);
  let any = 0;
  for (let i = 0, n = a.length / 3; i < n; i++) {
    const j = G.node[i], dx = a[3 * i] - before[3 * i], dy = a[3 * i + 1] - before[3 * i + 1], dz = a[3 * i + 2] - before[3 * i + 2], l = Math.hypot(dx, dy, dz);
    if (l > pl[j]) { pl[j] = l; P[3 * j] = dx; P[3 * j + 1] = dy; P[3 * j + 2] = dz; any = Math.max(any, l); }
  }
  if (!any) return 0;
  let D = P.slice(), E = new Float32Array(3 * m);
  for (let r = 0; r < rounds; r++) {
    for (let j = 0; j < m; j++) {
      let x = D[3 * j], y = D[3 * j + 1], z = D[3 * j + 2];
      const o0 = G.off[j], o1 = G.off[j + 1];
      for (let k = o0; k < o1; k++) { const q = 3 * G.adj[k]; x += D[q]; y += D[q + 1]; z += D[q + 2]; }
      const c = 1 / (1 + o1 - o0); x *= c; y *= c; z *= c;
      const L = pl[j];
      if (L > 0) {   // a pushed point: at least its own push along its direction
        const ux = P[3 * j] / L, uy = P[3 * j + 1] / L, uz = P[3 * j + 2] / L, s = x * ux + y * uy + z * uz;
        if (s < L) { x += ux * (L - s); y += uy * (L - s); z += uz * (L - s); }
      }
      E[3 * j] = x; E[3 * j + 1] = y; E[3 * j + 2] = z;
    }
    [D, E] = [E, D];
  }
  for (let i = 0, n = a.length / 3; i < n; i++) {
    const j = 3 * G.node[i];
    a[3 * i] = before[3 * i] + D[j]; a[3 * i + 1] = before[3 * i + 1] + D[j + 1]; a[3 * i + 2] = before[3 * i + 2] + D[j + 2];
  }
  return any;
}

/** Weights from the _SKIN bytes (uint8 × 4: tibia, femur, patella, kind × 8): W (3 per vertex, sum 1) and kind. */
export function decodeSkin(bytes, n) {
  const W = new Float32Array(3 * n), kind = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = bytes[4 * i], b = bytes[4 * i + 1], c = bytes[4 * i + 2], s = a + b + c || 1;
    W[3 * i] = a / s; W[3 * i + 1] = b / s; W[3 * i + 2] = c / s;
    kind[i] = Math.round(bytes[4 * i + 3] / 255 * KIND_N);
  }
  return { W, kind };
}

/**
 * First crossing of the segment a -> b (knee frame, m) with the skin triangles (pos flat, idx), or null.
 * Returns { t (0..1 along a -> b), p (point), tri }. Every triangle is tested (~45k: a few ms; called once per needle pass).
 */
export function segHit(pos, idx, a, b) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const lo = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])], hi = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
  let best = Infinity, bt = -1;
  for (let t = 0; t < idx.length; t += 3) {
    const i0 = 3 * idx[t], i1 = 3 * idx[t + 1], i2 = 3 * idx[t + 2];
    // box reject
    if (Math.max(pos[i0], pos[i1], pos[i2]) < lo[0] || Math.min(pos[i0], pos[i1], pos[i2]) > hi[0] ||
      Math.max(pos[i0 + 1], pos[i1 + 1], pos[i2 + 1]) < lo[1] || Math.min(pos[i0 + 1], pos[i1 + 1], pos[i2 + 1]) > hi[1] ||
      Math.max(pos[i0 + 2], pos[i1 + 2], pos[i2 + 2]) < lo[2] || Math.min(pos[i0 + 2], pos[i1 + 2], pos[i2 + 2]) > hi[2]) continue;
    // Möller–Trumbore
    const e1x = pos[i1] - pos[i0], e1y = pos[i1 + 1] - pos[i0 + 1], e1z = pos[i1 + 2] - pos[i0 + 2];
    const e2x = pos[i2] - pos[i0], e2y = pos[i2 + 1] - pos[i0 + 1], e2z = pos[i2 + 2] - pos[i0 + 2];
    const px = uy * e2z - uz * e2y, py = uz * e2x - ux * e2z, pz = ux * e2y - uy * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-18) continue;
    const inv = 1 / det, sx = a[0] - pos[i0], sy = a[1] - pos[i0 + 1], sz = a[2] - pos[i0 + 2];
    const u = (sx * px + sy * py + sz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (ux * qx + uy * qy + uz * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const s = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (s >= 0 && s <= 1 && s < best) { best = s; bt = t / 3; }
  }
  return bt < 0 ? null : { t: best, p: [a[0] + ux * best, a[1] + uy * best, a[2] + uz * best], tri: bt };
}
