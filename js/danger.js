// knee-tears repair R3: DANGER STRUCTURES, the posterior INCISION, the SPOON retractor and the ASSISTANT VIEW (SPEC "R3").
// Maths in js/dangermath.js (Node-tested); data models/knee/danger.json (tools/parts/danger.mjs). APPROXIMATE anatomy
// (cadaver studies; Open Knee(s) has no nerves, vessels or muscles).
// - Structures: nerves (yellow) and vessels (red artery, blue veins) as thin tubes, muscles / tendons as flat bands; they bend
//   with the knee like the skin (setPose, from js/kneeparts.js after the skin), glide back in flexion, stay off the bones and
//   inside the skin once the knee has arrived. Room view (layer 0) + the assistant view (ASSIST_LAYER); never the scope.
// - Incision (Repair page: settings.repair): Medial / Lateral, back / up sliders; it opens in the skin (js/skin.js setCut:
//   cut away, red wound edge). With it: the posterior capsule patch (pink) and the spoon (steel) under the wound.
// - Spoon in / out: a needle that meets the spoon stops (safe; js/repairmath.js analysePass env.spoon).
// - Needle tips: each repair pass's needle outside the meniscus (to where the spoon stops it, or out of the skin), grey.
// - Assistant view: a small picture beside the scope picture on the OR monitor, looking into the wound (spoon, capsule,
//   needles, structures), with the nearest danger structure and its distance; red when a needle touches one.
import * as THREE from 'three';
import { settings } from './settings.js';
import { KS } from './kneescale.js';
import { decodeDanger, poseDanger, skinGrid, incisionLine, cutValue, incisionWarnings, spoonFrame, spoonPoint, nearest, knotWarning,
  halfT, DANGER_KINDS, V3 } from './dangermath.js';
import { segHit, KIND } from './skinmath.js';

export const ASSIST_LAYER = 5;                         // scope = 4; XR eyes = 1, 2
const DIR = 'models/knee/';
const KIND_LOOK = { nerve: { roughness: 0.45, emissive: 0x302400 }, vessel: { roughness: 0.35 }, muscle: { roughness: 0.75 }, tendon: { roughness: 0.5 } };
const TUBE_SIDES = 8, NEEDLE_R = 0.00045, ASSIST_PX = 320;
const f0 = x => (Number.isFinite(x) ? Math.max(0, x).toFixed(0) : '—');

export class Danger {
  constructor() {
    this.group = new THREE.Group(); this.group.name = 'danger';
    this.group.matrixAutoUpdate = false;               // = the knee's placement, every frame
    this.group.visible = false;
    this.D = null; this.meshes = []; this.F = null; this.P = null;
    this.inc = null; this.incNow = null; this.spoon = null; this.warn = []; this.knot = null;
    this._incKey = ''; this._poseVer = 0; this._doneVer = -1; this._needleKey = ''; this._frame = 0;
    this.assist = null;
  }
  get ready() { return !!this.D; }
  /** The incision side open now ('medial' | 'lateral') or null. */
  get side() { const r = settings.repair; return r && (r.side === 'medial' || r.side === 'lateral') ? r.side : null; }
  get spoonIn() { return !!(settings.repair && settings.repair.spoon); }

