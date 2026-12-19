// knee-tears step 2A (dev tool, ~1 min): pre-made meniscal tears from the detailed menisci of models/knee/knee.glb.
// Run from tools/parts: `node tears.mjs` (after build_oks008.mjs). Writes:
//   models/knee/tears/<id>.glb   one torn meniscus per tear (Draco). The original triangles are kept; only those the cut
//                                crosses are split; the torn faces are new, fine (0.25 mm) and frayed (fibrous).
//                                TEXCOORD_0 = (w, a/100): w = how much this vertex moves with the torn part (radial: + one lip,
//                                − the other lip), a = its place along the tear (mm). Used by js/tear.js; not a texture.
//   models/knee/tears.json       the list of tears + what js/tear.js needs to move the torn parts (frame, cut line, notch target).
// Tears (SPEC A, step 2 part A): radial, vertical longitudinal (peripheral), bucket-handle (one geometry: undisplaced and
// displaced are its two states). Part B (tools/parts/tears2b.mjs): flap, horizontal cleavage, complex / degenerative.
// Each on the medial or lateral meniscus, at the anterior horn, body or posterior horn. `node tears.mjs flap` = only the tears
// whose id starts with "flap" (only their entries of tears.json are replaced).
// Millimetres here, knee frame (+x medial, +y up the tibia, +z front). `node tears.mjs plan` = only draw the plan (scratch SVG).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { readKnee } from './kneeglb.mjs';
import { plateauFrame, meniscusChart, closestOnLine, lineLen, lineAt, slitCut, edgeCheck, fray, hash, V3 } from './tearcut.mjs';
import { makeFlap, makeHoriz, makeComplex, FLAP, HORIZ, COMPLEX } from './tears2b.mjs';   // knee-tears step 2B

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'models/knee/tears');
const { sub, add, mul, dot, crs, nrm } = V3;

// ---------- the tears (shapes from the arthroscopy literature, sized for this 90 mm knee) ----------
export const MEN = { m: 'meniscus_m', l: 'meniscus_l' };
export const LOC = { post: 0.2, body: 0.5, ant: 0.8 };           // place along the C: 0 = posterior horn tip, 1 = anterior horn tip
export const LOC_NAME = { post: 'posterior horn', body: 'body', ant: 'anterior horn' };
const RADIAL = { depth: 0.6, lambdaMM: 4, gapMM: 2.6, baseOpen: 0.12 };   // cut from the free edge through 60 % of the width
const LONG = { rho: 0.78, lenMM: 18, endMM: 6, inMM: 3, liftDeg: 22 };   // peripheral (outer quarter), 18 mm long
const BUCKET = { rho: 0.66, ends: { post: [0.06, 0.72], body: [0.1, 0.9], ant: [0.28, 0.93] }, endMM: 14, rollDeg: 60, notchMM: 7, transitMM: 3 };

// ---------- helpers ----------
const r2 = x => Math.round(x * 100) / 100;
const r4 = x => Math.round(x * 1e4) / 1e4;
const v2 = p => p.map(r2), v4 = p => p.map(r4);

/** The cut surface of a radial tear at s0: a vertical plane across the meniscus (perpendicular to its midline). */
function radialCut(P, f, ch, s0) {
  const M0 = ch.point(s0, 0.5), a = ch.point(Math.min(1, s0 + 0.01), 0.5), b = ch.point(Math.max(0, s0 - 0.01), 0.5);
  const T2 = (() => { const t = [a[0] - b[0], a[1] - b[1]], l = Math.hypot(...t); return [t[0] / l, t[1] / l]; })();   // toward the anterior horn
  let N = [T2[1], -T2[0]];
  const out = [ch.point(s0, 1.5)[0] - M0[0], ch.point(s0, 1.5)[1] - M0[1]];
  if (N[0] * out[0] + N[1] * out[1] < 0) N = [-N[0], -N[1]];                                                          // outward
  const loc = q => { const d = [q[0] - M0[0], q[1] - M0[1]]; return { a: d[0] * N[0] + d[1] * N[1], g: d[0] * T2[0] + d[1] * T2[1] }; };
  let aIn = Infinity, aOut = -Infinity;
  for (let i = 0; i < P.length; i += 3) { const l = loc(f.to2([P[i], P[i + 1], P[i + 2]])); if (Math.abs(l.g) < 0.6 && Math.abs(l.a) < 20) { aIn = Math.min(aIn, l.a); aOut = Math.max(aOut, l.a); } }
  const a1 = aIn + RADIAL.depth * (aOut - aIn);
  return {
    kind: 'radial', M0, T2, N, aIn, aOut, a1,
    chart: p => { const l = loc(f.to2(p)); return { g: l.g, a: l.a, b: f.h(p), ok: l.a > aIn - 4 && l.a < aOut + 6 }; },
    slit: x => x > aIn - 3 && x < a1,
    surf: (x, b) => f.to3(M0[0] + N[0] * x, M0[1] + N[1] * x, b),
    gMax: 3,
  };
}

