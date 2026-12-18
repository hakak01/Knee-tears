// Kn33-box phase 3 dev tool: tour stops (js/tourmath.js STOPS) and drill targets (js/trimath.js DRILL) for THIS knee.
// For each stop: candidate surface points of the right part (as built, knee frame); each is moved to the knee position the
// stop is meant for (js/posefit.js solvePose with the oks003 motion table; menisci slide, ACL / PCL straight blend as in
// js/knee.js) and scored by how many scope placements through the AL portal (v4.3: of that position) see it (straight 30° scope: shaft from the
// portal clear of bone + menisci by 2.5 mm, lens 5–20 mm from the point, the point 18–42° off the shaft axis so the 30°
// lens can centre it, nothing in between, the lens in the joint cavity (models/knee/soft_cavity.bin read through
// js/softfollow.js restPt), the point's surface facing the lens). Drill targets must also be reachable by a straight probe
// from AM (clear of bone + menisci by 1.5 mm) at 90°. Prints numbers only (mm).   cd tools/parts && node targets.mjs
import fs from 'fs';
import zlib from 'zlib';
import { readKnee } from './kneeglb.mjs';
import { parseSDF } from '../../js/sdf.js';
import { buildPoseModel, solvePose, vertexNormals, pickNormals, poseParams, useShaft, shaftDir, useTable } from '../../js/posefit.js';
import { apply4, lineWeights, blendLine, portalWeight, portalNow, portalDropMM } from '../../js/kneemath.js';
import { STOPS } from '../../js/tourmath.js';
import { followTables, restPt, boneWeights } from '../../js/softfollow.js';
import { invRigid } from '../../js/posemath.js';

const K = await readKnee(), P = K.parts, F = K.sdf.fields, tib = K.man.tibia, n = K.man.numbers, MM = 1000;
const motion = JSON.parse(fs.readFileSync(new URL('../../models/knee/motion.json', import.meta.url)));
const raw = zlib.gunzipSync(fs.readFileSync(new URL('../../models/knee/soft_cavity.bin', import.meta.url)));
const CAV = parseSDF(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)).fields;
const cat = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
const V = P.femoral_cartilage.pos;
const m = buildPoseModel({ tib, cartV: V, cartN: pickNormals(V, vertexNormals(V, P.femoral_cartilage.idx), tib), femV: P.femur.pos, tibV: P.tibia.pos,
  patV: cat(P.patella.pos, P.patellar_cartilage.pos), patCartV: P.patellar_cartilage.pos, level: false,
  tibDist: (x, y, z) => F.tibia.dist(x, y, z), femDist: (x, y, z) => F.femur.dist(x, y, z) });
useShaft(m, shaftDir(tib, n.mriFlexionDeg, n.femurCoronalDeg));
m.motion = motion; useTable(true);
const MEN_SLIDE = { meniscus_m: [0.0054, 0.0038], meniscus_l: [0.0063, 0.0040] };   // js/knee.js
const cfg = { flexDeg: 90, stressPct: 100, valgusFlexDeg: 25 };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = a => Math.hypot(...a), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const D2R = Math.PI / 180;

