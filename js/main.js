// knee-tears (copied from Kn33-box v4.6, 18 Dec 2026): knee arthroscopy box simulator for meniscal tears (Meta Quest 3,
// WebXR passthrough). Knee = Open Knee(s) oks008 (right, male, 40 y, full detail; tools/parts/build_oks008.mjs).
// knee-tears step 1: haptics ONLY when the probe touches / moves the meniscus (and the calibration 'hold still' buzzes);
// FPS counter on the scope monitor. Step 2A: meniscal tears (js/tear.js, Tear page): radial, vertical longitudinal,
// bucket-handle (undisplaced / displaced), medial or lateral, anterior horn / body / posterior horn; the probe moves the torn
// parts; buzz when the probe touches or moves a meniscus or a torn part. Step 2B: flap (flipped under, the probe pulls it out),
// horizontal cleavage (the probe lifts the upper leaf) and complex / degenerative tears (same system). Kn33-box history below.
// Kn33-box: knee arthroscopy box trainer (Meta Quest 3, WebXR passthrough). Phase 1: true knee (oks003) + headset
// skeleton + rod calibration + box calibration + fulcrum lock; the knee sits in the box, portals on AL / AM.
// Phase 2: scope view (30° lens at the rod tip, light post = right stick) on a virtual OR monitor (knee-tears: either grip grabs it, or the panel),
// contact stop (the drawn rod stops on bone / cartilage / menisci: buzz, red edge, cartilage hits), 4 knee positions
// (left stick press: 90°, extension, valgus, figure-of-4, knee-tears: PM horn; femur + patella move, tibia + menisci stay).
// Phase 3: soft tissue around this knee (synovium + pouch + fat pad, medial plica, ligamentum mucosum, fronds: bends away
// from the scope and with the knee positions), probe hook on the LEFT controller (calibration: left trigger on the Probe
// page; shaft by 2 touches with the scope tip), triangulation drill (5 targets) and a timed 9-stop diagnostic tour
// (knee-tears, owner request 20 Dec 2026: drill + tour taken off the panel and not run).
// v4.0: AL portal exactly on its hole; leg holder (0° = flat on its back, patella up; figure-of-4 medial side up); scope and
// probe can swap controllers (Probe page, js/hands.js); probe-hand stick left / right turns the probe hook.
// Borrowed, tested parts from Kn33-arthos (see CREDITS.md): xr, panel, settings, track, calibration, boxmode, boxmath, sdf,
// scope, optics, look, contact, contactmath, kneepose, posemath, soft, probe, probemath, shaftcal, tri, trimath, tour,
// tourmath, hands. js/kneeparts.js + js/posefit.js + js/softfollow.js adapt them to this knee.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as S from './settings.js';
import { XRSystem, arSupported } from './xr.js';
import { Rod } from './rod.js';
import { InstrumentTrack } from './track.js';
import { Calibrator } from './calibration.js';
import { BoxMode } from './boxmode.js';
import { Debug, mm } from './debug.js';
import { Knee } from './knee.js';
import { createMenu } from './menu.js';
import { Scope, postClock } from './scope.js';
import { KneeParts } from './kneeparts.js';
import { Contact } from './contact.js';
import { KneePose } from './kneepose.js';
import { useShaft, shaftDir, poseParams, useTable } from './posefit.js';
import { Probe } from './probe.js';
import { ShaftCal } from './shaftcal.js';
import { Triangulation } from './tri.js';
import { Tour } from './tour.js';
import { Tear } from './tear.js';
import { Repair } from './repair.js';
import { Skin } from './skin.js';
import { Danger } from './danger.js';
import { InsideOut } from './inside.js';
import { OutsideIn } from './outside.js';      // knee-tears repair R5
import { OIWindows } from './oiwindow.js';     // knee-tears repair R5
import { WIN_NAME } from './outsidemath.js';
import { PullOut } from './pull.js';           // knee-tears pull-out: take the knee (or its tibia part) out of the box
import { swapHands } from './hands.js';
import { FineTune } from './finetune.js';       // knee-tears fine-tune: lay the virtual rods on the real rods by hand
import { KS, SIZES, sizeText, sizeWord } from './kneescale.js';

export const APP_VERSION = '0.9.2';   // knee-tears: pull-out handle on the femoral shaft, grab by touch
const $ = id => document.getElementById(id);
const status = t => { $('status').textContent = t; };
S.load();
S.settings.box.on = true;                      // box mode is the only mode here
S.settings.box.pose.level = false;             // this knee keeps its own MRI contact (LEVEL was for a lifted Sawbones condyle)
{ const pc = S.settings.box.pose;                // phase 2b: Flexion position angle (slider / left stick), valgus / varus stress
  if (!Number.isFinite(pc.flexDeg)) pc.flexDeg = 90;
  if (!Number.isFinite(pc.stressPct)) pc.stressPct = 100; }

