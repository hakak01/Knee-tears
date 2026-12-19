// knee-tears repair R3: danger structures, posterior incision and spoon retractor: maths only (plain JS, no three.js; Node-
// tested by tests/danger.test.mjs). SPEC "R3 Danger structures, posterior incision, spoon, assistant view".
// - models/knee/danger.json (tools/parts/danger.mjs): APPROXIMATE nerves, vessels (tubes) and muscles / tendons (flat bands)
//   round the knee, each point weighted to tibia / femur / patella like the skin over it: poseDanger bends them with the
//   knee (js/skinmath.js skinPose, dual quaternions), pushOff keeps them off the bones.
// - Distances: surfDist (point -> a structure's surface, m), nearest (a needle path -> the nearest DANGER structure =
//   nerve or vessel: name + mm; touching = 0), nearestTo (a point -> the nearest structure of some kinds).
// - Incision (Repair page): Medial / Lateral, centre `backMM` behind the back edge of the MCL / LCL (along the skin, at the
//   joint line) and `upMM` above the joint line; medial = oblique-vertical along adductor tubercle -> posteromedial tibial
//   plateau, lateral = along the back edge of the ITB toward Gerdy's tubercle (Chahla 2016). cutValue opens it in the skin.
// - Spoon retractor: lies on the posterior capsule behind the incision (slid `slideDeg` further back, at the joint line),
//   following its shape; spoonHit = where a needle meets it (the needle stops there: safe).
// - Warnings: incision too far back (saphenous nerve / great saphenous vein) or near the common peroneal nerve; knot warning
//   on tying (Espejo-Baena 2007; Patterson 2019).
import { skinPose, pushOut } from './skinmath.js';

const DEG = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]), nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const V3 = { sub, add, mul, dot, crs, len, nrm };

export const DANGER_KINDS = { nerve: 1, vessel: 1 };      // a needle near these = danger (muscles / tendons only bound the wound)
export const WARN = {
  backMM: 10,        // incision line closer than this to the saphenous nerve (or a branch) / great saphenous vein = too far back
  cpnMM: 10,         // lateral incision closer than this to the common peroneal nerve
  touchMM: 0,        // a needle this close to a danger structure's surface touches it
  pushMM: 0.5,       // after posing, structures are kept this far (beyond their radius) off the bones
};
// In flexion the sartorius, gracilis, hamstrings, saphenous nerve (medial) and the biceps, ITB and common peroneal nerve
// (lateral) glide BACK round the knee (why surgeons flex the knee for inside-out repair; Atbasi 2019: more room at 90°).
// Model: each medial / lateral structure turns back round the tibial axis by up to `deg` at 90° (× flexion / 90), most at
// the joint line (Gaussian over sigmaMM of height); tuned so the needle-nerve distances match Atbasi 2019 (tests/danger).
export const GLIDE = { deg: 10, sigmaMM: 40 };
export const STEPS = { backMM: [0, 40], upMM: [-20, 20], step: 5 };   // Repair page sliders (mm)

/** danger.json -> structures in metres (× s, the knee size): { id, name, kind, side, r (tube) | w, t (band), color, base
 *  (Float32Array x,y,z), W (Float32Array tibia, femur, patella), nb (band normals, base), pos / nrm (posed, filled by
 *  poseDanger) }, the capsule patch { base, W, pos, nTh, nY, … } and the landmarks / defaults (m). */
export function decodeDanger(json, s = 1) {
  const k = s / 1000, f32 = a => Float32Array.from(a, x => x * k);
  const structures = json.structures.map(S => ({
    id: S.id, name: S.name, kind: S.kind, side: S.side, branchOf: S.branchOf || null, color: S.color,
    r: S.rMM ? S.rMM * k : null, w: S.wMM ? S.wMM * k : null, t: S.tMM ? S.tMM * k : null, glide: S.glide || 0,
    base: f32(S.pts), W: Float32Array.from(S.W), nb: S.nrm ? Float32Array.from(S.nrm) : null,
    pos: f32(S.pts), nrm: S.nrm ? Float32Array.from(S.nrm) : null,
  }));
  const C = json.capsule, capsule = { ...C, base: f32(C.pts), W: Float32Array.from(C.W), pos: f32(C.pts) };
  delete capsule.pts;
  const lm = {};
  for (const [key, v] of Object.entries(json.landmarks)) lm[key] = Array.isArray(v) ? v.map(x => x * k) : { medial: v.medial * k, lateral: v.lateral * k };
  return { structures, capsule, landmarks: lm, incision: json.incision, spoon: json.spoon, s };
}

