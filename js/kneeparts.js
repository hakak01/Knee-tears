// Kn33-box adapter: THIS knee (js/knee.js) with the "parts" interface that the scope (js/scope.js), contact (js/contact.js)
// and knee positions (js/kneepose.js), copied from Kn33-arthos, expect from its js/parts.js. Nothing is re-shaped:
// - group: a scope-only copy of every knee part (same triangles, wet tissue look from js/optics.js, SCOPE_LAYER),
//   following the femur / patella when the knee moves (setPose).
// - sdf.fields: femur, tibia, patella, menisci (knee_sdf.bin) + 'bones' (femur and tibia as built, for the stop rule);
//   boneFields() = the same fields (the femur's is read through femInv once the knee is posed).
// - cartilageDist(p): distance to the nearest cartilage surface (BVH, three-mesh-bvh): is a contact on cartilage or bone?
// - atlasMeshes / atlas.menisci: the inputs js/kneepose.js reads (femoral cartilage normals that pick the posterior
//   condyles: js/posefit.js pickNormals); tibia frame = the knee frame (manifest).
// - soft (phase 3): the soft tissue built around this knee (js/soft.js, models/knee/soft.glb: synovium + suprapatellar pouch
//   + fat pad, medial plica, ligamentum mucosum, fronds), scope only. Built at the straight (MRI) pose; when the knee moves
//   it bends with the bones (js/softfollow.js: tibia / femur / patella weights), then free tissue caught in bone is pushed
//   back out. restPoint() = posed point -> as built (soft-tissue cavity field, red-out); followPoint() = a target as built ->
//   where it is now (tour stops, drill targets: 'femur', 'patella', a part js/knee.js reshapes (menisci, ACL, PCL) or by distance).
// - knee-tears step 2A: tear (js/tear.js) swaps a meniscus mesh here too (copies[key].geometry); menTouch = menisci with the tear.
// - knee-tears repair R2: skin (js/skin.js, room view only) follows setPose too. Repair R3: danger structures (js/danger.js) too.
// Code in metres, knee frame (= the "scan frame" of the copied files).
import * as THREE from 'three';
import { MeshBVH, computeBoundsTree } from 'three-mesh-bvh';
import { settings } from './settings.js';
import { scopeLook, wetMaterial, mainAxis, applyLook, vesselTexture } from './optics.js';
import { SCOPE_LAYER } from './scope.js';
import { vertexNormals, pickNormals } from './posefit.js';
import { Soft, SOFT_KEYS } from './soft.js';
import { FEMUR_SIDE } from './pullmath.js';
import { boneWeights, followTables, followPt, restPt, followArray, neighbours, smoothWeights, pieceWeights, lineWeightsW } from './softfollow.js';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;   // js/tri.js: rays against the soft tissue (BVH)
const MODE = { synovium: 'smooth', medial_plica: 'raw', lig_mucosum: 'line', fronds: 'pieces' };

const KIND = { femur: 'bone', tibia: 'bone', patella: 'bone', femoral_cartilage: 'cartilage', tibial_cartilage_m: 'cartilage',
  tibial_cartilage_l: 'cartilage', patellar_cartilage: 'cartilage', meniscus_m: 'meniscus', meniscus_l: 'meniscus',
  acl: 'ligament', pcl: 'ligament', mcl: 'ligament', lcl: 'ligament', patellar_tendon: 'ligament',
  fibula: 'bone', quadriceps_tendon: 'ligament' };   // knee-tears: oks008 has these two too
const CART = ['femoral_cartilage', 'tibial_cartilage_m', 'tibial_cartilage_l', 'patellar_cartilage'];
const v = new THREE.Vector3(), hit = {};

export class KneeParts {
  constructor(knee) {
    this.knee = knee;
    this.group = new THREE.Group(); this.group.name = 'scope knee';
    this.copies = {};              // part key -> scope-only mesh
    this.atlasMeshes = {};         // js/kneepose.js inputs (plain arrays)
    this.atlas = null;
    this.bvh = {};                 // cartilage key -> MeshBVH
    this.soft = new Soft();        // phase 3 soft tissue (bends away from the scope; follows the knee positions)
    this.soft.restOf = p => this.restPoint(p[0], p[1], p[2]);
    this.group.add(this.soft.group);
    this.tables = null;            // partial-pose tables of this position (js/softfollow.js), or null = MRI pose
    this.follow = {};              // soft part key -> { base, W, out (fixed: inside bone at rest) }
    this._sdf = null;
  }

