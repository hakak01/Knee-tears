// knee-tears: the knee is Open Knee(s) oks008 (RIGHT, male, 40 y; full-detail meshes, 16 parts incl. fibula and quadriceps
// tendon; tools/parts/build_oks008.mjs). knee_sdf.bin is made from simplified invisible collision copies (collision.glb).
// motion.json = oks003 robot motion fitted to oks008 (tools/parts/motion008.mjs). The quadriceps tendon follows the femur at
// its top and the patella at its bottom (QUAD). Copied from Kn33-box (oks003 notes below).
// Kn33-box knee loader: the TRUE knee (Open Knee(s) oks003, true shape) from models/knee
// v4.3: drawn at the size KS.s (js/kneescale.js, default TRUE size = average adult woman; 'man' 1.12×): files scaled as they load.
// v4.2: portalsNow() = the AL / AM portal points in the pose now: they follow the patellar tendon (v4.3: just behind it).
// (made by tools/parts/trueknee.mjs): manifest.json (frame, portal points, numbers), knee.glb (Draco, 12 parts, metres),
// knee_sdf.bin (signed distance fields: femur, tibia, patella, menisci). The files hold a RIGHT knee; a LEFT knee is drawn
// through a mirror (js/boxmath.js kneePlacement side 'left', det −1). Knee frame: origin = joint centre, +x medial, +y up the tibia, +z front.
// Phase 2 knee positions (js/kneepose.js via js/kneeparts.js): setPose(F, P) moves the femur + femoral cartilage (F) and the
// patella + its cartilage (P); the tibia stays. Phase 2b (motion.json = oks003 robot motion, js/kneemotion.js):
// - ACL, PCL, MCL, LCL stay on their footprints (femoral end follows the femur) and SAG when shorter than in the MRI
//   (inextensible string: bow = √(3·L·(L0 − L)/8), at most 10 % of L); the patellar tendon follows the patella.
// - the menisci slide back with flexion (Vedi 1999, non-weight-bearing, 0 -> 90°: medial anterior horn 5.4 mm, posterior
//   3.8 mm; lateral 6.3 / 4.0 mm), keep their height over the tibia, and are pushed out of the femur + its cartilage.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { loadSDF } from './sdf.js';
import { gradient } from './sdf.js';
import { toKnee, lineWeights, blendLine, portalWeight, portalNow, shaftLean, portalDropMM, FLUID } from './kneemath.js';
import { legFrame } from './boxmath.js';
import { KS, setKneeSize, scaleSDF, scaleMotion } from './kneescale.js';
import { FEMUR_SIDE } from './pullmath.js';

const DIR = 'models/knee/';
const DRACO = 'https://cdn.jsdelivr.net/npm/three@0.176.0/examples/jsm/libs/draco/gltf/';
// colours (bone ivory, cartilage blue-white, menisci off-white, ligaments pink, tendon tan)
const COLOR = { femur: 0xe6d8b8, tibia: 0xe6d8b8, patella: 0xe6d8b8, femoral_cartilage: 0xc8dcec, tibial_cartilage_m: 0xc8dcec,
  tibial_cartilage_l: 0xc8dcec, patellar_cartilage: 0xc8dcec, meniscus_m: 0xf4efe2, meniscus_l: 0xf4efe2, acl: 0xe9a796, pcl: 0xe9a796,
  mcl: 0xe2c6b4, lcl: 0xe2c6b4, patellar_tendon: 0xd9c49e, fibula: 0xe6d8b8, quadriceps_tendon: 0xd9c49e };
// bands: [part, bone its upper end follows, sag direction hint (knee frame)]
const BANDS = [['acl', 'femur', [0, -1, 1]], ['pcl', 'femur', [0, 0, -1]], ['mcl', 'femur', [1, 0, 0]], ['lcl', 'femur', [-1, 0, 0]],
  ['patellar_tendon', 'patella', null]];
