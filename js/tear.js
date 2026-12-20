// knee-tears step 2A: the meniscal tear shown now (one at a time; SPEC "Tears" A: radial, vertical longitudinal, bucket-handle
// undisplaced / displaced; medial or lateral; anterior horn, body or posterior horn). Chosen on the Tear page (js/menu.js).
// - The torn meniscus is pre-made (tools/parts/tears.mjs -> models/knee/tears/<id>.glb, models/knee/tears.json): its mesh
//   REPLACES the meniscus mesh of the knee (room knee and the scope's copy share it), so it slides with flexion and is
//   pushed out of the femur like the normal one (js/knee.js menHook). "No tear" puts the original mesh back.
// - The torn part moves on top of that slide (js/tearmath.js): radial lips open, a longitudinal fragment lifts / slides in,
//   a bucket-handle rolls into the notch. Only the moving vertices are rewritten, with their normals.
// - dist(): the torn meniscus for the probe touch / stop (js/kneeparts.js menTouch): the vacated place is free, the moved
//   part is solid. The intact field stays for the knee positions and the scope lens (js/kneepose.js, js/scope.js).
// - update(): the real probe tip takes / moves / lets go of the torn part (js/tearmath.js dragStep). speedMMs = how fast
//   the held tissue moves (js/contact.js buzzes while it moves); onFlip() = a bucket-handle went past half way (one pulse).
// knee-tears step 2B: three more tears from the same system: a FLAP (starts flipped under the meniscus; the probe pulls it
// back out; it settles out or under like the bucket-handle, with the same half-way pulse), a HORIZONTAL cleavage (the probe
// enters the split and lifts the upper leaf; the leaf stops at the femoral condyle: _femurCap) and a COMPLEX / degenerative
// tear (worn, irregular free edge + 4 small radial clefts whose lips the probe can open).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { tearModel, vertexOffset, tearDist, dragStep, fragPose, fragReach } from './tearmath.js';
import { KS } from './kneescale.js';
import { MEN_SLIDE } from './knee.js';
import { gradient } from './sdf.js';

const DIR = 'models/knee/';
const DRACO = 'https://cdn.jsdelivr.net/npm/three@0.176.0/examples/jsm/libs/draco/gltf/';
export const TEAR_TYPES = ['none', 'radial', 'long', 'bucket', 'bucketD', 'flap', 'horiz', 'complex'];   // bucketD = bucket-handle, displaced
export const TEAR_NAME = { none: 'No tear', radial: 'Radial', long: 'Longitudinal', bucket: 'Bucket-handle', bucketD: 'Bucket displaced',
  flap: 'Flap', horiz: 'Horizontal', complex: 'Complex' };
export const TEAR_LONG = { none: 'No tear', radial: 'radial tear', long: 'vertical longitudinal tear (peripheral)', bucket: 'bucket-handle tear (undisplaced)',
  bucketD: 'bucket-handle tear (displaced into the notch)', flap: 'flap tear (flipped under the meniscus)', horiz: 'horizontal cleavage tear',
  complex: 'complex / degenerative tear' };
const NEW2B = { flap: 1, horiz: 1, complex: 1 };   // knee-tears step 2B types
export const LEAF_SQUASH_M = 0.001;                  // step 2B: a lifted horizontal leaf may press this far into the femur (m)
export const MEN_NAME = { m: 'medial', l: 'lateral' };
export const LOCS = ['ant', 'body', 'post'];
export const LOC_NAME = { ant: 'anterior horn', body: 'body', post: 'posterior horn' };
const KEY = { m: 'meniscus_m', l: 'meniscus_l' };

