// knee-tears repair R1: the shared repair engine in the app (SPEC "Repair module" R1; maths in js/repairmath.js).
// - Needle passes (knee-frame paths; R4 inside-out / R5 outside-in needles will make them) are analysed against the active
//   tear (js/tear.js): surface entered, crosses the tear, bite each side, angle to the tear line, capsule exit, skin (R2).
// - Two passes make a stitch (vertical / horizontal / oblique); Tie ties every untied stitch: the tear is then held closed
//   within 2.5 mm along it of each tied stitch (js/tearmath.js m.hold), so the probe still opens it between stitches that are
//   more than 5 mm apart. A tied bucket-handle no longer flips into the notch: it springs back.
// - Bucket-handle: passes count only with the handle reduced (in place). Stitches belong to the active tear: a new tear,
//   Reset tear or No tear clears them. "Remove last stitch". Debug: 3 vertical stitches on a longitudinal tear (or a
//   bucket-handle in place), DEBUG_MM apart, tied.
// - Sutures are drawn as thin blue tubes (2-0 suture, 0.3 mm) in the room knee and in the scope picture. Each suture point is
//   tied to the nearest meniscus vertex on its own side of the tear, so it slides with the meniscus and moves with the torn
//   part (an untied stitch's thread stretches across an opened tear).
// - Haptics (R4 / R5): needleBuzz(tip) = buzz only while a needle tip is inside the meniscus and moving.
// - repair R3 (js/danger.js): each pass also gets the spoon stop (the needle stops on the spoon: safe) and the nearest danger
//   structure to the needle outside the meniscus (red warning when it touches one); redone when the spoon / incision changes
//   (refreshOut). Tie: knot warning (incision too far back or spoon out; Espejo-Baena 2007, Patterson 2019).
import * as THREE from 'three';
import { analysePass, outside, makeStitch, spacingOf, holdFn, needleBuzz, debugPasses, loopPath, tearLocal, REPAIR, REPAIRABLE, SIDE_NAME, SURF_NAME } from './repairmath.js';
import { tearDist } from './tearmath.js';
import { SCOPE_LAYER } from './scope.js';
import { scopeLook } from './optics.js';

export const DEBUG_MM = [4, 6, 8];         // debug stitch spacing choices (Repair page)
const SUTURE_R = 0.00015, SIDES = 6;       // 2-0 suture: 0.3 mm across
const COLOR = 0x2f55c8;                    // blue braided suture
const f1 = x => (x === null || x === undefined || !Number.isFinite(x) ? '—' : x.toFixed(1));

