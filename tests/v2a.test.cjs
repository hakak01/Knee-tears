// knee-tears step 2A browser test (IWER Quest emulator, desktop page): the Tear page of the in-VR panel.
// 1. Tear page buttons pick type / meniscus / place; the torn mesh replaces the meniscus (room knee + scope copy).
// 2. A radial tear: the probe tip (js/tear.js update) takes the + lip and opens the gap; let go, it closes.
// 3. Bucket-handle in place: pulled into the notch with the probe; displaced: starts in the notch; Reset tear; No tear
//    puts the normal meniscus back. Choice saved in the settings. Time of the tear touch distance (Chromium, desktop).
// Run: python3 -m http.server 8123 &  node tests/v2a.test.cjs <dir with pkgs/...> http://localhost:8123/index.html
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const S = process.argv[2], PAGE = process.argv[3];
const IWER = fs.readFileSync(path.join(S, 'pkgs/iwer-2.8.0/package/build/iwer.min.js'), 'utf8');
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
  await page.goto(PAGE);
  await page.waitForFunction(() => window.__app && document.getElementById('loading').hidden, null, { timeout: 60000 });
  await page.waitForFunction(() => __app.knee.sdf && __app.parts.soft.cavity, null, { timeout: 60000 });
  await page.evaluate(async () => {
    window.__tm = await import('./js/tearmath.js');
    window.__press = async label => {   // press a Tear page button (as the panel does) and wait for the tear to load
      const b = __app.menu.pages.tear.find(i => i.type === 'button' && i.label === label);
      if (!b) throw new Error('no button ' + label);
      b.onPress(); await __app.tear._busy;
    };
  });

  // ---- 1. pick a tear on the Tear page
  const tabs = await page.evaluate(() => __app.menu.pages.tear.filter(i => i.type === 'button').map(i => i.label).filter(l => typeof l === 'string'));
  ok(['Tear', 'No tear', 'Radial', 'Longitudinal', 'Bucket-handle (in place)', 'Bucket-handle (displaced)', 'Medial', 'Lateral', 'Anterior horn', 'Body', 'Posterior horn', 'Reset tear'].every(l => tabs.includes(l)),
    `Tear page buttons (${tabs.length})`);
  const r1 = await page.evaluate(async () => {
    const K = __app.knee, T = __app.tear, n0 = K.parts.meniscus_l.geometry.attributes.position.count;
    await __press('Lateral'); await __press('Body'); await __press('Radial');
    const g = K.parts.meniscus_l.geometry;
    return { id: T.cur && T.cur.model.id, n0, n1: g.attributes.position.count, same: g === T.cur.geo, copy: __app.parts.copies.meniscus_l.geometry === g, saved: { ...__app.settings.tear }, text: T.stateText() };
  });
  ok(r1.id === 'radial-l-body', `Lateral + Body + Radial = ${r1.id}`);
  ok(r1.same && r1.copy && r1.n1 > r1.n0, `torn mesh shown in the knee and the scope copy (${r1.n0} -> ${r1.n1} vertices)`);
  ok(r1.saved.type === 'radial' && r1.saved.men === 'l' && r1.saved.loc === 'body', `choice saved (${JSON.stringify(r1.saved)})`);
  ok(/Gap at the free edge/.test(r1.text), `status: "${r1.text}"`);

  // ---- 2. radial: take the + lip with the probe tip, draw it 2 mm away from the cut, let go
  const r2 = await page.evaluate(() => {
    const T = __app.tear, m = T.cur.model, r = m.radial, z = T.shiftZ();
    const rest = [r.M0[0] + r.N[0] * (r.aIn + 0.0015) + r.T[0] * 0.0008, r.M0[1] + 0.006, r.M0[2] + r.N[2] * (r.aIn + 0.0015) + r.T[2] * 0.0008];
    let tip = [rest[0], rest[1], rest[2] - z];
    for (let k = 0; k < 60 && T.dist(...tip) > 0.0005; k++) tip = [tip[0], tip[1] - 0.0003, tip[2]];
    const ev = T.update(1 / 72, tip), took = T.held;
    const g = T.cur.geo.attributes.position.array, i = T.cur.moved.find(j => T.cur.W[j] > 0.5), before = g[3 * i] + g[3 * i + 1] + g[3 * i + 2];
    for (let f = 1; f <= 20; f++) T.update(1 / 72, [tip[0] + r.T[0] * 0.0001 * f, tip[1] + r.T[1] * 0.0001 * f, tip[2] + r.T[2] * 0.0001 * f]);
    const open = T.st.state.slice(), after = g[3 * i] + g[3 * i + 1] + g[3 * i + 2], text = T.stateText();
    T.update(1 / 72, [tip[0], tip[1] + 0.02, tip[2]]);
    for (let f = 0; f < 200; f++) T.update(1 / 72, null);
    return { ev, took, open, moved: Math.abs(after - before) * 1000, text, closed: T.st.state.slice() };
  });
  ok(r2.took && r2.ev.includes('take'), `radial: the probe tip takes the lip (${r2.ev})`);
  ok(r2.open[0] > 0.3 && r2.moved > 0.3, `radial: the gap opens (state ${r2.open.map(x => x.toFixed(2))}, a lip vertex moved ${r2.moved.toFixed(2)} mm; "${r2.text}")`);
  ok(r2.closed[0] === 0 && r2.closed[1] === 0, 'radial: let go -> closes');

  // ---- 3. bucket-handle: in place -> pulled into the notch; displaced; reset; no tear
  const r3 = await page.evaluate(async () => {
    const T = __app.tear, K = __app.knee;
    await __press('Medial'); await __press('Posterior horn'); await __press('Bucket-handle (in place)');
    const m = T.cur.model, F = m.frag, mid = F.bins[Math.floor(F.bins.length / 2)], z = T.shiftZ(), id = m.id;
    let tip = [mid.cen[0], mid.cen[1] + 0.0005, mid.cen[2] - z];
    for (let k = 0; k < 20 && T.dist(...tip) > 0; k++) tip = [tip[0], tip[1] - 0.0004, tip[2]];
    let flips = 0; const onFlip0 = T.c.onFlip; T.c.onFlip = () => flips++;
    T.update(1 / 72, tip);
    const took = T.held, q = T.st.take && T.st.take.q, a = T.st.take && T.st.take.a;
    for (let f = 1; f <= 60 && q; f++) { const g = __tm.pointAt(m, 0, f / 60, q, a); T.update(1 / 72, [g[0], g[1], g[2] - T.shiftZ()]); }
    const pulled = T.st.state[0], text = T.stateText();
    T.update(1 / 72, [tip[0], tip[1] + 0.02, tip[2]]);
    for (let f = 0; f < 100; f++) T.update(1 / 72, null);
    const stays = T.st.state[0]; T.c.onFlip = onFlip0;
    // touch-distance time near the moved handle (the box stop asks it many times per frame)
    const t0 = performance.now(); let s = 0;
    for (let k = 0; k < 500; k++) { const p = __tm.pointAt(m, 0, 1, mid.cen, mid.a); s += T.dist(p[0] + (k % 7) * 3e-4, p[1] + (k % 5) * 3e-4, p[2] - T.shiftZ()); }
    const us = (performance.now() - t0) / 500 * 1000;
    await __press('Reset tear');
    const reset = T.st.state[0];
    await __press('Bucket-handle (displaced)');
    const disp = { id: T.cur.model.id, state: T.st.state[0], text: T.stateText() };
    await __press('No tear');
    const none = { active: T.active, normal: K.parts.meniscus_m.geometry === T.orig.meniscus_m.geo, copy: __app.parts.copies.meniscus_m.geometry === T.orig.meniscus_m.geo, saved: __app.settings.tear.type };
    return { id, took, pulled, flips, text, stays, reset, disp, none, us };
  });
  ok(r3.id === 'bucket-m-post' && r3.took, `bucket-handle (in place), medial, posterior: the probe takes the handle (${r3.id})`);
  ok(r3.pulled > 0.97 && r3.flips === 1, `bucket: pulled into the notch (state ${r3.pulled.toFixed(2)}, ${r3.flips} half-way pulse; "${r3.text}")`);
  ok(r3.stays === 1, `bucket: let go in the notch -> stays (${r3.stays})`);
  ok(r3.reset === 0, `Reset tear -> handle back in place (${r3.reset})`);
  ok(r3.disp.id === 'bucket-m-post' && r3.disp.state === 1 && /IN THE NOTCH/.test(r3.disp.text), `Bucket-handle (displaced): starts in the notch ("${r3.disp.text}")`);
  ok(!r3.none.active && r3.none.normal && r3.none.copy && r3.none.saved === 'none', 'No tear: the normal meniscus is back (knee + scope copy), saved');
  console.log(`info: tear touch distance near the moved handle ${r3.us.toFixed(1)} µs per call (desktop Chromium)`);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