  /** A point on a part js/knee.js reshapes (menisci slide, ACL / PCL blend): moved like its nearest vertex. */
  meshPoint(key, p) {
    const K = this.knee, base = (K.men[key] || K.follow[key] || {}).base;
    if (!base) return p;                                     // not moved yet
    const c = this._near || (this._near = {}), id = key + p.join();
    if (c[id] === undefined) {
      let best = Infinity, bi = 0;
      for (let i = 0; i < base.length; i += 3) { const d = (base[i] - p[0]) ** 2 + (base[i + 1] - p[1]) ** 2 + (base[i + 2] - p[2]) ** 2; if (d < best) { best = d; bi = i; } }
      c[id] = bi;
    }
    const i = c[id], cur = K.parts[key].geometry.attributes.position.array;
    return [p[0] + cur[i] - base[i], p[1] + cur[i + 1] - base[i + 1], p[2] + cur[i + 2] - base[i + 2]];
  }

  /** Load the soft tissue (after build). Scope layer only; colours from settings.look. */
  async loadSoft() {
    if (!(await this.soft.load())) return false;
    for (const m of Object.values(this.soft.meshes)) m.layers.set(SCOPE_LAYER);
    this.soft.setLook(settings.look);
    this.showSoft();
    return true;
  }

  /** Soft tissue on / off (settings.soft.on, settings.parts.show[key]). */
  showSoft() {
    const show = settings.parts.show || {};
    this.soft.group.visible = !!settings.soft.on && !this.away;   // knee-tears pull-out: no joint lining while the tibia part is out
    for (const [k, m] of Object.entries(this.soft.meshes)) m.visible = show[k] !== false;
  }

  /** Signed distances (m) at a point as built: [tibia (+ menisci), femur, patella]. */
  restDists(p) {
    const F = this.knee.sdf.fields;
    return [Math.min(F.tibia.dist(...p), F.menisci.dist(...p)), F.femur.dist(...p), F.patella.dist(...p)];
  }
  /** The same at a posed point (femur / patella read through their inverse moves, menisci with the slide undone). */
  posedDists(p) {
    const v1 = v.fromArray(p).applyMatrix4(this.knee.femInv).toArray(), v2 = v.fromArray(p).applyMatrix4(this.knee.patInv).toArray();
    const F = this.knee.sdf.fields;
    return [Math.min(F.tibia.dist(...p), this.knee.menField(...p)), F.femur.dist(...v1), F.patella.dist(...v2)];
  }

  /** Posed point -> where it was as built, [x, y, z] (the soft-tissue cavity / fat fields are as built). Same call as
   *  Kn33-arthos js/parts.js restPoint(x, y, z). First guess with the weights at the posed point, then a few corrections
   *  so followPoint(restPoint(q)) = q (within 0.1 mm). */
  restPoint(x, y, z) {
    const q = [x, y, z];
    if (!this.tables || !this.knee.sdf) return q;
    const p = restPt(this.tables, q, boneWeights(...this.posedDists(q)));
    for (let k = 0; k < 6; k++) {
      const f = followPt(this.tables, p, boneWeights(...this.restDists(p)));
      const ex = q[0] - f[0], ey = q[1] - f[1], ez = q[2] - f[2];
      if (ex * ex + ey * ey + ez * ez < 1e-8) break;
      p[0] += ex; p[1] += ey; p[2] += ez;
    }
    return p;
  }

  /** Target point as built -> where it is now. follows: 'femur', 'patella', 'meniscus_m', 'meniscus_l', 'acl', 'pcl', or
   *  nothing (by its distances to the bones, like the soft tissue). */
  followPoint(p, follows) {
    const K = this.knee;
    if (follows === 'patella') return K.posed ? v.fromArray(p).applyMatrix4(K.patMat).toArray() : p;
    if (follows === 'femur') return K.posed ? v.fromArray(p).applyMatrix4(K.femMat).toArray() : p;
    if (follows && K.parts[follows]) return this.meshPoint(follows, p);
    if (!this.tables || !K.sdf) return p;
    return followPt(this.tables, p, boneWeights(...this.restDists(p)));
  }

