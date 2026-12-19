// knee-tears browser test (IWER Quest emulator): the PM horn knee position (posteromedial access: 10° flexion that can be
// increased, valgus stress, tibia turned out, MCL pie-crusting on / off).
// 1. Position page: 5 position buttons + the PM horn row; labels fit their buttons; nothing runs into the Exit row.
// 2. PM horn button: 10° flexion, tibia turned out 10°, MCL intact; knee nearly flat on AL + AM, AL portal on the AL hole.
// 3. +5° = 15°; left stick up = more flexion and stays in PM horn; Turn out = next step; pie-crust on = medial ~3 mm wider.
// 4. Choice kept after a reload.
// Run: python3 -m http.server 8123 &  node tests/vpm.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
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
  const press = async (btn, hand = 'right') => {
    await page.evaluate(([b, h]) => __dev.controllers[h].updateButtonValue(b, 1), [btn, hand]); await sleep(150);
    await page.evaluate(([b, h]) => __dev.controllers[h].updateButtonValue(b, 0), [btn, hand]); await sleep(150);
  };
  /** Boot, enter MR, rod + probe calibrated, controllers driven by target poses (as tests/v4.test.cjs). */
  const boot = async () => {
    await page.waitForFunction(() => window.__app && document.getElementById('loading').hidden, null, { timeout: 60000 });
    await page.waitForFunction(() => __app.knee.sdf, null, { timeout: 60000 });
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
      /** Press a Position page button by its label (as the panel does); row = its y (the Flexion row has −5° / +5° too). */
      window.__pos = (label, row) => {
        const lab = i => (typeof i.label === 'function' ? i.label() : i.label);
        const b = __app.menu.pages.pose.find(i => i.type === 'button' && (row === undefined || i.y === row) && (label instanceof RegExp ? label.test(lab(i)) : lab(i) === label));
        if (!b) throw new Error('no button ' + label);
        b.onPress();
      };
      /** Where the knee is now: position, flexion, turn-out, gaps, placement. */
      window.__now = () => {
        const T = __app.THREE, k = __app.knee, p = __app.box.kneeT(), r = __app.kneePose.res, tib = k.leg(), pc = __app.settings.box.pose;
        const dir = v => new T.Vector3(...v).transformDirection(k.group.matrix).toArray();
        return { id: pc.id, pmFlexDeg: pc.pmFlexDeg, erDeg: pc.erDeg, pieCrust: pc.pieCrust, cur: __app.kneePose.cur, moving: __app.kneePose.moving(),
          flex: r && r.flexDeg, er: r && r.erDeg, pcMM: r && r.pcMM, med: r && r.gapMM.med, lat: r && r.gapMM.lat, rot: r && r.rotDeg, text: __app.kneePose.text(),
          site: p && p.site, alErr: p && p.errMM.al, patella: p && dir(tib.e1), place: __app.box.placeText() };
      };
    });
  };
  await page.goto(PAGE);
  await boot();

  // ---- a box like the template: AL, AM 49 mm to the right, LOW 49 mm straight below AL; no TOP / TOP-AM
  const AL = [-0.0245, 1.2, -0.5], AM = [0.0245, 1.2, -0.5], LOW = [-0.0245, 1.151, -0.5];
  await page.evaluate(() => { __app.settings.box.side = 'right'; __app.menu.setTab('box'); __app.settings.box.method = 'touch'; __app.box.startCalibrate(); });
  for (const p of [AL, AM, LOW]) {
    await page.evaluate(t => { __app.menu.setTab('box'); __inst('right', 'scope', t, [0, -0.2, -1]); }, p); await sleep(900); await press('trigger'); await sleep(1500);
  }
  await page.evaluate(() => { __app.box.aButton(); __app.box.aButton(); });   // A = skip the wall, A = skip LOW-AM
  await page.waitForFunction(() => __app.box.frame && __app.box.step === 'idle' && __app.kneePose.model && !__app.kneePose.moving(), null, { timeout: 30000 });
  ok(true, 'box calibrated (AL, AM 49 mm apart, LOW below AL), knee positions ready');

  // ---- 1. Position page layout
  await page.evaluate(() => __app.menu.setTab('pose'));
  const lay = await page.evaluate(() => {
    const items = __app.menu.pages.pose, lab = i => (typeof i.label === 'function' ? i.label() : i.label);
    const exit = items.find(i => i.type === 'button' && /Exit MR/.test(lab(i))), exitTop = exit.y;
    const own = items.filter(i => i.y >= 84 && i.y < exitTop - 10), low = Math.max(...own.map(i => i.y + i.h));
    const btns = own.filter(i => i.type === 'button'), c = document.createElement('canvas').getContext('2d');
    const tight = btns.filter(b => { c.font = `${b.weight || 600} ${b.size || 32}px system-ui, sans-serif`; return c.measureText(lab(b)).width > b.w - 8; }).map(lab);
    let overlap = 0;
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) { const a = btns[i], b = btns[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap++; }
    return { labels: btns.map(lab), low, exitTop, tight, overlap };
  });
  ok(['Flexion', 'Extension', 'Valgus', 'Figure-of-4', 'PM horn'].every(l => lay.labels.includes(l)) && lay.labels.some(l => /^Turn out \d+°$/.test(l)) &&
    lay.labels.some(l => /^MCL pie-crust: (on|off)$/.test(l)), `Position page: 5 position buttons + PM horn row (${lay.labels.join(' | ')})`);
  ok(lay.tight.length === 0 && lay.overlap === 0 && lay.low <= lay.exitTop, `labels fit their buttons${lay.tight.length ? ' (too wide: ' + lay.tight.join(', ') + ')' : ''}, no buttons overlap, page ends ${lay.low} <= Exit row ${lay.exitTop}`);
  if (SHOTS) { await sleep(300); await page.screenshot({ path: path.join(SHOTS, 'vpm-panel.png') }); }

  // ---- 2. PM horn: 10°, tibia turned out 10°, MCL intact, on AL + AM
  await page.evaluate(() => __pos('PM horn')); await sleep(2000);
  const a = await page.evaluate(() => __now());
  ok(a.id === 'pmh' && !a.moving && Math.abs(a.flex - 10) < 0.01 && a.er === 10 && a.pcMM === 0 && /tibia turned out 10° · MCL intact/.test(a.text),
    `PM horn: "${a.text}"`);
  ok(a.site === 'front' && a.alErr < 1 && a.patella[1] > 0.9, `knee nearly flat, patella up (${a.patella.map(x => x.toFixed(2))}), AL portal ${a.alErr.toFixed(2)} mm from the AL hole · ${a.place.split('.')[0]}`);
  ok(a.med > 1.5 && Math.abs(a.lat) < 0.5 && a.rot < -9, `valgus opens the medial side ${a.med.toFixed(1)} mm (lateral ${a.lat.toFixed(2)} mm), tibial rotation ${a.rot.toFixed(1)}° (+ = internal)`);

  // ---- 3. +5°, left stick, Turn out, pie-crust
  await page.evaluate(() => __pos('+5°', 376)); await sleep(2000);
  const b = await page.evaluate(() => __now());
  ok(b.id === 'pmh' && b.pmFlexDeg === 15 && Math.abs(b.flex - 15) < 0.01 && /PM 15°/.test(await page.evaluate(() => __app.menu.pages.pose.map(i => (typeof i.label === 'function' ? i.label() : i.label)).join('|'))),
    `+5° = PM horn at ${b.flex.toFixed(0)}°`);
  await page.evaluate(() => __dev.controllers.left.updateAxes('thumbstick', 0, -1)); await sleep(500);
  await page.evaluate(() => __dev.controllers.left.updateAxes('thumbstick', 0, 0)); await sleep(800);
  const c = await page.evaluate(() => __now());
  ok(c.id === 'pmh' && c.pmFlexDeg > 17 && Math.abs(c.flex - c.pmFlexDeg) < 0.01 && c.er === 10, `left stick up in PM horn: flexion ${c.pmFlexDeg.toFixed(0)}°, still PM horn, still turned out`);
  await page.evaluate(() => { __app.settings.box.pose.pmFlexDeg = 20; __app.S.changed(); }); await sleep(2000);
  const d0 = await page.evaluate(() => __now());
  await page.evaluate(() => __pos(/^MCL pie-crust/)); await sleep(2000);
  const d1 = await page.evaluate(() => __now());
  ok(d1.pieCrust && d1.pcMM === 3 && d1.med - d0.med > 2.3 && d1.med - d0.med < 3.7 && /MCL pie-crusted/.test(d1.text) && Math.abs(d1.lat) < 0.5,
    `MCL pie-crust on at 20°: medial ${d0.med.toFixed(1)} -> ${d1.med.toFixed(1)} mm (lateral ${d1.lat.toFixed(2)} mm)`);
  await page.evaluate(() => __pos(/^Turn out/)); await sleep(2000);
  const e = await page.evaluate(() => __now());
  ok(e.erDeg === 15 && e.er === 15 && /tibia turned out 15°/.test(e.text), `Turn out button: 10° -> ${e.er}°`);
  if (SHOTS) {   // the panel canvas itself (Position page, PM horn pie-crusted)
    await sleep(300);
    const png = await page.evaluate(() => __app.menu.panel.canvas.toDataURL('image/png'));
    fs.writeFileSync(path.join(SHOTS, 'vpm-panel-pm.png'), Buffer.from(png.split(',')[1], 'base64'));
  }
  await sleep(800);   // saved 300 ms after a change

  // ---- 4. kept after a reload
  await page.reload();
  await boot();
  await page.waitForFunction(() => __app.kneePose.model && __app.kneePose.res && !__app.kneePose.moving(), null, { timeout: 30000 });
  const f = await page.evaluate(() => __now());
  ok(f.id === 'pmh' && f.pmFlexDeg === 20 && f.erDeg === 15 && f.pieCrust === true && Math.abs(f.flex - 20) < 0.01 && f.er === 15 && f.pcMM === 3,
    `after a reload: PM horn at ${f.flex.toFixed(0)}°, turned out ${f.er}°, pie-crusted`);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
