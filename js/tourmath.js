// Phase 6 diagnostic tour: the stops and the pure maths (plain JS, no three.js; shared with tests/tour.test.mjs).
// Scan frame, metres in code; the user sees mm, degrees and seconds.

// Kn33-box: stops for THIS knee (knee-tears: oks008, re-found 18 Dec 2026), knee frame mm as built, found by tools/parts/targets.mjs: each is seen through a
// straight 30° scope from the AL portal (v4.3: 1 cm lateral to the tendon, as it is in that position) in the knee position named in its hint (Extension, Valgus, 90°, Figure-of-4).
// follows = what moves the point: 'patella', 'femur', a meniscus ('meniscus_m', 'meniscus_l', its slide) or a band
// ('acl', 'pcl', as js/knee.js moves it). Order = the usual diagnostic round: patellofemoral joint, medial, notch, lateral.
export const STOPS = [
  { name: 'Patellofemoral joint', short: 'PF joint', hint: 'Extension: under the patella, look up at its lateral facet.',
    pts: [{ p: [-3.1, 30.3, 48.3], follows: 'patella' }] },
  { name: 'Trochlea', short: 'Trochlea', hint: 'Extension: the groove at the front of the femur.',
    pts: [{ p: [12, 19.2, 41.9], follows: 'femur' }] },
  { name: 'Medial condyle and plateau', short: 'Medial comp.', hint: 'Valgus: medial compartment, condyle above, plateau below.',
    pts: [{ p: [19, 0.2, 16.8], follows: 'femur' }] },
  { name: 'Medial meniscus horns', short: 'MM horns', hint: 'Valgus: medial meniscus, anterior horn, then posterior horn.',
    pts: [{ p: [17.3, -2.8, 28.7], follows: 'meniscus_m', label: 'anterior horn', tag: 'ant.' },
      { p: [12.5, 4.9, -11.7], follows: 'meniscus_m', label: 'posterior horn', tag: 'post.' }] },
  { name: 'Notch with ACL', short: 'Notch + ACL', hint: '90°: into the notch, the ACL runs from the tibia up to the lateral wall.',
    pts: [{ p: [3.4, 8.9, 11.7], follows: 'acl' }] },
  { name: 'PCL', short: 'PCL', hint: '90°: behind the ACL, on the medial wall of the notch.',
    pts: [{ p: [2.8, 5.9, -7.6], follows: 'pcl' }] },
  { name: 'Lateral condyle and plateau', short: 'Lateral comp.', hint: 'Figure-of-4: lateral compartment, condyle above, plateau below.',
    pts: [{ p: [-16, 3.3, 11.6], follows: 'femur' }] },
  { name: 'Lateral meniscus body', short: 'LM body', hint: 'Figure-of-4: body of the lateral meniscus (its outer part).',
    pts: [{ p: [-34.2, 1.3, 0.9], follows: 'meniscus_l' }] },
  { name: 'Lateral meniscus, back part', short: 'LM back', hint: 'Figure-of-4: further back along the lateral meniscus, toward the popliteus hiatus.',
    pts: [{ p: [-39.3, 3, -2.2], follows: 'meniscus_l' }] },
];

const HIT_MM = 0.5, REARM_MM = 1.5;
const D2R = Math.PI / 180;

// ---------- pure maths (plain arrays, metres; also used by tests/tour.test.mjs) ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = a => Math.hypot(a[0], a[1], a[2]);

/** Is target t in view from lens L looking along unit dir v? clearDist(x,y,z) = distance (m) to what blocks the view.
 *  Returns { ok, why, mm, deg }: why = '' | 'far' | 'close' | 'off centre' | 'blocked'. */
export function viewCheck(L, v, t, o, clearDist) {
  const d = sub(t, L), dist = len(d), mm = dist * 1000;
  const deg = Math.acos(Math.max(-1, Math.min(1, (d[0] * v[0] + d[1] * v[1] + d[2] * v[2]) / Math.max(dist, 1e-9)))) / D2R;
  let why = '';
  if (mm > o.maxMM) why = 'far';
  else if (mm < o.minMM) why = 'close';
  else if (deg > o.coneDeg) why = 'off centre';
  else if (clearDist) {
    // march from the lens to 1.5 mm before the target (the target itself lies on a surface)
    const n = Math.max(2, Math.ceil(mm));
    for (let i = 1; i < n; i++) {
      const f = i / n;
      if ((1 - f) * dist < 0.0015) break;
      if (clearDist(L[0] + d[0] * f, L[1] + d[1] * f, L[2] + d[2] * f) < 0.0002) { why = 'blocked'; break; }
    }
  }
  return { ok: !why, why, mm, deg };
}

/** Hit counter with hysteresis: a touch (< HIT_MM) counts once, then again only after the tip was > REARM_MM away. */
export class HitCounter {
  constructor() { this.n = 0; this.armed = true; }
  update(mm) {
    if (mm === null || !Number.isFinite(mm)) return false;
    if (this.armed && mm < HIT_MM) { this.n++; this.armed = false; return true; }
    if (mm > REARM_MM) this.armed = true;
    return false;
  }
}

/** m:ss from seconds. */
export const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