  /** Make the scope copy (after knee.load). */
  build() {
    const K = this.knee, tib = K.man.tibia;
    vesselTexture();
    for (const [key, src] of Object.entries(K.parts)) {
      const kind = KIND[key] || 'bone', geo = src.geometry;
      let mat;
      if (kind === 'meniscus') {
        const c = new THREE.Box3().setFromBufferAttribute(geo.attributes.position).getCenter(new THREE.Vector3());
        mat = scopeLook(wetMaterial('meniscus'), 'meniscus', { uMenC: { value: c }, uMenU: { value: new THREE.Vector3(...tib.u).normalize() } });
      } else if (kind === 'ligament') {
        const { c, ax } = mainAxis(geo), lig = { uLigC: { value: c }, uLigAx: { value: ax } };
        mat = scopeLook(wetMaterial('ligament'), 'ligament', lig);
        mat.userData.lig = lig;   // the fibre axis follows the band when the knee moves
      } else mat = scopeLook(wetMaterial(kind), kind);
      const m = new THREE.Mesh(geo, mat);   // same geometry as the room knee (a band stretched there is stretched here)
      m.matrixAutoUpdate = false; m.matrix.copy(src.matrix);
      m.layers.set(SCOPE_LAYER);
      m.name = 'scope ' + key;
      this.copies[key] = m;
      this.group.add(m);
      if (CART.includes(key)) this.bvh[key] = new MeshBVH(geo, { indirect: true });   // indirect: the drawn triangles are not reordered
    }
    // js/kneepose.js inputs: positions as built; femoral cartilage normals that mark the posterior condyles
    const P = k => ({ geometry: { attributes: { position: { array: K.parts[k].geometry.attributes.position.array } } } });
    for (const k of ['femur', 'tibia', 'patella', 'patellar_cartilage']) this.atlasMeshes[k] = P(k);
    const fc = K.parts.femoral_cartilage.geometry, V = fc.attributes.position.array;
    this.atlasMeshes.femoral_cartilage = { geometry: { attributes: { position: { array: V },
      normal: { array: pickNormals(V, vertexNormals(V, fc.index.array), tib) } } } };
    this.atlas = { menisci: { medial_meniscus: { frame: { c: tib.J, e2: tib.e2, u: tib.u, e1: tib.e1 } }, lateral_meniscus: { frame: { c: tib.J } } } };
    this.setWet(settings.optics.wet);
  }

  // ---------- what the copied files ask ----------
  atlasOn() { return true; }
  /** SDF with a 'bones' field (femur + tibia as built), or null before knee_sdf.bin is loaded. */
  get sdf() {
    const S = this.knee.sdf;
    if (!S) return null;
    if (!this._sdf) {
      const F = S.fields;
      this._sdf = { fields: { ...F, bones: { dist: (x, y, z) => Math.min(F.femur.dist(x, y, z), F.tibia.dist(x, y, z)) } } };
    }
    return this._sdf;
  }
  get boneSdf() { return this.knee.sdf; }
  boneFields() { return this.knee.sdf.fields; }
  get posed() { return this.knee.posed; }
  get femInv() { return this.knee.femInv; }
  get patInv() { return this.knee.patInv; }
  patSlider() { return new THREE.Matrix4(); }   // no patella sliders here: the true patella
  menDist(x, y, z) { return this.knee.menField(x, y, z); }   // the menisci as slid (js/knee.js)
  /** knee-tears step 2A: the menisci WITH the tear shown now (js/tear.js: the vacated place is free, the moved torn part is
   *  solid), for what the probe touches and where it stops (js/contact.js, js/boxmode.js via main.js). menDist stays the
   *  intact menisci for the knee positions and the scope lens. */
  /** knee-tears pull-out: the tibia part is out of the box (the femur side stays in it): js/knee.js away. */
  get away() { return !!this.knee.away; }
  /** ...draw the femur side at D (Matrix4, knee frame) in the room knee and the scope copy, or together again (null). */
  setAway(D) {
    this.knee.setAway(D);
    for (const k of FEMUR_SIDE) { const m = this.copies[k], src = this.knee.parts[k]; if (m && src) { m.matrix.copy(src.matrix); m.matrixWorldNeedsUpdate = true; } }
  }
  menTouch(x, y, z) { return this.tear && this.tear.active ? this.tear.dist(x, y, z) : this.knee.menField(x, y, z); }

