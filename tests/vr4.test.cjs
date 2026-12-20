// knee-tears repair R4 browser test (IWER Quest emulator): inside-out cannula + needle in MR.
// 1. Needle page (from the Repair page "Inside-out" button; the Repair tab stays lit): buttons fit, no overlap, above Exit.
// 2. Short Y press: left rod probe -> IO cannula (curved end drawn in the room and the scope picture, hook hidden); zone and
//    curve buttons change the cannula.
// 3. Cannula through the AL box hole: left trigger = needle 10 mm out (drawn in the room, assistant and scope layers);
//    trigger held = slow advance; grip held = pulled back into the cannula.
// 4. Medial posterior horn longitudinal tear, Valgus position: two needles from the AL-portal direction (cannula tip in front
//    of the meniscus) are recorded as passes once out of the joint (buzz only in the meniscus), the assistant takes them,
//    Make stitch -> a stitch that holds, Tie; live text; spoon in (medial incision): the needle stops on it; aimed at the
//    tibia: bone stops it, grip pulls it back.
// 5. Back to the probe; settings kept after a reload; no page errors.
// Run: python3 -m http.server 8123 &  node tests/vr4.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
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
  await page.waitForFunction(() => __app.danger.ready, null, { timeout: 30000 });
  await page.evaluate(() => {
    const lab = i => (typeof i.label === 'function' ? i.label() : i.label);
    window.__lab = lab;
    window.__nb = re => { const b = __app.menu.pages.needle.find(i => i.type === 'button' && i.y > 80 && re.test(lab(i))); if (!b) throw new Error('no button ' + re); return b; };
    window.__np = async re => { __nb(re).onPress(); await __app.tear._busy; await new Promise(r => setTimeout(r, 120)); };
    window.__io = () => { const I = __app.io, n = I.n, P = __app.probe;
      return { on: I.on, rod: __app.settings.repair.rod, mode: P.mode, locked: n.locked, L: n.L * 1000, stop: n.stop, rec: n.recorded, vis: I.group.visible,
        roomL: I.room.layers.mask, scopeL: I.scope.layers.mask, cannula: P.cannula.visible, hook: P.hook.visible, scopeCan: P.scope.cannula.visible && P.scope.cannula.layers.mask,
        lines: I.lines(), mon: I.monitorLines(), passes: __app.repair.passes.length, stitches: __app.repair.stitches.length, msg: I.msg, id: __app.box.cur.probe.id, has: !!I.cannula }; };
  });

  // ---- 1. the Needle page
  await page.evaluate(() => { __app.menu.setTab('repair'); __app.menu.pages.repair.find(i => i.type === 'button' && /Inside-out/.test(__lab(i))).onPress(); });
  const lay = await page.evaluate(() => {
    const items = __app.menu.pages.needle, btns = items.filter(i => i.type === 'button'), c = document.createElement('canvas').getContext('2d');
    const tight = btns.filter(b => { c.font = `${b.weight || 600} ${b.size || 32}px system-ui, sans-serif`; return c.measureText(__lab(b)).width > b.w - 8; }).map(__lab);
    let overlap = 0;
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) { const a = btns[i], b = btns[j]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap++; }
    const exit = btns.find(b => /Exit|exit/.test(__lab(b))), low = Math.max(...items.filter(i => i.y >= 84 && i.y < exit.y - 10).map(i => i.y + i.h));
    const repTab = btns.find(b => b.y === 16 && __lab(b) === 'Repair');
    return { tab: __app.menu.tab(), tight, overlap, low, exitTop: exit.y, lit: repTab.active(), labels: btns.filter(b => b.y > 80 && b.y < 870).map(__lab), maxX: Math.max(...btns.map(b => b.x + b.w)) };
  });
  ok(lay.tab === 'needle' && lay.lit && lay.tight.length === 0 && lay.overlap === 0 && lay.low <= lay.exitTop - 6 && lay.maxX <= 580,
    `Needle page from the Repair page (Repair tab lit), ${lay.labels.length} buttons fit, no overlap, above Exit (${lay.labels.join(' | ')})${lay.tight.length ? ' too wide: ' + lay.tight.join(', ') : ''}`);
  if (SHOTS) { const png = await page.evaluate(() => __app.menu.panel.canvas.toDataURL('image/png')); fs.writeFileSync(path.join(SHOTS, 'vr4-needle-page.png'), Buffer.from(png.split(',')[1], 'base64')); }

  // ---- 2. short Y press: probe -> IO cannula
  const y0 = await page.evaluate(() => __io());
  await press('y-button', 'left'); await sleep(300);
  const y1 = await page.evaluate(() => __io());
  ok(y0.rod === 'probe' && y1.rod === 'io' && y1.mode === 'io' && y1.cannula && !y1.hook && y1.scopeCan === (1 << 4) && __label !== null,
    `short Y press: left rod ${y0.rod} -> ${y1.rod} (curved cannula drawn, hook hidden, cannula in the scope picture)`);
  ok(await page.evaluate(() => !!__app.xr.session), 'a short Y press does not leave MR');
  const z = await page.evaluate(async () => { const T = __app.THREE, P = __app.probe, e = () => P.exitWorld(new T.Vector3()), d = () => P.dirWorld(new T.Vector3());
    const a = {}; for (const zz of ['Anterior', 'Middle', 'Posterior']) { await __np(new RegExp('^' + zz + '$')); a[zz] = e().angleTo(d()) * 180 / Math.PI; }
    const l = e(); await __np(/^Curve /); const r = e(); const cur = __app.settings.repair.io.curve; await __np(/^Curve /);
    return { a, lr: l.angleTo(r) * 180 / Math.PI, cur, back: __app.settings.repair.io.curve }; });
  ok(Math.abs(z.a.Anterior - 10) < 1 && Math.abs(z.a.Middle - 25) < 1 && Math.abs(z.a.Posterior - 45) < 1 && z.cur === 'right' && z.back === 'left' && Math.abs(z.lr - 90) < 2,
    `zone buttons bend the needle exit ${z.a.Anterior.toFixed(0)}° / ${z.a.Middle.toFixed(0)}° / ${z.a.Posterior.toFixed(0)}°; Curve left <-> right turns it ${z.lr.toFixed(0)}°`);

  // ---- 3. cannula through the AL hole: trigger / hold / grip
  await page.evaluate(async () => { await __app.tear.select('long', 'm', 'post'); __pos('Valgus'); });
  await page.waitForFunction(() => __app.settings.box.pose.id === 'valgus' && !__app.kneePose.moving() && __app.kneePose.res, null, { timeout: 15000 }); await sleep(800);
  await page.evaluate(() => { const T = __app.THREE, h = new T.Vector3(...__app.box.frame.holes.al.p), n = new T.Vector3(...__app.box.frame.holes.al.n);
    __inst('left', 'probe', h.clone().addScaledVector(n, -0.03).toArray(), n.toArray(), 0); });
  await sleep(1500);
  let c0 = null;
  for (const dd of [0.03, 0.04, 0.05, 0.06]) {      // push the cannula in until its tip is in the joint ("Probe to joint")
    await page.evaluate(dd => { const T = __app.THREE, h = new T.Vector3(...__app.box.frame.holes.al.p), n = new T.Vector3(...__app.box.frame.holes.al.n);
      __inst('left', 'probe', h.clone().addScaledVector(n, dd).addScaledVector(new T.Vector3(0.3, -0.1, 0).normalize(), dd * 0.25).toArray(), n.toArray(), 0); }, dd);
    await sleep(1500);
    c0 = await page.evaluate(() => __io());
    if (c0.has) break;
  }
  await press('trigger', 'left'); await sleep(600);
  const c1 = await page.evaluate(() => __io());
  if (process.env.DBG) console.log('DBG c0', JSON.stringify(c0), await page.evaluate(() => JSON.stringify({ front: __app.box.probeFront, stop: __app.box.cur.probe.stop, live: __app.settings.probe.on, vis: __app.probeMount.visible, inJ: __app.box.probeIn })));
  ok(c0.id === 'al' && c0.has && !c0.locked && c1.locked && (Math.abs(c1.L - 10) < 0.3 || (c1.stop && c1.L < 10)) && c1.vis && c1.roomL === (1 | (1 << 5)) && c1.scopeL === (1 << 4),
    `cannula in the AL hole; trigger: needle ${c1.L.toFixed(1)} mm out${c1.stop ? ' (' + c1.stop + ')' : ''}, drawn in the room + assistant view and the scope picture`);
  if (!c1.stop) {
    await page.evaluate(() => __dev.controllers.left.updateButtonValue('trigger', 1)); await sleep(1500);
    await page.evaluate(() => __dev.controllers.left.updateButtonValue('trigger', 0)); await sleep(300);
    const c2 = await page.evaluate(() => __io());
    ok(c2.L > c1.L + 10.5 || (c2.stop && c2.L > c1.L), `trigger held 1.5 s: +10 mm at the press, then slow (8 mm/s): ${c1.L.toFixed(1)} -> ${c2.L.toFixed(1)} mm${c2.stop ? ' (' + c2.stop + ')' : ''}`);
  }
  await page.evaluate(() => __dev.controllers.left.updateButtonValue('squeeze', 1)); await sleep(1500);
  await page.evaluate(() => __dev.controllers.left.updateButtonValue('squeeze', 0)); await sleep(300);
  const c3 = await page.evaluate(() => __io());
  ok(!c3.locked && !c3.vis && c3.passes === 0 && /pulled back/.test(c3.msg), `grip held: needle pulled back into the cannula ("${c3.msg}")`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'vr4-cannula.png') });

  // ---- 4. full passes through the medial posterior horn tear (cannula tip set in front of the meniscus, AL direction)
  await page.evaluate(async () => {
    const TM = await import('/js/tearmath.js'), R = __app.repair, m = R.model, F = m.frag, Lt = TM.fragLineAt(m, (F.a0 + F.a1) / 2), zs = __app.tear.shiftZ();
    const V = TM.V, AL = __app.knee.portalsNow().al.map(x => x / 1000), hard = p => __app.scope.hardDist(...p), men = p => __app.tear.dist(...p);
    const ow = V.mul(V.nrm(V.crs(m.n, Lt.t)), F.orient);
    window.__aim = (h, below = 0) => {
      const r = V.add(V.add(Lt.p, V.mul(ow, 0.0004)), V.mul(m.n, h)), aim = [r[0], r[1], r[2] - zs], e = V.nrm(V.sub(aim, AL));
      let entry = null; for (let l = 0; l < 0.12 && entry === null; l += 0.0002) if (men(V.add(AL, V.mul(e, l))) < 0) entry = l;
      let back = 0.006; while (back > 0.002 && hard(V.add(AL, V.mul(e, entry - back))) < 0.001) back -= 0.0005;
      const B0 = V.add(AL, V.mul(e, entry - back));
      if (below) {   // into the tibial plateau: straight down (knee −y) from the tear until 3 mm deep in bone
        let t2 = aim.slice(); for (let k = 0; k < 200 && hard(t2) > -0.003; k++) t2 = V.add(t2, [0, -0.0002, 0]);
        return { tip: B0, e: V.nrm(V.sub(t2, B0)) };
      }
      return { tip: B0, e };
    };
    const xr = __app.xr, pulse = xr.pulse.bind(xr);
    window.__buzz = { in: 0, out: 0 };
    xr.pulse = (hand, k, ms) => { if (hand === 'left' && __app.io.n.locked) { if (__app.io.buzzMinMM < 0) __buzz.in++; else __buzz.out++; } return pulse(hand, k, ms); };
  });
  /** One needle: presses until it is recorded and taken (or stops). */
  const needle = async (h, below = 0, max = 16) => {
    await page.evaluate(([h, b]) => { __app.io.sim = __aim(h, b); }, [h, below]);
    const seen = [];
    for (let k = 0; k < max; k++) {
      await press('trigger', 'left'); await sleep(250);
      const s = await page.evaluate(() => __io()); seen.push(s);
      if (!s.locked) break;
      if (s.stop) {   // the assistant takes it after 0.8 s (emulator frames are slow and dt is capped: wait up to 3 s)
        for (let w = 0; w < 12; w++) { await sleep(250); const q = await page.evaluate(() => __io()); if (!q.locked || w === 11) { seen.push(q); break; } }
        break;
      }
    }
    return seen;
  };
  const p1 = await needle(0.0025);
  const last1 = p1[p1.length - 1], mid1 = p1.find(s => s.rec);
  const pass1 = await page.evaluate(() => { const p = __app.repair.passes[0]; return p && { crosses: p.crosses, surface: p.surface, cap: p.capsuleMM, skin: p.skinMM, near: p.near && p.near.name }; });
  ok(pass1 && pass1.crosses && mid1 && !last1.locked && /assistant took needle 1/.test(last1.msg),
    `needle 1 (AL direction, Valgus): pass recorded once out of the joint (${pass1 && pass1.surface} surface, crosses the tear, capsule ${pass1 && pass1.cap && pass1.cap.toFixed(1)} mm, skin ${pass1 && pass1.skin && pass1.skin.toFixed(1)} mm past the meniscus); the assistant takes it ("${last1.msg}")`);
  ok(mid1 && mid1.lines.length >= 3 && /crosses the tear: YES/.test(mid1.lines[1]) && mid1.mon.length >= 2, `live text: ${mid1 ? mid1.lines.join(' | ') : '—'}; monitor: ${mid1 ? mid1.mon.join(' | ') : '—'}`);
  const bz = await page.evaluate(() => __buzz);
  ok(bz.in > 0 && bz.out === 0, `buzz only while the needle tip is in the meniscus (${bz.in} buzzes in, ${bz.out} outside)`);
  const p2 = await needle(0.001);
  const st = await page.evaluate(async () => { const n = __app.repair.passes.length; await __np(/^Make stitch$/); const s = __app.repair.stitches[0]; await __np(/^Tie$/);
    return { n, kind: s && s.kind, holds: s && s.holds, tied: s && s.tied, line: __app.repair.stitchLines(1)[0] }; });
  ok(st.n === 2 && st.holds && st.tied, `needle 2 recorded -> Make stitch: ${st.kind} stitch that holds -> Tie (${st.line})`);
  // spoon in (medial incision): the needle stops on it
  await page.evaluate(() => { __app.settings.repair.side = 'medial'; __app.settings.repair.spoon = true; __app.S.changed(); }); await sleep(1500);
  const p3 = await needle(0.0025);
  const l3 = p3[p3.length - 1], s3 = p3.find(s => s.stop === 'spoon');
  if (process.env.DBG) console.log('DBG p3', JSON.stringify(p3.map(s => [s.L, s.stop, s.rec, s.locked, s.msg])));
  ok(s3 && s3.rec && !l3.locked && /off the spoon/.test(l3.msg), `spoon in: needle 3 stops on the spoon at ${s3 ? s3.L.toFixed(1) : '—'} mm, the pass counts, the assistant takes it off the spoon`);
  // aimed into the tibia: bone stops it; grip pulls it back
  const n4 = await page.evaluate(() => __app.repair.passes.length), p4 = await needle(0.0025, 1);
  const s4 = p4.find(s => s.stop) || p4[p4.length - 1];
  await page.evaluate(() => __dev.controllers.left.updateButtonValue('squeeze', 1)); await sleep(1200);
  await page.evaluate(() => __dev.controllers.left.updateButtonValue('squeeze', 0)); await sleep(300);
  const s5 = await page.evaluate(() => __io());
  if (process.env.DBG) console.log('DBG p4', JSON.stringify(p4.map(s => [s.L, s.stop, s.rec, s.locked, s.passes, s.msg])), JSON.stringify(s5));
  ok(s4.stop === 'bone' && s4.passes === n4 && !s5.locked, `aimed into the tibial plateau under the tear: bone stops the needle at ${s4.L.toFixed(1)} mm (no pass); grip pulls it back`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'vr4-passes.png') });

  // ---- 5. back to the probe; kept after a reload
  await page.evaluate(async () => { __app.io.sim = null; await __np(/^Remove last stitch$/); await __np(/^Probe$/); });
  const pr = await page.evaluate(() => __io());
  if (process.env.DBG) console.log('DBG pr', JSON.stringify(pr));
  ok(pr.rod === 'probe' && pr.mode === 'probe' && pr.hook && !pr.cannula && !pr.vis, 'Probe button: hook back, no cannula, no needle');
  await page.evaluate(async () => { await __np(/^IO cannula$/); await __np(/^Middle$/); }); await sleep(800);
  const before = await page.evaluate(() => JSON.stringify({ rod: __app.settings.repair.rod, io: __app.settings.repair.io }));
  await page.reload();
  await boot();
  const after = await page.evaluate(() => JSON.stringify({ rod: __app.settings.repair.rod, io: __app.settings.repair.io }));
  ok(before === after && JSON.parse(after).rod === 'io' && JSON.parse(after).io.zone === 'mid', `after a reload: left rod and cannula kept (${after})`);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
