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

## Next
- Owner: test step 2A on the Quest (see "How to test" in the session reply): each tear type, both menisci, FPS while probing.
- Step 2B (only after the owner says go): flap, horizontal cleavage, complex / degenerative tears (rest of SPEC section A).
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
