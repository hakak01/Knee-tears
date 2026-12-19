// knee-tears repair R2 browser test (IWER Quest emulator): the SKIN over the room knee (js/skin.js, models/knee/skin.glb).
// 1. Knee page: Knee look / Skin / Prep + drape / Tone buttons; labels fit; nothing runs into the Exit row.
// 2. In MR (box calibrated): the skin is drawn over the knee in the ROOM view only (layer 0; the scope camera sees only the
//    scope layer), the knee inside is not drawn while the skin is shown; the scope picture is the same with the skin
//    shown or hidden.
// 3. The 5 knee positions: the skin bends with the knee, stays off the bones (≥ 2 mm) and its stab incisions stay on the
//    AL / AM portals (and so on the box holes).
// 4. Looks: see-through (knee drawn inside), hidden, prepped + draped (drapes shown, iodine colour), tone; kept after a reload.
// 5. Repair: a pass shows its skin exit.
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

  // ---- 1. Knee page layout
  await page.evaluate(() => __app.menu.setTab('knee'));
  const lay = await page.evaluate(() => {
    const items = __app.menu.pages.knee, lab = i => (typeof i.label === 'function' ? i.label() : i.label);
    const exit = items.find(i => i.type === 'button' && /Exit MR/.test(lab(i))), exitTop = exit.y;
    const own = items.filter(i => i.y >= 84 && i.y < exitTop - 10), low = Math.max(...own.map(i => i.y + i.h));
    const btns = own.filter(i => i.type === 'button'), c = document.createElement('canvas').getContext('2d');
    const tight = btns.filter(b => { c.font = `${b.weight || 600} ${b.size || 32}px system-ui, sans-serif`; return c.measureText(lab(b)).width > b.w - 8; }).map(lab);
    let overlap = 0;
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) { const a = own[i], b = own[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap++; }
    return { labels: btns.map(lab), low, exitTop, tight, overlap };
  });
  ok(['Knee solid', 'Skin shown', 'Prep + drape off', 'Tone: medium'].every(l => lay.labels.includes(l)), `Knee page buttons (${lay.labels.join(' | ')})`);
  ok(lay.tight.length === 0 && lay.overlap === 0 && lay.low <= lay.exitTop, `labels fit their buttons${lay.tight.length ? ' (too wide: ' + lay.tight.join(', ') + ')' : ''}, nothing overlaps (${lay.overlap}), page ends ${lay.low} <= Exit row ${lay.exitTop}`);
  if (SHOTS) { const png = await page.evaluate(() => __app.menu.panel.canvas.toDataURL('image/png')); fs.writeFileSync(path.join(SHOTS, 'vr2-knee-page.png'), Buffer.from(png.split(',')[1], 'base64')); }

  await page.evaluate(() => {
    const lab = i => (typeof i.label === 'function' ? i.label() : i.label);
    window.__knee = re => { const b = __app.menu.pages.knee.find(i => i.type === 'button' && re.test(lab(i))); if (!b) throw new Error('no button ' + re); b.onPress(); };
    /** The skin now: shown, layers, the knee inside, how far its skin points are from bone, incisions vs portals (mm). */
    window.__skin = () => {
      const K = __app.skin, k = __app.knee, P = __app.parts, a = K.mesh.geometry.attributes.position.array, kinds = K.kind, s = 1000;
      let minBone = Infinity;
      for (let i = 0; i < kinds.length; i += 3) if (kinds[i] === 0) minBone = Math.min(minBone, P.boneDist(a[3 * i], a[3 * i + 1], a[3 * i + 2]));
      const pn = k.portalsNow(), off = {};
      for (const sd of ['al', 'am']) { const ids = K.slitIds[sd], c = [0, 0, 0]; for (const i of ids) for (let q = 0; q < 3; q++) c[q] += a[3 * i + q] / ids.length;
        off[sd] = Math.hypot(c[0] * s - pn[sd][0], c[1] * s - pn[sd][1], c[2] * s - pn[sd][2]); }
      const inside = Object.values(k.parts).filter(m => m.visible).length, all = Object.keys(k.parts).length;
      const scopeSees = (__app.scope.camera.layers.mask & K.mesh.layers.mask) !== 0 || (K.drape && (__app.scope.camera.layers.mask & K.drape.layers.mask) !== 0);
      return { vis: K.group.visible, onKnee: K.group.matrix.equals(k.group.matrix), minBone: minBone * 1000, off, inside, all, scopeSees, pushed: K.pushed, pin: K.pinMM,
        drape: !!(K.drape && K.drape.visible), transparent: K.mat.transparent, opacity: K.mat.opacity, color: Array.from(K.mesh.geometry.attributes.color.array.slice(0, 3)),
        pose: __app.settings.box.pose.id, moving: __app.kneePose.moving(), flex: __app.kneePose.res && __app.kneePose.res.flexDeg };
    };
    /** The scope picture drawn twice in the same instant (nothing else moves): skin shown, then skin + its hiding of the knee
     *  undone. Returns the largest pixel difference and the mean brightness. */
    window.__scopeSame = () => {
      const T = __app.THREE, r = __app.renderer, sc = __app.scope, K = __app.skin, scene = sc.scene || __app.scene, n = 96, bg = scene.background;
      const pic = () => { const rt = new T.WebGLRenderTarget(n, n), buf = new Uint8Array(n * n * 4), xr = r.xr.enabled, old = r.getRenderTarget();
        r.xr.enabled = false; scene.background = new T.Color(0); r.setRenderTarget(rt); r.clear(); r.render(scene, sc.camera); r.readRenderTargetPixels(rt, 0, 0, n, n, buf);
        r.setRenderTarget(old); r.xr.enabled = xr; scene.background = bg; rt.dispose(); return buf; };
      const a = pic(); K.group.visible = false; __app.knee.hideInside(false);
      const b = pic(); K.group.visible = true; __app.knee.hideInside(true);
      let d = 0, sum = 0; for (let i = 0; i < a.length; i++) { d = Math.max(d, Math.abs(a[i] - b[i])); if (i % 4 < 3) sum += a[i]; }
      return { diff: d, mean: sum / (n * n * 3) };
    };
  });

  // ---- 2. room view only; the knee inside hidden while the skin is shown; the scope picture unchanged
  await page.evaluate(() => __app.menu.setTab('box'));
  await page.evaluate(t => __inst('right', 'scope', t, [0, -0.15, -1]), [AL[0], AL[1] - 0.004, AL[2] - 0.03]); await sleep(1500);
  const a = await page.evaluate(() => __skin());
  ok(a.vis && a.onKnee && !a.scopeSees, `skin drawn on the knee in the room view; the scope camera does not see it (layers)`);
  ok(a.inside === 0, `skin shown: the knee inside is not drawn (${a.inside} of ${a.all} parts drawn)`);
  const p1 = await page.evaluate(() => __scopeSame());
  ok(p1.mean > 3 && p1.diff === 0, `scope picture exactly the same with the skin shown or not (largest pixel difference ${p1.diff}; mean brightness ${p1.mean.toFixed(0)})`);
  await page.evaluate(() => { __app.settings.skin.look = 'hidden'; __app.S.changed(); }); await sleep(600);
  const b = await page.evaluate(() => __skin());
  ok(!b.vis && b.inside === b.all, `Skin hidden: no skin, the knee drawn (${b.inside} of ${b.all} parts)`);
  await page.evaluate(() => { __app.settings.skin.look = 'shown'; __app.S.changed(); }); await sleep(400);

  // ---- 3. the 5 positions
  for (const [label, id] of [['Flexion', 'flex90'], ['Extension', 'ext'], ['Valgus', 'valgus'], ['Figure-of-4', 'fig4'], ['PM horn', 'pmh']]) {
    await page.evaluate(l => __pos(l), label);
    await page.waitForFunction(i => __app.settings.box.pose.id === i && !__app.kneePose.moving() && __app.kneePose.res, id, { timeout: 15000 }); await sleep(800);
    const s = await page.evaluate(() => __skin());
    ok(s.vis && s.onKnee && s.minBone >= 2 && s.off.al < 0.5 && s.off.am < 0.5,
      `${label} (${s.flex.toFixed(0)}°): skin on the knee, ≥ ${s.minBone.toFixed(1)} mm off bone (${s.pushed} points pushed), incisions on the portals (AL ${s.off.al.toFixed(2)}, AM ${s.off.am.toFixed(2)} mm; moved ${(s.pin || 0).toFixed(1)} mm)`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `vr2-${id}.png`) });
  }

  // ---- 4. looks
  await page.evaluate(() => { __app.menu.setTab('knee'); __knee(/^Skin /); }); await sleep(500);
  const c = await page.evaluate(() => __skin());
  ok(__label(await page.evaluate(() => __app.menu.pages.knee.map(i => (typeof i.label === 'function' ? i.label() : i.label)).join('|')), 'Skin see-thru') && c.vis && c.transparent && c.opacity < 0.5 && c.inside === c.all,
    `Skin button -> see-through: skin ${(c.opacity * 100).toFixed(0)} % opaque, the knee drawn inside (${c.inside} parts)`);
  await page.evaluate(() => __knee(/^Skin /)); await sleep(400);
  const d = await page.evaluate(() => __skin());
  ok(!d.vis && d.inside === d.all, 'Skin button again -> hidden: no skin, the knee drawn');
  await page.evaluate(() => { __knee(/^Skin /); __knee(/^Prep \+ drape/); }); await sleep(500);
  const e = await page.evaluate(() => __skin());
  ok(e.vis && !e.transparent && e.drape && e.inside === 0, `Skin shown again; Prep + drape ON: drapes shown`);
  await page.evaluate(() => __knee(/^Tone/)); await sleep(500);
  const f = await page.evaluate(() => ({ s: __skin(), tone: __app.settings.skin.tone }));
  ok(f.tone === 2, `Tone button: medium -> ${['light', 'medium', 'dark'][f.tone]}`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'vr2-prep.png') });
  await sleep(800);   // saved 300 ms after a change

  // ---- 5. repair: skin exit shown for a pass (the debug stitches on the medial body longitudinal tear)
  const r = await page.evaluate(async () => {
    const T = __app.tear, R = __app.repair, tm = await import('/js/tearmath.js'), V = tm.V;
    await T.select('long', 'm', 'body');
    const m = T.cur.model, F = m.frag, a = (F.a0 + F.a1) / 2, L = tm.fragLineAt(m, a), out = V.mul(V.nrm(V.crs(m.n, L.t)), F.orient), e = R.env();
    // inside-out: from the inner part across the tear to the rim and on out (as tests/skin.test.mjs)
    const start = V.add(V.add(L.p, V.mul(out, -0.006)), V.mul(m.n, 0.0005)), end = V.add(V.add(L.p, V.mul(out, 0.012)), V.mul(m.n, -0.001));
    const p = R.addPass([start, end].map(q => [q[0], q[1], q[2] - e.shiftZ]));
    return { ok: !!(p && p.ok), skin: p && p.skin, skinMM: p && p.skinMM, capsuleMM: p && p.capsuleMM, msg: R.msg };
  });
  ok(r.ok && r.skin && r.skinMM > (r.capsuleMM || 0) && /skin \d/.test(r.msg), `repair pass: skin exit ${r.skinMM && r.skinMM.toFixed(1)} mm past the meniscus ("${r.msg}")`);
  await page.evaluate(() => __app.repair.clear && __app.repair.clear());

  // ---- 6. kept after a reload
  await page.reload();
  await boot();
  await page.waitForFunction(() => __app.skin.ready, null, { timeout: 30000 });
  const g = await page.evaluate(() => __app.settings.skin);
  ok(g.look === 'shown' && g.prep === true && g.tone === 2, `after a reload: skin ${g.look}, prep + drape ${g.prep ? 'on' : 'off'}, tone ${g.tone}`);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