/** The cut surface of a longitudinal / bucket-handle tear: a vertical surface along the C at ρ, open from a0 to a1 (mm along it). */
function arcCut(P, f, ch, rho, sA, sB) {
  const L = [];
  for (let s = 0.03; s <= 0.97 + 1e-9; s += 0.0025) L.push(ch.point(s, rho));
  // resample by length (0.5 mm), straight 6 mm past each end so the distance is clean there
  const A0 = lineLen(L), R = [];
  for (let a = 0; a <= A0[A0.length - 1]; a += 0.5) R.push(lineAt(L, A0, a).p);
  const t0 = lineAt(R, lineLen(R), 0).t, A1 = lineLen(R), t1 = lineAt(R, A1, A1[A1.length - 1]).t;
  const S0 = R[0], S1 = R[R.length - 1];
  const line = [[S0[0] - t0[0] * 6, S0[1] - t0[1] * 6], ...R, [S1[0] + t1[0] * 6, S1[1] + t1[1] * 6]], A = lineLen(line);
  // + = outer side (periphery)
  const probe = closestOnLine(line, A, ch.point(0.5, 1.4)), orient = Math.sign(probe.g);
  const aOf = s => closestOnLine(line, A, ch.point(s, rho)).a;
  const a0 = aOf(sA), a1 = aOf(sB);
  return {
    kind: 'arc', line, A, orient, a0, a1, rho,
    chart: p => { const c = closestOnLine(line, A, f.to2(p)); return { g: orient * c.g, a: c.a, b: f.h(p), ok: c.a > A[1] && c.a < A[A.length - 2] }; },
    slit: x => x > a0 && x < a1,
    surf: (x, b) => { const q = lineAt(line, A, x).p; return f.to3(q[0], q[1], b); },
    gMax: 3,
  };
}
const sstep = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
// rotations (row-major 3×3)
const mv = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const mmul = (A, B) => { const C = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C.push(A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c]); return C; };
function rotAxis(k, th) { const c = Math.cos(th), s = Math.sin(th), t = 1 - c, [x, y, z] = k;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; }
const rotAxisVec = w => { const th = Math.hypot(...w); return th < 1e-12 ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : rotAxis(mul(w, 1 / th), th); };
/** Smallest rotation taking unit a to unit b. */
function rotBetween(a, b) { const k = crs(a, b), s = Math.hypot(...k), c = dot(a, b); return s < 1e-9 ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : rotAxis(mul(k, 1 / s), Math.atan2(s, c)); }
/** Rotation vector (axis × angle) of a rotation matrix. */
function rotVec(R) { const c = Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2)), th = Math.acos(c); if (th < 1e-9) return [0, 0, 0];
  const v = [R[7] - R[5], R[2] - R[6], R[3] - R[1]], s = 2 * Math.sin(th); return mul(v, th / s); }