export class Tear {
  /** c = { knee (js/knee.js), parts (js/kneeparts.js), onFlip(), onChange(), onReset() (repair R1) } */
  constructor(c) {
    this.c = c; this.knee = c.knee; this.parts = c.parts;
    this.list = null;              // models/knee/tears.json
    this.cache = {};               // tear id -> { geo, W, A, rest }
    this.orig = {};                // meniscus key -> { geo, rest } (the normal mesh, to put back)
    this.cur = null;               // { choice, model, key, geo, W, A, rest, slid, moved, ... } or null = no tear
    this.st = { state: [], take: null, speed: 0 };
    this.choice = { type: 'none', men: 'm', loc: 'post' };
    this.msg = '';
    this.speedMMs = 0;
    this._busy = null;
  }

  get active() { return !!this.cur; }

  async loadList() {
    if (!this.list) this.list = await (await fetch(DIR + 'tears.json', { cache: 'no-store' })).json();
    return this.list;
  }

  /** Show a tear: type (TEAR_TYPES), men 'm' | 'l', loc 'ant' | 'body' | 'post'. Resolves when it is shown. */
  async select(type, men, loc) {
    const ch = { type, men, loc };
    this.choice = ch;
    const job = (this._busy || Promise.resolve()).then(() => this._select(ch)).catch(e => { console.warn('tear', e); this.msg = 'Could not load the tear: ' + e.message; });
    this._busy = job;
    await job;
    if (this.c.onChange) this.c.onChange();
  }

  async _select(ch) {
    if (ch !== this.choice) return;                       // a newer choice came first
    const K = this.knee;
    if (!K.parts.meniscus_m) throw new Error('knee not loaded');
    if (ch.type === 'none') { this._restore(); this.msg = 'Normal menisci.'; return; }
    const list = await this.loadList(), base = ch.type === 'bucketD' ? 'bucket' : ch.type, id = `${base}-${ch.men}-${ch.loc}`;
    const t = list.tears.find(x => x.id === id);
    if (!t) throw new Error('no tear ' + id);
    const g = await this._geometry(t);
    if (ch !== this.choice) return;
    this._restore();
    const key = KEY[ch.men], model = tearModel(t, KS.s, ch.type === 'bucketD');
    if (model.frag) { model.frag.stamp = 0; model.frag.pushed = false; fragReach(model, g.rest, g.W, g.A); }
    if (!this.orig[key]) {   // the normal mesh and its as-built positions (it may be slid now)
      const s = K.men[key];
      this.orig[key] = { geo: K.parts[key].geometry, rest: s ? s.base.slice() : K.parts[key].geometry.attributes.position.array.slice() };
    }
    const geo = g.geo, pos = geo.attributes.position;
    pos.array.set(g.rest);
    const moved = [];
    for (let i = 0; i < g.W.length; i++) if (g.W[i] !== 0) moved.push(i);
    this.cur = { choice: ch, model, key, geo, W: g.W, A: g.A, rest: g.rest, slid: g.rest.slice(), moved: Uint32Array.from(moved), nrm: g.nrm || (g.nrm = normalPlan(geo, moved)) };
    if (model.type === 'horiz') this.cur.leafPts = leafSamples(model, g.rest, g.W, g.A);   // step 2B: the leaf's highest points
    this.st = { state: model.rest.slice(), take: null, speed: 0 };
    this._lastState = null;
    this._setMesh(key, geo, g.rest);
    this.apply(true);
    this.msg = `${TEAR_LONG[ch.type]}, ${MEN_NAME[ch.men]} meniscus, ${LOC_NAME[ch.loc]}.`;
  }

