// v4.3 portal rule (plain JS; used by trueknee.mjs and portals.mjs). Knee frame, mm: +x medial, +y up the tibia, +z front.
// Textbook rule (knee at 90°): AL 1 cm above the LATERAL joint line, 1 cm LATERAL to the patellar tendon's lateral edge;
// AM 1 cm above the MEDIAL joint line, 1 cm MEDIAL to its medial edge. Depth: just BEHIND the tendon (seen from the side the
// portal lies behind the tendon, in the soft spot), i.e. 2 mm behind the back of the tendon at that edge.
export const PORTAL = { aboveMM: 10, alLateralMM: 10, amMedialMM: 10, behindMM: 2, edgeMM: 3 };

/** Tendon section at height h (mm): points where triangle edges cross y = h. V = flat x,y,z in METRES, T = triangle indices. */
export function tendonSection(V, T, h) {
  const P = [], v = i => [V[3 * i] * 1000, V[3 * i + 1] * 1000, V[3 * i + 2] * 1000];
  for (let t = 0; t < T.length; t += 3) {
    const c = [v(T[t]), v(T[t + 1]), v(T[t + 2])];
    for (let k = 0; k < 3; k++) {
      const a = c[k], b = c[(k + 1) % 3];
      if ((a[1] - h) * (b[1] - h) < 0) { const s = (h - a[1]) / (b[1] - a[1]); P.push([a[0] + (b[0] - a[0]) * s, h, a[2] + (b[2] - a[2]) * s]); }
    }
  }
  if (!P.length) throw new Error(`patellar tendon does not reach ${h.toFixed(1)} mm`);
  const lat = Math.min(...P.map(p => p[0])), med = Math.max(...P.map(p => p[0])), e = PORTAL.edgeMM;
  const back = pts => Math.min(...pts.map(p => p[2]));
  return { lat, med, front: Math.max(...P.map(p => p[2])), backLat: back(P.filter(p => p[0] < lat + e)), backMed: back(P.filter(p => p[0] > med - e)) };
}

/** AL / AM portal points (mm, rounded 0.1) from the tendon mesh and the joint lines (mm). */
export function portalsFrom(V, T, jlMedial, jlLateral) {
  const r1 = x => +x.toFixed(1), hAL = jlLateral + PORTAL.aboveMM, hAM = jlMedial + PORTAL.aboveMM;
  const a = tendonSection(V, T, hAL), m = tendonSection(V, T, hAM);
  return { al: [a.lat - PORTAL.alLateralMM, hAL, a.backLat - PORTAL.behindMM].map(r1), am: [m.med + PORTAL.amMedialMM, hAM, m.backMed - PORTAL.behindMM].map(r1),
    tendon: { al: a, am: m } };
}