// ---------- plan picture (scratch): top view of both menisci with every cut ----------
async function plan(parts, outFile) {
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="-50 -40 100 75" style="background:#fff">`;
  for (const [mk, key] of Object.entries(MEN)) {
    const m = parts[key], P = Float64Array.from(m.pos, x => x * 1000), f = plateauFrame(P), ch = meniscusChart(P, f);
    const to = p2 => { const p = f.to3(p2[0], p2[1], 0); return [-p[0], -p[2]]; };
    for (let i = 0; i < P.length; i += 9) svg += `<circle cx="${-P[i]}" cy="${-P[i + 2]}" r="0.1" fill="#bbb"/>`;
    for (const rho of [0, 1]) { let d = ''; for (let s = 0; s <= 1.0001; s += 0.01) { const q = to(ch.point(s, rho)); d += `${s ? 'L' : 'M'}${q[0].toFixed(2)},${q[1].toFixed(2)}`; } svg += `<path d="${d}" fill="none" stroke="#666" stroke-width="0.15"/>`; }
    for (const [lk, s0] of Object.entries(LOC)) {
      const rc = radialCut(P, f, ch, s0), A = to([rc.M0[0] + rc.N[0] * rc.aIn, rc.M0[1] + rc.N[1] * rc.aIn]), B = to([rc.M0[0] + rc.N[0] * rc.a1, rc.M0[1] + rc.N[1] * rc.a1]);
      svg += `<line x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}" stroke="red" stroke-width="0.35"/>`;
      const c = arcCut(P, f, ch, LONG.rho, 0, 1), am = closestOnLine(c.line, c.A, ch.point(s0, LONG.rho)).a;
      let d = ''; for (let a = am - LONG.lenMM / 2; a <= am + LONG.lenMM / 2; a += 0.5) { const q = to(lineAt(c.line, c.A, a).p); d += `${d ? 'L' : 'M'}${q[0].toFixed(2)},${q[1].toFixed(2)}`; }
      svg += `<path d="${d}" fill="none" stroke="blue" stroke-width="0.35"/>`;
      const [sa, sb] = BUCKET.ends[lk], bc = arcCut(P, f, ch, BUCKET.rho, sa, sb);
      d = ''; for (let a = bc.a0; a <= bc.a1; a += 0.5) { const q = to(lineAt(bc.line, bc.A, a).p); d += `${d ? 'L' : 'M'}${q[0].toFixed(2)},${q[1].toFixed(2)}`; }
      svg += `<path d="${d}" fill="none" stroke="${{ post: '#0a0', body: '#a0a', ant: '#fa0' }[lk]}" stroke-width="0.2" stroke-dasharray="0.6,0.4"/>`;
    }
    console.log(mk, 'frame n', f.n.map(r4), 'C span', ch.span, 'deg, posterior first', ch.postFirst);
  }
  svg += `<text x="-48" y="-36" font-size="2.2">top view (medial left, front up): red radial, blue longitudinal, dashed bucket (green post, purple body, orange ant)</text></svg>`;
  fs.writeFileSync(outFile, svg);
}