/** Half thickness (tube radius) of a structure (m). */
export const halfT = S => (S.r !== null ? S.r : S.t / 2);

/** The structure's points as built, turned back round the tibial (y) axis by its flexion glide (GLIDE); band normals too
 *  (S._nb). flexK = flexion / 90 (0..1). */
function glided(S, flexK, s = 1) {
  S._nb = null;
  if (!S.glide || !(flexK > 0)) return S.base;
  const a = S.base, out = new Float32Array(a.length), nb = S.nb ? new Float32Array(S.nb.length) : null, sg = GLIDE.sigmaMM * 0.001 * s;
  for (let i = 0; i < a.length; i += 3) {
    const ph = S.glide * GLIDE.deg * DEG * Math.min(1, flexK) * Math.exp(-((a[i + 1] / sg) ** 2)), c = Math.cos(ph), sn = Math.sin(ph);
    out[i] = a[i] * c + a[i + 2] * sn; out[i + 1] = a[i + 1]; out[i + 2] = -a[i] * sn + a[i + 2] * c;   // θ = atan2(x, z) grows by ph
    if (nb) { nb[i] = S.nb[i] * c + S.nb[i + 2] * sn; nb[i + 1] = S.nb[i + 1]; nb[i + 2] = -S.nb[i] * sn + S.nb[i + 2] * c; }
  }
  S._nb = nb;
  return out;
}

/** A 4 mm grid of the posed skin's points (for pullInside). */
export function skinGrid(pos, cell = 0.004) {
  const cells = new Map(), key = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  for (let i = 0, n = pos.length / 3; i < n; i++) {
    const k = key(Math.floor(pos[3 * i] / cell), Math.floor(pos[3 * i + 1] / cell), Math.floor(pos[3 * i + 2] / cell));
    let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(i);
  }
  return { cells, cell, key };
}

/** Keep each structure inside the posed skin (pos, nrm: its points and outward normals; G = skinGrid(pos)): a point whose
 *  nearest skin point is less than its radius + gap (m) under that point's surface is pulled in along the normal. At 90° the
 *  skin behind the knee creases (js/skin.js): the structures there are squeezed with it. Returns how many moved. */
export function pullInside(D, pos, nrm, G, gap = 0.0005, skip = null) {
  let moved = 0;
  for (const S of D.structures) {
    const need = halfT(S) + gap, a = S.pos;
    for (let i = 0; i < a.length; i += 3) {
      const cx = Math.floor(a[i] / G.cell), cy = Math.floor(a[i + 1] / G.cell), cz = Math.floor(a[i + 2] / G.cell);
      let b = -1, bd = Infinity;
      for (let r = 0; r <= 3 && (b < 0 || (r - 1) * G.cell < Math.sqrt(bd)); r++)
        for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) {
          if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) !== r) continue;
          const c = G.cells.get(G.key(cx + x, cy + y, cz + z)); if (!c) continue;
          for (const j of c) { if (skip && skip[j]) continue; const d = (pos[3 * j] - a[i]) ** 2 + (pos[3 * j + 1] - a[i + 1]) ** 2 + (pos[3 * j + 2] - a[i + 2]) ** 2; if (d < bd) { bd = d; b = j; } }
        }
      if (b < 0) continue;
      const nx = nrm[3 * b], ny = nrm[3 * b + 1], nz = nrm[3 * b + 2];
      const h = (a[i] - pos[3 * b]) * nx + (a[i + 1] - pos[3 * b + 1]) * ny + (a[i + 2] - pos[3 * b + 2]) * nz;   // + = outside
      if (h > -need) { const k = h + need; a[i] -= nx * k; a[i + 1] -= ny * k; a[i + 2] -= nz * k; moved++; }
    }
  }
  return moved;
}

