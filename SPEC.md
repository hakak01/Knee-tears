# knee-tears — SPEC

Mixed reality (Meta Quest 3) knee arthroscopy box simulator for practising
diagnosis (and later repair / partial meniscectomy) of meniscal tears,
including root tears and ramp lesions.

Owner is a surgeon, not a programmer: explain choices in plain English, keep
replies short.

## Source repos
- `hakak01/Kn33-box` — the working MR box simulator. Copy from it (read-only):
  calibration (uses the BOTTOM hole of the box),
  MR / passthrough, exit button, scope controller (rod on
  controller), probe controller, box portals and their mapping (see "Box
  holes" below), knee positions (90°, full extension, figure-of-4),
  soft tissue that bends
  away from the scope, hosting setup (GitHub Pages).
  Use the same stack and file layout as Kn33-box. Do not rewrite working code.
- This repo `hakak01/knee-tears` — new simulator. Kn33-box stays unchanged.

## Anatomy: Open Knee(s) specimen oks008
- 40-year-old male, right knee. 16 smoothed surface meshes (`*LVTIT*.stl`)
  uploaded to the repo root. Move them to `assets/oks008/stl/`.
- Codes: FMB femur, TBB tibia, FBB fibula, PTB patella, FMC femoral cartilage,
  TBC-M / TBC-L tibial cartilage, PTC patellar cartilage, MNS-M / MNS-L
  menisci, ACL, PCL, MCL, LCL, PTL patellar ligament, QAT quadriceps tendon.
- All parts come from one specimen and are already registered together:
  never move one part relative to the others (except knee flexion).
- The box is set up for a RIGHT knee and oks008 is a right knee: no mirroring.

## Box holes (right knee) — keep exactly as in Kn33-box
- Calibration: bottom hole.
- 90° flexion and full extension: AL hole = anterolateral portal,
  AM hole = anteromedial portal.
- Figure-of-4: bottom hole = anterolateral portal, AL hole = anteromedial
  portal.
- Each knee position must line up the virtual knee so these holes sit at the
  correct portal sites for that position.
- Licence: CC BY 4.0. Add `CREDITS.md` crediting "Open Knee(s) Development
  Team, Open Knee(s) (doi:10.18735/b0zv-n395), CC BY 4.0" and show a one-line
  credit in the app's info panel.

## Asset rules (keep detail; protect frame rate)
- Convert STL to compressed GLB with a build script (run once, commit output).
- Keep the full LVTIT detail for everything that is shown. Do NOT simplify
  the visible meshes.
- For the "scope / probe cannot enter bone" check and for touch detection,
  use separate invisible, simplified copies (collision meshes). These never
  change what the owner sees.
- After step 1, show a frame-rate counter and check it on the Quest
  (target: steady 72 fps or more). Only if it drops, propose simplifying
  parts never seen up close (bone shafts, fibula, quadriceps tendon) and ask
  the owner before doing it.
- Pre-make tear geometry in the build script where possible, not at runtime.

## Haptics
- Controller vibration ONLY when the probe (and later the needle) touches or
  moves the meniscus or a torn meniscal fragment.
- No vibration when the scope or probe touches bone, cartilage or anything
  else.

## Fitting to the box
- Place the oks008 knee where the Kn33-box knee sat: match joint line, patella
  and portal positions so Kn33-box calibration still works unchanged.
- Re-set knee flexion pivot and axes for the new bones (90°, extension,
  figure-of-4).
- Rebuild the "scope / probe cannot enter bone" check with the new bones.

## Tears (presets chosen from an in-VR menu; one tear active at a time)
Probe interaction: touching or pulling a torn part moves it realistically
(flap lifts, bucket-handle displaces into notch, root tear opens / extrudes,
ramp lesion lets the posterior horn ride up and translate).

### A. Common tears (medial or lateral, chosen in menu)
radial, longitudinal (vertical, peripheral), bucket-handle (displaced and
undisplaced), flap, horizontal cleavage, complex / degenerative.

### B. Root tears — LaPrade classification (medial posterior root first,
then lateral posterior root)
- Add root anchor points on the tibia at the root footprints.
- Type 1: partial stable root tear.
- Type 2: complete radial tear within 9 mm of the root attachment
  (2A < 3 mm, 2B 3–6 mm, 2C 6–9 mm).