// ---------- one tear ----------
const MAKE2B = { flap: makeFlap, horiz: makeHoriz, complex: makeComplex };   // knee-tears step 2B (tools/parts/tears2b.mjs)
function makeTear(parts, sdf, mk, type, lk) {
  const key = MEN[mk], m = parts[key], P = Float64Array.from(m.pos, x => x * 1000), f = plateauFrame(P), ch = meniscusChart(P, f);
  const s0 = LOC[lk];
  if (MAKE2B[type]) {
    const seed = { m: 1, l: 2 }[mk] * 10 + { post: 1, body: 2, ant: 3 }[lk] + { flap: 100, horiz: 200, complex: 300 }[type];
    const r = MAKE2B[type]({ P, m, f, ch, s0, mk, lk, seed, sdf });
    const json = { id: `${type}-${mk}-${lk}`, type, men: key, loc: lk, file: `tears/${type}-${mk}-${lk}.glb`,
      frame: { o: v4(f.o), n: v4(f.n), ex: v4(f.ex), ez: v4(f.ez) }, ...r.json, counts: { ...r.counts, edges: edgeCheck(r.R.T) } };
    return { json, R: r.R, W: r.W, AA: r.AA };
  }
  const cut = type === 'radial' ? radialCut(P, f, ch, s0)
    : type === 'long' ? (() => { const c0 = arcCut(P, f, ch, LONG.rho, 0, 1), am = closestOnLine(c0.line, c0.A, ch.point(s0, LONG.rho)).a;
      const c = arcCut(P, f, ch, LONG.rho, 0, 1); c.a0 = am - LONG.lenMM / 2; c.a1 = am + LONG.lenMM / 2; c.slit = x => x > c.a0 && x < c.a1; return c; })()
      : arcCut(P, f, ch, BUCKET.rho, ...BUCKET.ends[lk]);
  const R = slitCut(P, m.idx, cut, 0.2);
  // fray: each lip's torn face bulges / sinks toward the cut (its own outward direction)
  const capDir = id => {   // unit vector out of the face of lip `side` at this vertex = toward −side·g
    const inf = R.info[id], p = R.P[id], e = 0.01;
    const n = cut.kind === 'radial' ? f.dir3(cut.T2[0], cut.T2[1]) : (() => { const q = f.to2(p), c = closestOnLine(cut.line, cut.A, q); const nn = [c.t[1] * cut.orient, -c.t[0] * cut.orient]; return f.dir3(nn[0], nn[1]); })();
    void e; return mul(nrm(n), -inf.side);
  };
  fray(R, capDir, type === 'radial' ? 'radial' : 'long', type === 'radial' ? 0.45 : 0.22, { m: 1, l: 2 }[mk] * 10 + { post: 1, body: 2, ant: 3 }[lk]);
  // ragged edge: each lip's cut-edge points pulled back a little into their own lip (a thin, irregular tear line)
  const nb = new Map();
  for (const t of R.T) for (let k = 0; k < 3; k++) { const i = t[k]; if (!nb.has(i)) nb.set(i, []); nb.get(i).push(t[(k + 1) % 3], t[(k + 2) % 3]); }
  R.info.forEach((inf, id) => {
    if (inf.kind !== 'chain') return;
    let near = Infinity; for (const j of nb.get(id) || []) if (j !== id) near = Math.min(near, Math.hypot(...sub(R.P[j], R.P[id])));
    const k = (type === 'radial' ? 0.16 : 0.09) * hash(Math.round(inf.a * 7), Math.round(inf.b * 7), 99);
    R.P[id] = add(R.P[id], mul(capDir(id), -Math.min(k, 0.35 * near)));
  });
  const ec = edgeCheck(R.T);
  // per-vertex: w (moves with the torn part) and a (place along the tear)
  const n = R.P.length, W = new Float32Array(n), AA = new Float32Array(n);
  const json = { id: `${type}-${mk}-${lk}`, type, men: key, loc: lk, file: `tears/${type}-${mk}-${lk}.glb`,
    frame: { o: v4(f.o), n: v4(f.n), ex: v4(f.ex), ez: v4(f.ez) } };
  if (cut.kind === 'radial') {
    const span = cut.a1 - cut.aIn;
    for (let i = 0; i < n; i++) {
      const inf = R.info[i], c = cut.chart(R.P[i]);
      const side = inf.side || (c.g > 0 ? 1 : -1), a = inf.kind === 'orig' ? c.a : inf.a, gg = inf.kind === 'orig' ? c.g : 0;
      const w = a < cut.aIn - 2 ? 0 : Math.max(0, Math.min(1, (cut.a1 - a) / span)) * Math.exp(-Math.abs(gg) / RADIAL.lambdaMM);
      W[i] = w < 0.002 ? 0 : side * w; AA[i] = a;
    }
    json.radial = { M0: v4(f.to3(cut.M0[0], cut.M0[1], 0)), T: v4(f.dir3(...cut.T2)), N: v4(f.dir3(...cut.N)), aIn: r4(cut.aIn), aOut: r4(cut.aOut), a1: r4(cut.a1),
      lambdaMM: RADIAL.lambdaMM, gapMM: RADIAL.gapMM, baseOpen: RADIAL.baseOpen };
    json.dofs = ['lip+', 'lip-'];
  } else {
    const isB = type === 'bucket', E = isB ? BUCKET.endMM : LONG.endMM, a0 = cut.a0, a1 = cut.a1;
    const taper = a => sstep((a - a0) / E) * sstep((a1 - a) / E);
    // the inner part between the tear and the free edge, between the tear's ends, moves (w = taper along it)
    const width = s => ch.rOut(s) - ch.rIn(s);
    for (let i = 0; i < n; i++) {
      const inf = R.info[i], c = cut.chart(R.P[i]), a = inf.kind === 'orig' ? c.a : inf.a;
      const inner = inf.kind === 'orig' ? c.g < 0 && c.ok && -c.g < cut.rho * width(ch.sOf(f.to2(R.P[i]))) + 3 : inf.side === -1 || (inf.kind === 'cap' && inf.side === -1);
      const frag = inner && a > a0 && a < a1 && inf.kind !== 'front' && inf.kind !== 'tip';
      W[i] = frag ? taper(a) : 0; if (W[i] < 0.002) W[i] = 0; AA[i] = a;
    }
    // hinge line (bottom of the torn face) and per-mm bins of the moving part: where it is, which way is inward, where it goes
    const bot = []; for (const chn of R.chains) for (const c of chn) bot.push(c);
    const bins = [];
    const up = f.n;
    for (let a = a0; a <= a1 + 1e-9; a += 1) {
      const L = lineAt(cut.line, cut.A, a), t3 = nrm(f.dir3(L.t[0], L.t[1])), out3 = nrm(f.dir3(L.t[1] * cut.orient, -L.t[0] * cut.orient));
      let bBot = Infinity, bTop = -Infinity;
      for (const c of bot) if (Math.abs(c.a - a) < 0.8) { bBot = Math.min(bBot, c.b); bTop = Math.max(bTop, c.b); }
      if (!Number.isFinite(bBot)) { const pb = bins[bins.length - 1]; bBot = pb ? pb.bBot : 0; bTop = pb ? pb.bTop : 3; }
      const hinge = f.to3(L.p[0], L.p[1], bBot);
      bins.push({ a, hinge, t: t3, inward: mul(out3, -1), bBot, bTop, w: taper(a) });
    }
    // centre of the moving part in each bin (rest)
    const sums = bins.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) if (W[i] > 0) { const k = Math.round(AA[i] - a0); if (k >= 0 && k < bins.length) { const s = sums[k]; s[0] += R.P[i][0]; s[1] += R.P[i][1]; s[2] += R.P[i][2]; s[3]++; } }
    bins.forEach((b, k) => { const s = sums[k]; b.cen = s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : add(b.hinge, mul(b.inward, 2)); });
    // each bin moves rigidly at full state: turn by omega (rotation vector) about its centre, centre to cenT. Both are
    // already scaled by the bin's taper w (attached ends stay). js/tearmath.js fragPose scales them by the state σ.
    const binPts = bins.map(() => []);
    for (let i = 0; i < n; i++) if (W[i] > 0.05) { const k = Math.round(AA[i] - a0); if (k >= 0 && k < bins.length && hash(i, 3, 5) < 0.3) binPts[k].push(R.P[i]); }
    const T = sdf.fields.tibia, Fm = sdf.fields.femur;
    let full;   // per bin { R (3×3 at full move, before the taper), C (target centre before the taper) }
    if (isB) {
      // displaced: the handle follows a smooth path from its back attachment, through the intercondylar notch (beside the
      // cruciates, over the tibial spines), to its front attachment, about as long as the handle; each section turns to
      // follow the path and rolls (inner edge up)
      const sx = mk === 'm' ? 1 : -1, xN = sx * BUCKET.notchMM, P0 = bins[0].cen, P3 = bins[bins.length - 1].cen, L = a1 - a0;
      const yN = Math.max(P0[1], P3[1]) + 2;
      const N1 = [xN, yN, P0[2] + 0.3 * (P3[2] - P0[2])], N2 = [xN, yN, P3[2] - 0.3 * (P3[2] - P0[2])];
      const curve = lam => { const P1 = add(P0, mul(sub(N1, P0), lam)), P2 = add(P3, mul(sub(N2, P3), lam)), pts = [];
        for (let k = 0; k <= 200; k++) { const t = k / 200, u = 1 - t; pts.push(add(add(mul(P0, u * u * u), mul(P1, 3 * u * u * t)), add(mul(P2, 3 * u * t * t), mul(P3, t * t * t)))); }
        const A = [0]; for (let k = 1; k < pts.length; k++) A.push(A[k - 1] + Math.hypot(...sub(pts[k], pts[k - 1]))); return { pts, A }; };
      let lo = 0, hi = 2.2;   // as far into the notch as the handle's length allows (path ≤ 98 % of the handle)
      if (curve(hi).A[200] <= 0.98 * L) lo = hi;
      else for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; if (curve(mid).A[200] <= 0.98 * L) lo = mid; else hi = mid; }
      const cv = curve(lo), Lc = cv.A[200];
      const at = x => { let k = 0; while (k < 199 && cv.A[k + 1] < x) k++; const t = (x - cv.A[k]) / (cv.A[k + 1] - cv.A[k] || 1); return { p: add(cv.pts[k], mul(sub(cv.pts[k + 1], cv.pts[k]), t)), t: nrm(sub(cv.pts[k + 1], cv.pts[k])) }; };
      full = bins.map(b => {
        const c = at((b.a - a0) / L * Lc), Rm = rotBetween(b.t, c.t), u2 = mv(Rm, b.inward), k = nrm(crs(u2, up));
        return { R: mmul(rotAxis(k, BUCKET.rollDeg * Math.PI / 180), Rm), C: c.p };
      });
      json.bucket = { rollDeg: BUCKET.rollDeg, transitMM: BUCKET.transitMM, notchXmm: xN, pathMM: r2(Lc), handleMM: r2(L), intoNotch: r2(lo) };
    } else {
      // longitudinal: the inner part turns about the bottom of the torn face (inner edge rises) and slides 3 mm inward
      full = bins.map(b => { const Rm = rotAxis(nrm(crs(b.inward, up)), LONG.liftDeg * Math.PI / 180);
        return { R: Rm, C: add(add(b.hinge, mv(Rm, sub(b.cen, b.hinge))), mul(b.inward, LONG.inMM)) }; });
      json.long = { liftDeg: LONG.liftDeg, inMM: LONG.inMM };
    }
    bins.forEach((b, k) => { const om = rotVec(full[k].R); b.omega = mul(om, b.w); b.cenT = add(b.cen, mul(sub(full[k].C, b.cen), b.w)); });
    // keep each section 0.4 mm above the tibia (+ cartilage) at full move: lift it along the meniscus "up"
    const moveP = (p, b) => add(b.cenT, mv(rotAxisVec(b.omega), sub(p, b.cen)));
    bins.forEach((b, k) => {
      let minT = Infinity, minF = Infinity;
      for (const p of binPts[k]) { const qm = moveP(p, b).map(x => x / 1000); minT = Math.min(minT, T.dist(...qm) * 1000); minF = Math.min(minF, Fm.dist(...qm) * 1000); }
      b.lift = Number.isFinite(minT) ? Math.max(0, 0.4 - minT) : 0; b.minF = minF;
    });
    const Ls = bins.map((b, k) => { let s = 0; for (let j = Math.max(0, k - 3); j <= Math.min(bins.length - 1, k + 3); j++) s = Math.max(s, bins[j].lift); return s; });
    bins.forEach((b, k) => { b.cenT = add(b.cenT, mul(up, Ls[k])); });
    bins.forEach(b => { let minF = Infinity; for (const p of binPts[bins.indexOf(b)]) minF = Math.min(minF, Fm.dist(...moveP(p, b).map(x => x / 1000)) * 1000); b.minF = minF; });
    json.frag = { a0: r4(a0), a1: r4(a1), endMM: E, rho: cut.rho, orient: cut.orient,
      line: cut.line.map(q => v4(f.to3(q[0], q[1], 0))),   // the cut line in the meniscus plane (3-D, knee frame)
      bins: bins.map(b => ({ a: r2(b.a), cen: v4(b.cen), cenT: v4(b.cenT), omega: b.omega.map(x => +x.toFixed(6)), w: r4(b.w),
        hMM: r2(Math.max(1, b.bTop - b.bBot)), femurMM: Number.isFinite(b.minF) ? r2(b.minF) : null })) };
    json.dofs = [type === 'bucket' ? 'displace' : 'lift'];
  }
  json.counts = { verts: n, tris: R.T.length, origTris: m.idx.length / 3, capVerts: R.caps[1].length + R.caps[-1].length,
    movingVerts: W.reduce((s, w) => s + (w !== 0), 0), edges: ec };
  return { json, R, W, AA };
}

