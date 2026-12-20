// knee-tears repair R5: the 4 outside-in WINDOWS of the small box (SPEC "R5 Outside-in in MR"; maths in js/outsidemath.js).
// - Places: the template's (tools/template/oiwindow.mjs, OI_WINDOWS_MM, box frame) until a window is calibrated.
// - Calibration (Outside-in page, "Window ..." button): touch its 4 corners with the scope tip, right trigger each (hold still
//   0.5 s, like the wall touches), in order round the window. Saved in box coordinates (settings.repair.oiwin), so it comes
//   back with the box (anchor / "Use saved"). A = cancel.
// - Drawn in the room (thin outlines on the box walls; green = calibrated, yellow = template place) while the Outside-in page
//   is open or the left rod is the OI needle.
import * as THREE from 'three';
import { settings, changed, save } from './settings.js';
import { Sampler, toBox } from './boxmath.js';
import { WIN_IDS, WIN_NAME, WIN_LONG, defaultWindow, windowFromTouches, windowToRoom } from './outsidemath.js';

export class OIWindows {
  /** c = { box (js/boxmode.js), scopeTip() -> THREE.Vector3 | null (room), pulse(k, ms), changed() } */
  constructor(c) {
    this.c = c;
    this.sampler = new Sampler(0.5, 0.003);
    this.calId = null; this.pts = []; this.msg = ''; this.t = 0;
    this.group = new THREE.Group(); this.group.name = 'OI windows'; this.group.visible = false;
    this.lines = {};
    for (const id of WIN_IDS) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(15), 3));
      const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffd24a, depthTest: false, transparent: true, opacity: 0.9 }));
      l.renderOrder = 12; l.frustumCulled = false; this.lines[id] = l; this.group.add(l);
    }
    this._key = '';
  }

  get store() { const r = settings.repair; r.oiwin = r.oiwin || {}; return r.oiwin; }
  /** Window id in the box frame (metres): calibrated or the template place. */
  win(id) {
    const s = this.store[id];
    if (s && s.has && Array.isArray(s.corners) && s.corners.length === 4) { const r = windowFromTouches(id, s.corners); if (r.ok) return r.win; }
    return defaultWindow(id);
  }
  /** Every window in the room (needs the box frame), or []. */
  room() { const f = this.c.box.frame; return f ? WIN_IDS.map(id => windowToRoom(f, this.win(id))) : []; }

  // ---------- calibration ----------
  start(id) {
    if (!this.c.box.frame) { this.msg = 'Calibrate the box first (Box page).'; this.c.changed(); return; }
    this.calId = id; this.pts = []; this.sampler.reset();
    this.msg = `${WIN_NAME[id]} window (${WIN_LONG[id]}): scope tip on corner 1 (any corner), RIGHT trigger, hold still. A = cancel.`;
    this.c.changed();
  }
  cancel() { if (this.calId) { this.calId = null; this.pts = []; this.sampler.reset(); this.msg = 'Window calibration cancelled.'; this.c.changed(); } }
  /** Back to the template place. */
  forget(id) { delete this.store[id]; changed(); save(); this.msg = `${WIN_NAME[id]} window: template place.`; this.c.changed(); }
  get busy() { return !!this.calId; }
  trigger() {
    if (!this.calId || this.sampler.active) return;
    if (!this.c.scopeTip()) { this.msg = 'Scope not tracked.'; this.c.changed(); return; }
    this.sampler.start(this.t); this.msg = 'Hold still…'; this.c.changed();
  }
  update(t) {
    this.t = t;
    if (this.sampler.active) {
      const tip = this.c.scopeTip();
      if (!tip) { this.sampler.reset(); this.msg = 'Scope tracking lost. Try again.'; this.c.changed(); }
      else { const r = this.sampler.add(t, tip.toArray()); if (r) this._got(r); }
    }
  }
  _got(r) {
    this.c.pulse(r.ok ? 0.5 : 0.2, r.ok ? 40 : 90);
    if (!r.ok) { this.msg = `Moved ${r.spreadMM.toFixed(1)} mm (limit 3 mm). Hold still and press again.`; this.c.changed(); return; }
    this.touch(r.mean);
  }
  /** One corner (room point). After the 4th: checked and saved (box coordinates). Also used by tests. */
  touch(p) {
    const f = this.c.box.frame, id = this.calId;
    if (!f || !id) return null;
    this.pts.push(toBox(f, p));
    if (this.pts.length < 4) { this.msg = `Corner ${this.pts.length} saved. Now corner ${this.pts.length + 1} (next one round the window).`; this.c.changed(); return null; }
    const res = windowFromTouches(id, this.pts);
    if (res.ok) {
      this.store[id] = { has: true, corners: this.pts.map(q => q.map(v => Math.round(v * 1e6) / 1e6)), date: new Date().toISOString().slice(0, 16) };
      changed(); save();
      this.calId = null;
    } else { this.pts = []; }
    this.msg = res.ok ? res.text : `${res.text} Start again at corner 1.`;
    this.c.changed();
    return res;
  }

  // ---------- text + drawing ----------
  statusText() {
    return WIN_IDS.map(id => `${WIN_NAME[id]} ${this.store[id] && this.store[id].has ? 'calibrated' : 'template'}`).join(' · ');
  }
  /** Every frame: outlines on the walls when show (Outside-in page open or the OI needle in the hand). */
  draw(show) {
    const ws = show ? this.room() : [];
    this.group.visible = ws.length > 0;
    for (const w of ws) {
      const l = this.lines[w.id], a = l.geometry.attributes.position;
      for (let i = 0; i < 5; i++) a.setXYZ(i, ...w.corners[i % 4]);
      a.needsUpdate = true;
      l.material.color.setHex(this.calId === w.id ? 0xff6bd0 : w.cal ? 0x5fe08a : 0xffd24a);
    }
  }
}