/** Bend the structures and the capsule patch with the knee (F femur, P patella: column-major 4×4, null = as built), like
 *  the skin. dist(x, y, z) (bones + menisci as posed, m) or null: push each structure off them by its radius + pushMM.
 *  skin = { pos, nrm, grid, skip } (the posed skin) or null: then keep them inside it (pullInside, last: never out). */
export function poseDanger(D, F, P, dist = null, skin = null, flexK = 0) {
  const tmp = [];
  for (const S of D.structures) {
    const base = glided(S, flexK, D.s);
    skinPose(base, S.W, F, P, S.pos);
    if (S.nb) {   // band normals: pose the point + 1 mm along its normal, take the difference
      const n = S.base.length / 3, tip = new Float32Array(S.base.length), out = new Float32Array(S.base.length), nb = S._nb || S.nb;
      for (let i = 0; i < S.base.length; i++) tip[i] = base[i] + nb[i] * 0.001;
      skinPose(tip, S.W, F, P, out);
      for (let i = 0; i < n; i++) { const d = nrm([out[3 * i] - S.pos[3 * i], out[3 * i + 1] - S.pos[3 * i + 1], out[3 * i + 2] - S.pos[3 * i + 2]]); S.nrm[3 * i] = d[0]; S.nrm[3 * i + 1] = d[1]; S.nrm[3 * i + 2] = d[2]; }
    }
    if (dist && (F || P)) tmp.push(pushOut(S.pos, dist, halfT(S) + WARN.pushMM * 0.001 * D.s));
  }
  if (skin && (F || P)) tmp.push(pullInside(D, skin.pos, skin.nrm, skin.grid, WARN.pushMM * 0.001 * D.s, skin.skip));
  skinPose(D.capsule.base, D.capsule.W, F, P, D.capsule.pos);
  return tmp.reduce((a, b) => a + b, 0);
}

/** Distance (m) from p to a point's segment piece: the nearest centre-line segment of S: { d (to the centre line), i, t }. */
function nearestSeg(S, p) {
  const a = S.pos, n = a.length / 3;
  let best = Infinity, bi = 0, bt = 0;
  for (let i = 0; i < n - 1; i++) {
    const ax = a[3 * i], ay = a[3 * i + 1], az = a[3 * i + 2], ex = a[3 * i + 3] - ax, ey = a[3 * i + 4] - ay, ez = a[3 * i + 5] - az;
    const qx = p[0] - ax, qy = p[1] - ay, qz = p[2] - az, L2 = ex * ex + ey * ey + ez * ez;
    let t = L2 > 0 ? (qx * ex + qy * ey + qz * ez) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = qx - ex * t, dy = qy - ey * t, dz = qz - ez * t, d = dx * dx + dy * dy + dz * dz;
    if (d < best) { best = d; bi = i; bt = t; }
  }
  return { d: Math.sqrt(best), i: bi, t: bt };
}

/** Signed distance (m) from p to the surface of structure S (tube: centre distance − r; band: a flat ribbon w × t lying
 *  along its normal; < 0 = inside it). */
export function surfDist(S, p) {
  const ns = nearestSeg(S, p);
  if (S.r !== null) return ns.d - S.r;
  const i = ns.i, j = Math.min(i + 1, S.pos.length / 3 - 1), t = ns.t, P = S.pos, Nn = S.nrm;
  const c = [P[3 * i] + (P[3 * j] - P[3 * i]) * t, P[3 * i + 1] + (P[3 * j + 1] - P[3 * i + 1]) * t, P[3 * i + 2] + (P[3 * j + 2] - P[3 * i + 2]) * t];
  const tan = nrm([P[3 * j] - P[3 * i], P[3 * j + 1] - P[3 * i + 1], P[3 * j + 2] - P[3 * i + 2]]);
  let n = [Nn[3 * i], Nn[3 * i + 1], Nn[3 * i + 2]]; n = nrm(sub(n, mul(tan, dot(n, tan))));
  const q = sub(p, c), h = dot(q, n), w = len(sub(sub(q, mul(n, h)), mul(tan, dot(q, tan))));
  const ex = Math.max(0, w - S.w / 2), ey = Math.max(0, Math.abs(h) - S.t / 2);
  return ex > 0 || ey > 0 ? Math.hypot(ex, ey) : -Math.min(S.w / 2 - w, S.t / 2 - Math.abs(h));
}