  /** The torn mesh of tear t (loaded once): { geo, W (weights), A (along-tear, m), rest (positions as built) }. */
  async _geometry(t) {
    if (this.cache[t.id]) return this.cache[t.id];
    const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO));
    const gltf = await loader.loadAsync(DIR + t.file);
    let geo = null;
    gltf.scene.traverse(o => { if (o.isMesh && !geo) geo = o.geometry; });
    if (!geo) throw new Error('empty tear file ' + t.file);
    const s = KS.s;
    if (s !== 1) geo.scale(s, s, s);
    const uv = geo.attributes.uv, n = geo.attributes.position.count, W = new Float32Array(n), A = new Float32Array(n);
    for (let i = 0; i < n; i++) { W[i] = uv.getX(i); A[i] = uv.getY(i) * 100 * 0.001 * s; }   // (w, a/100 mm) -> a in metres
    if (NEW2B[t.type]) for (let i = 0; i < n; i++) if (Math.abs(W[i]) < 0.001) W[i] = 0;   // step 2B: Draco's rounding is not "moving"
    geo.deleteAttribute('uv');                            // not a texture: the scope's meniscus look must not read it
    geo.computeVertexNormals();
    geo.computeBoundingSphere(); geo.boundingSphere.radius += 0.04 * s;   // the moving part stays inside it (no culling)
    return (this.cache[t.id] = { geo, W, A, rest: geo.attributes.position.array.slice() });
  }

  /** Put the mesh on the knee (room + scope copy) as built; the knee slides it to the pose now. */
  _setMesh(key, geo, rest) {
    this.knee.setMeniscus(key, geo, rest);
    const cp = this.parts.copies && this.parts.copies[key];
    if (cp) cp.geometry = geo;
    this.parts._near = null;                              // tour / drill points on a meniscus: find their vertex again
  }

  _restore() {
    if (!this.cur) return;
    const key = this.cur.key, o = this.orig[key];
    this.cur = null; this.st = { state: [], take: null, speed: 0 }; this.speedMMs = 0;
    if (o) this._setMesh(key, o.geo, o.rest);
  }

  /** Back to the tear's start: lips closed, fragment in place, bucket-handle in place (or in the notch if displaced). */
  reset() {
    if (!this.cur) return;
    if (this.c.onReset) this.c.onReset();                 // knee-tears repair R1: Reset tear clears the stitches (js/repair.js)
    this.st = { state: this.cur.model.rest.slice(), take: null, speed: 0 };
    this.apply(true);
  }

  // ---------- the knee's slide (js/knee.js calls this after it moved a meniscus) ----------
  onSlid(key, arr) {
    const c = this.cur; if (!c || c.key !== key || arr !== c.geo.attributes.position.array) return;
    c.slid.set(arr);
    this.apply(true, false);
  }

  /** Meniscus slide now (m, back along −z) of the torn meniscus: the rest frame = knee frame + this along z. */
  shiftZ(key = this.cur && this.cur.key) {
    const k = this.knee.menK || 0, r = MEN_SLIDE.find(x => x[0] === key);
    return r ? KS.s * k * (r[1] + r[2]) / 2 : 0;
  }

  /** Write the moved vertices (slid + tear offset) and their normals. force = even if the state did not change. */
  apply(force = false, normals = true) {
    const c = this.cur; if (!c) return;
    const stKey = this.st.state.map(x => x.toFixed(5)).join();
    if (!force && stKey === this._lastState) return;
    this._lastState = stKey;
    if (c.model.type === 'bucket') this._femurPush();
    const pos = c.geo.attributes.position, a = pos.array, R = c.rest, S = c.slid, off = [0, 0, 0], p = [0, 0, 0];
    for (const i of c.moved) {
      p[0] = R[3 * i]; p[1] = R[3 * i + 1]; p[2] = R[3 * i + 2];
      vertexOffset(c.model, this.st.state, p, c.W[i], c.A[i], off);
      a[3 * i] = S[3 * i] + off[0]; a[3 * i + 1] = S[3 * i + 1] + off[1]; a[3 * i + 2] = S[3 * i + 2] + off[2];
    }
    pos.needsUpdate = true;
    if (normals) partialNormals(c.geo, c.nrm);
  }

  /** Displaced bucket-handle: keep each handle section out of the femur in the pose now (pushed along the femur field). */
  _femurPush() {
    const c = this.cur, F = c.model.frag, sig = this.st.state[0], K = this.knee;
    const B = K.sdf && K.sdf.fields;
    for (const b of F.bins) b.push = [0, 0, 0];
    F.pushed = false; F.stamp = (F.stamp || 0) + 1;
    if (!B || !(sig > 0.02)) return;
    const P = fragPose(c.model, sig), zs = this.shiftZ(), fi = K.femInv.elements;
    const femAt = (x, y, z) => B.femur.dist(fi[0] * x + fi[4] * y + fi[8] * z + fi[12], fi[1] * x + fi[5] * y + fi[9] * z + fi[13], fi[2] * x + fi[6] * y + fi[10] * z + fi[14]);
    const raw = F.bins.map((b, i) => {
      const q = P.bins[i], p = [q.T[0], q.T[1], q.T[2] - zs];   // the section's centre now (knee frame)
      const d = femAt(...p), need = b.r + 0.0005 * KS.s;
      if (!(d < need)) return [0, 0, 0];
      const g = gradient(femAt, p, 0.0005), k = Math.min(need - d, 0.008 * KS.s);
      return [g[0] * k, g[1] * k, g[2] * k];
    });
    F.bins.forEach((b, i) => {   // smooth along the handle (no kinks)
      let s = [0, 0, 0], w = 0;
      for (let j = Math.max(0, i - 3); j <= Math.min(F.bins.length - 1, i + 3); j++) { const k = 1 / (1 + Math.abs(i - j)); s = [s[0] + raw[j][0] * k, s[1] + raw[j][1] * k, s[2] + raw[j][2] * k]; w += k; }
      const best = raw.slice(Math.max(0, i - 1), i + 2).reduce((m, r) => Math.max(m, Math.hypot(...r)), 0), sl = Math.hypot(...s) / w;
      b.push = sl > 0 ? s.map(x => x / w * Math.max(1, best / sl)) : [0, 0, 0];
      if (sl > 0) F.pushed = true;
    });
    F.stamp++;
  }

  /** Step 2B, horizontal cleavage: the lifted upper leaf stops at the femoral condyle (pose now). was = the lift before
   *  this frame. The leaf's highest points (leafPts) may press LEAF_SQUASH_M into the femur's cartilage (both are soft; the
   *  femur already sits on the meniscus) beyond where they were with the split closed (or 0.2 mm off it), no more. A valgus
   *  (medial) or figure-of-4 (lateral) position opens the joint: more room to lift. */
  _femurCap(was) {
    const c = this.cur, K = this.knee, B = K.sdf && K.sdf.fields, x = this.st.state[0];
    if (!B || !B.femur || !K.femInv || !(x > was) || !(x > 0.005) || K.away) return;   // knee-tears pull-out: no femur on the leaf
    const fi = K.femInv.elements, S = c.slid, R = c.rest, off = [0, 0, 0], pr = [0, 0, 0], st = [0];
    const femAt = (px, py, pz) => B.femur.dist(fi[0] * px + fi[4] * py + fi[8] * pz + fi[12], fi[1] * px + fi[5] * py + fi[9] * pz + fi[13], fi[2] * px + fi[6] * py + fi[10] * pz + fi[14]);
    const gap = (lift, i) => {   // femur distance of leaf point i at this lift (slid mesh = knee frame)
      st[0] = lift; pr[0] = R[3 * i]; pr[1] = R[3 * i + 1]; pr[2] = R[3 * i + 2];
      vertexOffset(c.model, st, pr, c.W[i], c.A[i], off);
      return femAt(S[3 * i] + off[0], S[3 * i + 1] + off[1], S[3 * i + 2] + off[2]);
    };
    const key = `${this.shiftZ()},${fi.join()}`;   // the floor: how near each point may come (new pose = new floor)
    if (c.leafKey !== key) { c.leafKey = key; c.leafFloor = c.leafPts.map(i => Math.min(gap(0, i), 0.0002 * KS.s) - LEAF_SQUASH_M * KS.s); }
    const ok = lift => c.leafPts.every((i, k) => gap(lift, i) >= c.leafFloor[k]);
    if (ok(x)) return;
    let lo = ok(was) ? was : 0, hi = x;
    for (let it = 0; it < 8; it++) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
    this.st.speed *= Math.max(0, (lo - was) / (x - was));
    this.st.state[0] = lo;
  }

  // ---------- probe ----------
  /** Knee-frame point -> the torn meniscus's rest frame (slide undone). */
  toRest(p) { return [p[0], p[1], p[2] + this.shiftZ()]; }
  /** Signed distance (m) from a knee-frame point to the menisci with this tear (js/kneeparts.js menTouch). */
  dist(x, y, z) {
    const K = this.knee, c = this.cur;
    if (!c || (x >= 0) !== (c.key === 'meniscus_m')) return K.menField(x, y, z);   // the other meniscus: as before
    // the box stop asks the same points more than once per frame: keep the last 16 answers while nothing moved
    const C = this._dc || (this._dc = { key: '', pts: new Float64Array(64), n: 0, k: 0 }), sz = this.shiftZ();
    const key = `${this.st.state.join()},${sz},${c.model.frag ? c.model.frag.stamp : 0},${c.model.id}`;
    if (key !== C.key) { C.key = key; C.n = 0; C.k = 0; }
    const P = C.pts;
    for (let i = 0; i < C.n; i++) if (P[4 * i] === x && P[4 * i + 1] === y && P[4 * i + 2] === z) return P[4 * i + 3];
    const M = K.sdf.fields.menisci, d = tearDist(c.model, this.st.state, [x, y, z + sz], q => M.dist(q[0], q[1], q[2])).d;
    P[4 * C.k] = x; P[4 * C.k + 1] = y; P[4 * C.k + 2] = z; P[4 * C.k + 3] = d; C.k = (C.k + 1) % 16; C.n = Math.min(16, C.n + 1);
    return d;
  }

  /** Every frame in MR, before the contact stop. tip = the REAL probe tip (knee frame, metres) or null. Returns events. */
  update(dt, tip) {
    const c = this.cur;
    this.speedMMs = 0;
    if (!c || !this.knee.sdf) return [];
    const M = this.knee.sdf.fields.menisci, men = q => M.dist(q[0], q[1], q[2]);
    const r = tip && (tip[0] >= 0) === (c.key === 'meniscus_m') ? this.toRest(tip) : null;
    const was = this.st.state[0], ev = dragStep(c.model, this.st, r, dt, p => tearDist(c.model, this.st.state, p, men));
    if (c.leafPts) this._femurCap(was);
    this.speedMMs = this.st.speed * 1000;
    if (ev.includes('flip') && this.c.onFlip) this.c.onFlip();
    this.apply();
    return ev;
  }

  /** True while the probe holds a torn part. */
  get held() { return !!(this.st && this.st.take); }

  // ---------- text ----------
  /** One line about the torn part now (Tear page, monitor). */
  stateText() {
    const c = this.cur; if (!c) return this.msg || 'No tear.';
    const s = this.st.state, held = this.held ? ' · HELD by the probe' : '';
    if (c.model.radial) return `Gap at the free edge ${((2 * c.model.radial.base + s[0] + s[1]) * c.model.radial.gap * 1000).toFixed(1)} mm${held}`;
    if (c.model.type === 'bucket') return `Handle ${s[0] >= 0.99 ? 'IN THE NOTCH' : s[0] <= 0.01 ? 'in place' : `${(s[0] * 100).toFixed(0)} % of the way to the notch`}${held}`;
    if (c.model.type === 'flap') return `Flap ${s[0] >= 0.99 ? 'HIDDEN under the meniscus' : s[0] <= 0.01 ? 'OUT, in view' : `${((1 - s[0]) * 100).toFixed(0)} % out`}${held}`;
    if (c.model.type === 'horiz') return `Upper leaf ${s[0] <= 0.01 ? 'down (split closed)' : `lifted ${(s[0] * 100).toFixed(0)} %`}${held}`;
    if (c.model.complex) {
      const C = c.model.complex.clefts, g = C.map((r, k) => (2 * r.base + s[2 * k] + s[2 * k + 1]) * r.gap * 1000);
      return `Worn edge, ${C.length} small tears · widest gap ${Math.max(...g).toFixed(1)} mm${held}`;
    }
    return `Inner part ${s[0] <= 0.01 ? 'in place' : `lifted ${(s[0] * 100).toFixed(0)} %`}${held}`;
  }
}

