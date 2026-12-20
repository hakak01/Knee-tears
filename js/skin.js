// knee-tears repair R2: the SKIN over the room knee (SPEC "R2 Skin and the smaller box"). models/knee/skin.glb (made by
// tools/parts/skin.mjs: a made-up envelope round this knee, thin over the patella and tendon, stab incisions at the AL and
// AM portals, flat cut ends) + skin.json (numbers). Drawn in the ROOM view only (layer 0): the scope camera sees only
// SCOPE_LAYER, so the scope picture does not change.
// - Bends with the knee: js/skinmath.js skinPose (weights tibia / femur / patella, dual-quaternion blend), then points that
//   came closer than PUSH_M to a bone or meniscus are pushed back out, each push spread to the skin round it (a soft bulge;
//   js/skinmath.js spreadPush), once the knee has arrived.
// - Looks (settings.skin, Knee page): shown (the knee inside is then not drawn: less to draw, and in MR you see a knee, not
//   bones, over the real box) / see-through / hidden; plain skin (3 tones) or "prepped and draped" (iodine-stained skin,
//   blue drapes over the thigh and leg ends); the wound edges of the incisions are always red.
// - hit(a, b): first crossing of a knee-frame segment with the skin (repair passes: skin exit, js/repairmath.js).
// - repair R3: setCut(fn) opens an incision (js/danger.js): per point 'cut' (> 0 = cut away, then a red wound edge).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { settings } from './settings.js';
import { KS } from './kneescale.js';
import { skinPose, pushOut, spreadPush, skinGraph, pinPortals, decodeSkin, segHit, KIND } from './skinmath.js';

const DIR = 'models/knee/';
export const SKIN_LOOKS = ['shown', 'see', 'hidden'];
export const SKIN_LOOK_NAME = { shown: 'shown', see: 'see-thru', hidden: 'hidden' };
export const TONE_NAME = ['light', 'medium', 'dark'];
const TONES = [[0.91, 0.76, 0.66], [0.78, 0.58, 0.45], [0.50, 0.34, 0.24]];
const IODINE = [0.55, 0.25, 0.09];
const C = { lip: [0.66, 0.20, 0.18], floor: [0.24, 0.05, 0.04], fat: [0.92, 0.82, 0.52], muscle: [0.55, 0.16, 0.14], cortex: [0.90, 0.85, 0.72],
  marrow: [0.80, 0.62, 0.30], drape: 0x2f6c9e };
export const PUSH_M = 0.003;           // skin stays this far off the bones and menisci after a move (the collateral ligaments lie on them)
export const PIN_SIGMA_M = 0.008;      // the skin round an incision follows its portal, fading out over ~2 × this
const DRAPE_OFF_M = 0.0025;            // drape cloth this far over the skin

/** A small tiling normal map (fine pores + soft wrinkles, or a cloth weave). */
function normalTexture(kind) {
  const n = 128, H = new Float32Array(n * n);
  let seed = kind === 'cloth' ? 7 : 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  if (kind === 'cloth') for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) H[y * n + x] = 0.5 * Math.sin(x * Math.PI / 2) * Math.sin(y * Math.PI / 2) + 0.15 * rnd();
  else {
    for (let i = 0; i < n * n; i++) H[i] = 0.25 * rnd();
    for (let k = 0; k < 260; k++) { const cx = rnd() * n, cy = rnd() * n, r = 0.8 + rnd() * 1.2;   // pores
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x = (Math.floor(cx) + dx + n) % n, y = (Math.floor(cy) + dy + n) % n, d = Math.hypot(dx, dy) / r; if (d < 1) H[y * n + x] -= 0.9 * (1 - d * d); } }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) H[y * n + x] += 0.35 * Math.sin((x + 0.4 * y) * 2 * Math.PI / 32);   // fine lines
  }
  const data = new Uint8Array(4 * n * n), h = (x, y) => H[((y + n) % n) * n + (x + n) % n];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * 0.5, dy = (h(x, y + 1) - h(x, y - 1)) * 0.5, l = Math.hypot(dx, dy, 1);
    data.set([(-dx / l * 0.5 + 0.5) * 255, (-dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255, 255], 4 * (y * n + x));
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
}
/** Smooth value noise in [-1, 1] (blotches of colour). */
const hash = (i, j, k) => { let h = (i * 374761393 + j * 668265263 + k * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295 * 2 - 1; };
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = [x - i, y - j, z - k].map(t => t * t * (3 - 2 * t));
  let s = 0;
  for (let c = 0; c < 8; c++) { const a = c & 1, b = (c >> 1) & 1, d = c >> 2; s += hash(i + a, j + b, k + d) * (a ? u[0] : 1 - u[0]) * (b ? u[1] : 1 - u[1]) * (d ? u[2] : 1 - u[2]); }
  return s;
}

