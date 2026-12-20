// knee-tears fine-tune (owner request 20 Dec 2026, like the hip simulator's "Fine-tune tool"): lay the virtual scope, or the
// left rod (probe hook / IO cannula / OI needle / grasper: one real rod), exactly on the real rod by hand, on top of its
// calibration. Menu "Fine-tune" page (from the Rod page or the Probe page). While that page is shown in MR:
//  - the rod is drawn bright and see-through ON TOP (green-cyan shaft, yellow tip ball; the arrow = which way "+" goes);
//  - GRAB: hold the OTHER hand's trigger (laser off the panel) and move that hand: the virtual rod moves with it as if held.
//    Let go = keep (saved). Keep the rod hand still while grabbing.
//  - STEPS: the page's − / + buttons, or either thumbstick up / down for the chosen (▶) row: 1 mm / 0.5° (coarse 5 mm / 2°).
//    up / right = as you see it now (head); "hand end" rows turn the rod about its tip.
// Saved as settings.calib / settings.probe adjMM + adjDeg (js/finetunemath.js). Undo (last 30), Reset = back to the calibration.
import * as THREE from 'three';
import { adjFrom, adjSize, stepPose, applyAdj } from './finetunemath.js';
import { baseOf } from './probemath.js';

const FORWARD = new THREE.Vector3(0, 0, -1);
const COLOR = 0x40ffd0, ARROW = 0xffe08a;
export const ROW_LABEL = { along: 'Along the rod', up: 'Up / down', right: 'Left / right', endUp: 'Hand end up / down', endRight: 'Hand end left / right' };
export const ROW_BTN = { along: ['− back', '+ out'], up: ['▼ down', '▲ up'], right: ['◀ left', 'right ▶'], endUp: ['▼ down', '▲ up'], endRight: ['◀ left', 'right ▶'] };

