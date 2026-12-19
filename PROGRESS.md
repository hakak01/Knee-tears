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

## Next
- Owner: test R1 on the Quest (see "How to test" in the session reply): debug stitches on a longitudinal tear and a
  bucket-handle, both spacings, pull with the probe, sutures in the scope picture, FPS.
- R2 (only after the owner says go): skin + smaller box (1:1 template). Then R3-R6, one per session, before step 3.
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
- Repair R1: the capsule exit uses the soft-tissue joint cavity (js/soft.js), whose wall sits 4–8 mm beyond the meniscus rim
  in this model (not a real capsule): capsule-exit distances are approximate (R3 danger-structure distances depend on it).
- Repair R1: no needle yet (R4 / R5), so warnings are on the Repair page only (scope-picture warnings come with the needles);
  stitches are not saved across a reload; the knot over the capsule is not drawn (outside the joint). The suture tube can
  pinch a little where it turns sharply (bite, free edge).