export class Skin {
  constructor() {
    this.group = new THREE.Group(); this.group.name = 'skin';
    this.group.matrixAutoUpdate = false;  // = the knee's placement (js/knee.js group matrix), set every frame
    this.group.visible = false;
    this.mesh = null; this.drape = null; this.info = null;
    this.base = null; this.W = null; this.kind = null;
    this.F = null; this.P = null;         // pose now (column-major 4×4 or null = MRI pose)
    this.pushed = 0;                      // points pushed out of bone at the last settle
    this._look = '';
  }
  get ready() { return !!this.mesh; }

  /** Load skin.glb + skin.json (after the knee: KS.s is the knee size). false = not there. */
  async load() {
    const res = await fetch(DIR + 'skin.json', { cache: 'no-store' }).catch(() => null);
    if (!res || !res.ok) return false;
    this.info = await res.json();
    const gltf = await new GLTFLoader().loadAsync(DIR + this.info.file);
    let src = null; gltf.scene.traverse(o => { if (o.isMesh && !src) src = o; });
    if (!src || !src.geometry.attributes._skin) return false;
    const g = src.geometry, s = KS.s;
    for (const k of ['position', 'uv', '_skin']) if (g.attributes[k] && g.attributes[k].isInterleavedBufferAttribute) g.setAttribute(k, g.attributes[k].clone());
    if (s !== 1) g.scale(s, s, s);
    const n = g.attributes.position.count, sk = g.attributes._skin;
    const bytes = sk.array instanceof Uint8Array ? sk.array : Uint8Array.from(sk.array, x => Math.round(sk.normalized ? x * 255 : x));
    const d = decodeSkin(bytes, n);
    this.W = d.W; this.kind = d.kind;
    g.deleteAttribute('_skin');
    this.base = g.attributes.position.array.slice();
    this.rest = this.base.slice();                     // as built (knee size): colours are made from it
    const uv = g.attributes.uv;
    if (uv) for (let i = 0; i < n; i++) uv.setX(i, (uv.getX(i) + 0.5) % 1);   // the seam goes to the back of the knee
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(3 * n), 3));
    g.computeVertexNormals(); g.computeBoundingSphere();
    const map = normalTexture('skin'); map.repeat.set(16, 9.5);
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, normalMap: map, normalScale: new THREE.Vector2(0.35, 0.35) });
    // repair R3: the posterior incision (js/danger.js setCut): points with cut > 0 are cut away, a red edge round the wound
    g.setAttribute('cut', new THREE.BufferAttribute(new Float32Array(n).fill(-1), 1));
    this.mat.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute float cut;\nvarying float vCut;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCut = cut;');
      sh.fragmentShader = 'varying float vCut;\n' + sh.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n  if (vCut > 0.0) discard;\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.07, 0.06), smoothstep(-0.3, 0.0, vCut));');
    };
    this.mat.customProgramCacheKey = () => 'skin-cut';
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.name = 'skin'; this.mesh.renderOrder = -1;   // drawn first: what it hides costs little
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.skip = Uint8Array.from(this.kind, k => (k === KIND.skin ? 0 : 1));   // only plain skin is pushed off bone
    this.graph = skinGraph(this.base, g.index.array);   // neighbours (wound edges / cut ends joined to their twins)
    this._makeDrape();
    this.setLook(true);
    this.slitIds = { al: [...this.info.incisions.al.verts.left, ...this.info.incisions.al.verts.right], am: [...this.info.incisions.am.verts.left, ...this.info.incisions.am.verts.right] };
    if (this.F || this.P) this.setPose(this.F, this.P, this._dist, this._portals);
    return true;
  }

  /** Drape cloth: the skin's triangles above / below the drape heights (and the cut ends), pushed out a little. */
  _makeDrape() {
    const g = this.mesh.geometry, idx = g.index.array, R = this.rest, s = KS.s, top = this.info.drape.topMM * s / 1000, bot = this.info.drape.botMM * s / 1000;
    const inZone = v => R[3 * v + 1] >= top || R[3 * v + 1] <= bot;
    const map = new Map(), T = [];
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      if (!inZone(a) || !inZone(b) || !inZone(c)) continue;
      for (const v of [a, b, c]) { if (!map.has(v)) map.set(v, map.size); T.push(map.get(v)); }
    }
    const src = Uint32Array.from(map.keys()), n = src.length, fold = new Float32Array(n);
    for (let i = 0; i < n; i++) {   // loose cloth: soft folds round the leg
      const v = src[i], x = R[3 * v], y = R[3 * v + 1], z = R[3 * v + 2], th = Math.atan2(x, z);
      fold[i] = DRAPE_OFF_M * s + 0.0012 * s * (0.5 + 0.5 * Math.sin(th * 7 + y * 140)) + 0.0006 * s * noise(x * 90, y * 90, z * 90);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * n), 3));
    const uv = new Float32Array(2 * n), suv = g.attributes.uv;
    for (let i = 0; i < n; i++) { uv[2 * i] = suv ? suv.getX(src[i]) : 0; uv[2 * i + 1] = suv ? suv.getY(src[i]) : 0; }
    dg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    dg.setIndex(T);
    const map2 = normalTexture('cloth'); map2.repeat.set(60, 40);
    this.drapeMat = new THREE.MeshStandardMaterial({ color: C.drape, roughness: 0.95, metalness: 0, normalMap: map2, normalScale: new THREE.Vector2(0.4, 0.4) });
    this.drape = new THREE.Mesh(dg, this.drapeMat);
    this.drape.name = 'drape'; this.drape.frustumCulled = false;
    this.drapeSrc = src; this.drapeFold = fold;
    this.group.add(this.drape);
    this._updateDrape();
  }
  _updateDrape() {
    if (!this.drape) return;
    const p = this.mesh.geometry.attributes.position.array, nr = this.mesh.geometry.attributes.normal.array, o = this.drape.geometry.attributes.position;
    for (let i = 0; i < this.drapeSrc.length; i++) {
      const v = 3 * this.drapeSrc[i], f = this.drapeFold[i];
      o.array[3 * i] = p[v] + nr[v] * f; o.array[3 * i + 1] = p[v + 1] + nr[v + 1] * f; o.array[3 * i + 2] = p[v + 2] + nr[v + 2] * f;
    }
    o.needsUpdate = true;
    this.drape.geometry.computeVertexNormals();
  }

  /** Colours for the look in settings.skin (tone, prepped). force = redo even if unchanged. */
  setLook(force = false) {
    if (!this.mesh) return;
    const st = settings.skin, key = `${st.tone}|${st.prep}|${st.look}`;
    if (key === this._look && !force) return;
    this._look = key;
    const R = this.rest, s = KS.s, col = this.mesh.geometry.attributes.color, a = col.array, tone = TONES[st.tone] || TONES[1];
    for (let i = 0; i < this.kind.length; i++) {
      const k = this.kind[i], x = R[3 * i] / s * 1000, y = R[3 * i + 1] / s * 1000, z = R[3 * i + 2] / s * 1000;
      let c;
      if (k === KIND.lip) c = C.lip; else if (k === KIND.floor) c = C.floor; else if (k === KIND.capRim) c = C.fat; else if (k === KIND.cap) c = C.muscle;
      else if (k === 5) c = C.cortex; else if (k === 6) c = C.marrow;
      else {
        const blot = 0.05 * noise(x / 9, y / 9, z / 9) + 0.025 * noise(x / 3, y / 3, z / 3);
        const th = Math.atan2(x, z), front = Math.max(0, Math.cos(th)), red = 0.16 * front * Math.exp(-(((y - 38) / 28) ** 2)) + 0.08 * front * Math.exp(-(((y + 28) / 10) ** 2));
        c = [tone[0] * (1 + blot) + red * 0.25, tone[1] * (1 + blot) - red * 0.12, tone[2] * (1 + blot) - red * 0.08];
        if (st.prep) {   // iodine: brown-orange, uneven (painted on)
          const p = 0.85 + 0.15 * noise(x / 6, y / 14, z / 6), st2 = 0.12 * noise(x / 2.5, y / 12, z / 2.5);
          c = c.map((v, j) => v * (1 - p) + IODINE[j] * (p + st2));
        }
      }
      a[3 * i] = c[0]; a[3 * i + 1] = c[1]; a[3 * i + 2] = c[2];
    }
    col.needsUpdate = true;
    this.mat.roughness = st.prep ? 0.35 : 0.6;   // wet with antiseptic
    const see = st.look === 'see';
    for (const m of [this.mat, this.drapeMat]) { if (!m) continue; m.transparent = see; m.opacity = see ? (m === this.mat ? 0.35 : 0.5) : 1; m.depthWrite = !see; m.needsUpdate = true; }
    if (this.drape) this.drape.visible = !!st.prep;
  }

  /** Knee position: femur F, patella P (column-major 4×4, as built -> posed; null = MRI pose). dist(x, y, z) = signed
   *  distance (m) to the bones as posed: given = the knee has arrived, push the skin off the bones. portals = the knee's
   *  portalsNow() (mm): the incisions are kept on them. */
  setPose(F, P, dist = null, portals = null) {
    this.F = F ? Array.from(F) : null; this.P = P ? Array.from(P) : null; this._dist = dist; this._portals = portals;
    if (!this.mesh) return;
    const g = this.mesh.geometry, pos = g.attributes.position;
    skinPose(this.base, this.W, this.F, this.P, pos.array);
    // the stab incisions stay on the portals as the knee moves them (js/knee.js portalsNow: with the tendon, lower in extension)
    this.pinMM = portals && (F || P) ? pinPortals(pos.array, this.base, ['al', 'am'].map(s => ({ ids: this.slitIds[s], rest: this.info.incisions[s].portalMM.map(x => x * KS.s / 1000),
      to: portals[s].map(x => x / 1000) })), PIN_SIGMA_M * KS.s) * 1000 : 0;
    this.pushed = 0;
    if (dist && (F || P)) {   // off the bones: push, spread each push to the skin round it (a bulge, not a spike), push again
      const a = pos.array, before = a.slice(), gap = PUSH_M * KS.s;
      this.pushed = pushOut(a, dist, gap, this.skip);
      if (this.pushed) { spreadPush(a, before, this.graph); pushOut(a, dist, gap, this.skip); }
    }
    pos.needsUpdate = true;
    g.computeVertexNormals(); g.computeBoundingSphere();
    this._updateDrape();
  }

  /** Every frame: follow the knee's placement; shown unless hidden or the knee is not placed. Returns true when the knee
   *  inside should not be drawn (skin shown and opaque). */
  apply(knee) {
    this.setLook();
    const st = settings.skin, on = !!this.mesh && !!knee.place && st.look !== 'hidden' && !knee.away;   // knee-tears pull-out: hidden while the tibia part is out
    this.group.visible = on;
    if (on) { this.group.matrix.copy(knee.group.matrix); this.group.matrixWorldNeedsUpdate = true; }
    return on && st.look === 'shown';
  }

  /** repair R3: open an incision. fn(rest point) -> > 0 cut away, ≤ 0 kept (0 = the wound edge, red), or null = closed. */
  setCut(fn) {
    if (!this.mesh) return;
    const a = this.mesh.geometry.attributes.cut, R = this.rest;
    let n = 0;
    for (let i = 0; i < this.kind.length; i++) { const v = fn && this.kind[i] === KIND.skin ? fn([R[3 * i], R[3 * i + 1], R[3 * i + 2]]) : -1; a.array[i] = v; if (v > 0) n++; }
    a.needsUpdate = true;
    this.cutN = n;
  }

  /** First crossing of the knee-frame segment a -> b (m) with the skin as posed: { t, p } or null. */
  hit(a, b) {
    if (!this.mesh) return null;
    const g = this.mesh.geometry;
    return segHit(g.attributes.position.array, g.index.array, a, b);
  }
}
