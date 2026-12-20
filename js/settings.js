// Settings and calibration, saved in this browser (localStorage).
// Export/Import as a JSON file moves them between devices (e.g. phone <-> Quest).
// All lengths are in METRES. Angles are in degrees.

const KEY = 'knee-tears-settings-v1';   // knee-tears: own key (Kn33-box 'kn33-box-settings-v1', Kn33-arthos 'knee-mr-settings-v1', same github.io origin)
const SEED_KEY = 'kn33-box-settings-v1'; // knee-tears: first start only, copy (read-only) the Kn33-box settings: same box, same rods

export const DEFAULT_ROD_LENGTH_M = 0.165; // used when landmarks.txt has no rod length
// Grip point (middle of handle) to controller front, found on the user's Quest 3: 165 mm slider - 120 mm ruler.
export const GRIP_TO_FRONT_M = 0.045;

export function defaults() {
  const d = {
    version: 2,
    rod: {
      lengthM: DEFAULT_ROD_LENGTH_M, // rod base -> rod tip
      // defaults = the user's slider values for a rod fixed along the handle, out of the front (27 Nov 2026)
      yawDeg: -10,                   // turn left/right (about the controller's up axis)
      pitchDeg: -15,                 // tilt up/down
      offsetM: [0.028, 0, 0],        // shift of the rod base from the controller grip point (x, y, z)
    },
    showControllers: false,          // draw the virtual controller over the real one
    // rod calibration (session 2). Grip frame of the right controller, metres.
    calib: {
      use: true,                     // false = use the manual sliders even when calibrated
      hasTip: false, tipM: [0, 0, 0],      // rod tip in the grip frame
      hasAxis: false, axis: [0, 0, -1],    // rod direction (unit), points controller -> tip
      tipRmsMM: 0, swingDeg: 0, tipSamples: 0,
      axisErrDeg: 0, twistDeg: 0, offAxisMM: 0,
      date: '',                      // when it was calibrated
      // knee-tears fine-tune (Rod page "Fine-tune", js/finetune.js): tip shift [x, y, z] mm (grip frame) and axis turn
      // [tilt, turn] degrees about the tip, on top of the calibration (js/finetunemath.js). New tip / direction calibration zeroes them.
      adjMM: [0, 0, 0], adjDeg: [0, 0],
    },
    // One Euro smoothing of the right controller pose
    filter: { on: true, minCutoffHz: 1.5, beta: 20 },
    // probe phase 3: One Euro smoothing of the probe-hand controller (same settings as the scope's, own values)
    probeFilter: { on: true, minCutoffHz: 1.5, beta: 20 },
    // probe phase 3: tracking guard (js/trackguard.js). guard = freeze an instrument + warn when its controller is lost
    // (not seen, position only guessed, glitch jump, frozen position); instr = which instrument the Smooth tab sliders change
    track: { guard: true, instr: 'scope' },
    // session 3: the 7 pencil dots marked on the scan (scan file's own frame, metres)
    landmarks: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(i => [`l${i}`, { set: false, p: [0, 0, 0] }])),
    // session 3: registration = where the scan sits in the room (room = R·p + t, MR 'local-floor' frame)
    reg: {
      has: false, R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0],
      method: '',                     // 'dots' or 'dots + surface'
      rmsMM: 0, maxMM: 0, n: 0,       // dot fit error
      errMM: [-1, -1, -1, -1, -1, -1, -1], // per dot, -1 = not used
      scale: 1,                       // scan size check (room / scan), not applied
      surfBeforeMM: 0, surfAfterMM: 0, surfN: 0,  // point refine: mean distance of the touched points to the bone, before → after
      surfFemurMM: -1, surfTibiaMM: -1,             // point refine: mean after, femur points / tibia points (-1 = none)
      date: '',
      stamp: 0,                       // when it was made (ms since 1970): accuracy checks belong to this registration
      anchorId: '',                   // saved Quest anchor at the knee (empty = none)
      relP: [0, 0, 0], relQ: [0, 0, 0, 1], // scan pose relative to that anchor
    },
    kneeLook: 'see',                  // knee in MR: 'off' | 'see' (see-through) | 'solid'
    // session 4: arthroscope view and the virtual OR monitor
    scope: {
      on: true,                       // render the scope view
      lensDeg: 30,                    // lens angle (0, 30 or 70)
      lensAway: true,                 // true: the lens looks away from the light post (post up = looking down)
      postDeg: 0,                     // light post, clockwise seen from behind the scope, 0 = up (12 o'clock)
      look: 'real',                   // v4.6 scope in the room: 'real' (camera head + steel scope) | 'simple' (cyan rod)
      fovDeg: 100,                    // lens field of view (whole circle)
      lightPct: 100,                  // tip light brightness (with auto-exposure: the picture brightness it aims for)
      // Phase 1 stop rule (js/sdf.js): the lens stays 0.5 mm outside bone; the view stays inside the joint
      menisciStop: true,              // the menisci (real silicone) also stop the lens
      envelopeMM: 15,                 // joint envelope: the lens stays within this distance of bone
      debug: false,                   // debug overlay on the monitor
      // monitor pose: rel 'knee' = in the scan frame (comes back with the registration), 'room' = MR floor frame
      monitor: { has: false, rel: 'room', p: [0, 0, 0], q: [0, 0, 0, 1], widthM: 0.6 },
    },
    // session 5a: inside parts from the second scan (models/parts, made by tools/parts/build.mjs)
    parts: {
      useInScope: true,               // the scope shows the parts instead of the plain knee.glb bone
      atlas: true,                    // Phase 2: the atlas knee (models/atlas) replaces the scanned bones/menisci/ACL/PCL
      photo: false,                   // parts with the inside scan's photo texture (else plain colours)
      room: false,                    // also show them on the knee in the room view (to check the fit)
      show: { femur: true, tibia: true, fibula: true, patella: true, medial_meniscus: true, lateral_meniscus: true, acl: true, pcl: true,
        patellar_tendon: true, mcl: true, lcl: true, capsule: true, fat_pad: true, rubber: true,
        femoral_cartilage: true, tibial_cartilage_m: true, tibial_cartilage_l: true, patellar_cartilage: true,
        synovium: true, medial_plica: true, lig_mucosum: true, fronds: true },
      patella: { offM: [0, 0, 0], q: [0, 0, 0, 1] },   // hand correction of the patella (scan frame, about its centre)
    },
    // Phase 2: meniscus trace (js/meniscus.js). Points the tip touched along each rim of the real silicone menisci,
    // scan frame, metres, x,y,z,x,y,z… (mi/mo = medial inner/outer rim, li/lo = lateral inner/outer rim)
    meniscus: { use: true, mi: [], mo: [], li: [], lo: [], date: '' },
    // Phase 3: soft tissue that bends away from the scope (js/soft.js; ATLAS view only)
    soft: {
      on: true,                       // show the synovium, fat pad, plica, ligamentum mucosum, fronds
      pushMM: 3,                      // the scope pushes tissue this far from its centre line (≈ sheath radius + a little)
      springS: 0.6,                   // spring back: the push where the scope was fades with this time constant (s)
      sway: true,                     // fronds and the plica edge float a little in the saline
    },
    // Phase 4: scope optics (js/optics.js, js/scope.js)
    optics: {
      autoExp: true,                  // auto-exposure: the camera keeps the picture equally bright (Light % = target)
      wet: true,                      // wet tissue: clear coat with tight highlights from the tip light
      distortPct: 50,                 // lens distortion: 0 = none, 50 = equidistant fisheye, 100 = strong barrel
      hazePct: 40,                    // saline haze (light lost with depth + faint warm veil)
      saline: true,                   // floating particles + now and then small rising bubbles
      camera: true,                   // camera effects: slight colour fringe at the edge + light sensor noise
      res: 1024,                      // scope picture size (pixels per side): 1024, 768 or 512 (lower = faster)
    },
    // Phase 5: the scope LOOK, tuned on tune.html against your screenshots (js/look.js). Presets = JSON files with
    // only look + a few optics/scope keys, so "Import JSON" on the main page can load them without touching calibration.
    look: {
      name: 'Default (v9.0)',         // preset name shown on the panel
      // tissue colours (sRGB hex)
      cartilage: '#f4f3ee', bone: '#eadfc6', meniscus: '#f7f6f1', ligament: '#f1e3dc',
      synovium: '#c97a70', fat: '#e9c55e', vessel: '#7a1a1c', haze: '#ffcead',
      // shine
      filmPct: 100,                   // wet film (clear coat) strength
      spotPct: 100,                   // highlight size (clear coat roughness ×): bigger = broader, softer highlights
      roughPct: 100,                  // tissue roughness × (under the film)
      detailPct: 100,                 // fibres, villi, lobules, bumps
      falloff: 2,                     // tip light fall-off power: 2 = inverse square (physics), lower = flatter
      fillPct: 0,                     // fill light: tip light bounced around the joint (softer shadows), % of the direct light
      // camera colour (the OR monitor picture)
      warm: 0,                        // -100 cool (blue) … +100 warm (yellow-red)
      tint: 0,                        // -100 pink (magenta) … +100 green
      satPct: 100,                    // colour saturation
      contrastPct: 100,               // contrast
      vignettePct: 40,                // darker edge of the round picture
    },
    // Phase 6: timed diagnostic tour (js/tour.js). A stop is seen when it stays in the picture centre (within coneDeg)
    // at minMM–maxMM from the lens for holdS seconds. results = saved tours [{ date, timeS, pathMM, hits, seen, missed, stopsS }]
    tour: { holdS: 1, coneDeg: 12, minMM: 3, maxMM: 25, marker: false, results: [] },
    // Phase 6: speed (js/perf.js). auto = make the scope picture cheaper when the frame rate drops; level = the step it
    // settled on (0 = full); hz = the frame rate asked from the headset
    perf: { auto: true, level: 0, hz: 72 },
    // second instrument: the arthroscopic probe hook (js/probe.js), tracked by the LEFT controller grip.
    // tipM = hook tip in that grip's frame (pivot calibration). hookDeg = how the hook is turned about the shaft (0 = hook points down).
    // hands.swap = true: scope in the LEFT hand, probe in the RIGHT hand (all "right"/"left" in the code are ROLES, see js/xr.js).
    // hands.other = the calibrations (scope calib + probe calibration keys) of the OTHER arrangement, parked by js/hands.js
    // swapHands(): each controller keeps its own rod calibration (filled in below, same shapes as calib / probe).
    hands: { swap: false, other: null },
    // Same calibration steps as the scope (js/calibration.js): tip pivot, shaft direction (roll in a tube/V-notch, or two
    // touches with the scope tip: js/shaftcal.js), wander test. adjDeg [tilt up, turn right] and adjMM [x, y, z] = fine
    // adjust by hand on top of the calibration (knee-tears: Probe page "Fine-tune", js/finetune.js); a new tip / direction
    // calibration zeroes them.
    probe: { on: true, use: true, hasTip: false, tipM: [0, 0, -0.2], hookDeg: 0, tipRmsMM: 0, swingDeg: 0, tipSamples: 0,
      hasAxis: false, axis: [0, 0, -1], axisErrDeg: 0, twistDeg: 0, offAxisMM: 0, lenM: 0.15, axisApartMM: 0,
      adjDeg: [0, 0], adjMM: [0, 0, 0], date: '', axisDate: '', axisBy: '',   // axisBy 'roll' | 'touches'
      inScope: true },   // probe phase 5: the hook is drawn in the scope picture
    // step 8: accuracy check (js/check.js). limitMM = pass limit (RMS of the dot errors). results = saved checks, last 50:
    // dots { date, time, regStamp, n, rmsMM, meanMM, maxMM, worstDot, pass, limitMM, errMM[7], shiftMM, turnDeg, driftWarn }
    // or pivot { date, time, savedRmsMM, savedMaxMM, newRmsMM, movedMM, swingDeg, pass }
    check: { limitMM: 3, results: [] },
    // probe phase 4: contact with the atlas knee (js/contact.js). on = check it; buzz = haptic pulses; touchMM = a part
    // closer than this to bone / cartilage / meniscus counts as touching (raise it if the registration is a bit off);
    // scope = count scope sheath contacts with cartilage as scuffs too.
    // dent (probe phase 5, js/dent.js) = the menisci dent / lift in the scope picture under the probe.
    contact: { on: true, buzz: true, touchMM: 1, scope: true, dent: true },
    // probe phase 6: triangulation (js/tri.js). hint = show on the OR monitor where the probe tip is when it is not in the
    // picture; marker = yellow drill target ball in the scope picture; reachMM = the probe tip must come this close to a
    // drill target. results = saved drills, last 50: { date, timeS, done, skipped, triMeanS, viewPct, losses, blindMM,
    // pathMM, blindTouches, angleDeg, scuffs, reachMM, targets: [{ seeS, triS, touchS, losses, blindMM } | null] }
    tri: { hint: false, marker: true, reachMM: 3, results: [] },
    // DISEASE PLAN phase 1 (js/disease.js): caseId = the knee's meniscus disease (js/tearmath.js TEAR_CASES, 'none' = normal);
    // phase 2 (js/acl.js): aclId = the ACL case (js/aclmath.js ACL_CASES, 'intact' = normal); both can be on together.
    // showName = the case name on the OR monitor (off = find it yourself); buzz = probe buzz when it takes / loses a torn piece
    disease: { caseId: 'none', aclId: 'intact', showName: true, buzz: true },
    // knee-tears step 2A (js/tear.js, Tear page): the meniscal tear shown. type 'none' | 'radial' | 'long' | 'bucket' |
    // 'bucketD' (bucket-handle displaced into the notch) | step 2B: 'flap' | 'horiz' (horizontal cleavage) | 'complex';
    // men 'm' (medial) | 'l' (lateral); loc 'ant' | 'body' | 'post'
    tear: { type: 'none', men: 'm', loc: 'post' },
    // knee-tears repair R2 (js/skin.js, Knee page): skin over the knee in the room view (never in the scope picture).
    // look 'shown' (the knee inside is not drawn) | 'see' (see-through) | 'hidden'; prep = prepped (iodine) and draped;
    // tone = skin colour 0 light, 1 medium, 2 dark
    skin: { look: 'shown', prep: false, tone: 1 },
    // knee-tears pull-out (js/pull.js, Knee page): what the handle over the knee pulls out of the box: 'knee' (the whole knee,
    // as it is drawn) | 'tibia' (tibia part: tibia, fibula, menisci, tibial cartilages, ACL, PCL, MCL, LCL, nerves / vessels;
    // the femur side stays in the box)
    pull: { part: 'knee' },
    // knee-tears repair R3 (js/danger.js, Repair page): posterior incision side 'off' | 'medial' | 'lateral'; per side its
    // centre backMM behind the MCL / LCL back edge and upMM above the joint line (Chahla 2016 defaults); spoon retractor in;
    // danger structures shown in the room view; the assistant view beside the scope picture
    // knee-tears repair R4: rod = what the LEFT rod is: 'probe' | 'io' (inside-out cannula; 'oi' needle / 'grasp' come in R5);
    // io = the cannula's zone ('ant' | 'mid' | 'post': how much its end bends) and curve ('left' | 'right')
    // knee-tears repair R5: rod also 'oi' (outside-in spinal needle) | 'grasp' (grasper); oiwin = calibrated OI windows
    // { fal | fam | med | lat: { has, corners: 4 box-frame points (m), date } } (js/oiwindow.js; else the template places)
    repair: { side: 'off', medial: { backMM: 10, upMM: 5 }, lateral: { backMM: 5, upMM: 0 }, spoon: true, danger: true, assist: true,
      rod: 'probe', io: { zone: 'post', curve: 'left' }, oiwin: {} },
    // BOX MODE (js/boxmode.js, SPEC "Box mode"): on = portal box trainer instead of the Sawbones knee (default off).
    // cal = touched hole centres in the room (m) + front inward direction; results = re-touch checks, last 20.
    // method: 'swing' (v21.0, rod through the hole + swing the handle) or 'touch' (tip on the hole centre)
    box: { on: true, side: 'right',   // Kn33-box: box mode is the only mode; side = right | left knee
      // v4.3 knee size (js/kneescale.js, needs a page reload): 'true' = the real knee (average adult woman, AL–AM 45 mm),
      // 'man' = 1.12× (average adult man, AL–AM 50 mm). The shape is never changed. Old 'sawbone' / 'box' -> 'true'.
      kneeSize: 'true',
      overlay: false, method: 'swing',
      // v4.4: the 3 calibration holes are on the front wall: AL, AM, LOW (straight below AL). lowCal = calibrated this way
      // (an older calibration used a TOP hole: it is cleared, calibrate again).
      // v4.5 wallDeg / wallDate: the last "touch the wall" turned the box this much (the holes moved onto the touched wall)
      cal: { has: false, lowCal: false, date: '', method: '', al: [0, 0, 0], am: [0, 0, 0], low: [0, 0, 0], nFront: [0, 0, -1], wallDeg: null, wallDate: '',
        // optional holes in BOX coordinates (m from AL: along AL->AM, up, across): lam = LOW-AM, front wall straight below AM
        // (left-knee figure-of-4: AL portal); top + tam = TOP and TOP-AM on the top surface (extension / valgus from above)
        extra: { lam: [0, 0, 0], lamHas: false, top: [0, 0, 0], topHas: false, tam: [0, 0, 0], tamHas: false },
        // v20.2: Quest anchor at AL (saved across MR sessions); rel = the holes in the anchor frame (m), relHas = rel is valid
        anchorId: '', relHas: false, rel: { al: [0, 0, 0], am: [0, 0, 0], low: [0, 0, 0], nFront: [0, 0, -1] },
        anchorOwn: false },             // knee-tears: true = this app made the anchor (only then may it delete it; Kn33-box's stays)
      results: [],
      // step 2: knee portal points in the tibia frame (mm: medial, proximal, anterior from the joint centre)
      portals: { al: [-24, 12, 32], am: [24, 12, 32] },
      // step 3 (js/kneepose.js): knee position id (flex90 | ext | valgus | fig4 | pmh), medial opening in valgus (mm), lateral
      // opening in figure-of-4 (mm), flexion for the valgus position (degrees); level (v24.0) = both condyles sit on the
      // tibia (the scan has the lateral condyle lifted 5–7 mm at 90°; false = as scanned)
      // v4.5 fluidMM = the distended knee's gap between patella and trochlea at 0° (less with flexion, none from 60°)
      // knee-tears: PM horn position (id 'pmh', js/posefit.js PM): its flexion (°), tibial external rotation (°), MCL pie-crusting
      pose: { id: 'flex90', valgusMM: 4, varusMM: 4, valgusFlexDeg: 25, level: true, fluidMM: 6, pmFlexDeg: 10, erDeg: 10, pieCrust: false },
      // step 4 (contact, js/boxmode.js): on = the drawn scope / probe stop on the virtual bone + cartilage (and the scope on the
      // menisci); hitMM = pushing this far past the stop on cartilage = a "cartilage hit"; giveMM = how far the probe may
      // press a meniscus in (dent / lift); buzz = resistance buzz while pushing; red = red picture edge on contact.
      // v4.2 passFront: the PROBE passes anything in front of the joint (bone met outside the joint cavity, e.g. the patella
      // or a condyle's front edge) so it always reaches the joint; inside the joint it stops on bone, cartilage, menisci.
      contact: { on: true, hitMM: 3, giveMM: 3, buzz: true, red: true, passFront: true } },
  };
  d.hands.other = { has: false, calib: JSON.parse(JSON.stringify(d.calib)), probe: JSON.parse(JSON.stringify(d.probe)) };
  return d;
}

