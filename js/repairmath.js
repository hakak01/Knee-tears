// knee-tears repair R1: the shared repair engine, maths only (plain JS, no three.js; Node-tested by tests/repair.test.mjs).
// SPEC "Repair module" R1. Repairable tears: vertical longitudinal, bucket-handle (only reduced), radial (js/tearmath.js models).
// Frames: a needle PATH comes in the knee frame (metres, +x medial, +y up, +z front, the knee as posed now); the torn meniscus
// is asked in its REST frame (as built: knee frame + the meniscus slide shiftZ along z, as js/tear.js toRest does).
//  - analysePass(): walks the path (0.2 mm steps) through the tear-aware distance (tearmath tearDist, with tied stitches held).
//    Records where the needle enters and leaves the meniscus, the surface it entered (upper = femoral, lower = tibial, edge),
//    whether it CROSSES THE TEAR (through the moving part and the fixed rim: longitudinal / bucket-handle; through both lips:
//    radial), the bite on each side (mm from the tear, in the meniscus plane), the angle to the tear line (90 = straight
//    across), the capsule exit (the joint cavity wall of js/soft.js + REPAIR.capsuleMM; approximate) and, from R2, the skin.
//  - makeStitch(): 2 passes. Vertical = one upper + one lower pass within 2 mm of each other along the tear; horizontal = both
//    on one surface; otherwise oblique. It holds the tear only if both passes cross it.
//  - spacingOf(): distance along the tear to the neighbouring stitches; aim 3-5 mm (Chahla 2016; Menge 2016).
//  - holdFn(): tied stitches hold the tear closed within 2.5 mm (along the tear) of where they cross it (fading to free over
//    the next 0.5 mm, so the drawn mesh does not crack); js/tearmath.js applies it (m.hold).
//  - needleBuzz(): buzz only while a needle tip is inside the meniscus and moving (same rule as the probe on the meniscus).
//  - debugPasses(): the two passes of a vertical mattress stitch at one place on a longitudinal / bucket-handle tear.
//  - loopPath(): the suture between a stitch's two bites, pulled tight round the tissue (drawn by js/repair.js).
//  - repair R3: past the meniscus the needle may meet the spoon retractor (it stops there: safe); the nearest danger
//    structure (nerve / vessel, js/dangermath.js) to the needle outside the meniscus, and the nearest nerve to the capsule
//    exit (Atbasi 2019 measured this: needle exit to nerve).
import { tearDist, fragLocal, fragLineAt, radialLocal, V } from './tearmath.js';
import { MEN_BUZZ } from './contactmath.js';
import { nearest, nearestTo, stopAtSpoon } from './dangermath.js';   // repair R3