// ---------- renderer, scene, desktop view ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
$('view').appendChild(renderer.domElement);
const scene = new THREE.Scene(), BG = new THREE.Color(0x0f1a20);
scene.background = BG;
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.01, 20);
camera.position.set(0.22, 0.12, 0.34);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.01, 0.01); controls.update();
scene.add(new THREE.HemisphereLight(0xffffff, 0x445055, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(0.5, 1, 0.8); scene.add(sun);
addEventListener('resize', () => { if (renderer.xr.isPresenting) return; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ---------- the knee ----------
const knee = new Knee();
scene.add(knee.group);
const portalMarks = new THREE.Group();          // desktop view: AL / AM portal points (magenta)
for (let i = 0; i < 2; i++) portalMarks.add(new THREE.Mesh(new THREE.SphereGeometry(0.002, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff40d0, depthTest: false })));   // v4.3: 4 mm (a stab incision)
portalMarks.children.forEach(m => { m.renderOrder = 11; });
scene.add(portalMarks);
/** Desktop placement: the knee frame as is (right) or mirrored (left), so the viewer shows the chosen side. */
const deskPlace = () => ({ R: S.settings.box.side === 'left' ? [-1, 0, 0, 0, 1, 0, 0, 0, 1] : [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] });

// ---------- XR, instruments ----------
const xr = new XRSystem(renderer, scene, () => [menu.panel]);
xr.swap = !!S.settings.hands.swap;             // v4.0: scope + probe can swap controllers (js/hands.js); 'right' / 'left' = ROLES
const rod = new Rod();
const rodMount = new THREE.Group(); rodMount.visible = false; rodMount.add(rod.group); scene.add(rodMount);
const probe = new Probe();                      // phase 3: probe hook on the LEFT controller (true scale, also in the scope picture)
const probeMount = new THREE.Group(); probeMount.visible = false; probeMount.add(probe.group); scene.add(probeMount);
const rodTrack = new InstrumentTrack('Scope', rodMount), probeTrack = new InstrumentTrack('Probe', probeMount);
/** Raw grip of a hand ('right' scope, 'left' probe) while its tracking is trusted, else null. */
const trustedGrip = (role = 'right') => { const tr = role === 'right' ? rodTrack : probeTrack, s = xr[role]; return s && tr.src === s ? tr.trusted(S.settings.track.guard) : null; };
const calib = new Calibrator({
  rawGrip: trustedGrip, tipWorld: v => rod.tipWorld(v), dirWorld: v => rod.dirWorld(v),
  haptic: (k, ms) => xr.pulse('right', k, ms), onChange: () => {},
});
// probe calibration: the SAME steps and code as the scope (tip pivot, shaft direction, wander test), on the LEFT hand
const probeCal = new Calibrator({ store: () => S.settings.probe, label: 'Probe', hand: () => 'LEFT',
  rawGrip: () => trustedGrip('left'), tipWorld: v => probe.tipWorld(v), dirWorld: v => probe.dirWorld(v),
  haptic: (k, ms) => xr.pulse('left', k, ms), onChange: () => {} });
const scopeTipRaw = () => { const g = trustedGrip(); return g ? rod.tipLocal(new THREE.Vector3()).applyQuaternion(g.quaternion).add(g.position) : null; };
// probe shaft direction without a tube: two touches on the probe shaft with the scope tip (right trigger)
const shaft = new ShaftCal({ scopeTip: scopeTipRaw, probeGrip: () => trustedGrip('left'), haptic: (k, ms) => xr.pulse('right', k, ms), onChange: () => {} });
const probeLive = () => S.settings.probe.on && probeMount.visible && !probeTrack.frozen;
const box = new BoxMode({ scene, rod, probe, rodMount, probeMount,
  scopeTip: scopeTipRaw,
  scopeLine: () => {                             // swing calibration: raw rod line (handle a, direction d, length L)
    const g = trustedGrip(); if (!g) return null;
    rod.apply();
    const a = rod.aim.position.clone().applyQuaternion(g.quaternion).add(g.position);
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(rod.aim.quaternion).applyQuaternion(g.quaternion).normalize();
    return { a: a.toArray(), d: d.toArray(), L: rod.lenM };
  },
  headPos: () => camera.getWorldPosition(new THREE.Vector3()).toArray(),
  tibia: () => knee.leg(),                       // v4.5: the leg holder holds the tibial shaft (not the plateau)
  // v4.0 leg holder: the knee's flexion now (animated) tilts the tibia (0° = flat, patella up); figure-of-4 turns it medial side up.
  // Before the positions work the knee is drawn as scanned (MRI, nearly straight), so it lies flat.
  poseNow: () => (kneePose.canPose() && kneePose.cur ? kneePose.cur : { flex: knee.man ? knee.man.numbers.mriFlexionDeg : 0, turn: 0 }),
  poseId: () => (kneePose.canPose() ? S.settings.box.pose.id : 'flex90'),   // which hole pair the knee lies on
  portalsNow: () => knee.portalsNow(),          // v4.2: portal points in the pose now (they follow the patellar tendon)
  // contact stop: the knee's surfaces in its own frame (bone + cartilage + patella; menisci; which tissue), or null
  // knee-tears step 2A: men = the menisci WITH the tear (a torn part stops the probe where it is now, not where it was)
  kneeSDF: () => (contact.notReady() ? null : zoomSDF({ toScan: kneeToScan, hard: contact.hardDist, men: (x, y, z) => parts.menTouch(x, y, z), tissue: p => contact.tissue(p),
    inJoint: p => parts.inCavity(p), outside: p => parts.outsideJoint(p) })),   // v4.2 "Probe to joint" (js/boxmode.js _passFront)
  freeStop: () => pull.out,                      // knee-tears pull-out: out of the box an instrument in no hole stops on the knee too
  frozen: role => (role === 'left' ? probeTrack : rodTrack).frozen,
  probeBuzz: () => leftRod() === 'probe',        // knee-tears repair R4 / R5: only the probe buzzes on the meniscus (needles: their own buzz)
  oiWindows: () => oiwin.room(),                 // knee-tears repair R5: the foam windows (room) for the OI needle
  pulse: (role, k, ms) => xr.pulse(role, k, ms), changed: () => {} });

// ---------- phase 2: scope, contact, knee positions ----------
const parts = new KneeParts(knee);              // this knee with the interface the copied files expect
// knee-tears step 2A: the meniscal tear shown now (Tear page). It replaces a meniscus mesh (room + scope copy), moves the torn
// part on top of the meniscus slide (knee.menHook), and gives the probe the torn menisci (parts.menTouch).
const tear = new Tear({ knee, parts, onFlip: () => { if (S.settings.contact.buzz) xr.pulse('left', 0.55, 45); },   // handle / flap past half way: one pulse
  onReset: () => repair.clear('Reset tear: stitches removed.'), onChange: () => repair.sync() });
parts.tear = tear;
// knee-tears repair R1: needle passes, stitches and ties on the active tear (Repair page); sutures in the room + scope picture
// knee-tears repair R2: skin over the room knee (never in the scope picture); bends with the knee (parts.setPose)
const skin = new Skin();
scene.add(skin.group);
parts.skin = skin;
// knee-tears repair R3: danger structures (approximate), posterior incision, spoon, assistant view (Repair page)
const danger = new Danger();
scene.add(danger.group);
parts.danger = danger;
const repair = new Repair({ knee, parts, tear, skin, danger });
// knee-tears repair R4: the inside-out cannula (left rod mode) and its needle (left trigger / grip), drawn in room + scope picture
const io = new InsideOut({ repair, hard: p => (knee.sdf && knee.place ? scope.hardDist(p[0], p[1], p[2]) : 1) });   // knee-frame point [x, y, z]
scene.add(io.group);
// knee-tears repair R5: outside-in: the foam windows of the box (calibration + outlines), the OI needle / grasper sequence
const leftRod = () => (S.settings.repair && S.settings.repair.rod) || 'probe';
const oiwin = new OIWindows({ box, scopeTip: () => scopeTipRaw(), pulse: (k, ms) => xr.pulse('right', k, ms), changed: () => {} });
scene.add(oiwin.group);
const oi = new OutsideIn({ repair, skin, hard: p => (knee.sdf && knee.place ? scope.hardDist(p[0], p[1], p[2]) : 1) });
scene.add(oi.group);
const toKnee = v => v.clone().applyMatrix4(kneeToScan).toArray();
/** repair R5: the OI needle in a window: its drawn tip and the window crossing (knee frame), or null. */
const oiNeedle = () => {
  if (leftRod() !== 'oi' || !knee.place || !probeLive() || box.cur.probe.id !== 'oi' || !box.oiHole) return null;
  return { tip: toKnee(probe.pointsWorld().tip), entry: toKnee(new THREE.Vector3(...box.oiHole.p)), win: box.oiHole.win, winName: WIN_NAME[box.oiHole.win] + ' window' };
};
/** repair R5: the grasper: tip (knee frame), in a box hole (a portal) + that hole's point, or null. */
const oiGrasper = () => {
  if (leftRod() !== 'grasp' || !knee.place || !probeLive()) return null;
  const id = box.cur.probe.id, h = id && id !== 'oi' && box.frame ? box.frame.holes[id] : null;
  return { tip: toKnee(probe.pointsWorld().tip), inHole: !!h, portal: h ? toKnee(new THREE.Vector3(...h.p)) : null };
};
/** repair R4: the drawn IO cannula's tip and needle direction (knee frame), or null (not the cannula / not in the joint). */
const ioCannula = () => (io.on && knee.place && probeLive() && !box.probeFront
  ? { tip: probe.pointsWorld().tip.applyMatrix4(kneeToScan).toArray(), e: probe.exitWorld().transformDirection(kneeToScan).toArray() } : null);
knee.menHook = (key, arr) => tear.onSlid(key, arr);
const scope = new Scope({ renderer, scene, rod });   // camera + light at the rod tip, picture on the OR monitor
danger.attachTo(scope.monitor);                  // repair R3: the assistant view sits beside the scope picture
scope.onTouch = () => {};                       // knee-tears: no buzz when the lens is held off bone (meniscus only)
const noBuzz = () => {};                        // knee-tears: haptics only for probe-on-meniscus (js/contact.js, js/boxmode.js)
const kneeToScan = new THREE.Matrix4();         // room -> knee frame (inverse of the placement), set every frame
// knee-tears pull-out: the knee out of the box may be zoomed (×z). The box stop (js/boxmode.js) works in room metres (rod
// depths, probe radius), so it gets the knee frame × z and distances × z (as if the knee were built z times bigger).
const pull = new PullOut({ camera });
scene.add(pull.group);
const kneeToZoom = new THREE.Matrix4();
function zoomSDF(k) {
  const z = pull.zoom();
  if (Math.abs(z - 1) < 1e-6) return k;
  const iz = 1 / z, sc = p => [p[0] * iz, p[1] * iz, p[2] * iz];
  kneeToZoom.makeScale(z, z, z).multiply(kneeToScan);
  return { toScan: kneeToZoom, hard: (x, y, w) => z * k.hard(x * iz, y * iz, w * iz), men: (x, y, w) => z * k.men(x * iz, y * iz, w * iz),
    tissue: p => k.tissue(sc(p)), inJoint: p => k.inJoint(sc(p)), outside: p => k.outside(sc(p)) };
}
const contact = new Contact({ parts, hardDist: (x, y, z) => scope.hardDist(x, y, z), toScan: () => (knee.place ? kneeToScan : null),
  probe, probeOK: () => probeLive() && !box.probeFront, rod, scopeOK: () => rodMount.visible && !rodTrack.frozen,
  haptic: (role, k, ms) => { if (role === 'left' && leftRod() !== 'probe') return; xr.pulse(role, k, ms); } });   // repair R5: OI needle / grasper too   // repair R4: cannula: no buzz   // v4.2: no scuffs on the way in
// knee-tears: how far the probe presses into the meniscus now (mm, box contact stop), for the 'moves the meniscus' buzz
contact.menPressMM = () => { const st = box.cur.probe.stop; return st && st.tissue === 'meniscus' ? st.push * 1000 : 0; };
contact.tearMoveMMs = () => tear.speedMMs;      // knee-tears step 2A: ...and while it moves a torn part
/** knee-tears step 2A: the REAL probe tip (hand, before the contact stop slides the drawn probe back), knee frame, or null. */
const realProbeTip = () => (knee.place && probeLive() && !box.probeFront && leftRod() === 'probe' ? probe.pointsWorld().tip.applyMatrix4(kneeToScan).toArray() : null);
scope.probePoints = () => (probeLive() && S.settings.probe.inScope ? probe.pointsWorld() : null);   // the hook in the picture, pushes tissue
// phase 3: triangulation drill (probe tip in the picture, 5 targets) and the timed diagnostic tour (9 stops)
const tri = new Triangulation({ parts, scope, probe, rod, contact, probeOK: probeLive, scopeOK: () => rodMount.visible && !rodTrack.frozen,
  toScan: () => (knee.place ? kneeToScan : null), haptic: noBuzz });
const tour = new Tour({ parts, scope, haptic: noBuzz, scuffs: () => contact.total() });
const kneePose = new KneePose(parts);
/** Build the position model once (SDF loaded), with the real femoral shaft axis (js/posefit.js useShaft). */
function poseModel() {
  if (kneePose.model || kneePose.err || !kneePose.canPose()) return;
  const m = kneePose.build(), n = knee.man.numbers;
  if (!m) return;
  useShaft(m, shaftDir(knee.man.tibia, n.mriFlexionDeg, n.femurCoronalDeg));
  m.motion = knee.motion;                        // phase 2b: motion table (oks003 robot motion fitted to oks008: tools/parts/motion008.mjs), or null
  m.tibDistCart = (x, y, z) => knee.sdf.fields.tibia.dist(x, y, z);   // compartment gaps: cartilage to cartilage
  useTable(!!knee.motion);
  kneePose.cur = null;                           // solve again with the table
}
/** Probe-hand thumbstick (LEFT unless the hands are swapped). UP / DOWN = flexion 0–90° (Flexion position, knee-tears: or the
 *  PM horn position's own flexion; 45°/s at full
 *  tilt). LEFT / RIGHT = turn the probe hook about its shaft (180°/s; right = clockwise seen from the handle), as when the
 *  probe is twirled in the fingers. The stronger direction wins. Saved when let go. */
let stickFlex = false, stickHook = false;
function probeStick(dt) {
  const s = xr.left && xr.left.source, gp = s && s.gamepad, ax = gp && gp.axes.length > 3 ? gp.axes : null;
  const x = ax ? ax[2] || 0 : 0, y = ax ? ax[3] || 0 : 0, pr = S.settings.probe;
  if (Math.abs(x) > 0.3 && Math.abs(x) > Math.abs(y) && pr.on) {
    pr.hookDeg = (((pr.hookDeg + x * 180 * dt) % 360) + 360) % 360; stickHook = true;
    return;
  }
  if (stickHook) { stickHook = false; pr.hookDeg = Math.round(pr.hookDeg) % 360; S.changed(); }
  const pc = S.settings.box.pose, m = kneePose.model;
  if (Math.abs(y) > 0.2 && m && kneePose.canPose()) {
    const key = pc.id === 'pmh' ? 'pmFlexDeg' : 'flexDeg';   // knee-tears: in the PM horn position the stick sets ITS flexion
    if (key === 'flexDeg' && pc.id !== 'flex90') { kneePose.set('flex90'); return; }
    if (kneePose.moving()) return;
    pc[key] = Math.min(90, Math.max(0, (Number.isFinite(pc[key]) ? pc[key] : 10) - y * 45 * dt));   // stick up (y < 0) = more flexion
    const prm = poseParams(pc.id, pc, m.restFlex);
    kneePose.cur = prm; kneePose.solve(prm, true); stickFlex = true;   // straight there (no 1 s animation)
  } else if (stickFlex) { stickFlex = false; if (kneePose.cur) kneePose.solve(kneePose.cur, false); S.changed(); }
}

// ---------- panel ----------
const debug = new Debug($('debug'));
const tipText = () => {
  if (!rodMount.visible) return 'Rod tip: not tracked';
  const d = knee.hardDist(rod.tipWorld(new THREE.Vector3()).toArray());
  return d === null ? 'Rod tip: knee not placed yet' : d >= 0 ? `Rod tip to bone / cartilage: ${(d * 1000).toFixed(1)} mm` : `Rod tip INSIDE bone by ${(-d * 1000).toFixed(1)} mm`;
};
// knee-tears fine-tune (Rod / Probe page "Fine-tune"): grab with the other hand's trigger, or step with buttons / sticks
const ft = new FineTune({ S, xr, camera, rod, mounts: { scope: rodMount, probe: probeMount }, onChange: () => refreshPage() });
const tuneOn = () => menu.tab() === 'tune' && menu.panel.mesh.visible;
const menu = createMenu({ S, calib, box, knee, tipText, ft, exitMR: () => xr.exit(), debugLines: () => debug.text().slice(0, 3), scope, kneePose, contact,
  probeCal, shaft, tri, tour, parts, tear, repair, skin, danger, io, oi, oiwin, swapHands: () => swapHandsNow(),
  monitorHere: () => monitorHere(), monitorText: () => monitorText(), applyScope: () => { scope.applySettings(); S.changed(); },
  setSide: () => { S.settings.box.side = 'right'; S.changed(); refreshPage(); },   // knee-tears: right knee only (no mirroring)
  cycleLook: () => { const L = ['solid', 'see', 'off']; S.settings.kneeLook = L[(L.indexOf(S.settings.kneeLook) + 1) % 3]; S.changed(); } });
menu.panel.mesh.visible = false;
scene.add(menu.panel.mesh);
xr.onXButton = () => placeInFront(menu.panel.mesh, 0.55, 0.28, 0.12);
// right trigger / A act on the page shown: Rod (calibration), Box, Probe (shaft touches) (knee-tears: no Drill / Tour pages)
xr.onRightTrigger = () => {
  const tab = menu.tab();
  if (tab === 'rod') calib.trigger(); else if (tab === 'box') box.trigger();
  else if (tab === 'oi') oiwin.trigger();        // knee-tears repair R5: window corner touches
  else if (tab === 'probe') { if (shaft.active()) shaft.trigger(); }
};
xr.onAButton = () => {
  const tab = menu.tab();
  if (tab === 'rod') calib.next(); else if (tab === 'box') box.aButton();
  else if (tab === 'oi') oiwin.cancel();         // knee-tears repair R5
  else if (tab === 'probe') { if (shaft.active()) shaft.cancel(); else probeCal.next(); }
};
xr.onLeftTrigger = () => { if (menu.tab() === 'probe' && !shaft.active()) probeCal.trigger(); };   // probe calibration steps
xr.onLeftStick = () => { if (!tuneOn()) kneePose.next(); };   // next knee position (knee-tears: no buzz; fine-tune page: next arrow / ring)
xr.onYButton = () => { if (!tuneOn()) io.cycleRod(); };   // knee-tears repair R4 / R5: short Y press = next left rod (probe, IO cannula, OI needle, grasper); fine-tune page: next arrow / ring
// knee-tears pull-out: either grip with its laser on the knee handle, or with the controller on it (handle move), takes the knee (left: not while the probe is in a hole or
// an inside-out needle is out: there the grip is the probe grip / the needle pull-back)
xr.getTargets = () => pull.targets();
xr.getGrabbables = () => (scope.monitor.visible ? scope.grabMeshes : []);   // knee-tears: laser shows on the monitor (grip = move it)
// knee-tears (owner request 20 Dec 2026): either grip with its laser on the panel or the monitor moves it (see grabScreen)
xr.onSqueeze = (hand, down, s) => {
  if (!down && grab && grab.s === s) { endGrab(); return true; }
  if (down && grab) return false;                 // one thing held at a time
  if (down && tuneOn()) return false;             // knee-tears fine-tune: a grip = coarse steps
  if (down && grabScreen(hand, s)) return true;
  if (down && hand === 'left' && (box.cur.probe.id || io.n.locked)) return false;
  return pull.squeeze(hand, down, s);
};

// ---------- the OR monitor: saved in the box frame (comes back with the box), else in the room ----------
const monitor = scope.monitor;
let grab = null;   // a controller holding the monitor or the menu panel: { s, obj, off: its position in the controller frame }
const boxMatrix = () => { const f = box.frame; return f && new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.x), new THREE.Vector3(...f.y), new THREE.Vector3(...f.z)).setPosition(...f.origin); };
function saveMonitor() {
  const m = S.settings.scope.monitor, B = boxMatrix();
  monitor.updateMatrixWorld();
  let M = monitor.matrixWorld.clone();
  m.rel = B ? 'box' : 'room';
  if (B) M = B.invert().multiply(M);
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  M.decompose(p, q, new THREE.Vector3());
  m.p = p.toArray().map(x => +x.toFixed(5)); m.q = q.toArray().map(x => +x.toFixed(6)); m.has = true;
  S.changed();
}
/** Put the monitor at its saved place. False if there is none (or it needs the box, not there yet). */
function loadMonitor() {
  const m = S.settings.scope.monitor, B = boxMatrix();
  if (!m.has || (m.rel !== 'room' && !B)) return false;
  const M = new THREE.Matrix4().compose(new THREE.Vector3(...m.p), new THREE.Quaternion(...m.q).normalize(), new THREE.Vector3(1, 1, 1));
  if (m.rel !== 'room') M.premultiply(B);
  M.decompose(monitor.position, monitor.quaternion, new THREE.Vector3());   // the size (scale) stays
  return true;
}
function monitorHere() { placeInFront(monitor, 1.0, -0.25, 0); saveMonitor(); }
function monitorText() {
  const m = S.settings.scope.monitor;
  if (!m.has) return 'Monitor: not saved (shows in front of you). Grip on it = move.';
  return m.rel === 'room' ? 'Monitor: saved in the room. Grip on it = move.' : 'Monitor: saved next to the box. Grip on it = move.';
}
// knee-tears (owner request 20 Dec 2026): EITHER grip with that hand's laser on the menu panel or the OR monitor grabs it (the
// nearer one if the laser crosses both); it follows the controller, upright, facing me; let go: the monitor is saved (the
// panel is not: X still brings it in front). The knee handle (pull-out) wins when the laser hits it first. Not with the
// left hand while its grip is a tool grip: probe in a hole, inside-out needle out, outside-in needle / grasper.
function grabScreen(hand, s) {
  if (hand === 'left' && (box.cur.probe.id || io.n.locked || oi.on)) return false;
  if (s.aim || pull.holding) return false;        // laser on the pull-out handle / knee held: that grip is the pull-out's (zoom)
  xr.raycaster.setFromXRController(s.ctrl);
  const hits = [];
  if (menu.panel.mesh.visible) { const h = xr.raycaster.intersectObject(menu.panel.mesh, false)[0]; if (h) hits.push({ d: h.distance, obj: menu.panel.mesh }); }
  if (monitor.visible) { const h = xr.raycaster.intersectObjects(scope.grabMeshes, false)[0]; if (h) hits.push({ d: h.distance, obj: monitor }); }
  if (!hits.length) return false;
  hits.sort((x, y) => x.d - y.d);
  s.ctrl.updateMatrixWorld();
  const obj = hits[0].obj;
  grab = { s, obj, off: s.ctrl.worldToLocal(obj.position.clone()) };   // knee-tears: no buzz
  return true;
}
function endGrab() {
  const g = grab; grab = null;
  if (g && g.obj === monitor) saveMonitor();
}
/** While held: the monitor / panel moves with the controller, stays upright and faces me. */
function dragGrab() {
  if (!grab.s.source || !grab.obj.visible) { endGrab(); return; }
  const p = grab.s.ctrl.localToWorld(grab.off.clone()), head = camera.getWorldPosition(new THREE.Vector3());
  grab.obj.position.copy(p);
  grab.obj.lookAt(head.x, p.y, head.z);
}
/** Warnings and live numbers for the monitor corners. */
function updateScopeInfo() {
  scope.rodLost = !rodMount.visible || rodTrack.frozen;
  scope.lostText = rodTrack.frozen ? 'Scope tracking lost' : '';
  const c = calib.store();
  scope.warn = !(c.hasTip && c.hasAxis) ? ['Rod not', 'calibrated'] : !box.frame ? ['Box not', 'calibrated'] : !knee.place ? ['Knee not', 'placed'] : [];
  scope.contactLines = [...contact.monitorLines(), ...box.monitorLines()];   // scope sheath scuffs; pushing + cartilage hits
  if (contact.flash) scope.warn.unshift(contact.flash);
  if (box.flash) scope.warn.unshift(box.flash);
  scope.warn.push(...box.portalWarn());   // the rod is in a hole that is not a portal in this position
  scope.warn.push(...io.monitorWarn());   // knee-tears repair R4: needle on a danger structure / on bone, cannula moved
  scope.warn.push(...oi.monitorWarn());   // knee-tears repair R5: OI needle on a danger structure
  scope.drawInfo();
}

/** Put an object in front of the headset (metres: forward, to the left, down), upright and facing me. */
function placeInFront(obj, fwd, left, down) {
  const p = camera.getWorldPosition(new THREE.Vector3()), f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
  f.y = 0; f.normalize();
  const l = new THREE.Vector3(0, 1, 0).cross(f);
  obj.position.copy(p).addScaledVector(f, fwd).addScaledVector(l, left); obj.position.y -= down;
  obj.lookAt(p.x, obj.position.y, p.z);
}

// ---------- web page ----------
function refreshPage() {
  const side = S.settings.box.side === 'left' ? 'left' : 'right', m = knee.man;
  $('btnSide').textContent = `Knee side: ${side.toUpperCase()} (oks008 is a right knee; no mirroring)`;
  $('btnSize').textContent = `Knee size: ${sizeWord()} (tap to change)`;
  if (m) {
    const n = m.numbers;
    const k = KS.s, r = x => (x * k).toFixed(0);
    $('numbers').textContent = `${sizeText()}. Knee drawn: condyle width ${r(n.condyleWidthMM)} mm · plateau ${r(n.plateauWidthMM)} × ${r(n.plateauDepthMM)} mm ` +
      `(width × depth) · AL–AM ${r(n.alAmMM)} mm: cut your AL and AM holes this far apart. True oks008: condyles ${n.condyleWidthMM} mm, AL–AM ${n.alAmMM} mm.`;
  }
  if (!renderer.xr.isPresenting) showDesk();
}
function showDesk() {
  const pl = deskPlace();
  knee.apply(knee.man ? pl : null, 'solid');
  knee.hideInside(skin.apply(knee));              // knee-tears repair R2: skin shown = the knee inside is not drawn
  danger.apply(knee); danger.update(skin, repair); // repair R3
  const p = knee.portalsMM();
  portalMarks.visible = !!p;
  if (p) ['al', 'am'].forEach((k, i) => portalMarks.children[i].position.set(pl.R[0] * p[k][0] / 1000, p[k][1] / 1000, p[k][2] / 1000));
}
$('btnSide').onclick = () => { S.settings.box.side = 'right'; S.changed(); refreshPage(); };   // knee-tears: right knee only
// v4.3 knee size: true (average woman, AL–AM 45 mm) <-> average man (×1.12); the page reloads with the new size
$('btnSize').onclick = () => { S.settings.box.kneeSize = nextSize(); S.save(); location.reload(); };
$('btnExport').onclick = () => S.exportJSON();
$('btnImport').onclick = () => $('fileImport').click();
$('fileImport').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try { await S.importJSON(f); S.settings.box.on = true; xr.setSwap(S.settings.hands.swap); calib.reset(); probeCal.reset(); refreshPage(); status('Settings imported.'); } catch (err) { status('Import failed: ' + err.message); }
  e.target.value = '';
};
$('btnExit').onclick = () => xr.exit();
$('version').textContent = `v${APP_VERSION}`;
S.onChange(() => { xr.showModels(S.settings.showControllers); xr.setSwap(S.settings.hands.swap); });