export const settings = defaults();   // the live settings: every module reads this object
export const info = { saved: false }; // was something loaded from this browser?

const listeners = [];
let saveTimer = 0;

/** Call fn() whenever a setting changes. */
export function onChange(fn) { listeners.push(fn); }

/** Tell everyone a setting changed, and save (a little later, so slider drags stay smooth). */
export function changed() {
  for (const fn of listeners) fn();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 300);
}

/** Copy only keys we know, so an old or broken file cannot break the app. */
function merge(dst, src) {
  if (!src || typeof src !== 'object') return;
  for (const k of Object.keys(dst)) {
    if (!(k in src)) continue;
    const d = dst[k], s = src[k];
    // fixed-size arrays must keep their size; an EMPTY default array is a list of any length (e.g. trace points)
    if (k === 'oiwin') { if (s && typeof s === 'object' && !Array.isArray(s)) dst[k] = oiwinOf(s); }   // knee-tears repair R5: keys = window ids
    else if (k === 'results') { if (Array.isArray(s)) dst[k] = s.filter(x => x && typeof x === 'object').slice(-50).map(x => JSON.parse(JSON.stringify(x))); }
    else if (Array.isArray(d)) { if (Array.isArray(s) && (s.length === d.length || (d.length === 0 && s.length <= 30000)) && s.every(Number.isFinite)) dst[k] = [...s]; }
    else if (d && typeof d === 'object') merge(d, s);
    else if (typeof s === typeof d && (typeof s !== 'number' || Number.isFinite(s))) dst[k] = s;
  }
}

