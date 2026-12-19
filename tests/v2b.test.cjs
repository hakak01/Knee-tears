// knee-tears step 2B browser test (IWER Quest emulator, desktop page): flap, horizontal cleavage, complex / degenerative.
// 1. Tear page: the third row (Flap, Horizontal, Complex); nothing on the page runs into the Exit row below.
// 2. Flap (medial body): starts HIDDEN (flipped under); the probe tip takes it and pulls it out (one half-way pulse); let go
//    out = stays out; Reset tear = hidden again.
// 3. Horizontal (lateral posterior horn): a tip on top does not take the leaf; a tip in the split takes it and lifts it;
//    the leaf stops at the femur (js/tear.js _femurCap); let go = down again.
// 4. Complex (medial body): worn edge + 4 small tears; one lip opens one tear; let go = closes. Choice kept after a reload.
// Run: python3 -m http.server 8123 &  node tests/v2b.test.cjs <dir with pkgs/...> http://localhost:8123/index.html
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
  const boot = async () => {
    await page.waitForFunction(() => window.__app && document.getElementById('loading').hidden, null, { timeout: 60000 });
    await page.waitForFunction(() => __app.knee.sdf && __app.parts.soft.cavity, null, { timeout: 60000 });
    await page.evaluate(async () => {
      window.__tm = await import('./js/tearmath.js');
      window.__press = async label => {   // press a Tear page button (as the panel does) and wait for the tear to load
        const b = __app.menu.pages.tear.find(i => i.type === 'button' && i.label === label);
        if (!b) throw new Error('no button ' + label);
        b.onPress(); await __app.tear._busy;
      };
      window.__toKnee = (p, T) => [p[0], p[1], p[2] - T.shiftZ()];   // tear rest frame -> knee frame
    });
  };
  await page.goto(PAGE);
  await boot();

  // ---- 1. Tear page
  const r1 = await page.evaluate(() => {
    const items = __app.menu.pages.tear, labels = items.filter(i => i.type === 'button').map(i => i.label).filter(l => typeof l === 'string');
    const exit = items.find(i => i.type === 'button' && typeof i.label === 'function'), exitTop = exit ? exit.y : 878;
    const tearItems = items.filter(i => i.y >= 84 && i.y < exitTop - 10);
    const low = Math.max(...tearItems.map(i => i.y + i.h));
    return { labels, low, exitTop };
  });
  ok(['Flap', 'Horizontal', 'Complex', 'Radial', 'Longitudinal', 'Bucket-handle (in place)', 'Bucket-handle (displaced)', 'No tear', 'Reset tear'].every(l => r1.labels.includes(l)),
    `Tear page: Flap / Horizontal / Complex buttons (${r1.labels.length} buttons)`);
  ok(r1.low <= r1.exitTop, `Tear page fits above the Exit row (lowest ${r1.low} <= ${r1.exitTop})`);

  // ---- 2. flap, medial body
  const r2 = await page.evaluate(async () => {
    const T = __app.tear;
    await __press('Medial'); await __press('Body'); await __press('Flap');
    const c = T.cur, m = c.model, id = m.id, hidden = T.st.state[0], text0 = T.stateText(), nMoved = c.moved.length, nAll = c.W.length;
    // a point on the hidden flap (a fully turning vertex, where it is drawn now)
    const g = c.geo.attributes.position.array, M = __app.knee.sdf.fields.menisci, men = q => M.dist(q[0], q[1], q[2]);
    let tip = null;   // a fully turning vertex where it is drawn now, that the touch model sees as the flap's surface
    for (const i of c.moved) {
      if (c.W[i] !== 1) continue;
      const p = [g[3 * i], g[3 * i + 1], g[3 * i + 2]], r = __tm.tearDist(m, T.st.state, T.toRest(p), men);
      if (r.part === 'frag' && r.w > 0.9 && Math.abs(r.d) < 0.0004) { tip = p; break; }
    }
    if (!tip) return { id, hidden, text0, nMoved, nAll, tip: false };
    let flips = 0; const onFlip0 = T.c.onFlip; T.c.onFlip = () => flips++;
    const ev = T.update(1 / 72, tip), took = T.held, q = T.st.take && T.st.take.q, a = T.st.take ? T.st.take.a : 0;
    const iv = c.moved.find(j => c.W[j] === 1), y0 = g[3 * iv + 1];
    for (let f = 1; f <= 60 && q; f++) T.update(1 / 72, __toKnee(__tm.pointAt(m, 0, 1 - f / 60, q, a), T));
    const out = T.st.state[0], text1 = T.stateText(), y1 = g[3 * iv + 1];
    T.update(1 / 72, [tip[0], tip[1] + 0.03, tip[2]]);
    for (let f = 0; f < 100; f++) T.update(1 / 72, null);
    const stays = T.st.state[0]; T.c.onFlip = onFlip0;
    await __press('Reset tear');
    return { id, hidden, text0, nMoved, nAll, tip: true, ev, took, out, flips, text1, stays, rose: (y1 - y0) * 1000, reset: T.st.state[0] };
  });
  ok(r2.id === 'flap-m-body' && r2.hidden === 1 && /HIDDEN/.test(r2.text0), `Medial + Body + Flap: starts hidden ("${r2.text0}")`);
  ok(r2.nMoved > 300 && r2.nMoved < r2.nAll / 4, `flap: only the flap's vertices move (${r2.nMoved} of ${r2.nAll})`);
  ok(r2.tip && r2.took && r2.ev.includes('take'), `flap: the probe tip on the hidden flap takes it (${r2.ev})`);
  ok(r2.out < 0.03 && r2.flips === 1 && /OUT/.test(r2.text1), `flap: pulled out (state ${r2.out && r2.out.toFixed(2)}, ${r2.flips} half-way pulse, "${r2.text1}")`);
  ok(r2.rose > 1, `flap: a flap vertex came up ${r2.rose && r2.rose.toFixed(1)} mm into view`);
  ok(r2.stays === 0, `flap: let go out -> stays out (${r2.stays})`);
  ok(r2.reset === 1, `Reset tear -> hidden again (${r2.reset})`);

  // ---- 3. horizontal, lateral posterior horn
  const r3 = await page.evaluate(async () => {
    const T = __app.tear;
    await __press('Lateral'); await __press('Posterior horn'); await __press('Horizontal');
    const c = T.cur, m = c.model, B = m.bend, ax = B.axes[Math.floor(B.axes.length / 2)], id = m.id;
    const inSplit = (f, up = 0) => { const b = [0, 1, 2].map(j => ax.H[j] + ax.e1[j] * ax.depth * f), g = __tm.sheetGap(B, b); return b.map((x, j) => x + m.n[j] * (up - g)); };
    let top = __toKnee(inSplit(0.6), T); top[1] += 0.006;
    for (let k = 0; k < 60 && T.dist(...top) > 0.0004; k++) top[1] -= 0.0002;
    T.update(1 / 72, top);
    const tookTop = T.held;
    T.update(1 / 72, null);
    const tip = __toKnee(inSplit(0.75, 0.00005), T), ev = T.update(1 / 72, tip), took = T.held, q = T.st.take && T.st.take.q, a = T.st.take ? T.st.take.a : 0;
    let maxLift = 0;
    for (let f = 1; f <= 40 && q; f++) { T.update(1 / 72, __toKnee(__tm.pointAt(m, 0, f / 40, q, a), T)); maxLift = Math.max(maxLift, T.st.state[0]); }
    const lift = T.st.state[0], text = T.stateText();
    // the leaf's highest points vs the femur now (no deeper than with the split closed, or 0.2 mm)
    const K = __app.knee, fi = K.femInv.elements, F = K.sdf.fields.femur, g = c.geo.attributes.position.array;
    const fem = p => F.dist(fi[0] * p[0] + fi[4] * p[1] + fi[8] * p[2] + fi[12], fi[1] * p[0] + fi[5] * p[1] + fi[9] * p[2] + fi[13], fi[2] * p[0] + fi[6] * p[1] + fi[10] * p[2] + fi[14]);
    let worst = Infinity, deep = 0; c.leafPts.forEach((i, k) => { const d = fem([g[3 * i], g[3 * i + 1], g[3 * i + 2]]); worst = Math.min(worst, d - c.leafFloor[k]); deep = Math.min(deep, d); });
    const t0 = performance.now(); let s = 0;
    for (let k = 0; k < 500; k++) { const p = inSplit(0.5 + (k % 5) * 0.1, 0.0003); s += T.dist(p[0], p[1], p[2] - T.shiftZ()); }
    const us = (performance.now() - t0) / 500 * 1000;
    T.update(1 / 72, [tip[0], tip[1] + 0.03, tip[2]]);
    for (let f = 0; f < 200; f++) T.update(1 / 72, null);
    return { id, tookTop, ev, took, lift, maxLift, text, worst: worst * 1000, deep: deep * 1000, nLeaf: c.leafPts.length, us, down: T.st.state[0] };
  });
  ok(r3.id === 'horiz-l-post', `Lateral + Posterior horn + Horizontal = ${r3.id}`);
  ok(!r3.tookTop, 'horizontal: a tip on top of the leaf does not take it');
  ok(r3.took && r3.ev.includes('take'), `horizontal: a tip in the split takes the upper leaf (${r3.ev})`);
  ok(r3.lift > 0.3 && /lifted/.test(r3.text), `horizontal: the leaf lifts (${(r3.lift * 100).toFixed(0)} % now, start position; "${r3.text}")`);
  ok(r3.nLeaf > 10 && r3.worst > -0.01 && (r3.lift === 1 || r3.worst < 0.1), `horizontal: the leaf stops at the femur (${r3.nLeaf} leaf points, closest ${r3.worst.toFixed(2)} mm from their limit, deepest ${r3.deep.toFixed(2)} mm into the femur)`);
  ok(r3.down === 0, 'horizontal: let go -> the leaf goes back down');
  console.log(`info: horizontal touch distance ${r3.us.toFixed(1)} µs per call (desktop Chromium)`);

  // ---- 4. complex, medial body
  const r4 = await page.evaluate(async () => {
    const T = __app.tear;
    await __press('Medial'); await __press('Body'); await __press('Complex');
    const c = T.cur, m = c.model, C = m.complex, id = m.id, text0 = T.stateText(), nMoved = c.moved.length, nAll = c.W.length;
    const k = 1, R = C.clefts[k], z = T.shiftZ();
    let tip = [R.M0[0] + R.N[0] * (R.aIn + 0.002) + R.T[0] * 0.0006, R.M0[1] + 0.006, R.M0[2] + R.N[2] * (R.aIn + 0.002) + R.T[2] * 0.0006 - z];
    for (let j = 0; j < 60 && T.dist(...tip) > 0.0005; j++) tip = [tip[0], tip[1] - 0.0003, tip[2]];
    const ev = T.update(1 / 72, tip), dof = T.st.take && T.st.take.dof;
    for (let f = 1; f <= 20; f++) T.update(1 / 72, [tip[0] + R.T[0] * 0.0001 * f, tip[1] + R.T[1] * 0.0001 * f, tip[2] + R.T[2] * 0.0001 * f]);
    const open = T.st.state.slice(), text1 = T.stateText();
    const t0 = performance.now(); let s = 0;
    for (let j = 0; j < 500; j++) s += T.dist(tip[0] + (j % 7) * 3e-4, tip[1] + (j % 5) * 3e-4, tip[2]);
    const us = (performance.now() - t0) / 500 * 1000;
    T.update(1 / 72, [tip[0], tip[1] + 0.02, tip[2]]);
    for (let f = 0; f < 200; f++) T.update(1 / 72, null);
    return { id, text0, nMoved, nAll, ev, dof, open, text1, us, closed: T.st.state.slice(), saved: { ...__app.settings.tear } };
  });
  ok(r4.id === 'complex-m-body' && /Worn edge, 4 small tears/.test(r4.text0), `Medial + Body + Complex ("${r4.text0}")`);
  ok(r4.nMoved < r4.nAll / 3, `complex: only the lips move (${r4.nMoved} of ${r4.nAll} vertices)`);
  ok(r4.ev.includes('take') && r4.dof === 2, `complex: the tip on a lip of small tear 2 takes it (dof ${r4.dof})`);
  ok(r4.open[2] > 0.3 && r4.open.every((x, j) => j === 2 || x === 0), `complex: only that tear opens (${r4.open.map(x => x.toFixed(2))}; "${r4.text1}")`);
  ok(r4.closed.every(x => x === 0), 'complex: let go -> closes');
  console.log(`info: complex touch distance ${r4.us.toFixed(1)} µs per call (desktop Chromium)`);
  ok(r4.saved.type === 'complex' && r4.saved.men === 'm' && r4.saved.loc === 'body', `choice saved (${JSON.stringify(r4.saved)})`);

  // ---- 5. the choice comes back after a reload (settings accept the new types)
  await new Promise(r => setTimeout(r, 800));   // settings are saved 300 ms after a change (repair R2: a little later)
  await page.reload();
  await boot();
  await page.waitForFunction(() => __app.tear.active, null, { timeout: 30000 });
  const back = await page.evaluate(() => __app.tear.cur.model.id);
  ok(back === 'complex-m-body', `after a reload the complex tear is shown again (${back})`);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
