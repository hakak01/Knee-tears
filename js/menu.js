// Kn33-box headset panel: 8 pages (Rod, Box, Scope, Position, Knee, Probe, Drill, Tour) on one canvas panel (js/panel.js).
// knee-tears step 2A: + a Tear page (js/tear.js): tear type, meniscus, location, No tear, Reset tear.
// knee-tears step 2B: a third row of tear types on the Tear page (Flap, Horizontal, Complex); the rows below moved down.
// knee-tears PM horn: Position page has 5 position buttons and a row for the PM horn position (flexion, turn-out, pie-crust).
// knee-tears repair R1: + a Repair page after Tear (js/repair.js): stitches of the active tear, debug stitches, Tie, Remove
// last stitch, warnings. 10 tabs now (narrower).
// knee-tears pull-out: Knee page "Pull out: knee / tibia" (js/pull.js). knee-tears repair R2: Knee page: Knee look / Skin (shown, see-through, hidden) / Prepped + draped buttons, skin tone, skin
// note; the page's rows moved up to make room.
// knee-tears repair R3: Repair page: posterior incision (Medial / Lateral, back / up), spoon in / out, danger structures shown,
// assistant view; Knee page: the danger structures are approximate.
// knee-tears repair R4: + a "Needle" page, opened from the Repair page ("Inside-out" button; the Repair tab stays lit): left
// rod (Probe / IO cannula; OI needle and grasper in R5), cannula zone + curve, live needle text, Make stitch / Tie / Remove,
// warnings, knee position, spoon / incision.
// knee-tears repair R5: + an "Outside-in" page (Repair page "Outside-in" button; the Repair tab stays lit): left rod, the
// sequence (Feed suture / Feed loop / Pull loop / Tie over capsule), live needle text, Rodeo 2000 hints, the 4 foam windows
// (calibrate: 4 scope-tip corner touches, right trigger; A = cancel).
// knee-tears fine-tune (owner request 20 Dec 2026): + a "Fine-tune" page (js/finetune.js), opened from the Rod page (scope) or
// the Probe / Needle / Outside-in pages (left rod); the Rod or Probe tab stays lit. Hip style: pick an arrow (red / green /
// blue) or a ring (red / green) with − / + steps, step size, Undo, Reset, and the stick / grab hints.
// Buttons on a page call the app (main.js passes `a`). Right trigger / A act on the page shown (main.js); the LEFT trigger
// records the probe calibration on the Probe page.
import { Panel } from './panel.js';
import { COLORS, calibSummary } from './calibration.js';
import { postClock } from './scope.js';
import { POSE_IDS, POSE_SHORT, PM } from './posefit.js';
import { HIT_STEPS } from './boxmode.js';
import { probeSummary } from './probe.js';
import { DRILL, REACH_STEPS } from './tri.js';
import { STOPS } from './tour.js';
import { handWords } from './hands.js';
import { KS, SIZES, sizeWord } from './kneescale.js';
import { TEAR_NAME, MEN_NAME, LOCS, LOC_NAME } from './tear.js';
import { DEBUG_MM } from './repair.js';
import { STEPS as DSTEPS } from './dangermath.js';
import { SKIN_LOOKS, SKIN_LOOK_NAME, TONE_NAME } from './skin.js';
import { ROD_MODES, ROD_READY, ZONES, ZONE_IDS } from './insidemath.js';   // repair R4
import { WIN_IDS, WIN_NAME, hint, STEP_ROD } from './outsidemath.js';       // repair R5
import { MOVES, TURNS } from './finetunemath.js';                            // knee-tears fine-tune (hip style arrows)
import { MOVE_LABEL, TURN_LABEL } from './finetune.js';

const W = 600, H = 1020, PX_PER_M = 1800;  // 0.33 m × 0.57 m in the room
const T = (x, y, w, h, label, o = {}) => ({ type: 'label', x, y, w, h, label, ...o });
const B = (x, y, w, h, label, onPress, o = {}) => ({ type: 'button', x, y, w, h, label, onPress, size: 22, ...o });

/** a = { S, calib, box, knee, tipText(), exitMR(), setSide(s), cycleLook(), debugLines(), scope, kneePose, contact, monitorHere(), monitorText(),
 *  applyScope(), probeCal, shaft, tri, tour, parts, tear, repair, skin } */
