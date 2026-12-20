// The second instrument: an arthroscopic probe hook, tracked by the LEFT controller grip (the "probe hand";
// settings.hands.swap exchanges the hands, see js/xr.js). Drawn at true scale: shaft 3 mm, hook leg 5 mm.
// Calibrated with the same steps as the scope (js/calibration.js on settings.probe) + fine adjust (probemath.effective).
// Probe phase 5: a metal copy on the scope layer, so the hook shows in the arthroscope picture (settings.probe.inScope).
// knee-tears repair R4: the same rod can be the inside-out (IO) cannula (settings.repair.rod 'io'): the hook is replaced by a
// curved end (js/insidemath.js cannulaFrame: zone = how much it bends, curve left / right) that ends at the calibrated tip.
// cornerL = where the bend starts, so the hole lock and the bone stop (js/boxmode.js) treat it as they treat the hook.
// knee-tears repair R5: 'oi' = a straight spinal needle (thin; the whole rod is the needle: cornerL = the tip) and 'grasp' = a
// straight grasper (3 mm shaft, small jaws at the tip; cornerL = the tip; jaws close while the left trigger is held).
import * as THREE from 'three';
import { settings } from './settings.js';
import { hookFrame, effective, SHAFT_D_M, TIP_R_M } from './probemath.js';
import { SCOPE_LAYER } from './scope.js';
import { scopeLook } from './optics.js';
import { xray } from './rod.js';
import { cannulaFrame, CURVES, IO } from './insidemath.js';   // repair R4
import { OI } from './outsidemath.js';   // repair R5

// Probe phase 5: the copy the SCOPE camera sees (layer SCOPE_LAYER only), true scale, satin steel: shaft 3 mm, tapering
// over the last 2 mm to the bend (1.8 mm), hook leg 1.8 -> 1.4 mm, round tip 1.6 mm. Same tip / bend / shaft line as the
// drawn probe and the contact check (js/contactmath.js: shaft full width up to 2 mm behind the bend, hook 0.7 mm radius).
const SC = { taperM: 0.002, elbowR: 0.0009, hookTipR: 0.0007, tipR: 0.0008 };

const UP = new THREE.Vector3(0, 1, 0);