/**
 * Probe page "Probe hand": scope <-> probe between the two controllers; rods and controllers stay where they are
 * (copied from Kn33-arthos). Each controller keeps its own rod calibration (js/hands.js); the box calibration stays.
 */
function swapHandsNow() {
  if (shaft.active()) shaft.cancel();
  const how = swapHands(S.settings);
  S.changed();                                   // xr.setSwap -> roles follow; rod / probe redraw with their calibrations
  calib.reset(); probeCal.reset();
  const sw = S.settings.hands.swap;
  status(`Scope = ${sw ? 'LEFT' : 'RIGHT'} controller, probe = ${sw ? 'RIGHT' : 'LEFT'} controller. ` +
    (how === 'restored' ? 'Each controller\'s own calibration is back.'
      : 'First swap: each rod kept its tip and direction. Calibrate both once (Rod page, Probe page) for best accuracy.'));
  return how;
}

/** The size after the one in the settings (Knee page / web page button). */
const nextSize = () => SIZES[(SIZES.indexOf(S.settings.box.kneeSize) + 1) % SIZES.length];
/** Does the knee need another size than the one loaded (size setting changed on the Knee page)? */
const sizeChanged = () => S.settings.box.kneeSize !== KS.mode;

knee.load(status, { size: S.settings.box.kneeSize }).then(man => {
  S.settings.box.portals = { al: [...man.portalsMM.al], am: [...man.portalsMM.am] };   // the true knee's portals (not a setting)
  parts.build();                                 // the scope's wet copy of the knee
  skin.load().then(ok => { if (ok && !renderer.xr.isPresenting) showDesk(); }).catch(err => console.warn('skin not loaded', err))   // repair R2
    .then(() => danger.load()).then(ok => { if (ok && !renderer.xr.isPresenting) showDesk(); }).catch(err => console.warn('danger structures not loaded', err));   // repair R3
  parts.loadSoft().then(ok => { if (ok) { tri.prepare(); if (kneePose.cur) kneePose.solve(kneePose.cur, false); } })   // phase 3 soft tissue
    .catch(err => console.warn('soft tissue not loaded', err));
  scope.setKnee({ meshes: [], group: knee.group, model: knee.group });   // follows the drawn knee (box placement, mirror)
  scope.setParts(parts);
  scope.prewarm().catch(err => console.warn('scope prewarm', err));      // compile its shaders before MR
  const ts = S.settings.tear;                    // knee-tears step 2A: the tear chosen last time
  if (ts && ts.type !== 'none') tear.select(ts.type, ts.men, ts.loc);
  refreshPage();
  const seeded = S.info.seeded ? ' Calibrations copied from Kn33-box (check them).' : '';   // knee-tears: first start
  knee.sdfPromise.then(s => status(s ? 'Ready. Put on the headset and press Enter MR.' + seeded : 'Knee loaded (distance fields failed: tip distance off).'));
  $('loading').hidden = true;
}).catch(e => { console.error(e); status('Could not load the knee: ' + e.message); });