/** knee-tears repair R5: only well-formed window calibrations (4 finite box-frame corners). */
function oiwinOf(s) {
  const o = {};
  for (const id of ['fal', 'fam', 'med', 'lat']) {
    const w = s[id];
    if (w && w.has === true && Array.isArray(w.corners) && w.corners.length === 4 &&
        w.corners.every(c => Array.isArray(c) && c.length === 3 && c.every(Number.isFinite)))
      o[id] = { has: true, corners: w.corners.map(c => [...c]), date: typeof w.date === 'string' ? w.date : '' };
  }
  return o;
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { merge(settings, JSON.parse(raw)); info.saved = true; }
    else {   // knee-tears first start: copy the Kn33-box settings (rod, probe, box calibration), read-only, if there are any
      const seed = localStorage.getItem(SEED_KEY);
      if (seed) { const d = JSON.parse(seed); merge(settings, d); notOwnAnchor(d); info.seeded = true; }
    }
  } catch (e) { console.warn('settings: could not load', e); }
  fixOld();
}

/** knee-tears: settings from Kn33-box (seed or Import) carry ITS Quest anchor: use it, but never delete it. */
function notOwnAnchor(d) {
  const c = d && d.box && d.box.cal;
  if (c && c.anchorId && c.anchorOwn === undefined) settings.box.cal.anchorOwn = false;
}

