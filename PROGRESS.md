# knee-tears — progress

## Done
### Step 1 (18 Dec 2026): Kn33-box framework + oks008 knee, no tears
- Copied from Kn33-box (v4.6): index.html, js/ (all), tools/parts/ (dev tools), tests/, .nojekyll, .gitignore.
- 16 oks008 STLs moved to `assets/oks008/stl/`. New `tools/parts/build_oks008.mjs`: knee.glb at full detail (515,970
  triangles, 0.8 MB), collision.glb (14,494 triangles), distance fields from the collision copies (mean error 0.06 mm).
- New `tools/parts/motion008.mjs`: oks003 robot motion fitted to oks008 (shaft flexion 2.6° to 92.3°; cartilage contact
  within 0.1 mm; contact path like oks003 × size).
- Knee placed so the box holes sit on the portals: 90° and extension AL hole = AL portal (exact), AM hole = AM portal;
  figure-of-4 LOW = AL portal, AL hole = AM portal. Calibration unchanged (bottom hole). Cut box holes 49 mm apart
  (Kn33-box knee: 45 mm). Knee positions, tour stops, drill targets re-found for oks008.
- Scope / probe stop on the new bones (distance fields + cartilage BVH).
- Haptics: only the probe on the meniscus (touch, slide > 5 mm/s, press). All other buzzes removed, except calibration
  "hold still / point captured" buzzes (needed to calibrate).
- FPS counter in the scope picture (top left: "FPS now (low of last 10 s)", green if low ≥ 70) and on the monitor.
- CREDITS.md, credit line on the in-VR Knee page and on the web page.
- Right knee only: the Left/Right button is locked (SPEC: no mirroring), also when old Kn33-box settings said left.
- Settings: own key; first start copies Kn33-box calibrations (rod, probe, box); never deletes Kn33-box's Quest anchor.
- All tests pass: 10 Node tests, 6 browser (Quest emulator) tests (step 1).

### Step 1b (18 Dec 2026): lighter parts for frame rate (owner OK; Quest FPS was 50–60)
- `build_oks008.mjs` step 5b: lighter SHOWN copies (≤ 0.05 mm from the real surface) of the fibula (43,740 -> 2,634
  triangles), quadriceps tendon (42,768 -> 2,090) and the tibial shaft below 30 mm under the joint line (tibia 35,478 ->
  23,506; the top 20,669 untouched). Shaft border locked: no crack. Femur NOT lightened (scan ends ~11 mm above the pouch).
- Knee now 422,214 triangles (was 515,970, −18 %); knee.glb 0.68 MB. Collision copies, distance fields, portals, motion
  unchanged. Soft tissue rebuilt: same, but the 18 random synovial fronds sit in slightly different spots.
- Tests: knee test counts updated; size test no longer checks the unused mesh-lean estimate. All 10 Node + 6 browser pass.
- 19 Dec: owner's Quest test (old full knee): FPS 64 with the knee hidden in the box, 67 shown (so the box copy costs
  little); Kn33-box (139k triangles) shows FPS 71. Owner OK to also lighten the MCL (21,600 -> 3,184), LCL (9,600 -> 2,230)
  and patellar tendon (43,740 -> 3,484): outside the capsule, never seen by the scope. Knee now 356,172 triangles (−31 %),
  knee.glb 0.59 MB. Ligamentum mucosum 34.1 -> 34.4 mm (fat pad follows the tendon). All tests pass. PR to main opened.