- Type 3: bucket-handle tear with complete root detachment.
- Type 4: complex oblique tear running into the root attachment.
- Type 5: bony avulsion of the root attachment.
- Complete root tears (types 2–5): meniscus extrudes (moves outward) and gaps
  when probed.

### C. Ramp lesions — Thaunat classification (posterior horn of medial
meniscus, < 2 cm mediolateral)
- Add a thin posterior capsule and meniscocapsular / meniscotibial
  attachments as separate meshes.
- Type 1: meniscocapsular tear (very peripheral).
- Type 2: partial superior tear.
- Type 3: partial inferior tear ("hidden" — not seen from front; only found by
  probing / instability).
- Type 4: complete tear in the red-red zone.
- Type 5: double tear.
- Ramp lesions sit in the posteromedial blind spot: add a transnotch view
  (scope passed between PCL and medial femoral condyle) and a posteromedial
  portal option.

## Repair module: inside-out and outside-in (owner request 19 Dec 2026)
Build steps R1-R6 come BEFORE step 3 (root tears). One step per session; stop and ask before the next.

### Scope
- Repair the existing step-2 tears: vertical longitudinal, bucket-handle (only when reduced), radial.
  Medial or lateral; anterior horn, body, posterior horn. Other tear types: not in this version.
- Inside-out and outside-in, each allowed anywhere. Inside-out, the gold standard, is used for body and
  posterior horn (Nelson 2013); outside-in suits the anterior horn, and perpendicular stitches are hard
  near the posterior horn root (Rodeo 2000). The simulator shows this, it does not forbid it.
- The knee is covered with skin (R2): portals, needle entry points and incisions go through skin.
  A smaller box (R2 template) puts the real walls close to that skin; rubber on the box gives skin feel.
- Not now: all-inside, root and ramp repair, scoring. Live warnings only (scope picture + Repair page).
- Do not change: calibration method, hole rules, knee positions, scope code, tear meshes, Kn33-box.
  Mark new code "repair" in comments. FPS target >= 72 stays; ASK before simplifying anything visible.

### R1 Shared repair engine (js/repairmath.js, Node-tested; js/repair.js)
- Needle pass = path of points (knee frame). Find where it enters and leaves the meniscus
  (use the torn mesh / tear-aware distance in js/tearmath.js). Record: surface entered (upper =
  femoral, lower = tibial); crosses the tear (goes through the moving part AND the fixed rim);
  distance from the tear edge on each side (mm); angle to the tear line (90 = straight across);
  capsule exit point; skin exit point (from R2 on).
- Stitch = 2 passes. Vertical = one upper + one lower pass within 2 mm of each other along the tear.
  Horizontal = both on one surface. Otherwise oblique. Show spacing to neighbouring stitches;
  aim 3-5 mm apart (Chahla 2016; Menge 2016).
- Tie: vertices whose "place along the tear" (mesh uv y) lies within 2.5 mm of a tied stitch are held
  closed. Probe drag still opens the parts not held, so stitches > 5 mm apart leave a gap.
- Bucket-handle: passes count only when it is reduced (in place).
- Stitches belong to the active tear; Reset tear clears them; "Remove last stitch" button.
- Haptics: buzz only while a needle tip is inside meniscus (same rules as the probe on meniscus).
- Debug button: place 3 vertical stitches 4 mm apart on the active longitudinal tear and tie them.

### R2 Skin and the smaller box (js/skin.js, tools/parts/skin.mjs, tools/template/box.mjs)
- Skin source, in this order:
  1. The oks008 MRI (general-purpose set), if it is in the public Open Knee(s) download. Segment the
     skin-air boundary, smooth it, keep it in the same frame as the bone STLs. Check every bone,
     ligament and tendon lies inside it; report the smallest gap. If you cannot download it here,
     tell the owner exactly which file to download and how to upload it.
  2. No usable MRI: a smooth envelope around bones, ligaments, patellar and quadriceps tendons with a
     thin soft-tissue layer (oks008: male, 40 y, BMI 20), showing patella, patellar tendon, tibial
     tubercle and the joint lines.
  - The donor's skin, fat and muscle behind the knee were removed for imaging (oks008 specimen page):
    shape the back of the knee (popliteal fossa) as a smooth made-up surface either way.
- Clean cut edges above and below the knee (owner to judge the length).
- Skin bends with flexion: each skin point weighted to femur, tibia and patella, blended near the joint
  (as js/soft.js / softfollow.js do). Check nothing pokes through in all 5 knee positions.
