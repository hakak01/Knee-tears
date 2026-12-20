// knee-tears pull-out (owner request 20 Dec 2026): a handle (amber ball + ring + label) floats on the line of the femoral
// shaft, just past the femur's top end (handle move, owner 20 Dec 2026: it used to float over the knee and block the view;
// above the box top when at home). Point a laser at it, or simply put the controller on it (within 6 cm), and squeeze the
// grip (either hand): the knee comes out of the box as it is (same position, skin / knee look, tear,
// stitches) and turns with the hand. Let go: it floats where it is. Grab the handle again to move it. While one hand holds
// it, the other hand's grip (laser on the knee or the handle, or the controller near the knee) = both hands: apart = bigger,
// together = smaller (zoom ×0.5 .. ×5). Let go with the knee centre within 10 cm of its place in the box: it glides home,
// true size. Knee page "Pull out: tibia part" (settings.pull.part 'tibia'): only the tibia part comes out (tibia, fibula,
// menisci, tibial cartilages, ACL, PCL, MCL, LCL, nerves / vessels); the femur side stays in the box; no skin while it is out.
// The scope and probe work on the knee out of the box too (js/boxmode.js free stop; js/main.js kneeSDF with the zoom).
// Maths: js/pullmath.js (Node-tested: tests/pull.test.mjs). Room view only (layer 0, never the scope picture).
import * as THREE from 'three';
import * as S from './settings.js';
import { PULL, PULL_NAME, holdOffset, held, twoHand, blendM, nearHome, zoomOf, iconHome, iconOut, rayDist, awayMatrix, placeMatrix, matrixPlace,
  invSim, apply, dist3 } from './pullmath.js';

const HANDS = ['left', 'right'];
const ICON_TAU = 0.08;                 // the handle glides to its place over the knee (s)

