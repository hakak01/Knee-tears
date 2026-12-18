// Browser test (IWER Quest emulator), from Kn33-box v4.5; knee-tears: oks008 (default true knee size, right knee):
// 1. "Calibrate box" with a depth error (AM touched 8 mm too near: the box turns ~10°), then WALL 1 + WALL 2 on the outside
//    of the front wall: the box turns back to the wall (js/boxmath.js wallFix), holes moved onto it; LOW-AM skipped with A.
// 2. Box page "Touch wall" alone: touches too close together are refused (box unchanged), A cancels; a good pair = 0°.
// 3. Leg holder: the tibial SHAFT lies along the front wall at 90° and in figure-of-4 (js/boxmath.js legFrame).
// 4. Extension: the patella floats off the trochlea by the "PF gap" (fluid, Position page button) and the portals sit lower.
// Run: python3 -m http.server 8123 &  node tests/v45.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const S = process.argv[2], PAGE = process.argv[3], SHOTS = process.argv[4] || null;
const IWER = fs.readFileSync(path.join(S, 'pkgs/iwer-2.8.0/package/build/iwer.min.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 900, height: 700 } });
  await ctx.route('https://cdn.jsdelivr.net/npm/**', r => {
    const m = new URL(r.request().url()).pathname.match(/^\/npm\/([^@]+)@([^/]+)\/(.*)$/);
    const dir = m && path.join(S, 'pkgs', `${m[1]}-${m[2]}`, 'package');
    if (!dir || !fs.existsSync(dir)) return r.continue();
    const f = path.join(dir, m[3]);
    r.fulfill({ path: f, contentType: f.endsWith('.wasm') ? 'application/wasm' : 'application/javascript' });
  });
  await ctx.addInitScript(IWER + `;window.__dev = new IWER.XRDevice(IWER.metaQuest3); __dev.installRuntime({ forceInstall: true });`);
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL_CONNECTION_FAILED/.test(m.text())) errors.push(m.text()); });
  const ready = async () => {
    await page.waitForFunction(() => window.__app && document.getElementById('loading').hidden, null, { timeout: 60000 });
    await page.waitForFunction(() => __app.knee.sdf && __app.parts.soft.cavity, null, { timeout: 60000 });
  };
  await page.goto(PAGE); await ready();
  const shot = async n => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n) }); };

  // ---- MR; rod + probe calibrated; controllers driven by target poses
  await page.click('#btnEnter');
  await page.waitForFunction(() => __app.renderer.xr.isPresenting && __app.xr.right && __app.xr.left, null, { timeout: 20000 });
  await page.evaluate(() => {
    const c = __app.settings.calib; Object.assign(c, { hasTip: true, hasAxis: true, tipM: [0, -0.02, -0.2], axis: [0, -0.0995, -0.995], tipRmsMM: 0.4 });
    const p = __app.settings.probe; Object.assign(p, { on: true, hasTip: true, tipM: [0, -0.02, -0.2], hasAxis: true, axis: [0, -0.0995, -0.995], lenM: 0.15, tipRmsMM: 0.5, hookDeg: 0, inScope: true });
    __app.calib.reset(); __app.rod.apply(); __app.probe.apply(); __app.S.changed(); window.__tgt = {};
    for (const h of ['left', 'right']) { const c0 = __dev.controllers[h]; c0.position.set(0, 0, 0); c0.quaternion.set(0, 0, 0, 1); }
  });
  await sleep(500);
  await page.evaluate(() => {
    const T = __app.THREE; window.__G = {};
    const st = hand => __app.xr.controllers.find(s => s.source && s.source.handedness === hand);
    for (const h of ['left', 'right']) { const g = st(h).grip; __G[h] = { p: g.position.clone(), q: g.quaternion.clone() }; }
    const loop = () => {
      for (const hand of ['left', 'right']) {
        const t = __tgt[hand]; if (!t) continue;
        const G = __G[hand], qc = t.q.clone().multiply(G.q.clone().invert()), pc = t.p.clone().sub(G.p.clone().applyQuaternion(qc));
        const c = __dev.controllers[hand]; c.position.set(pc.x, pc.y, pc.z); c.quaternion.set(qc.x, qc.y, qc.z, qc.w);
      }
      requestAnimationFrame(loop);
    };
    loop();
    window.__inst = (hand, name, tipW, dirW, rollDeg = 0) => {
      const g = __app.box._geo(name), d = new T.Vector3(...dirW).normalize();
      const q = new T.Quaternion().setFromAxisAngle(d, rollDeg * Math.PI / 180).multiply(new T.Quaternion().setFromUnitVectors(g.dir, d));
      const tipL = g.H.clone().addScaledVector(g.dir, g.L);
      __tgt[hand] = { p: new T.Vector3(...tipW).sub(tipL.applyQuaternion(q)), q };
    };
    window.toRoom = p => new T.Vector3(...p).applyMatrix4(__app.knee.group.matrix).toArray();
    window.toKnee = p => new T.Vector3(...p).applyMatrix4(__app.kneeToScan).toArray();
  });
  const press = async (btn, hand = 'right') => {
    await page.evaluate(([b, h]) => __dev.controllers[h].updateButtonValue(b, 1), [btn, hand]); await sleep(150);
    await page.evaluate(([b, h]) => __dev.controllers[h].updateButtonValue(b, 0), [btn, hand]); await sleep(150);
  };
  const touch = async p => {
    await page.evaluate(t => { __app.menu.setTab('box'); __inst('right', 'scope', t, [0, -0.2, -1]); }, p); await sleep(900); await press('trigger'); await sleep(1500);
  };
  const deg = r => r * 180 / Math.PI;
  const frameNow = () => page.evaluate(() => { const f = __app.box.frame, c = __app.settings.box.cal;
    return f && { n: f.holes.al.n, al: f.holes.al.p, am: f.holes.am.p, low: f.holes.low && f.holes.low.p, step: __app.box.step, msg: __app.box.msg,
      wallDeg: c.wallDeg, saved: __app.box.view().saved }; });

  // ---- 1. box cut for this knee (AL–AM 45 mm, LOW 45 mm below AL) on the wall z = -0.5, but AM touched 8 mm too near
  const AL = [-0.0225, 1.2, -0.5], AM = [0.0225, 1.2, -0.492], LOW = [-0.0225, 1.155, -0.5];
  const W1 = [-0.0725, 1.21, -0.5], W2 = [0.0725, 1.19, -0.5];   // ~5 cm left of AL / right of AM, on the wall
  let before = null;
  for (let k = 0; k < 2; k++) {   // (the emulator sometimes misses a touch while it is busy: one more try)
    await page.evaluate(() => { __app.settings.box.method = 'touch'; __app.settings.box.side = 'right'; __app.box.startCalibrate(); });
    for (const p of [AL, AM, LOW]) await touch(p);
    before = await frameNow();
    if (before && before.step === 'w1') break;
    console.log('     box calibration missed a touch:', await page.evaluate(() => `step ${__app.box.step} · ${__app.box.msg}`));
  }
  const yaw0 = deg(Math.acos(Math.min(1, -before.n[2])));
  ok(before.step === 'w1' && /WALL 1/.test(before.msg) && yaw0 > 8 && yaw0 < 12,
    `after LOW the box asks for WALL 1 ("${before.msg.slice(0, 60)}…"); the AM depth error turned the box ${yaw0.toFixed(1)}°`);
  await touch(W1);
  ok(await page.evaluate(() => __app.box.step === 'w2' && /WALL 2/.test(__app.box.msg)), 'WALL 1 saved, asks for WALL 2');
  await touch(W2);
  const after = await frameNow();
  const yaw1 = deg(Math.acos(Math.min(1, -after.n[2])));
  ok(after.step === 'lam' && yaw1 < 1 && Math.abs(after.wallDeg - yaw0) < 1.5,
    `after WALL 2 the box faces the wall: ${yaw1.toFixed(2)}° off (was ${yaw0.toFixed(1)}°), saved turn ${after.wallDeg}°; msg "${after.msg.slice(0, 70)}…"`);
  ok(Math.abs(after.am[2] + 0.5) < 0.0015 && Math.abs(after.al[2] + 0.5) < 0.0015 && Math.abs(after.low[2] + 0.5) < 0.0015,
    `holes moved onto the wall: AL ${(after.al[2] * 1000).toFixed(1)}, AM ${(after.am[2] * 1000).toFixed(1)}, LOW ${(after.low[2] * 1000).toFixed(1)} mm (wall at -500)`);
  await page.evaluate(() => __app.box.aButton());   // A = skip LOW-AM
  const done = await frameNow();
  ok(done.step === 'idle' && /wall touched \(\d/.test(done.saved), `A skips LOW-AM; Box page: "${done.saved.slice(0, 70)}…"`);

  // ---- 2. "Touch wall" alone (Box page button)
  await page.evaluate(() => __app.box.touchWall());
  ok(await page.evaluate(() => __app.box.step === 'w1' && __app.box.wallOnly), '"Touch wall": asks for WALL 1');
  await touch([-0.02, 1.2, -0.5]); await touch([0.02, 1.2, -0.5]);   // 40 mm apart: too close
  const bad = await frameNow();
  ok(bad.step === 'w1' && /apart/.test(bad.msg) && Math.abs(bad.n[2] - done.n[2]) < 1e-9, `touches 40 mm apart refused, box unchanged: "${bad.msg.slice(0, 60)}…"`);
  await page.evaluate(() => __app.box.aButton());
  ok(await page.evaluate(() => __app.box.step === 'idle' && !!__app.box.frame), 'A cancels "Touch wall" (box kept)');
  await page.evaluate(() => __app.box.touchWall()); await touch(W1); await touch(W2);
  const again = await frameNow();
  ok(again.step === 'idle' && Math.abs(again.wallDeg) < 0.5, `"Touch wall" on a box that already faces the wall: turned ${again.wallDeg}°`);

  // ---- 3. leg holder: tibial shaft along the front wall
  await page.waitForFunction(() => __app.box.frame && __app.kneePose.model && !__app.kneePose.moving(), null, { timeout: 20000 });
  const posAt = async (id, flex) => {
    await page.evaluate(([i, f]) => { if (f !== undefined) __app.settings.box.pose.flexDeg = f; __app.kneePose.set(i); __app.S.changed(); }, [id, flex]);
    await sleep(600); await page.waitForFunction(() => !__app.kneePose.moving(), null, { timeout: 20000 }); await sleep(600);
    return page.evaluate(() => {
      const T = __app.THREE, K = __app.knee, f = __app.box.frame, n = new T.Vector3(...f.holes.al.n), M = K.group.matrix, leg = K.leg(), tib = K.man.tibia;
      const off = v => 90 - new T.Vector3(...v).transformDirection(M).angleTo(n) * 180 / Math.PI;   // angle out of the wall plane
      const a = K.parts.patellar_cartilage.geometry.attributes.position.array, v = new T.Vector3(), F = K.sdf.fields.femur; let gap = Infinity;
      for (let i = 0; i < a.length; i += 3) { v.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(K.patMat); gap = Math.min(gap, F.dist(...K.femPoint(v.toArray()))); }
      const h = new T.Vector3(...f.holes.al.p).applyMatrix4(__app.kneeToScan).multiplyScalar(1000), pa = K.portalsNow().al;   // AL hole in the knee frame
      return { holeOff: Math.hypot(h.x - pa[0], h.y - pa[1], h.z - pa[2]), shaft: off(leg.u), plateau: off(tib.u), lean: K.leanDeg, gap: gap * 1000, now: K.portalsNow(), file: K.man.portalsMM, err: __app.box.kneeT().errMM, fluid: __app.kneePose.fluidMM };
    });
  };
  const f90 = await posAt('flex90', 90);
  ok(f90.holeOff < 0.1, `90°: the AL hole is ON the knee's AL portal (${f90.holeOff.toFixed(2)} mm, seen in the knee frame)`);
  // knee-tears: the oks008 frame's +y IS the tibial shaft (manifest shaftLeanDeg 0), so the plateau line = the shaft here
  ok(Math.abs(f90.shaft) < 1 && Math.abs(f90.plateau - f90.shaft) < 1, `90°: tibial shaft ${f90.shaft.toFixed(2)}° out of the wall plane (plateau line ${f90.plateau.toFixed(1)}°; shaft lean ${f90.lean.toFixed(1)}°)`);
  const f4 = await posAt('fig4');
  ok(Math.abs(f4.shaft) < 1, `figure-of-4: tibial shaft ${f4.shaft.toFixed(2)}° out of the wall plane`);

  // ---- 4. extension: patella off the trochlea by the PF gap; portals lower
  await page.evaluate(() => { __app.settings.box.overlay = true; __app.settings.kneeLook = 'solid'; __app.S.changed(); });
  const e6 = await posAt('ext');
  for (let i = 0; i < 3; i++) await page.evaluate(() => __app.kneePose.nextFluid());   // 6 -> 9 -> 12 -> 0
  const e0 = await posAt('ext');
  for (let i = 0; i < 2; i++) await page.evaluate(() => __app.kneePose.nextFluid());   // 0 -> 3 -> 6
  const e6b = await posAt('ext');
  ok(e6.fluid === 6 && e0.fluid === 0 && e6b.fluid === 6, `PF gap button cycles 6 → 9 → 12 → 0 → 3 → 6 mm`);
  ok(e6.gap - e0.gap > 4 && e6.gap - e0.gap < 8 && Math.abs(e6b.gap - e6.gap) < 0.3,
    `extension: patella cartilage ${e6.gap.toFixed(1)} mm off the femur with PF gap 6 (${e0.gap.toFixed(1)} mm with 0): +${(e6.gap - e0.gap).toFixed(1)} mm`);
  ok(e6.holeOff < 0.1, `extension: the AL hole is ON the knee's AL portal (${e6.holeOff.toFixed(2)} mm)`);
  // v4.4 drew the portals on the tendon with no fluid = e0 + the PF-gap-0 drop (kneemath portalDropMM(0, 0) = 3.5 mm)
  const v44 = k => e0.now[k][2] + 3.5, dz = k => v44(k) - e6.now[k][2], dF = k => e6.file[k][2] - e6.now[k][2];
  // knee-tears: js/kneemath.js PORTAL_EXT.dropMM = 0 for oks008 (a bigger drop left the scope from AL only 0.5 mm clear of
  // bone), so with the PF gap the portals stay within ~3 mm of the MRI-pose portals instead of below them
  ok(dz('al') > 2.5 && dz('am') > 2.5 && Math.abs(dF('al')) < 3 && Math.abs(dF('am')) < 3 && e6.err.al < 0.01 && e6.err.am < 10,
    `extension: portals ${dz('al').toFixed(1)} / ${dz('am').toFixed(1)} mm lower than v4.4 (AL / AM; ${dF('al').toFixed(1)} / ${dF('am').toFixed(1)} mm below the MRI-pose portals; − = above), AL still on its hole`);
  const f90b = await posAt('flex90', 90);
  ok(Math.abs(f90b.gap - f90.gap) < 0.3, `90°: no extra gap (${f90b.gap.toFixed(1)} mm, as before)`);
  if (SHOTS) {
    await posAt('ext');
    await page.evaluate(() => { const T = __app.THREE, e = new T.Vector3(0.25, 1.3, -0.45), m = new T.Matrix4().lookAt(e, new T.Vector3(0, 1.2, -0.56), new T.Vector3(0, 1, 0));
      const q = new T.Quaternion().setFromRotationMatrix(m); __dev.position.set(e.x, e.y, e.z); __dev.quaternion.set(q.x, q.y, q.z, q.w); __app.menu.panel.mesh.visible = false; __app.monitor.visible = false; });
    await sleep(800); await shot('v45-ext-side.png');
  }

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