const { sub, add, mul, dot, crs, nrm } = V;
const len = a => Math.hypot(a[0], a[1], a[2]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sstep = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

export const REPAIR = {
  stepM: 0.0002,        // path sampling step
  vertMM: 2,            // vertical stitch: upper + lower bites within 2 mm along the tear
  holdMM: 2.5,          // a tied stitch holds the tear closed this far along it (each side of where it crosses)
  rampMM: 0.5,          // ...then free again over this distance (a smooth edge for the drawn mesh)
  aimMM: [3, 5],        // stitch spacing aim (Chahla 2016; Menge 2016)
  capsuleMM: 2,         // capsule exit = this far beyond the joint cavity wall (the capsule's thickness; approximate)
  surfDot: 0.35,        // entry normal · meniscus up > this = upper (femoral) surface, < −this = lower (tibial), else edge
  gapMM: 3,             // a needle may cross an open tear gap this wide and still "cross the tear"
  cutMM: 1,             // the crossing must be this close to the torn faces (not across the end of the fragment)
  reduced: 0.02,        // bucket-handle: passes count only with its state below this (in place)
  skinReachMM: 150,     // repair R2: the needle line is followed this far past the path's end to find the skin exit
};
export const REPAIRABLE = { long: 1, bucket: 1, radial: 1 };   // tear model types this version repairs
export const SIDE_NAME = { move: 'inner part', rim: 'rim', plus: 'front lip', minus: 'back lip' };
export const SURF_NAME = { upper: 'upper (femoral)', lower: 'lower (tibial)', edge: 'edge' };

/** Where a rest point is relative to the tear: { a (along the tear, m; = the mesh's along-tear place), g (m, from the tear
 *  in the meniscus plane: + = rim side / front lip), torn (a within the torn stretch), tan (tear line direction), out (+g) }. */
export function tearLocal(m, p) {
  if (m.radial) {
    const r = m.radial, L = radialLocal(r, p);
    return { a: L.a, g: L.g, torn: L.a < r.a1 && L.a > r.aIn - 0.003 * (m.k / 0.001), tan: r.N, out: r.T };
  }
  const F = m.frag, c = fragLocal(m, p), at = fragLineAt(m, c.a);
  return { a: c.a, g: c.g, torn: c.a > F.a0 && c.a < F.a1, tan: at.t, out: mul(nrm(crs(m.n, at.t)), F.orient) };
}

/** Central-difference gradient of f (rest point -> m) at p. */
function grad(f, p, h = 0.00015) {
  const g = [0, 1, 2].map(i => { const a = p.slice(), b = p.slice(); a[i] += h; b[i] -= h; return (f(a) - f(b)) / (2 * h); });
  return nrm(g);
}
const surfOf = (m, nrmv) => { const k = dot(nrmv, m.n); return k > REPAIR.surfDot ? 'upper' : k < -REPAIR.surfDot ? 'lower' : 'edge'; };

/**
 * One needle pass. env = { m (tear model), state (tear state now), men (rest point -> intact menisci field), shiftZ (m),
 * cavity (knee point -> joint cavity distance m, or null), skinHit ((a, b) knee segment -> { t, p } first skin crossing, or null:
 * repair R2, js/skin.js hit) }. path = knee-frame points.
 * Returns { ok, why, entry, exit ({ k: knee point, r: rest point, surface }), surface (on the joint side), a (along-tear place
 * of the joint-side bite), joint (the joint-side bite { k, r }), cross (null or { r, k, a, angleDeg, bites: [{ side, mm }, …] }),
 * crosses, inMM (length inside the meniscus), capsule (knee point or null), capsuleMM (from the meniscus exit), skin (knee point
 * or null: R2), skinMM (along the needle from the meniscus), track
 * (rest points inside the meniscus, joint-side bite first, every 0.5 mm) }.
 */
export function analysePass(env, path) {
  const { m, state, men } = env, z = env.shiftZ || 0;
  if (!m || !REPAIRABLE[m.type]) return { ok: false, why: 'no repairable tear (longitudinal, bucket-handle in place or radial)' };
  if (m.type === 'bucket' && state[0] > REPAIR.reduced) return { ok: false, why: 'the bucket-handle is not reduced: put it back in place first' };
  const rest = k => [k[0], k[1], k[2] + z], knee = r => [r[0], r[1], r[2] - z];
  const D = r => tearDist(m, state, r, men);
  // samples along the path
  const S = [];
  let t0 = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], L = len(sub(b, a)), n = Math.max(1, Math.ceil(L / REPAIR.stepM));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const k3 = lerp(a, b, k / n), r = rest(k3), res = D(r);
      S.push({ k: k3, r, t: t0 + L * k / n, res, in: res.d < 0 });
    }
    t0 += L;
  }
  const runs = [];
  for (let i = 0; i < S.length; i++) {
    if (!S[i].in) continue;
    if (runs.length && runs[runs.length - 1][1] === i - 1) runs[runs.length - 1][1] = i; else runs.push([i, i]);
  }
  if (!runs.length) return { ok: false, why: 'the needle misses the meniscus', crosses: false };
  // the surface crossing between sample i (one side) and j (the other), by bisection on "inside"
  const edge = (i, j) => {
    if (i < 0 || j >= S.length) return { k: S[Math.max(0, Math.min(S.length - 1, i < 0 ? j : i))].k, t: S[Math.max(0, Math.min(S.length - 1, i < 0 ? j : i))].t };
    let lo = S[i], hi = S[j], a = 0, b = 1;
    const inLo = lo.in;
    for (let it = 0; it < 10; it++) { const c = (a + b) / 2, r = rest(lerp(lo.k, hi.k, c)); if ((D(r).d < 0) === inLo) a = c; else b = c; }
    const c = (a + b) / 2;
    return { k: lerp(lo.k, hi.k, c), t: lo.t + (hi.t - lo.t) * c };
  };
  const runEdges = runs.map(([s, e]) => ({ s: edge(s - 1, s), e: edge(e, e + 1), i0: s, i1: e }));
  const ent = runEdges[0].s, ext = runEdges[runEdges.length - 1].e;
  const surfAt = k => surfOf(m, grad(r => D(r).d, rest(k)));
  const entry = { k: ent.k, r: rest(ent.k), surface: surfAt(ent.k), t: ent.t };
  const exit = { k: ext.k, r: rest(ext.k), surface: surfAt(ext.k), t: ext.t };
  // side of each inside sample (the moved tissue is read at its rest point q)
  const sideOf = s => {
    if (m.radial) { const p = s.res.part; return p === 'lip+' ? 'plus' : p === 'lip-' ? 'minus' : tearLocal(m, s.res.q || s.r).g >= 0 ? 'plus' : 'minus'; }
    return s.res.part === 'frag' ? 'move' : 'rim';
  };
  const runOf = i => runEdges.find(R => i >= R.i0 && i <= R.i1);
  let cross = null, last = -1;
  for (let i = runs[0][0]; i <= runs[runs.length - 1][1] && !cross; i++) {
    const s = S[i]; if (!s.in) continue;
    s.side = sideOf(s);
    if (last >= 0 && S[last].side !== s.side && s.t - S[last].t <= REPAIR.gapMM * 0.001 + REPAIR.stepM * 1.01) {
      // the side change: bisection on the side when the two samples touch, else half way across the gap
      let kx;
      if (i === last + 1) {
        let a = 0, b = 1;
        for (let it = 0; it < 10; it++) { const c = (a + b) / 2, r = rest(lerp(S[last].k, s.k, c)), x = { r, res: D(r) }; if (sideOf(x) === S[last].side) a = c; else b = c; }
        kx = lerp(S[last].k, s.k, (a + b) / 2);
      } else kx = lerp(S[last].k, s.k, 0.5);
      const rx = rest(kx), Lx = tearLocal(m, rx), L1 = tearLocal(m, S[last].res.q || S[last].r), L2 = tearLocal(m, s.res.q || s.r);
      const cut = REPAIR.cutMM * 0.001 * (m.k / 0.001);
      const real = m.radial ? Lx.torn : Lx.torn && Math.abs(L1.g) < cut && Math.abs(L2.g) < cut;
      if (real) {
        const R1 = runOf(last), R2 = runOf(i), b1 = R1.s.k, b2 = R2.e.k, g1 = tearLocal(m, rest(b1)).g, g2 = tearLocal(m, rest(b2)).g;
        const d = nrm(sub(s.k, S[last].k)), dp = sub(d, mul(m.n, dot(d, m.n))), tp = nrm(sub(Lx.tan, mul(m.n, dot(Lx.tan, m.n))));
        const angleDeg = len(dp) < 0.25 ? null : Math.acos(Math.min(1, Math.abs(dot(nrm(dp), tp)))) * 180 / Math.PI;
        cross = { k: kx, r: rx, a: Lx.a, angleDeg, steep: len(dp) < 0.25,
          bites: [{ side: S[last].side, mm: Math.abs(g1) * 1000, k: b1 }, { side: s.side, mm: Math.abs(g2) * 1000, k: b2 }] };
      }
    }
    last = i;
  }
  // the joint-side bite: on the inner part (longitudinal / bucket-handle) or where the needle came in (radial / no crossing)
  let joint = entry;
  if (cross && !m.radial) { const b = cross.bites.find(x => x.side === 'move'); if (b) joint = { k: b.k, r: rest(b.k) }; }
  else if (cross) joint = { k: cross.bites[0].k, r: rest(cross.bites[0].k) };
  const jointSurf = joint === entry ? entry.surface : surfAt(joint.k);
  // inside length, and the track (inside the meniscus, joint-side bite first)
  let inMM = 0;
  for (const R of runEdges) inMM += (R.e.t - R.s.t) * 1000;
  const track = [];
  for (let i = runs[0][0]; i <= runs[runs.length - 1][1]; i++) {
    if (!track.length || S[i].t - track[track.length - 1].t >= 0.0005) track.push(S[i]);
  }
  let tr = [entry.r, ...track.map(s => s.r), exit.r];
  const dj = x => len(sub(x, joint.r));
  if (dj(tr[tr.length - 1]) < dj(tr[0])) tr = tr.reverse();
  // capsule exit (beyond the meniscus on the far side; else before it: a needle from outside)
  let capsule = null, capsuleMM = null;
  if (env.cavity) {
    const cap = REPAIR.capsuleMM * 0.001, out = k => { const c = env.cavity(k); return c !== null && c >= cap; };
    const after = S.findIndex((s, i) => i > runs[runs.length - 1][1] && out(s.k));
    let j = after, dir = 1;
    if (j < 0) { dir = -1; for (let i = runs[0][0] - 1; i >= 0; i--) if (out(S[i].k)) { j = i; break; } }
    if (j >= 0) {
      const i = j - dir, A = S[i], B = S[j];
      let a = 0, b = 1;
      for (let it = 0; it < 10; it++) { const c = (a + b) / 2; if (out(lerp(A.k, B.k, c))) b = c; else a = c; }
      capsule = lerp(A.k, B.k, (a + b) / 2);
      capsuleMM = Math.abs(A.t + (B.t - A.t) * (a + b) / 2 - (dir > 0 ? exit.t : entry.t)) * 1000;
    }
  }
  // repair R2: skin exit = where the needle line crosses the skin (env.skinHit(a, b) -> { t, p } or null; js/skin.js hit):
  // after the meniscus along the rest of the path, then straight on (REPAIR.skinReachMM) in its last direction; else (a
  // needle from outside) the crossing before the meniscus nearest to it. skinMM = along the needle from the meniscus.
  let skin = null, skinMM = null;
  if (env.skinHit) {
    const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + len(sub(path[i], path[i - 1])));
    const last = path[path.length - 1], dirEnd = nrm(sub(last, path[path.length - 2]));
    const walk = pts => {
      let run = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const h = env.skinHit(pts[i], pts[i + 1]), L = len(sub(pts[i + 1], pts[i]));
        if (h) return { p: h.p, mm: (run + L * h.t) * 1000 };
        run += L;
      }
      return null;
    };
    let h = walk([exit.k, ...path.filter((_, i) => cum[i] > exit.t), add(last, mul(dirEnd, REPAIR.skinReachMM * 0.001))]);
    if (!h) h = walk([entry.k, ...path.filter((_, i) => cum[i] < entry.t).reverse()]);
    if (h) { skin = h.p; skinMM = h.mm; }
  }
  // repair R3: the needle outside the meniscus (from its exit, along the path, straight on to the skin exit or skinReachMM):
  // the spoon (env.spoon, js/dangermath.js spoonFrame) stops it; env.danger (posed structures): the nearest nerve / vessel
  // to it (near: name, mm to its surface, touch) and the nearest nerve to the capsule exit (exitNerve).
  const o = (env.spoon || env.danger) ? outside(env, path, exit, capsule, skinMM) : { outPath: null, stop: null, near: null, exitNerve: null };
  const { outPath, stop, near, exitNerve } = o;
  return { ok: true, why: '', entry, exit, joint, surface: jointSurf, a: tearLocal(m, joint.r).a, cross, crosses: !!cross, inMM,
    capsule, capsuleMM, skin, skinMM, outPath, stop, safe: !!stop, near, exitNerve, track: tr, knee: tr.map(knee) };
}

