// knee-tears browser test (IWER Quest emulator): pull the knee out of the box (owner request 20 Dec 2026, js/pull.js).
// 1. The handle floats over the knee, above the box; the laser shows on it.
// 2. Right laser on the handle + grip: the knee comes out as it is and moves / turns with the hand; let go: it floats there.
// 3. Left laser on the knee + grip while the right holds it: hands apart = zoom ×2 (both hands), let go = stays ×2.
// 4. Scope and probe work on the knee in the air: the drawn scope stops on the tibia (free stop, zoomed), scope picture on.
// 5. Grab again, bring it within 10 cm of its place, let go: it glides home exactly, true size.
// 6. Knee page "Pull out: tibia": only the tibia part comes out; the femur stays in the box (drawn exactly where it was);
//    skin hidden while out; femur no longer stops instruments at the tibia part; danger structures go with the tibia.
// 7. Skin solid: the whole knee comes out with its skin on.
// Run: python3 -m http.server 8123 &  node tests/vpull.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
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
  await page.waitForFunction(() => __app.knee.sdf && __app.skin.mesh, null, { timeout: 60000 });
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
  const diff = (A, B) => Math.max(...A.map((x, i) => Math.abs(x - B[i])));
  const cen = M => [M[12], M[13], M[14]];
  const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // ---- a box like the template: AL, AM 49 mm to the right, LOW 49 mm straight below AL
  const AL = [-0.0245, 1.2, -0.5], AM = [0.0245, 1.2, -0.5], LOW = [-0.0245, 1.151, -0.5];
  await page.evaluate(() => { __app.settings.box.side = 'right'; __app.menu.setTab('box'); __app.settings.box.method = 'touch'; __app.box.startCalibrate(); });
  for (const p of [AL, AM, LOW]) {
    await page.evaluate(t => { __app.menu.setTab('box'); __inst('right', 'scope', t, [0, -0.2, -1]); }, p); await sleep(900); await press('trigger'); await sleep(1500);
  }
  await page.evaluate(() => { __app.box.aButton(); __app.box.aButton(); __app.menu.setTab('knee'); });
  await page.waitForFunction(() => __app.box.frame && __app.box.step === 'idle' && __app.kneePose.model && !__app.kneePose.moving(), null, { timeout: 30000 });
  ok(true, 'box calibrated, knee in the box');
  // instruments out of the way (far right / left, pointing away)
  await page.evaluate(() => { __inst('right', 'scope', [0.5, 1.0, 0.2], [1, 0, 0]); __inst('left', 'probe', [-0.5, 1.0, 0.2], [-1, 0, 0]); });
  await sleep(600);

  // ---- 1. the handle
  const h1 = await page.evaluate(() => ({ vis: __app.pull.group.visible, p: __app.pull.group.position.toArray(), home: __home(), K: __K(), out: __app.pull.out }));
  ok(h1.vis && !h1.out && diff(h1.K, h1.home) < 1e-9, 'handle shown; knee drawn at its place in the box');
  // handle move (owner 20 Dec 2026): on the femoral shaft line past the femur top, off the joint, above the box top
  const hx = await page.evaluate(() => { const F = __app.knee.femMat; const p = new __app.THREE.Vector3(-0.011, 0.14, 0.027).applyMatrix4(F); p.applyMatrix4(__app.knee.group.matrix); return p.toArray(); });
  const side = Math.hypot(h1.p[0] - h1.home[12], h1.p[2] - h1.home[14]);
  ok(Math.abs(h1.p[0] - hx[0]) < 0.003 && Math.abs(h1.p[2] - hx[2]) < 0.003 && h1.p[1] >= Math.max(hx[1], AL[1] + 0.081 + 0.03) - 0.003 && side > 0.08,
    `handle on the femoral shaft line, ${(side * 100).toFixed(1)} cm sideways from the knee centre, ${((h1.p[1] - AL[1] - 0.081) * 100).toFixed(1)} cm above the box top`);
  // touch: the controller on the handle (laser pointing away) + grip takes it; let go near home: it goes back
  await page.evaluate(([ic]) => { __aim('right', [ic[0], ic[1] + 0.4, ic[2] + 0.4], [ic[0], ic[1] + 0.4, ic[2] + 1.4]); }, [h1.p]); await sleep(300);
  await page.evaluate(([ic]) => { const s = __st('right'); s.grip.updateMatrixWorld(); const g = new __app.THREE.Vector3().setFromMatrixPosition(s.grip.matrixWorld); __move('right', [ic[0] - g.x + 0.02, ic[1] - g.y, ic[2] - g.z]); }, [h1.p]); await sleep(500);
  const t0 = await page.evaluate(() => { const s = __st('right'); return { aim: !!(s.aim && s.aim.object === __app.pull.hit) }; });
  await squeeze('right', 1);
  const t1 = await page.evaluate(() => ({ out: __app.pull.out, held: __app.pull.heldBy('right') }));
  ok(!t0.aim && t1.out && t1.held, 'controller on the handle (no laser on it) + grip: knee taken');
  await squeeze('right', 0); await sleep(800);
  const t2 = await page.evaluate(() => ({ out: __app.pull.out }));
  ok(!t2.out, 'let go where it was: back home');
  await page.evaluate(() => { __inst('right', 'scope', [0.5, 1.0, 0.2], [1, 0, 0]); }); await sleep(600);
  const icon = await page.evaluate(() => __app.pull.group.position.toArray());
  await page.evaluate(([ic]) => __aim('right', [ic[0] + 0.1, ic[1] + 0.15, ic[2] + 0.35], ic), [icon]); await sleep(500);
  const aim = await page.evaluate(() => { const s = __st('right'); return { aim: !!(s.aim && s.aim.object === __app.pull.hit), ray: s.ray.visible, dot: s.dot.visible }; });
  ok(aim.aim && aim.ray && aim.dot, 'right laser on the handle: laser + dot shown');

  // ---- 2. one hand
  await squeeze('right', 1);
  const g0 = await page.evaluate(() => ({ out: __app.pull.out, held: __app.pull.heldBy('right'), K: __K() }));
  ok(g0.out && g0.held && diff(g0.K, h1.home) < 1e-6, 'grip: knee taken, still exactly where it was');
  await page.evaluate(() => __move('right', [0.1, 0.25, 0.15])); await sleep(500);
  const g1 = await page.evaluate(() => ({ K: __K(), p: __app.pull.group.position.toArray(), z: __app.pull.zoom() }));
  ok(d3(cen(g1.K), cen(h1.home).map((x, i) => x + [0.1, 0.25, 0.15][i])) < 0.002 && Math.abs(g1.z - 1) < 1e-6,
    `hand moved 10 / 25 / 15 cm: knee centre moved with it (off by ${(d3(cen(g1.K), cen(h1.home).map((x, i) => x + [0.1, 0.25, 0.15][i])) * 1000).toFixed(1)} mm), true size`);
  ok(d3(g1.p, icon.map((x, i) => x + [0.1, 0.25, 0.15][i])) < 0.003, 'handle stays in the hand');
  await page.evaluate(() => __turn('right', [0, 1, 0], 90)); await sleep(500);
  const g2 = await page.evaluate(() => __K());
  const ang = Math.acos(Math.max(-1, Math.min(1, (g1.K[0] * g2[0] + g1.K[2] * g2[2]) / Math.hypot(g1.K[0], g1.K[2]) / Math.hypot(g2[0], g2[2])))) * 180 / Math.PI;
  ok(Math.abs(ang - 90) < 2, `hand turned 90°: knee turned ${ang.toFixed(1)}°`);
  await squeeze('right', 0);
  await page.evaluate(() => __move('right', [0.2, -0.3, 0])); await sleep(600);
  const g3 = await page.evaluate(() => ({ K: __K(), out: __app.pull.out, held: __app.pull.holding }));
  ok(g3.out && !g3.held && diff(g3.K, g2) < 1e-6, 'let go: the knee floats where it was let go (hand moved away)');
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, 'vpull-out.png') }); }

  // ---- 3. both hands: zoom
  const ic2 = await page.evaluate(() => __app.pull.group.position.toArray());
  const kc = cen(g3.K);
  await page.evaluate(([ic]) => __aim('right', [ic[0] + 0.12, ic[1] + 0.1, ic[2] + 0.3], ic), [ic2]); await sleep(400);
  await squeeze('right', 1);
  await page.evaluate(([c]) => __aim('left', [c[0] - 0.15, c[1] + 0.05, c[2] + 0.3], c), [kc]); await sleep(400);

  const lp0 = await page.evaluate(() => __st('left').grip.position.toArray()), rp0 = await page.evaluate(() => __st('right').grip.position.toArray());
  await squeeze('left', 1);
  const two = await page.evaluate(() => ({ two: !!__app.pull.two, l: __app.pull.heldBy('left'), r: __app.pull.heldBy('right') }));
  ok(two.two && two.l && two.r, 'left laser on the knee + grip while the right holds it: both hands');
  const sp = d3(lp0, rp0), dir = [0, 1, 2].map(i => (lp0[i] - rp0[i]) / sp);
  await page.evaluate(([dv]) => __move('left', dv), [dir.map(x => x * sp)]); await sleep(600);   // left hand moves away: spread ×2
  const z2 = await page.evaluate(() => __app.pull.zoom());
  ok(Math.abs(z2 - 2) < 0.05, `hands twice as far apart: zoom ×${z2.toFixed(2)}`);
  await squeeze('left', 0); await squeeze('right', 0);
  await page.evaluate(() => { __move('right', [0.3, -0.3, 0.2]); __move('left', [-0.3, -0.3, 0.2]); }); await sleep(500);
  const z3 = await page.evaluate(() => ({ z: __app.pull.zoom(), out: __app.pull.out, held: __app.pull.holding, lab: __app.pull._text }));
  ok(Math.abs(z3.z - z2) < 1e-6 && z3.out && !z3.held, `let go: stays out at ×${z3.z.toFixed(2)} (handle label "${z3.lab}")`);

  // ---- 4. scope + probe on the knee in the air (zoomed ×2)
  const sc = await page.evaluate(async () => {
    const T = __app.THREE, M = __app.knee.group.matrix, sleep = ms => new Promise(r => setTimeout(r, ms));
    const room = p => new T.Vector3(...p).applyMatrix4(M).toArray(), dirR = v => new T.Vector3(...v).transformDirection(M).toArray();
    // the scope from above, its hand tip 4 mm (knee) into the medial tibial plateau (the femur is there too: aim beside it, at the front)
    const inside = [0.022, -0.006, 0.018];
    __inst('right', 'scope', room(inside), dirR([0, -1, -0.3]));
    await sleep(900);
    const st = __app.box.cur.scope, tip = __app.rod.tipWorld(new T.Vector3()).toArray();
    const real = room(inside), dTip = __app.knee.hardDist(tip);
    return { free: !!st.free, id: st.id, stop: st.stop && { stopped: st.stop.stopped, tissue: st.stop.tissue, push: st.stop.push }, back: st.back, dTipMM: dTip * 1000,
      realIn: __app.knee.hardDist(real) * 1000, lens: __app.scope.lensMM, outside: __app.scope.outside, z: __app.pull.zoom() };
  });
  ok(sc.free && !sc.id && sc.stop && sc.stop.stopped, `scope in no hole, knee in the air: free stop on (${sc.stop && sc.stop.tissue}, hand ${(sc.back * 1000).toFixed(1)} mm past it)`);
  ok(sc.realIn < 0 && sc.dTipMM > -0.3 && sc.dTipMM < 3, `hand tip in bone (${sc.realIn.toFixed(1)} mm, knee mm), drawn scope tip stopped on the first bone on its way (${sc.dTipMM.toFixed(2)} mm)`);
  ok(!sc.outside && Number.isFinite(sc.lens), `scope picture works on the knee in the air (lens ${sc.lens && sc.lens.toFixed(1)} mm off bone, ×${sc.z.toFixed(1)})`);
  const pr = await page.evaluate(async () => {
    const T = __app.THREE, M = __app.knee.group.matrix, sleep = ms => new Promise(r => setTimeout(r, ms));
    const room = p => new T.Vector3(...p).applyMatrix4(M).toArray(), dirR = v => new T.Vector3(...v).transformDirection(M).toArray();
    __inst('right', 'scope', [0.5, 1.0, 0.2], [1, 0, 0]);
    __inst('left', 'probe', room([-0.022, -0.006, 0.018]), dirR([0, -1, -0.3]));
    await sleep(900);
    const st = __app.box.cur.probe;
    return { free: !!st.free, stop: st.stop && { stopped: st.stop.stopped, front: st.stop.front }, back: st.back };
  });
  ok(pr.free && pr.stop && (pr.stop.stopped || pr.stop.front), `probe on the knee in the air: free stop on (${pr.stop && pr.stop.stopped ? 'stopped' : 'passing the front'})`);
  await page.evaluate(() => { __inst('right', 'scope', [0.5, 1.0, 0.2], [1, 0, 0]); __inst('left', 'probe', [-0.5, 1.0, 0.2], [-1, 0, 0]); }); await sleep(500);

  // ---- 5. home
  const ic3 = await page.evaluate(() => __app.pull.group.position.toArray());
  await page.evaluate(([ic]) => __aim('right', [ic[0] + 0.1, ic[1] + 0.1, ic[2] + 0.3], ic), [ic3]); await sleep(400);
  await squeeze('right', 1);
  const nowK = await page.evaluate(() => __K()), home = await page.evaluate(() => __home());
  const to = cen(home).map((x, i) => x - nowK[12 + i] + [0.04, 0.03, 0][i]);   // 5 cm from home
  await page.evaluate(([dv]) => __move('right', dv), [to]); await sleep(500);
  const nearD = await page.evaluate(() => { const K = __K(), h = __home(); return Math.hypot(K[12] - h[12], K[13] - h[13], K[14] - h[14]); });
  await squeeze('right', 0); await sleep(700);
  const h5 = await page.evaluate(() => ({ out: __app.pull.out, K: __K(), home: __home(), z: __app.pull.zoom() }));
  ok(!h5.out && diff(h5.K, h5.home) < 1e-9 && h5.z === 1, `let go ${(nearD * 100).toFixed(1)} cm from its place: glided home exactly, true size`);

  // ---- 6. tibia part
  await page.evaluate(() => {
    const b = __app.menu.pages.knee.find(i => i.type === 'button' && /Pull out/.test(typeof i.label === 'function' ? i.label() : i.label));
    b.onPress();
    __app.settings.skin.look = 'shown'; __app.settings.soft.on = true; __app.S.changed();
  });
  await sleep(300);
  const lab6 = await page.evaluate(() => ({ part: __app.settings.pull.part, b: __app.menu.pages.knee.find(i => i.type === 'button' && /Pull out/.test(typeof i.label === 'function' ? i.label() : i.label)).label() }));
  ok(lab6.part === 'tibia' && lab6.b === 'Pull out: tibia', `Knee page button: "${lab6.b}"`);
  const fem0 = await page.evaluate(() => ({ fem: __worldOf('femur'), pat: __worldOf('patella'), pt: __worldOf('patellar_tendon'), skin: __app.skin.group.visible }));
  ok(fem0.skin, 'skin shown before the pull');
  const ic4 = await page.evaluate(() => __app.pull.group.position.toArray());
  await page.evaluate(([ic]) => __aim('right', [ic[0] + 0.1, ic[1] + 0.1, ic[2] + 0.3], ic), [ic4]); await sleep(400);
  await squeeze('right', 1);
  await page.evaluate(() => __move('right', [0.05, 0.25, 0.25])); await sleep(600);
  const t6 = await page.evaluate(() => {
    const T = __app.THREE, K = __app.knee, P = __app.parts;
    const tib = __worldOf('tibia'), men = __worldOf('meniscus_m'), danger = Array.from(__app.danger.group.matrix.elements);
    // a point where the femoral condyle sits (knee frame, the femur as posed): the femur no longer stops anything at the tibia part
    const fc = new T.Vector3(0.022, 0.012, 0.0).applyMatrix4(K.femMat).toArray();
    const ghostFem = __app.scope.hardDist(...fc), femHere = K.sdf.fields.femur.dist(...new T.Vector3(...fc).applyMatrix4(K.femInv).toArray());
    return { tib, men, danger, K: __K(), fem: __worldOf('femur'), pat: __worldOf('patella'), pt: __worldOf('patellar_tendon'), skin: __app.skin.group.visible,
      soft: P.soft.group.visible, away: P.away, ghostFem, femHere, copyFem: Array.from(P.copies.femur.matrix.elements), femM: Array.from(K.parts.femur.matrix.elements) };
  });
  ok(t6.away && d3(cen(t6.tib), cen(h5.home)) > 0.2, `tibia part out: tibia moved ${(d3(cen(t6.tib), cen(h5.home)) * 100).toFixed(0)} cm (menisci with it)`);
  ok(diff(t6.fem, fem0.fem) < 1e-6 && diff(t6.pat, fem0.pat) < 1e-6 && diff(t6.pt, fem0.pt) < 1e-6, 'femur, patella and patellar tendon stay exactly in the box');
  ok(diff(t6.men, t6.K) < 1e-9 && diff(t6.danger, t6.K) < 1e-9, 'menisci and nerves / vessels go with the tibia part');
  ok(!t6.skin && !t6.soft, 'skin hidden (and the joint lining in the scope picture) while the tibia part is out');
  ok(t6.femHere < 0 && t6.ghostFem > 0.002, `a point in the femoral condyle's old place: free now (${(t6.ghostFem * 1000).toFixed(1)} mm from the tibia part)`);
  ok(diff(t6.copyFem, t6.femM) < 1e-12, 'scope copy of the femur drawn with it (in the box)');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'vpull-tibia.png') });
  // back home
  const k6 = t6.K;
  await page.evaluate(([dv]) => __move('right', dv), [cen(h5.home).map((x, i) => x - k6[12 + i])]); await sleep(500);
  await squeeze('right', 0); await sleep(700);
  const b6 = await page.evaluate(() => ({ out: __app.pull.out, away: __app.parts.away, skin: __app.skin.group.visible, fem: __worldOf('femur'), K: __K(), home: __home() }));
  ok(!b6.out && !b6.away && b6.skin && diff(b6.fem, fem0.fem) < 1e-9 && diff(b6.K, b6.home) < 1e-9, 'tibia part home: whole again, skin back');

  // ---- 7. whole knee with its skin on
  await page.evaluate(() => { __app.settings.pull.part = 'knee'; __app.S.changed(); });
  const ic7 = await page.evaluate(() => __app.pull.group.position.toArray());
  await page.evaluate(([ic]) => __aim('right', [ic[0] + 0.1, ic[1] + 0.1, ic[2] + 0.3], ic), [ic7]); await sleep(400);
  await squeeze('right', 1);
  await page.evaluate(() => __move('right', [0, 0.3, 0.2])); await sleep(600);
  const s7 = await page.evaluate(() => ({ skin: __app.skin.group.visible, sm: Array.from(__app.skin.group.matrix.elements), K: __K(), away: __app.parts.away, inside: __app.knee.parts.femur.visible }));
  ok(s7.skin && diff(s7.sm, s7.K) < 1e-9 && !s7.away && !s7.inside, 'whole knee out with its solid skin on (skin follows it, inside hidden as in the box)');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'vpull-skin.png') });
  await squeeze('right', 0);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