const TP = P.patellar_tendon.pos, TW = lineWeights(TP, p => F.tibia.dist(...p) - F.patella.dist(...p));   // tendon follow weights
/** One knee position: posed fields + how parts move. */
function position(id) {
  const prm = poseParams(id, cfg, m.restFlex), r = solvePose(m, prm), Fm = r.F, Pm = r.P, fi = invRigid(Fm), pi = invRigid(Pm);
  const flex = Math.atan2(-Fm[6], Fm[5]) / D2R + n.mriFlexionDeg, k = Math.min(1, Math.max(0, flex / 90));   // knee-tears: shaft flexion, as js/knee.js
  const menD = (x, y, z) => F.menisci.dist(x, y, z + k * (x >= 0 ? (0.0054 + 0.0038) / 2 : (0.0063 + 0.004) / 2));
  const hard = (x, y, z) => Math.min(F.tibia.dist(x, y, z), F.femur.dist(...apply4(fi, [x, y, z])), F.patella.dist(...apply4(pi, [x, y, z])));
  const block = (x, y, z) => Math.min(hard(x, y, z), menD(x, y, z));
  const T = followTables(Fm, Pm, m.axis.p);
  const inCavity = p => { const d = [Math.min(F.tibia.dist(...p), menD(...p)), F.femur.dist(...apply4(fi, p)), F.patella.dist(...apply4(pi, p))];
    const q = restPt(T, p, boneWeights(...d)); return CAV.cavity.dist(...q) < -0.0005 && CAV.fat.dist(...q) > 0.0005; };
  const band = {};
  for (const key of ['acl', 'pcl']) { const base = P[key].pos, w = lineWeights(base, p => F.tibia.dist(...p) - F.femur.dist(...p)); band[key] = blendLine(base, w, Fm, new Float32Array(base.length)); }
  /** Vertex i of part key as built -> posed. */
  const move = (key, i, p) => {
    if (key.startsWith('femoral') || key === 'femur') return apply4(Fm, p);
    if (key.startsWith('patella')) return apply4(Pm, p);
    if (band[key]) return [band[key][3 * i], band[key][3 * i + 1], band[key][3 * i + 2]];
    if (MEN_SLIDE[key]) { const pos = P[key].pos; let lo = Infinity, hi = -Infinity; for (let j = 2; j < pos.length; j += 3) { lo = Math.min(lo, pos[j]); hi = Math.max(hi, pos[j]); }
      const [ant, post] = MEN_SLIDE[key], t = (p[2] - lo) / (hi - lo), q = [p[0], p[1], p[2] - k * (post + (ant - post) * t)];
      q[1] += F.tibia.dist(...p) - F.tibia.dist(...q); return q; }
    return p;
  };
  const rot = v => [Fm[0] * v[0] + Fm[4] * v[1] + Fm[8] * v[2], Fm[1] * v[0] + Fm[5] * v[1] + Fm[9] * v[2], Fm[2] * v[0] + Fm[6] * v[1] + Fm[10] * v[2]];
  const rotP = v => [Pm[0] * v[0] + Pm[4] * v[1] + Pm[8] * v[2], Pm[1] * v[0] + Pm[5] * v[1] + Pm[9] * v[2], Pm[2] * v[0] + Pm[6] * v[1] + Pm[10] * v[2]];
  const turnN = (key, nv) => (key.startsWith('femoral') || key === 'femur' ? rot(nv) : key.startsWith('patella') ? rotP(nv) : nv);
  // v4.3: the portals of THIS position (they follow the patellar tendon, as js/knee.js portalsNow); v4.5: lower in extension
  // (the patella is lifted by the default fluid gap, js/kneemath.js FLUID)
  const portal = {}, drop = portalDropMM(flex);
  for (const k of ['al', 'am']) { const q = portalNow(K.man.portalsMM[k], portalWeight(K.man.portalsMM[k], TP, TW), Pm); q[2] -= drop; portal[k] = q.map(x => x / MM); }
  return { id, flex, block, inCavity, move, turnN, portal };
}