  /** Distance (m) from knee-frame point p to the nearest cartilage surface (the femoral / patellar ones as posed). */
  cartilageDist(p) {
    let best = Infinity;
    for (const [key, bvh] of Object.entries(this.bvh)) {
      v.fromArray(p);
      if (this.away && (key === 'femoral_cartilage' || key === 'patellar_cartilage')) continue;   // knee-tears pull-out: in the box
      if (key === 'femoral_cartilage') v.applyMatrix4(this.knee.femInv);
      else if (key === 'patellar_cartilage') v.applyMatrix4(this.knee.patInv);
      const h = bvh.closestPointToPoint(v, hit, 0, best);
      if (h && h.distance < best) best = h.distance;
    }
    return best;
  }

  /** Knee position (js/kneepose.js): femur F, patella P (column-major 4×4, or null = MRI pose). The room knee moves
   *  (js/knee.js setPose) and the scope copy takes the same matrices; the ligament fibre axes follow their bands. */
  setPose(F, P, pivot, settle = true) {
    this.knee.setPose(F, P, settle);
    this.tables = F ? followTables(F, P || F, pivot || [0, 0.02, 0]) : null;
    this.deformSoft(settle);
    // knee-tears repair R2: the skin bends with the bones; once the knee has arrived it is pushed off them
    const bm = settle && this.knee.sdf ? (x, y, z) => Math.min(this.boneDist(x, y, z), this.menDist(x, y, z)) : null;
    if (this.skin) this.skin.setPose(F, P, bm, this.knee.portalsNow());
    // knee-tears repair R3: danger structures bend like the skin, glide back in flexion; settled: off bone, inside the skin
    if (this.danger) this.danger.setPose(F, P, bm, this.skin, F ? this.knee.flexNow || 0 : 0);
    for (const [key, m] of Object.entries(this.copies)) {
      m.matrix.copy(this.knee.parts[key].matrix); m.matrixWorldNeedsUpdate = true;
      const lig = m.material.userData.lig;
      if (lig) { const { c, ax } = mainAxis(m.geometry); lig.uLigC.value.copy(c); lig.uLigAx.value.copy(ax); }
    }
  }

  /** Phase 3: bend the soft tissue with the bones (js/softfollow.js). settle = the knee has arrived: free tissue that
   *  ended up in bone is pushed back out (0.3 mm), as in Kn33-arthos js/parts.js outOfBone. */
  deformSoft(settle = true) {
    if (!this.knee.sdf) return;
    for (const key of SOFT_KEYS) {
      const mesh = this.soft.meshes[key]; if (!mesh) continue;
      const g = mesh.geometry;
      let d = this.follow[key];
      if (!d) {
        if (!this.tables) continue;                          // never moved: nothing to put back
        // soft.glb stores positions INTERLEAVED with its other vertex data: make them a plain x,y,z array first
        if (g.attributes.position.isInterleavedBufferAttribute) g.setAttribute('position', g.attributes.position.clone());
        d = this.follow[key] = this.followWeights(g, MODE[key]);
      }
      const pos = g.attributes.position, a = pos.array;
      if (!this.tables) a.set(d.base);
      else {
        followArray(this.tables, d.base, d.W, a);
        if (settle && MODE[key] !== 'line') this.outOfBone(a, d.fixed, d.base);
      }
      pos.needsUpdate = true;
      g.computeVertexNormals();
      if (g.boundsTree) g.boundsTree.refit();               // js/tri.js line-of-sight rays use it
    }
  }