/** Settings from older versions -> today's. v4.3: the v4.2 'sawbone' / 'box' knee sizes were too big (true size).
 *  v4.4: a box calibrated on a TOP hole (no LOW) is cleared: calibrate again on AL, AM, LOW. */
function fixOld() {
  if (!['true', 'man'].includes(settings.box.kneeSize)) settings.box.kneeSize = 'true';
  settings.box.side = 'right';                   // knee-tears: oks008 is a RIGHT knee, no mirroring (SPEC.md), even if Kn33-box said left
  const t = settings.tear;                       // knee-tears step 2A: an unknown tear choice -> no tear
  if (!['none', 'radial', 'long', 'bucket', 'bucketD', 'flap', 'horiz', 'complex'].includes(t.type)) t.type = 'none';   // + step 2B types
  if (!['m', 'l'].includes(t.men)) t.men = 'm';
  const sk = settings.skin;                       // knee-tears repair R2
  if (!['shown', 'see', 'hidden'].includes(sk.look)) sk.look = 'shown';
  if (![0, 1, 2].includes(sk.tone)) sk.tone = 1;
  if (!settings.pull || !['knee', 'tibia'].includes(settings.pull.part)) settings.pull = { part: 'knee' };   // knee-tears pull-out
  const rp = settings.repair;                     // knee-tears repair R3
  if (!['off', 'medial', 'lateral'].includes(rp.side)) rp.side = 'off';
  if (!['probe', 'io', 'oi', 'grasp'].includes(rp.rod)) rp.rod = 'probe';   // repair R4 + R5 (OI needle / grasper)
  if (!rp.oiwin || typeof rp.oiwin !== 'object' || Array.isArray(rp.oiwin)) rp.oiwin = {};   // repair R5
  rp.io = rp.io || {};
  if (!['ant', 'mid', 'post'].includes(rp.io.zone)) rp.io.zone = 'post';
  if (!['left', 'right'].includes(rp.io.curve)) rp.io.curve = 'left';
  for (const [k, d] of [['medial', [10, 5]], ['lateral', [5, 0]]]) {
    const v = rp[k] = rp[k] || {};
    v.backMM = Number.isFinite(v.backMM) ? Math.max(0, Math.min(40, v.backMM)) : d[0];
    v.upMM = Number.isFinite(v.upMM) ? Math.max(-20, Math.min(20, v.upMM)) : d[1];
  }
  if (!['ant', 'body', 'post'].includes(t.loc)) t.loc = 'post';
  const c = settings.box.cal;
  if (c.has && !c.lowCal) {
    c.has = false; c.relHas = false;              // anchorId kept: the next calibration deletes that old Quest anchor
    for (const id of ['lam', 'top', 'tam']) c.extra[id + 'Has'] = false;
  }
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); info.saved = true; } catch (e) { console.warn('settings: could not save', e); }
}

/** Download the settings as a .json file. */
export function exportJSON() {
  const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `knee-tears-settings-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Read a .json file chosen by the user and use it (only the keys it has: a look preset changes only the look).
 *  Returns the data read. */
export async function importJSON(file) {
  const data = JSON.parse(await file.text());
  merge(settings, data);
  notOwnAnchor(data);
  fixOld();
  save();
  changed();
  return data;
}