/** Nearest structure to point p among those passing filter(S): { S, mm (surface distance, mm; ≤ 0 = touching) } or null. */
export function nearestTo(D, p, filter = S => DANGER_KINDS[S.kind]) {
  let best = null;
  for (const S of D.structures) { if (!filter(S)) continue; const d = surfDist(S, p); if (!best || d < best.d) best = { S, d }; }
  return best && { S: best.S, id: best.S.id, name: best.S.name, kind: best.S.kind, mm: best.d * 1000 / D.s };
}

/** Nearest danger structure (nerve / vessel unless filter) to a path (knee points): sampled every 0.5 mm.
 *  { id, name, kind, mm (surface, ≤ 0 = touching), at (path point), touch } or null. */
export function nearest(D, path, filter = S => DANGER_KINDS[S.kind]) {
  let best = null;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], L = len(sub(b, a)), n = Math.max(1, Math.ceil(L / 0.0005));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const p = add(a, mul(sub(b, a), k / n)), r = nearestTo(D, p, filter);
      if (r && (!best || r.mm < best.mm)) best = { ...r, at: p };
    }
  }
  if (best) { best.touch = best.mm <= WARN.touchMM; delete best.S; }
  return best;
}

// ---------- incision ----------
/** The skin point (rest frame) at angle th (deg: 0 front, +90 medial, ±180 back) and height y (m): skinHit(a, b) = first
 *  crossing of a segment with the skin as built ({ t, p } or null; js/skinmath.js segHit on the rest skin). */
export function skinAt(skinHit, th, y) {
  const d = [Math.sin(th * DEG), 0, Math.cos(th * DEG)], h = skinHit([0, y, 0], [d[0] * 0.2, y, d[2] * 0.2]);
  return h ? h.p : null;
}
const thOf = p => Math.atan2(p[0], p[2]) / DEG;

/**
 * The incision (rest frame, m): side 'medial' | 'lateral', prm { backMM, upMM } (Repair page), D (decodeDanger), skinHit as
 * skinAt. Its centre lies backMM (along the skin, round the leg) behind the collateral ligament's back edge, at upMM above
 * the joint line; it runs along the side's line (medial: adductor tubercle -> posteromedial tibial plateau; lateral: the
 * ITB's back edge -> Gerdy's tubercle), lengthMM long, opened openMM wide (retracted).
 * Returns { side, C, A (top end), B (bottom end), t (along, top -> bottom), a (across), n (out), L, open, th (deg), prm }.
 */
export function incisionLine(D, side, prm, skinHit) {
  const lm = D.landmarks, k = D.s / 1000, def = D.incision[side];
  const back = (prm && Number.isFinite(prm.backMM) ? prm.backMM : def.backMM) * k, up = (prm && Number.isFinite(prm.upMM) ? prm.upMM : def.upMM) * k;
  const lig = side === 'medial' ? lm.mclBack : lm.lclBack, jl = lm.jointLineMM[side], y = jl + up, sgn = side === 'medial' ? 1 : -1;
  // march round the leg from the ligament's edge, backward, until back (m) along the skin
  let th = thOf(lig), p = skinAt(skinHit, th, y), run = 0;
  if (!p) return null;
  while (run < back) {
    const th2 = th + sgn * 0.25, q = skinAt(skinHit, th2, y); if (!q) break;
    const dl = len(sub(q, p));
    if (run + dl >= back) { const f = (back - run) / dl; p = add(p, mul(sub(q, p), f)); th += sgn * 0.25 * f; run = back; break; }
    run += dl; p = q; th = th2;
  }
  const C = p, n = nrm([C[0], 0, C[2]]);
  const dir = side === 'medial' ? nrm(sub(lm.pmTibia, lm.adductorTubercle)) : nrm(sub(lm.gerdy, lm.itbBackTop));
  const t = nrm(sub(dir, mul(n, dot(dir, n)))), a = nrm(crs(n, t)), L = def.lengthMM * k, open = def.openMM * k;
  const onSkin = q => skinAt(skinHit, thOf(q), q[1]) || q;
  return { side, C, A: onSkin(sub(C, mul(t, L / 2))), B: onSkin(add(C, mul(t, L / 2))), t, a, n, L, open, th, prm: { backMM: back / k, upMM: up / k } };
}