- Openings: small stab incisions at the AL and AM portals. R3 adds the posterior incisions and R5 the
  needle punctures.
- Look: realistic skin; option "prepped and draped" (antiseptic-stained skin, drapes around).
  Show / see-through / hide button on the Knee page. In MR the skinned knee is drawn over the real box.
  Not drawn in the scope picture: the scope view must not change.
- Smaller box: compute the smallest box that still holds the joint cavity (where scope and probe tips
  can go) in all 5 knee positions with >= 10 mm to spare, side walls as close as possible to the skin
  at 90 deg and in extension. Keep AL-AM 49 mm, LOW 49 mm straight below AL, same hole size.
  Print a 1:1 template (PDF): every wall panel with its holes, fold and glue lines, 50 mm check ruler.
  Report the inside size (rough guess from the bones: about 14 wide x 15 high x 12 deep, cm).
- No code change for the new box: the owner recalibrates it once.

### R3 Danger structures, posterior incision, spoon, assistant view
- Danger structures are APPROXIMATE (cadaver studies; Open Knee(s) has none). Say so on the Knee page.
  Thin tubes (nerves 2-3 mm, vessels 5-7 mm) fixed to femur or tibia so they move with flexion, all
  inside the skin. Built once by tools/parts/danger.mjs into models/knee/danger.json. Not drawn in the
  scope picture.
- Medial: saphenous nerve, its sartorial branch and 1-4 posteromedial branches near the joint line
  (from 5.3 cm above to 3.0 cm below it; Patterson 2019); great saphenous vein; sartorius,
  gracilis, semimembranosus and medial gastrocnemius as simple bands bounding the incision.
- Lateral: common peroneal nerve behind the biceps femoris; biceps tendon; lateral gastrocnemius;
  iliotibial band. Midline: popliteal artery, popliteal vein, tibial nerve behind the capsule.
- Check (Node test, +-5 mm): exit point of a needle through a posterior-horn longitudinal tear to the
  nearest nerve. Cadaver means (Atbasi 2019): medial 17.3 mm at 90 deg, 13.7 mm in extension;
  lateral 11 mm at 90 deg, 8 mm in extension. Report the model's numbers; if far off, ASK.
- Incision (Repair page): Medial / Lateral + position sliders (mm behind MCL or LCL; mm above or
  below the joint line). It opens in the skin. Defaults from Chahla 2016:
  - Medial: oblique vertical, adductor tubercle toward the posterior tibial plateau, ending about
    2 cm below the joint line. Work in the triangle of posteromedial capsule (front), medial
    gastrocnemius (back) and semimembranosus (below). Warn if too far back (the saphenous nerve
    runs about 5 cm behind the adductor tubercle).
  - Lateral: along the back edge of the ITB toward Gerdy's tubercle, centred on the joint line.
    Spoon between lateral gastrocnemius and posterolateral corner. Stay in front of the lateral
    gastrocnemius and above the biceps heads (common peroneal nerve).
- Spoon retractor: virtual spoon in that interval. A needle that meets it stops (safe).
  "Spoon in / out" toggle shows what happens without it.
- Assistant view: small picture beside the scope picture, looking into the wound: spoon, capsule,
  needle tips coming out, nearest danger structure and its distance (mm). A needle that touches a
  danger structure = red warning naming it.
- Knot warning on tying (Espejo-Baena 2007; Patterson 2019): incision too far back or spoon out ->
  "knot may trap sartorius / saphenous vein / saphenous nerve branch".

### R4 Inside-out in MR
- Left rod modes (Repair page + one left button cycles): Probe / IO cannula / OI needle / Grasper.
  Same rod calibration, hole lock and bone stop as the probe.
- IO cannula: virtual curved tip on the rod: anterior / middle / posterior zone, curve left or right.
- Needle: left trigger press = advance 10 mm; hold = slow advance; grip = withdraw. It leaves the
  cannula along the tip direction, then runs straight through meniscus (buzz), capsule, and out of
  the incision (assistant view). Bone and spoon stop it.
- Live text: surface, crosses tear yes / no, exit distance to the nearest danger structure.
- After 2 passes: "Make stitch". "Tie" ties all untied stitches at the current knee position.
- Any knee position. Sources differ: Chahla 2016 passes needles at 20-30 deg and ties at 90 deg;
  Atbasi 2019 found more room to the nerves at 90 deg. Show the distance so the owner can compare.