// menisci: [part, back shift of the anterior horn, of the posterior horn at 90° (m)] (Vedi 1999, non-weight-bearing)
export const MEN_SLIDE = [['meniscus_m', 0.0054, 0.0038], ['meniscus_l', 0.0063, 0.0040]];
// knee-tears: quadriceps tendon = a band between the femur (top end) and the patella (bottom end)
const QUAD = 'quadriceps_tendon';
const DEG = Math.PI / 180;

export class Knee {
  constructor() {
    this.group = new THREE.Group(); this.group.name = 'knee';
    this.group.matrixAutoUpdate = false;     // set from the box placement (may be a mirror: left knee)
    this.group.visible = false;
    this.man = null; this.sdf = null; this.parts = {};
    this.place = null;                       // placement used now ({ R, t, … } knee frame -> room) or null
    // phase 2: knee position. femMat / patMat = femur / patella as built -> posed (knee frame); Inv = their inverses
    this.posed = false;
    this.femMat = new THREE.Matrix4(); this.femInv = new THREE.Matrix4();
    this.patMat = new THREE.Matrix4(); this.patInv = new THREE.Matrix4();
    this.follow = {};                        // band key -> { base (as built), w (follow weights), ends, L0 }
    this.men = {};                           // meniscus key -> { base, t (0 back .. 1 front), d0 (height over the tibia) }
    this.menK = 0;                           // meniscus slide now (0 = MRI, 1 = 90°)
    this.motion = null;                      // models/knee/motion.json (robot motion table) or null
    this.bandInfo = {};                      // band key -> { L0MM, LMM, sagMM } (last pose, for the panel / tests)
    // knee-tears step 2A (js/tear.js): a torn meniscus mesh may replace a meniscus. menRest = its positions as built (the slide
    // starts from them); menHook(key, positions) = called after a meniscus slid, so the torn part's movement is added on top.
    this.menRest = {};
    this.menHook = null;
    // knee-tears pull-out (js/pull.js): the tibia part is out of the box, the femur side stays there. away = where the femur-side
    // parts (js/pullmath.js FEMUR_SIDE) are drawn in the knee frame (= the pulled tibia part's frame), or null (together).
    // Nothing else changes: poses, bands, menisci are worked out as if together; only their drawing and touch move.
    this.away = null;
    this._base = {};                          // as-built matrices of the tendons (their shape is posed in the geometry)
  }

  /** knee-tears pull-out: draw the femur side at D (Matrix4, knee frame), or together again (null). */
  setAway(D) {
    if (!D && !this.away) return;
    this.away = D ? (this.away || new THREE.Matrix4()).copy(D) : null;
    this._applyAway();
  }
  /** Femur-side part matrices: their pose (femMat / patMat / as built) and, while away, D before it. */
  _applyAway() {
    const D = this.away;
    for (const k of FEMUR_SIDE) {
      const m = this.parts[k]; if (!m) continue;
      const own = k === 'femur' || k === 'femoral_cartilage' ? this.femMat : k === 'patella' || k === 'patellar_cartilage' ? this.patMat
        : (this._base[k] || (this._base[k] = m.matrix.clone()));
      if (D) m.matrix.multiplyMatrices(D, own); else m.matrix.copy(own);
      m.matrixWorldNeedsUpdate = true;
    }
  }

  /** knee-tears step 2A: show another mesh for a meniscus (a torn one, or the normal one back). rest = its positions as built.
   *  The slide of the pose now is redone for it (and it is pushed out of the femur). */
  setMeniscus(key, geo, rest) {
    const m = this.parts[key]; if (!m) return;
    m.geometry = geo;
    this.menRest[key] = rest;
    delete this.men[key];
    geo.attributes.position.array.set(rest);
    geo.attributes.position.needsUpdate = true;
    if (this.posed && this.sdf) { const k = this.menK; this.menK = -1; this.slideMenisci(k, this.sdf.fields, true); }
    else { if (this.menHook) this.menHook(key, geo.attributes.position.array); geo.computeVertexNormals(); }
  }

