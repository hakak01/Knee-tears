// knee-tears repair R4: inside-out needle maths (plain JS, no three.js; Node-tested by tests/inside.test.mjs).
// SPEC "R4 Inside-out in MR".
//  - The LEFT rod has modes: Probe / IO cannula (R4) / OI needle / Grasper (R5). Same rod calibration, hole lock and bone
//    stop as the probe (js/probe.js draws the cannula in place of the hook; js/boxmode.js stops it as it stops the hook).
//  - IO cannula: a straight shaft with a curved end that bends left or right (seen from the handle). Zone = how much it
//    bends: anterior / middle / posterior zone (ZONES; APPROXIMATE: the makers do not publish the angles; posterior bends
//    most, so the needle can reach the back of the meniscus from the opposite portal).
//  - The needle leaves the cannula tip along the tip's direction (cannulaFrame .e) and runs STRAIGHT on (advance): through
//    the meniscus, the capsule and out of the skin / incision. Bone and the spoon stop it.
//  - passReady(): a pass counts once the needle has crossed the meniscus and left the joint (capsule passed), or met the
//    spoon behind it. js/inside.js then hands the path to the repair engine (js/repair.js addPass -> js/repairmath.js).
import { spoonHit } from './dangermath.js';
import { REPAIR } from './repairmath.js';

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = a => Math.hypot(a[0], a[1], a[2]);
const nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const ROD_MODES = ['probe', 'io', 'oi', 'grasp'];
export const ROD_NAME = { probe: 'Probe', io: 'IO cannula', oi: 'OI needle', grasp: 'Grasper' };
export const ROD_READY = { probe: true, io: true, oi: true, grasp: true };   // repair R5: OI needle + grasper (outside-in)
/** Cannula zones: bend of the curved end (deg) over its last arcMM. APPROXIMATE (zone-specific cannulas: anterior bends
 *  least, posterior most; makers give no angles). */
export const ZONES = {
  ant: { deg: 10, arcMM: 8, name: 'Anterior' },
  mid: { deg: 25, arcMM: 10, name: 'Middle' },
  post: { deg: 45, arcMM: 12, name: 'Posterior' },
};
export const ZONE_IDS = ['ant', 'mid', 'post'];
export const CURVES = { left: 90, right: 270 };          // bend direction about the shaft (js/probemath.js hookFrame hookDeg)
export const IO = {
  stepMM: 10,        // one trigger press = advance 10 mm
  holdS: 0.35,       // trigger held longer than this = slow advance
  slowMMs: 8,        // slow advance (mm/s) while held
  fastMMs: 60,       // the needle tip catches up with where it should be at this speed
  backMMs: 40,       // grip held = pull back at this speed
  maxMM: 150,        // the needle is this long past the cannula tip at most
  checkMM: 0.25,     // bone / spoon checked every 0.25 mm along the needle
  outMM: 8,          // without a cavity field: the needle must be this far past the meniscus
  takeMM: 10,        // the assistant takes the needle once it is this far out of the skin (or on the spoon)
  takeS: 0.8,        // ...after this long (s); then the next needle is loaded
  moveMM: 4,         // the cannula tip moved this far off the needle's start (needle out) = warning
  liveS: 0.12,       // live analysis at most this often (s)
  cannulaR: 0.0011,  // cannula outer radius (2.2 mm across)
  needleR: 0.00045,  // needle radius (0.9 mm across)
};

/**
 * The curved end of the IO cannula (any frame). tip = cannula tip (the calibrated rod tip), d = shaft direction (towards the
 * tip), h = the side it bends to (unit, square to d), zone = ZONES key. The curve is a circular arc of ZONES[zone].arcMM that
 * turns from d by deg towards h and ends at tip. Returns { corner (where the bend starts, on the shaft line), e (direction
 * the needle leaves the tip), arc (points corner -> tip), R (bend radius, m), deg }.
 */
export function cannulaFrame(tip, d, h, zone = 'post', n = 10) {
  const Z = ZONES[zone] || ZONES.post, th = Z.deg * Math.PI / 180, s = Z.arcMM * 0.001;
  d = nrm(d); h = nrm(sub(h, mul(d, dot(h, d))));
  if (th < 1e-6) return { corner: sub(tip, mul(d, s)), e: d, arc: [sub(tip, mul(d, s)), tip], R: Infinity, deg: 0 };
  const R = s / th;
  const P = f => add(mul(d, R * Math.sin(f)), mul(h, R * (1 - Math.cos(f))));
  const corner = sub(tip, P(th)), arc = [];
  for (let i = 0; i <= n; i++) arc.push(add(corner, P(th * i / n)));
  return { corner, e: nrm(add(mul(d, Math.cos(th)), mul(h, Math.sin(th)))), arc, R, deg: Z.deg };
}