/** repair R3: the needle outside the meniscus: from the meniscus exit (exit.t along the path) along the path, straight on to
 *  the skin exit (skinMM from the meniscus; else REPAIR.skinReachMM). The spoon (env.spoon) stops it: { outPath, stop
 *  ({ p, mm } or null), near (nearest nerve / vessel to it: { name, mm, touch }), exitNerve (nearest nerve to the capsule
 *  exit) }. Also used to redo a pass when the spoon or the incision changes (js/repair.js refreshOut). */
export function outside(env, path, exit, capsule, skinMM) {
  const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + len(sub(path[i], path[i - 1])));
  const last = path[path.length - 1], dirEnd = nrm(sub(last, path[path.length - 2]));
  let pts = [exit.k, ...path.filter((_, i) => cum[i] > exit.t), add(last, mul(dirEnd, REPAIR.skinReachMM * 0.001))];
  if (skinMM !== null && skinMM !== undefined) pts = cutAt(pts, skinMM * 0.001);
  const s = stopAtSpoon(env.spoon || null, pts);
  let near = null, exitNerve = null;
  if (env.danger) {
    near = nearest(env.danger, s.path);
    if (capsule) { exitNerve = nearestTo(env.danger, capsule, S => S.kind === 'nerve'); if (exitNerve) delete exitNerve.S; }
  }
  return { outPath: s.path, stop: s.stop, near, exitNerve };
}