/** How far inside the opened incision a rest skin point p is: > 0 = inside (cut away), 0 = the wound edge, < 0 = outside. */
export function cutValue(inc, p) {
  const q = sub(p, inc.C), h = dot(q, inc.n);
  if (Math.abs(h) > 0.015) return -1;
  const u = dot(q, inc.t) / (inc.L / 2), v = dot(q, inc.a) / (inc.open / 2);
  return 1 - u * u - v * v;
}

/** Incision warnings (posed structures, posed incision ends A, B): [{ text, id }]. */
export function incisionWarnings(D, inc, A, B) {
  const w = [], seg = [A, B];
  if (inc.side === 'medial') {
    const r = nearest(D, seg, S => S.id === 'saph' || S.branchOf === 'saph' || S.id === 'gsv');
    if (r && r.mm < WARN.backMM) w.push({ id: 'back', text: `Incision too far back: ${r.mm.toFixed(0)} mm from the ${r.name} (it runs ~5 cm behind the adductor tubercle).` });
  } else {
    const r = nearest(D, seg, S => S.id === 'cpn');
    if (r && r.mm < WARN.cpnMM) w.push({ id: 'back', text: `Incision near the common peroneal nerve (${r.mm.toFixed(0)} mm): stay in front of the lateral gastrocnemius, above the biceps heads.` });
  }
  return w;
}

// ---------- spoon retractor ----------
/** The capsule patch point (as built: Cp.base) at angle th (deg) and height y (m): grid lookup with bilinear blend. */
function capsuleAt(Cp, th, y) {
  let tt = th; while (tt < Cp.th0) tt += 360; while (tt > Cp.th0 + 360) tt -= 360;
  const fi = Math.max(0, Math.min(Cp.nTh - 1.001, (tt - Cp.th0) / Cp.dth)), fj = Math.max(0, Math.min(Cp.nY - 1.001, (y * 1000 / (Cp.s || 1) - Cp.y0) / Cp.dy));
  const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, P = Cp.base, at = (ii, jj) => { const o = 3 * (jj * Cp.nTh + ii); return [P[o], P[o + 1], P[o + 2]]; };
  const a = add(mul(at(i, j), 1 - u), mul(at(i + 1, j), u)), b = add(mul(at(i, j + 1), 1 - u), mul(at(i + 1, j + 1), u));
  return add(mul(a, 1 - v), mul(b, v));
}

/**
 * The spoon (knee frame, m) for an incision: a retractor lying on the posterior capsule (offMM outside it, following its
 * shape: a malleable spoon), widthMM round the leg × lengthMM along it, centred slideDeg further back than the incision and
 * upMM above the joint line (behind the posterior horn). It stays with the tibia, as the menisci and their needles do (the assistant holds
 * it there in any knee position). Returns { th0 (deg), y0, r0 (capsule radius there), a, b (half width / length), off, c
 * (centre), n (out), e1 (round the leg), e2 (up), rim (the edge toward the wound), handleEnd (out through the wound centre
 * Cnow, posed) } or null.
 */