export class PullOut {
  constructor({ camera }) {
    this.camera = camera;
    this.M = null;                     // knee frame -> room while out of the box (column-major array), null = in the box
    this.home = null;                  // its place in the box this frame (matrix)
    this.hands = {};                   // hand -> { s (xr controller state), off (hand -> knee), icon (handle point in the hand frame) }
    this.two = null;                   // both hands: { a0, b0, M0 }
    this.glide = null;                 // going home: { from (matrix), t (s) }
    this._D = new THREE.Matrix4();
    this.group = new THREE.Group(); this.group.name = 'pull-out handle'; this.group.visible = false;
    const top = (m, o = 20) => { m.renderOrder = o; return m; };
    this.ballMat = new THREE.MeshBasicMaterial({ color: 0xffb020, depthTest: false, transparent: true, opacity: 0.95 });
    this.ball = top(new THREE.Mesh(new THREE.SphereGeometry(PULL.iconR, 20, 14), this.ballMat));
    this.ring = top(new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0025, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.9 })));
    this.canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (this.canvas) { this.canvas.width = 512; this.canvas.height = 96; }
    this.tex = this.canvas ? new THREE.CanvasTexture(this.canvas) : null;
    this.label = top(new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.026), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false })), 21);
    this.label.position.y = 0.045;
    this.hit = new THREE.Mesh(new THREE.SphereGeometry(PULL.hitR, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));   // what the laser takes
    this.hit.name = 'pull handle';
    this.face = new THREE.Group();     // ring + label turn to face me
    this.face.add(this.ring, this.label);
    this.group.add(this.ball, this.face, this.hit);
    this._text = '';
  }

  get part() { return S.settings.pull && S.settings.pull.part === 'tibia' ? 'tibia' : 'knee'; }
  /** Out of the box (held, floating or gliding home). */
  get out() { return !!this.M; }
  heldBy(hand) { return !!this.hands[hand]; }
  get holding() { return HANDS.some(h => this.hands[h]); }
  /** Zoom now (1 = true size). */
  zoom() { return this.M ? zoomOf(this.M) : 1; }
  /** Meshes the lasers point at (js/xr.js getTargets). */
  targets() { return this.group.visible ? [this.hit] : []; }
  /** Back in the box at once (MR start / end). */
  reset() { this.M = null; this.hands = {}; this.two = null; this.glide = null; this._iconAt = null; }

  _hand(s) { s.grip.updateMatrixWorld(); return Array.from(s.grip.matrixWorld.elements); }
  _handP(s) { const e = this._hand(s); return [e[12], e[13], e[14]]; }

  /** js/xr.js onSqueeze: a grip pressed (down) / let go. True = the knee handle took it. */
  squeeze(hand, down, s) {
    if (!down) { if (!this.hands[hand]) return false; this._let(hand); return true; }
    if (!this.home || this.hands[hand]) return false;
    const other = HANDS.find(h => h !== hand && this.hands[h]);
    if (other) {                                                    // second hand on the knee: both hands (zoom)
      if (!this._onKnee(s)) return false;
      this.hands[hand] = { s };
      this.two = { a0: this._handP(this.hands.left.s), b0: this._handP(this.hands.right.s), M0: this.M.slice() };
      return true;
    }
    if (!this._onHandle(s)) return false;
    if (!this.M) this.M = this.home.slice();                       // out of the box: starts exactly where it was
    this.glide = null;
    const H = this._hand(s), Hi = invSim(H);
    this.hands[hand] = { s, off: holdOffset(H, this.M), icon: apply(Hi, this.group.position.toArray()) };
    return true;
  }

  /** knee-tears handle move: the laser is on the handle, or the controller is on it (touch, PULL.touchR). */
  _onHandle(s) {
    if (s.aim && s.aim.object === this.hit) return true;
    return !!this.group.visible && !!s.grip && dist3(this._handP(s), this.group.position.toArray()) <= PULL.touchR;
  }

  /** The second hand points at the knee or the handle, or is near the knee centre or the handle. */
  _onKnee(s) {
    if (this._onHandle(s)) return true;
    const c = [this.M[12], this.M[13], this.M[14]], r = PULL.grabR * zoomOf(this.M);
    if (dist3(this._handP(s), c) <= r) return true;
    s.ctrl.updateMatrixWorld();
    const e = s.ctrl.matrixWorld.elements, o = [e[12], e[13], e[14]], d = [-e[8], -e[9], -e[10]], L = Math.hypot(...d) || 1;
    return rayDist(o, d.map(x => x / L), c) <= r;
  }

  /** A hand let go: the other one (if any) holds on alone; none: floats, or goes home when near its place. */
  _let(hand) {
    delete this.hands[hand]; this.two = null;
    const rest = HANDS.find(h => this.hands[h]);
    if (rest) {
      const h = this.hands[rest], H = this._hand(h.s);
      h.off = holdOffset(H, this.M); h.icon = apply(invSim(H), this.group.position.toArray());
      return;
    }
    if (this.M && this.home && nearHome(this.M, this.home)) this.glide = { from: this.M.slice(), t: 0 };
  }

  /**
   * Every frame in MR. home = the knee's place in the box (js/boxmath.js placement { R, t }) or null, alHole = the AL hole
   * (room) for the handle height, controllers = xr.controllers (hover), F = the femur pose (knee frame, column-major array,
   * js/knee.js femMat) for the handle on the femoral shaft. Returns the placement to draw the knee at.
   */
  update(dt, home, alHole, controllers = [], F = null) {
    this.F = F;
    if (!home) { this.reset(); this.group.visible = false; this.home = null; return null; }
    this.home = placeMatrix(home);
    for (const h of HANDS) if (this.hands[h] && !this.hands[h].s.source) this._let(h);   // controller lost
    const hs = HANDS.filter(h => this.hands[h]);
    if (this.two && hs.length === 2) {
      this.M = twoHand(this.two.a0, this.two.b0, this._handP(this.hands.left.s), this._handP(this.hands.right.s), this.two.M0);
    } else if (hs.length) {
      const h = this.hands[hs[0]]; if (h.off) this.M = held(this._hand(h.s), h.off);
    } else if (this.glide) {
      this.glide.t += dt;
      const k = this.glide.t / PULL.glideS;
      this.M = k >= 1 ? null : blendM(this.glide.from, this.home, k);
      if (k >= 1) this.glide = null;
    }
    this._icon(dt, home, alHole, controllers, hs);
    return this.M ? matrixPlace(this.M) : home;
  }

  /** knee-tears pull-out: the femur side's place in the pulled tibia part's frame (Matrix4), or null (together / whole knee). */
  away() { return this.part === 'tibia' && this.M && this.home ? this._D.fromArray(awayMatrix(this.M, this.home)) : null; }

  _icon(dt, home, alHole, controllers, heldHands) {
    this.group.visible = true;
    let p;
    const first = heldHands.map(h => this.hands[h]).find(h => h.icon);   // the hand that took the handle (both hands: it stays there)
    if (first) p = apply(this._hand(first.s), first.icon);
    else p = this.M ? iconOut(this.M, this.F) : iconHome(this.home, alHole, this.F);
    const at = this.group.position;
    if (first || !this._iconAt) at.fromArray(p);
    else at.lerp(new THREE.Vector3(...p), 1 - Math.exp(-dt / ICON_TAU));
    this._iconAt = true;
    this.face.lookAt(this.camera.getWorldPosition(new THREE.Vector3()));
    const hover = controllers.some(s => s && s.source && (s.hand === 'left' || s.hand === 'right') && this._onHandle(s));   // laser or touch
    this.ballMat.color.setHex(heldHands.length ? 0x40e0ff : hover ? 0xffe070 : 0xffb020);
    this.ball.scale.setScalar(hover || heldHands.length ? 1.25 : 1);
    const z = this.zoom(), what = this.part === 'tibia' ? 'tibia' : 'knee';
    this._setText(!this.M ? `Grab: pull out ${what}` : Math.abs(z - 1) > 0.02 ? `${PULL_NAME[this.part]} ×${z.toFixed(1)}` : `${PULL_NAME[this.part]} out`);
  }

  _setText(t) {
    if (t === this._text || !this.canvas) return;
    this._text = t;
    const c = this.canvas.getContext('2d');
    c.clearRect(0, 0, 512, 96);
    c.fillStyle = 'rgba(10,20,26,0.75)'; c.beginPath(); c.roundRect ? c.roundRect(0, 8, 512, 80, 20) : c.rect(0, 8, 512, 80); c.fill();
    c.fillStyle = '#ffffff'; c.font = '600 44px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(t, 256, 50);
    this.tex.needsUpdate = true;
  }
}
