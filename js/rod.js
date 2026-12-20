// The virtual arthroscope rod, fixed to the RIGHT controller (it hangs on a "mount" that follows the grip).
// Two ways to place it:
//  1. Calibrated (session 2): tip and direction measured by js/calibration.js, in the grip frame.
//  2. Manual sliders (session 1, fallback): turn, tilt, shift and length by eye.
// Lengths in metres inside the code; the user sees mm.
import * as THREE from 'three';
import { settings } from './settings.js';
import { buildScopeLook, steelMaterial, HUB_END_M } from './scopemodel.js';
import { applyAdj } from './finetunemath.js';   // knee-tears fine-tune

const DIAMETER_M = 0.004;  // 4 mm, like a real arthroscope sheath
const TIP_RADIUS_M = 0.0025;
const FORWARD = new THREE.Vector3(0, 0, -1);
const GREEN = 0x3fe07a, YELLOW = 0xffe14d, CYAN = 0x35e0ff, STEEL_X = 0xc9d1d6;

/** v4.3: a faint copy of mesh m drawn ON TOP (no depth test), so the parts of an instrument that are behind or inside the
 *  knee still show (they seemed to vanish in the box). A child: it follows the mesh's place, length and visibility. */
export function xray(m, color, opacity) {
  const g = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false }));
  g.renderOrder = 8; m.add(g); return g;
}

/** Slider definitions, shared by the web page and the headset panel. Values shown in mm or degrees. */
export const ROD_PARAMS = [
  { key: 'len',   label: 'Length',          unit: 'mm', min: 50,   max: 500, get: r => r.lengthM * 1000,    set: (r, v) => { r.lengthM = v / 1000; } },
  { key: 'yaw',   label: 'Turn left/right', unit: '°',  min: -180, max: 180, get: r => r.yawDeg,           set: (r, v) => { r.yawDeg = v; } },
  { key: 'pitch', label: 'Tilt up/down',    unit: '°',  min: -90,  max: 90,  get: r => r.pitchDeg,         set: (r, v) => { r.pitchDeg = v; } },
  { key: 'x',     label: 'Shift X',         unit: 'mm', min: -150, max: 150, get: r => r.offsetM[0] * 1000, set: (r, v) => { r.offsetM[0] = v / 1000; } },
  { key: 'y',     label: 'Shift Y',         unit: 'mm', min: -150, max: 150, get: r => r.offsetM[1] * 1000, set: (r, v) => { r.offsetM[1] = v / 1000; } },
  { key: 'z',     label: 'Shift Z',         unit: 'mm', min: -150, max: 150, get: r => r.offsetM[2] * 1000, set: (r, v) => { r.offsetM[2] = v / 1000; } },
];

/** Set one rod value (mm or degrees), rounded to whole steps and kept inside the slider range. */
export function setRodParam(p, v) {
  p.set(settings.rod, THREE.MathUtils.clamp(Math.round(v), p.min, p.max));
}

