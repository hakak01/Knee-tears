# knee-tears — notes for Claude

Owner is a surgeon, not a programmer: plain English, short replies. Read SPEC.md (what to build, build order, rules)
and PROGRESS.md (done / next / known problems). Do ONE build-order step per session, then stop and ask.

## What it is
Mixed-reality (Meta Quest 3 Browser, WebXR immersive-ar passthrough) knee arthroscopy box simulator. A real box with holes
(AL, AM, LOW = bottom hole, optional TOP / TOP-AM / LOW-AM); the virtual Open Knee(s) **oks008** right knee sits inside;
the right controller holds the scope rod, the left the probe. Copied from **hakak01/Kn33-box** (read-only; never change it;
clone it next to this repo and search only what you need). Changes for knee-tears are marked "knee-tears" in comments.

## Stack / layout (same as Kn33-box; no build step for the app)
- `index.html` + ES modules in `js/`; three.js 0.176.0 + three-mesh-bvh 0.9.1 from jsDelivr (import map); Draco GLB.
- GitHub Pages from the main branch root (`.nojekyll`). URL once Pages is on: https://hakak01.github.io/Knee-tears/
- `models/knee/` = built files (commit them; NEVER read these binaries into context): knee.glb (16 parts, full detail
  except lighter fibula / quad tendon / MCL / LCL / patellar tendon / tibial shaft below −30 mm, ≤0.05 mm,
  owner OK 18–19 Dec 2026),
  collision.glb (simplified invisible copies), knee_sdf.bin (distance fields from the collision copies), manifest.json
  (frame, portals, numbers), motion.json (flexion table), soft.glb / soft.json / soft_cavity.bin (soft tissue),
  tears/*.glb (36 pre-cut menisci: 18 step 2A + 18 step 2B) + tears.json, skin.glb + skin.json (repair R2: made-up skin, no Draco),
  danger.json (repair R3: approximate nerves / vessels / muscles + posterior capsule patch + landmarks; R5 added the
  infrapatellar branch of the saphenous nerve `ipbsn`: 17 structures).
- `docs/box_template.pdf` + `.json` = the smaller box (repair R2), made by `node tools/template/box.mjs` (needs tools/parts npm install).
- `assets/oks008/stl/` = the 16 source STLs (CC BY 4.0). `tools/motion/oks003_motion.json` = Kn33-box motion (source).

## Build (dev only, ~5 min): `cd tools/parts && npm install && npm run build`
1. `build_oks008.mjs`: STL -> knee.glb (no mirror; step 5b lightens only fibula, quad tendon, MCL, LCL, patellar tendon, tibial shaft), collision.glb (meshopt ≤0.15 mm), knee_sdf.bin, manifest.
2. `motion008.mjs`: oks003 motion scaled ×1.168 to oks008, femur seated on the tibial cartilage -> motion.json.
3. `soft.mjs`: soft tissue around the bones. 4. `tears.mjs` (+ `tearcut.mjs`, `tears2b.mjs`): cuts + frays the 36 tears
   (radial / long / bucket / flap / horiz / complex × m / l × ant / body / post; sizes in the RADIAL / LONG / BUCKET
   (tears.mjs) and FLAP / HORIZ / COMPLEX (tears2b.mjs) constants; `node tears.mjs flap` = one type only, updates just its
   tears.json entries; `node tears.mjs plan <out.svg>` draws the 2A cut lines). 5. `targets.mjs`: prints tour stops / drill targets (copy into
   js/tourmath.js STOPS, js/trimath.js DRILL by hand when the knee changes). `skin.mjs` (repair R2, ~30 s): skin.glb (envelope
   round all parts, weights by heat spread between fixed zones, AL / AM stab incisions, cut ends; constants in `SK`).
   `danger.mjs` (repair R3, ~3 s, after skin.mjs): danger.json (DANGER list: control points [angle°, y mm, depth under skin];
   ROOM clearances; capsule patch CAPS; landmarks; incision / spoon defaults).
   Not in the build: `node ../template/box.mjs` (`npm run box`) = box template from the knee placement (tools/template/boxfit.mjs).
   `node ../template/oiwindow.mjs` (repair R5) = docs/oiwindow_template.pdf + docs/oiwindow.json (4 OI foam windows, from the
   meniscus horns at 90° and bodies at 90° / Valgus in the small box) and prints OI_WINDOWS_MM (copy into js/outsidemath.js
   by hand; tests/outside.test.mjs checks they match). Both templates share tools/template/pdf.mjs.

## Knee frame (metres in the app, mm in tools)
Origin = middle of the two tibial plateau centres; +x medial, +y up the tibial shaft, +z front. oks008 MRI frame:
medial −x, anterior +y, proximal +z (a right knee: no mirror). Portals (mm): AL (−25, 10.8, 51.7), AM (24, 9.2, 51.3),
AL–AM 49 mm. Condyles 90.2 mm wide (a big man's knee); "average man" size = ×0.95 (js/kneescale.js).

## Key files
- `js/main.js` wiring; `js/settings.js` (key `knee-tears-settings-v1`; first start copies Kn33-box settings
  `kn33-box-settings-v1`; never deletes Kn33-box's Quest anchor: `box.cal.anchorOwn`; side forced to right).
- `js/boxmode.js` / `js/boxmath.js`: box calibration (AL, AM, LOW + wall touches), hole lock, knee placement
  (`kneePlacement`, `SITES`: 90° + extension AL hole = AL portal, AM = AM; figure-of-4 LOW = AL portal, AL hole = AM
  portal), instrument stop (`STOP`, `clearance`, "Probe to joint" `_passFront`).
- `js/knee.js` (load, pose, menisci slide, ligaments / quad tendon follow), `js/kneeparts.js`, `js/kneemath.js`
  (portals, `PORTAL_EXT`), `js/posefit.js` / `posemath.js` / `kneemotion.js` / `kneepose.js` (positions, motion table),
  `js/sdf.js` (distance fields), `js/soft.js` / `softfollow.js` (soft tissue bends with the bones).
- Knee positions: `js/kneepose.js` (animates between positions), `js/posefit.js` (`POSE_IDS` flex90 / ext / valgus / fig4 /
  pmh, `poseParams`, `solvePose`, `PM`), `js/kneemotion.js` `stressedAt(motion, f, stress, erDeg, extraMM)`. **PM horn** (`pmh`,
  owner request 19 Dec 2026): flexion `pose.pmFlexDeg` (10° start; PM −5° / +5° or left stick), valgus stress (`stressPct`),
  tibia turned out `pose.erDeg` (0/5/10/15/20°; femur turned IN about +y through the middle of the two contact centres), MCL
  pie-crust `pose.pieCrust` (+3 mm medial opening at full stress, Han 2020 / Erdem 2021); lateral condyle re-seated on the
  tibia. Same holes as valgus (`boxmath.js siteFor`).
- `js/scope.js` (scope picture + FPS line; lens always looks AWAY from the light post; monitor marker OPPOSITE the post:
  post 12 o'clock -> marker 6 o'clock, owner request 21 Dec 2026), `js/rod.js`, `js/probe.js`, `js/calibration.js` / `calibmath.js` /
  `shaftcal.js` (rod / probe calibration), `js/menu.js` / `panel.js` (in-VR panel; Knee page has the credit line).
- Haptics: `js/contactmath.js` `pulseFor` / `meniscusBuzz`, `js/contact.js`, `js/boxmode.js` — vibration ONLY for the
  probe on the meniscus or a torn part (touch, slide, press, moving a held torn part; bucket / flap half-way pulse).
  Calibration "hold still / captured" buzzes are kept.
- `js/tri.js` / `trimath.js` (5 drill targets), `js/tour.js` / `tourmath.js` (tour stops): NOT on the panel and not run since
  20 Dec 2026 (owner request); tri.point() still used by tests. Monitor / panel move: main.js `grabScreen` (either grip,
  laser on it; X no longer brings the panel (21 Dec 2026); not on the tune page, not the left tool grip, not while the knee is pulled out), xr.js `getGrabbables`.
- Tears (step 2A): `js/tear.js` (Tear class: select / reset, swaps the meniscus mesh via `knee.setMeniscus`, follows the
  slide via `knee.menHook`, probe drag in `update(dt, realProbeTip)` from main.js, `dist` for `parts.menTouch`),
  `js/tearmath.js` (models, moves, tear-aware distance, `dragStep`), menu Tear tab, `settings.tear {type, men, loc}`.
  Mesh vertex uv = (move weight, place along the tear / 100 mm), read then deleted at load.
- Step 2B tears (same files): flap (`bend.kind 'flap'`: starts flipped 180° under, bistable like the bucket; fold line
  leans toward the flap so it hides), horizontal (`'horiz'`: upper leaf bends up about axes along the split's deep end;
  taken only from inside the split: `m.takeOK`; `tear.js _femurCap` stops it 1 mm into the femur), complex (`t.complex`:
  4 radial-like clefts, 2 dofs each, + worn edge: `unwear`). 2B weights |w| < 0.001 snapped to 0 at load (Draco); 2A not.

- Repair R2 (skin, new code marked "repair"): `js/skin.js` (Skin: load, setPose(F, P, dist, portals) = js/skinmath.js
  skinPose (dual-quaternion, weights tibia / femur / patella) + pinPortals (incisions stay on knee.portalsNow) + once arrived
  pushOut 3 mm off bones + menisci, spreadPush, pushOut; apply(knee) follows the knee group, returns true when the knee inside
  must be hidden (`knee.hideInside`); setLook from `settings.skin {look shown|see|hidden, prep, tone}`; drape mesh; hit(a, b)
  = segHit for the repair skin exit). Layer 0 only (never the scope). kneeparts.setPose calls skin.setPose. Knee page: Skin /
  Prep + drape / Tone buttons. `tests/skin.test.mjs`, `tests/vr2.test.cjs`. Smaller box 174 × 171 × 108 mm (docs/).
- Repair R3 (danger structures; code marked "repair R3"): `js/dangermath.js` (Node-tested: decodeDanger, poseDanger (skin
  weights + flexion GLIDE back + push off bones + pull inside skin), nearest / nearestTo / surfDist, incisionLine (march round
  the skin from the MCL / LCL back edge), cutValue, incisionWarnings (WARN), spoonFrame / spoonHit / stopAtSpoon, knotWarning),
  `js/danger.js` (Danger: tubes / bands (layer 0 + ASSIST_LAYER 5, never scope layer 4), capsule patch, spoon + handle, needle
  rods, update(skin, repair) per frame -> skin.setCut + spoon + warnings + repair.refreshOut, assistant view camera / board
  beside the OR monitor (attachTo before load is fine), renderAssist every 2nd frame). kneeparts.setPose calls
  danger.setPose after the skin. repairmath `outside()` = needle outside the meniscus (spoon stop, nearest structure);
  repair.js tie() -> knot warning. `settings.repair {side off|medial|lateral, medial/lateral {backMM, upMM}, spoon, danger,
  assist}`. Repair page bottom half (y 540-870). `js/skin.js` setCut(fn) = per-vertex 'cut' attribute, shader discard.
- Repair R4 (inside-out in MR; code marked "repair R4"): `js/insidemath.js` (Node-tested: ROD_MODES / ROD_READY (probe, io, oi,
  grasp: all ready since R5), ZONES ant 10° / mid 25° / post 45° (APPROXIMATE), CURVES left / right, IO constants, cannulaFrame (curved end
  ending at the calibrated tip; corner = bend start), advance (straight needle, bone + spoon stop, 0.25 mm checks), passReady
  (crossed the meniscus and capsule passed / on the spoon), takeReady, liveLines), `js/inside.js` (InsideOut: needle line
  locked in the knee frame at the first trigger press; trigger press +10 mm, held = 8 mm/s, grip held = pull back; buzz
  sampled every 0.5 mm of this frame's travel; live analysePass every 0.12 s; auto addPass; the assistant takes the needle
  0.8 s after it is 10 mm out of the skin or on the spoon; needle drawn room + ASSIST_LAYER + SCOPE_LAYER; `io.sim = {tip, e}`
  (knee frame) for tests). `js/probe.js` mode 'io' draws the cannula instead of the hook (cornerL = bend start, so the box hole
  lock / stop / "Probe to joint" work unchanged; exitWorld()). `js/xr.js` leftTriggerHeld, leftGripHeld, onYButton (short Y
  < 0.4 s). main.js: ioCannula() (drawn cannula tip + exit dir, knee frame; null while "Probe to joint" passes the front),
  io.update after box.afterKnee; no probe buzz / torn-part drag / monitor grab with the cannula (boxmode `probeBuzz`).
  Menu: "Needle" page (`pages.needle`, from the Repair page "Inside-out ▸"; Repair tab stays lit). `settings.repair.rod`
  ('probe' | 'io'), `settings.repair.io {zone, curve}`.
- Repair R5 (outside-in in MR; code marked "repair R5"): `js/outsidemath.js` (Node-tested: OI_WINDOWS_MM (box frame mm,
  fal / fam = front wall beside AL / AM (anterior horns), med = RIGHT wall, lat = LEFT wall (bodies)), windowFromTouches
  (4 scope-tip corners -> checked: flat, sides, convex order), windowToRoom, windowEntry (rod crossing), passPath (tip ->
  window entry, read like an IO pass), STEPS needle1 -> grab -> pullout -> needle2 -> thread -> pull (Menge 2016), feedReady,
  apartMM, hint (Rodeo 2000)), `js/oiwindow.js` (OIWindows: outlines, corner calibration with the scope tip + right trigger,
  saved in `settings.repair.oiwin` {id: {has, corners (box m), date}}; settings.js `oiwinOf` loads it), `js/outside.js`
  (OutsideIn: needle live analysis / buzz / skin puncture marks, Feed suture / loop, grasper grab / pull out, loop, Pull loop
  -> repair.makeStitch (s.oi), tie; `oi.sim` = {needle, grasper} override for tests). Left rod modes now probe / io / oi
  (thin straight needle) / grasp (jaws, left trigger = close); short Y cycles all 4. boxmode: OI needle locks on its window
  crossing as hole 'oi' (`HoleLock.step(..., only)`, `this.oiHole`), never a box hole; bone stop = needle radius, no
  meniscus stop. Menu "Outside-in" page (`pages.oi`, Repair page "Outside-in ▸"); left buzz only for probe / OI needle.
- Pull-out (owner request 20 Dec 2026; code marked "pull-out"): `js/pullmath.js` (Node-tested: PULL constants, TIBIA_PART /
  FEMUR_SIDE, matrices column-major, holdOffset / held, twoHand (zoom ×0.5..×5), blendM, nearHome 10 cm, iconHome / iconOut,
  awayMatrix, handleKnee / FEMUR_HANDLE_MM), `js/pull.js` (PullOut: handle on the femoral shaft line past the femur top, at
  home ≥ 3 cm above the box top (layer 0), squeeze(hand, down, s) from xr.onSqueeze (either grip, laser on the handle or
  controller within PULL.touchR 6 cm; 2nd hand laser on the knee = zoom), update(dt, home, alHole, controllers) -> placement for
  knee.apply (out: { R × zoom, t, s }), away() -> D for parts.setAway). `settings.pull.part` 'knee' | 'tibia' (Knee page
  "Pull out"). Tibia: knee.group = the pulled tibia part, femur side drawn at D = M⁻¹·home (knee.away; femur / patella left
  out of scope.hardDist, parts.boneDist / cartilageDist, knee.hardDist; skin + soft hidden; tear _femurCap off). Box stop:
  `freeStop` ctx -> instruments in no hole stop on the knee out of the box (cur.free); main.js zoomSDF scales the stop.
- Fine-tune (owner request 20 Dec 2026, as the hip simulator; code marked "fine-tune"): `js/finetunemath.js` (Node-tested:
  basis / adjAxis / applyAdj / adjFrom / arrows / moveStep / turnStep, MOVES red / green / blue, TURNS red / green, STEP
  1 mm / 0.5° (coarse 5 / 2), LIMIT 50 mm / 45°), `js/finetune.js` (FineTune `ft`: bright copy on the rod's mount; hip-style
  arrows at the tip fixed to the rod (red = right, green = up, blue = along, chosen = big); white ring = turn about the tip;
  rod-hand stick up / down = move along the chosen arrow, rod-hand stick press or B / Y = next arrow; other-hand stick = turn,
  its stick press or B / Y = next ring; grip held = coarse; grab = OTHER hand's trigger held (scope: left, left rod: right);
  undo, reset). Menu page `tune` (`menu.openTune(which, back)`) from Rod / Probe / Needle / Outside-in pages. Stored
  as `adjMM` + `adjDeg` in settings.calib and settings.probe (probemath effective / baseOf, rod.apply `rod.untuned`). On the
  tune page: no probeStick / light post / IO + OI left trigger / left stick press (knee position) / short Y (rod mode) /
  grip (monitor grab, pull-out handle, IO pull back). hands.js SCOPE_CAL_KEYS + adj.
- Repair R1 (shared engine; new code marked "repair" in comments): `js/repairmath.js` (Node-tested maths: `analysePass` = needle
  path (knee frame) -> entry / exit, surface upper / lower / edge, crosses the tear, bites each side (mm), angle to the tear,
  capsule exit (soft_cavity wall + 2 mm, approximate), skin exit (R2: env.skinHit, straight on up to 150 mm); `makeStitch` vertical / horizontal / oblique;
  `spacingOf` (aim 3-5 mm); `holdFn` (tied stitch holds ±2.5 mm along the tear + 0.5 mm fade); `needleBuzz`; `debugPasses`;
  `loopPath`), `js/repair.js` (Repair class: addPass, makeStitch, tie, removeLast, clear, debug(), needleBuzz(tip, dt) for R4 /
  R5; sutures = blue tubes, children of the meniscus mesh (room) and its scope copy (SCOPE_LAYER), each point tied to the
  nearest meniscus vertex on its side of the tear). The hold lives in `js/tearmath.js` (`m.hold`: a -> 0..1; vertexOffset,
  tearDist, pointAt scale the motion by 1 − hold; no hold = unchanged). Tear `onReset` / `onChange` clear the stitches.
  Repair tab (after Tear; 8 tabs since Drill / Tour went): status, stitch list, warnings, Debug: 3 stitches, Debug spacing 4/6/8 mm, Tie,
  Remove last stitch, Reset tear. Repairable: long, bucket (only reduced), radial.

## Tests (run from repo root)
- Node: `node tests/<knee|box|track|sdf|pose|motion|soft|size|haptics|tear|repair|skin|danger|inside|outside|pull|finetune>.test.mjs` (tear, repair, skin, danger, inside, outside need tools/parts npm install);
  `node tests/calibmath.test.mjs "$PWD/js/calibmath.js"`.
- Browser (Quest emulator, slow: run ONE at a time): `python3 -m http.server 8123 &` then
  `node tests/<phase1|phase2|phase3|v4|v43|v45|v2a|v2b|vpm|vr1|vr2|vr3|vr4|vr5|vpull|vtune|vgrab>.test.cjs <dir> http://localhost:8123/index.html`.
  `<dir>/pkgs/{three-0.176.0,iwer-2.8.0,three-mesh-bvh-0.9.1}/package` must hold the unpacked npm packages
  (`npm pack three@0.176.0` etc., then `tar xzf` into those folders); jsDelivr is blocked here, the tests route it there.
  Playwright is pre-installed globally. "[agent-proxy] cdn.jsdelivr.net 403" lines are harmless.

## Rules (from SPEC)
- Never move one oks008 part relative to the others (only flexion). No mirroring (right knee only).
- Never simplify visible meshes, except the owner-approved lighter fibula / quad tendon / MCL / LCL /
  patellar tendon / tibial shaft (done). FPS target
  ≥72 on Quest; anything more to simplify: ASK first. Femur left full (its scan ends ~11 mm above the pouch).
- Credit Open Knee(s) (CREDITS.md + Knee page line + index.html #credit). motion.json is CC BY-SA 3.0 (oks003 data).
- Commit on the session's claude/ branch; no PR unless asked. At session end update this file and PROGRESS.md.