/** A polyline cut L (m) along it from its start. */
function cutAt(pts, L) {
  const out = [pts[0]];
  let run = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = len(sub(pts[i], pts[i - 1]));
    if (run + d >= L) { out.push(lerp(pts[i - 1], pts[i], (L - run) / Math.max(d, 1e-12))); return out; }
    out.push(pts[i]); run += d;
  }
  return out;
}

/** A stitch from two passes. Holds the tear (when tied) only if both cross it; lo..hi = where it crosses (along the tear). */
export function makeStitch(m, p1, p2) {
  const s1 = p1.surface, s2 = p2.surface, da = Math.abs(p1.a - p2.a), ul = { upper: 1, lower: 1 };
  const kind = s1 !== s2 && ul[s1] && ul[s2] && da <= REPAIR.vertMM * 0.001 + 1e-9 ? 'vertical' : s1 === s2 ? 'horizontal' : 'oblique';
  const holds = !!(p1.cross && p2.cross), ca = holds ? [p1.cross.a, p2.cross.a] : [p1.a, p2.a];
  const warn = [];
  [p1, p2].forEach((p, i) => { if (!p.cross) warn.push(`pass ${i + 1} does not cross the tear`); });
  if (!holds) warn.push('it will not hold the tear');
  if (s1 !== s2 && kind === 'oblique' && ul[s1] && ul[s2]) warn.push(`upper and lower bites ${(da * 1000).toFixed(1)} mm apart along the tear (vertical: within ${REPAIR.vertMM} mm)`);
  return { kind, passes: [p1, p2], holds, a: (ca[0] + ca[1]) / 2, lo: Math.min(ca[0], ca[1]), hi: Math.max(ca[0], ca[1]), alongMM: da * 1000, tied: false, warn };
}