export class Probe {
  constructor() {
    this.group = new THREE.Group();      // goes on the probe mount (follows the left grip)
    this.key = '';
    const grey = this.grey = new THREE.MeshBasicMaterial({ color: 0xc9d1d6 });
    const cyl = r => { const g = new THREE.CylinderGeometry(r, r, 1, 12, 1); return new THREE.Mesh(g, grey); };
    this.shaft = cyl(SHAFT_D_M / 2);     // unit-length cylinders, placed by seg()
    this.hook = cyl(SHAFT_D_M / 2);
    this.tip = new THREE.Mesh(new THREE.SphereGeometry(TIP_R_M * 1.6, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff8a2a }));
    this.base = new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff5fd2 }));
    this.group.add(this.shaft, this.hook, this.tip, this.base);
    xray(this.shaft, 0xc9d1d6, 0.3); xray(this.hook, 0xc9d1d6, 0.4); xray(this.tip, 0xffffff, 0.5);   // v4.3: seen behind the knee
    // the scope's copy (metal, lit by the scope light only)
    const steel = this.steel = scopeLook(new THREE.MeshStandardMaterial({ color: 0xc8ced3, metalness: 0.7, roughness: 0.3 }), 'plain');
    const cone = (r0, r1) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 1, 20, 1), steel);   // r0 at A, r1 at B (seg)
    const ball = r => new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), steel);
    this.scope = { shaft: cone(SHAFT_D_M / 2, SHAFT_D_M / 2), taper: cone(SHAFT_D_M / 2, SC.elbowR), elbow: ball(SC.elbowR),
      hook: cone(SC.elbowR, SC.hookTipR), tip: ball(SC.tipR) };
    this.scopeGroup = new THREE.Group();
    this.scopeGroup.name = 'probe (scope view)';
    for (const m of Object.values(this.scope)) { m.layers.set(SCOPE_LAYER); this.scopeGroup.add(m); }
    this.group.add(this.scopeGroup);
    this.lost = false;
    // repair R4: the IO cannula's curved end (room + scope copy; geometry made in apply())
    this.cannula = new THREE.Mesh(new THREE.BufferGeometry(), grey); this.cannula.name = 'IO cannula'; this.cannula.visible = false;
    this.cannulaX = xray(this.cannula, 0xc9d1d6, 0.4);
    this.group.add(this.cannula);
    this.scope.cannula = new THREE.Mesh(this.cannula.geometry, steel); this.scope.cannula.layers.set(SCOPE_LAYER); this.scope.cannula.visible = false;
    this.scopeGroup.add(this.scope.cannula);
    this.mode = 'probe';
    this.exitL = new THREE.Vector3(0, 0, -1);
    // repair R5: grasper jaws (room + scope copies): two thin blades at the tip, open unless closed (setJaws)
    this.jaws = []; this.jawsS = [];
    for (let i = 0; i < 2; i++) {
      const g = new THREE.BoxGeometry(0.0009, 1, 0.0005); g.translate(0, 0.5, 0);
      const r = new THREE.Mesh(g, grey), sc = new THREE.Mesh(g, steel);
      sc.layers.set(SCOPE_LAYER); r.visible = sc.visible = false;
      this.group.add(r); this.scopeGroup.add(sc); this.jaws.push(r); this.jawsS.push(sc);
    }
    this.jawClosed = false;
  }

  /** Put cylinder m between points a and b (grip frame). */
  seg(m, a, b) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), v = B.clone().sub(A);
    m.position.copy(A).addScaledVector(v, 0.5);
    m.scale.y = v.length();
    m.quaternion.setFromUnitVectors(UP, v.normalize());
  }

  /** Read settings.probe (calibration + fine adjust) and move the meshes. Cheap: nothing to do when nothing changed. */
  apply() {
    const p = settings.probe, rp = settings.repair || {}, io = rp.rod === 'io', z = (io && rp.io) || {};   // repair R4
    const straight = rp.rod === 'oi' || rp.rod === 'grasp';   // repair R5
    const key = JSON.stringify([p.hasTip, p.tipM, p.hookDeg, p.hasAxis, p.axis, p.lenM, p.adjDeg, p.adjMM, io, z.zone, z.curve, rp.rod, this.jawClosed]);
    this.showInScope();
    if (key === this.key) return;
    this.key = key;
    const e = effective(p);
    let f = hookFrame(e.tip, p.hookDeg, undefined, e.axis);
    this.mode = io ? 'io' : straight ? rp.rod : 'probe';
    if (straight) {   // repair R5: straight to the calibrated tip (no hook): the bend IS the tip
      const hf = hookFrame(e.tip, p.hookDeg, undefined, e.axis);
      f = { d: hf.d, h: hf.h, corner: [...e.tip], tip: [...e.tip] };
      this.exitL = new THREE.Vector3(...hf.d);
    }
    if (io) {   // repair R4: the cannula: straight shaft to the bend, curved end to the tip; the needle leaves along exitL
      const hf = hookFrame(e.tip, CURVES[z.curve] ?? CURVES.left, undefined, e.axis), c = cannulaFrame(e.tip, hf.d, hf.h, z.zone);
      f = { d: hf.d, h: hf.h, corner: c.corner, tip: [...e.tip] };
      this.exitL = new THREE.Vector3(...c.e);
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c.arc.map(q => new THREE.Vector3(...q))), 16, IO.cannulaR, 12, false);
      const old = this.cannula.geometry;
      this.cannula.geometry = this.cannulaX.geometry = this.scope.cannula.geometry = g;
      old.dispose();
    }
    for (const m of [this.hook, this.tip, this.scope.taper, this.scope.elbow, this.scope.hook, this.scope.tip]) m.visible = !io && !straight;
    this.cannula.visible = this.scope.cannula.visible = io;
    // repair R5: the needle is thin (18 G); the grasper keeps the 3 mm shaft and gets jaws
    const k = this.mode === 'oi' ? OI.needleR / (SHAFT_D_M / 2) : 1;
    for (const m of [this.shaft, this.scope.shaft]) { m.scale.x = k; m.scale.z = k; }
    const gr = this.mode === 'grasp';
    for (const m of [...this.jaws, ...this.jawsS]) m.visible = gr;
    if (gr) {
      const open = this.jawClosed ? 0.03 : 0.35, jl = 0.004;   // jaw opening (rad), length 4 mm
      this.jaws.forEach((m, i) => {
        const dir = new THREE.Vector3(...f.d).applyAxisAngle(new THREE.Vector3(...f.h).cross(new THREE.Vector3(...f.d)).normalize(), (i ? 1 : -1) * open);
        for (const q of [m, this.jawsS[i]]) { q.position.fromArray(f.tip).addScaledVector(new THREE.Vector3(...f.d), -jl * 0.6); q.quaternion.setFromUnitVectors(UP, dir); q.scale.y = jl; }
      });
    }
    this.dir = new THREE.Vector3(...f.d);
    const base = f.corner.map((x, i) => x - e.lenM * f.d[i]);   // shaft runs from the clamp end to the hook corner
    this.baseL = new THREE.Vector3(...base);         // clamp end of the shaft (grip frame): the TRUE one (the mesh may move)
    this.cornerL = new THREE.Vector3(...f.corner);   // where the shaft bends (grip frame), for contact (js/contact.js)
    this.lenM = e.lenM;
    this.setSlide(this.slideM || 0);
    this.seg(this.hook, f.corner, f.tip);
    this.tip.position.fromArray(f.tip);
    const S = this.scope, taper = f.corner.map((x, i) => x - SC.taperM * f.d[i]);   // scope copy
    this.seg(S.shaft, base, io || straight ? f.corner : taper);   // repair R4 / R5
    this.seg(S.taper, taper, f.corner);
    this.seg(S.hook, f.corner, f.tip);
    S.elbow.position.fromArray(f.corner);
    S.tip.position.fromArray(f.tip);
    this.tip.material.color.setHex(p.hasTip ? 0x3fe07a : 0xff8a2a);   // green = calibrated, orange = guess
  }

  /** v4.3: the box contact stop moved the whole probe back by m along its shaft (hook on bone; the hand went further). Draw
   *  the shaft from the CONTROLLER to the bend (m shorter at the clamp end) so the probe stays on the controller. Drawing
   *  only: baseL, cornerL, the hook and the tip are unchanged. */
  setSlide(m = 0) {
    if (!this.baseL) { this.slideM = m; return; }
    const s = this.slideM = Math.min(Math.max(0, m), this.lenM - 0.002), b = this.baseL.clone().addScaledVector(this.dir, s);
    this.base.position.copy(b);
    this.seg(this.shaft, b.toArray(), this.cornerL.toArray());
  }

  /** repair R5: grasper jaws closed (left trigger held) or open. */
  setJaws(closed) { if (closed !== this.jawClosed) { this.jawClosed = closed; this.apply(); } }

  /** Tracking lost (js/track.js): the frozen probe is drawn red. */
  setLost(on) { this.grey.color.setHex(on ? 0xff4040 : 0xc9d1d6); this.lost = on; this.showInScope(); }

  /** Probe phase 5: the scope sees the probe unless switched off (settings.probe.inScope) or frozen (tracking lost). */
  showInScope() { this.scopeGroup.visible = settings.probe.inScope !== false && !this.lost; }

  /** Hook tip in the grip frame / in the room (metres); shaft direction in the room (towards the tip). */
  tipLocal(v = new THREE.Vector3()) { this.apply(); return v.copy(this.tip.position); }
  tipWorld(v = new THREE.Vector3()) { return this.tip.getWorldPosition(v); }
  /** Probe phase 4: tip, bend (corner) and clamp end (base) of the shaft in the room (metres). */
  pointsWorld() {
    this.apply();
    this.group.updateWorldMatrix(true, false);
    const M = this.group.matrixWorld;
    return { tip: this.tip.position.clone().applyMatrix4(M), corner: this.cornerL.clone().applyMatrix4(M), base: this.baseL.clone().applyMatrix4(M) };
  }
  dirWorld(v = new THREE.Vector3()) { this.apply(); return v.copy(this.dir).applyQuaternion(this.group.getWorldQuaternion(new THREE.Quaternion())); }
  /** repair R4: direction the needle leaves the cannula tip, in the room (unit). */
  exitWorld(v = new THREE.Vector3()) { this.apply(); return v.copy(this.exitL).applyQuaternion(this.group.getWorldQuaternion(new THREE.Quaternion())); }
}