export class Rod {
  constructor() {
    this.group = new THREE.Group(); // goes on the right controller mount
    this.aim = new THREE.Group();   // the rod runs along its -Z, from its origin to the tip
    this.group.add(this.aim);
    this.visibleLenM = null;        // rod length outside the controller (landmarks.txt), for drawing only
    this.lenM = 0.15;               // rod length (aim origin -> tip): the TRUE length (the shaft mesh may be drawn shorter)
    this.slideM = 0;                // v4.3: drawn tip stopped this far short of the hand (box contact): draw the shaft shorter
    this.mode = 'manual';           // 'calibrated' | 'tip only' | 'manual'
    this.leverM = 0.165;            // tip distance from the grip point (m)

    // shaft: a cylinder 1 m long from z=0 to z=-1, then scaled to the rod length
    const geo = new THREE.CylinderGeometry(DIAMETER_M / 2, DIAMETER_M / 2, 1, 16, 1, false);
    geo.rotateX(Math.PI / 2);      // cylinder axis Y -> Z
    geo.translate(0, 0, -0.5);
    this.simpleMat = new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.65 });   // 'simple' look
    this.tipMat = new THREE.MeshBasicMaterial({ color: YELLOW });
    this.steel = steelMaterial();                     // v4.6 'real' look: steel shaft and tip
    this.shaft = new THREE.Mesh(geo, this.simpleMat);
    this.tip = new THREE.Mesh(new THREE.SphereGeometry(TIP_RADIUS_M, 20, 14), this.tipMat);
    this.base = new THREE.Mesh(new THREE.SphereGeometry(0.004, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff5fd2 }));
    this.aim.add(this.shaft, this.tip, this.base);
    this.shaftX = xray(this.shaft, CYAN, 0.3); xray(this.tip, 0xffffff, 0.5);   // v4.3: still seen where the knee hides it
    // v4.6: the arthroscope look (js/scopemodel.js): camera head in the hand, coupler, light post, sheath hub + stopcock
    this.look = buildScopeLook();
    this.aim.add(this.look.group);
    this.lost = false;
    this.xFromM = 0;
    this.apply();
  }

  /** Read the rod settings (calibration first, sliders as fallback) and move the meshes.
   *  knee-tears fine-tune: settings.calib adjMM / adjDeg (Rod page "Fine-tune") move the rod on top of that; this.untuned =
   *  the rod before the fine-tune (grip frame { tip, dir }), for js/finetune.js. */
  apply() {
    const r = settings.rod, c = settings.calib, d = THREE.MathUtils.DEG2RAD;
    // the manual slider pose
    this.aim.position.fromArray(r.offsetM);
    this.aim.rotation.set(r.pitchDeg * d, r.yawDeg * d, 0, 'YXZ'); // turn first, then tilt
    let len = r.lengthM;
    this.mode = 'manual';
    const sliderDir = FORWARD.clone().applyQuaternion(this.aim.quaternion);
    let tip = this.aim.position.clone().addScaledVector(sliderDir, len), dir = sliderDir;
    const calibrated = c.use && c.hasTip;

    if (calibrated) {
      tip = new THREE.Vector3().fromArray(c.tipM);
      dir = c.hasAxis ? new THREE.Vector3().fromArray(c.axis).normalize() : sliderDir; // slider direction
      // draw only the part outside the controller; fall back to the tip's distance along the rod
      len = this.visibleLenM || Math.max(0.05, tip.dot(dir));
      this.mode = c.hasAxis ? 'calibrated' : 'tip only';
    }
    this.untuned = { tip: tip.toArray(), dir: dir.toArray() };
    const adjMM = c.adjMM || [0, 0, 0], adjDeg = c.adjDeg || [0, 0];
    if (calibrated || adjMM.some(x => x) || adjDeg.some(x => x)) {   // manual + no fine-tune: the slider pose as it was
      const e = applyAdj(this.untuned.tip, this.untuned.dir, adjMM, adjDeg);
      tip.fromArray(e.tip); dir = new THREE.Vector3().fromArray(e.axis);
      this.aim.quaternion.setFromUnitVectors(FORWARD, dir);
      this.aim.position.copy(tip).addScaledVector(dir, -len);
    }
    this.lenM = len;
    this.tip.position.set(0, 0, -len);
    this.tipMat.color.setHex(this.mode === 'manual' ? YELLOW : GREEN);
    this.applyLook();
    this.setSlide(this.slideM);
    this.leverM = this.tipLocal().length();
  }

  /** v4.6 Scope page "Look": 'real' = steel scope with camera head (yellow tip only while not calibrated),
   *  'simple' = the see-through cyan rod with coloured tip and pink handle ball. The light post turns with settings.scope.postDeg. */
  applyLook() {
    const s = settings.scope, real = s.look !== 'simple';
    this.look.group.visible = real && this.lenM > HUB_END_M + 0.01;   // no hub past the tip on a very short rod
    this.look.spin.rotation.z = -s.postDeg * THREE.MathUtils.DEG2RAD;  // clockwise seen from behind (as js/scope.js setLens)
    this.shaft.material = real ? this.steel : this.simpleMat;
    this.tip.material = real && this.mode !== 'manual' ? this.steel : this.tipMat;
    this.tip.scale.setScalar(real ? DIAMETER_M / 2 / TIP_RADIUS_M : 1);   // real: a round end as wide as the shaft
    this.base.visible = !real;                                           // inside the camera head anyway
    this.shaftX.material.color.setHex(real ? STEEL_X : CYAN);
    this.xFromM = real ? HUB_END_M : 0;   // see-through copy starts at the hub end: not drawn over the camera head
    this.setLost(this.lost);
  }

  /** v4.3: the box contact stop moved the whole rod back by m along its line (its tip rests on bone; the hand went further).
   *  Draw it from the CONTROLLER to that tip, i.e. the shaft s m shorter at the handle end, so the rod stays on the
   *  controller instead of sliding away from it. Drawing only: lenM, tipLocal and the tip mesh are unchanged. */
  setSlide(m = 0) {
    const L = this.lenM, s = this.slideM = Math.min(Math.max(0, m), L - 0.002);
    this.shaft.position.z = -s; this.shaft.scale.z = L - s; this.base.position.z = -s;
    // v4.6: the see-through copy (a child: shaft units) runs from xFromM (hub end in the real look) to the tip
    const a = Math.min(Math.max(s, this.xFromM), L - 0.002);
    this.shaftX.position.z = -(a - s) / (L - s); this.shaftX.scale.z = (L - a) / (L - s);
  }

  /** Tracking lost (js/track.js): the frozen rod is drawn red. */
  setLost(on) {
    this.lost = on;
    this.simpleMat.color.setHex(on ? 0xff4040 : CYAN);
    this.steel.color.setHex(on ? 0xff4040 : 0xb9c1c8);
  }

  /** Rod tip in the grip frame (metres). */
  tipLocal(v = new THREE.Vector3()) {
    return v.set(0, 0, -this.lenM).applyQuaternion(this.aim.quaternion).add(this.aim.position);
  }

  /** Rod tip position in the room (metres). */
  tipWorld(v = new THREE.Vector3()) { return this.tip.getWorldPosition(v); }

  /** Rod direction in the room (unit, towards the tip). */
  dirWorld(v = new THREE.Vector3()) {
    return v.copy(FORWARD).applyQuaternion(this.aim.getWorldQuaternion(new THREE.Quaternion()));
  }
}