// ---------- GLB writer (Draco; positions 16 bit, the (w, a) pair 14 bit) ----------
const io = new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(), 'draco3d.decoder': await draco3d.createDecoderModule() });
async function writeTearGLB(file, name, R, W, AA) {
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('tear');
  doc.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({ method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER, quantizationBits: { POSITION: 16, TEXCOORD: 14 } });
  const V = new Float32Array(R.P.length * 3), UV = new Float32Array(R.P.length * 2);
  R.P.forEach((p, i) => { V[3 * i] = p[0] / 1000; V[3 * i + 1] = p[1] / 1000; V[3 * i + 2] = p[2] / 1000; UV[2 * i] = W[i]; UV[2 * i + 1] = AA[i] / 100; });
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(V).setBuffer(buf))
    .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(UV).setBuffer(buf))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(R.T.flat())).setBuffer(buf));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  const glb = await io.writeBinary(doc);
  fs.writeFileSync(file, glb);
  return glb.length;
}

// ---------- main ----------
const { parts, sdf } = await readKnee();
if (process.argv[2] === 'plan') {
  await plan(parts, process.argv[3] || '/tmp/tear_plan.svg');
} else {
  fs.mkdirSync(OUT, { recursive: true });
  const list = [];
  const only = process.argv[2];
  for (const type of ['radial', 'long', 'bucket', 'flap', 'horiz', 'complex']) for (const mk of ['m', 'l']) for (const lk of ['post', 'body', 'ant']) {
    const id = `${type}-${mk}-${lk}`;
    if (only && !id.startsWith(only)) continue;
    const { json, R, W, AA } = makeTear(parts, sdf, mk, type, lk);
    json.bytes = await writeTearGLB(path.join(OUT, `${id}.glb`), MEN[mk], R, W, AA);
    const e = json.counts.edges;
    console.log(`${id}: ${json.counts.tris} triangles (meniscus ${json.counts.origTris}), torn faces ${json.counts.capVerts} points, moving ${json.counts.movingVerts}, ` +
      `${(json.bytes / 1024).toFixed(0)} KB, edges open ${e.open} / non-manifold ${e.nonManifold} / flipped ${e.inconsistent}`);
    if (e.open || e.nonManifold || e.inconsistent) throw new Error(`${id}: the torn meniscus is not a clean closed surface`);
    list.push(json);
  }
  if (only && list.length) {   // knee-tears step 2B: a partial run updates its own entries of tears.json (the others stay)
    const file = path.join(ROOT, 'models/knee/tears.json'), doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const t of list) { const i = doc.tears.findIndex(x => x.id === t.id); if (i >= 0) doc.tears[i] = t; else doc.tears.push(t); }
    fs.writeFileSync(file, JSON.stringify(doc));
    console.log(`tears.json: ${list.length} of ${doc.tears.length} tears updated`);
  }
  if (!only) {
    const doc = { note: 'knee-tears steps 2A + 2B: pre-made meniscal tears (tools/parts/tears.mjs, tears2b.mjs). mm, knee frame (+x medial, +y up, +z front).',
      types: { radial: 'Radial', long: 'Vertical longitudinal (peripheral)', bucket: 'Bucket-handle', flap: 'Flap (oblique, flips under)',
        horiz: 'Horizontal cleavage', complex: 'Complex / degenerative' }, menisci: MEN, locations: LOC_NAME,
      params: { RADIAL, LONG, BUCKET, FLAP, HORIZ, COMPLEX }, tears: list };
    fs.writeFileSync(path.join(ROOT, 'models/knee/tears.json'), JSON.stringify(doc));
    console.log(`tears.json: ${list.length} tears`);
  }
}
