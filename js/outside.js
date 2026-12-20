// knee-tears repair R5: outside-in (OI) repair in MR (SPEC "R5 Outside-in in MR"; maths in js/outsidemath.js).
// - Left rod 'oi' = a straight spinal needle (js/probe.js). Pushed through a foam window of the box (js/oiwindow.js) it is held
//   there (js/boxmode.js: the window crossing is the 'oi' hole), its tip goes on into the knee: bone stops it, the meniscus
//   does not. Live (every OI_LIVE_S): the pass so far (js/repairmath.js analysePass from the tip back out to the window):
//   surface, crosses the tear, bites, nearest danger structure on its way out. Buzz while its tip is in the meniscus and
//   moving (as the IO needle). Its skin puncture is marked on the skin (room view).
// - Sequence (Menge 2016): needle 1 -> "Feed suture" (pass 1 recorded; the end appears in the joint; needle 1 stays, drawn
//   virtual, when the rod leaves) -> rod = Grasper ('grasp', a straight grasper in a portal: hole lock + stop as the probe)
//   -> trigger at the end = grab -> pull the grasper out of the portal (end out; needle 1 removed) -> needle 2 ->
//   "Feed loop" (pass 2 recorded; a wire loop in the joint) -> the grasper (it carries the end) in the portal, trigger at the
//   loop = end through it -> "Pull loop" = mattress stitch (js/repair.js makeStitch) -> "Tie over capsule" (js/repair.js tie).
// - Drawn in the room and in the scope picture: the needles left in, the suture (blue), the loop. Punctures: room only.
import * as THREE from 'three';
import { settings } from './settings.js';
import { SCOPE_LAYER } from './scope.js';
import { scopeLook } from './optics.js';
import { analysePass, needleBuzz, SURF_NAME } from './repairmath.js';
import { OI, passPath, feedReady, apartMM, STEP_TEXT, within } from './outsidemath.js';

const OI_LIVE_S = 0.12;
const SUT_R = 0.00015, SUT_COL = 0x2f55c8;
const UP = new THREE.Vector3(0, 1, 0);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const at = (p, e, m) => [p[0] + e[0] * m, p[1] + e[1] * m, p[2] + e[2] * m];
const f1 = x => (Number.isFinite(x) ? x.toFixed(1) : '—');