export function spoonFrame(D, inc, Cnow) {
  if (!inc) return null;
  const sp = D.spoon, k = D.s / 1000, Cp = { ...D.capsule, s: D.s }, sgn = inc.side === 'medial' ? 1 : -1;
  const th0 = inc.th + sgn * sp.slideDeg, y0 = D.landmarks.jointLineMM[inc.side] + (sp.upMM || 0) * k, Q = capsuleAt(Cp, th0, y0), r0 = Math.hypot(Q[0], Q[2]);
  const F = { Cp, th0, y0, r0, a: sp.widthMM * k / 2, b: sp.lengthMM * k / 2, off: sp.offMM * k };
  const c = spoonPoint(F, 0, 0), n = nrm([c[0], 0, c[2]]), e2 = [0, 1, 0], e1 = nrm(crs(e2, n));
  const du = angGap(thOf(Cnow), th0) * DEG * r0, dv = Cnow[1] - y0, ang = Math.atan2(dv / F.b, du / F.a);
  const rim = spoonPoint(F, F.a * Math.cos(ang), F.b * Math.sin(ang));
  return { ...F, c, n, e1, e2, rim, handleEnd: add(Cnow, mul(nrm(sub(Cnow, rim)), 0.06 * D.s)), th: th0 };
}
const angGap = (th, th0) => { let d = th - th0; while (d > 180) d -= 360; while (d < -180) d += 360; return d; };
/** The spoon's surface point du round the leg (m, + = larger angle) and dv up (m) from its centre. */
export function spoonPoint(sp, du, dv) {
  const q = capsuleAt(sp.Cp, sp.th0 + du / sp.r0 / DEG, sp.y0 + dv), r = Math.hypot(q[0], q[2]) || 1;
  return [q[0] * (1 + sp.off / r), q[1], q[2] * (1 + sp.off / r)];
}

/** First point where the segment a -> b meets the spoon: { t (0..1), p } or null. */
export function spoonHit(sp, a, b) {
  if (!sp) return null;
  const L = len(sub(b, a)), n = Math.max(2, Math.ceil(L / 0.0003)), TH = 0.0003;
  let prev = null;
  for (let k = 0; k <= n; k++) {
    const p = add(a, mul(sub(b, a), k / n)), th = thOf(p), du = angGap(th, sp.th0) * DEG * sp.r0, dv = p[1] - sp.y0;
    const inside = (du / sp.a) ** 2 + (dv / sp.b) ** 2 <= 1;
    let f = 0;
    if (inside) { const q = capsuleAt(sp.Cp, th, p[1]); f = Math.hypot(p[0], p[2]) - Math.hypot(q[0], q[2]) - sp.off; }   // 0 on the spoon
    if (inside && (Math.abs(f) < TH || (prev && prev.inside && Math.sign(prev.f) !== Math.sign(f)))) return { t: k / n, p };
    prev = { inside, f };
  }
  return null;
}

/** The needle path outside the meniscus (knee points from the meniscus exit), cut where the spoon stops it:
 *  { path, stop ({ p, mm } or null: the spoon), mm (length) }. */
export function stopAtSpoon(sp, path) {
  let run = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const h = sp ? spoonHit(sp, path[i], path[i + 1]) : null, L = len(sub(path[i + 1], path[i]));
    if (h) return { path: [...path.slice(0, i + 1), h.p], stop: { p: h.p, mm: (run + L * h.t) * 1000 }, mm: (run + L * h.t) * 1000 };
    run += L;
  }
  return { path, stop: null, mm: run * 1000 };
}

/** Knot warning on tying (Espejo-Baena 2007; Patterson 2019): the incision too far back, or the spoon out and a needle passed
 *  near the structures a knot over the capsule can trap. passes = analysed passes (repairmath analysePass: .outPath). */
export function knotWarning(D, inc, warns, spoonIn, passes) {
  if (!inc) return null;
  const medial = inc.side === 'medial';
  const traps = medial ? S => S.id === 'sart' || S.id === 'gsv' || S.branchOf === 'saph' : S => S.id === 'cpn' || S.id === 'biceps';
  const names = medial ? 'sartorius / saphenous vein / saphenous nerve branch' : 'common peroneal nerve / biceps';
  const back = warns.some(w => w.id === 'back');
  const mine = passes.filter(p => p.outPath && p.capsule && (p.capsule[0] > 0) === medial);   // needles out on the incision's side
  let near = null;
  for (const p of mine) { const r = nearest(D, p.outPath, traps); if (r && (!near || r.mm < near.mm)) near = r; }
  if (back || (!spoonIn && mine.length)) {
    const why = back ? 'incision too far back' : 'spoon out';
    return `Knot may trap ${names} (${why}${near && near.mm < 10 ? `; a needle passed ${Math.max(0, near.mm).toFixed(0)} mm from the ${near.name}` : ''}).`;
  }
  return null;
}
