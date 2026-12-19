// knee-tears repair R3 browser test (IWER Quest emulator): danger structures, posterior incision, spoon, assistant view.
// 1. Repair page: Incision / Spoon / Danger / Back − + / Up − + / Assistant view buttons; labels fit (tests/vr1 checks the
//    whole page fits above the Exit row).
// 2. In MR (box calibrated): danger structures drawn round the knee in the room view (layer 0) and the assistant view
//    layer, never the scope picture; they stay inside the skin; Danger hidden = room view off.
// 3. Incision Medial: opens in the skin (cut), the capsule patch and the spoon shown; Back + / Up + change it; Lateral too.
// 4. Debug stitches on the medial posterior horn longitudinal tear, extension: with the spoon in, needles stop on the spoon;
//    spoon out: they do not, and Tie gives the knot warning; the nearest danger structure and its distance are reported.
// 5. Assistant view: board beside the OR monitor, its picture drawn (not empty), red text when a needle touches a structure.
// 6. Settings kept after a reload; no page errors.
// Run: python3 -m http.server 8123 &  node tests/vr3.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
// Run: python3 -m http.server 8123 &  node tests/vr2.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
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
  const __label = (all, l) => all.split('|').includes(l);

  // ---- a box like the template: AL, AM 49 mm to the right, LOW 49 mm straight below AL; no TOP / TOP-AM
  const AL = [-0.0245, 1.2, -0.5], AM = [0.0245, 1.2, -0.5], LOW = [-0.0245, 1.151, -0.5];
  await page.evaluate(() => { __app.settings.box.side = 'right'; __app.menu.setTab('box'); __app.settings.box.method = 'touch'; __app.box.startCalibrate(); });
  for (const p of [AL, AM, LOW]) {
    await page.evaluate(t => { __app.menu.setTab('box'); __inst('right', 'scope', t, [0, -0.2, -1]); }, p); await sleep(900); await press('trigger'); await sleep(1500);
  }
  await page.evaluate(() => { __app.box.aButton(); __app.box.aButton(); });   // A = skip the wall, A = skip LOW-AM
  await page.waitForFunction(() => __app.box.frame && __app.box.step === 'idle' && __app.kneePose.model && !__app.kneePose.moving() && __app.skin.ready, null, { timeout: 30000 });
  ok(true, 'box calibrated (AL, AM 49 mm apart, LOW below AL), knee positions ready, skin loaded');
  await page.evaluate(() => { Object.assign(__app.settings.skin, { look: 'shown', prep: false, tone: 1 }); __app.settings.kneeLook = 'solid'; __app.S.changed(); });
  await page.waitForFunction(() => __app.danger.ready, null, { timeout: 30000 });
  await page.evaluate(() => {
    const lab = i => (typeof i.label === 'function' ? i.label() : i.label);
    window.__lab = lab;
    window.__rb = re => { const b = __app.menu.pages.repair.find(i => i.type === 'button' && re.test(lab(i))); if (!b) throw new Error('no button ' + re); return b; };
    window.__rp = async re => { __rb(re).onPress(); await __app.tear._busy; await new Promise(r => setTimeout(r, 120)); };
    /** Danger now: drawn, layers, placement, incision, cut, spoon, warnings. */
    window.__d = () => {
      const D = __app.danger, K = __app.skin, sc = __app.scope.camera.layers.mask;
      const roomBits = D.meshes.map(m => m.layers.mask & 1), scopeSees = D.meshes.concat([D.capsuleMesh, D.spoonMesh, D.needleMesh]).some(m => (m.layers.mask & sc) !== 0);
      let bad = 0; for (const m of D.meshes) { const p = m.geometry.attributes.position.array; for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) bad++; }
      return { vis: D.group.visible, onKnee: D.group.matrix.equals(__app.knee.group.matrix), n: D.meshes.length, room: roomBits.every(b => b === 1), roomOff: roomBits.every(b => b === 0),
        assistBit: D.meshes.every(m => m.layers.isEnabled(5)), scopeSees, bad, side: D.side, inc: !!D.inc, cut: K.cutN || 0, capsule: D.capsuleMesh.visible, spoon: D.spoonMesh.visible && D.handleMesh.visible,
        warn: D.warn.map(w => w.id + ':' + w.text), incText: D.incisionText(), interval: D.intervalText(), L: D.inc && D.inc.L, C: D.inc && D.inc.C, board: D.assist.board.visible };
    };
  });

  // ---- 1. Repair page buttons
  await page.evaluate(() => __app.menu.setTab('repair'));
  const lay = await page.evaluate(() => {
    const items = __app.menu.pages.repair, btns = items.filter(i => i.type === 'button' && i.y > 500 && i.y < 870), c = document.createElement('canvas').getContext('2d');
    const tight = btns.filter(b => { c.font = `${b.weight || 600} ${b.size || 32}px system-ui, sans-serif`; return c.measureText(__lab(b)).width > b.w - 8; }).map(__lab);
    return { labels: btns.map(__lab), tight };
  });
  ok(['Incision: off', 'Spoon IN', 'Danger shown', 'Back −', 'Back +', 'Up −', 'Up +', 'Assistant view ON'].every(l => lay.labels.includes(l)) && lay.tight.length === 0,
    `Repair page R3 buttons, labels fit (${lay.labels.join(' | ')})${lay.tight.length ? ' too wide: ' + lay.tight.join(', ') : ''}`);
  if (SHOTS) { const png = await page.evaluate(() => __app.menu.panel.canvas.toDataURL('image/png')); fs.writeFileSync(path.join(SHOTS, 'vr3-repair-page.png'), Buffer.from(png.split(',')[1], 'base64')); }

  // ---- 2. structures in the room view, not the scope; no incision yet
  await page.evaluate(() => __pos('Extension'));
  await page.waitForFunction(() => __app.settings.box.pose.id === 'ext' && !__app.kneePose.moving() && __app.kneePose.res, null, { timeout: 15000 }); await sleep(800);
  const a = await page.evaluate(() => __d());
  ok(a.vis && a.onKnee && a.n === 16 && a.room && a.assistBit && !a.scopeSees && a.bad === 0, `${a.n} danger structures drawn on the knee (room view + assistant layer, not the scope picture)`);
  ok(!a.inc && a.cut === 0 && !a.capsule && !a.spoon && !a.board && /No posterior incision/.test(a.incText), 'no incision yet: skin whole, no capsule / spoon / assistant board');
  await page.evaluate(() => __rp(/^Danger /));
  const a2 = await page.evaluate(() => __d());
  ok(a2.roomOff && a2.assistBit, 'Danger hidden: not in the room view (still in the assistant view)');
  await page.evaluate(() => __rp(/^Danger /));

  // ---- 3. medial incision
  await page.evaluate(() => __rp(/^Incision:/)); await sleep(300);
  const b = await page.evaluate(() => __d());
  ok(b.side === 'medial' && b.inc && b.cut > 20 && b.capsule && b.spoon && Math.abs(b.L * 1000 - 50) < 3,
    `Incision Medial: opens in the skin (${b.cut} skin points cut away), capsule + spoon shown; "${b.incText}"`);
  ok(b.warn.length === 0 && /gastrocnemius/.test(b.interval), `Chahla default (10 mm behind MCL, 5 mm up): no warning; "${b.interval}"`);
  await page.evaluate(async () => { await __rp(/^Back \+$/); await __rp(/^Back \+$/); });
  const b2 = await page.evaluate(() => ({ d: __d(), s: __app.settings.repair.medial }));
  ok(b2.s.backMM === 20 && /20 mm behind the MCL/.test(b2.d.incText) && b2.d.warn.some(w => /^back:/.test(w)), `Back + twice: 20 mm behind the MCL -> warning "${(b2.d.warn[0] || '').split(':').slice(1).join(':')}"`);
  await page.evaluate(async () => { await __rp(/^Back −$/); await __rp(/^Back −$/); await __rp(/^Up \+$/); });
  const b3 = await page.evaluate(() => ({ d: __d(), s: __app.settings.repair.medial }));
  ok(b3.s.backMM === 10 && b3.s.upMM === 10 && b3.d.C[1] > b.C[1] + 0.003 && b3.d.warn.length === 0, `Back − twice, Up +: 10 mm behind, 10 mm above the joint line (centre ${((b3.d.C[1] - b.C[1]) * 1000).toFixed(1)} mm higher)`);
  await page.evaluate(() => __rp(/^Up −$/));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'vr3-medial.png') });

  // ---- 4. debug stitches on the medial posterior horn: spoon in / out; knot warning
  const passInfo = () => page.evaluate(() => {
    const R = __app.repair, ps = R.allPasses();
    return { n: ps.length, ok: ps.filter(p => p.ok).length, spoon: ps.filter(p => p.stop).length, near: ps.filter(p => p.near).map(p => p.near.name + ' ' + p.near.mm.toFixed(1)),
      knot: R.knot, warn: R.warnings(), msg: R.msg, nt: __app.danger.nearestText(R), needles: __app.danger.needleMesh.visible, id: __app.tear.cur && __app.tear.cur.model.id };
  });
  await page.evaluate(async () => { await __app.tear.select('long', 'm', 'post'); __app.repair.update(); await __rp(/^Debug: 3 stitches/); });
  await sleep(300);
  const c = await passInfo();
  ok(c.id === 'long-m-post' && c.n === 6 && c.ok === 6, `${c.id}: debug 3 stitches (${c.n} passes)`);
  ok(c.spoon >= c.n - 1 && c.needles && !c.knot && !c.nt.red, `spoon IN: ${c.spoon} of ${c.n} needles stop on the spoon, none touches a nerve / vessel ("${c.nt.text}"); no knot warning`);
  if (process.env.DBG) console.log(JSON.stringify(await page.evaluate(() => __app.repair.allPasses().map(p => ({ exit: p.exit && p.exit.k.map(x => +(x * 1000).toFixed(1)), cap: p.capsule && p.capsule.map(x => +(x * 1000).toFixed(1)), capMM: p.capsuleMM, skinMM: p.skinMM, stop: p.stop && p.stop.mm, near: p.near && { n: p.near.id, mm: p.near.mm, at: p.near.at && p.near.at.map(x => +(x * 1000).toFixed(1)) }, end: p.outPath[p.outPath.length - 1].map(x => +(x * 1000).toFixed(1)) })))));
  console.log(`info: nearest structures to the needles: ${c.near.join(', ')} · page: "${c.nt.text}"`);
  await page.evaluate(() => __rp(/^Spoon /)); await sleep(300);
  const c2 = await passInfo();
  ok(c2.spoon === 0, `spoon OUT: no needle stops (${c2.spoon})`);
  await page.evaluate(async () => { await __rp(/^Debug: 3 stitches/); }); await sleep(300);
  const c3 = await passInfo();
  ok(c3.knot && /knot may trap/i.test(c3.knot) && c3.warn.includes(c3.knot), `spoon out + Tie: "${c3.knot}"`);
  await page.evaluate(() => __rp(/^Spoon /)); await sleep(300);

  // ---- 5. assistant view
  await sleep(500);
  const e = await page.evaluate(() => {
    const A = __app.danger.assist, r = __app.renderer, n = 320, buf = new Uint8Array(n * n * 4);
    r.readRenderTargetPixels(A.rt, 0, 0, n, n, buf);
    let fg = 0; for (let i = 0; i < buf.length; i += 4) if (Math.abs(buf[i] - 0x2a) + Math.abs(buf[i + 1] - 0x0f) + Math.abs(buf[i + 2] - 0x0c) > 30) fg++;
    const red = __app.danger.nearestText({ allPasses: () => [{ near: { touch: true, name: 'saphenous nerve', mm: 0 } }] });
    const wp = new __app.THREE.Vector3(); A.board.getWorldPosition(wp); const mp = new __app.THREE.Vector3(); __app.scope.monitor.getWorldPosition(mp);
    return { vis: A.board.visible, on: A.on, parent: A.board.parent === __app.scope.monitor, fg: fg / (n * n), red, dx: wp.distanceTo(mp) / __app.scope.monitor.scale.x };
  });
  ok(e.vis && e.on && e.parent && e.dx > 0.3 && e.dx < 0.6, `assistant view board beside the OR monitor (${(e.dx * 1000).toFixed(0)} mm from its centre at 600 mm monitor width)`);
  ok(e.fg > 0.05, `assistant picture drawn: ${(e.fg * 100).toFixed(0)} % of it shows the wound (spoon / capsule / structures)`);
  ok(e.red.red && /TOUCHES the saphenous nerve/.test(e.red.text), `a needle touching a structure -> red "${e.red.text}"`);
  if (SHOTS) {
    const png = await page.evaluate(() => { const A = __app.danger.assist, n = 320, buf = new Uint8Array(n * n * 4); __app.renderer.readRenderTargetPixels(A.rt, 0, 0, n, n, buf);
      const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n);
      for (let y = 0; y < n; y++) im.data.set(buf.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4); x.putImageData(im, 0, 0); return c.toDataURL('image/png'); });
    fs.writeFileSync(path.join(SHOTS, 'vr3-assist.png'), Buffer.from(png.split(',')[1], 'base64'));
  }
  await page.evaluate(() => __rp(/^Assistant view/)); await sleep(300);
  const e2 = await page.evaluate(() => __app.danger.assist.board.visible);
  ok(!e2, 'Assistant view off: board hidden');
  await page.evaluate(() => __rp(/^Assistant view/));

  // ---- lateral incision
  await page.evaluate(() => __rp(/^Incision:/)); await sleep(300);
  const f = await page.evaluate(() => __d());
  ok(f.side === 'lateral' && f.inc && f.cut > 20 && f.spoon && f.warn.length === 0 && /LCL/.test(f.incText), `Incision Lateral: "${f.incText}"`);
  await page.evaluate(async () => { for (let i = 0; i < 3; i++) await __rp(/^Back \+$/); });
  const f2 = await page.evaluate(() => __d());
  ok(f2.warn.some(w => /^back:.*peroneal/.test(w)), `Lateral 20 mm behind the LCL -> "${(f2.warn.find(w => /peroneal/.test(w)) || '').slice(5)}"`);
  await page.evaluate(async () => { for (let i = 0; i < 3; i++) await __rp(/^Back −$/); await __rp(/^Incision:/); await __rp(/^Incision:/); });
  await sleep(800);   // saved 300 ms after a change

  // ---- 6. kept after a reload
  const before = await page.evaluate(() => JSON.stringify(__app.settings.repair));
  await page.reload();
  await boot();
  await page.waitForFunction(() => __app.danger.ready && __app.skin.ready, null, { timeout: 30000 });
  const after = await page.evaluate(() => JSON.stringify(__app.settings.repair));
  ok(before === after && JSON.parse(after).side === 'medial', `after a reload: repair settings kept (${after})`);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