export class OutsideIn {
  /** c = { repair (js/repair.js), skin (js/skin.js), hard(p) (knee-frame distance to bone / cartilage, m), men(p) (optional:
   *  distance to the torn menisci; default parts.menTouch) } */
  constructor(c) {
    this.c = c; this.repair = c.repair; this.skin = c.skin || null;
    this.group = new THREE.Group(); this.group.name = 'outside-in'; this.group.matrixAutoUpdate = false; this.group.visible = false;
    const steel = new THREE.MeshStandardMaterial({ color: 0xb8bfc7, metalness: 0.8, roughness: 0.28 });
    const steelS = scopeLook(new THREE.MeshStandardMaterial({ color: 0xd2d8de, metalness: 0.7, roughness: 0.3 }), 'plain');
    const sut = new THREE.MeshStandardMaterial({ color: SUT_COL, roughness: 0.55, metalness: 0 });
    const sutS = scopeLook(new THREE.MeshPhysicalMaterial({ color: SUT_COL, roughness: 0.5, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.2 }), 'plain');
    const pair = (geo, m, mS, name) => {
      const r = new THREE.Mesh(geo, m), s = new THREE.Mesh(geo, mS);
      s.layers.set(SCOPE_LAYER); r.name = s.name = name; r.frustumCulled = s.frustumCulled = false; r.visible = s.visible = false;
      this.group.add(r, s); return [r, s];
    };
    const ng = new THREE.CylinderGeometry(OI.needleR, OI.needleR * 0.5, 1, 10, 1); ng.translate(0, 0.5, 0);
    this.needles = [pair(ng, steel, steelS, 'OI needle 1'), pair(ng, steel, steelS, 'OI needle 2')];
    this.sutures = pair(new THREE.BufferGeometry(), sut, sutS, 'OI suture');
    this.loop = pair(new THREE.TorusGeometry(OI.loopR, 0.0002, 6, 24), new THREE.MeshStandardMaterial({ color: 0x9fb4c8, metalness: 0.6, roughness: 0.35 }),
      scopeLook(new THREE.MeshStandardMaterial({ color: 0xc4d2de, metalness: 0.6, roughness: 0.3 }), 'plain'), 'OI loop');
    this.markGeo = new THREE.CircleGeometry(0.0011, 16);
    this.markMat = new THREE.MeshBasicMaterial({ color: 0x5a0e0c, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    this.markMeshes = [];
    this.step = 'needle1';
    this.n1 = null; this.n2 = null;       // needles left in: { tip, entry, e, pass, puncture }
    this.held = false; this.portal = null; this.outEnd = null;
    this.marks = [];                      // skin punctures { v (skin vertex), pass }
    this.live = null;                     // the needle in the hand now { tip, entry, win } (knee frame)
    this.an = null; this._anT = 0; this._anTip = null;
    this.freeMM = Infinity; this.puncture = null;
    this.buzz = null; this._prevTip = null; this.prevTrig = false;
    this.msg = ''; this.sim = null;       // tests: { needle: {tip, entry, win}, grasper: {tip, inHole, portal} } in place of the rod
    this._sutKey = '';
  }

  get rod() { return (settings.repair && settings.repair.rod) || 'probe'; }
  get on() { return this.rod === 'oi' || this.rod === 'grasp'; }
  /** Something of the sequence is under way (the page shows it even with another rod). */
  get busy() { return this.step !== 'needle1' || !!this.n1; }

  /** Back to needle 1 (needles out; stitches and passes already made stay). */
  reset(msg = '') {
    this.step = 'needle1'; this.n1 = this.n2 = this.p1 = null; this.held = false; this.portal = null; this.outEnd = null; this.an = null;
    if (msg) this.msg = msg;
  }

  // ---------- buttons ----------
  /** "Feed suture" (needle 1) / "Feed loop" (needle 2): the needle in the window now must have crossed the meniscus. */
  canFeed() { return (this.step === 'needle1' || this.step === 'needle2') && this.rod === 'oi' && !!this.live && feedReady(this.an, this.freeMM).ok; }
  feed() {
    if (this.step !== 'needle1' && this.step !== 'needle2') { this.msg = 'Feed: first finish this step.'; return false; }
    if (this.rod !== 'oi' || !this.live) { this.msg = 'Feed: the OI needle must be in a window, its tip in the joint.'; return false; }
    const L = this.live, r = feedReady(this._analyse(passPath(L.tip, L.entry)), this.freeMM);
    if (!r.ok) { this.msg = `Not yet: ${r.why}.`; return false; }
    const p = this.repair.addPass(passPath(L.tip, L.entry));
    if (!p || !p.ok) { this.msg = this.repair.msg; return false; }
    const n = { tip: L.tip.slice(), entry: L.entry.slice(), e: nrm(sub(L.tip, L.entry)), pass: p, puncture: this.puncture ? this.puncture.slice() : null, win: L.win };
    if (this.puncture) this.marks.push({ v: this._skinVertex(this.puncture), pass: p });
    if (this.step === 'needle1') {
      this.n1 = n; this.p1 = p; this.step = 'grab';
      this.msg = `Suture fed: its end is in the joint. ${p.crosses ? '' : 'NOTE: needle 1 does NOT cross the tear. '}Rod out of the window; left rod = Grasper.`;
    } else {
      this.n2 = n; this.step = 'thread';
      const d = apartMM(this.n1 ? this.n1.pass : null, p);
      this.msg = `Loop fed.${d !== null ? ` Needle 2 is ${f1(d)} mm from needle 1 along the tear${d < OI.aimMM[0] || d > OI.aimMM[1] ? ' (aim 3-5 mm)' : ''}.` : ''} Grasper (with the end) in the portal: trigger at the loop.`;
    }
    this._sutKey = '';
    return true;
  }
  /** "Pull loop": the end (through the loop) is pulled out by needle 2: a mattress stitch. */
  pullLoop() {
    if (this.step !== 'pull') { this.msg = 'Pull loop: first put the suture end through the loop (grasper).'; return null; }
    const s = this.repair.makeStitch();
    if (!s) { this.msg = this.repair.msg; return null; }
    s.oi = true;
    this.reset(`Mattress stitch made (${s.kind}). Both ends come out of the skin. Next stitch: needle 1 again, or "Tie over capsule".`);
    return s;
  }
  /** "Tie over capsule": ties every untied stitch (Menge 2016 ties at 90° flexion). */
  tie() { const n = this.repair.tie(); this.msg = this.repair.msg; return n; }

  // ---------- every frame ----------
  /**
   * inp = { needle: { tip, entry, win } (knee frame: the OI needle's drawn tip and where it went into the window) or null,
   *   grasper: { tip, inHole, portal } (knee frame; in a box hole + that hole's point) or null, trig (left trigger held, not on
   *   the panel), place (knee placement matrix) or null }. Sets this.buzz ([strength, ms] or null).
   */
  update(dt, inp = {}) {
    this.buzz = null;
    const sim = this.sim || {};
    const needle = this.rod === 'oi' ? (sim.needle || inp.needle || null) : null;
    const grasp = this.rod === 'grasp' ? (sim.grasper || inp.grasper || null) : null;
    this._sync();
    this.live = needle;
    if (needle) this._needle(dt, needle); else { this._prevTip = null; this.an = this.step === 'needle1' || this.step === 'needle2' ? null : this.an; this.puncture = null; this.freeMM = Infinity; }
    const trig = !!inp.trig || !!sim.trig;
    if (grasp) this._grasp(grasp, trig && !this.prevTrig);
    this.prevTrig = trig;
    this._draw(inp.place || null, grasp);
  }

  /** Stitches / passes removed elsewhere (Reset tear, Remove last stitch, another tear): the sequence starts again. */
  _sync() {
    const R = this.repair, all = R.allPasses();
    this.marks = this.marks.filter(m => all.includes(m.pass));
    for (const n of [this.n1, this.n2, this.p1 && { pass: this.p1 }]) if (n && !all.includes(n.pass)) { this.reset('The passes were removed: start again with needle 1.'); break; }
  }

  _needle(dt, nd) {
    const men = this.c.men || (p => this.repair.parts.menTouch(p[0], p[1], p[2]));
    // buzz: tip in the meniscus and moving, checked every 0.5 mm of this frame's travel
    const prev = this._prevTip;
    if (prev && dt > 0) {
      const step = len(sub(nd.tip, prev));
      if (step > 1e-7) {
        let dMin = Infinity;
        for (let i = 1, N = Math.max(1, Math.ceil(step / 0.0005)); i <= N; i++) dMin = Math.min(dMin, men(prev.map((x, k) => x + (nd.tip[k] - x) * i / N)));
        this.buzz = needleBuzz(dMin * 1000, step * 1000 / dt);
      }
    }
    this._prevTip = nd.tip.slice();
    this.freeMM = men(nd.tip) * 1000;
    this._anT += dt;
    if (this._anT >= OI_LIVE_S && (!this._anTip || len(sub(this._anTip, nd.tip)) > 1e-5 || !this.an)) {
      this._anT = 0; this._anTip = nd.tip.slice();
      this.an = this._analyse(passPath(nd.tip, nd.entry));
      const h = this.skin && this.skin.ready ? this.skin.hit(nd.entry, nd.tip) : null;   // the skin puncture (from outside in)
      this.puncture = h ? h.p : null;
    }
  }

  _grasp(g, press) {
    const end = this.endPoint();
    if (this.step === 'grab' && press) {
      if (within(g.tip, end, OI.grabMM)) {
        this.held = true; this.portal = g.portal ? g.portal.slice() : null; this.step = 'pullout';
        this.msg = 'Got the suture end: pull the grasper out of the portal.';
      } else this.msg = `The grasper is ${f1(len(sub(g.tip, end)) * 1000)} mm from the suture end (within ${OI.grabMM} mm to grab).`;
    } else if (this.step === 'pullout' && !g.inHole) {
      this.held = false; this.step = 'needle2'; this.outEnd = this.portal; this.n1 = null; this._sutKey = '';
      this.msg = 'The end is out through the portal; needle 1 removed. Now needle 2 (OI needle), 3-5 mm from needle 1.';
    } else if (this.step === 'thread' && press) {
      const c = this.loopCentre();
      if (!g.inHole) this.msg = 'Put the grasper (with the end) in the portal first.';
      else if (within(g.tip, c, OI.loopMM)) { this.step = 'pull'; this.msg = 'The end is through the loop: press "Pull loop".'; this._sutKey = ''; }
      else this.msg = `The grasper is ${f1(len(sub(g.tip, c)) * 1000)} mm from the loop (within ${OI.loopMM} mm).`;
    }
  }

  /** Where the fed suture end is (knee frame), or null: needle 1's tip + the tail along the needle (stops short of bone). */
  endPoint() {
    const n = this.n1;
    if (!n) return null;
    let m = 0;
    while (m < OI.tailMM && (!this.c.hard || this.c.hard(at(n.tip, n.e, (m + 1) * 0.001)) > 0.0005)) m++;
    return at(n.tip, n.e, m * 0.001);
  }
  /** Centre of the wire loop out of needle 2's tip (knee frame), or null. */
  loopCentre() { const n = this.n2; return n ? at(n.tip, n.e, OI.loopR + 0.0005) : null; }

  _analyse(path) {
    const R = this.repair;
    R.sync();
    if (!R.canRepair() || !R.knee.sdf) return { ok: false, why: 'no repairable tear on the Tear page' };
    return analysePass(R.env(), path);
  }
  _skinVertex(p) {
    const s = this.skin; if (!s || !s.ready) return -1;
    const a = s.mesh.geometry.attributes.position.array;
    let best = -1, bd = Infinity;
    for (let i = 0; i < a.length; i += 3) { const d = (a[i] - p[0]) ** 2 + (a[i + 1] - p[1]) ** 2 + (a[i + 2] - p[2]) ** 2; if (d < bd) { bd = d; best = i / 3; } }
    return best;
  }

  // ---------- drawing ----------
  _draw(place, grasp) {
    const show = !!place;
    this.group.visible = show;
    if (!show) return;
    this.group.matrix.copy(place); this.group.matrixWorldNeedsUpdate = true;
    // needles left in (the rod is out of that window): from the window point to the tip
    [this.n1, this.n2].forEach((n, i) => {
      const [r, s] = this.needles[i], on = !!n && !(this.live && this.live.win === n.win && len(sub(this.live.tip, n.tip)) < 0.003);
      r.visible = s.visible = on;
      if (on) for (const m of [r, s]) { m.position.fromArray(n.entry); m.quaternion.setFromUnitVectors(UP, new THREE.Vector3(...n.e)); m.scale.set(1, len(sub(n.tip, n.entry)), 1); }
    });
    // the loop
    const lc = this.loopCentre(), lOn = !!lc && (this.step === 'thread' || this.step === 'pull');
    for (const m of this.loop) { m.visible = lOn; if (lOn) { m.position.fromArray(lc); m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...this.n2.e)); } }
    // the suture (polylines, knee frame)
    const P = [];
    const end = this.endPoint();
    if (this.step === 'grab' && this.n1) P.push([this.n1.tip, end]);
    if (this.step === 'pullout' && this.n1) P.push([this.n1.tip, grasp ? grasp.tip : end]);
    if (['needle2', 'thread', 'pull'].includes(this.step) && this.outEnd) {
      const k = this.p1 && this.p1.entry ? this.p1.entry.k : null;
      if (k) P.push([k, this.outEnd]);
      if (this.step === 'thread' && grasp && grasp.inHole) P.push([this.outEnd, grasp.tip]);
      if (this.step === 'pull' && lc) P.push([this.outEnd, lc]);
    }
    for (const mk of this.marks) { const p = mk.pass; if (p.exit && p.skin) P.push([p.exit.k, p.skin]); }   // rim -> skin (outside legs)
    const key = JSON.stringify(P.map(L => L.map(q => q.map(x => Math.round(x * 2e4)))));
    if (key !== this._sutKey) { this._sutKey = key; this._tubes(P); }
    // skin punctures (room view only; they ride on the skin as it bends)
    const s = this.skin, pts = s && s.ready && s.group.visible ? this.marks.map(m => m.v).filter(v => v >= 0) : [];
    const live = this.live && this.puncture && s && s.ready && s.group.visible ? this.puncture : null;
    while (this.markMeshes.length < pts.length + 1) { const m = new THREE.Mesh(this.markGeo, this.markMat); m.frustumCulled = false; m.renderOrder = 2; this.group.add(m); this.markMeshes.push(m); }
    this.markMeshes.forEach((m, i) => {
      if (i < pts.length) {
        const a = s.mesh.geometry.attributes, v = pts[i];
        m.visible = true; m.position.fromBufferAttribute(a.position, v);
        if (a.normal) m.lookAt(m.position.clone().add(new THREE.Vector3().fromBufferAttribute(a.normal, v)));
        m.position.addScaledVector(new THREE.Vector3().fromBufferAttribute(a.normal, v), 0.0002);
      } else if (i === pts.length && live) { m.visible = true; m.position.fromArray(live); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...nrm(sub(this.live.tip, this.live.entry)))); }
      else m.visible = false;
    });
  }
  _tubes(P) {
    const [r, s] = this.sutures;
    const geos = P.filter(L => L.every(Boolean) && len(sub(L[0], L[L.length - 1])) > 1e-4).map(L => {
      const path = new THREE.CurvePath();
      for (let i = 0; i < L.length - 1; i++) path.add(new THREE.LineCurve3(new THREE.Vector3(...L[i]), new THREE.Vector3(...L[i + 1])));
      return new THREE.TubeGeometry(path, 4 * (L.length - 1), SUT_R, 6, false);
    });
    const old = r.geometry;
    r.geometry = s.geometry = geos.length ? mergeTubes(geos) : new THREE.BufferGeometry();
    old.dispose(); geos.forEach(g => g.dispose());
    r.visible = s.visible = geos.length > 0;
  }

  // ---------- text ----------
  /** Lines for the Outside-in page. */
  lines() {
    const L = [STEP_TEXT[this.step]];
    if (this.rod === 'oi') {
      if (!this.live) L.push('OI needle: not in a window (push the rod through a foam window into the knee).');
      else {
        const a = this.an;
        L.push(`Needle in the ${this.live.winName || 'window'}${this.puncture ? ' · through the skin' : ''}.`);
        if (a && a.ok) {
          L.push(`Comes out on the ${SURF_NAME[a.surface] || a.surface} surface · crosses the tear: ${a.crosses ? 'YES' : 'NO'}${a.cross ? ` · bites ${a.cross.bites.map(b => f1(b.mm)).join(' / ')} mm` : ''}${this.freeMM < OI.freeMM ? ' · tip still in the meniscus' : ''}`);
          if (a.near) L.push(a.near.touch ? `TOUCHES the ${a.near.name}!` : `Nearest ${a.near.name} ${f1(a.near.mm)} mm from the needle`);
        } else L.push(a && /misses/.test(a.why || '') ? 'Not through the meniscus (yet).' : a ? `Not a pass: ${a.why}.` : 'Checking…');
      }
    } else if (this.rod === 'grasp') {
      L.push(this.held ? 'Grasper holds the suture end.' : this.step === 'thread' ? 'Grasper carries the suture end (taken outside the knee).' : 'Grasper: trigger = close the jaws.');
    }
    return L;
  }
  monitorLines() {
    if (!this.on) return [];
    const a = this.an, f0 = x => Math.max(0, x).toFixed(0);
    const L = [`OI: ${{ needle1: 'needle 1', grab: 'grab the end', pullout: 'pull it out', needle2: 'needle 2', thread: 'end through loop', pull: 'pull loop' }[this.step]}`];
    if (this.rod === 'oi' && this.live && a && a.ok) { L.push(`${a.surface} · tear ${a.crosses ? 'crossed' : 'NOT crossed'}`); if (a.near) L.push(`${a.near.name} ${f0(a.near.mm)} mm`); }
    return L;
  }
  monitorWarn() {
    if (this.rod !== 'oi' || !this.live || !this.an) return [];
    return this.an.near && this.an.near.touch ? [`Needle: ${this.an.near.name}!`] : [];
  }
}

/** Merge tube geometries (position, normal, index). */
function mergeTubes(gs) {
  let nv = 0, ni = 0;
  for (const g of gs) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let o = 0, oi = 0;
  for (const g of gs) {
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    const I = g.index.array; for (let i = 0; i < I.length; i++) idx[oi + i] = I[i] + o;
    o += g.attributes.position.count; oi += I.length;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); m.setIndex(new THREE.BufferAttribute(idx, 1));
  return m;
}
