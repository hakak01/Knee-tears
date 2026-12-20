// knee-tears browser test (IWER Quest emulator): grip moves the OR monitor or the menu panel (owner request 20 Dec 2026).
// 1. No Drill / Tour tabs on the panel.
// 2. Right laser on the monitor: laser + dot shown; right grip = grab; the monitor follows the hand, upright; let go = saved.
// 2b. A knee handle behind the monitor on the laser line: the monitor still wins; in front: the handle wins.
// 3. Left laser on the panel + left grip: the panel follows the hand; let go: it stays there.
// 4. Fine-tune page: a grip with the laser on the monitor does NOT grab it (the grip = coarse steps there).
// 5. Left rod = outside-in needle: the left grip does not grab (tool grip); the right grip still does.
// Run: python3 -m http.server 8123 &  node tests/vgrab.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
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
  await ctx.addInitScript(`localStorage.setItem('knee-tears-settings-v1', JSON.stringify({ box: { kneeSize: 'true' }, skin: { look: 'hidden', prep: false, tone: 1 }, kneeLook: 'solid' }));`);
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL_CONNECTION_FAILED/.test(m.text())) errors.push(m.text()); });
  const press = async (btn, hand = 'right') => {
    await page.evaluate(([b, h]) => __dev.controllers[h].updateButtonValue(b, 1), [btn, hand]); await sleep(150);
    await page.evaluate(([b, h]) => __dev.controllers[h].updateButtonValue(b, 0), [btn, hand]); await sleep(150);
  };
  const squeeze = async (hand, v) => { await page.evaluate(([h, x]) => __dev.controllers[h].updateButtonValue('squeeze', x), [hand, v]); await sleep(250); };
  await page.goto(PAGE);
  await page.waitForFunction(() => window.__app && document.getElementById('loading').hidden, null, { timeout: 60000 });
    await page.click('#btnEnter');
  await page.waitForFunction(() => __app.renderer.xr.isPresenting && __app.xr.right && __app.xr.left, null, { timeout: 20000 });
  await page.evaluate(() => {
    const c = __app.settings.calib; Object.assign(c, { hasTip: true, hasAxis: true, tipM: [0, -0.02, -0.2], axis: [0, -0.0995, -0.995], tipRmsMM: 0.4 });
    const p = __app.settings.probe; Object.assign(p, { on: true, hasTip: true, tipM: [0, -0.02, -0.2], hasAxis: true, axis: [0, -0.0995, -0.995], lenM: 0.15, tipRmsMM: 0.5, hookDeg: 0 });
    __app.calib.reset(); __app.rod.apply(); __app.probe.apply(); __app.S.changed();
    window.__tgt = {};
    for (const h of ['left', 'right']) { const c0 = __dev.controllers[h]; c0.position.set(0, 0, 0); c0.quaternion.set(0, 0, 0, 1); }
  });
  await sleep(500);
  await page.evaluate(() => {
    const T = __app.THREE; window.__G = {};
    const st = hand => __app.xr.controllers.find(s => s.source && s.source.handedness === hand);
    window.__st = st;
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
    window.__inst = (hand, name, tipW, dirW) => {
      const g = __app.box._geo(name), d = new T.Vector3(...dirW).normalize(), q = new T.Quaternion().setFromUnitVectors(g.dir, d);
      __tgt[hand] = { p: new T.Vector3(...tipW).sub(g.H.clone().addScaledVector(g.dir, g.L).applyQuaternion(q)), q };
    };
    /** Point a hand's LASER from `from` at room point `at` (grip pose worked out from the laser / grip offset of that hand). */
    window.__aim = (hand, from, at) => {
      const s = st(hand); s.grip.updateMatrixWorld(); s.ctrl.updateMatrixWorld();
      const K = s.grip.matrixWorld.clone().invert().multiply(s.ctrl.matrixWorld);   // grip -> laser (fixed)
      const d = new T.Vector3(...at).sub(new T.Vector3(...from)).normalize();
      const C = new T.Matrix4().compose(new T.Vector3(...from), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, -1), d), new T.Vector3(1, 1, 1));
      const Gm = C.multiply(K.invert()), p = new T.Vector3(), q = new T.Quaternion(); Gm.decompose(p, q, new T.Vector3());
      __tgt[hand] = { p, q };
    };
    window.__move = (hand, dv) => { __tgt[hand].p.add(new T.Vector3(...dv)); };
    window.__turn = (hand, axis, deg) => { __tgt[hand].q.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(...axis).normalize(), deg * Math.PI / 180)); };
    window.__K = () => Array.from(__app.knee.group.matrix.elements);
    window.__home = () => { const h = __app.box.kneeT(); return h ? [h.R[0], h.R[3], h.R[6], 0, h.R[1], h.R[4], h.R[7], 0, h.R[2], h.R[5], h.R[8], 0, h.t[0], h.t[1], h.t[2], 1] : null; };
    window.__worldOf = key => { const m = __app.knee.parts[key]; m.updateMatrixWorld(true); return Array.from(m.matrixWorld.elements); };
  });
  const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  await sleep(800);
  const shot = async n => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n) }); };

  // ---- 1. tabs
  const tabs = await page.evaluate(() => ({ pages: Object.keys(__app.menu.pages), labels: __app.menu.panel.items.filter(i => i.type === 'button' && i.y === 16).map(i => i.label) }));
  ok(!tabs.pages.includes('drill') && !tabs.pages.includes('tour') && tabs.labels.length === 8 && !tabs.labels.includes('Drill') && !tabs.labels.includes('Tour'),
    `no Drill / Tour: tabs ${tabs.labels.join(', ')}`);

  // ---- 2. monitor, right hand
  const m0 = await page.evaluate(() => { __app.monitor.updateMatrixWorld(); return __app.monitor.position.toArray(); });
  await page.evaluate(m => __aim('right', [m[0] + 0.1, m[1] - 0.1, m[2] + 0.7], m), m0); await sleep(500);
  const a2 = await page.evaluate(() => { const s = __st('right'); return { ray: s.ray.visible, dot: s.dot.visible }; });
  ok(a2.ray && a2.dot, 'right laser on the monitor: laser + dot shown');
  await squeeze('right', 1);
  await page.evaluate(() => __move('right', [0.2, 0.1, 0])); await sleep(600);
  const m1 = await page.evaluate(() => { const M = __app.monitor; M.updateMatrixWorld(); const up = new __app.THREE.Vector3(0, 1, 0).applyQuaternion(M.quaternion); return { p: M.position.toArray(), upY: up.y }; });
  const dm = [m1.p[0] - m0[0], m1.p[1] - m0[1], m1.p[2] - m0[2]];
  ok(Math.abs(dm[0] - 0.2) < 0.01 && Math.abs(dm[1] - 0.1) < 0.01 && Math.abs(dm[2]) < 0.01 && m1.upY > 0.999,
    `monitor follows the right hand: moved ${dm.map(x => (x * 100).toFixed(1)).join(' / ')} cm (hand 20 / 10 / 0), upright`);
  await squeeze('right', 0);
  await page.evaluate(() => __move('right', [0.2, 0, 0])); await sleep(400);
  const m2 = await page.evaluate(() => ({ p: __app.monitor.position.toArray(), saved: __app.settings.scope.monitor.has }));
  ok(d3(m2.p, m1.p) < 0.002 && m2.saved, 'let go: the monitor stays and is saved');
  await shot('grab-monitor.png');

  // ---- 2b. a knee handle BEHIND the monitor on the laser line: the monitor still wins (bug seen on the Quest, 20 Dec 2026)
  const mb = await page.evaluate(() => { const T = __app.THREE, M = __app.monitor; M.updateMatrixWorld();
    const ball = new T.Mesh(new T.SphereGeometry(0.06, 12, 8), new T.MeshBasicMaterial()); __app.scene.add(ball); ball.updateMatrixWorld();
    window.__ball = ball; window.__oldTargets = __app.xr.getTargets; __app.xr.getTargets = () => [ball]; return M.position.toArray(); });
  await page.evaluate(m => { const T = __app.THREE, from = [m[0] + 0.1, m[1] - 0.1, m[2] + 0.7];
    const d = new T.Vector3(...m).sub(new T.Vector3(...from)).normalize(); __ball.position.copy(new T.Vector3(...m).addScaledVector(d, 0.4)); __ball.updateMatrixWorld();
    __aim('right', from, m); }, mb); await sleep(500);
  ok(await page.evaluate(() => !__st('right').aim), 'handle behind the monitor: the laser is on the monitor, not the handle');
  await squeeze('right', 1); await page.evaluate(() => __move('right', [0, 0.05, 0])); await sleep(500);
  const mb2 = await page.evaluate(() => __app.monitor.position.toArray());
  ok(Math.abs(mb2[1] - mb[1] - 0.05) < 0.01, 'handle behind the monitor: the grip moves the monitor');
  await squeeze('right', 0);
  await page.evaluate(m => { const T = __app.THREE, from = [m[0] + 0.1, m[1] - 0.1, m[2] + 0.7];
    const d = new T.Vector3(...m).sub(new T.Vector3(...from)).normalize(); __ball.position.copy(new T.Vector3(...m).addScaledVector(d, -0.3)); __ball.updateMatrixWorld();
    __aim('right', from, m); }, mb2); await sleep(500);
  ok(await page.evaluate(() => !!__st('right').aim), 'handle in FRONT of the monitor: the handle still wins');
  await page.evaluate(() => { __app.xr.getTargets = __oldTargets; __app.scene.remove(__ball); });

  // ---- 3. panel, left hand
  const p0 = await page.evaluate(() => __app.menu.panel.mesh.position.toArray());
  await page.evaluate(() => __move('right', [0.6, 0, 0]));
  await page.evaluate(p => __aim('left', [p[0] - 0.1, p[1] - 0.15, p[2] + 0.5], p), p0); await sleep(500);
  ok(await page.evaluate(() => !!__st('left').hit), 'left laser on the panel');
  await squeeze('left', 1);
  await page.evaluate(() => __move('left', [-0.1, 0.05, 0.1])); await sleep(600);
  const p1 = await page.evaluate(() => __app.menu.panel.mesh.position.toArray());
  const dp = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  ok(Math.abs(dp[0] + 0.1) < 0.01 && Math.abs(dp[1] - 0.05) < 0.01 && Math.abs(dp[2] - 0.1) < 0.01, `panel follows the left hand: moved ${dp.map(x => (x * 100).toFixed(1)).join(' / ')} cm (hand −10 / 5 / 10)`);
  await squeeze('left', 0);
  await page.evaluate(() => __move('left', [0, -0.2, 0])); await sleep(400);
  ok(d3(await page.evaluate(() => __app.menu.panel.mesh.position.toArray()), p1) < 0.002, 'let go: the panel stays');

  // ---- 4. fine-tune page: no grab
  const m3 = await page.evaluate(() => { __app.menu.openTune('scope', 'rod'); return __app.monitor.position.toArray(); });
  await page.evaluate(m => __aim('right', [m[0], m[1] - 0.1, m[2] + 0.7], m), m3); await sleep(500);
  await squeeze('right', 1); await page.evaluate(() => __move('right', [0.15, 0, 0])); await sleep(500);
  ok(d3(await page.evaluate(() => __app.monitor.position.toArray()), m3) < 0.001, 'fine-tune page: the grip does not move the monitor');
  await squeeze('right', 0);
  await page.evaluate(() => __app.menu.setTab('knee'));

  // ---- 5. outside-in needle in the left hand: the left grip is the tool's
  await page.evaluate(() => { for (let k = 0; k < 4 && !__app.oi.on; k++) __app.io.cycleRod(); });
  ok(await page.evaluate(() => __app.oi.on), 'left rod = outside-in needle');
  const m4 = await page.evaluate(() => __app.monitor.position.toArray());
  await page.evaluate(m => __aim('left', [m[0] - 0.1, m[1] - 0.1, m[2] + 0.7], m), m4); await sleep(500);
  await squeeze('left', 1); await page.evaluate(() => __move('left', [-0.15, 0, 0])); await sleep(500);
  ok(d3(await page.evaluate(() => __app.monitor.position.toArray()), m4) < 0.001, 'OI needle in the left hand: the left grip does not move the monitor');
  await squeeze('left', 0);
  await page.evaluate(() => __move('left', [0, -0.5, 0]));
  await page.evaluate(m => __aim('right', [m[0] + 0.1, m[1] - 0.1, m[2] + 0.7], m), m4); await sleep(500);
  await squeeze('right', 1); await page.evaluate(() => __move('right', [0, 0.1, 0])); await sleep(500);
  const m5 = await page.evaluate(() => __app.monitor.position.toArray());
  ok(Math.abs(m5[1] - m4[1] - 0.1) < 0.01, 'the right grip still moves it');
  await squeeze('right', 0);
  await page.evaluate(() => { for (let k = 0; k < 4 && __app.settings.repair.rod !== 'probe'; k++) __app.io.cycleRod(); });

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
