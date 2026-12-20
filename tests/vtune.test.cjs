// knee-tears browser test (IWER Quest emulator): fine-tune the virtual rods on the real rods (owner request 20 Dec 2026,
// js/finetune.js, like the hip simulator's "Fine-tune tool").
// 1. Rod page "Fine-tune the scope" opens the Fine-tune page (Rod tab lit); the bright copy sits on the scope tip.
// 2. Buttons (hip style): Blue arrow + = tip 1 mm further along the rod; Red ring + = tip kept, rod turned 0.5° (hand end up);
//    coarse = 5 mm; Undo; Reset. The red / green / blue arrows and the white ring are drawn at the tip.
// 3. Sticks: RIGHT (scope hand) stick press / B = next arrow, stick up = 1 mm along it; LEFT stick press / Y = next ring, stick
//    up = 0.5° turn; grip held = coarse. The knee flexion / position and the left rod mode do not change on this page.
// 4. GRAB: left trigger held (laser off the panel) + left hand moved 20 mm: the scope moves 20 mm with it; let go = kept, saved.
// 5. Probe page "Fine-tune": the left rod; grab with the RIGHT trigger; the probe tip moves; the IO / OI needle trigger is off.
// 6. Leaving the page hides the bright copy; a new tip calibration clears the shift (calibration.js).
// 7. Page layout: buttons fit their text, no overlap, above Exit (Rod, Probe, Needle, Outside-in pages too).
// Run: python3 -m http.server 8123 &  node tests/vtune.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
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
  await page.goto(PAGE);
  await page.waitForFunction(() => window.__app && document.getElementById('loading').hidden, null, { timeout: 60000 });
  await page.click('#btnEnter');
  await page.waitForFunction(() => __app.renderer.xr.isPresenting && __app.xr.right && __app.xr.left, null, { timeout: 20000 });
  await page.evaluate(() => {
    const c = __app.settings.calib; Object.assign(c, { use: true, hasTip: true, hasAxis: true, tipM: [0, -0.02, -0.2], axis: [0, -0.0995, -0.995], tipRmsMM: 0.4, adjMM: [0, 0, 0], adjDeg: [0, 0] });
    const p = __app.settings.probe; Object.assign(p, { on: true, hasTip: true, tipM: [0, -0.02, -0.2], hasAxis: true, axis: [0, -0.0995, -0.995], lenM: 0.15, tipRmsMM: 0.5, hookDeg: 0, adjMM: [0, 0, 0], adjDeg: [0, 0] });
    __app.calib.reset(); __app.S.changed();
    // controllers: scope hand right, probe hand left, both pointing forward and a little down, lasers away from the panel
    __dev.controllers.right.position.set(0.15, 1.1, -0.2); __dev.controllers.left.position.set(-0.15, 1.1, -0.2);
    for (const h of ['left', 'right']) __dev.controllers[h].quaternion.set(0, 0, 0, 1);
    const T = __app.THREE, pm = __app.menu.panel.mesh;
    pm.visible = true; pm.position.set(0, 1.4, 0.6); pm.lookAt(0, 1.4, 2);   // the panel behind the head: lasers never on it
    window.__lab = it => (typeof it.label === 'function' ? it.label() : it.label);
    window.__btn = (page, re) => { const b = __app.menu.pages[page].find(i => i.type === 'button' && re.test(__lab(i))); if (!b) throw new Error('no button ' + re); return b; };
    window.__tipW = () => __app.rod.tipWorld(new T.Vector3()).toArray();
    window.__dirW = () => __app.rod.dirWorld(new T.Vector3()).toArray();
    window.__ptipW = () => __app.probe.tipWorld(new T.Vector3()).toArray();
  });
  await sleep(600);
  const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const ang = (a, b) => Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.hypot(...a) / Math.hypot(...b))) * 180 / Math.PI;

  // ---- 1. open from the Rod page
  await page.evaluate(() => { __app.menu.setTab('rod'); __btn('rod', /Fine-tune the scope/).onPress(); });
  await sleep(400);
  const r1 = await page.evaluate(() => {
    const T = __app.THREE, g = __app.ft.group, tab = __app.menu.pages.tune.find(i => i.type === 'button' && __lab(i) === 'Rod');
    return { tab: __app.menu.tab(), which: __app.ft.which, vis: g.visible, onMount: g.parent === __app.rodMount, lit: tab.active(),
      gTip: g.getWorldPosition(new T.Vector3()).toArray(), tip: __tipW() };
  });
  ok(r1.tab === 'tune' && r1.which === 'scope' && r1.lit, 'Rod page "Fine-tune the scope": Fine-tune page, scope chosen, Rod tab lit');
  ok(r1.vis && r1.onMount && d3(r1.gTip, r1.tip) < 1e-4, `bright copy shown on the scope, its tip on the drawn tip (${(d3(r1.gTip, r1.tip) * 1000).toFixed(2)} mm)`);

  // ---- 7. layout of the pages with new buttons
  for (const pg of ['tune', 'rod', 'probe', 'needle', 'oi']) {
    const lay = await page.evaluate(pg => {
      const items = __app.menu.pages[pg], btns = items.filter(i => i.type === 'button'), c = document.createElement('canvas').getContext('2d');
      const OLD = ['No tube: 2 touches'];   // an older button, not changed here (slightly tight before the fine-tune)
      const tight = btns.filter(b => { c.font = `${b.weight || 600} ${b.size || 32}px system-ui, sans-serif`; return !OLD.includes(__lab(b)) && c.measureText(__lab(b)).width > b.w - 8; }).map(__lab);
      let overlap = 0;
      for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) { const a = btns[i], b = btns[j]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap++; }
      const exit = btns.find(b => /Exit|exit/.test(__lab(b))), low = Math.max(...items.filter(i => i.y >= 84 && i.y < exit.y - 10).map(i => i.y + i.h));
      return { tight, overlap, low, exitTop: exit.y, maxX: Math.max(...btns.map(b => b.x + b.w)), lowItem: items.filter(i => i.y >= 84 && i.y < exit.y - 10).map(i => [i.y, i.h, typeof i.label === "function" ? "fn" : i.label]).sort((a, b) => b[0] + b[1] - a[0] - a[1])[0] };
    }, pg);
    ok(!lay.tight.length && !lay.overlap && lay.low <= lay.exitTop - 2 && lay.maxX <= 580, `${pg} page: buttons fit, no overlap, above Exit (lowest ${lay.low} / exit ${lay.exitTop}, ${JSON.stringify(lay.lowItem)})${lay.tight.length ? ' (too wide: ' + lay.tight.join(', ') + ')' : ''}${lay.overlap ? ` (${lay.overlap} overlaps)` : ''}`);
  }
  if (SHOTS) { await page.evaluate(() => __app.menu.panel.draw()); const png = await page.evaluate(() => __app.menu.panel.canvas.toDataURL('image/png')); fs.writeFileSync(path.join(SHOTS, 'vtune-page.png'), Buffer.from(png.split(',')[1], 'base64')); }

  // ---- 2. buttons
  const btnAt = (re, k = 0) => page.evaluate(([src, k]) => __app.menu.pages.tune.filter(i => i.type === 'button' && new RegExp(src).test(__lab(i)))[k].onPress(), [re, k]);
  let t0 = await page.evaluate(() => __tipW()), dir0 = await page.evaluate(() => __dirW());
  await btnAt('Blue: along'); await btnAt('^\\+$', 0); await sleep(250);
  let t1 = await page.evaluate(() => __tipW()), dir1 = await page.evaluate(() => __dirW());
  const along = [0, 1, 2].map(i => (t1[i] - t0[i]) * 1000).reduce((s, x, i) => s + x * dir0[i], 0);
  ok(Math.abs(d3(t0, t1) * 1000 - 1) < 0.02 && Math.abs(along - 1) < 0.02 && ang(dir0, dir1) < 0.01, `Blue arrow "+": scope tip 1 mm further along the rod (${along.toFixed(2)} mm), same direction`);
  const vis = await page.evaluate(() => { const f = __app.ft; return { arrows: ['red', 'green', 'blue'].every(k => f.arrows[k].visible && f.arrows[k].parent === f.group), ring: f.ring.visible, mv: f.mv, len: f.arrows.blue.line.scale.y > f.arrows.red.line.scale.y }; });
  ok(vis.arrows && vis.ring && vis.mv === 'blue' && vis.len, 'red / green / blue arrows + white ring at the tip; the chosen (blue) arrow is the big one');
  if (SHOTS) {   // a look at the arrows from 12 cm above / right of the scope tip
    const keep = await page.evaluate(() => { const T = __app.THREE, tip = new T.Vector3(...__tipW()), e = tip.clone().add(new T.Vector3(0.08, 0.09, 0.08));
      const m = new T.Matrix4().lookAt(e, tip, new T.Vector3(0, 1, 0)), q = new T.Quaternion().setFromRotationMatrix(m), P = __dev.position, Q = __dev.quaternion, k = { p: [P.x, P.y, P.z], q: [Q.x, Q.y, Q.z, Q.w] };
      __dev.position.set(e.x, e.y, e.z); __dev.quaternion.set(q.x, q.y, q.z, q.w); return k; });
    await sleep(500); await page.screenshot({ path: path.join(SHOTS, 'vtune-arrows.png') });
    await page.evaluate(k => { __dev.position.set(...k.p); __dev.quaternion.set(...k.q); }, keep); await sleep(200);
  }
  await btnAt('Red ring'); await btnAt('^\\+$', 1); await sleep(250);
  let t2 = await page.evaluate(() => __tipW()), dir2 = await page.evaluate(() => __dirW());
  ok(d3(t1, t2) < 1e-5 && Math.abs(ang(dir1, dir2) - 0.5) < 0.02 && dir2[1] < dir1[1], `Red ring "+": tip kept, rod turned ${ang(dir1, dir2).toFixed(2)}°, tip direction lower (hand end up)`);
  await page.evaluate(() => __btn('tune', /Step 1 mm/).onPress()); await btnAt('^\\+$', 0); await sleep(250);
  let t3 = await page.evaluate(() => __tipW());
  ok(Math.abs(d3(t2, t3) * 1000 - 5) < 0.05, `coarse "+": ${(d3(t2, t3) * 1000).toFixed(2)} mm`);
  await page.evaluate(() => { __btn('tune', /Step 5 mm/).onPress(); __btn('tune', /^Undo$/).onPress(); }); await sleep(250);
  ok(d3(await page.evaluate(() => __tipW()), t2) < 1e-5, 'Undo: back one step');
  const sum = await page.evaluate(() => __app.ft.summary());
  ok(/tip moved 1\.0 mm, rod turned 0\.5°/.test(sum), `summary: "${sum}"`);

  // ---- 3. sticks (hip style)
  const pose0 = await page.evaluate(() => ({ flex: __app.settings.box.pose.flexDeg, id: __app.settings.box.pose.id, rod: __app.settings.repair.rod }));
  const press = async (h, b) => { await page.evaluate(([h, b]) => __dev.controllers[h].updateButtonValue(b, 1), [h, b]); await sleep(200); await page.evaluate(([h, b]) => __dev.controllers[h].updateButtonValue(b, 0), [h, b]); await sleep(200); };
  const stickUp = async h => { await page.evaluate(h => __dev.controllers[h].updateAxes('thumbstick', 0, -1), h); await sleep(250); await page.evaluate(h => __dev.controllers[h].updateAxes('thumbstick', 0, 0), h); await sleep(250); };
  await press('right', 'thumbstick');
  const mv1 = await page.evaluate(() => __app.ft.mv);
  await press('right', 'b-button');
  const mv2 = await page.evaluate(() => __app.ft.mv);
  ok(mv1 === 'red' && mv2 === 'green', `right stick press: blue -> ${mv1}; B: -> ${mv2}`);
  t0 = await page.evaluate(() => __tipW());
  await stickUp('right');
  t1 = await page.evaluate(() => __tipW());
  const gW = await page.evaluate(() => { const T = __app.THREE, f = __app.ft; f.group.updateMatrixWorld(true); const q = f.arrows.green.getWorldQuaternion(new T.Quaternion()); return new T.Vector3(0, 1, 0).applyQuaternion(q).toArray(); });
  const dm = [0, 1, 2].map(i => (t1[i] - t0[i]) * 1000);
  ok(Math.abs(Math.hypot(...dm) - 1) < 0.05 && dm.reduce((s, x, i) => s + x * gW[i], 0) > 0.98, `right stick up: tip 1 mm along the green arrow (${dm.map(x => x.toFixed(2)).join(', ')} mm)`);
  await page.evaluate(() => __dev.controllers.right.updateButtonValue('squeeze', 1)); await sleep(150);
  t0 = await page.evaluate(() => __tipW());
  await stickUp('right');
  t1 = await page.evaluate(() => __tipW());
  await page.evaluate(() => __dev.controllers.right.updateButtonValue('squeeze', 0)); await sleep(150);
  ok(Math.abs(d3(t0, t1) * 1000 - 5) < 0.05, `grip held + stick up: coarse ${(d3(t0, t1) * 1000).toFixed(2)} mm`);
  await press('left', 'thumbstick');
  const tr1 = await page.evaluate(() => __app.ft.tr);
  await press('left', 'y-button');
  const tr2 = await page.evaluate(() => __app.ft.tr);
  ok(tr1 === 'green' && tr2 === 'red', `left stick press: red ring -> ${tr1}; Y: -> ${tr2}`);
  t0 = await page.evaluate(() => __tipW()); dir0 = await page.evaluate(() => __dirW());
  await stickUp('left');
  t1 = await page.evaluate(() => __tipW()); dir1 = await page.evaluate(() => __dirW());
  ok(d3(t0, t1) < 1e-5 && Math.abs(ang(dir0, dir1) - 0.5) < 0.02, `left stick up: tip kept, rod turned ${ang(dir0, dir1).toFixed(2)}°`);
  const pose1 = await page.evaluate(() => ({ flex: __app.settings.box.pose.flexDeg, id: __app.settings.box.pose.id, rod: __app.settings.repair.rod }));
  ok(JSON.stringify(pose0) === JSON.stringify(pose1), `knee flexion / position and left rod mode unchanged by the sticks, stick press and Y (${JSON.stringify(pose1)})`);

  // ---- 4. grab with the left trigger, move the left hand 20 mm right
  t0 = await page.evaluate(() => __tipW());
  await page.evaluate(() => __dev.controllers.left.updateButtonValue('trigger', 1)); await sleep(300);
  const dragging = await page.evaluate(() => !!__app.ft.drag);
  await page.evaluate(() => { const p = __dev.controllers.left.position; p.set(p.x + 0.02, p.y, p.z); }); await sleep(400);
  await page.evaluate(() => __dev.controllers.left.updateButtonValue('trigger', 0)); await sleep(300);
  t1 = await page.evaluate(() => __tipW());
  const st = await page.evaluate(() => ({ drag: !!__app.ft.drag, adj: __app.settings.calib.adjMM, saved: JSON.parse(localStorage.getItem('knee-tears-settings-v1')).calib.adjMM }));
  ok(dragging && !st.drag, 'left trigger held: grabbing; let go: kept');
  ok(Math.abs((t1[0] - t0[0]) * 1000 - 20) < 0.3 && Math.abs(t1[1] - t0[1]) * 1000 < 0.3 && Math.abs(t1[2] - t0[2]) * 1000 < 0.3,
    `grab: scope tip moved with the left hand (${[0, 1, 2].map(i => ((t1[i] - t0[i]) * 1000).toFixed(1)).join(', ')} mm)`);
  await sleep(500);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('knee-tears-settings-v1')).calib.adjMM);
  ok(saved.every((x, i) => Math.abs(x - st.adj[i]) < 1e-9) && Math.hypot(...saved) > 15, `fine-tune saved (${saved.join(', ')} mm)`);
  await page.evaluate(() => __btn('tune', /^Reset to calib/).onPress()); await sleep(250);
  ok(await page.evaluate(() => __app.settings.calib.adjMM.every(x => x === 0) && __app.settings.calib.adjDeg.every(x => x === 0)), 'Reset: back to the calibration');

  // ---- 5. the left rod: probe page, right trigger grabs; IO needle not driven by the left trigger here
  await page.evaluate(() => { __app.menu.setTab('probe'); __btn('probe', /^Fine-tune/).onPress(); });
  await sleep(300);
  const r5 = await page.evaluate(() => ({ which: __app.ft.which, onMount: __app.ft.group.parent === __app.probeMount, lit: __app.menu.pages.tune.find(i => i.type === 'button' && __lab(i) === 'Probe').active() }));
  ok(r5.which === 'probe' && r5.onMount && r5.lit, 'Probe page "Fine-tune": left rod chosen, bright copy on the probe, Probe tab lit');
  let p0 = await page.evaluate(() => __ptipW());
  await page.evaluate(() => __app.ft.setMove('blue')); await btnAt('^\\+$', 0); await sleep(300);
  let p1 = await page.evaluate(() => __ptipW());
  ok(Math.abs(d3(p0, p1) * 1000 - 1) < 0.05, `probe Blue "+": ${(d3(p0, p1) * 1000).toFixed(2)} mm`);
  p0 = p1;
  await page.evaluate(() => __dev.controllers.right.updateButtonValue('trigger', 1)); await sleep(300);
  await page.evaluate(() => { const p = __dev.controllers.right.position; p.set(p.x, p.y + 0.01, p.z); }); await sleep(400);
  await page.evaluate(() => __dev.controllers.right.updateButtonValue('trigger', 0)); await sleep(300);
  p1 = await page.evaluate(() => __ptipW());
  ok(Math.abs((p1[1] - p0[1]) * 1000 - 10) < 0.3 && Math.abs(p1[0] - p0[0]) * 1000 < 0.3, `grab with the RIGHT trigger: probe tip up ${((p1[1] - p0[1]) * 1000).toFixed(1)} mm`);
  await page.evaluate(() => { __app.io.setRod('io'); }); await sleep(300);
  await page.evaluate(() => __dev.controllers.left.updateButtonValue('trigger', 1)); await sleep(600);
  await page.evaluate(() => __dev.controllers.left.updateButtonValue('trigger', 0)); await sleep(300);
  ok(await page.evaluate(() => !__app.io.n.locked), 'IO cannula on the Fine-tune page: the left trigger does not push the needle');
  await page.evaluate(() => { __app.io.setRod('probe'); __app.menu.setTab('needle'); __btn('needle', /^Fine-tune$/).onPress(); }); await sleep(200);
  ok(await page.evaluate(() => __app.menu.tab() === 'tune' && __app.ft.which === 'probe'), 'Needle page "Fine-tune": opens the left rod');

  // ---- 6. leave the page; a new tip calibration clears the shift
  await page.evaluate(() => __btn('tune', /Back/).onPress()); await sleep(300);
  ok(await page.evaluate(() => __app.menu.tab() === 'needle' && !__app.ft.group.visible), 'Back: to the Needle page, bright copy hidden');
  const cleared = await page.evaluate(() => {
    const c = __app.settings.probe, had = c.adjMM.some(x => x);
    // a 30° cone swing about a pivot, tip 0.2 m out (row-major R, t = pivot - R·tip)
    const T = __app.THREE, tip = new T.Vector3(0, -0.02, -0.2), piv = new T.Vector3(0, 1, -0.4), s = [];
    for (let i = 0; i < 400; i++) {
      const a = i * 0.08, q = new T.Quaternion().setFromEuler(new T.Euler(0.5 * Math.cos(a), 0.5 * Math.sin(a), 0));
      const e = new T.Matrix4().makeRotationFromQuaternion(q).elements, t = piv.clone().sub(tip.clone().applyQuaternion(q));
      s.push({ R: [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]], t: t.toArray(), time: i / 72 });
    }
    __app.probeCal.step = 'tip'; __app.probeCal.finishTip(s);
    return { had, now: c.adjMM };
  });
  ok(cleared.had && cleared.now.every(x => x === 0), 'new probe tip calibration: the fine-tune shift is cleared');

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