/** Step 2B, horizontal: per 1 mm along the split, the leaf vertex that is highest when fully lifted (for _femurCap). */
function leafSamples(model, rest, W, A) {
  const best = new Map(), off = [0, 0, 0], p = [0, 0, 0], full = [1];
  for (let i = 0; i < W.length; i++) {
    if (!(W[i] > 0.6)) continue;
    p[0] = rest[3 * i]; p[1] = rest[3 * i + 1]; p[2] = rest[3 * i + 2];
    vertexOffset(model, full, p, W[i], A[i], off);
    const k = Math.round(A[i] / (0.001 * KS.s)), y = p[1] + off[1], b = best.get(k);
    if (!b || y > b.y) best.set(k, { i, y });
  }
  return [...best.values()].map(b => b.i);
}

// ---------- normals of the moving part only (the rest of the mesh keeps its normals) ----------
/** Which faces / vertices to redo when `moved` vertices move: every face touching a vertex of a face that touches them. */
function normalPlan(geo, moved) {
  const idx = geo.index.array, n = geo.attributes.position.count, nF = idx.length / 3;
  const m1 = new Uint8Array(n); for (const i of moved) m1[i] = 1;
  const v2 = new Uint8Array(n);
  for (let f = 0; f < nF; f++) { const a = idx[3 * f], b = idx[3 * f + 1], c = idx[3 * f + 2]; if (m1[a] || m1[b] || m1[c]) { v2[a] = v2[b] = v2[c] = 1; } }
  const faces = [];
  for (let f = 0; f < nF; f++) { const a = idx[3 * f], b = idx[3 * f + 1], c = idx[3 * f + 2]; if (v2[a] || v2[b] || v2[c]) faces.push(f); }
  const verts = []; for (let i = 0; i < n; i++) if (v2[i]) verts.push(i);
  return { faces: Uint32Array.from(faces), verts: Uint32Array.from(verts), mask: v2 };
}
function partialNormals(geo, plan) {
  const idx = geo.index.array, P = geo.attributes.position.array, N = geo.attributes.normal, A = N.array;
  for (const i of plan.verts) A[3 * i] = A[3 * i + 1] = A[3 * i + 2] = 0;
  const mk = plan.mask;
  for (const f of plan.faces) {
    const a = idx[3 * f], b = idx[3 * f + 1], c = idx[3 * f + 2];
    const ux = P[3 * b] - P[3 * a], uy = P[3 * b + 1] - P[3 * a + 1], uz = P[3 * b + 2] - P[3 * a + 2];
    const vx = P[3 * c] - P[3 * a], vy = P[3 * c + 1] - P[3 * a + 1], vz = P[3 * c + 2] - P[3 * a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (mk[a]) { A[3 * a] += nx; A[3 * a + 1] += ny; A[3 * a + 2] += nz; }
    if (mk[b]) { A[3 * b] += nx; A[3 * b + 1] += ny; A[3 * b + 2] += nz; }
    if (mk[c]) { A[3 * c] += nx; A[3 * c + 1] += ny; A[3 * c + 2] += nz; }
  }
  // only the planned vertices got all their faces: normalise those, leave the others as they were
  for (const i of plan.verts) { const l = Math.hypot(A[3 * i], A[3 * i + 1], A[3 * i + 2]) || 1; A[3 * i] /= l; A[3 * i + 1] /= l; A[3 * i + 2] /= l; }
  N.needsUpdate = true;
}
export const _test = { normalPlan, partialNormals, leafSamples };
void THREE;