/** Clear straight line a -> b (field f > r), skipping the last `skip` metres. */
function clear(f, a, b, r, skip = 0) {
  const d = sub(b, a), L = len(d);
  for (let s = 0; s <= L - skip; s += 0.0005) { const t = s / L; if (f(a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t) < r) return false; }
  return true;
}
/** How many scope placements (portal, shaft direction, depth) see point t (normal nv). */
function seen(pos, t, nv, portal = 'al') {
  const O = pos.portal[portal], c = unit(sub(t, O));
  const e1 = unit(Math.abs(c[1]) < 0.9 ? [c[2], 0, -c[0]] : [1, 0, 0]), e2 = [c[1] * e1[2] - c[2] * e1[1], c[2] * e1[0] - c[0] * e1[2], c[0] * e1[1] - c[1] * e1[0]];
  let hits = 0, best = null;
  for (let a = 0; a <= 40; a += 4) for (let b = 0; b < 360; b += a ? 30 : 360) {
    const ca = Math.cos(a * D2R), sa = Math.sin(a * D2R), u = c.map((x, i) => x * ca + sa * (Math.cos(b * D2R) * e1[i] + Math.sin(b * D2R) * e2[i]));
    for (let s = 0.02; s <= 0.09; s += 0.004) {
      const L = O.map((x, i) => x + u[i] * s), d = sub(t, L), dm = len(d) * MM;
      if (dm < 5 || dm > 22) continue;
      const off = Math.acos(Math.max(-1, Math.min(1, dot(unit(d), u)))) / D2R;
      if (off < 18 || off > 42 || dot(nv, d) > -0.2 * len(d)) continue;              // the lens can centre it; surface faces the lens
      if (!clear(pos.block, O.map((x, i) => x + u[i] * 0.012), L, 0.0025)) continue;   // shaft (after 12 mm of skin / tendon / fat)
      if (!pos.inCavity(L) || !clear(pos.block, L, t, 0.0002, 0.0015)) continue;
      hits++; if (!best || dm < best.dm) best = { dm, off };
    }
  }
  return { hits, best };
}
const reach = (pos, t, portal = 'am') => clear(pos.block, pos.portal[portal].map((x, i) => x + (t[i] - x) * 0.15), t, 0.0015, 0.0025);

const normals = key => vertexNormals(P[key].pos, P[key].idx);
const NRM = {};
/** Best candidate of part `key` (vertices passing keep(p mm)) at position pos: most placements seeing it. */
function pick(pos, key, keep, { probe = false, max = 60 } = {}) {
  const pts = P[key].pos, N = NRM[key] || (NRM[key] = normals(key));
  let best = null, tried = 0;
  const idx = [];
  for (let i = 0; i < pts.length / 3; i++) if (keep([pts[3 * i] * MM, pts[3 * i + 1] * MM, pts[3 * i + 2] * MM])) idx.push(i);
  const step = Math.max(1, Math.floor(idx.length / max));    // at most ~max candidates
  for (let q = 0; q < idx.length; q += step) {
    const i = idx[q], p = [pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]];
    tried++;
    const t = pos.move(key, i, p), nv = pos.turnN(key, [N[3 * i], N[3 * i + 1], N[3 * i + 2]]);
    const r = seen(pos, t, nv);
    if (probe && !reach(pos, t)) continue;
    if (!best || r.hits > best.hits) best = { p, t, hits: r.hits, view: r.best };
  }
  return { ...best, tried };
}

const POS = { flex90: position('flex90'), ext: position('ext'), valgus: position('valgus'), fig4: position('fig4') };
for (const p of Object.values(POS)) console.log(`${p.id}: femur flexion ${p.flex.toFixed(1)}°`);
const r1 = x => Math.round(x * 10) / 10;
const show = (name, pos, r, follows) => console.log(`${name.padEnd(26)} ${pos.id.padEnd(6)} p [${r.p ? r.p.map(x => r1(x * MM)).join(', ') : '-'}]` +
  `${follows ? ` follows ${follows}` : ''} · seen from AL by ${r.hits ?? 0} placements (of ${r.tried} points)${r.view ? `, nearest lens ${r1(r.view.dm)} mm` : ''}`);

