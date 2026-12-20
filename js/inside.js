// knee-tears repair R4: inside-out (IO) needle in MR (SPEC "R4 Inside-out in MR"; maths in js/insidemath.js).
// - The LEFT rod is the probe or the IO cannula (settings.repair.rod; Repair "Needle" page buttons, or a short press of Y).
//   The cannula is drawn by js/probe.js (curved end), held in a box hole and stopped by bone like the probe (js/boxmode.js).
// - Left trigger press = the needle comes 10 mm out of the cannula tip; held = slow advance; left grip held = pull it back.
//   The needle's line is fixed in the knee when it first leaves the cannula (it is in tissue from then on). It runs straight:
//   through the meniscus (buzz while its tip is in the meniscus and moving: js/repairmath.js needleBuzz), the capsule, out of the
//   skin / incision (assistant view, js/danger.js). Bone and the spoon stop it.
// - Live (every IO.liveS): the pass so far (js/repairmath.js analysePass): surface entered, crosses the tear, bites, nearest
//   danger structure to where it comes out. Once it has crossed the meniscus and left the joint (capsule passed or on the
//   spoon) the pass is recorded (js/repair.js addPass). When it is out of the skin (or on the spoon) the assistant takes it
//   and the next needle is loaded. Two passes -> "Make stitch"; "Tie" ties every untied stitch at the knee position now.
// - Drawn in the room (+ assistant view) and in the scope picture (thin steel rod).
import * as THREE from 'three';
import { settings, changed } from './settings.js';
import { SCOPE_LAYER } from './scope.js';
import { scopeLook } from './optics.js';
import { ASSIST_LAYER } from './danger.js';
import { analysePass, needleBuzz } from './repairmath.js';
import { IO, advance, needleAt, passReady, takeReady, liveLines, along, ROD_MODES } from './insidemath.js';

const UP = new THREE.Vector3(0, 1, 0);
const fresh = () => ({ locked: false, B: null, e: null, L: 0, want: 0, stop: null, recorded: 0, pass: null, tried: false, takeT: 0 });