arSupported().then(ok => {
  const b = $('btnEnter');
  b.disabled = !ok;
  if (!ok) { status('Enter MR needs the Meta Quest Browser (https). Here you can only look at the knee.'); return; }
  b.onclick = async () => { try { await xr.enter(); } catch (err) { console.error(err); status('Could not start MR: ' + err.message); } };
});

// ---------- MR session ----------
let placeFrames = 0, saved = null;
renderer.xr.addEventListener('sessionstart', () => {
  saved = { pos: camera.position.clone(), quat: camera.quaternion.clone() };
  scene.background = null;                       // passthrough: the real room shows behind
  controls.enabled = false;
  box.sessionStart(renderer.xr.getSession());    // the saved box comes back by its Quest anchor
  rodTrack.reset(); probeTrack.reset();
  debug.lines.delete('mode');
  portalMarks.visible = false;
  knee.apply(null);
  menu.panel.mesh.visible = true;
  monitor.visible = true; grab = null;
  pull.reset();                                  // knee-tears pull-out: every MR session starts with the knee in the box
  menu.setTab(calib.store().hasTip && calib.store().hasAxis ? 'box' : 'rod');
  placeFrames = 10;                              // wait until the headset pose is known, then place the panel
  xr.showModels(S.settings.showControllers);
  $('btnEnter').hidden = true; $('btnExit').hidden = false;
});
renderer.xr.addEventListener('sessionend', () => {
  scene.background = BG;
  menu.panel.mesh.visible = false;
  monitor.visible = false; grab = null;
  pull.reset(); pull.group.visible = false; parts.setAway(null);   // knee-tears pull-out
  rodMount.visible = false; probeMount.visible = false;
  if (calib.isRecording()) calib.stop();
  if (probeCal.isRecording()) probeCal.stop();
  box.sessionEnd();
  if (saved) { camera.position.copy(saved.pos); camera.quaternion.copy(saved.quat); }
  controls.enabled = true;
  refreshPage();
  $('btnEnter').hidden = false; $('btnExit').hidden = true;
  if (sizeChanged()) { S.save(); status('Knee size changed: loading the knee again…'); setTimeout(() => location.reload(), 300); }   // v4.2
});