### Step 2A (19 Dec 2026): tear system + radial, vertical longitudinal, bucket-handle (SPEC section A, first 3 tears)
- Build (`tools/parts/tears.mjs` + `tearcut.mjs`, new dev package `cdt2d`; part of `npm run build`): 18 pre-cut meshes
  (3 types × medial / lateral × anterior horn / body / posterior horn) in `models/knee/tears/<type>-<m|l>-<ant|body|post>.glb`
  (1.6 MB in all) + `models/knee/tears.json` (cut numbers). Each is the FULL-detail meniscus (42–43k triangles) slit along a
  vertical cut surface (closed surface, both torn faces filled), torn faces and edges frayed (radial: blocky fibre ends;
  longitudinal / bucket: ridges along the fibres). Per vertex (in the mesh's TEXCOORD_0): how much it moves + its place along the tear.
  - Radial: from the free edge through 60 % of the width; each lip opens on its own (elastic wedge, 2.6 mm gap per lip).
  - Vertical longitudinal: 18 mm long at 78 % of the width (peripheral); the inner part lifts 22° and slides 3 mm inward.
  - Bucket-handle: long tear (both horns to body) at 66 % of the width; displaced = the handle rolls 60° and follows a path
    through the intercondylar notch beside the cruciates (each 1 mm section moves as a block, ends attached).
- Runtime: `js/tear.js` (load / show / reset, probe drag, femur push-out of the handle), `js/tearmath.js` (maths, Node-tested).
  The torn mesh replaces the meniscus in the room knee and the scope copy (`knee.setMeniscus`), still slides with flexion
  (`knee.menHook`). Probe touch / stop use the torn shape (`parts.menTouch`): the gap is free, the moved part is solid.
  Probe tip touches a torn part -> it is held and follows the tip; tip > 3 mm away -> let go. Radial / longitudinal spring
  back; bucket-handle settles in place or in the notch (whichever is nearer; a pulse when it passes half way).
- Haptics: buzz only for the probe on meniscus or a torn part; also while a held torn part moves (> 4 mm/s).
- Menu: new Tear tab (after Knee): type (No tear / Radial / Longitudinal / Bucket-handle in place / displaced), Medial /
  Lateral, Anterior horn / Body / Posterior horn, Reset tear, No tear, live status line. Choice saved (`settings.tear`).
- Tests: new `tests/tear.test.mjs` (169 checks) and `tests/v2a.test.cjs` (browser: Tear page, radial drag, bucket pull,
  reset, no tear). All 11 Node + 7 browser tests pass. Calibration, box holes, knee positions, scope code untouched.

### Step 2B (19 Dec 2026): flap, horizontal cleavage, complex / degenerative (rest of SPEC section A)
- Same tear system as 2A (pre-cut full-detail meniscus, per-vertex weights, probe drag, torn-shape touch). New builder
  `tools/parts/tears2b.mjs` (called by `tears.mjs`): 18 more meshes (flap / horiz / complex × medial / lateral × anterior horn /
  body / posterior horn), `models/knee/tears/` now 36 files (3.1 MB), `tears.json` 36 entries. Part A's 18 files and
  entries are byte-identical (checked). `node tears.mjs <type>` rebuilds one type and updates only its tears.json entries.
  - Flap: a 7 mm tongue of the inner edge (up to 4 mm / 55 % of the width deep), cut obliquely from the free edge to its
    base. STARTS FLIPPED 180° UNDER the meniscus: on top only a gap in the free edge shows (where the flap was). The fold line leans 0–22° toward
    the flap (chosen per tear) so the hidden flap tucks ≥ 96 % under the meniscus instead of poking out past the free edge.
    The probe takes it (from under the free edge) and pulls it out; it settles out or under, whichever is nearer (one pulse
    at half way), like the bucket-handle.
  - Horizontal cleavage: a 20 mm split at mid-thickness from the free edge, up to 9 mm (65 % of the width) deep; a thin
    fish-mouth line on the edge. The probe takes the upper leaf ONLY from inside the split (not from on top) and lifts it up
    to 25° (edge rises 2–4 mm); let go = it springs back. The lifted leaf stops at the femoral condyle: it may press 1 mm
    into the cartilage, no more (`js/tear.js` `_femurCap`, `LEAF_SQUASH_M`); in the start position that allows about half
    the lift, valgus / figure-of-4 should give more.
  - Complex / degenerative: worn, irregular free edge over 26 mm (up to 1.2 mm eaten away, wavy), fibrillated surface near
    it, and 4 small radial tears 3–4 mm deep, close together, slanted differently. Each tear's lips open on their own
    (as the radial tear). The touch distance follows the worn edge (the worn-away tissue is free).
- `js/tearmath.js`: flap / horizontal (bend about a hinge axis, bistable flap, horizontal takes only in the split), complex
  (clefts + worn edge). `js/tear.js`: new types / names / status lines, femur stop for the leaf; Draco rounding of the
  weight snapped to 0 for 2B tears (only the torn part is rewritten). Menu Tear page: third row Flap / Horizontal / Complex
  (rows below moved down), how-to text for each. Settings accept the new types. `tools/parts/tearcut.mjs`: horizontal
  (sheet) cuts, crack front with corners, full torn-face grid (opt-in, so 2A files do not change).
- Tests: `tests/tear.test.mjs` 333 checks (36 tears; flap hidden / pulled out / flips back; leaf taken only in the split,
  lifted, gap free; complex worn edge free, one cleft opens alone), new browser `tests/v2b.test.cjs` (Tear page fits, flap
  pull-out, leaf lift + femur stop, complex cleft, choice kept after reload). All 11 Node + 8 browser tests pass.
  Calibration, box holes, knee positions, scope code, part A tears untouched.

### Extra (19 Dec 2026, owner request): PM horn knee position (posteromedial access)
- New 5th knee position "PM horn" (Position page; left stick press cycles 90° -> extension -> valgus -> figure-of-4 -> PM horn):
  10° flexion to start (PM −5° / +5° buttons, or left stick up / down while in it), full valgus stress (Stress button, shared
  with Valgus), tibia turned OUT (Turn out 0 / 5 / 10 / 15 / 20°, default 10°), MCL pie-crust on / off (default off). Same
  holes as valgus (AL + AM, or TOP + TOP-AM when both are cut). Settings: `pose.pmFlexDeg`, `erDeg`, `pieCrust`.
- Model: oks003 motion row at that flexion; the femur turns IN on the tibia (= tibia out) about the tibial long axis through
  the middle of the two contact centres; then the valgus turn about the lateral contact (oks003 laxity); pie-crust adds an
  extra turn that lifts the medial side 3 mm (Han 2020 BMC Musculoskelet Disord: 2.5 -> 5.7 mm at 20° under valgus; Erdem
  2021 Arthrosc Sports Med Rehabil: +3.2 mm mean); the lateral condyle is then re-seated on the tibia (as in the table row).
- Numbers (Node test): medial opening 10° 2.7 mm (turn-out 0) / 2.1 mm (10°) / 1.0 mm (20°); pie-crust adds 2.7–3.1 mm
  (10°: 5.8 / 4.9 mm). In this model turning the tibia out moves the medial femoral condyle ~3.6 mm back over the posterior
  horn (the medial plateau comes forward) and slightly narrows the medial gap: valgus + pie-crust do the opening. Owner to judge.
- Position page: 5 position buttons (size 17), PM horn row, texts moved down (also fixes the cut ligament line and notes).
- Tests: motion test +7 checks (defaults, = Valgus with no turn / pie-crust, 10° turn about the tibial axis, gaps, pie-crust
  +3 mm, no bone overlap, blending), box test +1 (holes), new browser `tests/vpm.test.cjs` (page layout / label fit, PM horn,
  +5°, stick, pie-crust, turn-out, kept after reload); phase2 test: stick press now passes PM horn before 90°.
  All 11 Node + 9 browser tests pass. Calibration, box holes of the other positions, tears, scope code untouched.

### Repair R1 (19 Dec 2026): shared repair engine (SPEC "Repair module" R1)
- `js/repairmath.js` (maths, Node-tested) + `js/repair.js` (in the app). A needle pass = a path of points (knee frame); the
  engine walks it (0.2 mm steps) through the tear-aware meniscus distance and records: where it enters / leaves the meniscus,
  the surface entered (upper = femoral, lower = tibial, or edge), whether it crosses the tear (through the inner part AND the
  rim; radial: through both lips), the bite on each side (mm from the tear), the angle to the tear line (90 = straight
  across), the capsule exit (where it passes the joint-cavity wall + 2 mm; approximate) and skin exit (empty until R2).
- Stitch = 2 passes: vertical (one upper + one lower within 2 mm along the tear), horizontal (both on one surface), else
  oblique; a stitch holds only if both passes cross the tear. Spacing to the neighbours shown, aim 3–5 mm (Chahla 2016;
  Menge 2016). Tie = all untied stitches: tissue within 2.5 mm along the tear of a tied stitch is held closed (then free again
  over 0.5 mm, so the mesh does not crack); the probe cannot take held tissue, but still lifts the parts between stitches that
  are > 5 mm apart. A tied bucket-handle springs back instead of flipping into the notch. Bucket-handle passes count only when
  it is reduced. Stitches belong to the active tear: Reset tear, a new tear or No tear removes them.
- Sutures: thin blue tubes (2-0, 0.3 mm) drawn in the room knee and in the scope picture. Each suture point follows the
  nearest meniscus vertex on its side of the tear (slides with flexion; an untied suture stretches across an opened tear).
  Vertical stitch: the loop between the upper and lower bites wraps round the inner part's free edge.
- Haptics ready for R4 / R5: buzz only while a needle tip is inside the meniscus and moving (not wired yet: no needle).
- Repair tab (after Tear; the 10 tabs are narrower, 14 px labels): status, stitch list (kind, tied, bites, angle, spacing),
  live warnings (spacing outside 3–5 mm, pass misses the tear, bucket out of place), Debug: 3 stitches (3 vertical stitches
  across the middle of a longitudinal tear or a bucket-handle in place, tied), Debug spacing 4 / 6 / 8 mm, Tie, Remove last
  stitch, Reset tear.
- Debug stitch numbers (all 12 longitudinal / bucket-handle tears): inner bite 3.0 mm, rim bite 1.4–3.8 mm, 90°, 4.5–8 mm of
  meniscus per pass, capsule exit 6–20 mm past the meniscus.
- `js/tearmath.js`: the hold (`m.hold`); without stitches everything is as before (tear test unchanged, 333/333).
- Tests: new `tests/repair.test.mjs` (178 checks) and browser `tests/vr1.test.cjs` (tabs / page fit, debug stitches, sutures in
  room + scope, hold vs probe drag at 4 and 8 mm, remove / reset / new tear, bucket displaced vs in place, radial pass, buzz).
  All 12 Node + 10 browser tests pass. Calibration, holes, knee positions, scope code, tear meshes untouched.

### Repair R2 (19 Dec 2026): skin + the smaller box (SPEC "R2 Skin and the smaller box")
- Skin source: option 2 (made-up envelope). The oks008 MRI could not be checked from here (simtk.org blocked in this
  session); see Next. `tools/parts/skin.mjs` (part of `npm run build`, ~30 s) -> `models/knee/skin.glb` (51,904 triangles,
  27,122 points, 0.96 MB, no Draco) + `skin.json`. A smooth surface round the bones, cartilage, menisci, ligaments, patellar
  and quadriceps tendons (thin layer: patella 5 mm, tibial tubercle / shin ~2.6 mm, sides 6–8 mm; male 40 y, BMI 20), with a
  made-up smooth back of the knee; y −74 to +116 mm, flat cut ends showing skin edge, fat, muscle and a bone ring (cortex +
  marrow; femur on top, tibia below). Patella, patellar tendon, tibial tubercle and joint lines show through. Smallest gap
  part -> skin (MRI pose) 2.6 mm (tibia); all 16 parts inside. Stab incisions (5 mm, vertical, red wound edges) exactly on
  the AL and AM portals (the skin is dimpled in 5 / 2 mm there).
- Bends with the knee (`js/skin.js`, `js/skinmath.js`): each skin point follows tibia / femur / patella by a smooth
  "heat spread" of weights (leg end = tibia, thigh end = femur, skin over the kneecap = patella, incisions = the patellar
  tendon there) and dual-quaternion blending; once the knee has arrived, points closer than 3 mm to a bone or meniscus are
  pushed out and each push is spread to the skin round it (a bulge, not a spike); the incisions are pinned onto the portals
  as the app moves them (`knee.portalsNow`), so they stay on the box holes. Nothing pokes through in any of the 5 positions
  (smallest gap: 90° 1.0 mm, figure-of-4 0.1 mm (MCL, which sags outward in the model), others 2.6 mm). Incisions within
  0.2 mm of the portals.
- Look (Knee page): Knee solid / see-thru / hidden (as before) + Skin shown / see-thru / hidden + Prep + drape ON/off +
  Tone light / medium / dark. Skin shown = the knee inside is not drawn (fewer triangles; in MR you see a knee over the real
  box). Prep + drape: iodine-stained, wet-looking skin, blue drapes over the thigh and leg ends. Room view only: the scope
  picture is pixel-identical with the skin shown or hidden (browser test). Saved in `settings.skin`.
- Repair engine: a pass now gets its skin exit (`analysePass` env.skinHit = `skin.hit`, first crossing along the needle,
  up to 150 mm past the path): e.g. inside-out through the medial body tear: capsule 7 mm, skin 16 mm past the meniscus.
- Smaller box: `tools/template/boxfit.mjs` places the knee in all 5 positions exactly as the app does and finds every
  cavity point a tip can reach (straight line from the AL or AM portal clear of bone, cartilage and menisci, inside the box).
  `tools/template/box.mjs` -> `docs/box_template.pdf` (7 A4 pages, 1:1: instructions, front wall with AL / AM / LOW, back,
  left, right, floor, optional lid; glue tabs, fold lines, 50 mm check ruler on every page) + `docs/box_template.json`.
  INSIDE SIZE 174 wide × 171 high × 108 deep mm (guess was 140 × 150 × 120). AL 84 mm from the left wall and 81 mm below the
  top; AM 49 mm right of AL (41 mm from the right wall); LOW 49 mm below AL (41 mm above the floor). Walls set by: left =
  figure-of-4 (the pouch swings left), right = extension, top = 90° (pouch on top of the femur), floor + back = PM horn.
  Closest reachable point to a wall 10.1 mm. The skin (90°, extension) sits inside the side walls. Hole size: not in the
  code; cut the same size as the present box (template: centre cross + 6/8/10/12 mm guide circles). No code change for the
  box: calibrate it once (Box page).
- Tests: new `tests/skin.test.mjs` (file, closed surface, all parts inside, skin maths, 5 positions: nothing pokes through,
  incisions on the portals, stretch; repair skin exit; the box: ≥ 10 mm everywhere) and browser `tests/vr2.test.cjs` (Knee
  page fit, room view only, knee inside hidden, scope picture identical, 5 positions, looks, repair skin exit, kept after
  reload). `tools/parts/kneeglb.mjs` + readSkin, surfaceGap. Calibration, holes, knee positions, scope code, tears untouched.
  `tests/v2b.test.cjs` now waits 800 ms before its reload (settings save 300 ms after a change; it reloaded too early).
  All 13 Node tests and all 11 browser tests pass (19 Dec 2026).

### Repair R3 (19 Dec 2026): danger structures, posterior incision, spoon, assistant view (SPEC "R3")
- APPROXIMATE anatomy (from cadaver studies; Open Knee(s) has no nerves / vessels / muscles); said so on the Knee and Repair
  pages. `tools/parts/danger.mjs` (part of `npm run build`, ~3 s) -> `models/knee/danger.json` (77 kB): 16 structures as
  centre lines placed by angle round the leg, height and depth under the made-up skin: nerves (yellow, 2-3 mm: saphenous
  nerve + 3 posteromedial branches leaving it 42 mm above to 20 mm below the joint line (Patterson 2019: +53 to −30 mm),
  common peroneal nerve behind the biceps, tibial nerve), vessels (5-7 mm: great saphenous vein, popliteal artery (red) and
  vein (blue)), muscles / tendons as flat bands (sartorius, gracilis, semimembranosus, medial and lateral gastrocnemius,
  ITB, biceps). Kept ≥ 1 mm inside the skin, off the bones, and nerves / vessels ≥ 3.5 mm off the posterior capsule (room
  for the spoon). Also a posterior capsule patch (joint-cavity wall + 2 mm, 95° to 265° round the back, y −14 to +26 mm).
- They bend with the knee like the skin (`js/dangermath.js` poseDanger: skin weights, dual quaternion) and glide back with
  flexion (up to 10°, an ASSUMPTION tuned so the needle-exit distances match Atbasi at 90°); once the knee has arrived they
  are pushed off the bones and pulled inside the skin (~30 ms Node). Room view + assistant view only, never the scope.
- Needle exit to nerve (needle from the opposite portal through a posterior horn tear; trunk distance from the capsule
  exit), model vs Atbasi 2019 cadaver: medial (saphenous) 18.1 vs 17.3 mm at 90°, 13.5 vs 13.7 mm in extension; lateral
  (common peroneal) 11.3 vs 11 mm at 90°, 8.5 vs 8 mm in extension. All within ±5 mm; more room at 90° as Atbasi.
- Repair page (bottom half): Incision off / Medial / Lateral, Spoon IN / out, Danger shown / hidden, Back − / Back + / Up − /
  Up + (5 mm steps; back 0-40 mm behind the MCL / LCL, up −20 to +20 mm from the joint line), incision text, where to work,
  Assistant view ON / off, nearest structure. Defaults (Chahla 2016): medial 10 mm behind the MCL, 5 mm up (oblique,
  adductor tubercle -> posteromedial tibia: ends ~2 cm below the joint line); lateral 5 mm behind the LCL on the joint line
  (along the back of the ITB toward Gerdy). 50 mm long, opens 9 mm in the skin (skin shader cut, red edge). Warnings:
  medial "too far back" when within 10 mm of the saphenous nerve / branches / vein (from 20 mm behind the MCL); lateral
  "near the common peroneal nerve" within 10 mm (from 20 mm behind the LCL). Saved in `settings.repair`.
- Spoon: a malleable retractor (30 × 40 mm) lying 1 mm on the posterior capsule under the wound (slid 20° further back);
  a needle that meets it stops (`analysePass` env.spoon; js/repairmath.js `outside`). Debug stitches through the posterior
  horn: 6/6 stop on it (medial and lateral), stopped needles ≥ 1.3 mm from any nerve / vessel; spoon out: they reach
  the skin and pass through the saphenous structures. Needles outside the meniscus drawn as thin steel rods.
- Assistant view: a small picture (320 px) beside the scope picture on the OR monitor looking into the wound (spoon,
  capsule, structures, needles) + nearest danger structure and distance; red "NEEDLE TOUCHES the ..." when one touches.
- Tie: knot warning when the incision is too far back or the spoon is out and a needle passed near the sartorius /
  saphenous vein / branch (lateral: common peroneal nerve / biceps).
- Tests: new `tests/danger.test.mjs` (file, sizes, Patterson branches, 5 positions inside skin / off bone, Atbasi, incisions,
  warnings, spoon stops, knot) and browser `tests/vr3.test.cjs` (Repair page buttons, structures not in the scope, incision
  opens the skin, sliders, spoon in / out, knot warning, assistant board + picture, lateral, kept after reload).
  Calibration, holes, knee positions, scope code, tear meshes untouched. APP_VERSION 0.6.0.
  All 14 Node tests and all 12 browser tests pass (19 Dec 2026).

### Repair R4 (19 Dec 2026): inside-out cannula + needle in MR (SPEC "R4")
- Left rod modes: Probe / IO cannula (new Needle page, opened from the Repair page "Inside-out ▸", or a SHORT press of Y;
  holding Y still leaves MR). OI needle and Grasper buttons are there but greyed: they come with R5. Same rod calibration,
  box hole lock and bone stop as the probe (the cannula's curved end replaces the hook). Saved: `settings.repair.rod`, `.io`.
- IO cannula: the end bends to the LEFT or RIGHT (Curve button; roll the controller to aim it). Zone buttons: Anterior 10°,
  Middle 25°, Posterior 45° over the last 8 / 10 / 12 mm. These angles are APPROXIMATE: zone-specific cannulas are
  sold for anterior / middle / posterior zones (Arthrex ZoneNavigator, Stryker Sharpshooter) but no angles are published.
  Drawn in the room and in the scope picture (steel).
- Needle: left trigger press = 10 mm out of the cannula tip; trigger held = slow (8 mm/s); left grip held = pull back
  (40 mm/s) into the cannula. Its line is fixed in the knee at the first press (it is in tissue); moving the cannula then only
  warns. Straight on through the meniscus (buzz only while its tip is in the meniscus and moving), capsule, out of the skin /
  incision (assistant view). Bone and the spoon stop it. Drawn in the room, the assistant view and the scope picture.
- Live text (Needle page + scope monitor): needle length, surface entered, crosses the tear yes / no, bites, nearest danger
  structure on its way out (or red "TOUCHES the ..."). The pass is recorded by itself once the needle has crossed the
  meniscus and left the joint (capsule passed) or met the spoon. When it is 10 mm out of the skin (or on the spoon) the
  assistant takes it (0.8 s) and the next needle is loaded. After 2 passes: Make stitch; Tie = all untied stitches at the knee
  position now. Knee position shown with Chahla 2016 (needles at 20-30°, tie at 90°) and Atbasi 2019 (more room at 90°).
- "Make testable" (Node, Valgus 25°): medial posterior horn: from the OPPOSITE portal (AL) the needle points 40° away from
  straight back and passes 32.4 mm from the popliteal artery; from AM 5°, 29.9 mm. Lateral posterior horn: from AM 36.5°,
  22.1 mm from the popliteal vein; from AL −1°, 12.9 mm from the tibial nerve. At 90° and in the MRI pose (extension) the
  medial femoral condyle covers the medial posterior horn: a straight line from AL grazes it (use Valgus, as Chahla).
- Example pass (Node + browser, Valgus, cannula tip 2-4 mm in front of the meniscus, AL direction): upper surface, crosses
  the tear, bites 0.6 / 3.7 mm, 68° to the tear, capsule 6-8 mm and skin 13-20 mm past the meniscus, nearest the saphenous
  nerve branch ~8 mm; spoon in: stops on it at ~16 mm. Two such needles at different heights = a horizontal stitch.
- Tests: new `tests/inside.test.mjs` (cannula curve, straight needle, bone / spoon stop, a real pass through the medial
  posterior horn tear at Valgus, buzz only in the meniscus, the assistant takes it, stitch, spoon, opposite vs same portal,
  speed) and browser `tests/vr4.test.cjs` (Needle page fit, short Y, zone / curve, cannula in the AL hole: trigger / hold /
  grip, two passes -> Make stitch -> Tie, buzz, spoon, bone, back to probe, kept after reload). APP_VERSION 0.7.0.
  Calibration, holes, knee positions, scope code, tear meshes untouched.
  All 15 Node tests and all 13 browser tests pass (19 Dec 2026).

### Repair R5 (20 Dec 2026): outside-in in MR (SPEC "R5")
- 4 foam windows in the small box (template `docs/oiwindow_template.pdf`, 1:1, page 1 = how to make them; made by
  `tools/template/oiwindow.mjs` from the knee placement): Front-AL 30 × 30 mm (left of AL, anterior horn of the lateral
  meniscus), Front-AM 30 × 30 mm (right of and below AM, anterior horn of the medial meniscus), Medial 55 × 60 mm on the
  RIGHT wall and Lateral 50 × 60 mm on the LEFT wall (bodies). Cut-out + foam block inside + thin rubber outside.
- Where they fit: front windows at 90°; side windows at 90° (and the medial one at Valgus). In extension the joint line lies
  at / in front of the front wall, and in figure-of-4 the knee turns: there the side windows do NOT match the virtual skin
  (the app says so on the Outside-in page). Window calibration (Outside-in page): touch the 4 corners with the scope tip +
  right trigger (A = cancel); saved with the box; without it the template places are used.
- Left rod modes: Probe / IO cannula / OI needle (thin straight spinal needle) / Grasper (jaws; left trigger = close).
  Short Y cycles all 4. Outside-in page: from the Repair page "Outside-in ▸".
- OI needle: pushed through a window it turns about the window crossing (like a box hole), never a box hole; the virtual
  needle goes on inside the knee; bone (and cartilage) stops it. Buzz only while its tip moves in the meniscus. Skin
  puncture mark where it enters the skin. Live text (page + scope monitor): window, surface, crosses the tear, bites,
  nearest danger structure.
- Sequence (Menge 2016): needle 1 -> Feed suture -> Grasper through AL / AM, trigger at the end (within 5 mm) = grab ->
  pull out of the portal (needle 1 removed) -> needle 2, 3-5 mm away -> Feed loop -> grasper puts the end through the loop
  -> Pull loop = mattress stitch -> Tie over capsule (Menge ties at 90°). Hints (Rodeo 2000): lateral meniscus in flexion,
  medial posterior / body nearer extension: shown, never blocks.
- New danger structure: infrapatellar branch of the saphenous nerve (APPROXIMATE, anteromedial, below the joint line in
  front). It is now the nearest nerve for medial passes: OI medial window ~1-7 mm (by the line), IO medial posterior horn 6.8 mm at 90°
  (was the saphenous branch 14.7 mm). Atbasi trunk numbers unchanged.
- Node examples (tests/outside.test.mjs, longitudinal tears): Medial window at 90° -> medial body: bites 5.7 / 1.1 mm,
  90° to the tear, skin puncture 8.5 mm from the window; Lateral window -> lateral body: 5.4 / 1.6 mm, puncture 56.8 mm
  from the window (air gap: the made-up lateral skin lies far inside the wall); Front-AM -> medial anterior: 5.1 / 1.5 mm;
  Front-AL -> lateral anterior: 4.3 / 1.5 mm; Medial at Valgus: 4.9 / 1.5 mm. Two needles 5 mm apart = horizontal
  mattress stitch that holds. Lateral window at Valgus: no clear line (valgus closes the lateral side).
- Tests: new `tests/outside.test.mjs` and browser `tests/vr5.test.cjs` (page fit, short Y, outlines, OI needle held at the
  window, buzz in / out, live text, Feed suture, grasper in AL + jaws, grab / pull out (grasper tip simulated at the end),
  needle 2, Feed loop, Pull loop -> holding stitch -> Tie, bone stop, window calibration, kept after reload).
  APP_VERSION 0.8.0. Calibration method, holes, knee positions, scope code, tear meshes untouched.
  vr3 now expects 17 structures; vr4 waits up to 3 s for the assistant (slow emulator frames).
  All 16 Node tests and all 14 browser tests pass (20 Dec 2026).

### Extra (20 Dec 2026, owner request): pull the knee out of the box (handle, zoom, tibia part)
- A handle (amber ball + ring + label) floats over the knee, 7 cm above the top of the box. Laser on it + grip (EITHER hand;
  the laser and a dot show on it; it wins over the menu panel when it is nearer): the knee comes out as it is (position,
  Knee look, skin solid / see-through / hidden, tear, stitches, nerves / vessels) and moves + turns with the hand. Let go: it
  floats there. Grab the handle again to move it. While one hand holds it, the other hand's grip with its laser on the knee
  (or the handle, or the controller near the knee) = both hands: apart = bigger, together = smaller (×0.5 .. ×5); the label
  shows the zoom. Let go with the knee centre within 10 cm of its place in the box: it glides home (0.4 s), true size.
  Every MR session starts with the knee in the box.
- Knee page "Pull out: knee / tibia" (`settings.pull.part`). Tibia: only the tibia part comes out (tibia, fibula, both menisci
  with the tear, both tibial cartilages, ACL, PCL, MCL, LCL, the danger nerves / vessels); the femur, patella, their
  cartilages, patellar tendon and quadriceps tendon stay in the box exactly where they were. Skin and the scope's joint
  lining (soft tissue) hide while the tibia part is out.
- Scope and probe work on the knee in the air: an instrument in no hole stops on it from its own handle (js/boxmode.js free
  stop), the scope picture works, the probe takes torn parts. Zoomed: the stop works in room size (distances × zoom).
- Code: `js/pullmath.js` (maths, Node-tested), `js/pull.js` (handle, holding, zoom, glide home), `js/xr.js` (both grips:
  `onSqueeze`; laser targets: `getTargets`, `s.aim`), `js/knee.js` / `js/kneeparts.js` `setAway(D)` (femur side drawn in the
  box; femur + patella left out of the stop / touch while away), `js/kneemath.js` toKnee (zoomed placement), main.js wiring.
- Tests: new `tests/pull.test.mjs` (28 checks) and `tests/vpull.test.cjs` (browser: handle, one hand, both hands ×2, scope +
  probe stop in the air, glide home, tibia part, whole knee with solid skin). All Node + browser tests pass.

### Fine-tune the rods on the real rods (owner request 20 Dec 2026, like the hip simulator's "Fine-tune tool")
- New "Fine-tune" page: Rod page "Fine-tune the scope on the real rod" (scope) or Probe page / Needle page / Outside-in page
  "Fine-tune" (left rod: probe hook, IO cannula, OI needle and grasper are one real rod, so one fine-tune). The Rod or Probe
  tab stays lit. While the page is shown in MR the rod is drawn bright and see-through on top (yellow tip ball, yellow arrow
  = which way "+" goes).
- GRAB (as the hip simulator): hold the OTHER hand's trigger (laser off the panel) and move that hand: the bright rod moves
  with it as if held; lay it on the real rod, let go = keep (saved). Scope: LEFT trigger; left rod: RIGHT trigger.
- STEPS: 5 rows with − / + buttons, or either thumbstick up / down on the chosen (▶) row: along the rod, up / down,
  left / right (as you see it now), hand end up / down, hand end left / right (turn about the tip). 1 mm / 0.5°, coarse
  5 mm / 2°. Undo (last 30), Reset to calibration. While the page is shown the thumbsticks do not flex the knee / turn the
  hook / light post, and the left trigger does not drive the IO needle / grasper jaws.
- Saved as `adjMM` (tip shift, grip frame mm) + `adjDeg` (tilt / turn about the tip) in settings.calib (new) and
  settings.probe (existed, had no page). New tip calibration clears the shift, new direction calibration clears the turn.
  Hand swap: the fine-tune goes with the controller (baked in when copied the first time).
- Code: `js/finetunemath.js` (maths, Node-tested), `js/finetune.js` (FineTune: bright copy, grab, sticks, undo), menu page
  `tune`, `js/rod.js` apply (fine-tune on top; `rod.untuned`), `js/probemath.js` effective / baseOf (same maths as the
  scope; the old tilt / turn formula is replaced: old saved probe angles, if any, now mean slightly different turns),
  `js/hands.js`, `js/calibration.js`, main.js wiring.
- Tests: new `tests/finetune.test.mjs` (24 checks) and `tests/vtune.test.cjs` (browser: page, buttons, stick, grab with each
  hand, IO trigger off, layout). phase1, phase3, v4, vr4, vr5 pass (vr4 once failed on timing, passed on a re-run and
  without the change).

### Fine-tune made like the hip simulator (owner request 20 Dec 2026: "arrows in 3 dimensions + the stick button")
- The 5 head-based rows are gone. Now, as the hip's toolcal.js: three coloured arrows at the rod tip, fixed to the rod as held
  (they turn with the hand): red = right of the rod, green = up, blue = along the rod (out). The chosen arrow is big (45 mm),
  the others small (25 mm). A white ring at the tip = the chosen turn: red ring = tilt (hand end up / down), green ring =
  swing (hand end left / right); a yellow arrow at the hand end shows which way "+" turns it.
- Sticks: ROD hand (scope: right; left rod: left) stick up / down = tip 1 mm along the chosen arrow (up = the way it
  points); ROD-hand stick press or B / Y = next arrow (red -> green -> blue). OTHER hand stick up / down = turn 0.5° about
  the tip round the ring; its stick press or B / Y = next ring. Hold a grip while stepping = 5 mm / 2°. Grab (other hand's
  trigger) unchanged. Panel: arrow / ring buttons in their colours with − / +.
- On the Fine-tune page: left stick press does not change the knee position, short Y does not change the left rod, grips do
  not grab the monitor / pull-out handle / pull back an IO needle.
- Tests: tests/finetune.test.mjs (arrows, move / turn steps) and tests/vtune.test.cjs (buttons, stick press, B, Y, grip =
  coarse, stick up on each hand, knee / rod mode unchanged, grab) pass; vpull, vr5 pass. vr4 fails here the same way on
  the code before this change (slow emulator, ~10 FPS: timing), so not caused by it.

### Panel clean-up + grip moves the monitor or the panel (owner request 20 Dec 2026)
- Drill and Tour tabs removed from the panel (8 tabs now, a little wider). js/tri.js / js/tour.js stay in the code but are not
  run (no drill / tour lines on the monitor). Right trigger / A no longer have drill / tour jobs.
- Grip (EITHER hand) with that hand's laser on the OR monitor or on the menu panel = grab it; it follows the controller,
  stays upright and faces you; let go = it stays (the monitor is also saved, as before). If the laser crosses both, the nearer
  one. The laser + dot now also show on the monitor (the scope hand's laser used to show only on the panel).
- Not grabbed: on the Fine-tune page (grip = coarse steps there); with the LEFT hand while its grip is a tool grip (probe in a
  box hole, inside-out needle out, outside-in needle / grasper); while the knee is pulled out (2nd grip = zoom); when the
  laser hits the pull-out handle first. Before, only the left grip could move the monitor and the panel could not be moved.
- Tests: new tests/vgrab.test.cjs (no Drill / Tour tabs; right grip moves the monitor, saved; left grip moves the panel;
  not on the Fine-tune page; not with the OI needle in the left hand). tests/phase3.test.cjs: tour test removed, the drill
  test kept only as a probe-in-the-joint check at the same 5 spots.
- Fix (v0.9.1, owner: "unable to move the screen or menu"): the pull-out knee handle won the laser even when it was BEHIND
  the monitor, so the grip went to the handle. Now the nearer one wins. vgrab test 2b checks both ways. Version shown on the
  web page is now v0.9.1 (to check the Quest has the new code).

### Pull-out handle moved + touch grab (owner request 20 Dec 2026)
- The handle used to float right over the knee and blocked the view. Now it sits on the line of the femoral shaft, ~3 cm past
  the top end of the femur scan (knee frame, femur as built: (−11, 140, 27) mm; js/pullmath.js FEMUR_HANDLE_MM), so it moves
  with the knee position. In the box it is kept at least 3 cm above the box top (outside the box, reachable). Out of the box
  it stays on the femur line (× zoom). In the emulator at 90°: 11.8 cm sideways from the knee centre, 3 cm above the box.
- Version on the web page now v0.9.2.
- Grab by touch: put the controller on the handle (within 6 cm, PULL.touchR) and squeeze the grip; the laser still works too.
  The ball lights up when the controller is close. A 2nd hand on the handle by touch also counts (zoom).
- Tests: tests/pull.test.mjs (handle point, follows flexion, above the box, off the joint, out = femur line) and
  tests/vpull.test.cjs (handle place in the app; touch grab without the laser; back home) pass; vgrab still passes.

### Scope page clean-up (owner request 21 Dec 2026)
- Removed from the Scope page: "Post … (reset)", "Lens looks AWAY / TOWARD post" (the lens now ALWAYS looks away from the
  post, as a real scope), "Monitor here", monitor "Size" (fixed 600 mm wide), the "Lens to surface …" line. The page is
  closed up (no gaps). The help line "X = panel here · grip … · hold B / Y = leave" under every page is gone, and the X button
  no longer brings the panel (it is still put in front of you at each start; grip moves it). Hold B / Y still leaves MR.
  A keeps its calibration jobs on the Rod / Box / Probe / Outside-in pages. Old saved lensAway / widthM are ignored.
- Version v0.9.3. Tests: phase2 (checks the removed buttons are gone) and vgrab pass.

### Scope marker on the monitor (owner request 21 Dec 2026)
- Checked against a real scope: light post up (12 o'clock) -> the 30° lens looks DOWN (was already right) -> the marker
  (small black notch at the picture edge) must be at the BOTTOM (6 o'clock). It was at the top (on the post side): fixed
  (js/scope.js setLens: marker opposite the post, i.e. on the side the lens looks to). It still turns round the picture
  as the post turns (post 3 o'clock -> lens looks left -> marker at 9 o'clock).
- Version v0.9.4. Test: phase2 now checks post 12 -> looks down + marker 6 o'clock, post 3 -> looks left + marker 9; passes.

## Next
- Owner: on the Quest, point at the monitor or the panel and hold the grip to move it (either hand). Tell me if it is easy.
- Owner: try Fine-tune on the Quest (now hip style): scope and probe; arrows, stick press / B / Y to change arrow or ring,
  sticks to step, grip = coarse, grab with the other hand. Tell me: arrows easy to see? step sizes right?
- Owner: check the new pull-out handle place (femur shaft end, above / behind the box) and the touch grab on the Quest.
- Owner: test the pull-out on the Quest: grab the handle with each hand, zoom with both, scope + probe on the knee in the
  air, tibia part. Tell me: handle place / size OK? 10 cm "goes home" distance OK? FPS while it is out (zoomed).
- Owner: test R2 on the Quest (see "How to test" in the session reply): skin look in each position, prep + drape, tone,
  incisions on the holes, FPS with the skin shown. Judge the skin's length (cut ends) and the look at 90° (crease behind).
- Owner: print docs/box_template.pdf (100 %), build the smaller box, recalibrate (Box page). Tell me the hole size you cut.
- oks008 MRI skin (SPEC R2 option 1): simtk.org is blocked in this session. If the owner wants it: download the oks008 MRI
  from the Open Knee(s) project on simtk.org (oks008 "MRI" image files) and upload them; then rebuild the skin from it.
- Owner: test R3 on the Quest (see "How to test" in the session reply): incision medial / lateral, sliders, spoon, assistant
  view, debug stitches on a posterior horn tear with the spoon in / out, FPS with the structures shown.
- Owner: test R4 on the Quest (see "How to test" in the session reply). Tell me: cannula bends (10 / 25 / 45°) right?
  needle speed (10 mm a press, 8 mm/s held)? Is the needle easy to see in the scope picture? FPS with the needle out.
- Owner: print docs/oiwindow_template.pdf (100 %), cut the 4 windows, foam + rubber, calibrate each window (Outside-in
  page), test R5 on the Quest. Tell me: window places right? needle feel / buzz? grasper easy to aim at the end / loop?
- R6 (only after the owner says go). Then step 3.
- Owner: test R1 on the Quest (if not done): debug stitches, both spacings, pull with the probe, sutures in the scope picture.
- Owner: try the PM horn position on the Quest (medial posterior horn view with / without turn-out and pie-crust). If the
  turn-out should pivot elsewhere (e.g. more medial), or a different default, say so (js/kneemotion.js stressedAt, posefit PM).
- Owner: test steps 2A + 2B on the Quest (see "How to test" in the session reply): each tear type, both menisci, FPS while
  probing (complex and horizontal tears move more vertices than a flap).
- Step 3 (after R1-R6, only after the owner says go): root anchors + root tears (SPEC section B, LaPrade types 1–5).
- Owner (from step 1): check FPS with the scope IN the joint. If < 72, ideas (ASK first): Knee look HIDDEN in MR, smaller
  scope picture, more lightening.

## Known problems / notes
- Motion is oks003's robot data fitted to oks008 (no oks008 motion data): fine for positions, not exact for oks008.
- At 90° the patella front sits ~7 mm in front of the AL-hole wall plane (oks003: ~0): anatomy of oks008; tests allow it.
- Extension: portal drop set to 0 mm (`PORTAL_EXT.dropMM`); a bigger drop left the scope only 0.5 mm clear of bone from AL.
- LCL nearly isometric at 90° (tests no longer demand it slack). Medial plica touches the condyle (−0.4 mm).
- Fat-pad tint: most fat-pad points do not map back at 90° (same in Kn33-box with oks003, not new).
- Drill test (v43) is timing-sensitive in the emulator; two drill targets were moved so the probe hook reaches them.
- The left-knee code is still in js/ (copied, unused); the tests still exercise it directly.
- Quest anchor is shared per site (hakak01.github.io) with Kn33-box: knee-tears uses it but only deletes its own.
- Tears: the displaced bucket-handle folds over itself a little where it turns at its ends (1–3 % of its surface; looks like
  crumpled tissue). At the MRI pose the displaced handle sits 1–2.4 mm into the femoral condyle; the app pushes it out
  along the femur each time the knee moves. Transit (half way) looks stretched near the ends: it is only seen while pulling.
- Tears: the probe touch near a moved torn part costs more (~12 µs per check in Node, ~50 µs desktop Chrome; the box stop
  asks ~50× per frame): check FPS on the Quest while probing a displaced handle.
- Tears are pre-made for the true knee size and scaled with "average man" size (×0.95) at load (fine: all scaled alike).
- 2A radial tears: Draco rounds the "does not move" weight to a tiny non-zero number, so ALL ~21k meniscus vertices (and
  their normals) are rewritten when a lip moves (only ~7k need it). 2B snaps these to 0; 2A was left as it was (owner's
  rule). A one-line fix in `js/tear.js` `_geometry` if the radial tear lowers FPS: ASK the owner first.
- Flap: the base folds 180° in 1.2 mm, so the fold looks like a rounded knuckle (edges near the base stretch 2–4 mm). The
  hidden flap lies up to ~1–2 mm inside the tibial cartilage in places (the meniscus is not lifted); not seen.
- Horizontal: with the split closed its torn faces lie inside the meniscus (the touch sees solid there except at the mouth,
  where the probe can enter). The leaf stop only checks ~16 points along the leaf (its highest when lifted).
- `node tears.mjs plan` still draws only the 2A cut lines.
- Repair R2: the skin is MADE UP (no MRI skin): a smooth envelope + thin layer, smooth made-up back of the knee. At 90° /
  figure-of-4 the skin above the kneecap stretches ×4–5 (a few tiny triangles over the fibular head ×7) and the back of the
  knee creases (folds over itself a little, like a real crease). The MCL comes to 0.1 mm under the skin in figure-of-4 (the
  model's slack MCL sags outward; the skin is pushed off bones + menisci only). The thigh skin passes through the back wall
  of the small box at 90° and the leg out of the front in extension (drawn only; nothing real there).
- Repair R2: when the knee arrives in a position the skin is pushed off the bones once (~60 ms in Node; maybe ~150 ms on the
  Quest: a short hitch). While it moves only the bend is computed. Check FPS on the Quest.
- Repair R2: skin exit = the needle's straight line (R4 / R5 needles are curved / flexible: they will give the path).
- Repair R1: the capsule exit uses the soft-tissue joint cavity (js/soft.js), whose wall sits 4–8 mm beyond the meniscus rim
  in this model (not a real capsule): capsule-exit distances are approximate (R3 danger-structure distances depend on it).
- Repair R1: stitch warnings are on the Repair / Needle pages (R4: the live needle's warnings are also in the scope picture);
  stitches are not saved across a reload; the knot over the capsule is not drawn (outside the joint). The suture tube can
  pinch a little where it turns sharply (bite, free edge).
- Repair R3: the danger structures are APPROXIMATE (placed by hand from cadaver studies round a made-up skin). The flexion
  glide (10°) is an assumption tuned to Atbasi's 90° numbers. The made-up back-of-knee skin is thin (capsule to skin 3-10
  mm), so structures are close to the capsule; at 90° / figure-of-4 some muscle bands press up to ~2 mm onto bone.
- Repair R3: the spoon is fixed to the tibia (as built) and follows the capsule patch; one needle that leaves the capsule
  only ~3 mm under the skin may pass its edge. Capsule = joint-cavity wall + 2 mm (approximate, as R1).
- Repair R4: the cannula zone angles are APPROXIMATE (no published geometry). The needle leaves the cannula tip STRAIGHT
  (real nitinol needles follow the curve, then run straight: the same here, as the curve ends at the tip). The cannula on the
  meniscus does not buzz and does not move torn parts (probe only); needles do not push an unheld bucket-handle (R6).
- Repair R4: a pass counts once it has left the joint even if it misses the tear (the stitch then warns "does not cross").
  Vertical stitches from the front need the lower needle under the inner part (cannula tip low); two needles from AL at
  different heights both enter the upper surface = horizontal stitch. No skin puncture marks yet (R5).
- Repair R4: live pass analysis ~8 times a second while the needle moves (0.1-0.3 ms in Node): check FPS on the Quest. In
  the emulator (slow frames, dt capped 0.1 s) the held-trigger advance is slower than 8 mm/s; on the Quest it is real time.
- Repair R5: window places come from the template knee placement; the side windows only match the virtual skin at 90° /
  Valgus. The lateral skin is ~57 mm inside the lateral window (air gap: the needle runs in air first). The grasper "grab"
  needs its drawn tip within 5 mm of the suture end / loop (tested in the browser with a simulated tip; check on the Quest
  that it is reachable through AL / AM). The OI suture, loop and grasper do not push torn parts. IPBSN course APPROXIMATE.
- Repair R3: the assistant view renders every 2nd frame (320 px, extra draw calls): check FPS on the Quest with an incision
  open; turn it off on the Repair page if FPS drops.
- Pull-out: while the TIBIA part is out, the femur in the box does not stop instruments (only the tibia part does), and the
  bucket-handle / menisci keep the shape the femur gave them. "Probe to joint" (Box contact page) also lets the probe pass
  the front of the knee in the air. Zoomed, the soft-tissue push and the torn-part drag distances are knee mm (× zoom in
  the room). The handle is not in the scope picture. The femur side's touch in the box comes back when the part is home.

