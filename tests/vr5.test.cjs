// knee-tears repair R5 browser test (IWER Quest emulator): outside-in in MR.
// 1. Outside-in page (Repair page "Outside-in" button; the Repair tab stays lit): buttons fit, no overlap, above Exit; the
//    Repair page's two needle buttons fit.
// 2. Short Y presses cycle the left rod probe -> IO cannula -> OI needle (thin straight needle) -> grasper (jaws) -> probe.
// 3. The 4 window outlines are drawn on the box walls while the page is open.
// 4. Knee at 90°, medial body longitudinal tear: the OI needle (left rod) pushed through the MEDIAL window: held at the window
//    (box hole 'oi'), tip in the knee, live text, buzz only while its tip crosses the meniscus, skin puncture marked;
//    "Feed suture" -> pass 1, its end in the joint, needle 1 left in (drawn in the room + scope picture when the rod leaves).
// 5. Grasper (real hole lock in AL, jaws close on the trigger), grab the end, pull out of the portal -> needle 1 removed.
// 6. Needle 2 ~4 mm along the tear -> "Feed loop" -> loop drawn; grasper puts the end through the loop -> "Pull loop" ->
//    a mattress stitch that holds; "Tie over capsule".
// 7. A needle into the tibia: bone stops the drawn needle. Window calibration: "Window Medial" + 4 scope-tip corner touches
//    (right trigger) saves it (box coordinates). Kept after a reload; no page errors.
// Run: python3 -m http.server 8123 &  node tests/vr5.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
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
  /** Boot, enter MR, rod + probe calibrated, controllers driven by target poses (as tests/vr4.test.cjs). */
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
      window.__lab = i => (typeof i.label === 'function' ? i.label() : i.label);
      window.__btn = (pg, re) => { const b = __app.menu.pages[pg].find(i => i.type === 'button' && i.y > 80 && re.test(__lab(i))); if (!b) throw new Error('no button ' + re); return b; };
      window.__ob = async re => { __btn('oi', re).onPress(); await __app.tear._busy; await new Promise(r => setTimeout(r, 120)); };
      window.__pos = label => { const b = __app.menu.pages.pose.find(i => i.type === 'button' && __lab(i) === label); if (!b) throw new Error('no button ' + label); b.onPress(); };
      window.__oi = () => { const O = __app.oi, P = __app.probe, R = __app.repair;
        return { rod: __app.settings.repair.rod, mode: P.mode, step: O.step, live: !!O.live, win: O.live && O.live.win, id: __app.box.cur.probe.id, canFeed: O.canFeed(),
          an: O.an && { ok: O.an.ok, crosses: O.an.crosses, surface: O.an.surface, near: O.an.near && O.an.near.name, why: O.an.why }, freeMM: O.freeMM,
          lines: O.lines(), mon: O.monitorLines(), msg: O.msg, passes: R.passes.length, stitches: R.stitches.length, n1: !!O.n1, n2: !!O.n2, held: O.held,
          marks: O.marks.length, punct: !!O.puncture, needle1: O.needles[0][0].visible, needle1S: O.needles[0][1].visible && O.needles[0][1].layers.mask,
          loop: O.loop[0].visible, sut: O.sutures[0].visible, sutS: O.sutures[1].layers.mask, jaws: P.jaws[0].visible, closed: P.jawClosed,
          shaftK: P.shaft.scale.x, hook: P.hook.visible }; };
    });
  };
  await page.goto(PAGE);
  await boot();

  // ---- the box (as the template: AL, AM 49 mm to the right, LOW 49 mm below AL)
  const AL = [-0.0245, 1.2, -0.5], AM = [0.0245, 1.2, -0.5], LOW = [-0.0245, 1.151, -0.5];
  await page.evaluate(() => { __app.settings.box.side = 'right'; __app.menu.setTab('box'); __app.settings.box.method = 'touch'; __app.box.startCalibrate(); });
  for (const p of [AL, AM, LOW]) {
    await page.evaluate(t => { __app.menu.setTab('box'); __inst('right', 'scope', t, [0, -0.2, -1]); }, p); await sleep(900); await press('trigger'); await sleep(1500);
  }
  await page.evaluate(() => { __app.box.aButton(); __app.box.aButton(); });
  await page.waitForFunction(() => __app.box.frame && __app.box.step === 'idle' && __app.kneePose.model && !__app.kneePose.moving() && __app.skin.ready, null, { timeout: 30000 });
  await page.waitForFunction(() => __app.danger.ready, null, { timeout: 30000 });
  ok(true, 'box calibrated, knee positions ready, skin + danger structures loaded');

  // ---- 1. pages
  await page.evaluate(() => { __app.menu.setTab('repair'); __btn('repair', /Outside-in/).onPress(); });
  const fit = pg => page.evaluate(pg => {
    const items = __app.menu.pages[pg], btns = items.filter(i => i.type === 'button'), c = document.createElement('canvas').getContext('2d');
    const tight = btns.filter(b => { c.font = `${b.weight || 600} ${b.size || 32}px system-ui, sans-serif`; return c.measureText(__lab(b)).width > b.w - 8; }).map(__lab);
    let overlap = 0;
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) { const a = btns[i], b = btns[j]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap++; }
    const tx = items.filter(i => i.type !== 'button' && i.y > 80 && i.y < 870);
    let tOver = 0;
    for (const t of tx) for (const b of btns) if (t.x < b.x + b.w && b.x < t.x + t.w && t.y < b.y + b.h && b.y < t.y + t.h) tOver++;
    const exit = btns.find(b => /Exit|exit/.test(__lab(b))), low = Math.max(...items.filter(i => i.y >= 84 && i.y < exit.y - 10).map(i => i.y + i.h));
    const repTab = btns.find(b => b.y === 16 && __lab(b) === 'Repair');
    return { tab: __app.menu.tab(), tight, overlap, tOver, low, exitTop: exit.y, lit: repTab.active(), n: btns.filter(b => b.y > 80 && b.y < 870).length, maxX: Math.max(...btns.map(b => b.x + b.w)) };
  }, pg);
  const L1 = await fit('oi'), L0 = await fit('repair');
  ok(L1.tab === 'oi' && L1.lit && !L1.tight.length && !L1.overlap && !L1.tOver && L1.low <= L1.exitTop - 6 && L1.maxX <= 580,
    `Outside-in page from the Repair page (Repair tab lit): ${L1.n} buttons fit, no overlap (text ${L1.tOver}), above Exit${L1.tight.length ? ' too wide: ' + L1.tight.join(', ') : ''}`);
  ok(!L0.tight.length && !L0.overlap && !L0.tOver, `Repair page: Inside-out + Outside-in buttons fit, no overlap${L0.tight.length ? ' too wide: ' + L0.tight.join(', ') : ''}`);
  if (SHOTS) { const png = await page.evaluate(() => __app.menu.panel.canvas.toDataURL('image/png')); fs.writeFileSync(path.join(SHOTS, 'vr5-oi-page.png'), Buffer.from(png.split(',')[1], 'base64')); }

  // ---- 2. short Y cycles the left rod
  const seq = [await page.evaluate(() => __oi())];
  for (let i = 0; i < 4; i++) { await press('y-button', 'left'); await sleep(300); seq.push(await page.evaluate(() => __oi())); }
  ok(seq.map(s => s.rod).join(' ') === 'probe io oi grasp probe' && seq[2].mode === 'oi' && seq[2].shaftK < 0.5 && !seq[2].hook && seq[3].jaws && !seq[3].hook && seq[4].hook && !seq[4].jaws,
    `short Y: ${seq.map(s => s.rod).join(' -> ')} (OI = thin straight needle, grasper = jaws)`);
  ok(await page.evaluate(() => !!__app.xr.session), 'short Y presses do not leave MR');

  // ---- 3. window outlines
  const wo = await page.evaluate(() => ({ vis: __app.oiwin.group.visible, n: __app.oiwin.room().length, st: __app.oiwin.statusText() }));
  ok(wo.vis && wo.n === 4, `4 window outlines drawn on the box walls (${wo.st})`);

  // ---- 4. OI needle through the medial window into the medial body tear (90°)
  await page.evaluate(async () => { await __app.tear.select('long', 'm', 'body'); __app.menu.setTab('pose'); __pos('Flexion'); __pos('90°'); __app.menu.setTab('oi'); });
  await page.waitForFunction(() => __app.settings.box.pose.id === 'flex90' && !__app.kneePose.moving() && __app.kneePose.res, null, { timeout: 15000 }); await sleep(1200);
  /** A clear needle line from the medial window to the inner part of the tear at place k (0..1), dy up: room tip + dir. */
  await page.evaluate(async () => {
    const TM = await import('/js/tearmath.js'), RM = await import('/js/repairmath.js'), OM = await import('/js/outsidemath.js'), V = TM.V, T = __app.THREE;
    const R = __app.repair, K = __app.knee, toRoom = p => new T.Vector3(...p).applyMatrix4(K.group.matrix).toArray(), toKnee = p => new T.Vector3(...p).applyMatrix4(__app.kneeToScan).toArray();
    window.__line = (k, wid = 'med') => {
      const m = R.model, F = m.frag, zs = __app.tear.shiftZ(), w = __app.oiwin.room().find(q => q.id === wid), hard = p => __app.scope.hardDist(...p);
      let best = null; window.__dbg = { clear: 0, men: 0, notOk: 0, notCross: 0, why: '' };
      for (const [dy, dk, depth] of [0.0005, -0.0005, 0.0015, -0.0015].flatMap(dy => [0, 0.05, -0.05].flatMap(dk => [0.006, 0.004, 0.0025].map(dp => [dy, dk, dp])))) {
        const a = F.a0 + (F.a1 - F.a0) * (k + dk), Lt = TM.fragLineAt(m, a), ar = V.add(V.add(Lt.p, V.mul(RM.tearLocal(m, Lt.p).out, -0.0025)), [0, dy, 0]), aim = [ar[0], ar[1], ar[2] - zs];
        for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
          const wb = V.add(w.c, V.add(V.mul(w.u, (i / 4 - 0.5) * w.w * 0.8), V.mul(w.v, (j / 4 - 0.5) * w.h * 0.8))), E = toKnee(wb), e = V.nrm(V.sub(aim, E)), tip = V.add(aim, V.mul(e, depth));
          let clear = true; for (let s = 0; s <= Math.hypot(...V.sub(tip, E)); s += 0.0005) if (hard(V.add(E, V.mul(e, s))) < 0.0008) { clear = false; break; }
          if (!clear) { __dbg.clear++; continue; }
          if (__app.tear.dist(...tip) < 0.0005) { __dbg.men++; continue; }
          const an = RM.analysePass(R.env(), OM.passPath(tip, E));
          if (!an.ok) { __dbg.notOk++; __dbg.why = an.why; continue; }
          if (!an.crosses) { __dbg.notCross++; continue; }
          const sc = (an.cross.angleDeg ?? 90) + depth * 2000; if (!best || sc > best.sc) best = { sc, tipW: toRoom(tip), E, e, aimW: toRoom(aim), dirW: V.nrm(V.sub(toRoom(tip), wb)) };
        }
      }
      return best;
    };
    const xr = __app.xr, pulse = xr.pulse.bind(xr);
    window.__buzz = { in: 0, out: 0 };
    xr.pulse = (hand, kk, ms) => { if (hand === 'left' && __app.settings.repair.rod === 'oi') { if (__app.oi.freeMM < 0.2) __buzz.in++; else __buzz.out++; } return pulse(hand, kk, ms); };
  });
  await page.evaluate(async () => { await __ob(/^OI needle$/); });
  const ln = await page.evaluate(() => __line(0.5));
  ok(!!ln, 'a clear needle line from the medial window across the tear found' + (ln ? '' : ' ' + JSON.stringify(await page.evaluate(() => __dbg))));
  // push in steps: from 20 mm short of the meniscus to 6 mm past the tear into the joint
  const steps = [];
  for (const back of [0.03, 0.02, 0.014, 0.011, 0.008, 0.006, 0.004, 0.002, 0, -0.003]) {   // last: 3 mm on (bone / cartilage stop holds it)
    await page.evaluate(([l, b]) => { const T = __app.THREE, tip = new T.Vector3(...l.tipW).addScaledVector(new T.Vector3(...l.dirW), -b); __inst('left', 'probe', tip.toArray(), l.dirW); }, [ln, back]);
    await sleep(back === 0.03 ? 1500 : 450);
    steps.push(await page.evaluate(() => ({ ...__oi(), buzz: { ...__buzz } })));
  }
  const s0 = steps[1], sIn = steps[4], sN = steps[steps.length - 1];   // steps[0]: the tip not yet through the window
  if (process.env.DBG) console.log('DBG steps', JSON.stringify(steps.map(s => [s.id, s.live, s.freeMM, s.buzz, s.an])));
  ok(s0.id === 'oi' && s0.live && s0.win === 'med' && sIn.buzz.in === 0, `OI needle through the medial window: held there (box hole "${s0.id}"), tip in the knee, no buzz on the way in`);
  ok(sN.buzz.in > 0 && sN.buzz.out === 0, `buzz only while the needle tip crosses the meniscus (${sN.buzz.in} in, ${sN.buzz.out} outside)`);
  ok(sN.an && sN.an.ok && sN.an.crosses && sN.canFeed && sN.punct && /crosses the tear: YES/.test(sN.lines.join(' ')), `live: ${sN.lines.slice(1).join(' | ')}; monitor: ${sN.mon.join(' | ')}`);
  await page.evaluate(async () => { await __ob(/^Feed suture$/); }); await sleep(400);
  const f1 = await page.evaluate(() => __oi());
  ok(f1.step === 'grab' && f1.passes === 1 && f1.n1 && f1.marks === 1 && f1.sut && f1.sutS === (1 << 4), `Feed suture: pass 1 recorded, suture end in the joint (room + scope picture), skin puncture marked ("${f1.msg}")`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'vr5-needle1.png') });

  // ---- 5. grasper in AL (real hole lock), jaws, grab the end, pull it out
  await page.evaluate(async () => { await __ob(/^Grasper$/); const T = __app.THREE, h = new T.Vector3(...__app.box.frame.holes.al.p), n = new T.Vector3(...__app.box.frame.holes.al.n);
    __inst('left', 'probe', h.clone().addScaledVector(n, 0.05).toArray(), n.toArray()); });
  await sleep(1500);
  const g0 = await page.evaluate(() => __oi());
  await page.evaluate(() => __dev.controllers.left.updateButtonValue('trigger', 1)); await sleep(400);
  const g1 = await page.evaluate(() => __oi());
  await page.evaluate(() => __dev.controllers.left.updateButtonValue('trigger', 0)); await sleep(300);
  ok(g0.id === 'al' && g0.jaws && !g0.closed && g1.closed && g0.needle1 && g0.needle1S === (1 << 4) && g1.step === 'grab',
    `grasper in the AL hole, jaws close while the trigger is held; needle 1 stays in (drawn room + scope); far from the end: no grab ("${g1.msg}")`);
  // the grasper's tip at the suture end (sim: the true hole lock stops it on the meniscus), trigger = grab, out of the portal
  await page.evaluate(() => { const O = __app.oi, h = new __app.THREE.Vector3(...__app.box.frame.holes.al.p).applyMatrix4(__app.kneeToScan).toArray();
    O.sim = { grasper: { tip: O.endPoint(), inHole: true, portal: h } }; });
  await press('trigger', 'left'); await sleep(300);
  const g2 = await page.evaluate(() => __oi());
  await page.evaluate(() => { __app.oi.sim.grasper.inHole = false; }); await sleep(300);
  const g3 = await page.evaluate(() => __oi());
  ok(g2.step === 'pullout' && g2.held && g3.step === 'needle2' && !g3.n1 && !g3.needle1 && g3.sut, `trigger at the end = grab; out of the portal: end out, needle 1 removed ("${g3.msg}")`);

  // ---- 6. needle 2, loop, thread, pull loop, tie
  await page.evaluate(async () => { __app.oi.sim = null; __inst('left', 'probe', [0, 1.6, 0], [0, 0, -1]); await __ob(/^OI needle$/); }); await sleep(800);
  const ln2 = await page.evaluate(() => { const a = __line(0.5), R = __app.repair.model, F = R.frag, k = (0.004 / (F.a1 - F.a0)); return __line(0.5 + k); });
  for (const back of [0.03, 0.01, 0.004, 0]) {
    await page.evaluate(([l, b]) => { const T = __app.THREE, tip = new T.Vector3(...l.tipW).addScaledVector(new T.Vector3(...l.dirW), -b); __inst('left', 'probe', tip.toArray(), l.dirW); }, [ln2, back]);
    await sleep(back === 0.03 ? 1500 : 450);
  }
  const n2 = await page.evaluate(() => __oi());
  await page.evaluate(async () => { await __ob(/^Feed loop$/); }); await sleep(400);
  const n3 = await page.evaluate(() => __oi());
  ok(n2.canFeed && n3.step === 'thread' && n3.passes === 2 && n3.loop && n3.marks === 2, `needle 2 -> Feed loop: pass 2, wire loop in the joint ("${n3.msg}")`);
  await page.evaluate(async () => { await __ob(/^Grasper$/); const O = __app.oi, h = new __app.THREE.Vector3(...__app.box.frame.holes.al.p).applyMatrix4(__app.kneeToScan).toArray();
    O.sim = { grasper: { tip: O.loopCentre(), inHole: true, portal: h } }; });
  await press('trigger', 'left'); await sleep(300);
  const t1 = await page.evaluate(() => __oi());
  const st = await page.evaluate(async () => { await __ob(/^Pull loop$/); const s = __app.repair.stitches[0]; const r = { kind: s && s.kind, holds: s && s.holds, oi: s && s.oi, step: __app.oi.step };
    await __ob(/^Tie over capsule$/); r.tied = s && s.tied; r.line = __app.repair.stitchLines(1)[0]; return r; });
  ok(t1.step === 'pull' && st.holds && st.oi && st.tied && st.step === 'needle1', `end through the loop -> Pull loop: ${st.kind} mattress stitch that holds -> Tie over capsule (${st.line})`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'vr5-stitch.png') });

  // ---- 7. bone stops the drawn needle; window calibration; reload
  await page.evaluate(async () => { __app.oi.sim = null; __inst('left', 'probe', [0, 1.6, 0], [0, 0, -1]); await __ob(/^OI needle$/); }); await sleep(800);
  const bone = await page.evaluate(() => {
    const l = __line(0.5), T = __app.THREE, K = __app.knee, aimK = new T.Vector3(...l.aimW).applyMatrix4(__app.kneeToScan);
    // a point well inside the tibia, under the tear, toward the middle of the plateau
    let dk = null; for (const f of [0.5, 0.4, 0.6, 0.3]) for (const y of [-0.012, -0.016, -0.02]) { const q = new T.Vector3(aimK.x * f, y, aimK.z * f); if (!dk && __app.scope.hardDist(q.x, q.y, q.z) < -0.004) dk = q; }
    const down = dk.clone().applyMatrix4(K.group.matrix);
    const w = __app.oiwin.room().find(q => q.id === 'med'), from = new T.Vector3(...l.E).applyMatrix4(K.group.matrix);   // the window crossing of the clear line
    const d = down.clone().sub(from).normalize();
    __inst('left', 'probe', down.toArray(), d.toArray());
    return { want: down.toArray(), w: !!w };
  });
  await sleep(1500);
  const b1 = await page.evaluate(w => { const T = __app.THREE, tip = __app.probe.pointsWorld().tip, k = tip.clone().applyMatrix4(__app.kneeToScan);
    return { id: __app.box.cur.probe.id, back: __app.box.cur.probe.back * 1000, hard: __app.scope.hardDist(k.x, k.y, k.z) * 1000, off: tip.distanceTo(new T.Vector3(...w)) * 1000 }; }, bone.want);
  ok(b1.id === 'oi' && b1.back > 3 && b1.hard > -0.5, `aimed into the tibia: the drawn needle stops on bone (${b1.back.toFixed(1)} mm short of the hand, tip ${b1.hard.toFixed(1)} mm from bone)`);
  await page.evaluate(() => { __inst('left', 'probe', [0, 1.6, 0], [0, 0, -1]); }); await sleep(600);
  // window calibration: the medial window's 4 corners, each touched with the scope tip + right trigger
  await page.evaluate(() => { __app.menu.setTab('oi'); __btn('oi', /^Medial$/).onPress(); });
  const corners = await page.evaluate(() => __app.oiwin.room().find(q => q.id === 'med').corners.map(c => c.map((x, i) => x + [0.001, -0.001, 0.0005][i])));
  for (const c of corners) {
    await page.evaluate(c => { __app.menu.setTab('oi'); __inst('right', 'scope', c, [1, -0.2, 0]); }, c); await sleep(900); await press('trigger'); await sleep(1300);
  }
  const wc = await page.evaluate(() => ({ s: __app.settings.repair.oiwin.med, msg: __app.oiwin.msg, busy: __app.oiwin.busy, st: __app.oiwin.statusText() }));
  ok(wc.s && wc.s.has && wc.s.corners.length === 4 && !wc.busy && /saved/.test(wc.msg), `window calibration: 4 scope-tip corner touches -> saved (${wc.msg})`);
  const before = await page.evaluate(() => JSON.stringify({ rod: __app.settings.repair.rod, med: __app.settings.repair.oiwin.med && __app.settings.repair.oiwin.med.has }));
  await sleep(800);
  await page.reload();
  await boot();
  const after = await page.evaluate(() => JSON.stringify({ rod: __app.settings.repair.rod, med: __app.settings.repair.oiwin.med && __app.settings.repair.oiwin.med.has }));
  ok(before === after && JSON.parse(after).rod === 'oi' && JSON.parse(after).med === true, `after a reload: left rod and the window calibration kept (${after})`);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