export class Repair {
  /** c = { knee (js/knee.js), parts (js/kneeparts.js), tear (js/tear.js) } */
  constructor(c) {
    this.c = c; this.knee = c.knee; this.parts = c.parts; this.tear = c.tear;
    this.skin = c.skin || null;   // repair R2 (js/skin.js): skin exit of a pass
    this.danger = c.danger || null;   // repair R3 (js/danger.js): spoon, danger structures, knot warning
    this.knot = null;          // repair R3: knot warning of the last Tie
    this.version = 0;          // bumped when passes / stitches change (js/danger.js redraws the needle tips)
    this.passes = [];          // passes not yet made into a stitch
    this.stitches = [];        // { kind, passes, holds, a, lo, hi, tied, warn, thread }
    this.ref = null;           // the tear (tear.cur) the stitches belong to
    this.msg = '';
    this.debugMM = DEBUG_MM[0];
    this._key = null; this._ver = -1; this._dirty = true; this._grid = null; this._last = null;
    const geo = new THREE.BufferGeometry();
    this.room = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: COLOR, roughness: 0.55, metalness: 0 }));
    this.scope = new THREE.Mesh(geo, scopeLook(new THREE.MeshPhysicalMaterial({ color: COLOR, roughness: 0.5, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.2 }), 'plain'));
    this.scope.layers.set(SCOPE_LAYER);   // the scope camera sees only this layer
    for (const o of [this.room, this.scope]) { o.frustumCulled = false; o.visible = false; o.name = 'sutures'; }
  }

  get model() { return this.tear.cur ? this.tear.cur.model : null; }
  /** The active tear can be repaired in this version (longitudinal, bucket-handle, radial). */
  canRepair() { const m = this.model; return !!(m && REPAIRABLE[m.type]); }
  get untied() { return this.stitches.filter(s => !s.tied).length; }

  // ---------- the tear the stitches belong to ----------
  /** Stitches belong to the active tear: another tear (or none) clears them. The sutures hang on its meniscus mesh. */
  sync() {
    const c = this.tear.cur;
    if (c !== this.ref) { this.passes = []; this.stitches = []; this.ref = c; this._grid = null; this._dirty = true; this.knot = null; this.version++; }
    const key = c ? c.key : null;
    if (key !== this._key) {
      this.room.removeFromParent(); this.scope.removeFromParent();
      if (key) {
        this.knee.parts[key].add(this.room);
        const cp = this.parts.copies && this.parts.copies[key];
        if (cp) cp.add(this.scope);
      }
      this._key = key;
    }
  }

  /** Remove every stitch and pass (Reset tear calls this first). */
  clear(msg = '') {
    this.sync();
    this.passes = []; this.stitches = []; this.knot = null; this.version++;
    this._hold(false);
    this._dirty = true; this.msg = msg;
  }

  /** Tied stitches -> the tear's hold (js/tearmath.js m.hold); a held bucket-handle springs back instead of flipping. */
  _hold(apply = true) {
    const c = this.tear.cur; if (!c) return;
    const m = c.model;
    if (m._bistable === undefined) m._bistable = m.bistable;
    m.hold = REPAIRABLE[m.type] ? holdFn(this.stitches) : null;
    m.bistable = m._bistable && !m.hold;
    this.tear._dc = null; this.tear._lastState = null;    // its touch-distance cache does not know the hold
    if (apply) this.tear.apply(true);
  }

  /** What the maths needs about the tear now. */
  env() {
    const T = this.tear, M = this.knee.sdf.fields.menisci, S = this.parts.soft;
    const cavity = S && S.cavity ? k => { const q = S.restOf ? S.restOf(k) : k; return S.cavity.fields.cavity.dist(q[0], q[1], q[2]); } : null;
    const skinHit = this.skin && this.skin.ready ? (a, b) => this.skin.hit(a, b) : null;   // repair R2: skin exit
    const dg = this.danger && this.danger.ready ? this.danger : null;                        // repair R3: spoon, structures
    return { m: T.cur.model, state: T.st.state, men: q => M.dist(q[0], q[1], q[2]), shiftZ: T.shiftZ(), cavity, skinHit,
      spoon: dg ? dg.spoon : null, danger: dg ? dg.D : null };
  }
  _dist() { const e = this.env(); return r => tearDist(e.m, e.state, r, e.men).d; }

  // ---------- passes, stitches, tie ----------
  /** A needle pass along a knee-frame path. Returns the analysis (also kept when it counts), or null (no repairable tear). */
  addPass(path) {
    this.sync();
    if (!this.canRepair() || !this.knee.sdf) { this.msg = 'No repairable tear: choose a longitudinal, bucket-handle (in place) or radial tear.'; return null; }
    const p = analysePass(this.env(), path);
    if (!p.ok) { this.msg = `Pass not counted: ${p.why}.`; return p; }
    p.thread = this._thread(p.track);
    p.path = path.map(q => q.slice());
    this.passes.push(p);
    this._dirty = true; this.version++;
    this.msg = `Pass ${this.passes.length}: ${passText(p)}`;
    return p;
  }

  /** The last two passes -> a stitch. Returns it, or null. */
  makeStitch() {
    this.sync();
    if (this.passes.length < 2) { this.msg = 'A stitch needs 2 passes.'; return null; }
    const [p1, p2] = this.passes.slice(-2), m = this.model, dist = this._dist();
    const s = makeStitch(m, p1, p2);
    const L = tearLocal(m, p1.track[0]), inward = m.radial ? L.tan.map(x => -x) : L.out.map(x => -x);
    const loop = loopPath(dist, p1.track[0], p2.track[0], p1.surface === p2.surface, inward, SUTURE_R + 0.00005);
    s.thread = this._thread([...p1.track.slice().reverse(), ...loop.slice(1, -1), ...p2.track]);
    this.passes = [];
    this.stitches.push(s);
    this._dirty = true; this.version++;
    this.msg = `Stitch ${this.stitches.length}: ${s.kind}${s.warn.length ? ' · ' + s.warn.join('; ') : ''}.`;
    return s;
  }

  /** Tie every untied stitch (at the knee position now). */
  tie() {
    this.sync();
    let n = 0;
    for (const s of this.stitches) if (!s.tied) { s.tied = true; n++; }
    this._hold();
    this._dirty = true; this.version++;
    this.knot = n && this.danger && this.danger.ready ? this.danger.knotText(this.allPasses()) : null;   // repair R3
    this.msg = (n ? `Tied ${n} stitch${n > 1 ? 'es' : ''}.` : 'Nothing to tie.') + (this.knot ? ' ' + this.knot : '');
    return n;
  }

  /** Remove the last stitch (or the passes not yet made into one). */
  removeLast() {
    this.sync();
    if (this.passes.length) { this.passes = []; this.msg = 'Passes removed.'; }
    else if (this.stitches.pop()) this.msg = `Last stitch removed (${this.stitches.length} left).`;
    else this.msg = 'No stitch to remove.';
    this._hold(); this._dirty = true; this.version++;
  }

  /** Debug: 3 vertical stitches DEBUG_MM apart across the middle of a longitudinal tear (or a bucket-handle in place), tied. */
  debug() {
    this.sync();
    const m = this.model;
    if (!m || !m.frag) { this.msg = 'Debug stitches: choose a longitudinal tear (or a bucket-handle in place) on the Tear page.'; return false; }
    this.tear.reset();                                     // clears the stitches too (onReset)
    if (m.type === 'bucket' && this.tear.st.state[0] > REPAIR.reduced) { this.msg = 'Debug stitches: the bucket-handle is displaced. Choose "in place" (or push it back).'; return false; }
    const e = this.env(), dist = r => tearDist(m, e.state, r, e.men).d, F = m.frag, mid = (F.a0 + F.a1) / 2, sp = this.debugMM * 0.001;
    for (const k of [-1, 0, 1]) {
      const P = debugPasses(m, dist, mid + k * sp);
      if (!P) { this.msg = 'Debug stitches: could not find the meniscus there.'; return false; }
      for (const path of P) { const p = this.addPass(path.map(r => [r[0], r[1], r[2] - e.shiftZ])); if (!p || !p.ok) return false; }
      this.makeStitch();
    }
    this.tie();
    this.msg = `Debug: 3 vertical stitches ${this.debugMM} mm apart, tied.`;
    return true;
  }

  /** repair R3: every pass (in stitches first, then the ones waiting). */
  allPasses() { return [...this.stitches.flatMap(s => s.passes), ...this.passes]; }

  /** repair R3: the spoon or the incision changed: redo each pass outside the meniscus (spoon stop, nearest structure). */
  refreshOut() {
    const ps = this.allPasses().filter(p => p.path && p.exit);
    if (!ps.length || !this.tear.cur || !this.canRepair()) return;
    const e = this.env();
    for (const p of ps) Object.assign(p, outside(e, p.path, p.exit, p.capsule, p.skinMM));
    this.version++;
  }

  /** R4 / R5: haptics for a needle tip (knee frame, or null): [strength, ms] while inside the meniscus and moving, else null. */
  needleBuzz(tip, dt) {
    const last = this._last; this._last = tip ? tip.slice() : null;
    if (!tip || !last || !(dt > 0)) return null;
    const v = Math.hypot(tip[0] - last[0], tip[1] - last[1], tip[2] - last[2]) / dt;
    return needleBuzz(this.parts.menTouch(tip[0], tip[1], tip[2]) * 1000, v * 1000);
  }

  // ---------- text (Repair page) ----------
  statusLine() {
    const c = this.tear.cur;
    if (!c) return 'No tear. Choose one on the Tear page.';
    if (!this.canRepair()) return 'This tear type is not repaired in this version (longitudinal, bucket-handle, radial only).';
    const n = this.stitches.length, t = n - this.untied;
    const b = c.model.type === 'bucket' ? (this.tear.st.state[0] > REPAIR.reduced ? ' · handle NOT reduced' : ' · handle reduced') : '';
    return `${n} stitch${n === 1 ? '' : 'es'} (${t} tied)${this.passes.length ? ` · ${this.passes.length} pass${this.passes.length > 1 ? 'es' : ''} waiting` : ''}${b}`;
  }
  /** One line per stitch (up to max), along the tear order kept as made. */
  stitchLines(max = 5) {
    const sp = spacingOf(this.stitches);
    return this.stitches.slice(0, max).map((s, i) => {
      const [p1, p2] = s.passes, ang = [p1, p2].map(p => p.cross && p.cross.angleDeg).filter(x => Number.isFinite(x));
      const bites = s.holds ? `${f1(Math.min(p1.cross.bites[0].mm, p2.cross.bites[0].mm))}/${f1(Math.min(p1.cross.bites[1].mm, p2.cross.bites[1].mm))} mm` : 'misses';
      const near = [sp[i].prevMM, sp[i].nextMM].filter(x => x !== null), gap = near.length ? `${f1(Math.min(...near))} mm${sp[i].ok ? '' : ' !'}` : '—';
      return `${i + 1} ${s.kind}, ${s.tied ? 'TIED' : 'untied'} · bites ${bites} · ${ang.length ? Math.round(ang.reduce((x, y) => x + y) / ang.length) + '°' : '—'} · next ${gap}`;
    }).concat(this.stitches.length > max ? [`… and ${this.stitches.length - max} more`] : []);
  }
  /** Live warnings (Repair page). */
  warnings() {
    const w = [], sp = spacingOf(this.stitches), [lo, hi] = REPAIR.aimMM;
    this.stitches.forEach((s, i) => {
      for (const x of s.warn) w.push(`Stitch ${i + 1}: ${x}.`);
      const near = [sp[i].prevMM, sp[i].nextMM].filter(x => x !== null);
      if (near.length && !sp[i].ok) w.push(`Stitch ${i + 1}: ${near.map(f1).join(' / ')} mm to its neighbour (aim ${lo}–${hi} mm).`);
    });
    const m = this.model;
    if (m && m.type === 'bucket' && this.tear.st.state[0] > REPAIR.reduced && this.stitches.length) w.push('The bucket-handle is out of place.');
    // repair R3: a needle touching a danger structure; the incision; the knot
    const touch = this.allPasses().find(p => p.near && p.near.touch);
    if (touch) w.unshift(`A needle touches the ${touch.near.name}!`);
    if (this.danger) for (const x of this.danger.warn) w.push(x.text);
    if (this.knot) w.push(this.knot);
    return w;
  }

  // ---------- drawing ----------
  /** Rest points -> a thread: each point tied to the nearest meniscus vertex on its own side of the tear. */
  _thread(pts) {
    const c = this.tear.cur, m = c.model, e = this.env(), G = this._vertexGrid();
    const side = p => (m.radial ? (tearLocal(m, p).g >= 0 ? 1 : -1) : tearDist(m, e.state, p, e.men).part === 'frag' ? 1 : 0);
    const R = c.rest, att = new Int32Array(pts.length);
    pts.forEach((p, i) => { att[i] = G.nearest(p, side(p), R); });
    return { pts: pts.map(p => p.slice()), att };
  }

  /** A 1 mm grid of the torn meniscus's vertices (as built), with each vertex's side of the tear. */
  _vertexGrid() {
    if (this._grid) return this._grid;
    const c = this.tear.cur, m = c.model, R = c.rest, n = R.length / 3, side = new Int8Array(n), cells = new Map(), C = 0.001;
    for (let i = 0; i < n; i++) {
      const p = [R[3 * i], R[3 * i + 1], R[3 * i + 2]];
      side[i] = m.radial ? (tearLocal(m, p).g >= 0 ? 1 : -1) : Math.abs(c.W[i]) > 0.001 ? 1 : 0;
      const k = key3(Math.floor(p[0] / C), Math.floor(p[1] / C), Math.floor(p[2] / C));
      let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(i);
    }
    const nearest = (p, s, P) => {
      const cx = Math.floor(p[0] / C), cy = Math.floor(p[1] / C), cz = Math.floor(p[2] / C);
      let best = -1, bd = Infinity;
      for (let r = 0; r <= 6; r++) {
        if (best >= 0 && (r - 1) * C > Math.sqrt(bd)) break;
        for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) {
          if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) !== r) continue;
          const a = cells.get(key3(cx + x, cy + y, cz + z)); if (!a) continue;
          for (const i of a) {
            if (side[i] !== s) continue;
            const d = (P[3 * i] - p[0]) ** 2 + (P[3 * i + 1] - p[1]) ** 2 + (P[3 * i + 2] - p[2]) ** 2;
            if (d < bd) { bd = d; best = i; }
          }
        }
      }
      return best;
    };
    return (this._grid = { nearest });
  }

  /** Every frame: follow the tear change, redraw the sutures when the meniscus moved or the stitches changed. */
  update() {
    this.sync();
    const c = this.tear.cur, threads = [...this.stitches.map(s => s.thread), ...this.passes.map(p => p.thread)].filter(Boolean);
    const show = !!(c && threads.length);
    this.room.visible = this.scope.visible = show;
    if (!show) { this._dirty = false; return; }
    const pos = c.geo.attributes.position;
    if (this._dirty) this._build(threads);
    if (this._dirty || pos.version !== this._ver) { this._write(c, threads); this._ver = pos.version; }
    this._dirty = false;
  }

  _build(threads) {
    const nv = threads.reduce((s, t) => s + t.pts.length * SIDES, 0), idx = [];
    let base = 0;
    for (const t of threads) {
      for (let i = 0; i < t.pts.length - 1; i++) for (let j = 0; j < SIDES; j++) {
        const a = base + i * SIDES + j, b = base + i * SIDES + (j + 1) % SIDES;
        idx.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
      }
      base += t.pts.length * SIDES;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    geo.setIndex(idx);
    const old = this.room.geometry;
    this.room.geometry = this.scope.geometry = geo;
    old.dispose();
  }

  /** Tube vertices: each thread point moved as its vertex moved (as built -> now: slide, torn-part move, hold). */
  _write(c, threads) {
    const P = this.room.geometry.attributes.position, N = this.room.geometry.attributes.normal, pa = P.array, na = N.array;
    const R = c.rest, A = c.geo.attributes.position.array;
    let o = 0;
    for (const t of threads) {
      const Q = t.pts.map((p, i) => { const v = t.att[i]; return v < 0 ? p : [p[0] + A[3 * v] - R[3 * v], p[1] + A[3 * v + 1] - R[3 * v + 1], p[2] + A[3 * v + 2] - R[3 * v + 2]]; });
      let nPrev = null;
      for (let i = 0; i < Q.length; i++) {
        const a = Q[Math.max(0, i - 1)], b = Q[Math.min(Q.length - 1, i + 1)];
        let T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const tl = Math.hypot(...T);
        T = tl > 1e-9 ? T.map(x => x / tl) : [0, 1, 0];
        let n = nPrev || (Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
        const k = n[0] * T[0] + n[1] * T[1] + n[2] * T[2];
        n = [n[0] - T[0] * k, n[1] - T[1] * k, n[2] - T[2] * k];
        const nl = Math.hypot(...n) || 1; n = n.map(x => x / nl); nPrev = n;
        const bb = [T[1] * n[2] - T[2] * n[1], T[2] * n[0] - T[0] * n[2], T[0] * n[1] - T[1] * n[0]];
        for (let j = 0; j < SIDES; j++) {
          const th = 2 * Math.PI * j / SIDES, cs = Math.cos(th), sn = Math.sin(th);
          const d = [n[0] * cs + bb[0] * sn, n[1] * cs + bb[1] * sn, n[2] * cs + bb[2] * sn];
          pa[o] = Q[i][0] + d[0] * SUTURE_R; pa[o + 1] = Q[i][1] + d[1] * SUTURE_R; pa[o + 2] = Q[i][2] + d[2] * SUTURE_R;
          na[o] = d[0]; na[o + 1] = d[1]; na[o + 2] = d[2];
          o += 3;
        }
      }
    }
    P.needsUpdate = true; N.needsUpdate = true;
  }
}

const key3 = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);

/** One pass in words (Repair page / status). */
export function passText(p) {
  const c = p.cross;
  const cr = c ? `crosses the tear · bites ${c.bites.map(b => `${SIDE_NAME[b.side]} ${f1(b.mm)}`).join(', ')} mm · ${c.steep ? 'steep' : Math.round(c.angleDeg) + '° to the tear'}` : 'does NOT cross the tear';
  const out = p.stop ? ` · stopped by the spoon at ${f1(p.stop.mm)} mm (safe)` : p.skin ? ` · skin ${f1(p.skinMM)} mm` : '';   // repair R3
  const nr = p.near ? (p.near.touch ? ` · TOUCHES the ${p.near.name}` : ` · ${p.near.name} ${f1(p.near.mm)} mm`) : '';
  return `${SURF_NAME[p.surface] || p.surface} surface · ${cr}${p.capsule ? ` · capsule exit ${f1(p.capsuleMM)} mm past the meniscus` : ''}${out}${nr}`;
}
