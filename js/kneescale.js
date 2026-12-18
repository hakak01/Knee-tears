// Kn33-box v4.3: knee SIZE (plain JS, no three.js: Node tests import it).
// knee-tears: the knee is oks008 (man, 40 y): transepicondylar 90.2 mm, plateau 82.5 mm wide (tools/parts/build_oks008.mjs),
// a big man's knee. 'true' = its real size (default); 'man' = 0.95× = the average adult MAN (Mahfouz 2012, below).
// The knee keeps the TRUE SHAPE of oks003 and, by default, its TRUE SIZE: a real adult knee. oks003 (woman, 25 y) has a
// transepicondylar width of 77.1 mm and a tibial plateau 70.7 mm wide, the average adult WOMAN (Mahfouz et al., Clin Orthop
// Relat Res 2012;470:172–185, 1000 normal knees: women 75.8 / 68.6 mm, men 85.9 / 79.2 mm). 'man' draws it 1.12× bigger in
// every direction (a uniform scale) = the average adult MAN. (v4.2 'sawbone' ×1.85 and 'box' were far too big: removed.)
// One number, KS.s, is set before the knee loads (js/main.js); every knee file is scaled by it while it loads (meshes,
// distance fields, motion table, soft tissue + cavity, portal points; tour / drill targets where they are read), so the rest
// of the code simply sees the knee, in metres. The instruments (scope, probe) stay real size.
// Changing the size needs a page reload (Knee page / web page button).

export const SIZES = ['true', 'man'];                   // the setting settings.box.kneeSize
export const MAN_SCALE = 0.95;                           // knee-tears: average man / oks008: 85.9 / 90.2 = 0.95 (femur), 79.2 / 82.5 = 0.96 (tibia)
export const KS = { s: 1, mode: 'true', alAmMM: 49.0 };  // size in use (set once, before the knee loads)

/** Scale for a size setting: 'man' = 0.95 (knee-tears), anything else ('true', old 'sawbone' / 'box') = 1. */
export function scaleFor(mode) { return mode === 'man' ? MAN_SCALE : 1; }

/** Set the size in use (unknown / old settings = true size). trueMM = this knee's own AL–AM (mm). Returns KS. */
export function setKneeSize(mode, trueMM) {
  KS.mode = SIZES.includes(mode) ? mode : 'true';
  KS.s = scaleFor(KS.mode);
  KS.alAmMM = trueMM * KS.s;
  return KS;
}

/** Words for the Knee page / web page, e.g. "True size (average woman): AL–AM 45 mm (×1.00)". */
export function sizeText(mode = KS.mode, s = KS.s, trueMM = KS.alAmMM / KS.s) {
  const name = { true: 'True size (oks008, man 40 y)', man: 'Average man' }[mode] || 'Size';
  return `${name}: AL–AM ${(trueMM * s).toFixed(0)} mm (×${s.toFixed(2)})`;
}
/** Short word for buttons. */
export const sizeWord = (mode = KS.mode) => ({ true: 'true (oks008)', man: 'average man' }[mode] || mode);

/** Scale every field of a parsed SDF (js/sdf.js parseSDF result) by s, in place: grid origin and cells grow, distances grow. */
export function scaleSDF(sdf, s) {
  if (!sdf || s === 1) return sdf;
  for (const f of Object.values(sdf.fields)) {
    f.o = f.o.map(x => x * s);
    f.invC /= s; f.invF /= s;          // cells s times bigger
    f.qC *= s; f.qF *= s; f.sat *= s;  // stored steps are s times longer
  }
  return sdf;
}

/** Scale the motion table (models/knee/motion.json) in place: translations and contact centres (metres). */
export function scaleMotion(m, s) {
  if (!m || s === 1) return m;
  const sc = a => (Array.isArray(a) ? a.map(x => x * s) : a);
  for (const r of m.rows || []) { r.t = sc(r.t); r.cM = sc(r.cM); r.cL = sc(r.cL); }
  if (m.ffc) { m.ffc.med = sc(m.ffc.med); m.ffc.lat = sc(m.ffc.lat); }
  return m;
}

/** Scale a flat x,y,z array in place. */
export function scaleArray(a, s) { if (s !== 1) for (let i = 0; i < a.length; i++) a[i] *= s; return a; }