/** Spacing of each stitch to its neighbours along the tear (mm): [{ prevMM, nextMM, ok }] in the order given. */
export function spacingOf(stitches) {
  const ord = stitches.map((s, i) => ({ a: s.a, i })).sort((x, y) => x.a - y.a), out = stitches.map(() => ({ prevMM: null, nextMM: null, ok: true }));
  const [lo, hi] = REPAIR.aimMM;
  ord.forEach((o, k) => {
    const r = out[o.i];
    if (k > 0) r.prevMM = (o.a - ord[k - 1].a) * 1000;
    if (k < ord.length - 1) r.nextMM = (ord[k + 1].a - o.a) * 1000;
    r.ok = [r.prevMM, r.nextMM].every(x => x === null || (x >= lo - 0.05 && x <= hi + 0.05));
  });
  return out;
}

/** The hold of the tied stitches: a -> 0..1 (1 = held closed), or null when none holds. */
export function holdFn(stitches) {
  const H = REPAIR.holdMM * 0.001, R = REPAIR.rampMM * 0.001;
  const Z = stitches.filter(s => s.tied && s.holds).map(s => [s.lo - H, s.hi + H]);
  if (!Z.length) return null;
  return a => {
    let h = 0;
    for (const [lo, hi] of Z) {
      const d = a < lo ? lo - a : a > hi ? a - hi : 0;
      if (d === 0) return 1;
      if (d < R) h = Math.max(h, 1 - sstep(d / R));
    }
    return h;
  };
}

/** Needle haptics: [strength, ms] while the tip is inside the meniscus (dMM < 0) and moving, else null. */
export function needleBuzz(dMM, speedMMs) {
  if (!(dMM < 0) || !(speedMMs > MEN_BUZZ.slideMMs)) return null;
  return [Math.min(0.6, 0.25 + speedMMs / 200), 30];
}

/** The meniscus along the up direction n through rest point b (±10 mm): { lo, hi (rest points on its lower / upper surface),
 *  T (thickness, m) } of the inside stretch nearest b's height, or null. dist = rest point -> m. */