export class FineTune {
  /**
   * @param o.S         settings module (S.settings, S.changed)
   * @param o.xr        js/xr.js (roles: xr.right = scope hand, xr.left = probe hand; triggers held off the panel)
   * @param o.camera    the headset camera (screen up / right)
   * @param o.rod       js/rod.js (rod.untuned = scope before the fine-tune)
   * @param o.mounts    { scope: rodMount, probe: probeMount } (the rods hang on these)
   * @param o.onChange  () => redraw the panel
   */
  constructor(o) {
    Object.assign(this, o);
    this.which = 'scope';     // 'scope' | 'probe' (the left rod)
    this.row = 'along';
    this.coarse = false;
    this.undo = [];
    this.drag = null;         // { rel: Matrix4 (rod pose in the other hand's grip frame) }
    this.msg = '';
    this.sticks = {};
    // the bright copy drawn on top (room view only: layer 0)
    const g = this.group = new THREE.Group();
    g.visible = false;
    const mat = (c, op) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthTest: false, depthWrite: false });
    const shaftGeo = new THREE.CylinderGeometry(0.0016, 0.0016, 1, 12, 1, true);
    shaftGeo.rotateX(Math.PI / 2); shaftGeo.translate(0, 0, 0.5);    // from the tip back along +z (the rod runs along -z)
    this.shaft = new THREE.Mesh(shaftGeo, mat(COLOR, 0.55));
    this.tip = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 16, 10), mat(ARROW, 0.85));
    this.arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.03, ARROW, 0.009, 0.006);
    this.arrow.traverse(m => { if (m.material) Object.assign(m.material, { depthTest: false, depthWrite: false, transparent: true, opacity: 0.95 }); });
    for (const m of [this.shaft, this.tip]) m.renderOrder = 9;
    this.arrow.traverse(m => { m.renderOrder = 10; });
    g.add(this.shaft, this.tip, this.arrow);
  }

  /** The settings object of the rod being tuned. */
  store(which = this.which) { return which === 'scope' ? this.S.settings.calib : this.S.settings.probe; }
  mount(which = this.which) { return this.mounts[which]; }
  /** Role of the hand that holds this rod, and of the other hand (grabs). */
  hand(which = this.which) { return which === 'scope' ? 'right' : 'left'; }
  other(which = this.which) { return which === 'scope' ? 'left' : 'right'; }

  /** The rod before the fine-tune (grip frame { tip, dir }). */
  base(which = this.which) { return which === 'scope' ? (this.rod.untuned || { tip: [0, 0, -0.15], dir: [0, 0, -1] }) : baseOf(this.store('probe')); }
  /** The rod as drawn now (grip frame { tip, axis }). */
  now(which = this.which) {
    const b = this.base(which), c = this.store(which);
    return applyAdj(b.tip, b.dir, c.adjMM, c.adjDeg);
  }

  select(which) {
    if (which === this.which) return;
    this.endDrag(false);
    this.which = which; this.msg = ''; this.undo = [];
    this.onChange();
  }

  setRow(id) { this.row = id; this.onChange(); }
  toggleCoarse() { this.coarse = !this.coarse; this.onChange(); }

  /** Write a wanted pose (grip frame) as the fine-tune. save = store now (not every frame of a grab). */
  setPose(tip, axis, save = true) {
    const b = this.base(), c = this.store(), a = adjFrom(b.tip, b.dir, tip, axis);
    c.adjMM = a.adjMM; c.adjDeg = a.adjDeg;
    if (save) this.S.changed();
  }

  pushUndo() {
    const c = this.store();
    this.undo.push({ which: this.which, adjMM: [...c.adjMM], adjDeg: [...c.adjDeg] });
    if (this.undo.length > 30) this.undo.shift();
  }

  undoLast() {
    const u = this.undo.pop();
    if (!u) return;
    const c = this.store(u.which);
    c.adjMM = u.adjMM; c.adjDeg = u.adjDeg;
    this.msg = 'Undone.';
    this.S.changed(); this.onChange();
  }

  reset() {
    const c = this.store();
    if (!c.adjMM.some(x => x) && !c.adjDeg.some(x => x)) return;
    this.pushUndo();
    c.adjMM = [0, 0, 0]; c.adjDeg = [0, 0];
    this.msg = 'Back to the calibration (no fine-tune).';
    this.S.changed(); this.onChange();
  }

  /** Screen up / right of the head, in the rod's grip frame. */
  view() {
    const qc = this.camera.getWorldQuaternion(new THREE.Quaternion());
    const qi = this.mount().getWorldQuaternion(new THREE.Quaternion()).invert();
    const f = v => v.applyQuaternion(qc).applyQuaternion(qi).toArray();
    return { up: f(new THREE.Vector3(0, 1, 0)), right: f(new THREE.Vector3(1, 0, 0)) };
  }

  /** One step of a row (sign +1 / -1), from the buttons or a thumbstick. */
  step(row, sign) {
    this.row = row;
    if (this.drag) return;
    const n = this.now(), r = stepPose(n.tip, n.axis, row, sign, this.coarse, this.view());
    if (!r.ok) { this.msg = 'The rod points that way: use the other rows.'; this.onChange(); return; }
    this.pushUndo();
    this.setPose(r.tip, r.axis);
    this.msg = '';
    this.xr.pulse(this.hand(), 0.2, 15);
    this.onChange();
  }

  // ---------- grab with the other hand ----------
  /** Rod pose matrix in the room: tip at the origin, -z along the rod. */
  rodMatrix() {
    const n = this.now(), m = this.mount();
    m.updateMatrixWorld(true);
    const L = new THREE.Matrix4().compose(new THREE.Vector3(...n.tip), new THREE.Quaternion().setFromUnitVectors(FORWARD, new THREE.Vector3(...n.axis)), new THREE.Vector3(1, 1, 1));
    return m.matrixWorld.clone().multiply(L);
  }

  startDrag() {
    const s = this.xr[this.other()];
    if (!s || !s.grip) return;
    s.grip.updateMatrixWorld(true);
    this.pushUndo();
    this.drag = { s, rel: s.grip.matrixWorld.clone().invert().multiply(this.rodMatrix()) };
    this.msg = 'Grabbing: lay the bright rod on the real rod. Let go = keep.';
    this.xr.pulse(this.other(), 0.4, 40);
    this.onChange();
  }

  dragStep() {
    const d = this.drag, m = this.mount();
    d.s.grip.updateMatrixWorld(true); m.updateMatrixWorld(true);
    const M = m.matrixWorld.clone().invert().multiply(d.s.grip.matrixWorld).multiply(d.rel);
    const p = new THREE.Vector3(), q = new THREE.Quaternion();
    M.decompose(p, q, new THREE.Vector3());
    this.setPose(p.toArray(), FORWARD.clone().applyQuaternion(q).toArray(), false);
  }

  endDrag(keep = true) {
    if (!this.drag) return;
    this.drag = null;
    if (keep) { this.msg = 'Kept. Grab again, or use the steps for the last mm.'; this.S.changed(); this.xr.pulse(this.other(), 0.4, 40); }
    this.onChange();
  }

  // ---------- every frame (MR) ----------
  /** on = the Fine-tune page is shown. otherHeld = the other hand's trigger is held (laser off the panel). */
  update(dt, on) {
    if (!on) { this.endDrag(); this.group.visible = false; return; }
    const held = this.other() === 'left' ? this.xr.leftTriggerHeld : this.xr.rightTriggerHeld;
    if (held && !this.drag) this.startDrag();
    else if (!held && this.drag) this.endDrag();
    if (this.drag) this.dragStep();
    else this.sticksStep(dt);
    this.draw();
  }

  /** Either thumbstick up / down = a step of the chosen row (first step at once, then 8 a second while held). */
  sticksStep(dt) {
    for (const hand of ['left', 'right']) {
      const s = this.xr[hand], gp = s && s.source && s.source.gamepad, y = gp && gp.axes.length > 3 ? -(gp.axes[3] || 0) : 0;
      const st = this.sticks[hand] || (this.sticks[hand] = { t: 0, held: false });
      if (Math.abs(y) > 0.7) { st.t -= dt; if (st.t <= 0) { this.step(this.row, Math.sign(y)); st.t = st.held ? 0.12 : 0.45; st.held = true; } }
      else if (Math.abs(y) < 0.3) { st.t = 0; st.held = false; }
    }
  }

  /** Put the bright copy on the rod (grip frame of its mount). */
  draw() {
    const m = this.mount();
    if (this.group.parent !== m) m.add(this.group);
    this.group.visible = m.visible;
    const n = this.now(), tip = new THREE.Vector3(...n.tip), axis = new THREE.Vector3(...n.axis);
    const len = Math.max(0.05, this.which === 'scope' ? this.rod.lenM : (this.store('probe').lenM || 0.15));
    this.group.position.copy(tip);
    this.group.quaternion.setFromUnitVectors(FORWARD, axis);
    this.shaft.scale.set(1, 1, len);
    // the arrow: which way "+" moves (grip frame -> group frame)
    const v = this.view(), gi = this.group.quaternion.clone().invert();
    const dirOf = { along: n.axis, up: v.up, right: v.right, endUp: v.up, endRight: v.right }[this.row];
    const dir = new THREE.Vector3(...dirOf).applyQuaternion(gi).normalize();
    const atEnd = this.row === 'endUp' || this.row === 'endRight';
    this.arrow.position.set(0, 0, atEnd ? len : 0);   // hand end rows: at the hand end of the rod
    this.arrow.setDirection(dir);
  }

  // ---------- panel ----------
  title() { return this.which === 'scope' ? 'Fine-tune: scope' : 'Fine-tune: probe / needle'; }
  summary() {
    const c = this.store(), z = adjSize(c.adjMM, c.adjDeg);
    if (z.mm < 0.05 && z.deg < 0.05) return 'No fine-tune: the rod is exactly as calibrated.';
    return `Fine-tune: tip moved ${z.mm.toFixed(1)} mm, rod turned ${z.deg.toFixed(1)}° from the calibration.`;
  }
  stepText() { return this.coarse ? 'Step 5 mm · 2°' : 'Step 1 mm · 0.5°'; }
}