export class InsideOut {
  /** c = { repair (js/repair.js), hard([x, y, z]): knee-frame distance (m) to bone / cartilage, men([x, y, z]) (optional: the torn
   *  menisci; default js/kneeparts.js menTouch) } */
  constructor(c) {
    this.c = c; this.repair = c.repair;
    this.group = new THREE.Group(); this.group.name = 'IO needle';
    this.group.matrixAutoUpdate = false; this.group.visible = false;   // = the knee's placement (knee frame inside)
    const geo = new THREE.CylinderGeometry(IO.needleR, IO.needleR * 0.4, 1, 10, 1); geo.translate(0, 0.5, 0);   // tapers to its point
    this.room = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xb8bfc7, metalness: 0.8, roughness: 0.28 }));
    this.room.layers.enable(ASSIST_LAYER);
    this.scope = new THREE.Mesh(geo, scopeLook(new THREE.MeshStandardMaterial({ color: 0xd2d8de, metalness: 0.7, roughness: 0.3 }), 'plain'));
    this.scope.layers.set(SCOPE_LAYER);
    for (const m of [this.room, this.scope]) { m.frustumCulled = false; this.group.add(m); }
    this.n = fresh();
    this.an = null; this._anL = -1; this._anT = 0;
    this.cannula = null;        // the cannula tip + needle direction (knee frame) this frame, or null
    this.sim = null;            // tests / desktop: { tip, e } (knee frame) used instead of the drawn cannula
    this.prevTrig = false; this.trigT = 0;
    this.msg = ''; this.buzz = null; this.moved = false; this.buzzMinMM = Infinity;
  }

  get on() { return settings.repair && settings.repair.rod === 'io'; }
  get tip() { const n = this.n; return n.locked ? needleAt(n.B, n.e, n.L) : null; }

  /** Left rod: probe / IO cannula / OI needle / grasper (repair R5: all four). */
  setRod(mode) {
    settings.repair.rod = ROD_MODES.includes(mode) ? mode : 'probe';
    this.reset({ io: 'IO cannula on the left rod. Trigger = needle 10 mm, hold = slow, grip = pull back.',
      oi: 'OI needle on the left rod: push it through a foam window of the box.', grasp: 'Grasper on the left rod: through a portal; trigger = close the jaws.' }[settings.repair.rod] || 'Probe on the left rod.');
    changed();
  }
  /** Short Y: the next left rod mode. */
  cycleRod() { const r = settings.repair.rod || 'probe'; this.setRod(ROD_MODES[(ROD_MODES.indexOf(r) + 1) % ROD_MODES.length]); }

  /** Needle back in the cannula (a new one loaded). */
  reset(msg = '') {
    this.n = fresh(); this.an = null; this._anL = -1; this.moved = false; this.buzzMinMM = Infinity;
    if (msg) this.msg = msg;
  }

  /** One trigger press: lock the needle's line (first press) and send it 10 mm further. */
  press() {
    const n = this.n;
    if (!n.locked) {
      const c = this.cannula;
      if (!c) { this.msg = 'The cannula tip is not in the joint: put it through a portal into the knee first.'; return false; }
      Object.assign(n, { locked: true, B: c.tip.slice(), e: c.e.slice(), L: 0, want: 0, stop: null });
    }
    if (n.stop) { this.msg = n.stop === 'bone' ? 'Bone stops the needle: grip = pull it back, then aim again.' : 'The needle is on the spoon (safe).'; return false; }
    n.want = Math.min(IO.maxMM * 0.001, Math.max(n.want, n.L) + IO.stepMM * 0.001);
    return true;
  }

  /**
   * Every frame. inp = { cannula: { tip, e } (knee frame) or null, trig, grip (left trigger / grip held, not on the panel),
   * place: the knee's placement matrix (knee.group.matrix) or null }. Sets this.buzz ([strength, ms] or null).
   */
  update(dt, inp = {}) {
    this.buzz = null;
    if (!this.on) {
      if (this.n.locked) this.reset();
      this.cannula = null; this.group.visible = false; this.prevTrig = false;
      return;
    }
    this.cannula = this.sim || inp.cannula || null;
    const n = this.n, trig = !!inp.trig;
    if (trig && !this.prevTrig) { this.trigT = 0; this.press(); }
    else if (trig) {
      this.trigT += dt;
      if (this.trigT > IO.holdS && n.locked && !n.stop) n.want = Math.min(IO.maxMM * 0.001, Math.max(n.want, n.L) + IO.slowMMs * 0.001 * dt);
    }
    this.prevTrig = trig;
    if (inp.grip && n.locked) { n.want = Math.max(0, Math.min(n.want, n.L) - IO.backMMs * 0.001 * dt); }
    if (n.locked) this._move(dt);
    // drawing
    const show = !!(this.n.locked && this.n.L > 0.0002 && inp.place);
    this.group.visible = show;
    if (show) {
      this.group.matrix.copy(inp.place); this.group.matrixWorldNeedsUpdate = true;
      for (const m of [this.room, this.scope]) {
        m.position.fromArray(this.n.B); m.quaternion.setFromUnitVectors(UP, new THREE.Vector3(...this.n.e)); m.scale.set(1, this.n.L, 1);
      }
    }
  }

  _move(dt) {
    const n = this.n, k = this.c, L0 = n.L;
    if (n.want < n.L) {                                      // grip: pull back (never stopped)
      n.L = n.want; n.stop = null;
      if (n.L <= 1e-5) {
        const was = n.recorded;
        this.reset(was ? `Needle pulled back into the cannula (pass ${was} stays).` : 'Needle pulled back into the cannula: aim again.');
        return;
      }
    } else if (n.want > n.L && !n.stop) {
      const r = advance(n.B, n.e, n.L, Math.min(n.want, n.L + IO.fastMMs * 0.001 * dt), k.hard, this._spoon());
      n.L = r.L;
      if (r.stop) { n.stop = r.stop; n.want = n.L; this.msg = r.stop === 'bone' ? 'Bone stops the needle: grip = pull it back, then aim again.' : 'The needle meets the spoon: it stops there (safe).'; }
    }
    const tip = needleAt(n.B, n.e, n.L);
    // buzz only while the tip is in the meniscus and moving: every 0.5 mm the tip passed this frame is checked (a slow frame
    // must not jump over the meniscus); the same rule as the probe (js/repairmath.js needleBuzz)
    const step = Math.abs(n.L - L0), menAt = this.c.men || (p => this.repair.parts.menTouch(p[0], p[1], p[2]));
    let dMin = Infinity;
    if (step > 1e-7) for (let i = 1, N = Math.max(1, Math.ceil(step / 0.0005)); i <= N; i++) dMin = Math.min(dMin, menAt(needleAt(n.B, n.e, L0 + (n.L - L0) * i / N)));
    this.buzzMinMM = dMin * 1000;
    this.buzz = step > 1e-7 && dt > 0 ? needleBuzz(dMin * 1000, step * 1000 / dt) : null;
    this.moved = !!(this.cannula && Math.hypot(...this.cannula.tip.map((x, i) => x - n.B[i])) > IO.moveMM * 0.001);
    // live analysis of the pass so far
    this._anT += dt;
    if (Math.abs(n.L - this._anL) > 1e-5 && this._anT >= IO.liveS) {
      this._anT = 0; this._anL = n.L;
      this.an = this._analyse([n.B, tip]);
    }
    const an = this.an;
    if (!n.recorded && !n.tried && an && this._anL === n.L && passReady(an, n.L, n.stop, n.B, !!(an.env && an.env.cavity))) {
      n.tried = true;
      const p = this.repair.addPass([n.B, tip]);
      if (p && p.ok) { n.recorded = this.repair.passes.length; n.pass = p; this.msg = `Pass ${n.recorded} recorded. ${this.repair.passes.length >= 2 ? 'Press "Make stitch".' : 'Advance it out to the assistant, then the next needle.'}`; }
      else this.msg = this.repair.msg;
    }
    if (n.recorded && n.pass && takeReady(n.L, n.stop, n.B, n.pass.skin)) {
      n.takeT += dt;
      if (n.takeT >= IO.takeS) this.reset(`The assistant took needle ${n.recorded} ${n.stop === 'spoon' ? 'off the spoon' : 'out of the skin'}. Next needle loaded.`);
    }
  }

  /** analysePass on the needle path with the repair engine's tear / cavity / skin / spoon / structures (null: no tear). */
  _analyse(path) {
    const R = this.repair;
    R.sync();
    if (!R.canRepair() || !R.knee.sdf) return { ok: false, why: 'no repairable tear on the Tear page' };
    const env = R.env(), a = analysePass(env, path);
    a.env = { cavity: !!env.cavity };
    return a;
  }
  _spoon() { const d = this.repair.danger; return d && d.ready ? d.spoon : null; }

  // ---------- text ----------
  /** Lines for the Needle page and the scope monitor. */
  lines() {
    if (!this.on) return ['Left rod = probe. Choose "IO cannula" for the inside-out needle.'];
    const L = liveLines({ ...this.n, ready: !!this.cannula }, this.an);
    if (this.moved) L.push('The cannula moved off the needle: hold still or pull back (grip).');
    return L;
  }
  /** Short lines for the scope monitor (bottom left) while the cannula is the left rod. */
  monitorLines() {
    if (!this.on) return [];
    const n = this.n, a = this.an, f0 = x => Math.max(0, x).toFixed(0);
    if (!n.locked) return ['IO cannula: trigger = needle'];
    const L = [`Needle ${f0(n.L * 1000)} mm${n.recorded ? ` · pass ${n.recorded}` : ''}`];
    if (a && a.ok) L.push(`${a.surface} · tear ${a.crosses ? 'crossed' : 'NOT crossed'}`);
    if (a && a.ok && a.near) L.push(`${a.near.name} ${f0(a.near.mm)} mm`);
    return L;
  }
  /** Red / orange warnings for the scope picture. */
  monitorWarn() {
    if (!this.on || !this.n.locked) return [];
    const w = [];
    if (this.an && this.an.near && this.an.near.touch) w.push(`Needle: ${this.an.near.name}!`);
    if (this.n.stop === 'bone') w.push('Needle on bone');
    if (this.moved) w.push('Cannula moved');
    return w;
  }
  /** Distance (mm) along the needle from its start to the skin exit of the live pass, or null. */
  skinAtMM() { const a = this.an, n = this.n; return a && a.skin && n.locked ? along(n.B, n.e, a.skin) * 1000 : null; }
}