function column(dist, b, n) {
  let best = null, cur = null;
  for (let h = -0.01; h <= 0.01 + 1e-9; h += 0.0001) {
    const p = add(b, mul(n, h)), inside = dist(p) < 0;
    if (inside) { if (!cur) cur = [h, h]; else cur[1] = h; }
    if ((!inside || h > 0.0099) && cur) { if (!best || cur[1] - cur[0] > best[1] - best[0]) best = cur; cur = null; }
  }
  if (!best) return null;
  const fine = (h0, h1) => { let a = h0, b2 = h1; const i0 = dist(add(b, mul(n, a))) < 0; for (let it = 0; it < 12; it++) { const c = (a + b2) / 2; if ((dist(add(b, mul(n, c))) < 0) === i0) a = c; else b2 = c; } return (a + b2) / 2; };
  const lo = fine(best[0] - 0.0001, best[0]), hi = fine(best[1], best[1] + 0.0001);
  return { lo: add(b, mul(n, lo)), hi: add(b, mul(n, hi)), T: hi - lo };
}

/**
 * Debug: the two passes (rest frame) of a vertical mattress stitch at along-tear place a of a longitudinal / bucket-handle
 * tear, as an inside-out needle would make them: one into the UPPER surface of the inner part biteMM from the tear, one into
 * its LOWER surface; each crosses the tear (upper at 65 %, lower at 30 % of the rim's height there) and runs on outMM past it
 * (through the rim and the capsule). dist = rest point -> m (the torn meniscus now). Returns [upper, lower] or null.
 */
export function debugPasses(m, dist, a, o = {}) {
  if (!m.frag) return null;
  const bite = (o.biteMM ?? 3) * 0.001, out = (o.outMM ?? 28) * 0.001, back = (o.backMM ?? 4) * 0.001;
  const L = fragLineAt(m, a), n = m.n, ow = mul(nrm(crs(n, L.t)), m.frag.orient);
  const cIn = column(dist, add(L.p, mul(ow, -bite)), n), cT = column(dist, add(L.p, mul(ow, 0.0004)), n);
  if (!cIn || !cT) return null;
  const pass = (E, X) => { const d = nrm(sub(X, E)); return [add(E, mul(d, -back)), add(X, mul(d, out))]; };
  return [pass(cIn.hi, add(cT.lo, mul(n, 0.65 * cT.T))), pass(cIn.lo, add(cT.lo, mul(n, 0.3 * cT.T)))];
}

/**
 * The suture between a stitch's two bites A and B (rest points on the surface), pulled tight round the tissue: on one
 * surface = straight, pushed out of the tissue; upper to lower = round the free edge (the `inward` side): rays from half way
 * between A and B, turning from A through inward to B, each stopped where it leaves the tissue. off = how far the suture's
 * centre stays off the surface. dist = rest point -> m. Returns rest points (A first, B last), at most ~0.5 mm apart.
 */
export function loopPath(dist, A, B, sameSurface, inward, off = 0.0002) {
  const push = p => {
    for (let it = 0; it < 5; it++) { const d = dist(p); if (d >= off - 0.00002) break; p = add(p, mul(grad(dist, p, 0.0001), off - d)); }
    return p;
  };
  let out = [];
  if (sameSurface) {
    const n = Math.max(2, Math.ceil(len(sub(B, A)) / 0.0004));
    for (let k = 0; k <= n; k++) out.push(k === 0 ? A : k === n ? B : push(lerp(A, B, k / n)));
  } else {
    const C = lerp(A, B, 0.5), e1 = nrm(sub(A, B)), e2 = nrm(sub(inward, mul(e1, dot(inward, e1)))), N = 48;
    out.push(A);
    for (let k = 1; k < N; k++) {
      const th = Math.PI / 2 - Math.PI * k / N, dir = add(mul(e2, Math.cos(th)), mul(e1, Math.sin(th)));
      let r = 0;
      while (r < 0.02 && dist(add(C, mul(dir, r))) < off) r += 0.0001;
      let lo = Math.max(0, r - 0.0001), hi = r;
      for (let it = 0; it < 8; it++) { const c = (lo + hi) / 2; if (dist(add(C, mul(dir, c))) < off) lo = c; else hi = c; }
      out.push(add(C, mul(dir, hi)));
    }
    out.push(B);
  }
  // no long steps: fill them (a few rounds)
  for (let round = 0; round < 4; round++) {
    const o2 = [out[0]];
    for (let i = 1; i < out.length; i++) { if (len(sub(out[i], out[i - 1])) > 0.0005) o2.push(push(lerp(out[i - 1], out[i], 0.5))); o2.push(out[i]); }
    if (o2.length === out.length) break;
    out = o2;
  }
  return out;
}