/** Point L (m) along the needle from its start B in direction e. */
export const needleAt = (B, e, L) => add(B, mul(e, L));

/**
 * Advance the needle tip from L to want (m) along B + e·L, checking every IO.checkMM. hard(p) = distance (m) to bone /
 * cartilage (< 0 = inside), or null; spoon = the spoon frame (js/dangermath.js spoonFrame), or null.
 * Returns { L, stop: null | 'bone' | 'spoon' }. Pulling back (want < L) is never stopped.
 */
export function advance(B, e, L, want, hard, spoon) {
  if (!(want > L)) return { L: Math.max(0, want), stop: null };
  const st = IO.checkMM * 0.001;
  let l = L;
  while (l < want - 1e-9) {
    const n = Math.min(want, l + st), a = needleAt(B, e, l), b = needleAt(B, e, n);
    if (spoon) { const h = spoonHit(spoon, a, b); if (h) return { L: l + (n - l) * h.t, stop: 'spoon' }; }
    if (hard && hard(b) < 0) return { L: l, stop: 'bone' };
    l = n;
  }
  return { L: l, stop: null };
}

/**
 * Does the pass count now? an = js/repairmath.js analysePass of the needle path [start, tip] (or null); stop = what stops it.
 * Yes once it crossed the meniscus (an.ok) and left the joint: the capsule passed (an.capsule), or (no cavity field) the tip
 * is IO.outMM past the meniscus, or the spoon stops it behind the meniscus. Bone before the capsule: no.
 */
export function passReady(an, Lm, stop, B, hasCavity = true) {
  if (!an || !an.ok) return false;
  if (an.capsule) return true;
  if (stop === 'spoon') return true;
  if (hasCavity || !B) return false;
  return Lm - len(sub(an.exit.k, B)) >= IO.outMM * 0.001;
}

/** Is the needle far enough out for the assistant to take it? skin = the pass's skin exit (knee point) or null. */
export function takeReady(Lm, stop, B, skin) {
  if (stop === 'spoon') return true;
  if (Lm >= IO.maxMM * 0.001 - 1e-6) return true;
  return !!(skin && B && Lm - len(sub(skin, B)) >= IO.takeMM * 0.001);
}

/** Needle tip distance (m) along the needle to point p's foot on it (for the skin exit / capsule). */
export const along = (B, e, p) => dot(sub(p, B), e);

/** Live text lines for the needle (Repair "Needle" page, scope monitor). n = needle state, an = live analysis (or null). */
export function liveLines(n, an, f1 = x => (Number.isFinite(x) ? x.toFixed(1) : '—')) {
  if (!n || !n.locked) return [n && n.ready === false ? 'Cannula tip not in the joint yet.' : 'Needle ready in the cannula. Trigger = advance 10 mm.'];
  const L = [`Needle out ${f1(n.L * 1000)} mm${n.stop === 'bone' ? ' · STOPPED BY BONE (grip = pull back)' : n.stop === 'spoon' ? ' · on the SPOON (safe)' : ''}${n.recorded ? ` · pass ${n.recorded} recorded` : ''}`];
  if (!an) return L;
  if (!an.ok) { L.push(/misses the meniscus/.test(an.why || '') ? 'Not in the meniscus (yet).' : `Not a pass: ${an.why}.`); return L; }
  const surf = { upper: 'upper (femoral)', lower: 'lower (tibial)', edge: 'edge' }[an.surface] || an.surface;
  L.push(`${surf} surface · crosses the tear: ${an.crosses ? 'YES' : 'NO'}${an.cross ? ` · bites ${an.cross.bites.map(b => f1(b.mm)).join(' / ')} mm` : ''}`);
  if (an.near) L.push(an.near.touch ? `TOUCHES the ${an.near.name}!` : `Exit: nearest ${an.near.name} ${f1(an.near.mm)} mm`);
  else if (an.exitNerve) L.push(`Capsule exit: nearest ${an.exitNerve.name} ${f1(an.exitNerve.mm)} mm`);
  return L;
}

export { REPAIR };