// ---------- frame loop ----------
const clock = new THREE.Clock(), tmp = new THREE.Vector3(), tmpL = new THREE.Vector3();
renderer.setAnimationLoop(time => {
  const dt = Math.min(clock.getDelta(), 0.1), t = time / 1000;
  if (renderer.xr.isPresenting) {
    xr.update();                                 // buttons, laser to the panel
    rod.apply();
    rodTrack.update(xr.right, { emulated: false, tipLocal: rod.tipLocal(tmp), filter: S.settings.filter, guard: S.settings.track.guard, show: true, dt, t });
    probe.apply();                               // phase 3: the probe hook follows the LEFT grip (own smoothing + guard)
    probeTrack.update(xr.left, { emulated: false, tipLocal: probe.tipLocal(tmpL), filter: S.settings.probeFilter, guard: S.settings.track.guard, show: S.settings.probe.on, dt, t });
    probe.setLost(probeTrack.frozen);
    xr.leftLaserAlways = !S.settings.probe.on;   // probe in the left hand: its laser shows only on a panel
    box.update(t);                               // calibration samples + fulcrum lock (rod forced through its hole)
    rod.setLost(rodTrack.frozen);
    if (!tuneOn() && scope.turnPost(xr.rightStickX, dt)) S.changed();   // right thumbstick X = light post (saved when let go; not while fine-tuning)
    calib.update(t);                             // records the raw grip while a rod calibration step runs
    probeCal.update(t); shaft.update();          // probe calibration steps, shaft touches
    box.updateAnchor(renderer.xr.getFrame(), renderer.xr.getReferenceSpace());
    poseModel();
    if (!tuneOn()) probeStick(dt);               // probe-hand stick: up / down = flexion, left / right = turn the hook
    ft.update(dt, tuneOn());                     // knee-tears fine-tune: grab (other hand's trigger) / thumbstick steps, bright copy
    kneePose.update(t);                          // knee position (femur + patella), animated ~1 s
    // knee in the box (null until the box is calibrated); knee-tears pull-out: or out of it, held / floating / zoomed
    knee.apply(pull.update(dt, box.kneeT(), box.frame ? box.frame.holes.al.p : null, xr.controllers, knee.femMat ? knee.femMat.elements : null), S.settings.kneeLook);   // handle move: handle on the femoral shaft
    parts.setAway(pull.away());                   // tibia part out: the femur side stays in the box (room + scope copy)
    knee.hideInside(skin.apply(knee));            // knee-tears repair R2: skin over the knee (shown: the inside is not drawn)
    danger.apply(knee); danger.update(skin, repair);   // repair R3: incision, spoon, structures
    if (knee.place) kneeToScan.copy(knee.group.matrix).invert();
    tear.update(dt, realProbeTip());             // knee-tears step 2A: the real probe tip takes / moves / lets go of a torn part
    repair.update();                             // knee-tears repair R1: sutures follow the meniscus / torn part
    box.afterKnee(dt);                           // contact stop: the drawn rod slides back to the surface; then the overlay
    rod.setSlide(box.cur.scope.back); probe.setSlide(box.cur.probe.back);   // v4.3: ...but is still drawn from the controller
    // knee-tears repair R4: the IO needle (left trigger = advance, grip = pull back; not on the Probe page: calibration)
    io.update(dt, { cannula: ioCannula(), trig: xr.leftTriggerHeld && !['probe', 'tune'].includes(menu.tab()), grip: xr.leftGripHeld && !pull.heldBy('left') && !(grab && grab.s.hand === 'left') && menu.tab() !== 'tune', place: knee.place ? knee.group.matrix : null });
    if (io.buzz && S.settings.contact.buzz) xr.pulse('left', io.buzz[0], io.buzz[1]);   // needle tip in the meniscus, moving
    // knee-tears repair R5: outside-in (OI needle in a window / grasper in a portal; left trigger = grasper jaws)
    oiwin.update(t); oiwin.draw(menu.tab() === 'oi' || leftRod() === 'oi');
    const oiTrig = xr.leftTriggerHeld && !['probe', 'tune'].includes(menu.tab());   // knee-tears fine-tune: left trigger = grab there
    probe.setJaws(leftRod() === 'grasp' && oiTrig);
    oi.update(dt, { needle: oiNeedle(), grasper: oiGrasper(), trig: oiTrig, place: knee.place ? knee.group.matrix : null });
    if (oi.buzz && S.settings.contact.buzz) xr.pulse('left', oi.buzz[0], oi.buzz[1]);   // OI needle tip in the meniscus, moving
    scope.redEdge = box.redEdge();               // red edge of the scope picture while pushing
    if (placeFrames > 0 && --placeFrames === 0) {
      placeInFront(menu.panel.mesh, 0.55, 0.28, 0.12);
      if (!loadMonitor()) placeInFront(monitor, 1.0, -0.25, 0);
    }
    if (grab) dragGrab();
    if ((!grab || grab.obj !== monitor) && placeFrames === 0 && S.settings.scope.monitor.rel === 'box' && S.settings.scope.monitor.has) loadMonitor();   // follows the box
    scope.render(dt);                            // the arthroscope picture, before the headset view
    danger.renderAssist(renderer, scene, repair, monitor.visible);   // repair R3: the assistant view (every 2nd frame)
    contact.update(dt);                          // probe tip / hook / shaft and scope sheath on cartilage = scuff
    parts.showSoft();                            // soft tissue on / off (Knee page)
    scope.tourLines = [...io.monitorLines(), ...oi.monitorLines()];   // knee-tears: drill + tour removed (owner request 20 Dec 2026)
    if (debug.tick(dt)) {
      scope.setFps(debug.fps);                   // knee-tears: frame rate on the monitor (target: steady 72)
      debug.set('rod', rodMount.visible ? `Rod tip ${mm(rod.tipWorld(tmp))} · ${rodTrack.stateText()}` : `Rod: ${rodTrack.stateText()}`);
      debug.set('box', `${box.depthLine('scope')} · ${box.contactLine('scope')}`);
      debug.set('probe', S.settings.probe.on ? (probeMount.visible ? `Probe tip ${mm(probe.tipWorld(tmp))} · ${probeTrack.stateText()} · ${box.depthLine('probe')}` : `Probe: ${probeTrack.stateText()}`) : 'Probe: off');
      const sc = S.settings.scope, f1 = x => (x === null || !Number.isFinite(x) ? '—' : x.toFixed(1));
      debug.set('scope', `Scope ${sc.on ? 'on' : 'off'} ${sc.lensDeg}° post ${postClock(sc.postDeg)} · lens ${f1(scope.lensMM)} mm${scope.clamped ? ' TOUCHING' : ''}${scope.outside ? ' OUTSIDE' : ''}`);
      updateScopeInfo();
    }
    menu.panel.draw();
  } else if (debug.tick(dt)) { debug.set('mode', 'Desktop view (drag to turn the knee)'); debug.show(); }
  if (!renderer.xr.isPresenting) { repair.update(); io.update(dt, { place: knee.place ? knee.group.matrix : null }); oi.update(dt, { place: knee.place ? knee.group.matrix : null }); }   // repair R1 / R4 / R5: desktop view too
  renderer.render(scene, camera);
});

window.__app = { THREE, S, settings: S.settings, scene, camera, renderer, xr, rod, rodMount, rodTrack, calib, box, knee, menu, debug,
  parts, scope, monitor, contact, kneePose, kneeToScan, updateScopeInfo, APP_VERSION, probe, probeMount, probeTrack, probeCal, shaft, tri, tour,
  swapHandsNow, tear, repair, skin, danger, io, oi, oiwin, pull, ft };
