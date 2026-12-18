// Browser test (IWER Quest emulator), Kn33-box v4.0 fixes from the first headset test, in a box like the user's:
// AL–AM 67 mm (wider than this knee's 49 mm portals (knee-tears: oks008), v4.3), no TOP / TOP-AM, a LOW hole far from its place (176 mm from AL).
// 1. AL portal exactly on the AL hole (AM misses by the spacing difference, with a warning that says how far apart to cut).
// 2. Figure-of-4: MEDIAL side up (not the LOW hole's way), right and left knee.
// 3. Extension: flat on its back, patella up, foot toward the user (leg holder: femur level into the box); 45° half way.
// 6. v4.4: the inside of the box comes from the rod direction (AL, AM, LOW all on the front wall); Exit MR button (press
//    twice) on every panel page. Left knee in the same box: AL portal on AM; figure-of-4 on LOW-AM + AM once LOW-AM is added.
// 4. Hand swap (Probe page): scope follows the LEFT controller, probe the RIGHT; panel words swap; swap back restores.
// 5. Probe rotation: probe-hand thumbstick left / right turns the hook; turning the controller about the shaft in a hole too.
// Run: python3 -m http.server 8123 &  node tests/v4.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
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
  await ctx.addInitScript(IWER + `;window.__dev = new IWER.XRDevice(IWER.metaQuest3); __dev.installRuntime({ forceInstall: true });` +
    // v4.2: these checks are written for the TRUE-size knee (AL–AM 35 mm); KNEE_SIZE=sawbone runs them on the default size
    `if (!localStorage.getItem('knee-tears-settings-v1')) localStorage.setItem('knee-tears-settings-v1', JSON.stringify({ box: { kneeSize: '${process.env.KNEE_SIZE || 'true'}' } }));`);
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL_CONNECTION_FAILED/.test(m.text())) errors.push(m.text()); });
  await page.goto(PAGE);
  await page.waitForFunction(() => window.__app && document.getElementById('loading').hidden, null, { timeout: 60000 });
  await page.waitForFunction(() => __app.knee.sdf, null, { timeout: 60000 });
  const shot = async n => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n) }); };
  /** Headset view from above the front of the box (like the user's photos), panel + monitor hidden, then back. */
  const boxShot = async n => {
    if (!SHOTS) return;
    const keep = await page.evaluate(() => { const T = __app.THREE, e = new T.Vector3(0.0, 1.62, -0.12), m = new T.Matrix4().lookAt(e, new T.Vector3(0, 1.17, -0.56), new T.Vector3(0, 1, 0));
      const q = new T.Quaternion().setFromRotationMatrix(m), P = __dev.position, Q = __dev.quaternion, k = { p: [P.x, P.y, P.z], q: [Q.x, Q.y, Q.z, Q.w], pv: __app.menu.panel.mesh.visible, mv: __app.monitor.visible };
      __dev.position.set(e.x, e.y, e.z); __dev.quaternion.set(q.x, q.y, q.z, q.w); __app.menu.panel.mesh.visible = false; __app.monitor.visible = false; return k; });
    await sleep(400); await shot(n);
    await page.evaluate(k => { __dev.position.set(...k.p); __dev.quaternion.set(...k.q); __app.menu.panel.mesh.visible = k.pv; __app.monitor.visible = k.mv; }, keep); await sleep(200);
  };

  // ---- MR; rod + probe calibrated; controllers driven by target poses (PHYSICAL hand -> wanted grip pose)
  await page.click('#btnEnter');
  await page.waitForFunction(() => __app.renderer.xr.isPresenting && __app.xr.right && __app.xr.left, null, { timeout: 20000 });
  await page.evaluate(() => {
    const c = __app.settings.calib; Object.assign(c, { hasTip: true, hasAxis: true, tipM: [0, -0.02, -0.2], axis: [0, -0.0995, -0.995], tipRmsMM: 0.4 });
    const p = __app.settings.probe; Object.assign(p, { on: true, hasTip: true, tipM: [0, -0.02, -0.2], hasAxis: true, axis: [0, -0.0995, -0.995], lenM: 0.15, tipRmsMM: 0.5, hookDeg: 0 });
    __app.calib.reset(); __app.rod.apply(); __app.probe.apply(); __app.S.changed();
    const T = __app.THREE; window.__tgt = {};
    for (const h of ['left', 'right']) { const c0 = __dev.controllers[h]; c0.position.set(0, 0, 0); c0.quaternion.set(0, 0, 0, 1); }
  });
  await sleep(500);
  await page.evaluate(() => {
    const T = __app.THREE; window.__G = {};
    const st = hand => __app.xr.controllers.find(s => s.source && s.source.handedness === hand);   // physical hand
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
    /** Physical hand holds instrument geo ('scope' | 'probe'): its tip on tipW, pointing dirW, rolled by rollDeg about the shaft. */
    window.__inst = (hand, name, tipW, dirW, rollDeg = 0) => {
      const g = __app.box._geo(name), d = new T.Vector3(...dirW).normalize();
      const q = new T.Quaternion().setFromAxisAngle(d, rollDeg * Math.PI / 180).multiply(new T.Quaternion().setFromUnitVectors(g.dir, d));
      const tipL = g.H.clone().addScaledVector(g.dir, g.L);
      __tgt[hand] = { p: new T.Vector3(...tipW).sub(tipL.applyQuaternion(q)), q };
    };
  });
  const press = async (btn, hand = 'right') => {
    await page.evaluate(([b, h]) => __dev.controllers[h].updateButtonValue(b, 1), [btn, hand]); await sleep(150);
    await page.evaluate(([b, h]) => __dev.controllers[h].updateButtonValue(b, 0), [btn, hand]); await sleep(150);
  };
  const touch = async p => {   // right trigger acts on the page shown: the Box page
    await page.evaluate(t => { __app.menu.setTab('box'); __inst('right', 'scope', t, [0, -0.2, -1]); }, p); await sleep(900); await press('trigger'); await sleep(1500);
  };

  // ---- the user's box: AL left, AM 67 mm to the right (right knee), LOW 176 mm from AL (not below it), no LOW-AM / TOP
  const AL = [-0.0335, 1.2, -0.5], AM = [0.0335, 1.2, -0.5], LOW = [0.1425, 1.2, -0.5];
  const calBox = async low => {
    await page.evaluate(() => { __app.menu.setTab('box'); __app.settings.box.method = 'touch'; __app.box.startCalibrate(); });
    for (const p of [AL, AM, low]) await touch(p);
    await page.evaluate(() => { __app.box.aButton(); __app.box.aButton(); });   // A = skip the wall (v4.5), A = skip LOW-AM
  };
  await page.evaluate(() => { __app.settings.box.side = 'right'; });
  await calBox(LOW);
  ok(await page.evaluate(() => !!(__app.box.frame && __app.box.step === 'idle' && __app.box.frame.holes.low && !__app.box.frame.holes.lam && !__app.box.frame.holes.tam)),
    'box like the user\'s: AL–AM 67 mm, LOW 176 mm from AL, no LOW-AM / TOP / TOP-AM');
  ok(await page.evaluate(() => __app.box.frame.inBy === 'rod' && __app.box.frame.holes.al.n[2] < -0.99), 'v4.4: the inside of the box found from the rod direction (not from the head)');
  ok(await page.evaluate(() => /LOW is 176 mm off the line straight below AL/.test(__app.box.view().dist)), 'Box page warns: LOW not straight below AL');
  await page.waitForFunction(() => __app.kneePose.model && !__app.kneePose.moving(), null, { timeout: 15000 });

  const posAt = async (id, flex) => {
    await page.evaluate(([i, f]) => { if (f !== undefined) __app.settings.box.pose.flexDeg = f; __app.kneePose.set(i); __app.S.changed(); }, [id, flex]); await sleep(1600);
    return page.evaluate(() => {
      const T = __app.THREE, k = __app.knee, p = __app.box.kneeT(), tib = __app.knee.leg();   // v4.5: the tibial SHAFT frame (leg holder)
      const dir = v => new T.Vector3(...v).transformDirection(k.group.matrix).toArray();
      const fem = new T.Vector3(0, 1, 0).transformDirection(k.femMat).transformDirection(k.group.matrix).toArray();
      return { site: p.site, err: p.errMM, warn: p.warn, text: p.text, place: __app.box.placeText(), patella: dir(tib.e1), medial: dir(tib.e2), prox: dir(tib.u), femur: fem,
        det: k.group.matrix.determinant(), al: p.portals.al };
    });
  };
  const v3 = a => a.map(x => x.toFixed(2)).join(', ');

  // 1. AL portal exactly on the AL hole
  const f90 = await posAt('flex90', 90);
  ok(f90.site === 'front' && f90.err.al < 0.1 && Math.abs(f90.err.am - 18) < 3, `90°: AL portal ${f90.err.al.toFixed(1)} mm from the AL hole, AM ${f90.err.am.toFixed(1)} mm (67 − 49 mm)`);
  ok(f90.warn && /holes are 67 mm apart, this knee's portals 49 mm/.test(f90.text) && /Cut a new AM hole 49 mm from AL/.test(f90.text), `warning: "${f90.text}"`);
  ok(f90.prox[1] > 0.99 && f90.patella[2] > 0.99 && f90.femur[2] < -0.95, `90°: tibia hangs, patella toward you, femur into the box (${v3(f90.femur)})`);
  await page.evaluate(() => __app.menu.setTab('box')); await shot('v4-box-90.png'); await boxShot('v4-view-90.png');

  // 3. extension: flat on its back, patella up, foot toward the user, femur still level into the box
  const ext = await posAt('ext');
  ok(ext.site === 'front' && ext.patella[1] > 0.99 && ext.prox[2] < -0.99 && ext.err.al < 0.1, `extension (no TOP-AM): flat on its back, patella UP (${v3(ext.patella)}), foot toward you, AL on its hole`);
  ok(ext.femur[2] < -0.95 && Math.abs(ext.femur[1]) < 0.25, `extension: femur lies level into the box (${v3(ext.femur)})`);
  ok(/patella faces up/.test(ext.place) && /foot points toward you/.test(ext.place), `Pos page: "${ext.place}"`);
  await page.evaluate(() => __app.menu.setTab('pose')); await shot('v4-ext.png'); await boxShot('v4-view-ext.png');
  const vg = await posAt('valgus');
  ok(vg.site === 'front' && vg.patella[1] > 0.8, `valgus (${await page.evaluate(() => __app.settings.box.pose.valgusFlexDeg)}° flexion): nearly flat, patella up (${v3(vg.patella)})`);
  const f45 = await posAt('flex90', 45);
  ok(Math.abs(f45.patella[1] - 0.707) < 0.03 && Math.abs(f45.patella[2] - 0.707) < 0.03 && f45.femur[2] < -0.9, `45°: patella half way (${v3(f45.patella)}), femur still into the box`);

  // 2. figure-of-4: medial side up (the far LOW hole is not used)
  const f4 = await posAt('fig4');
  ok(f4.site === 'front' && f4.medial[1] > 0.99 && f4.patella[2] > 0.99 && f4.err.al < 0.1, `figure-of-4: MEDIAL side UP (${v3(f4.medial)}), front toward you, scope hole AL exact`);
  ok(f4.femur[2] < -0.95, `figure-of-4: femur still into the box (${v3(f4.femur)})`);
  ok(/medial side up/.test(f4.place) && /cut a LOW hole 4[4-9] mm straight below AL/.test(f4.place) && /Your LOW hole is 176 mm from AL, not straight below it: calibrate the box again/.test(f4.place), `Pos page: "${f4.place}"`);
  await shot('v4-fig4.png'); await boxShot('v4-view-fig4.png');
  // with a LOW hole where it belongs (box calibrated again): scope in LOW, probe in AL, still medial up
  await calBox([AL[0], AL[1] - 0.045, AL[2]]);
  const f4b = await posAt('fig4');
  ok(f4b.site === 'low' && f4b.medial[1] > 0.99 && f4b.err.al < 0.1 && f4b.err.am < 5 && /Scope in LOW, probe in AL/.test(f4b.place),
    `figure-of-4 on LOW (45 mm below AL): medial up, AM portal ${f4b.err.am.toFixed(1)} mm from the AL hole`);
  // knee-tears: the app is locked to the right knee; left-knee checks test the copied placement code only.
  // v4.4 left knee in the SAME box: AL portal on AM; figure-of-4 turns on AM until LOW-AM is added, then lies on LOW-AM + AM
  await page.evaluate(() => { __app.settings.box.side = 'left'; __app.S.changed(); });
  const L4 = await posAt('fig4'), Le = await posAt('ext'), L9 = await posAt('flex90', 90);
  ok(L4.det < 0 && L4.medial[1] > 0.99 && L4.err.al < 0.1 && L4.site === 'front' && /cut a LOW-AM hole 4[4-9] mm straight below AM \(Box page: Add LOW-AM\)/.test(L4.place),
    `left knee figure-of-4 (no LOW-AM): mirrored, MEDIAL side UP (${v3(L4.medial)}), hint "${L4.place}"`);
  ok(Le.det < 0 && Le.patella[1] > 0.99 && Le.prox[2] < -0.99, 'left knee extension: flat, patella up, foot toward you');
  ok(L9.det < 0 && L9.medial[0] < -0.99 && L9.femur[2] < -0.95 && /AL portal exactly on the AM hole/.test(L9.text), `left knee 90°: medial to your left, femur into the box: "${L9.text}"`);
  await page.evaluate(() => __app.box.setHole('lam')); await touch([AM[0], AM[1] - 0.045, AM[2]]);
  const L4b = await posAt('fig4');
  ok(L4b.site === 'low' && L4b.det < 0 && L4b.medial[1] > 0.99 && L4b.err.al < 0.1 && L4b.err.am < 5 && /Scope in LOW-AM, probe in AM/.test(L4b.place),
    `left figure-of-4 on LOW-AM (45 mm below AM): medial up, AM portal ${L4b.err.am.toFixed(1)} mm from the AM hole`);
  await page.evaluate(() => { __app.settings.box.side = 'right'; __app.S.changed(); });
  await posAt('flex90', 90);

  // 4. hand swap
  const before = await page.evaluate(() => ({ calib: JSON.stringify(__app.settings.calib.tipM), probe: JSON.stringify(__app.settings.probe.tipM) }));
  await page.evaluate(() => { __app.menu.setTab('probe'); __app.menu.pages.probe.find(i => i.label === 'Probe hand: LEFT').onPress(); });
  await sleep(600);
  const sw = await page.evaluate(() => ({ swap: __app.settings.hands.swap, scopeHand: __app.xr.right.source.handedness, probeHand: __app.xr.left.source.handedness,
    trackSrc: __app.rodTrack.src && __app.rodTrack.src.source.handedness, words: __app.menu.panel.words('Probe hand: LEFT'), side: __app.menu.panel.words('Side: Left knee') }));
  ok(sw.swap && sw.scopeHand === 'left' && sw.probeHand === 'right' && sw.trackSrc === 'left', 'hand swap: scope follows the LEFT controller, probe the RIGHT');
  ok(sw.words === 'Probe hand: RIGHT' && sw.side === 'Side: Left knee', `panel words swap hands only ("${sw.words}", "${sw.side}")`);
  // the scope (now in the left hand) goes into AL and is locked there
  await page.evaluate(([a]) => __inst('left', 'scope', [a[0], a[1] - 0.01, a[2] - 0.06], [0, -0.15, -1]), [AL]); await sleep(1500);
  ok(await page.evaluate(() => __app.box.cur.scope.id === 'al' && __app.rodMount.visible), 'swapped: scope in the LEFT hand enters the AL hole');
  await page.evaluate(() => __app.menu.pages.probe.find(i => i.label === 'Probe hand: LEFT').onPress()); await sleep(600);
  const back = await page.evaluate(() => ({ swap: __app.settings.hands.swap, scopeHand: __app.xr.right.source.handedness, calib: JSON.stringify(__app.settings.calib.tipM), probe: JSON.stringify(__app.settings.probe.tipM) }));
  ok(!back.swap && back.scopeHand === 'right' && back.calib === before.calib && back.probe === before.probe, 'swap back: scope RIGHT again, each controller\'s calibration back');

  // 5. probe rotation: probe in AM (LEFT hand), thumbstick right turns the hook; turning the controller about the shaft too
  await page.evaluate(([a]) => __inst('right', 'scope', [a[0], a[1] - 0.01, a[2] - 0.05], [0, -0.15, -1]), [AL]);
  const hookDir = () => page.evaluate(() => { const P = __app.probe, T = __app.THREE; P.apply();
    const c = P.group.localToWorld(P.cornerL.clone()), t = P.tipWorld(new T.Vector3()); return { h: t.sub(c).normalize().toArray(), id: __app.box.cur.probe.id, deg: __app.settings.probe.hookDeg }; });
  const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180 / Math.PI;
  const am = [AM[0], AM[1], AM[2]], pd = [-0.25, -0.2, -1];
  // pull the probe out of the box first (it was in AL as the swapped scope), then into AM
  await page.evaluate(([h]) => __inst('left', 'probe', [h[0] + 0.01, h[1] + 0.008, h[2] + 0.04], [-0.25, -0.2, -1], 0), [am]); await sleep(2000);
  await page.evaluate(([h]) => __inst('left', 'probe', [h[0] - 0.01, h[1] - 0.008, h[2] - 0.04], [-0.25, -0.2, -1], 0), [am]); await sleep(2500);
  const h0 = await hookDir();
  ok(h0.id === 'am', `probe (LEFT hand) in the AM hole, hook ${h0.deg}°`);
  await page.evaluate(() => __dev.controllers.left.updateAxes('thumbstick', 1, 0)); await sleep(500);
  await page.evaluate(() => __dev.controllers.left.updateAxes('thumbstick', 0, 0)); await sleep(400);
  const h1 = await hookDir();
  ok(h1.deg > 20 && h1.deg < 120 && Math.abs(ang(h0.h, h1.h) - h1.deg) < 5 && h1.id === 'am', `left thumbstick right 0.5 s: hook turned ${h1.deg}° (${ang(h0.h, h1.h).toFixed(0)}° in the room), saved`);
  ok(await page.evaluate(() => __app.settings.box.pose.id === 'flex90' && Math.round(__app.settings.box.pose.flexDeg) === 90), 'stick left / right does not change the flexion');
  await page.evaluate(() => { __app.settings.probe.hookDeg = 0; __app.S.changed(); }); await sleep(300);
  const r0 = await hookDir();
  await page.evaluate(([h, d]) => __inst('left', 'probe', [h[0] - 0.01, h[1] - 0.008, h[2] - 0.04], d, 60), [am, pd]); await sleep(1500);
  const r1 = await hookDir();
  ok(r1.id === 'am' && Math.abs(ang(r0.h, r1.h) - 60) < 8, `controller turned 60° about the shaft in the AM hole: hook turned ${ang(r0.h, r1.h).toFixed(0)}°`);
  await page.evaluate(() => __app.menu.setTab('probe')); await shot('v4-probe.png');

  // v4.1: Exit MR button on every panel page: the 1st press only asks, the 2nd leaves MR
  const exitBtn = () => page.evaluate(() => {
    const it = __app.menu.pages.box.find(i => i.type === 'button' && /exit/i.test(typeof i.label === 'function' ? i.label() : i.label));
    if (it) it.onPress(); return { has: !!it, label: it ? it.label() : '', on: !!__app.xr.session };
  });
  await page.evaluate(() => __app.menu.setTab('box'));
  const e1 = await exitBtn(); await sleep(500);
  const e1b = await page.evaluate(() => ({ on: !!__app.xr.session, label: __app.menu.pages.box.find(i => i.type === 'button' && /again/i.test(typeof i.label === 'function' ? i.label() : '')) ? 'again' : '' }));
  await shot('v4-exit.png');
  ok(e1.has && e1b.on && e1b.label === 'again', 'Exit MR, 1st press: still in MR, the button says "Press again to exit"');
  await exitBtn(); await sleep(1500);
  ok(await page.evaluate(() => !__app.xr.session && !document.getElementById('btnEnter').hidden), 'Exit MR, 2nd press: MR ended, the page shows Enter MR again');

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
