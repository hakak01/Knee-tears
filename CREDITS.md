# Credits

## Knee anatomy (assets/oks008/stl/, models/knee/)
**Open Knee(s) Development Team, Open Knee(s) (doi:10.18735/b0zv-n395), CC BY 4.0.**

- Specimen **oks008** (right knee, male, 40 years): the 16 smoothed surface meshes `oks008_*LVTIT*.stl` in
  `assets/oks008/stl/` (femur, tibia, fibula, patella, femoral / tibial / patellar cartilage, medial and lateral meniscus,
  ACL, PCL, MCL, LCL, patellar tendon, quadriceps tendon). Project page: https://simtk.org/projects/openknee
- Licence: Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/
- Changes made here (tools/parts/build_oks008.mjs): mm -> metres, one rigid move of all 16 parts together into the app's
  knee frame (no part moved relative to another, no mirroring, no change of size or shape), saved as Draco-compressed glTF
  at full detail (515,970 triangles). Added: simplified invisible copies for the bone / meniscus checks (collision.glb),
  signed distance fields (knee_sdf.bin), portal points and numbers (manifest.json), soft tissue built around these surfaces
  (soft.glb, soft.json, soft_cavity.bin, tools/parts/soft.mjs: synovium, fat pad, plica, ligamentum mucosum are modelled
  shapes, not scanned). knee-tears repair R2: a skin built round these surfaces (skin.glb, skin.json,
  tools/parts/skin.mjs: a modelled envelope, not the scanned skin) and the box template (docs/box_template.pdf, made from the
  joint cavity and the knee placement by tools/template/box.mjs). knee-tears repair R3: APPROXIMATE danger structures
  (danger.json, tools/parts/danger.mjs: nerves, vessels, muscles and tendons drawn as tubes / bands placed round these
  surfaces from cadaver studies, not scanned; Open Knee(s) has none): Atbasi Z et al. Ulus Travma Acil Cerrahi Derg
  2019 (doi:10.14744/tjtes.2019.UTD-99690; needle exit to nerve distances); Patterson DC et al. Knee 2019 "No safe zone"
  (doi:10.1016/j.knee.2019.02.010; saphenous branches); Chahla J et al. 2016 (inside-out repair approaches).

## Knee motion (models/knee/motion.json)
Derived from the **Open Knee(s) oks003** joint mechanics data (passive flexion 0–90°, simVITRO robot; laxity limits from
the oks003 envelope data), as used in Kn33-box (tools/motion/oks003_motion.json), then fitted to the oks008 bones by
tools/parts/motion008.mjs (scaled to oks008's size, femur seated on the oks008 tibial cartilage).
- Copyright: Open Knee(s) Development Team. The oks003 data are shared under **CC BY-SA 3.0**
  (https://creativecommons.org/licenses/by-sa/3.0/), so `models/knee/motion.json` and `tools/motion/oks003_motion.json`
  are shared under CC BY-SA 3.0 too. This does not change the licence of the rest of the app.
- Methods: Grood ES, Suntay WJ. J Biomech Eng 1983;105:136–144 (joint coordinate system); Iwaki H, Pinskerova V,
  Freeman MAR. J Bone Joint Surg Br 2000;82:1189–1195 (flexion facet centres); Vedi V et al. J Bone Joint Surg Br
  1999;81:37–41 (meniscal movement). Average knee size (Knee size "average man"): Mahfouz M et al. Clin Orthop Relat Res
  2012;470:172–185.
- Reference for the project: Erdemir A. Open Knee: open source modeling and simulation in knee biomechanics.
  J Knee Surg 2016;29:107–116.

## Code from Kn33-box
The app (index.html, js/), the dev tools in tools/parts/ (except build_oks008.mjs and motion008.mjs, which are new) and
the tests are copied from **Kn33-box** (https://github.com/hakak01/Kn33-box, same author; it took much of its code from
Kn33-arthos and hip-fracture-vr, same author). Changes for knee-tears are marked "knee-tears" in the code comments.

## Software
- three.js 0.176.0 (MIT) and three-mesh-bvh 0.9.1 (MIT): loaded from jsDelivr (Draco decoder from the same three.js).
- Dev tools only (tools/parts, not used by the app): glTF Transform 4.5.1 (MIT), draco3dgltf 1.5.7 (Apache-2.0),
  meshoptimizer 0.22.0 (MIT), three.js 0.176.0, three-mesh-bvh 0.9.1.
- Tests only: Playwright, IWER 2.8.0 (Immersive Web Emulation Runtime, MIT).