// v4.5: are the stops in js/tourmath.js still seen (portals lower in extension, patella lifted)?
console.log('--- js/tourmath.js stops now (seen from AL by how many placements)');
const PIDX = {};   // nearest vertex of a part to a point (mm), for its normal
const nearIdx = (key, pmm) => { const a = P[key].pos; let b = 0, bd = Infinity; for (let i = 0; i < a.length / 3; i++) { const d = Math.hypot(a[3 * i] * MM - pmm[0], a[3 * i + 1] * MM - pmm[1], a[3 * i + 2] * MM - pmm[2]); if (d < bd) { bd = d; b = i; } } return b; };
const PART = { patella: 'patellar_cartilage', femur: 'femoral_cartilage', acl: 'acl', pcl: 'pcl', meniscus_m: 'meniscus_m', meniscus_l: 'meniscus_l', tibia: 'tibial_cartilage_l' };
const HINTPOS = h => (/^Extension/.test(h) ? 'ext' : /^Valgus/.test(h) ? 'valgus' : /^Figure/.test(h) ? 'fig4' : 'flex90');
for (const st of STOPS) for (const q of st.pts) {
  const key = PART[q.follows], i = nearIdx(key, q.p), N = NRM[key] || (NRM[key] = normals(key)), pos = POS[HINTPOS(st.hint)];
  const p = q.p.map(x => x / MM), r = seen(pos, pos.move(key, i, p), pos.turnN(key, [N[3 * i], N[3 * i + 1], N[3 * i + 2]]));
  console.log(`${(st.name + (q.label ? ' ' + q.label : '')).padEnd(34)} ${pos.id.padEnd(6)} seen by ${r.hits}${r.best ? `, nearest lens ${r1(r.best.dm)} mm` : ''}`);
}
console.log('--- tour stops');
const fc = P.femoral_cartilage.pos;
const STOP = [
  ['Patellofemoral joint', 'patellar_cartilage', p => p[0] < 0, 'patella', ['ext', 'flex90'], 400],   // its lateral facet
  ['Trochlea', 'femoral_cartilage', p => p[2] > 30 && p[1] > 15 && Math.abs(p[0] - 4) < 12, 'femur', ['flex90', 'ext']],
  ['Notch with ACL', 'acl', p => true, 'acl', ['flex90']],
  ['PCL', 'pcl', p => true, 'pcl', ['flex90']],
  ['Medial condyle', 'femoral_cartilage', p => p[0] > 17 && p[1] < 8, 'femur', ['valgus', 'flex90']],
  ['MM anterior horn', 'meniscus_m', p => p[2] > 8, 'meniscus_m', ['valgus', 'flex90']],
  ['MM posterior horn', 'meniscus_m', p => p[2] < -8, 'meniscus_m', ['valgus', 'flex90']],
  ['Lateral condyle', 'femoral_cartilage', p => p[0] < -12 && p[1] < 8, 'femur', ['fig4', 'flex90']],
  ['Lateral meniscus body', 'meniscus_l', p => p[0] < -24 && Math.abs(p[2]) < 8, 'meniscus_l', ['fig4', 'flex90']],
  ['LM posterior body', 'meniscus_l', p => p[0] < -22 && p[2] < -2, 'meniscus_l', ['fig4', 'flex90'], 400],
];
for (const [name, key, keep, follows, ids, max] of STOP) for (const id of ids) show(name, POS[id], pick(POS[id], key, keep, { max }), follows);

console.log('--- drill targets (90°: scope from AL sees it, probe from AM reaches it)');
const DR = [
  ['Lateral tibial plateau', 'tibial_cartilage_l', p => true, 'tibia'],   // v4.3: the lateral condyle is seen only from 5 mm (new AL portal)
  ['Medial femoral condyle', 'femoral_cartilage', p => p[0] > 14 && p[2] > 0, 'femur'],
  ['MM anterior horn', 'meniscus_m', p => p[2] > 8, 'meniscus_m'],
  ['Lateral wall of the notch', 'femur', p => p[0] < -3 && p[0] > -14 && p[1] > 6 && p[1] < 28 && p[2] > -12 && p[2] < 14, 'femur'],
  ['LM anterior horn', 'meniscus_l', p => true, 'meniscus_l'],   // v4.3: the LM body is not seen from the new AL portal at 90°
];
for (const [name, key, keep, follows] of DR) show(name, POS.flex90, pick(POS.flex90, key, keep, { probe: true }), follows);