  /** Weights (tibia, femur, patella) per vertex of a soft part, as built. mode: 'smooth' (evened out over the sheet),
   *  'raw', 'pieces' (one per piece), 'line' (from one end's weights to the other's). */
  followWeights(g, mode) {
    const base = g.attributes.position.array.slice(), n = base.length / 3, W = new Float32Array(3 * n), fixed = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const dd = this.restDists([base[3 * i], base[3 * i + 1], base[3 * i + 2]]);
      W.set(boneWeights(...dd), 3 * i);
      fixed[i] = Math.min(...dd) <= 0 ? 1 : 0;                // attached (in bone as built): stays on its bone
    }
    if (mode === 'line') {
      const { c, ax } = mainAxis(g), axis = { c: c.toArray(), ax: ax.toArray() };
      const tOf = i => (base[3 * i] - axis.c[0]) * axis.ax[0] + (base[3 * i + 1] - axis.c[1]) * axis.ax[1] + (base[3 * i + 2] - axis.c[2]) * axis.ax[2];
      let lo = 0, hi = 0;
      for (let i = 1; i < n; i++) { if (tOf(i) < tOf(lo)) lo = i; if (tOf(i) > tOf(hi)) hi = i; }
      const ends = [lo, hi].map(i => boneWeights(...this.restDists(base.slice(3 * i, 3 * i + 3))));
      return { base, W: lineWeightsW(base, axis, ends).W, fixed };
    }
    if (mode === 'raw' || !g.index) return { base, W, fixed };
    const nb = neighbours(g.index.array, n);
    return { base, W: mode === 'pieces' ? pieceWeights(W, nb) : smoothWeights(W, nb, 80, fixed), fixed };
  }

  /** v4.2: is knee-frame point p (posed) in the joint fluid: inside the synovial wall (soft-tissue cavity field, as built:
   *  restPoint), not in the fat pad, bone or a meniscus? null = no cavity field (soft tissue not loaded). */
  inCavity(p) {
    const cav = this.soft.cavity;
    if (!cav || !this.knee.sdf) return null;
    const r = this.restPoint(p[0], p[1], p[2]);
    return cav.fields.cavity.dist(r[0], r[1], r[2]) < -0.0005 && this.boneDist(p[0], p[1], p[2]) > 0 && this.knee.menField(p[0], p[1], p[2]) > 0;
  }
  /** v4.2: is p out of the joint (2 mm beyond the synovial wall or in the fat pad) and not in bone? false = no cavity field. */
  outsideJoint(p) {
    const cav = this.soft.cavity;
    if (!cav || !this.knee.sdf) return false;
    const r = this.restPoint(p[0], p[1], p[2]);
    return cav.fields.cavity.dist(r[0], r[1], r[2]) > 0.002 && this.boneDist(p[0], p[1], p[2]) > 0;
  }

  /** Signed distance (m) to the moved bones: tibia, femur (femInv), patella (patInv). */
  boneDist(x, y, z) {
    const B = this.knee.sdf.fields, f = this.knee.femInv.elements, m = this.knee.patInv.elements;
    if (this.away) return B.tibia.dist(x, y, z);   // knee-tears pull-out: the femur and patella stay in the box
    return Math.min(B.tibia.dist(x, y, z),
      B.femur.dist(f[0] * x + f[4] * y + f[8] * z + f[12], f[1] * x + f[5] * y + f[9] * z + f[13], f[2] * x + f[6] * y + f[10] * z + f[14]),
      B.patella.dist(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]));
  }
  /** Moved free tissue vertices (flat x,y,z array) that ended inside bone go back out to 0.3 mm outside it: a few steps
   *  along the distance gradient; a vertex still inside (caught where two bones meet) slides back toward where it was
   *  built (base = staying with the tibia) until it is out. */
  outOfBone(a, fixed, base) {
    const GAP = 0.0003, h = 0.0005;
    for (let i = 0; i < a.length; i += 3) {
      if (fixed && fixed[i / 3]) continue;                   // attached to its bone: leave it
      for (let it = 0; it < 3; it++) {
        const x = a[i], y = a[i + 1], z = a[i + 2], d = this.boneDist(x, y, z);
        if (d >= GAP) break;
        const gx = this.boneDist(x + h, y, z) - this.boneDist(x - h, y, z), gy = this.boneDist(x, y + h, z) - this.boneDist(x, y - h, z), gz = this.boneDist(x, y, z + h) - this.boneDist(x, y, z - h);
        const L = Math.hypot(gx, gy, gz);
        if (!(L > 0)) break;
        const k = (GAP - d) / L; a[i] += gx * k; a[i + 1] += gy * k; a[i + 2] += gz * k;
      }
      if (!base || this.boneDist(a[i], a[i + 1], a[i + 2]) >= 0) continue;
      const x0 = a[i], y0 = a[i + 1], z0 = a[i + 2], dx = base[i] - x0, dy = base[i + 1] - y0, dz = base[i + 2] - z0;
      for (let s = 0.05; s <= 1.0001; s += 0.05) {           // first point on the way back that is out of bone
        const x = x0 + dx * s, y = y0 + dy * s, z = z0 + dz * s;
        if (this.boneDist(x, y, z) >= GAP) { a[i] = x; a[i + 1] = y; a[i + 2] = z; break; }
      }
    }
  }

  /** Wet look on/off + the tuned look (settings.look). */
  setWet(on) { applyLook(Object.values(this.copies).map(m => m.material), settings.look, on); this.soft.setLook(settings.look); }
}