  /** Load manifest + meshes (then the SDF in the background). Returns the manifest. opt = { size ('true' | 'man') }
   *  sets the knee size (js/kneescale.js); without it KS stays as it is. */
  async load(onStatus = () => {}, opt = null) {
    this.man = await (await fetch(DIR + 'manifest.json', { cache: 'no-store' })).json();
    if (opt && opt.size) setKneeSize(opt.size, this.man.numbers.alAmMM);
    const s = KS.s, man = this.man;                         // v4.2 knee size: scale everything as it loads
    man.scale = s; man.trueAlAmMM = man.numbers.alAmMM;
    man.portalsMM = { al: man.portalsMM.al.map(x => x * s), am: man.portalsMM.am.map(x => x * s) };
    man.tibia = { ...man.tibia, J: man.tibia.J.map(x => x * s) };
    const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO));
    const gltf = await loader.loadAsync(DIR + this.man.glb.file);
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      if (s !== 1) o.geometry.scale(s, s, s);
      o.geometry.computeVertexNormals();
      o.material = new THREE.MeshStandardMaterial({ color: COLOR[o.name] ?? 0xcccccc, roughness: 0.55, metalness: 0 });
      o.matrixAutoUpdate = false;            // the femur / patella get their pose matrix (phase 2); all start as built
      this.parts[o.name] = o;
    });
    // v4.5: the tibial shaft's forward lean vs the plateau normal (posterior slope): the leg holder holds the shaft (leg())
    // knee-tears: the manifest's shaftLeanDeg when given (oks008: 0, the frame's +y is the tibial shaft; shaftLean() would read
    // the oblique cut end of this scan), else Kn33-box's estimate from the mesh
    const ml = man.numbers.shaftLeanDeg;
    this.leanDeg = Number.isFinite(ml) ? ml : this.parts.tibia ? shaftLean(this.parts.tibia.geometry.attributes.position.array, s) : 0;
    this.group.add(gltf.scene);
    this.motion = scaleMotion(await fetch(DIR + 'motion.json', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null), s);
    onStatus('Knee loaded. Loading its distance fields…');
    this.sdfPromise = loadSDF(DIR + this.man.sdf.file).then(f => { this.sdf = scaleSDF(f, s); return f; }).catch(e => { console.warn('knee SDF', e); return null; });
    return this.man;
  }

  /** Tibia frame for js/boxmath.js kneePlacement (knee frame: J at 0, medial x, up y, front z). */
  tibia() { return this.man ? this.man.tibia : null; }
  /** v4.5: the frame the leg holder holds (js/boxmath.js kneePlacement): the tibia frame turned about its medial axis so its
   *  up = up the tibial SHAFT (not the plateau normal: oks003 slope 6.8°). At 90° the shaft hangs plumb and the front of the
   *  tibia lies along the box wall; in figure-of-4 the tibia lies parallel to the wall. */
  leg() { return this.man ? legFrame(this.man.tibia, this.leanDeg || 0) : null; }
  /** Portal points (mm, knee frame) from the knee files (MRI pose, scaled to the knee size). */
  portalsMM() { return this.man ? this.man.portalsMM : null; }
  /** v4.2: portal points (mm, knee frame) in the pose NOW. v4.3: a portal lies just behind the patellar tendon, 1 cm to
   *  its side, so it moves front-back and sideways with the tendon (the tendon's own follow weight there, as js/knee.js
   *  band() moves it with the patella) and keeps its height above the joint line. At 90° it is ~14 mm further back than in
   *  the MRI, so the patella and tendon come up to the box wall. MRI pose / no tendon follow yet: the files' points. */
  portalsNow() {
    const p = this.portalsMM(), f = this.follow.patellar_tendon;
    if (!p) return p;
    // v4.5: in extension the portals lie lower (further back): at the level of the gap between the lifted patella and the
    // trochlea (js/kneemath.js portalDropMM; none from 60° flexion). Before the first pose: the MRI pose (extension).
    const gap = !this.posed ? 0 : Number.isFinite(this.fluidMM) ? this.fluidMM : FLUID.gapMM;   // unposed: patella not lifted
    const d = portalDropMM(this.posed ? this.flexNow : 0, gap) * (this.man.scale || 1);
    const drop = q => (d ? [q[0], q[1], Math.round((q[2] - d) * 100) / 100] : q);
    if (!this.posed || !f) return { al: drop(p.al), am: drop(p.am) };
    if (!this.portalW) this.portalW = { al: portalWeight(p.al, f.base, f.w), am: portalWeight(p.am, f.base, f.w) };
    const P = this.patMat.elements;
    return { al: drop(portalNow(p.al, this.portalW.al, P)), am: drop(portalNow(p.am, this.portalW.am, P)) };
  }

  /** Draw the knee at a placement (null = hide). look: 'solid' | 'see' (see-through) | 'off'. */
  apply(place, look) {
    this.place = place || null;
    this.group.visible = !!place && look !== 'off';
    if (!place) return;
    const R = place.R, t = place.t;
    this.group.matrix.set(R[0], R[1], R[2], t[0], R[3], R[4], R[5], t[1], R[6], R[7], R[8], t[2], 0, 0, 0, 1);
    this.group.matrixWorldNeedsUpdate = true;
    const see = look === 'see';
    if (see !== this._see) {
      this._see = see;
      for (const m of Object.values(this.parts)) { m.material.transparent = see; m.material.opacity = see ? 0.5 : 1; m.material.depthWrite = !see; m.material.needsUpdate = true; }
    }
  }

  /** knee-tears repair R2: the skin (js/skin.js) is shown opaque: the parts inside are not drawn (the group stays visible). */
  hideInside(on) {
    if (on === this._inside) return;
    this._inside = on;
    for (const m of Object.values(this.parts)) m.visible = !on;
  }

  /** Phase 2: put the femur (F) and patella (P) in a position: column-major 4×4 arrays (knee frame, as built -> posed),
   *  or null = the MRI pose. Bands follow (and sag), menisci slide (needs the SDF). settle = the knee has arrived: push the
   *  menisci out of the femur too (skipped while it moves). */
  setPose(F, P, settle = true) {
    this.posed = !!F;
    // knee-tears: + the scan's own flexion (oks008 rests at −3.2°), so this is the femoral SHAFT flexion (0° row ≈ 2.6°, 90° ≈ 92°)
    const rest = (this.man && this.man.numbers.mriFlexionDeg) || 0;
    this.flexNow = F ? Math.atan2(-F[6], F[5]) / DEG + rest : 0;   // femur flexion now (°): portalsNow drops the portals in extension
    if (F) this.femMat.fromArray(F); else this.femMat.identity();
    if (P) this.patMat.fromArray(P); else this.patMat.identity();
    this.femInv.copy(this.femMat).invert(); this.patInv.copy(this.patMat).invert();
    for (const [k, M] of [['femur', this.femMat], ['femoral_cartilage', this.femMat], ['patella', this.patMat], ['patellar_cartilage', this.patMat]]) {
      const m = this.parts[k]; if (m) { m.matrix.copy(M); m.matrixWorldNeedsUpdate = true; }
    }
    if (this.away) this._applyAway();          // knee-tears pull-out: the femur side stays in the box
    const B = this.sdf && this.sdf.fields;
    if (!B) return;
    for (const [k, other, hint] of BANDS) this.band(k, B, other === 'femur' ? F : P, hint);
    this.quad(B, F, P);
    // flexion of the femur (its long axis turned back), 0..90° -> meniscus slide 0..1
    const flex = this.flexNow;   // knee-tears: shaft flexion (above)
    this.slideMenisci(Math.min(1, Math.max(0, flex / 90)), B, settle && !!F);
  }

  /** One band: straight blend between the end that stays and the end that moves with M, then a sag if it got shorter. */
  band(k, B, M, hint) {
    const m = this.parts[k]; if (!m) return;
    const pos = m.geometry.attributes.position;
    let f = this.follow[k];
    if (!f) {
      if (!M) return;
      const base = pos.array.slice(), w = lineWeights(base, p => B.tibia.dist(...p) - B[k === 'patellar_tendon' ? 'patella' : 'femur'].dist(...p));
      const ends = [[0, 0, 0, 0], [0, 0, 0, 0]];   // sums of the staying (w < 0.1) and moving (w > 0.9) ends
      for (let i = 0; i < w.length; i++) { const e = w[i] < 0.1 ? ends[0] : w[i] > 0.9 ? ends[1] : null; if (e) { e[0] += base[3 * i]; e[1] += base[3 * i + 1]; e[2] += base[3 * i + 2]; e[3]++; } }
      const a = ends[0].slice(0, 3).map(x => x / ends[0][3]), b = ends[1].slice(0, 3).map(x => x / ends[1][3]);
      f = this.follow[k] = { base, w, a, b, L0: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) };
    }
    blendLine(f.base, f.w, M, pos.array);
    let L = f.L0, sag = 0;
    if (M && hint) {
      const b = f.b, q = [M[0] * b[0] + M[4] * b[1] + M[8] * b[2] + M[12], M[1] * b[0] + M[5] * b[1] + M[9] * b[2] + M[13], M[2] * b[0] + M[6] * b[1] + M[10] * b[2] + M[14]];
      const ax = [q[0] - f.a[0], q[1] - f.a[1], q[2] - f.a[2]]; L = Math.hypot(...ax);
      if (L < f.L0) {
        sag = Math.min(Math.sqrt(3 * L * (f.L0 - L) / 8), 0.1 * L);
        const u = ax.map(x => x / L), h = hint.map((x, i) => x - u[i] * (hint[0] * u[0] + hint[1] * u[1] + hint[2] * u[2])), hl = Math.hypot(...h) || 1;
        const arr = pos.array;
        for (let i = 0; i < f.w.length; i++) { const s = sag * 4 * f.w[i] * (1 - f.w[i]); for (let c = 0; c < 3; c++) arr[3 * i + c] += s * h[c] / hl; }
      }
    }
    this.bandInfo[k] = { L0MM: f.L0 * 1000, LMM: L * 1000, sagMM: sag * 1000 };
    pos.needsUpdate = true;
    m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere();
  }

  /** knee-tears: the quadriceps tendon: each vertex = (1 − w)·(femur pose) + w·(patella pose), w = 0 at its top (femur
   *  end) .. 1 at its bottom (patella end), along its long axis (js/kneemath.js lineWeights). MRI pose: as built. */
  quad(B, F, P) {
    const m = this.parts[QUAD]; if (!m) return;
    const pos = m.geometry.attributes.position;
    let f = this.follow[QUAD];
    if (!f) {
      if (!F) return;
      const base = pos.array.slice();
      const w = lineWeights(base, p => B.femur.dist(...p) - B.patella.dist(...p));
      f = this.follow[QUAD] = { base, w, ones: new Float32Array(w.length).fill(1), fem: new Float32Array(base.length) };
    }
    if (!F) { pos.array.set(f.base); }
    else {
      const Fm = new THREE.Matrix4().fromArray(F), rel = new THREE.Matrix4().fromArray(P || F).multiply(Fm.clone().invert());
      blendLine(f.base, f.ones, F, f.fem);                      // whole tendon with the femur
      blendLine(f.fem, f.w, rel.elements, pos.array);            // then toward the patella by w
    }
    pos.needsUpdate = true;
    m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere();
  }

  /** Menisci slide back by k (0..1 of the 90° slide), keep their height over the tibia; settle: out of the femur too. */
  slideMenisci(k, B, settle) {
    if (Math.abs(k - this.menK) < 1e-4 && !settle) return;
    this.menK = k;
    for (const [key, ant, post] of MEN_SLIDE) {
      const m = this.parts[key]; if (!m) continue;
      const pos = m.geometry.attributes.position, arr = pos.array;
      let s = this.men[key];
      if (!s) {
        const base = this.menRest[key] ? this.menRest[key].slice() : arr.slice(), n = base.length / 3, t = new Float32Array(n), d0 = new Float32Array(n);   // knee-tears: as built
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < n; i++) { lo = Math.min(lo, base[3 * i + 2]); hi = Math.max(hi, base[3 * i + 2]); }
        for (let i = 0; i < n; i++) { t[i] = (base[3 * i + 2] - lo) / (hi - lo); d0[i] = B.tibia.dist(base[3 * i], base[3 * i + 1], base[3 * i + 2]); }
        s = this.men[key] = { base, t, d0 };
      }
      const fe = this.femMat.elements, fi = this.femInv.elements, femF = (x, y, z) => B.femur.dist(x, y, z);
      for (let i = 0; i < s.t.length; i++) {
        let x = s.base[3 * i], y = s.base[3 * i + 1], z = s.base[3 * i + 2];
        if (k > 0) {
          z -= KS.s * k * (post + (ant - post) * s.t[i]);          // back along the tibia's front-back axis (knee size)
          y += s.d0[i] - B.tibia.dist(x, y, z);                   // same height over the tibial plateau as in the MRI
        }
        if (settle) {   // never into the femur / femoral cartilage: push out along the femur field's gradient
          const q = [fi[0] * x + fi[4] * y + fi[8] * z + fi[12], fi[1] * x + fi[5] * y + fi[9] * z + fi[13], fi[2] * x + fi[6] * y + fi[10] * z + fi[14]];
          // knee-tears: up to 6 steps (one step left ~0.3 % of oks008's meniscus points > 0.2 mm inside at 90°)
          for (let it = 0; it < 6; it++) {
            const d = femF(...q);
            if (!(d < -0.00005)) break;
            const g = gradient(femF, q, 0.0005);
            q[0] -= d * g[0]; q[1] -= d * g[1]; q[2] -= d * g[2];
            const gw = [fe[0] * g[0] + fe[4] * g[1] + fe[8] * g[2], fe[1] * g[0] + fe[5] * g[1] + fe[9] * g[2], fe[2] * g[0] + fe[6] * g[1] + fe[10] * g[2]];
            x -= d * gw[0]; y -= d * gw[1]; z -= d * gw[2];
          }
        }
        arr[3 * i] = x; arr[3 * i + 1] = y; arr[3 * i + 2] = z;
      }
      if (this.menHook) this.menHook(key, arr);   // knee-tears step 2A: the torn part moves on top of the slide (js/tear.js)
      pos.needsUpdate = true;
      m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere();
    }
  }

  /** Menisci distance (m) at a knee-frame point, with the slide undone (the field is the MRI menisci). */
  menField(x, y, z) {
    const M = this.sdf.fields.menisci, k = this.menK;
    if (!k) return M.dist(x, y, z);
    const [, ant, post] = x >= 0 ? MEN_SLIDE[0] : MEN_SLIDE[1];
    return M.dist(x, y, z + KS.s * k * (post + ant) / 2);
  }

  /** Knee-frame point q -> the femur's / patella's own (as built) frame, for their SDF fields. */
  femPoint(q) { return new THREE.Vector3(...q).applyMatrix4(this.femInv).toArray(); }
  patPoint(q) { return new THREE.Vector3(...q).applyMatrix4(this.patInv).toArray(); }

  /** Signed distance (m) from a room point to the nearest bone / cartilage (femur, tibia, patella), or null if not ready. */
  hardDist(p) {
    if (!this.sdf || !this.place) return null;
    const q = toKnee(this.place, p), F = this.sdf.fields;
    if (this.away) return F.tibia.dist(...q);   // knee-tears pull-out: only the tibia part is here
    return Math.min(F.femur.dist(...this.femPoint(q)), F.tibia.dist(...q), F.patella.dist(...this.patPoint(q)));
  }
  /** Signed distance (m) from a room point to the menisci, or null. */
  menDist(p) {
    if (!this.sdf || !this.place) return null;
    return this.menField(...toKnee(this.place, p));
  }
}