- Make testable: cannula from the opposite-side portal for a posterior horn tear aims the needle
  away from the back of the knee.

### R5 Outside-in in MR
- Physical: four windows in the small box, each with 2-3 cm foam behind and thin rubber over it:
  front wall beside the AM and AL holes (anterior horn), and side walls at the medial and lateral
  joint lines (body tears). Compute their place from the box frame, portals and skin; print a 1:1
  window template (tools/template/oiwindow.mjs) for the R2 box. Window calibration: touch the 4
  corners of each window with the scope tip (like the wall touches); saved in settings. Side windows
  match the skin only at 90 deg and in extension (figure-of-4 lays the knee on its side): say so.
- OI needle: left rod pushed through the foam = straight spinal needle through skin and capsule.
  Puncture mark in the virtual skin. Virtual tip continues inside; same bone stop, crossing checks
  and buzz rules.
- Sequence (Menge 2016): needle 1 across the tear -> "Feed suture" (end appears in the joint) ->
  rod out (needle 1 stays as a virtual needle) -> rod to Grasper -> grasper through a portal, trigger
  near the end = grab -> pull out through the portal -> needle 1 removed -> needle 2 a few mm away
  -> "Feed loop" -> grasper puts the end through the loop -> "Pull loop" -> mattress stitch ->
  "Tie over capsule" (Menge ties at 90 deg flexion).
- Hints (Rodeo 2000): lateral meniscus in flexion (peroneal nerve); posterior part of medial
  meniscus near full extension (saphenous nerve). Show distances; do not block.
- Add the infrapatellar branch of the saphenous nerve (approximate) on the anteromedial side.

### R6 Fixes and extras (after the owner's Quest tests)
- Rasp step on the tear edges; Mulberry knot option for outside-in (Rodeo 2000);
  stitch list on the Repair page; needles may push an unheld bucket-handle (Rodeo 2000).

### Files and tests
- New: js/repair.js, js/repairmath.js, js/skin.js, js/danger.js, js/oiwindow.js,
  tools/parts/skin.mjs, tools/parts/danger.mjs, tools/template/box.mjs, tools/template/oiwindow.mjs;
  Repair tab in the menu after Tear.
- Tests: tests/repair.test.mjs + tests/skin.test.mjs (Node) + one browser test per step (vr1 ... vr5).

### Sources for this module
Nelson 2013 Arthrosc Tech 2:e453 | Chahla 2016 Arthrosc Tech 5:e163 | Menge 2016 Arthrosc Tech
5:e1111 | Rodeo 2000 Instr Course Lect 49:195 | Atbasi 2019 Ulus Travma Acil Cerrahi Derg 25:555 |
Patterson 2019 Knee 26:660 | Espejo-Baena 2007 KSSTA 15:811 |
Open Knee(s) oks008 specimen page: https://simtk.org/plugins/moinmoin/openknee/oks008

## Later versions (not now)
- Repair: transtibial pullout (roots), posteromedial-portal ramp repair
  (inside-out and outside-in are now in the Repair module above).
- Partial meniscectomy with punch and shaver.

## Not in this project for now
- All-inside repair.
- Scoring and feedback.

## Build order (one small step per session)
1. Copy Kn33-box framework; convert and load oks008; fit to box; knee
   positions; bone collision. No tears. Test on Quest.
2. Tear system + common tears (A).
R1. Shared repair engine: needle passes, stitches, tie (Repair module).
R2. Skin + smaller box (1:1 template).
R3. Danger structures, posterior incision, spoon, assistant view.
R4. Inside-out in MR.
R5. Outside-in in MR (foam windows in the box).
R6. Fixes and extras (after the owner's Quest tests).
3. Root anchors + root tears (B).
4. Posterior capsule + ramp lesions (C) + transnotch / posteromedial view.

## Token-saving rules for Claude Code
- Start each session by reading only CLAUDE.md, PROGRESS.md and SPEC.md.
- In Kn33-box, search for what is needed; do not read the whole repo.
- Copy working files instead of re-writing them.
- Do one build-order step per session; stop and ask before starting the next.
- At session end: update CLAUDE.md (how the project works, key files) and
  PROGRESS.md (done / next / known problems), then tell the owner to /clear.