  /** Load danger.json (after the knee: KS.s is the knee size). false = not there. */
  async load() {
    const res = await fetch(DIR + 'danger.json', { cache: 'no-store' }).catch(() => null);
    if (!res || !res.ok) return false;
    this.json = await res.json();
    this.D = decodeDanger(this.json, KS.s);
    for (const S of this.D.structures) {
      const m = new THREE.Mesh(this._tubeGeo(S), new THREE.MeshStandardMaterial({ color: S.color, metalness: 0, ...KIND_LOOK[S.kind] }));
      m.name = S.id; m.frustumCulled = false; m.userData.S = S;
      m.layers.enable(ASSIST_LAYER);
      this.meshes.push(m); this.group.add(m);
    }
    // the posterior capsule patch (shown with an incision open)
    const C = this.D.capsule, idx = [];
    for (let j = 0; j < C.nY - 1; j++) for (let i = 0; i < C.nTh - 1; i++) { const a = j * C.nTh + i, b = a + 1, c = a + C.nTh, d = c + 1; idx.push(a, c, b, b, c, d); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(C.pos, 3)); cg.setIndex(idx);
    this.capsuleMesh = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0xd9a39a, roughness: 0.55, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
    this.capsuleMesh.name = 'posterior capsule'; this.capsuleMesh.frustumCulled = false; this.capsuleMesh.layers.enable(ASSIST_LAYER);
    this.group.add(this.capsuleMesh);
    // the spoon (bowl on the capsule + handle out of the wound) and the needle tips
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0.45, roughness: 0.32, side: THREE.DoubleSide });   // no environment map: less metal, or it looks black
    this.spoonMesh = new THREE.Mesh(new THREE.BufferGeometry(), steel); this.spoonMesh.name = 'spoon';
    this.handleMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 1, 10), steel); this.handleMesh.name = 'spoon handle';
    this.needleMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0xa9b0b8, metalness: 0.9, roughness: 0.25 }));
    this.needleMesh.name = 'needle tips';
    for (const o of [this.spoonMesh, this.handleMesh, this.needleMesh]) { o.frustumCulled = false; o.layers.enable(ASSIST_LAYER); o.visible = false; this.group.add(o); }
    this.capsuleMesh.visible = false;
    this._makeAssist();
    this.setPose(this.F, this.P, this._dist, this._skin, this._flex);
    return true;
  }

  /** Knee position (js/kneeparts.js setPose, after the skin): F, P as the skin; dist = bones + menisci (the knee has
   *  arrived: push off them and pull inside the skin) or null (moving); skin = js/skin.js; flexDeg = flexion now. */
  setPose(F, P, dist = null, skin = null, flexDeg = 0) {
    this.F = F ? Array.from(F) : null; this.P = P ? Array.from(P) : null; this._dist = dist; this._skin = skin; this._flex = flexDeg;
    if (!this.D) return;
    let sk = null;
    if (dist && skin && skin.mesh && (F || P)) {
      const g = skin.mesh.geometry;
      sk = { pos: g.attributes.position.array, nrm: g.attributes.normal.array, grid: skinGrid(g.attributes.position.array), skip: skin.skip };
    }
    poseDanger(this.D, this.F, this.P, dist, sk, Math.min(1, Math.max(0, flexDeg / 90)));
    for (const m of this.meshes) this._writeTube(m.geometry, m.userData.S);
    const cg = this.capsuleMesh.geometry; cg.attributes.position.needsUpdate = true; cg.computeVertexNormals();
    this._poseVer++;
  }

  // ---------- geometry ----------
  _tubeGeo(S) {
    const n = S.base.length / 3, sides = S.r !== null ? TUBE_SIDES : 4, idx = [];
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) { const a = i * sides + j, b = i * sides + (j + 1) % sides; idx.push(a, b, a + sides, b, b + sides, a + sides); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * sides * 3), 3)); g.setIndex(idx);
    g.userData.sides = sides;
    this._writeTube(g, S);
    return g;
  }
  /** Tube (nerve / vessel: round) or band (muscle / tendon: flat w × t, lying along its normal) round the posed centre line. */
  _writeTube(g, S) {
    const P = S.pos, n = P.length / 3, sides = g.userData.sides, out = g.attributes.position.array;
    let nPrev = null;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      const T = V3.nrm([P[3 * b] - P[3 * a], P[3 * b + 1] - P[3 * a + 1], P[3 * b + 2] - P[3 * a + 2]]);
      let u = S.nrm ? [S.nrm[3 * i], S.nrm[3 * i + 1], S.nrm[3 * i + 2]] : (nPrev || (Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      u = V3.nrm(V3.sub(u, V3.mul(T, V3.dot(u, T)))); nPrev = u;
      const v = V3.crs(T, u), c = [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
      for (let j = 0; j < sides; j++) {
        let d;
        if (S.r !== null) { const th = 2 * Math.PI * j / sides; d = V3.add(V3.mul(u, S.r * Math.cos(th)), V3.mul(v, S.r * Math.sin(th))); }
        else { const cs = [[1, 1], [-1, 1], [-1, -1], [1, -1]][j]; d = V3.add(V3.mul(u, cs[0] * S.t / 2), V3.mul(v, cs[1] * S.w / 2)); }
        const o = 3 * (i * sides + j); out[o] = c[0] + d[0]; out[o + 1] = c[1] + d[1]; out[o + 2] = c[2] + d[2];
      }
    }
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals(); g.computeBoundingSphere();
  }

  // ---------- incision, spoon ----------
  /** The incision as built (rest frame) from the settings, on the skin as built. null = none / not ready. */
  _incision(skin) {
    const side = this.side;
    if (!side || !this.D || !skin || !skin.ready) return null;
    const r = settings.repair[side] || {}, g = skin.mesh.geometry, R = skin.rest, I = g.index.array;
    return incisionLine(this.D, side, r, (a, b) => segHit(R, I, a, b));
  }
  /** The nearest plain skin vertex to a rest point (skin as built). */
  _skinVert(skin, p) {
    const R = skin.rest, K = skin.kind; let b = 0, bd = Infinity;
    for (let i = 0; i < K.length; i++) { if (K[i] !== KIND.skin) continue; const d = (R[3 * i] - p[0]) ** 2 + (R[3 * i + 1] - p[1]) ** 2 + (R[3 * i + 2] - p[2]) ** 2; if (d < bd) { bd = d; b = i; } }
    return b;
  }
  /** Every frame (after the knee and skin): settings / pose changed -> incision, cut, spoon, warnings, passes again. */
  update(skin, repair) {
    if (!this.D) return;
    const r = settings.repair, side = this.side;
    const key = `${side}|${side ? JSON.stringify(r[side]) : ''}|${skin && skin.ready}`;
    if (key !== this._incKey) {
      this._incKey = key;
      this.inc = this._incision(skin);
      if (skin && skin.ready) skin.setCut(this.inc ? p => cutValue(this.inc, p) : null);
      this._ids = this.inc ? ['C', 'A', 'B'].map(k => this._skinVert(skin, this.inc[k])) : null;
      this._doneVer = -1;
    }
    const sKey = `${this._poseVer}|${this.spoonIn}|${key}`;
    if (sKey !== this._spoonKey) {
      this._spoonKey = sKey;
      if (this.inc && skin && skin.ready) {
        const p = skin.mesh.geometry.attributes.position.array, nr = skin.mesh.geometry.attributes.normal.array, at = (a, i) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
        this.incNow = { C: at(p, this._ids[0]), A: at(p, this._ids[1]), B: at(p, this._ids[2]), n: at(nr, this._ids[0]) };
        this.spoonAll = spoonFrame(this.D, this.inc, this.incNow.C);
        this.spoon = this.spoonIn ? this.spoonAll : null;
        this.warn = incisionWarnings(this.D, this.inc, this.incNow.A, this.incNow.B);
      } else { this.incNow = null; this.spoon = this.spoonAll = null; this.warn = []; }
      this._buildSpoon();
      if (repair) repair.refreshOut();                 // passes: the spoon / structures may have changed
    }
    // what is drawn
    const open = !!this.inc;
    this.capsuleMesh.visible = open;
    this.spoonMesh.visible = this.handleMesh.visible = !!(open && this.spoon);
    const show = r.danger !== false;
    for (const m of this.meshes) m.layers.mask = (show ? 1 : 0) | (1 << ASSIST_LAYER);
    if (repair) this._buildNeedles(repair);
  }

  _buildSpoon() {
    const sp = this.spoonAll; if (!sp) return;
    const NR = 6, NS = 28, pos = [sp.c], idx = [];
    for (let r = 1; r <= NR; r++) for (let s = 0; s < NS; s++) { const a = 2 * Math.PI * s / NS, f = r / NR; pos.push(spoonPoint(sp, sp.a * f * Math.cos(a), sp.b * f * Math.sin(a))); }
    for (let s = 0; s < NS; s++) idx.push(0, 1 + s, 1 + (s + 1) % NS);
    for (let r = 1; r < NR; r++) for (let s = 0; s < NS; s++) { const a = 1 + (r - 1) * NS + s, b = 1 + (r - 1) * NS + (s + 1) % NS, c = a + NS, d = b + NS; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos.flat()), 3)); g.setIndex(idx); g.computeVertexNormals();
    this.spoonMesh.geometry.dispose(); this.spoonMesh.geometry = g;
    // handle: a rod from the rim out through the wound
    const a = new THREE.Vector3(...sp.rim), b = new THREE.Vector3(...sp.handleEnd), h = this.handleMesh;
    h.position.copy(a).add(b).multiplyScalar(0.5); h.scale.set(1, a.distanceTo(b), 1);
    h.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  }

  /** The repair passes' needles outside the meniscus (to the spoon / out of the skin), as thin steel rods. */
  _buildNeedles(repair) {
    const ps = repair.allPasses().filter(p => p.outPath && p.outPath.length > 1);
    const key = `${repair.version}|${ps.length}|${ps.map(p => p.outPath.length).join()}`;
    this.needleMesh.visible = ps.length > 0;
    if (key === this._needleKey) return;
    this._needleKey = key;
    const pos = [], idx = [], S = 6;
    for (const p of ps) for (let i = 0; i < p.outPath.length - 1; i++) {
      const a = p.outPath[i], b = p.outPath[i + 1], T = V3.nrm(V3.sub(b, a)), u = V3.nrm(V3.crs(T, Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = V3.crs(T, u), base = pos.length / 3;
      for (const c of [a, b]) for (let j = 0; j < S; j++) { const th = 2 * Math.PI * j / S; pos.push(...V3.add(c, V3.add(V3.mul(u, NEEDLE_R * Math.cos(th)), V3.mul(v, NEEDLE_R * Math.sin(th))))); }
      for (let j = 0; j < S; j++) { const q = base + j, r = base + (j + 1) % S; idx.push(q, r, q + S, r, r + S, q + S); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
    this.needleMesh.geometry.dispose(); this.needleMesh.geometry = g;
  }

  /** Every frame: follow the knee's placement; drawn when the knee is placed. */
  apply(knee) {
    const on = !!this.D && !!knee.place;
    this.group.visible = on;
    if (on) { this.group.matrix.copy(knee.group.matrix); this.group.matrixWorldNeedsUpdate = true; }
  }

  // ---------- text (Repair page, assistant view) ----------
  /** Incision line for the Repair page. */
  incisionText() {
    const side = this.side;
    if (!side) return 'No posterior incision. Choose Medial or Lateral.';
    if (!this.inc) return 'Skin not loaded: no incision.';
    const r = this.inc.prm, lig = side === 'medial' ? 'MCL' : 'LCL', ud = r.upMM >= 0 ? `${r.upMM} mm above` : `${-r.upMM} mm below`;
    const how = side === 'medial' ? 'oblique: adductor tubercle -> posteromedial tibial plateau' : 'along the back of the ITB toward Gerdy\'s tubercle';
    return `${side === 'medial' ? 'Medial' : 'Lateral'} incision ${Math.round(this.inc.L * 1000 / KS.s)} mm, ${r.backMM} mm behind the ${lig}, centre ${ud} the joint line (${how}).`;
  }
  /** Where to work (Chahla 2016). */
  intervalText() {
    return this.side === 'medial' ? 'Work between posteromedial capsule (front), medial gastrocnemius (back), semimembranosus (below).'
      : this.side === 'lateral' ? 'Spoon between lateral gastrocnemius and posterolateral corner; stay in front of the gastrocnemius, above the biceps.' : '';
  }
  /** The nearest danger structure (nerve / vessel) to the needles outside the meniscus, or to the wound: { text, red }. */
  nearestText(repair) {
    const ps = repair ? repair.allPasses().filter(p => p.near) : [];
    if (ps.length) {
      const t = ps.find(p => p.near.touch);
      if (t) return { text: `NEEDLE TOUCHES the ${t.near.name}!`, red: true };
      const b = ps.reduce((x, y) => (y.near.mm < x.near.mm ? y : x));
      return { text: `Needles: nearest ${b.near.name} ${f0(b.near.mm)} mm`, red: false };
    }
    if (!this.incNow) return { text: '', red: false };
    const r = nearest(this.D, [this.incNow.A, this.incNow.C, this.incNow.B]);
    return r ? { text: `Wound: nearest ${r.name} ${f0(r.mm)} mm`, red: r.mm < 3 } : { text: '', red: false };
  }
  /** Knot warning when tying (js/repair.js tie). */
  knotText(passes) { return this.inc ? knotWarning(this.D, this.inc, this.warn, this.spoonIn, passes) : null; }

  // ---------- assistant view ----------
  _makeAssist() {
    const cam = new THREE.PerspectiveCamera(55, 1, 0.002, 0.25);
    cam.layers.set(ASSIST_LAYER); cam.matrixAutoUpdate = false; cam.name = 'assistant view';
    const hemi = new THREE.HemisphereLight(0xfff4ea, 0x553333, 0.7), lamp = new THREE.PointLight(0xffffff, 0.9, 0.3, 0);   // no fall-off: the lamp is only 3 cm away
    hemi.layers.set(ASSIST_LAYER); lamp.layers.set(ASSIST_LAYER);
    cam.add(hemi, lamp);
    this.group.add(cam);
    const rt = new THREE.WebGLRenderTarget(ASSIST_PX, ASSIST_PX, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 160;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Group(); board.name = 'assistant view board';
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshBasicMaterial({ map: rt.texture, toneMapped: false }));
    pic.position.y = 0.035;
    const txt = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.0625), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    txt.position.y = -0.1;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.29, 0.02), new THREE.MeshBasicMaterial({ color: 0x1b2024 }));
    back.position.set(0, -0.0075, -0.0105);
    board.add(back, pic, txt);
    board.position.set(0.3 + 0.015 + 0.1125, 0, 0);   // right of the OR monitor (built 0.6 m wide, js/scope.js)
    board.visible = false;
    this.assist = { cam, rt, canvas, tex, board, txtKey: '', on: false };
    if (this._monitor) this._monitor.add(board);
  }
  /** Put the assistant board on the OR monitor (js/scope.js monitor group). */
  attachTo(monitor) { this._monitor = monitor; if (this.assist) monitor.add(this.assist.board); }

  /** Render the assistant view (before the headset view; every 2nd frame) when an incision is open and it is on. */
  renderAssist(renderer, scene, repair, monitorShown = true) {
    const A = this.assist; if (!A) return;
    const on = !!(this.inc && this.incNow && settings.repair.assist && monitorShown && this.group.visible);
    A.board.visible = on; A.on = on;
    if (!on) return;
    const nt = this.nearestText(repair), lines = [`Assistant view · ${this.side} wound · spoon ${this.spoonIn ? 'IN' : 'OUT'}`, nt.text, 'Approximate anatomy'];
    const k = lines.join('|') + nt.red;
    if (k !== A.txtKey) {
      A.txtKey = k;
      const c = A.canvas.getContext('2d'); c.fillStyle = nt.red ? '#5a0d0d' : '#101417'; c.fillRect(0, 0, 512, 160);
      const put = (t, w, px, col, y) => {             // shrink the font until the line fits (484 px)
        do c.font = `${w} ${px}px system-ui, sans-serif`; while (c.measureText(t).width > 484 && --px > 12);
        c.fillStyle = col; c.fillText(t, 14, y);
      };
      put(lines[0], 600, 30, '#e8f0f2', 42);
      put(lines[1], 700, 30, nt.red ? '#ff6b6b' : '#ffe08a', 88);
      put(lines[2], 400, 22, '#8fb0b8', 134);
      A.tex.needsUpdate = true;
    }
    if (++this._frame % 2) return;
    // camera: outside the wound, looking in at the spoon (or the capsule under the wound)
    const C = this.incNow.C, n = this.incNow.n, tgt = (this.spoonAll && this.spoonAll.c) || C;
    const eye = V3.add(C, V3.mul(n, 0.03 * KS.s));
    A.cam.matrix.lookAt(new THREE.Vector3(...eye), new THREE.Vector3(...tgt), new THREE.Vector3(0, 1, 0));
    A.cam.matrix.setPosition(...eye);
    A.cam.matrixWorldNeedsUpdate = true;
    A.cam.updateMatrixWorld(true);
    const xr = renderer.xr.enabled, old = renderer.getRenderTarget(), bg = scene.background;
    renderer.xr.enabled = false; scene.background = new THREE.Color(0x2a0f0c);
    renderer.setRenderTarget(A.rt); renderer.clear(); renderer.render(scene, A.cam);
    renderer.setRenderTarget(old); renderer.xr.enabled = xr; scene.background = bg;
  }
}
export { DANGER_KINDS, halfT };
