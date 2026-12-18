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

## Later versions (not now)
- Repair: inside-out, outside-in, transtibial pullout (roots),
  posteromedial-portal ramp repair.
- Partial meniscectomy with punch and shaver.

## Not in this project for now
- All-inside repair.
- Scoring and feedback.

## Build order (one small step per session)
1. Copy Kn33-box framework; convert and load oks008; fit to box; knee
   positions; bone collision. No tears. Test on Quest.
2. Tear system + common tears (A).
3. Root anchors + root tears (B).
4. Posterior capsule + ramp lesions (C) + transnotch / posteromedial view.

## Token-saving rules for Claude Code
- Start each session by reading only CLAUDE.md, PROGRESS.md and SPEC.md.
- In Kn33-box, search for what is needed; do not read the whole repo.
- Copy working files instead of re-writing them.
- Do one build-order step per session; stop and ask before starting the next.
- At session end: update CLAUDE.md (how the project works, key files) and
  PROGRESS.md (done / next / known problems), then tell the owner to /clear.
