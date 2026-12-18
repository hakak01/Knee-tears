// Node test, Kn33-box phase 3: how the soft tissue follows the bones (js/softfollow.js) + the tour stops and drill targets
// sit on this knee's surfaces (js/tourmath.js, js/trimath.js). Reads knee.glb (needs `cd tools/parts && npm install`).
// Run: node tests/soft.test.mjs
import { readKnee } from '../tools/parts/kneeglb.mjs';
import { boneWeights, followTables, followPt, restPt, smoothWeights, pieceWeights, lineWeightsW, neighbours } from '../js/softfollow.js';
import { apply4 } from '../js/posemath.js';
import { STOPS } from '../js/tourmath.js';
import { DRILL } from '../js/trimath.js';
import fs from 'node:fs';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, e = 1e-6) => a.every((x, i) => Math.abs(x - b[i]) < e);

// ---- 1. weights
const w = boneWeights(0.002, 0.004, 0.008);
ok(Math.abs(w[0] + w[1] + w[2] - 1) < 1e-9 && w[0] > w[1] && w[1] > w[2], `weights 1/distance, sum 1: ${w.map(x => x.toFixed(2)).join(' / ')}`);
ok(near(boneWeights(0.01, -0.001, 0.01), [0, 1, 0]) && near(boneWeights(-0.001, 0.01, 0.01), [1, 0, 0]) && near(boneWeights(0.01, 0.01, -0.001), [0, 0, 1]),
  'inside a bone: that bone only');

// ---- 2. follow: tibia stays, femur = F, patella = P, inverse
const rot = (deg, p) => {   // rotation about +x through point p (column-major 4x4)
  const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
  const M = [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
  const q = apply4(M, p); M[12] = p[0] - q[0]; M[13] = p[1] - q[1]; M[14] = p[2] - q[2]; return M;
};
const pivot = [0, 0.02, 0], F = rot(90, pivot), Pm = rot(70, [0, 0.03, 0.02]), T = followTables(F, Pm, pivot);
const p = [0.01, 0.03, 0.04];
ok(near(followPt(T, p, [1, 0, 0]), p) && near(followPt(T, p, [0, 1, 0]), apply4(F, p)) && near(followPt(T, p, [0, 0, 1]), apply4(Pm, p)),
  'follow: tibia weight = stays, femur weight = femur move, patella weight = patella move');
const wm = [0.3, 0.5, 0.2], q = followPt(T, p, wm);
ok(near(restPt(T, q, wm), p, 1e-9), 'restPt undoes followPt (same weights)');
const half = followPt(T, p, [0.5, 0.5, 0]), moved = Math.hypot(...half.map((x, i) => x - p[i])) * 1000;
ok(moved > 5 && moved < Math.hypot(...apply4(F, p).map((x, i) => x - p[i])) * 1000, `half femur weight: part of the femur move (${moved.toFixed(1)} mm)`);

// ---- 3. smoothing, pieces, line
const idx = [0, 1, 2, 3, 4, 5], nb = neighbours(idx, 6);   // two separate triangles
const W0 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 0]);
const Ws = smoothWeights(W0, nb, 20, new Uint8Array([1, 0, 0, 0, 0, 0]));
let sums = true; for (let i = 0; i < 6; i++) sums = sums && Math.abs(Ws[3 * i] + Ws[3 * i + 1] + Ws[3 * i + 2] - 1) < 1e-5;
ok(sums && near(Array.from(Ws.slice(0, 3)), [1, 0, 0]), 'smoothed weights still sum to 1; a vertex on its bone keeps its weights');
const Wp = pieceWeights(W0, nb);
ok(near(Array.from(Wp.slice(0, 3)), Array.from(Wp.slice(6, 9)), 1e-6) && near(Array.from(Wp.slice(9, 12)), [2 / 3, 1 / 3, 0], 1e-6), 'pieces: one weight per piece (its mean)');
const L = lineWeightsW(new Float32Array([0, 0, 0, 0.5, 0, 0, 1, 0, 0]), { c: [0, 0, 0], ax: [1, 0, 0] }, [[1, 0, 0], [0, 1, 0]]);
ok(near(Array.from(L.W), [1, 0, 0, 0.5, 0.5, 0, 0, 1, 0], 1e-6), 'band: weights go straight from one end to the other');

// ---- 4. tour stops and drill targets on this knee
const k = await readKnee(), B = k.sdf.fields;
const POS = ['Extension:', 'Valgus:', '90°:', 'Figure-of-4:'];
const distTo = (f, mm) => { const x = mm.map(v => v / 1000); return f === 'patella' ? B.patella.dist(...x) : f.startsWith('meniscus') ? B.menisci.dist(...x)
  : f === 'femur' ? Math.min(B.femur.dist(...x), B.tibia.dist(...x)) : null; };
const pts = [...STOPS.flatMap(s => s.pts.map(q => ({ ...q, name: s.short || s.name }))), ...DRILL.map(d => ({ ...d, name: d.short || d.name }))];
let worst = 0, bad = [];
for (const q of pts) { const d = distTo(q.follows, q.p); if (d === null) continue; worst = Math.max(worst, Math.abs(d) * 1000); if (Math.abs(d) > 0.003) bad.push(q.name); }
ok(STOPS.length === 9 && STOPS.every(s => POS.some(h => s.hint.startsWith(h))) && DRILL.length === 5,
  `9 tour stops, each hint names its knee position; 5 drill targets`);
ok(!bad.length, `stops / targets on their part's surface (bone, cartilage, meniscus): worst ${worst.toFixed(1)} mm${bad.length ? ' — off: ' + bad.join(', ') : ''}`);

// ---- 5. soft.json numbers
const sj = JSON.parse(fs.readFileSync(new URL('../models/knee/soft.json', import.meta.url)));
ok(sj.triangles > 20000 && sj.triangles < 60000 && sj.cavity === 'soft_cavity.bin', `soft.json: ${sj.triangles} triangles, cavity field ${sj.cavity}`);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