/** Live drift (fine-adjust page): spread of the drawn tip over the last 3 s while you tilt around a dot. */
export class LiveWander {
  constructor() { this.s = []; }
  reset() { this.s = []; }
  add(tip, dir, t) { this.s.push({ tip: tip.clone(), dir: dir.clone(), t }); while (this.s.length && t - this.s[0].t > 3) this.s.shift(); }
  stats() {
    if (this.s.length < 10) return null;
    const c = new THREE.Vector3();
    for (const x of this.s) c.add(x.tip);
    c.divideScalar(this.s.length);
    let max = 0, tilt = 0;
    for (const x of this.s) { max = Math.max(max, x.tip.distanceTo(c)); for (const y of [this.s[0], this.s[this.s.length - 1]]) tilt = Math.max(tilt, x.dir.angleTo(y.dir)); }
    return { maxMM: max * 1000, tiltDeg: tilt * 180 / Math.PI };
  }
}

/** One line for the debug box and the panel. */
export function probeSummary() {
  const p = settings.probe;
  if (!p.hasTip) return 'Probe: not calibrated';
  const adj = p.adjDeg.some(x => x) || p.adjMM.some(x => x) ? ' · adjusted' : '';
  return `Probe: tip ${p.tipRmsMM.toFixed(2)} mm RMS · shaft ${!p.hasAxis ? 'guessed' : p.axisBy === 'touches' ? 'by 2 touches' : `${p.axisErrDeg.toFixed(1)}°`}${adj}${p.on ? '' : ' · OFF'}`;
}