const next = (list, x) => list[(list.indexOf(x) + 1) % list.length];   // next value of a button's list
export function createMenu(a) {
  const { S, calib, box } = a;
  let tab = 'box';
  // knee-tears step 2A: 9 tabs (+ Tear); repair R1: 10 tabs (+ Repair)
  const tabs = () => [['rod', 'Rod'], ['box', 'Box'], ['scope', 'Scope'], ['pose', 'Pos'], ['knee', 'Knee'], ['tear', 'Tear'], ['repair', 'Repair'], ['probe', 'Probe'],
    ['drill', 'Drill'], ['tour', 'Tour']].map(([id, name], i) => B(20 + i * 56, 16, 54, 52, name, () => setTab(id), { active: () => tab === id || (id === 'repair' && (tab === 'needle' || tab === 'oi')) || (tab === 'tune' && id === (a.ft.which === 'scope' ? 'rod' : 'probe')), size: 14 }));
  // v4.1 Exit MR on every page: press twice within 3 s (a stray press must not end the session)
  let exitT = 0;
  const exitSure = () => performance.now() - exitT < 3000;
  const common = () => [
    T(20, 884, 330, 40, 'X = panel here · hold B / Y = leave', { size: 18, color: '#8fb0b8' }),
    B(360, 878, 220, 50, () => (exitSure() ? 'Press again to exit' : 'Exit MR'), () => { if (exitSure()) { exitT = 0; a.exitMR(); } else exitT = performance.now(); },
      { size: 20, active: exitSure }),
    T(20, 936, 560, 70, () => a.debugLines().join('\n'), { size: 18, wrap: true, color: '#8fb0b8', lineHeight: 22 }),
  ];
  const cv = () => calib.view();
  const rod = [
    T(20, 84, 560, 40, () => cv().title, { size: 30, weight: 700, color: '#ffffff' }),
    T(20, 130, 560, 250, () => cv().text, { size: 23, wrap: true }),
    T(20, 385, 560, 34, () => cv().live, { size: 24, color: () => cv().liveColor }),
    T(20, 420, 560, 100, () => cv().result, { size: 23, wrap: true, color: () => cv().resultColor }),
    B(20, 530, 275, 60, () => cv().trig || '—', () => calib.trigger(), { disabled: () => !cv().trig }),
    B(305, 530, 275, 60, () => cv().a || '—', () => calib.next(), { disabled: () => !cv().a }),
    B(20, 600, 275, 54, 'Recalibrate', () => calib.recalibrate()),
    B(305, 600, 275, 54, 'Wander test', () => calib.wanderTest()),
    B(20, 664, 275, 54, () => `Smoothing: ${S.settings.filter.on ? 'ON' : 'off'}`, () => { S.settings.filter.on = !S.settings.filter.on; S.changed(); }),
    B(305, 664, 275, 54, () => `Controllers: ${S.settings.showControllers ? 'shown' : 'hidden'}`, () => { S.settings.showControllers = !S.settings.showControllers; S.changed(); }),
    T(20, 730, 560, 60, () => calibSummary(), { size: 20, wrap: true, color: COLORS.info }),
    B(20, 800, 560, 56, 'Fine-tune the scope on the real rod ▸', () => openTune('scope', 'rod'), { disabled: () => calib.isRecording(), size: 21 }),   // knee-tears fine-tune
  ];
  const bv = () => box.view();
  const boxPage = [
    T(20, 84, 560, 40, () => bv().title, { size: 30, weight: 700, color: '#ffffff' }),
    T(20, 128, 560, 128, () => bv().msg, { size: 22, wrap: true, color: '#ffe08a' }),
    T(20, 258, 560, 78, () => bv().dist, { size: 20, wrap: true, lineHeight: 25, color: () => (bv().warn ? COLORS.bad : COLORS.text) }),
    T(20, 338, 560, 30, () => bv().saved, { size: 19, color: '#8fb0b8' }),
    T(20, 366, 560, 30, () => bv().results, { size: 19, color: '#8fb0b8' }),
    B(20, 404, 275, 56, () => (box.step === 'idle' ? 'Calibrate box' : 'Cancel (A)'), () => (box.step === 'idle' ? box.startCalibrate() : box.cancel())),
    B(305, 404, 275, 56, 'Use saved box', () => box.useSaved(), { disabled: () => !box.saved.has }),
    B(20, 468, 180, 50, () => `Method: ${box.method === 'swing' ? 'SWING' : 'TOUCH'}`, () => box.toggleMethod(), { size: 21 }),
    B(210, 468, 180, 50, () => `Overlay: ${S.settings.box.overlay ? 'ON' : 'off'}`, () => { S.settings.box.overlay = !S.settings.box.overlay; S.changed(); }, { size: 21 }),
    // v4.5: 2 scope-tip touches on the outside of the front wall turn the box (and the knee) to the true wall
    B(400, 468, 180, 50, 'Touch wall', () => box.touchWall(), { disabled: () => !box.frame, size: 21 }),
    ...['al', 'am', 'low'].map((id, i) => B(20 + i * 190, 526, 180, 50, `Check ${id.toUpperCase()}`, () => box.retouch(id), { disabled: () => !box.frame })),
    // v4.4 optional holes: LOW-AM (below AM: left-knee figure-of-4), TOP then TOP-AM (extension / valgus from above)
    B(20, 584, 180, 50, 'Add LOW-AM', () => box.setHole('lam'), { disabled: () => !box.frame, size: 21 }),
    B(210, 584, 180, 50, 'Add TOP+TOP-AM', () => box.setHole('top'), { disabled: () => !box.frame, size: 19 }),
    B(400, 584, 180, 50, 'Forget extra', () => box.forgetExtras(), { disabled: () => !box.frame }),
    T(20, 646, 560, 110, () => bv().knee, { size: 21, wrap: true, color: () => (bv().kneeWarn ? COLORS.bad : COLORS.good) }),
    T(20, 760, 560, 30, () => box.depthLine('scope'), { size: 21 }),
    T(20, 792, 560, 30, () => a.tipText(), { size: 21, color: COLORS.info }),
  ];
  const n = () => (a.knee.man ? a.knee.man.numbers : null);
  const knee = [
    T(20, 84, 560, 40, 'Knee: Open Knee(s) oks008', { size: 30, weight: 700, color: '#ffffff' }),
    T(20, 126, 560, 30, 'RIGHT knee only (no mirroring), male, 40 y. True shape (MRI).', { size: 21 }),   // knee-tears: was a Left/Right button
    // knee-tears: one-line credit (CC BY 4.0 asks for it; CREDITS.md has the full text)
    T(20, 160, 560, 30, 'Credit: Open Knee(s) Development Team · doi:10.18735/b0zv-n395 · CC BY 4.0', { size: 17, color: '#8fb0b8' }),
    // knee-tears repair R2: the knee inside (bones…) / the skin over it / prepped + draped
    B(20, 196, 180, 56, () => `Knee ${{ solid: 'solid', see: 'see-thru', off: 'hidden' }[S.settings.kneeLook] || 'solid'}`, () => a.cycleLook(), { size: 20 }),
    B(210, 196, 180, 56, () => `Skin ${SKIN_LOOK_NAME[S.settings.skin.look]}`, () => { const k = S.settings.skin; k.look = next(SKIN_LOOKS, k.look); S.changed(); }, { size: 20 }),
    B(400, 196, 180, 56, () => `Prep + drape ${S.settings.skin.prep ? 'ON' : 'off'}`, () => { S.settings.skin.prep = !S.settings.skin.prep; S.changed(); }, { size: 19 }),
    // v4.3 knee size (js/kneescale.js): knee-tears: true (oks008) <-> average man (×0.95); loaded at the next page load (Exit MR)
    B(20, 260, 370, 50, () => {
      const m = S.settings.box.kneeSize, w = sizeWord(m);
      return m === KS.mode ? `Knee size: ${w} (×${KS.s.toFixed(2)})` : `Size: ${w} (Exit MR to load)`;   // pull-out: AL–AM is in the text below
    }, () => { const b = S.settings.box; b.kneeSize = SIZES[(SIZES.indexOf(b.kneeSize) + 1) % SIZES.length]; S.changed(); }, { size: 18 }),
    // knee-tears pull-out: what the handle over the knee pulls out (js/pull.js)
    B(400, 260, 180, 50, () => `Pull out: ${S.settings.pull.part === 'tibia' ? 'tibia' : 'knee'}`, () => {
      S.settings.pull.part = S.settings.pull.part === 'tibia' ? 'knee' : 'tibia'; S.changed(); }, { size: 19 }),
    T(20, 318, 560, 150, () => {
      const m = n(), p = a.knee.portalsNow() || a.knee.portalsMM(), k = KS.s, r = x => (x * k).toFixed(0), j = v => v.map(x => x.toFixed(0)).join(' / ');
      if (!m) return 'Loading the knee…';
      return `Drawn: condyle width ${r(m.condyleWidthMM)} mm, plateau ${r(m.plateauWidthMM)} × ${r(m.plateauDepthMM)} mm (true ${m.condyleWidthMM} mm, ${m.plateauWidthMM} × ${m.plateauDepthMM} mm)\n` +
        `AL–AM portals ${r(m.alAmMM)} mm apart (cut the box holes this far apart)\n` +
        `Portals now (follow the tendon): AL ${j(p.al)} · AM ${j(p.am)} mm (medial / up / front)`;
    }, { size: 19, wrap: true, lineHeight: 25 }),
    T(20, 470, 560, 96, () => bv().knee, { size: 19, wrap: true, color: () => (bv().kneeWarn ? COLORS.bad : COLORS.good) }),
    T(20, 570, 560, 30, () => a.tipText(), { size: 20, color: COLORS.info }),
    // knee-tears repair R2: skin tone + note (the skin is made up: no MRI skin here; room view only)
    T(20, 606, 370, 56, () => { const i = a.skin && a.skin.info; return !i ? 'Skin not loaded.' :
      `Skin: made-up (no MRI), ≥ ${i.smallestGapMM} mm over the knee; stab incisions at AL + AM. Room view only.`; }, { size: 16, wrap: true, color: '#8fb0b8', lineHeight: 19 }),
    B(400, 606, 180, 52, () => `Tone: ${TONE_NAME[S.settings.skin.tone] || 'medium'}`, () => { const k = S.settings.skin; k.tone = (k.tone + 1) % 3; S.changed(); }, { size: 20 }),
    // phase 3: soft tissue (scope picture only): synovium + pouch + fat pad, medial plica, ligamentum mucosum, fronds
    T(20, 668, 560, 30, 'Soft tissue (scope picture)', { size: 22, weight: 700, color: '#ffffff' }),
    B(20, 704, 180, 52, () => `Soft tissue: ${S.settings.soft.on ? 'ON' : 'off'}`, () => { S.settings.soft.on = !S.settings.soft.on; S.changed(); }),
    B(210, 704, 180, 52, () => `Push ${S.settings.soft.pushMM} mm`, () => { S.settings.soft.pushMM = next([2, 3, 4], S.settings.soft.pushMM); S.changed(); }),
    B(400, 704, 180, 52, () => `Spring ${S.settings.soft.springS} s`, () => { S.settings.soft.springS = next([0.3, 0.6, 1.2], S.settings.soft.springS); S.changed(); }),
    T(20, 762, 560, 68, () => { const i = a.parts.soft.info; return !i ? 'Soft tissue not loaded.' :
      `The scope pushes tissue ${S.settings.soft.pushMM} mm aside; it springs back. Lens in tissue = pink (fat pad: yellow) picture. ` +
      `Plica ${i.plica.lengthMM} mm long · ${i.parts.length} parts, ${(i.triangles / 1000).toFixed(0)}k triangles.`; }, { size: 17, wrap: true, color: '#8fb0b8', lineHeight: 22 }),
    // knee-tears repair R3 (SPEC): the danger structures are approximate
    T(20, 832, 560, 40, 'Nerves, vessels, muscles (Repair page) are APPROXIMATE: placed from cadaver studies; Open Knee(s) has none.',
      { size: 15, wrap: true, color: '#ffb070', lineHeight: 19 }),
  ];
  // ---- Scope: lens, light post, picture, monitor; contact stop ----
  const sc = () => S.settings.scope, bc = () => S.settings.box.contact, set = f => () => { f(); a.applyScope(); };
  const onOff = x => (x ? 'ON' : 'off');
  const scopePage = [
    T(20, 84, 560, 40, 'Scope + contact stop', { size: 30, weight: 700, color: '#ffffff' }),
    T(20, 126, 560, 56, 'Right thumbstick left / right = turn the light post. Left grip with the laser on the monitor = move it.', { size: 20, wrap: true, color: '#8fb0b8' }),
    B(20, 186, 180, 52, () => `Scope view: ${onOff(sc().on)}`, set(() => { sc().on = !sc().on; }), { size: 19 }),
    B(210, 186, 180, 52, () => `Lens ${sc().lensDeg}°`, set(() => { sc().lensDeg = next([30, 70, 0], sc().lensDeg); })),
    B(400, 186, 180, 52, () => `Look: ${sc().look === 'simple' ? 'simple' : 'real'}`, () => { sc().look = sc().look === 'simple' ? 'real' : 'simple'; S.changed(); }),   // v4.6
    B(20, 246, 275, 52, () => `Post ${postClock(sc().postDeg)} (reset)`, set(() => { sc().postDeg = 0; })),
    B(305, 246, 275, 52, () => `Lens looks ${sc().lensAway ? 'AWAY from' : 'TOWARD'} post`, set(() => { sc().lensAway = !sc().lensAway; }), { size: 19 }),
    B(20, 306, 180, 52, () => `View ${sc().fovDeg}°`, set(() => { sc().fovDeg = next([85, 100, 115], sc().fovDeg); })),
    B(210, 306, 180, 52, () => `Light ${sc().lightPct} %`, set(() => { sc().lightPct = next([50, 75, 100, 150, 200], sc().lightPct); })),
    B(400, 306, 180, 52, () => `Picture ${S.settings.optics.res}`, set(() => { S.settings.optics.res = next([1024, 768, 512], S.settings.optics.res); })),
    B(20, 366, 180, 52, 'Monitor here', () => a.monitorHere()),
    B(210, 366, 180, 52, () => `Size ${Math.round(sc().monitor.widthM * 1000)} mm`, set(() => { sc().monitor.widthM = next([0.4, 0.6, 0.8, 1.0], sc().monitor.widthM); })),
    B(400, 366, 180, 52, () => `Debug: ${onOff(sc().debug)}`, set(() => { sc().debug = !sc().debug; })),
    T(20, 424, 560, 30, () => a.monitorText(), { size: 19, color: '#8fb0b8' }),
    T(20, 456, 560, 30, () => { const s = a.scope; return s.lensMM === null ? 'Lens: not in the knee' : `Lens to surface ${s.lensMM.toFixed(1)} mm${s.clamped ? ' · TOUCHING (held off)' : ''}${s.outside ? ' · outside the joint' : ''}`; }, { size: 21, color: COLORS.info }),
    T(20, 500, 560, 30, 'Contact stop (the drawn rod stops on the knee)', { size: 22, weight: 700, color: '#ffffff' }),
    B(20, 536, 180, 52, () => `Stop: ${onOff(bc().on)}`, () => { bc().on = !bc().on; S.changed(); }),
    B(210, 536, 180, 52, () => `Hit at ${bc().hitMM} mm`, () => { bc().hitMM = next(HIT_STEPS, bc().hitMM); S.changed(); }),
    B(400, 536, 180, 52, () => `Menisci stop: ${onOff(sc().menisciStop)}`, () => { sc().menisciStop = !sc().menisciStop; S.changed(); }, { size: 19 }),
    B(20, 596, 180, 52, () => `Buzz: ${onOff(bc().buzz)}`, () => { bc().buzz = !bc().buzz; S.changed(); }),
    B(210, 596, 180, 52, () => `Red edge: ${onOff(bc().red)}`, () => { bc().red = !bc().red; S.changed(); }),
    B(400, 596, 180, 52, () => `Probe to joint: ${onOff(bc().passFront)}`, () => { bc().passFront = !bc().passFront; S.changed(); }, { size: 19 }),   // v4.2
    T(20, 656, 560, 210, () => { const v = a.box.contactView(); return [...v.lines, v.hits, `Scope sheath scuffs on cartilage: ${a.contact.total()}`, v.other, v.last].filter(Boolean).join('\n'); },
      { size: 20, wrap: true, lineHeight: 27 }),
  ];
  // ---- Position: flexion (any angle 0–90°), extension, valgus stress, figure-of-4 ----
  const pc = () => S.settings.box.pose;
  const setFlex = f => { pc().flexDeg = Math.min(90, Math.max(0, Math.round(f))); pc().id = 'flex90'; S.changed(); };
  // knee-tears: PM horn position controls (each also selects that position)
  const setPm = f => { pc().pmFlexDeg = Math.min(90, Math.max(0, Math.round(f))); pc().id = 'pmh'; S.changed(); };
  const pmFlex = () => Math.round(Number.isFinite(pc().pmFlexDeg) ? pc().pmFlexDeg : PM.flexDeg);
  const motionText = () => {   // phase 2b: what the robot motion says at this angle (js/posefit.js solvePose)
    const r = a.kneePose.res, b = a.knee.bandInfo, L = k => (b[k] ? `${k.toUpperCase()} ${b[k].LMM.toFixed(0)} mm${b[k].sagMM > 0.3 ? ' (slack)' : ''}` : '');
    if (!r || r.rotDeg === undefined) return a.knee.motion ? '' : 'Motion table models/knee/motion.json not loaded: flexion about the condyle axis only.';
    return `Tibial rotation ${r.rotDeg >= 0 ? '+' : ''}${r.rotDeg.toFixed(1)}° (+ = internal, vs 0°)` +
      (Math.abs(r.laxDeg) > 0.05 ? ` · ${r.laxDeg > 0 ? 'valgus' : 'varus'} ${Math.abs(r.laxDeg).toFixed(1)}°` : '') +
      ` · menisci back ${(a.knee.menK * 100).toFixed(0)} %\n` + ['acl', 'pcl', 'mcl', 'lcl'].map(L).filter(Boolean).join(' · ');
  };
  const posePage = [
    T(20, 84, 560, 40, 'Knee position', { size: 30, weight: 700, color: '#ffffff' }),
    T(20, 126, 560, 56, 'Left stick up / down = flexion (Flexion or PM horn), press = next position. Leg holder: tibial shaft along the front wall.', { size: 20, wrap: true, color: '#8fb0b8' }),
    ...POSE_IDS.map((id, i) => B(20 + i * 114, 186, 108, 60, POSE_SHORT[id], () => a.kneePose.set(id), { active: () => pc().id === id, size: 17 })),   // knee-tears: 5
    ...[0, 30, 60, 90].map((f, i) => B(20 + i * 94, 256, 86, 52, `${f}°`, () => setFlex(f), { active: () => pc().id === 'flex90' && Math.round(pc().flexDeg) === f, size: 21 })),
    B(396, 256, 88, 52, '−5°', () => setFlex(pc().flexDeg - 5), { size: 21 }),
    B(492, 256, 88, 52, '+5°', () => setFlex(pc().flexDeg + 5), { size: 21 }),
    B(20, 316, 180, 52, () => `Valgus at ${pc().valgusFlexDeg}°`, () => { pc().valgusFlexDeg = next([15, 20, 25, 30], pc().valgusFlexDeg); S.changed(); }, { size: 20 }),
    B(210, 316, 180, 52, () => `Stress ${pc().stressPct} %`, () => { pc().stressPct = next([50, 75, 100], pc().stressPct); S.changed(); }, { size: 20 }),
    // v4.5 fluid: the patella floats off the trochlea in extension (less with flexion, none from 60°)
    B(400, 316, 180, 52, () => `PF gap ${a.kneePose.fluidMM} mm`, () => a.kneePose.nextFluid(), { size: 20 }),
    // knee-tears PM horn row: its flexion (left stick too, in this position), tibia turned out, MCL pie-crusting
    B(20, 376, 88, 52, () => `PM ${pmFlex()}°`, () => setPm(pmFlex()), { active: () => pc().id === 'pmh', size: 18 }),
    B(116, 376, 64, 52, '−5°', () => setPm(pmFlex() - 5), { size: 19 }),
    B(188, 376, 64, 52, '+5°', () => setPm(pmFlex() + 5), { size: 19 }),
    B(260, 376, 140, 52, () => `Turn out ${Number.isFinite(pc().erDeg) ? pc().erDeg : PM.erDeg}°`, () => { pc().erDeg = next(PM.erSteps, pc().erDeg); pc().id = 'pmh'; S.changed(); }, { size: 19 }),
    B(408, 376, 172, 52, () => `MCL pie-crust: ${pc().pieCrust ? 'on' : 'off'}`, () => { pc().pieCrust = !pc().pieCrust; pc().id = 'pmh'; S.changed(); }, { size: 18 }),
    T(20, 436, 560, 60, () => a.kneePose.text(), { size: 20, wrap: true, color: COLORS.good }),
    T(20, 498, 560, 74, () => motionText(), { size: 18, wrap: true, color: COLORS.info, lineHeight: 24 }),
    T(20, 578, 560, 120, () => a.box.placeText() || 'Calibrate the box first (Box page).', { size: 20, wrap: true }),
    T(20, 702, 560, 114, () => `Motion = Open Knee(s) oks003 robot data fitted to this knee (oks008). Holes: AL + AM for all (0° = flat, patella up; left knee: AL portal in AM); figure-of-4 (medial side up): right knee LOW + AL, left knee LOW-AM + AM (${KS.alAmMM.toFixed(0)} mm straight below); with TOP + TOP-AM cut, extension, valgus + PM horn use them.`,
      { size: 17, wrap: true, color: '#8fb0b8', lineHeight: 22 }),
    T(20, 826, 560, 30, () => a.tipText(), { size: 21, color: COLORS.info }),
  ];
  // ---- Probe: calibration (LEFT trigger, same steps as the rod), shaft by 2 touches, hook turn, contact ----
  const pcal = a.probeCal, shc = a.shaft, pr = () => S.settings.probe, pv = () => (shc.active() ? shc.view() : pcal.view());
  const probePage = [
    T(20, 84, 560, 40, () => pv().title, { size: 30, weight: 700, color: '#ffffff' }),
    T(20, 128, 560, 190, () => pv().text, { size: 21, wrap: true }),
    T(20, 322, 560, 34, () => pv().live, { size: 22, color: () => pv().liveColor }),
    T(20, 358, 560, 84, () => pv().result, { size: 20, wrap: true, color: () => pv().resultColor }),
    B(20, 446, 275, 56, () => pv().trig || '—', () => (shc.active() ? shc.trigger() : pcal.trigger()), { disabled: () => !pv().trig }),
    B(305, 446, 275, 56, () => (shc.active() ? 'Back (A)' : pv().a || '—'), () => (shc.active() ? shc.cancel() : pcal.next()), { disabled: () => !shc.active() && !pv().a }),
    B(20, 510, 180, 52, 'Recalibrate', () => pcal.recalibrate(), { disabled: () => pcal.isRecording() }),
    B(210, 510, 180, 52, 'Wander test', () => pcal.wanderTest(), { disabled: () => pcal.isRecording() }),
    B(400, 510, 180, 52, 'No tube: 2 touches', () => (shc.active() ? shc.cancel() : shc.start()), { active: () => shc.active(), disabled: () => pcal.isRecording(), size: 19 }),
    B(20, 570, 180, 52, () => `Probe: ${pr().on ? 'ON' : 'OFF'}`, () => { pr().on = !pr().on; S.changed(); }, { active: () => pr().on }),
    B(210, 570, 180, 52, () => { const d = Math.round(pr().hookDeg) % 360; return d === 0 ? 'Hook 0° (down)' : d === 180 ? 'Hook 180° (up)' : `Hook ${d}°`; },
      () => { pr().hookDeg = (Math.round(pr().hookDeg / 90) * 90 + 90) % 360; S.changed(); }, { size: 20 }),
    B(400, 570, 180, 52, () => `In scope: ${onOff(pr().inScope)}`, () => { pr().inScope = !pr().inScope; S.changed(); }),
    B(20, 630, 180, 52, () => `Smoothing: ${onOff(S.settings.probeFilter.on)}`, () => { S.settings.probeFilter.on = !S.settings.probeFilter.on; S.changed(); }, { size: 20 }),
    B(210, 630, 180, 52, () => `Contact: ${onOff(S.settings.contact.on)}`, () => { S.settings.contact.on = !S.settings.contact.on; S.changed(); }),
    B(400, 630, 180, 52, 'Reset counts', () => { a.contact.reset(); a.box.resetCounts(); }),
    // v4.0: scope <-> probe between the controllers (js/hands.js; words on the panel follow), hook turned by the thumbstick
    B(20, 690, 180, 52, 'Probe hand: LEFT', () => a.swapHands(), { active: () => S.settings.hands.swap, disabled: () => pcal.isRecording() || shc.active(), size: 19 }),
    B(210, 690, 180, 52, 'Fine-tune ▸', () => openTune('probe', 'probe'), { disabled: () => pcal.isRecording() || shc.active(), size: 20 }),   // knee-tears fine-tune
    T(400, 686, 180, 60, 'Left stick ◀ ▶ = turn the hook.', { size: 17, wrap: true, color: '#8fb0b8', lineHeight: 21 }),
    T(20, 748, 560, 96, () => { const v = a.contact.view(); return [v.status, ...v.lines.slice(0, 2), v.scuffs].filter(Boolean).join('\n'); }, { size: 19, wrap: true, lineHeight: 24 }),
    T(20, 846, 560, 30, () => `${probeSummary()} · ${a.box.depthLine('probe')}`, { size: 18, color: COLORS.good }),
  ];
  // ---- Tear (knee-tears step 2A): one meniscal tear at a time; the probe moves its torn part ----
  const tc = () => S.settings.tear, tr0 = a.tear;
  const pick = (k, v) => { tc()[k] = v; S.changed(); tr0.select(tc().type, tc().men, tc().loc); };
  const HOW = {
    none: 'Normal menisci. Choose a tear type above.',
    radial: 'RADIAL: a split from the free edge out toward the rim. Put the probe tip on one lip next to the split and draw it away from the split: the gap opens. Lift off: it closes. Either lip works.',
    long: 'LONGITUDINAL (vertical, peripheral): a split along the rim; it looks almost normal. Hook the inner part near the rim and pull it toward the notch: it lifts and slides in. Lift off: it goes back.',
    bucket: 'BUCKET-HANDLE, in place: a long split along the rim. Hook the inner part (the handle) and pull it toward the notch. Past half way it falls into the notch and stays there.',
    bucketD: 'BUCKET-HANDLE, displaced: the handle lies in the intercondylar notch. Put the probe on it and push it back toward the rim. Past half way it drops back into place and stays.',
    flap: 'FLAP: a small tongue flipped UNDER the meniscus; on top you see only a gap in the free edge where it was. Slip the probe tip under the free edge at the gap, hook the flap and pull it out. Past half way it stays out; push it back past half way and it hides again.',
    horiz: 'HORIZONTAL CLEAVAGE: a split in the free edge between the upper and lower leaves (a thin line along the edge). Put the probe tip into the split from the notch side and lift: the upper leaf rises until it meets the femur (Valgus opens the medial side, Figure-of-4 the lateral: more room). Lift off: it goes back.',
    complex: 'COMPLEX / DEGENERATIVE: a worn, frayed, irregular free edge with 4 small splits close together. Put the tip on one lip of a split and draw it sideways: that split opens. Lift off: it closes. Each split works on its own.',
  };
  const tearPage = [
    T(20, 84, 560, 40, 'Meniscal tear', { size: 30, weight: 700, color: '#ffffff' }),
    T(20, 124, 560, 56, 'One tear at a time. Touch a torn part with the probe tip: it follows the tip, and lets go when you move the tip away.',
      { size: 18, wrap: true, color: '#8fb0b8', lineHeight: 22 }),
    T(20, 184, 560, 28, 'Tear type', { size: 21, weight: 700, color: '#ffffff' }),
    ...['none', 'radial', 'long'].map((id, i) => B(20 + i * 190, 214, 180, 54, TEAR_NAME[id], () => pick('type', id), { active: () => tc().type === id, size: 21 })),
    ...['bucket', 'bucketD'].map((id, i) => B(20 + i * 285, 274, 275, 54, id === 'bucket' ? 'Bucket-handle (in place)' : 'Bucket-handle (displaced)', () => pick('type', id),
      { active: () => tc().type === id, size: 20 })),
    ...['flap', 'horiz', 'complex'].map((id, i) => B(20 + i * 190, 334, 180, 54, TEAR_NAME[id], () => pick('type', id), { active: () => tc().type === id, size: 21 })),   // step 2B
    T(20, 396, 560, 28, 'Meniscus', { size: 21, weight: 700, color: '#ffffff' }),
    ...['m', 'l'].map((id, i) => B(20 + i * 285, 424, 275, 54, id === 'm' ? 'Medial' : 'Lateral', () => pick('men', id), { active: () => tc().men === id, size: 22 })),
    T(20, 486, 560, 28, 'Location', { size: 21, weight: 700, color: '#ffffff' }),
    ...LOCS.map((id, i) => B(20 + i * 190, 514, 180, 54, { ant: 'Anterior horn', body: 'Body', post: 'Posterior horn' }[id], () => pick('loc', id), { active: () => tc().loc === id, size: 20 })),
    B(20, 578, 275, 54, 'Reset tear', () => tr0.reset(), { disabled: () => !tr0.active, size: 22 }),
    B(305, 578, 275, 54, 'No tear', () => pick('type', 'none'), { active: () => tc().type === 'none', size: 22 }),
    T(20, 640, 560, 52, () => (tc().type === 'none' ? 'Normal menisci.' : `${TEAR_NAME[tc().type]} · ${MEN_NAME[tc().men]} · ${LOC_NAME[tc().loc]}\n${tr0.active ? tr0.stateText() : tr0.msg || 'Loading the tear…'}`),
      { size: 20, wrap: true, color: COLORS.good, lineHeight: 26 }),
    T(20, 696, 560, 124, () => HOW[tc().type] || '', { size: 18, wrap: true, lineHeight: 22 }),
    T(20, 824, 560, 44, 'Buzz = probe on the meniscus or a torn part; stronger while a torn part moves; one pulse when a bucket-handle or flap passes half way.',
      { size: 16, wrap: true, color: '#8fb0b8', lineHeight: 20 }),
  ];
  // ---- Repair (knee-tears repair R1): the shared repair engine; needles come in R4 (inside-out) and R5 (outside-in) ----
  const rp = a.repair, rs = () => S.settings.repair;
  const repairPage = [
    T(20, 84, 250, 40, 'Meniscal repair', { size: 30, weight: 700, color: '#ffffff' }),
    B(270, 82, 150, 44, 'Inside-out ▸', () => setTab('needle'), { size: 18 }),   // repair R4: the needle page
    B(430, 82, 150, 44, 'Outside-in ▸', () => setTab('oi'), { size: 18 }),       // repair R5: the outside-in page
    T(20, 128, 560, 40, 'Needles: "Inside-out" (IO cannula) and "Outside-in" (OI needle, grasper) pages. Posterior incision, spoon, danger structures below.',
      { size: 17, wrap: true, color: '#8fb0b8', lineHeight: 21 }),
    T(20, 170, 560, 28, () => rp.statusLine(), { size: 20, color: COLORS.good }),
    T(20, 200, 560, 104, () => rp.stitchLines(4).join('\n') || 'No stitches yet.', { size: 18, wrap: true, lineHeight: 26 }),
    T(20, 306, 560, 68, () => rp.warnings().slice(0, 3).join('\n'), { size: 17, wrap: true, lineHeight: 22, color: () => (/touches/i.test(rp.warnings()[0] || '') ? '#ff6b6b' : '#ffb070') }),
    B(20, 378, 275, 50, 'Debug: 3 stitches', () => rp.debug(), { size: 21 }),
    B(305, 378, 275, 50, () => `Debug spacing ${rp.debugMM} mm`, () => { rp.debugMM = next(DEBUG_MM, rp.debugMM); }, { size: 21 }),
    B(20, 434, 130, 50, 'Tie', () => rp.tie(), { disabled: () => !rp.untied, size: 21 }),
    B(160, 434, 230, 50, 'Remove last stitch', () => rp.removeLast(), { disabled: () => !rp.stitches.length && !rp.passes.length, size: 20 }),
    B(400, 434, 180, 50, 'Reset tear', () => a.tear.reset(), { disabled: () => !a.tear.active, size: 20 }),
    T(20, 490, 560, 46, () => rp.msg, { size: 17, wrap: true, lineHeight: 21, color: '#ffe08a' }),
    // knee-tears repair R3: posterior incision (Medial / Lateral, back / up), spoon, danger structures, assistant view
    T(20, 540, 560, 28, 'Posterior incision', { size: 21, weight: 700, color: '#ffffff' }),
    B(20, 570, 180, 50, () => `Incision: ${{ off: 'off', medial: 'Medial', lateral: 'Lateral' }[rs().side]}`, () => { rs().side = next(['off', 'medial', 'lateral'], rs().side); S.changed(); }, { size: 19 }),
    B(210, 570, 180, 50, () => `Spoon ${rs().spoon ? 'IN' : 'out'}`, () => { rs().spoon = !rs().spoon; S.changed(); }, { size: 20, disabled: () => rs().side === 'off' }),
    B(400, 570, 180, 50, () => `Danger ${rs().danger ? 'shown' : 'hidden'}`, () => { rs().danger = !rs().danger; S.changed(); }, { size: 19 }),
    ...[['Back −', 'backMM', -1], ['Back +', 'backMM', 1], ['Up −', 'upMM', -1], ['Up +', 'upMM', 1]].map(([label, k, d], i) =>
      B(20 + i * 142, 626, 132, 46, label, () => { const v = rs()[rs().side], [lo, hi] = DSTEPS[k]; v[k] = Math.max(lo, Math.min(hi, v[k] + d * DSTEPS.step)); S.changed(); },
        { size: 20, disabled: () => rs().side === 'off' })),
    T(20, 678, 560, 46, () => (a.danger ? a.danger.incisionText() : ''), { size: 17, wrap: true, lineHeight: 21, color: COLORS.info }),
    T(20, 726, 560, 44, () => (a.danger ? a.danger.intervalText() : ''), { size: 16, wrap: true, lineHeight: 20, color: '#8fb0b8' }),
    B(20, 774, 230, 46, () => `Assistant view ${rs().assist ? 'ON' : 'off'}`, () => { rs().assist = !rs().assist; S.changed(); }, { size: 19 }),
    T(260, 774, 320, 46, () => { const t = a.danger ? a.danger.nearestText(rp) : { text: '' }; return t.text || 'Beside the scope picture: looks into the wound.'; },
      { size: 16, wrap: true, lineHeight: 20, color: () => (a.danger && a.danger.nearestText(rp).red ? '#ff6b6b' : '#8fb0b8') }),
    T(20, 826, 560, 46, 'Danger structures are APPROXIMATE (cadaver studies, not Open Knee(s)). Spoon in = a needle stops on it. Buzz (from R4): needle tip in the meniscus.',
      { size: 15, wrap: true, color: '#8fb0b8', lineHeight: 19 }),
  ];
  // ---- Needle (knee-tears repair R4): inside-out cannula + needle in MR ----
  const io = a.io, ios = () => S.settings.repair.io || {};
  const ROD_LABEL = { probe: 'Probe', io: 'IO cannula', oi: 'OI needle', grasp: 'Grasper' };
  const kneeNow = () => { const r = a.kneePose && a.kneePose.res; return r ? `${Math.round(r.flexDeg)}° flexion` : 'position not set'; };
  const needlePage = [
    T(20, 84, 300, 40, 'Inside-out needle', { size: 30, weight: 700, color: '#ffffff' }),
    B(330, 82, 120, 44, 'Fine-tune', () => openTune('probe', 'needle'), { size: 18 }),   // knee-tears fine-tune
    B(460, 82, 120, 44, '◂ Repair', () => setTab('repair'), { size: 18 }),
    T(20, 130, 560, 44, 'Left rod: buttons below or a short Y press. Trigger = needle 10 mm out · hold = slow · grip = pull back.',
      { size: 17, wrap: true, color: '#8fb0b8', lineHeight: 21 }),
    T(20, 178, 560, 28, 'Left rod', { size: 21, weight: 700, color: '#ffffff' }),
    ...ROD_MODES.map((id, i) => B(20 + i * 142, 208, 132, 48, ROD_LABEL[id], () => io.setRod(id), { active: () => (S.settings.repair.rod || 'probe') === id, disabled: () => !ROD_READY[id], size: 19 })),
    T(20, 264, 560, 28, 'Cannula zone and curve', { size: 21, weight: 700, color: '#ffffff' }),
    ...ZONE_IDS.map((z, i) => B(20 + i * 142, 294, 132, 48, ZONES[z].name, () => { ios().zone = z; S.changed(); }, { active: () => ios().zone === z, size: 19 })),
    B(446, 294, 134, 48, () => `Curve ${ios().curve === 'right' ? 'RIGHT' : 'LEFT'}`, () => { ios().curve = ios().curve === 'right' ? 'left' : 'right'; S.changed(); }, { size: 18 }),
    T(20, 346, 560, 24, () => { const Z = ZONES[ios().zone] || ZONES.post; return `${Z.name} zone: the end bends ${Z.deg}° over ${Z.arcMM} mm (approximate) to the ${ios().curve === 'right' ? 'right' : 'left'}.`; },
      { size: 16, color: '#8fb0b8' }),
    T(20, 374, 560, 104, () => io.lines().join('\n'), { size: 18, wrap: true, lineHeight: 24, color: () => (io.an && io.an.near && io.an.near.touch ? '#ff6b6b' : COLORS.good) }),
    T(20, 482, 560, 28, () => rp.statusLine(), { size: 18, color: COLORS.info }),
    B(20, 514, 180, 50, 'Make stitch', () => rp.makeStitch(), { disabled: () => rp.passes.length < 2, size: 21 }),
    B(210, 514, 130, 50, 'Tie', () => rp.tie(), { disabled: () => !rp.untied, size: 21 }),
    B(350, 514, 230, 50, 'Remove last stitch', () => { io.reset(); rp.removeLast(); }, { disabled: () => !rp.stitches.length && !rp.passes.length, size: 20 }),
    T(20, 570, 560, 66, () => [io.msg, rp.msg].filter(Boolean).join('\n'), { size: 17, wrap: true, lineHeight: 21, color: '#ffe08a' }),
    T(20, 640, 560, 68, () => rp.warnings().slice(0, 3).join('\n'), { size: 17, wrap: true, lineHeight: 22, color: () => (/touches/i.test(rp.warnings()[0] || '') ? '#ff6b6b' : '#ffb070') }),
    T(20, 712, 560, 44, () => `Knee now: ${kneeNow()}. Chahla 2016: pass needles at 20–30°, tie at 90°. Atbasi 2019: more room to the nerves at 90°.`,
      { size: 16, wrap: true, lineHeight: 20, color: COLORS.info }),
    B(20, 762, 180, 46, () => `Incision: ${{ off: 'off', medial: 'Medial', lateral: 'Lateral' }[rs().side]}`, () => { rs().side = next(['off', 'medial', 'lateral'], rs().side); S.changed(); }, { size: 19 }),
    B(210, 762, 180, 46, () => `Spoon ${rs().spoon ? 'IN' : 'out'}`, () => { rs().spoon = !rs().spoon; S.changed(); }, { size: 20, disabled: () => rs().side === 'off' }),
    B(400, 762, 180, 46, 'Reset tear', () => { io.reset(); a.tear.reset(); }, { disabled: () => !a.tear.active, size: 20 }),
    T(20, 814, 560, 56, 'Posterior horn: cannula in the OPPOSITE portal (aims the needle away from the back of the knee). Buzz = needle tip in the meniscus.',
      { size: 15, wrap: true, color: '#8fb0b8', lineHeight: 19 }),
  ];
  // ---- Outside-in (knee-tears repair R5): foam windows, OI needle, grasper, the Menge 2016 sequence ----
  const oi = a.oi, ow = a.oiwin, flexNow = () => { const r = a.kneePose && a.kneePose.res; return r ? r.flexDeg : 90; };
  const oiPage = [
    T(20, 84, 300, 40, 'Outside-in needle', { size: 30, weight: 700, color: '#ffffff' }),
    B(330, 82, 120, 44, 'Fine-tune', () => openTune('probe', 'oi'), { size: 18 }),   // knee-tears fine-tune
    B(460, 82, 120, 44, '◂ Repair', () => setTab('repair'), { size: 18 }),
    T(20, 128, 560, 24, 'Left rod (or a short Y press). Grasper: left trigger = close the jaws.', { size: 17, color: '#8fb0b8' }),
    ...ROD_MODES.map((id, i) => B(20 + i * 142, 156, 132, 46, ROD_LABEL[id], () => io.setRod(id), { active: () => (S.settings.repair.rod || 'probe') === id,
      disabled: () => !ROD_READY[id], size: 19, color: () => (STEP_ROD[oi.step] === id && (S.settings.repair.rod || 'probe') !== id ? '#6a5414' : undefined) })),   // the rod this step wants
    T(20, 208, 560, 100, () => oi.lines().join('\n'), { size: 17, wrap: true, lineHeight: 22, color: () => (oi.an && oi.an.near && oi.an.near.touch && oi.live ? '#ff6b6b' : COLORS.good) }),
    B(20, 312, 180, 50, () => (oi.step === 'needle2' ? 'Feed loop' : 'Feed suture'), () => oi.feed(), { disabled: () => !oi.canFeed(), size: 21 }),
    B(210, 312, 150, 50, 'Pull loop', () => oi.pullLoop(), { disabled: () => oi.step !== 'pull', size: 21 }),
    B(370, 312, 210, 50, 'Tie over capsule', () => oi.tie(), { disabled: () => !rp.untied, size: 20 }),
    B(20, 368, 180, 46, 'Start again', () => oi.reset('Back to needle 1 (stitches already made stay).'), { size: 19 }),
    B(210, 368, 180, 46, 'Remove last', () => { oi.reset(); rp.removeLast(); }, { disabled: () => !rp.stitches.length && !rp.passes.length, size: 19 }),
    B(400, 368, 180, 46, 'Reset tear', () => { oi.reset(); a.tear.reset(); }, { disabled: () => !a.tear.active, size: 19 }),
    T(20, 418, 560, 26, () => rp.statusLine(), { size: 17, color: COLORS.info }),
    T(20, 446, 560, 66, () => [oi.msg, rp.msg].filter(Boolean).join('\n'), { size: 16, wrap: true, lineHeight: 21, color: '#ffe08a' }),
    T(20, 514, 560, 44, () => rp.warnings().slice(0, 2).join('\n'), { size: 16, wrap: true, lineHeight: 21, color: () => (/touches/i.test(rp.warnings()[0] || '') ? '#ff6b6b' : '#ffb070') }),
    T(20, 560, 560, 44, () => { const t = S.settings.tear; return hint(t.men, t.loc, flexNow()).text + ' Menge 2016: tie at 90°.'; },
      { size: 16, wrap: true, lineHeight: 20, color: () => { const t = S.settings.tear; return hint(t.men, t.loc, flexNow()).ok ? COLORS.info : '#ffb070'; } }),
    T(20, 610, 560, 28, 'Foam windows in the box (template: docs/oiwindow_template.pdf)', { size: 20, weight: 700, color: '#ffffff' }),
    ...WIN_IDS.map((id, i) => B(20 + i * 142, 640, 132, 46, WIN_NAME[id], () => ow.start(id), { active: () => ow.calId === id, disabled: () => !a.box.frame, size: 16 })),
    T(20, 690, 560, 24, () => ow.statusText(), { size: 15, color: '#8fb0b8' }),
    T(20, 716, 560, 66, () => ow.msg || 'Calibrate a window: press its button, then touch its 4 corners in order with the scope tip (right trigger each). A = cancel.',
      { size: 16, wrap: true, lineHeight: 21, color: () => (ow.calId ? '#ffe08a' : '#8fb0b8') }),
    T(20, 786, 560, 84, 'Front windows fit the knee at 90°; side windows at 90° and Valgus (25°) only (extension: the joint lies at the front wall; figure-of-4: on its side). Danger structures APPROXIMATE (+ infrapatellar branch of the saphenous nerve). Buzz = needle tip in the meniscus.',
      { size: 15, wrap: true, color: '#8fb0b8', lineHeight: 19 }),
  ];
  // ---- Drill: triangulation, 5 targets (see it, bring the probe tip in, touch it) ----
  const tr = a.tri, ts = () => S.settings.tri, tl = () => tr.liveText();
  const drillPage = [
    T(20, 84, 560, 40, 'Triangulation drill', { size: 30, weight: 700, color: '#ffffff' }),
    T(20, 126, 560, 60, () => `5 targets at 90° (yellow ball in the picture). Each: find it with the scope, bring the probe tip into view, touch it within ${ts().reachMM} mm. Right trigger = start, A = skip.`,
      { size: 18, wrap: true, color: '#8fb0b8', lineHeight: 23 }),
    T(20, 190, 560, 32, () => tl().text, { size: 21, weight: 700, color: () => tl().color }),
    T(20, 226, 560, 110, () => tr.sessionLines().join('\n'), { size: 18, wrap: true, lineHeight: 24 }),
    ...DRILL.map((d, i) => B(20, 340 + i * 40, 560, 36, () => tr.row(i).text, () => {}, { align: 'left', size: 19, right: () => tr.row(i).right, rightColor: () => tr.row(i).color, active: () => tr.row(i).now })),
    T(20, 546, 560, 56, () => tr.resultText(), { size: 18, wrap: true, color: COLORS.good, lineHeight: 24 }),
    B(20, 608, 180, 56, () => (tr.drill.state === 'run' ? 'Restart drill' : 'Start drill'), () => tr.start(), { disabled: () => !!tr.notReady() }),
    B(210, 608, 180, 56, 'Skip (A)', () => tr.skip(), { disabled: () => tr.drill.state !== 'run' }),
    B(400, 608, 180, 56, 'Stop drill', () => tr.stop(), { disabled: () => tr.drill.state !== 'run' }),
    B(20, 672, 180, 52, () => `Monitor hint: ${onOff(ts().hint)}`, () => { ts().hint = !ts().hint; S.changed(); }, { size: 19 }),
    B(210, 672, 180, 52, () => `Reach ${ts().reachMM} mm`, () => { ts().reachMM = next(REACH_STEPS, ts().reachMM); S.changed(); }),
    B(400, 672, 180, 52, () => `Target ball: ${onOff(ts().marker)}`, () => { ts().marker = !ts().marker; S.changed(); }, { size: 19 }),
    B(20, 732, 180, 52, 'Reset counts', () => tr.reset()),
    T(20, 792, 560, 80, 'In view = probe tip inside the round picture, 1–60 mm from the lens, not behind bone / meniscus / tissue. Loss = out of view > 0.5 s.',
      { size: 17, wrap: true, color: '#8fb0b8', lineHeight: 22 }),
  ];
  // ---- Tour: 9 stops, hold each in the picture centre ----
  const tour = a.tour, to = () => S.settings.tour, tv = () => tour.view();
  const tourPage = [
    T(20, 84, 560, 40, `Diagnostic tour (${STOPS.length} stops)`, { size: 30, weight: 700, color: '#ffffff' }),
    T(20, 126, 560, 76, () => `Hold each stop in the CENTRE of the picture for ${to().holdS} s, ${to().minMM}–${to().maxMM} mm away. Change the knee position as the hint says. Right trigger = start, A = skip a stop.`,
      { size: 18, wrap: true, color: '#8fb0b8', lineHeight: 23 }),
    T(20, 204, 560, 32, () => tv().live, { size: 21, weight: 700, color: () => tv().liveColor }),
    T(20, 238, 560, 28, () => tv().stats, { size: 19, color: '#7fd0ef' }),
    T(20, 268, 560, 28, () => (tour.state === 'run' ? STOPS[tour.i].hint : ''), { size: 18, color: '#ffe08a' }),
    ...STOPS.map((st, k) => B(20, 300 + k * 38, 560, 34, () => tour.row(k).text, () => {}, { align: 'left', size: 19, right: () => tour.row(k).right, rightColor: () => tour.row(k).color, active: () => tour.row(k).now })),
    T(20, 646, 560, 76, () => tv().result, { size: 18, wrap: true, color: COLORS.good, lineHeight: 24 }),
    B(20, 728, 180, 56, () => (tour.state === 'run' ? 'Restart' : 'Start'), () => tour.start(), { disabled: () => !tour.ready(), active: () => tour.state === 'run' }),
    B(210, 728, 180, 56, 'Skip stop (A)', () => tour.skip(), { disabled: () => tour.state !== 'run' }),
    B(400, 728, 180, 56, 'Stop tour', () => tour.stop(), { disabled: () => tour.state !== 'run' }),
    B(20, 792, 275, 52, () => `Target marker: ${onOff(to().marker)}`, () => { to().marker = !to().marker; S.changed(); }),
    B(305, 792, 275, 52, () => `Hold ${to().holdS} s · centre ±${to().coneDeg}°`, () => { to().holdS = to().holdS === 1 ? 2 : 1; S.changed(); }, { size: 20 }),
  ];
  // ---- Fine-tune (knee-tears, owner request 20 Dec 2026; js/finetune.js) ----
  const ft = a.ft;
  let tuneBack = 'rod';
  function openTune(which, back) { ft.select(which); tuneBack = back; setTab('tune'); }
  // hip style: pick an arrow (red / green / blue) and step along it; pick a ring (red / green) and turn about the tip
  const BG = { red: ['#c03030', '#4a2626'], green: ['#2a9a3a', '#24402a'], blue: ['#2f62c0', '#24304a'] };
  const tuneBg = (id, on) => () => BG[id][on() ? 0 : 1];
  const tunePage = [
    T(20, 84, 400, 40, () => ft.title(), { size: 30, weight: 700, color: '#ffffff' }),
    B(430, 82, 150, 44, '◂ Back', () => setTab(tuneBack), { size: 20 }),
    B(20, 134, 275, 50, 'Scope (RIGHT rod)', () => ft.select('scope'), { active: () => ft.which === 'scope', size: 20 }),
    B(305, 134, 275, 50, 'Probe / needle (LEFT rod)', () => ft.select('probe'), { active: () => ft.which === 'probe', size: 19 }),
    T(20, 192, 560, 164, () => 'Hold the real rod still, in view, out of the box holes. The bright copy = the virtual rod.\n' + ft.help(),
      { size: 16, wrap: true, color: '#8fb0b8', lineHeight: 20 }),
    T(20, 360, 560, 28, 'MOVE the tip along the bright arrow:', { size: 19, color: '#ffffff' }),
    ...MOVES.map((id, i) => B(20 + i * 145, 390, 140, 50, () => `${ft.mv === id ? '▶ ' : ''}${MOVE_LABEL[id]}`, () => ft.setMove(id),
      { color: tuneBg(id, () => ft.mv === id), size: 18 })),
    B(455, 390, 60, 50, '−', () => ft.move(-1), { size: 26 }),
    B(520, 390, 60, 50, '+', () => ft.move(+1), { size: 26 }),
    T(20, 450, 560, 28, () => `TURN about the tip, round the white ring (+ = hand end ${ft.tr === 'red' ? 'up' : 'right'}):`, { size: 19, color: '#ffffff' }),
    ...TURNS.map((id, i) => B(20 + i * 215, 480, 210, 50, () => `${ft.tr === id ? '▶ ' : ''}${TURN_LABEL[id]}`, () => ft.setTurn(id),
      { color: tuneBg(id, () => ft.tr === id), size: 18 })),
    B(455, 480, 60, 50, '−', () => ft.turn(-1), { size: 26 }),
    B(520, 480, 60, 50, '+', () => ft.turn(+1), { size: 26 }),
    B(20, 546, 180, 52, () => ft.stepText(), () => ft.toggleCoarse(), { active: () => ft.coarse, size: 19 }),
    B(210, 546, 180, 52, 'Undo', () => ft.undoLast(), { disabled: () => !ft.undo.length, size: 21 }),
    B(400, 546, 180, 52, 'Reset to calib.', () => ft.reset(), { size: 20 }),
    T(20, 608, 560, 52, () => ft.summary(), { size: 19, wrap: true, color: COLORS.good, lineHeight: 24 }),
    T(20, 662, 560, 52, () => ft.msg, { size: 18, wrap: true, color: '#ffe08a', lineHeight: 22 }),
    T(20, 718, 560, 120, () => 'The arrows sit on the rod tip and turn with your hand: red = right of the rod, green = up, blue = along ' +
      'the rod (out). The yellow arrow at the hand end shows which way "+" turns it. ' +
      (ft.which === 'probe' ? 'One fine-tune for the left rod: probe, IO cannula, OI needle and grasper. ' : '') +
      'A new tip calibration clears the shift, a new direction calibration clears the turn.', { size: 16, wrap: true, color: '#8fb0b8', lineHeight: 20 }),
  ];
  const pages = { rod: [...tabs(), ...rod, ...common()], box: [...tabs(), ...boxPage, ...common()], scope: [...tabs(), ...scopePage, ...common()],
    pose: [...tabs(), ...posePage, ...common()], knee: [...tabs(), ...knee, ...common()], tear: [...tabs(), ...tearPage, ...common()], repair: [...tabs(), ...repairPage, ...common()], needle: [...tabs(), ...needlePage, ...common()], oi: [...tabs(), ...oiPage, ...common()], probe: [...tabs(), ...probePage, ...common()],
    drill: [...tabs(), ...drillPage, ...common()], tour: [...tabs(), ...tourPage, ...common()], tune: [...tabs(), ...tunePage, ...common()] };
  // texts are written for the normal setup (scope RIGHT, probe LEFT); the panel swaps the words when the hands are swapped
  const panel = new Panel({ width: W / PX_PER_M, height: H / PX_PER_M, pxPerM: PX_PER_M, items: pages[tab], words: handWords(S.settings) });
  function setTab(name) { tab = name; panel.setItems(pages[name]); }
  return { panel, setTab, tab: () => tab, pages, openTune };
}
