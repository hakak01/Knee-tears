// Browser test (IWER Quest emulator), Kn33-box phase 1: knee files load, desktop view, MR entry, box calibration (touch),
// knee placed with its portals on AL / AM, fulcrum lock, rod-tip distance to bone, LEFT knee mirror, own settings key.
// Helpers (grip driver, button press) are from Kn33-arthos tests/box.test.cjs.
// Run: python3 -m http.server 8123 &  node tests/phase1.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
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

  // ---- knee files
  const k = await page.evaluate(() => ({ parts: Object.keys(__app.knee.parts).length, n: __app.knee.man.numbers, fields: Object.keys(__app.knee.sdf.fields),
    portals: __app.settings.box.portals, s: __app.knee.man.scale, txt: document.getElementById('numbers').textContent, vis: __app.knee.group.visible }));
  ok(k.parts === 16 && k.vis, `16 knee parts loaded and shown (desktop; oks008 + fibula, quadriceps tendon)`);
  ok(['femur', 'tibia', 'patella', 'menisci'].every(f => k.fields.includes(f)), 'SDF fields femur, tibia, patella, menisci');
  ok(/AL–AM \d/.test(k.txt) && /True oks008/.test(k.txt) && /size/.test(k.txt), 'web page shows the knee numbers + size');
  ok(Math.abs(Math.hypot(...k.portals.al.map((x, i) => x - k.portals.am[i])) - k.n.alAmMM * k.s) < 0.2 * k.s, `settings.box.portals = the knee's portals (AL–AM ${(k.n.alAmMM * k.s).toFixed(1)} mm, size ×${k.s.toFixed(2)})`);
  // SDF sense: 4 mm above the medial plateau is outside the tibia, 15 mm below it inside
  const sd = await page.evaluate(() => { const F = __app.knee.sdf.fields, s = __app.knee.man.scale; return { j: F.tibia.dist(0.018 * s, 0.004 * s, 0), t: F.tibia.dist(0.018 * s, -0.015 * s, 0) }; });
  ok(sd.j > 0 && sd.t < 0, `tibia field: above the medial plateau outside (${(sd.j * 1000).toFixed(1)} mm), 15 mm below it inside (${(sd.t * 1000).toFixed(1)} mm)`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'desk-right.png') });
  // knee-tears: right knee only, no mirroring (SPEC.md): the side button is locked
  ok(await page.evaluate(() => document.getElementById('btnSide').disabled && __app.settings.box.side === 'right' && __app.knee.group.matrix.determinant() > 0), 'Knee side: RIGHT only, not mirrored (button locked)');

  // ---- MR
  await page.click('#btnEnter');
  await page.waitForFunction(() => __app.renderer.xr.isPresenting && __app.xr.right && __app.xr.left, null, { timeout: 20000 });
  ok(await page.evaluate(() => __app.menu.tab() === 'rod'), 'entering MR without a rod calibration opens the Rod page');
  // a calibrated rod: tip 0.2 m in front of the grip, along -z (as the calibration would store it)
  await page.evaluate(() => { const c = __app.settings.calib; c.hasTip = c.hasAxis = true; c.tipM = [0, -0.02, -0.2]; c.axis = [0, -0.0995, -0.995]; c.tipRmsMM = 0.4; __app.calib.reset(); __app.rod.apply(); });
  await page.evaluate(() => {
    const T = __app.THREE, V = (...a) => new T.Vector3(...a); window.V = V; window.__tgt = {};
    for (const h of ['left', 'right']) { const c0 = __dev.controllers[h]; c0.position.set(0, 0, 0); c0.quaternion.set(0, 0, 0, 1); }
  });
  await sleep(500);
  await page.evaluate(() => {
    const T = __app.THREE; window.__G = {};
    for (const h of ['left', 'right']) { const g = __app.xr[h].grip; __G[h] = { p: g.position.clone(), q: g.quaternion.clone() }; }
    const loop = () => {
      for (const hand of ['left', 'right']) {
        const t = __tgt[hand]; if (!t) continue;
        const G = __G[hand], qc = t.q.clone().multiply(G.q.clone().invert()), pc = t.p.clone().sub(G.p.clone().applyQuaternion(qc));
        const c = __dev.controllers[hand]; c.position.set(pc.x, pc.y, pc.z); c.quaternion.set(qc.x, qc.y, qc.z, qc.w);
      }
      requestAnimationFrame(loop);
    };
    loop();
    window.__rodPose = (hand, tipW, dirW) => {
      const g = __app.box._geo('scope'), q = new T.Quaternion().setFromUnitVectors(g.dir, V(...dirW).normalize());
      const tipL = g.H.clone().addScaledVector(g.dir, g.L);
      __tgt[hand] = { p: V(...tipW).sub(tipL.applyQuaternion(q)), q };
      return g.L;
    };
  });
  const pose = (tip, dir) => page.evaluate(([t, d]) => __rodPose('right', t, d), [tip, dir]);
  const press = async btn => {
    await page.evaluate(b => __dev.controllers.right.updateButtonValue(b, 1), btn); await sleep(150);
    await page.evaluate(b => __dev.controllers.right.updateButtonValue(b, 0), btn); await sleep(150);
  };
  /** v4.4: touch-calibrate AL, AM, LOW (user at z = 0 looking to -z: front wall at z = -0.5), A skips the wall touch (v4.5), A skips LOW-AM. */
  const calibrate = async (AL, AM, LOW) => {
    await page.evaluate(() => { __app.menu.setTab('box'); __app.settings.box.method = 'touch'; __app.box.startCalibrate(); });
    for (const p of [AL, AM, LOW]) { await pose(p, [0, -0.2, -1]); await sleep(900); await press('trigger'); await sleep(1500); }
    await page.evaluate(() => { __app.box.aButton(); __app.box.aButton(); });   // v4.5: skip WALL 1/2, skip LOW-AM
    return page.evaluate(() => __app.box.frame && __app.box.step === 'idle');
  };
  const sp = k.n.alAmMM * k.s / 1000;   // holes spaced like the knee portals (v4.2: at the knee size)
  ok(await calibrate([-sp / 2, 1.2, -0.5], [sp / 2, 1.2, -0.5], [-sp / 2, 1.2 - sp, -0.5]), 'box calibrated (touch AL, AM, LOW; A skips LOW-AM)');
  ok(await page.evaluate(() => __app.box.frame.inBy === 'rod' && __app.box.frame.holes.al.n[2] < -0.99 && !__app.box.frame.warn), 'inside of the box from the rod direction; distances match');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('knee-tears-settings-v1')).box.cal.has === true && !localStorage.getItem('knee-mr-settings-v1')),
    "saved under knee-tears' own key (not Kn33-arthos')");
  await sleep(300);
  const pl = await page.evaluate(() => { const p = __app.box.kneeT(), h = __app.box.frame.holes;
    return p && { ok: !p.swap, warn: p.warn, err: p.errMM, vis: __app.knee.group.visible, det: __app.knee.group.matrix.determinant(), text: p.text,
      upY: p.R[4], frontZ: p.R[8] }; });
  ok(pl && pl.ok && !pl.warn && pl.vis, `right knee placed and drawn: ${pl && pl.text}`);
  // the knee's AM portal is ~3 mm lower and 2 mm further back than AL; holes cut at one height share that: ~1.8 mm each
  ok(pl && pl.err.al < 0.5 && pl.err.am < 5, `v4.0: AL portal exactly on its hole, AM within 5 mm (${pl.err.al.toFixed(1)}, ${pl.err.am.toFixed(1)} mm)`);
  ok(pl && pl.det > 0 && pl.upY > 0.99 && pl.frontZ > 0.99, 'tibia up = room up, knee front toward the user, not mirrored');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mr-right.png') });

  // ---- fulcrum lock + tip distance
  const hole = await page.evaluate(() => __app.box.frame.holes.al.p), d = [0.25, -0.2, -1], dn = Math.hypot(...d);
  await pose(hole.map((x, i) => x + d[i] / dn * 0.03), d); await sleep(1500);
  const r = await page.evaluate(() => ({ id: __app.box.cur.scope.id, line: __app.box.depthLine('scope'), tip: __app.menu.pages.box.find(i => /Rod tip/.test(typeof i.label === 'function' ? i.label() : '')) }));
  ok(r.id === 'al', `rod into AL: locked (${r.line})`);
  const tipTxt = await page.evaluate(() => { const it = __app.menu.pages.box.find(i => typeof i.label === 'function' && /Rod tip/.test(i.label())); return it && it.label(); });
  ok(/Rod tip (to bone \/ cartilage: \d|INSIDE bone by \d)/.test(tipTxt || ''), `tip distance shown: "${tipTxt}"`);
  await pose(hole.map((x, i) => x + d[i] / dn * 0.002), d);
  const left = await page.waitForFunction(() => __app.box.cur.scope.id === null, null, { timeout: 4000 }).then(() => true, () => false);   // slow emulator frames (scope picture)
  ok(left, 'pulled back to 2 mm: leaves the hole');

  // knee-tears: the app is locked to the right knee; these left-knee checks test the copied placement code only.
  // ---- LEFT knee, v4.4: the same box (named for a right knee) = AL portal on the AM hole; a box named for a left knee also works
  const leftKnee = () => page.evaluate(() => { const p = __app.box.kneeT(); return p && { ok: !p.warn, ids: p.ids, err: p.errMM, det: __app.knee.group.matrix.determinant(), text: p.text,
    med: [p.R[0], p.R[3], p.R[6]], up: [p.R[1], p.R[4], p.R[7]], front: [p.R[2], p.R[5], p.R[8]] }; });
  await page.evaluate(() => { __app.settings.box.side = 'left'; __app.S.changed(); });
  await sleep(300);
  const ls = await leftKnee();
  ok(ls && ls.ok && ls.ids.al === 'am' && ls.err.al < 0.5 && ls.err.am < 5, `left knee in the same box: ${ls && ls.text}`);
  ok(ls && ls.det < 0 && ls.med[0] < -0.99 && ls.up[1] > 0.99 && ls.front[2] > 0.99, 'left knee: mirrored (det −1), medial = user\'s left, up, front toward the user');
  ok(await calibrate([sp / 2, 1.2, -0.5], [-sp / 2, 1.2, -0.5], [sp / 2, 1.2 - sp, -0.5]), 'box calibrated again, AL on the right (named for a left knee)');
  await sleep(300);
  const lf = await leftKnee();
  ok(lf && lf.ok && lf.ids.al === 'al' && lf.err.al < 0.5 && lf.err.am < 5, `left knee placed: ${lf && lf.text}`);
  ok(lf && lf.det < 0 && lf.med[0] < -0.99 && lf.up[1] > 0.99 && lf.front[2] > 0.99, 'left knee: mirrored (det −1), medial toward AM (user\'s left), up, front toward the user');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mr-left.png') });
  await page.evaluate(() => { __app.settings.box.side = 'right'; __app.S.changed(); });

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
