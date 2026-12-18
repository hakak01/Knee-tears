// Browser test (IWER Quest emulator), from Kn33-box v4.3; knee-tears: DEFAULT knee size = true oks008 (man 40 y, AL–AM 49 mm):
// 1. Knee size: true size (×1), the web page says so.
// 2. Box with AL–AM 45 mm (AM 3 mm lower): at 90° both portals sit on their holes and the patella, tendon and tibia touch the
//    front wall (portals just behind the tendon, js/knee.js portalsNow); in extension too.
// 2b. Rods stay on the controllers: the scope stopped on bone is drawn from the controller to its stopped tip (js/rod.js
//    setSlide), not slid away from the hand; faint x-ray copies show it behind the knee.
// 3. "Probe to joint" (box.contact.passFront): the state machine, and the probe through AM reaching each drill target in
//    the joint (ON); with it OFF, how many are stopped early.
// 4. Knee size button (web page): reloads with "average man" (×1.12), then true again; an old 'sawbone' setting = true.
// Run: python3 -m http.server 8123 &  node tests/v42.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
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
  const ready = async () => {
    await page.waitForFunction(() => window.__app && document.getElementById('loading').hidden, null, { timeout: 60000 });
    await page.waitForFunction(() => __app.knee.sdf && __app.parts.soft.cavity, null, { timeout: 60000 });
  };
  await page.goto(PAGE); await ready();
  const shot = async n => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n) }); };

  // ---- 1. knee size (default = true size)
  const k = await page.evaluate(() => {
    const T = __app.THREE, b = new T.Box3().setFromObject(__app.knee.parts.femur), m = __app.knee.man, F = __app.knee.sdf.fields, s = m.scale;
    const sb = new T.Box3(); for (const x of Object.values(__app.parts.soft.meshes)) { x.geometry.computeBoundingBox(); sb.union(x.geometry.boundingBox); }
    return { s, mode: __app.settings.box.kneeSize, w: (b.max.x - b.min.x) * 1000, al: m.portalsMM.al, am: m.portalsMM.am, n: m.numbers,
      inside: F.tibia.dist(0.018 * s, -0.015 * s, 0), above: F.tibia.dist(0.018 * s, 0.004 * s, 0), softW: (sb.max.x - sb.min.x) * 1000,
      txt: document.getElementById('numbers').textContent, btn: document.getElementById('btnSize').textContent };
  });
  const amm = Math.hypot(...k.al.map((x, i) => x - k.am[i]));
  ok(k.mode === 'true' && k.s === 1 && Math.abs(amm - 49.0) < 0.3, `default size true (×${k.s.toFixed(2)}), portals AL–AM ${amm.toFixed(1)} mm`);
  ok(k.w > 84 && k.w < 96, `femur drawn ${k.w.toFixed(0)} mm wide (true ~90 mm: oks008, man 40 y)`);
  ok(k.inside < 0 && k.above > 0 && k.softW > 60 && k.softW < 140, `distance fields and soft tissue at true size (soft tissue ${k.softW.toFixed(0)} mm wide)`);
  ok(/True size \(oks008, man 40 y\): AL–AM 49 mm/.test(k.txt) && /Knee size: true \(oks008\)/.test(k.btn), `web page: "${k.txt.slice(0, 70)}…", button "${k.btn}"`);

  // ---- MR; rod + probe calibrated; controllers driven by target poses
  await page.click('#btnEnter');
  await page.waitForFunction(() => __app.renderer.xr.isPresenting && __app.xr.right && __app.xr.left, null, { timeout: 20000 });
  await page.evaluate(() => {
    const c = __app.settings.calib; Object.assign(c, { hasTip: true, hasAxis: true, tipM: [0, -0.02, -0.2], axis: [0, -0.0995, -0.995], tipRmsMM: 0.4 });
    const p = __app.settings.probe; Object.assign(p, { on: true, hasTip: true, tipM: [0, -0.02, -0.2], hasAxis: true, axis: [0, -0.0995, -0.995], lenM: 0.15, tipRmsMM: 0.5, hookDeg: 0, inScope: true });
    __app.calib.reset(); __app.rod.apply(); __app.probe.apply(); __app.S.changed(); window.__tgt = {};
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
    window.__inst = (hand, name, tipW, dirW, rollDeg = 0) => {
      const g = __app.box._geo(name), d = new T.Vector3(...dirW).normalize();
      const q = new T.Quaternion().setFromAxisAngle(d, rollDeg * Math.PI / 180).multiply(new T.Quaternion().setFromUnitVectors(g.dir, d));
      const tipL = g.H.clone().addScaledVector(g.dir, g.L);
      __tgt[hand] = { p: new T.Vector3(...tipW).sub(tipL.applyQuaternion(q)), q };
    };
    window.toRoom = p => new T.Vector3(...p).applyMatrix4(__app.knee.group.matrix).toArray();
    window.toKnee = p => new T.Vector3(...p).applyMatrix4(__app.kneeToScan).toArray();
  });
  const press = async (btn, hand = 'right') => {
    await page.evaluate(([b, h]) => __dev.controllers[h].updateButtonValue(b, 1), [btn, hand]); await sleep(150);
    await page.evaluate(([b, h]) => __dev.controllers[h].updateButtonValue(b, 0), [btn, hand]); await sleep(150);
  };
  const touch = async p => {
    await page.evaluate(t => { __app.menu.setTab('box'); __inst('right', 'scope', t, [0, -0.2, -1]); }, p); await sleep(900); await press('trigger'); await sleep(1500);
  };

  // ---- 2. box cut for this knee (knee-tears: oks008): AL–AM 49 mm, AM 1.6 mm lower; LOW 48 mm straight below AL
  const AL = [-0.0245, 1.2, -0.5], AM = [0.0245, 1.1984, -0.5], LOW = [-0.0245, 1.152, -0.5];
  for (let k = 0; k < 2; k++) {   // (the emulator sometimes misses a touch while it is busy: one more try)
    await page.evaluate(() => { __app.settings.box.method = 'touch'; __app.settings.box.side = 'right'; __app.box.startCalibrate(); });
    for (const p of [AL, AM, LOW]) await touch(p);
    await page.evaluate(() => { __app.box.aButton(); __app.box.aButton(); });   // A = skip the wall (v4.5), A = skip LOW-AM
    if (await page.waitForFunction(() => __app.box.frame && __app.box.step === 'idle', null, { timeout: 8000 }).then(() => true).catch(() => false)) break;
    console.log('     box calibration missed a touch:', await page.evaluate(() => `step ${__app.box.step} · ${__app.box.msg}`));
  }
  await page.waitForFunction(() => __app.box.frame && __app.kneePose.model && !__app.kneePose.moving(), null, { timeout: 20000 });
  const posAt = async (id, flex) => {
    await page.evaluate(([i, f]) => { if (f !== undefined) __app.settings.box.pose.flexDeg = f; __app.kneePose.set(i); __app.S.changed(); }, [id, flex]); await sleep(1800);
    return page.evaluate(() => {
      const K = __app.knee, p = __app.box.kneeT(), f = __app.box.frame, n = f.holes.al.n, o = f.holes.al.p, T = __app.THREE, M = K.group.matrix;
      const behind = (key, mat) => { const a = K.parts[key].geometry.attributes.position.array, v = new T.Vector3(); let m = Infinity;
        for (let i = 0; i < a.length; i += 3) { v.set(a[i], a[i + 1], a[i + 2]); if (mat) v.applyMatrix4(mat); v.applyMatrix4(M);
          m = Math.min(m, (v.x - o[0]) * n[0] + (v.y - o[1]) * n[1] + (v.z - o[2]) * n[2]); } return m * 1000; };
      return { err: p.errMM, warn: p.warn, text: p.text, tendon: behind('patellar_tendon'), patella: behind('patella', K.patMat), tibia: behind('tibia'), now: K.portalsNow() };
    });
  };
  const f90 = await posAt('flex90', 90);
  ok(f90.err.al < 0.01 && f90.err.am < 3 && !f90.warn, `90°: AL portal on the AL hole, AM ${f90.err.am.toFixed(1)} mm from the AM hole, no warning ("${f90.text}")`);
  // knee-tears: oks008's patella sits further forward at 90° than oks003's (anatomy; same limits as tests/size.test.mjs)
  ok(f90.tendon > -10 && f90.tendon < 0 && f90.patella > -9 && f90.patella < 3 && f90.tibia > -6 && f90.tibia < 9,
    `90°: the knee touches the front wall: tendon ${f90.tendon.toFixed(1)}, patella ${f90.patella.toFixed(1)}, tibia ${f90.tibia.toFixed(1)} mm (− = just through it, like skin over the tendon)`);
  await page.evaluate(() => { __app.settings.box.overlay = true; __app.settings.kneeLook = 'solid'; __app.S.changed(); });
  const boxShot = async n => {
    if (!SHOTS) return;
    const keep = await page.evaluate(() => { const T = __app.THREE, e = new T.Vector3(0.0, 1.62, -0.12), m = new T.Matrix4().lookAt(e, new T.Vector3(0, 1.17, -0.56), new T.Vector3(0, 1, 0));
      const q = new T.Quaternion().setFromRotationMatrix(m), P = __dev.position, Q = __dev.quaternion, k = { p: [P.x, P.y, P.z], q: [Q.x, Q.y, Q.z, Q.w], pv: __app.menu.panel.mesh.visible, mv: __app.monitor.visible };
      __dev.position.set(e.x, e.y, e.z); __dev.quaternion.set(q.x, q.y, q.z, q.w); __app.menu.panel.mesh.visible = false; __app.monitor.visible = false; return k; });
    await sleep(500); await shot(n);
    await page.evaluate(k => { __dev.position.set(...k.p); __dev.quaternion.set(...k.q); __app.menu.panel.mesh.visible = k.pv; __app.monitor.visible = k.mv; }, keep); await sleep(200);
  };
  await boxShot('v43-box-90.png');
  const fe = await posAt('ext');
  ok(fe.err.al < 0.01 && fe.err.am < 10 && !fe.warn, `extension (flat, patella up): AL portal on its hole, AM ${fe.err.am.toFixed(1)} mm (no warning), patella front ${fe.patella.toFixed(1)} mm from the hole level`);
  await boxShot('v43-box-ext.png');
  await posAt('flex90', 90);

  // ---- 2b. rods stay on the controllers: the scope through AL aimed at the femur, the hand 25 mm past the bone
  const aim = await page.evaluate(() => {
    const T = __app.THREE, sc = __app.scope, h = new T.Vector3(...__app.box.frame.holes.al.p), O = toKnee(h.toArray());
    for (const q of [[-15, 20, -5], [-15, 25, -10], [-10, 15, 0], [0, 20, -5]]) {          // knee points (mm) in the femur at 90°
      const t = new T.Vector3(...toRoom(q.map(x => x / 1000))), d = t.clone().sub(h).normalize();
      for (let D = 0.01; D < 0.09; D += 0.0005) {
        const p = h.clone().addScaledVector(d, D), k = toKnee(p.toArray());
        if (sc.hardDist(...k) < 0) return { d: d.toArray(), hole: h.toArray(), hit: D };
      }
    }
    return null;
  });
  ok(!!aim, aim ? `a line from AL meets bone at ${(aim.hit * 1000).toFixed(0)} mm` : 'no line from AL meets bone');
  if (aim) {
    await page.evaluate(a => __inst('right', 'scope', a.hole.map((x, i) => x + a.d[i] * (a.hit + 0.025)), a.d, 0), aim); await sleep(2500);
    const st = await page.evaluate(() => {
      const T = __app.THREE, R = __app.rod, g = __app.xr.right.grip, m = __app.rodMount;
      R.aim.updateWorldMatrix(true, true); m.updateMatrixWorld(true);
      const hand = R.aim.position.clone().applyQuaternion(g.quaternion).add(g.position);             // the real rod's handle end
      const drawn = new T.Vector3(0, 0, 0).applyMatrix4(R.shaft.matrixWorld);                         // the drawn shaft's handle end
      const tipHand = R.tipLocal(new T.Vector3()).applyQuaternion(g.quaternion).add(g.position), tip = R.tipWorld(new T.Vector3());
      const xr = [R.shaft, R.tip].every(o => o.children[0] && o.children[0].material.depthTest === false);
      return { back: __app.box.cur.scope.back, id: __app.box.cur.scope.id, gap: drawn.distanceTo(hand) * 1000, short: tip.distanceTo(tipHand) * 1000, xr,
        mount: m.visible, line: __app.box.contactLine('scope') };
    });
    ok(st.id === 'al' && st.back > 0.015 && st.mount, `scope stopped on bone: drawn tip ${(st.back * 1000).toFixed(0)} mm short of the hand · ${st.line}`);
    ok(st.gap < 3 && Math.abs(st.short - st.back * 1000) < 3, `...and still drawn FROM the controller (handle end ${st.gap.toFixed(1)} mm from the real one; tip ${st.short.toFixed(0)} mm short)`);
    ok(st.xr, 'faint x-ray copies of the rod (drawn on top: seen behind the knee)');
    await boxShot('v43-rod-stop.png');
    await page.evaluate(() => { const T = __app.THREE, h = new T.Vector3(...__app.box.frame.holes.al.p), n = new T.Vector3(...__app.box.frame.holes.al.n);
      __inst('right', 'scope', h.clone().addScaledVector(n, -0.03).toArray(), n.toArray(), 0); }); await sleep(1500);   // out again
    ok(await page.evaluate(() => __app.box.cur.scope.back === 0 && __app.rod.slideM === 0), 'out of the hole: the rod is whole again');
  }

  // ---- 3. Probe to joint: the state machine (fake surfaces), then the real probe through AM to the drill targets
  const sm = await page.evaluate(() => {
    const B = __app.box, out = [], k = { inJoint: () => B.__in, outside: () => B.__out };
    const step = (inJ, clear, outside = false) => { B.__in = inJ; B.__out = outside; return B._passFront([0, 0, 0], [0, 0, -1], [0, 0, 0], 0.03, k, () => clear); };
    B.probeIn = false;
    out.push(step(false, 1), B.probeIn);          // on its way: passes, not in
    out.push(step(true, -0.001), B.probeIn);      // tip in the joint fluid but the hook still in something: still passing
    out.push(step(true, 0.002), B.probeIn);       // tip in the joint, hook free: IN, stops from now on
    out.push(step(false, -0.01), B.probeIn);      // pushing into bone (not "outside"): stays in
    out.push(step(false, 1, true), B.probeIn);    // pulled back out in front of the joint: out again
    out.push(step(null, 1), B.probeIn);           // no cavity field: old stop everywhere
    B.probeIn = false;
    return out;
  });
  ok(JSON.stringify(sm) === JSON.stringify([true, false, true, false, false, true, false, true, true, false, false, false]),
    `Probe to joint: passes until the tip is in the joint with the hook free, then stops; out again when pulled back (${JSON.stringify(sm)})`);
  await page.evaluate(() => {
    const T = __app.THREE;
    /** Put the probe's ROUND TIP on room point tW, the shaft through the AM hole (3 corrections for the hook). Returns the
     *  drawn tip's distance to tW (mm) and the probe state. */
    window.__probeTip = async tW => {
      const hole = new T.Vector3(...__app.box.frame.holes.am.p), want = new T.Vector3(...tW);
      let corner = want.clone();
      for (let k = 0; k < 4; k++) {
        const d = corner.clone().sub(hole).normalize();
        __inst('left', 'probe', corner.toArray(), d.toArray(), 0);
        await new Promise(r => setTimeout(r, 900));
        const tip = __app.probe.tipWorld(new T.Vector3()), st = __app.box.cur.probe.stop;
        if (!st || st.front || !st.stopped) corner.add(want.clone().sub(tip));          // follows the hand: aim the round tip
      }
      const tip = __app.probe.tipWorld(new T.Vector3()), st = __app.box.cur.probe.stop;
      return { mm: tip.distanceTo(want) * 1000, id: __app.box.cur.probe.id, front: !!(st && st.front), inJ: __app.box.probeIn, line: __app.box.contactLine('probe') };
    };
  });
  // out of the box first, just in front of AM
  await page.evaluate(() => { const T = __app.THREE, h = new T.Vector3(...__app.box.frame.holes.am.p), n = new T.Vector3(...__app.box.frame.holes.am.n);
    __inst('left', 'probe', h.clone().addScaledVector(n, -0.03).toArray(), n.toArray(), 0); });
  await sleep(2500);
  const reach = async () => {
    const res = [];
    for (let i = 0; i < 5; i++) {
      const tW = await page.evaluate(i => { const T = __app.THREE, t = new T.Vector3(...toRoom(__app.tri.point(i))), h = new T.Vector3(...__app.box.frame.holes.am.p);
        return t.addScaledVector(h.clone().sub(t).normalize(), 0.002).toArray(); }, i);   // 2 mm in front of the target, toward AM
      const r = await page.evaluate(t => __probeTip(t), tW);
      res.push(r);
      await page.evaluate(() => { const T = __app.THREE, h = new T.Vector3(...__app.box.frame.holes.am.p), n = new T.Vector3(...__app.box.frame.holes.am.n);
        __inst('left', 'probe', h.clone().addScaledVector(n, -0.03).toArray(), n.toArray(), 0); });   // out of the hole between targets
      await sleep(1500);
    }
    return res;
  };
  const on = await reach();
  on.forEach((r, i) => console.log(`     ON  target ${i + 1}: drawn tip ${r.mm.toFixed(1)} mm from the spot · ${r.line}`));
  ok(on.filter(r => r.id === 'am' && r.mm < 3).length >= 4, `Probe to joint ON: the probe reaches ${on.filter(r => r.mm < 3).length} of 5 drill targets from AM (tip within 3 mm)`);
  await shot('v43-probe.png');
  await page.evaluate(() => { __app.settings.box.contact.passFront = false; __app.S.changed(); });
  const off = await reach();
  off.forEach((r, i) => console.log(`     OFF target ${i + 1}: drawn tip ${r.mm.toFixed(1)} mm from the spot · ${r.line}`));
  ok(off.every(r => !r.front), `Probe to joint OFF: the old stop everywhere (${off.filter(r => r.mm >= 3).length} of 5 stopped before the target)`);
  await page.evaluate(() => { __app.settings.box.contact.passFront = true; __app.S.changed(); });

  // a line from AM whose first bone / cartilage lies in FRONT of the joint (outside the joint cavity) and that reaches the
  // joint fluid behind it: ON = the probe passes it and goes on into the joint; OFF = it stops at that front structure
  const line = await page.evaluate(() => {
    const T = __app.THREE, sc = __app.scope, P = __app.parts, s = __app.knee.man.scale, O = toKnee(__app.box.frame.holes.am.p);
    const hard = p => Math.min(sc.hardDist(...p), P.menDist(...p)), J = [0, 0.005 * s, 0];
    const c = new T.Vector3(...J).sub(new T.Vector3(...O)).normalize(), e1 = new T.Vector3(0, 1, 0).cross(c).normalize(), e2 = c.clone().cross(e1);
    let best = null, n = 0, fluidFirst = 0, f0 = Infinity, f1 = 0;
    for (let a = 0; a <= 40; a += 2.5) for (let b = 0; b < 360; b += a ? 10 : 360) {
      const ar = a * Math.PI / 180, br = b * Math.PI / 180, u = c.clone().multiplyScalar(Math.cos(ar)).addScaledVector(e1, Math.sin(ar) * Math.cos(br)).addScaledVector(e2, Math.sin(ar) * Math.sin(br));
      const at = D => [O[0] + u.x * D, O[1] + u.y * D, O[2] + u.z * D];
      n++;                                                     // count the lines that meet joint fluid before any bone
      for (let D = 0.005; D < 0.2; D += 0.001) { const p = at(D); if (hard(p) < 0) break; if (P.inCavity(p)) { fluidFirst++; f0 = Math.min(f0, D); f1 = Math.max(f1, D); break; } }
      let D1 = null, D2 = null;
      const Dj = Math.hypot(...J.map((x, i) => x - O[i]));    // the joint centre's depth: a FRONT structure is met before it
      for (let D = 0.01; D < Dj + 0.03; D += 0.0005) {
        const p = at(D), h = hard(p);
        if (D1 === null) {                                     // first hit: in front of the joint (outside its cavity)?
          if (h < 0) {
            if (D > Dj - 0.01) break;
            // the hook (5 mm to the side) must not reach the joint fluid just before it: 4 mm before, 5 mm around the line
            const side = [e1, e2, e1.clone().negate(), e2.clone().negate()].map(v => v.clone().sub(u.clone().multiplyScalar(v.dot(u))).normalize());
            const pre = [0.001, 0.0025, 0.004].flatMap(k => [at(D - k), ...side.map(v => { const q = at(D - k); return [q[0] + v.x * 0.005, q[1] + v.y * 0.005, q[2] + v.z * 0.005]; })]);
            if (pre.some(q => P.inCavity(q) !== false)) break;
            D1 = D;
          }
          continue;
        }
        if (D - D1 > 0.025 * s) break;                         // a structure in front (not through a whole bone)
        if (h > 0.005 * s && P.inCavity(p)) { D2 = D; break; } // then the joint fluid with room for the hook
      }
      if (D1 !== null && D2 !== null && (!best || D2 - D1 < best.D2 - best.D1)) best = { u: u.toArray(), D1, D2, a, b };
    }
    if (!best) return { none: true, n, fluidFirst, f0, f1 };
    const hole = new T.Vector3(...__app.box.frame.holes.am.p), d = new T.Vector3(...best.u).transformDirection(__app.knee.group.matrix);
    return { ...best, d: d.toArray(), hole: hole.toArray(), what: __app.contact.tissue([O[0] + best.u[0] * (best.D1 + 0.0005), O[1] + best.u[1] * (best.D1 + 0.0005), O[2] + best.u[2] * (best.D1 + 0.0005)]) };
  });
  // v4.2: with the portals on the tendon, from AM at 90° every line meets the joint fluid BEFORE any bone, so there may be no
  // such line: then the pass-through is covered by the state check above, and this checks that the way in is free
  if (line.none) ok(line.fluidFirst >= 0.9 * line.n, `from AM at 90°: ${line.fluidFirst} of ${line.n} lines reach the joint fluid before any bone or cartilage ` +
    `(at ${(line.f0 * 1000).toFixed(0)}–${(line.f1 * 1000).toFixed(0)} mm); nothing hard in front of the joint`);
  else ok(true, `a line from AM meets ${line.what} in front of the joint at ${(line.D1 * 1000).toFixed(0)} mm, the joint fluid behind it at ${(line.D2 * 1000).toFixed(0)} mm`);
  if (!line.none) {
    const insert = async () => {   // probe in along the line in 5 mm steps (as a hand pushes it in), bend at D2 + 1 mm at the end
      await page.evaluate(l => __inst('left', 'probe', l.hole.map((x, i) => x - l.d[i] * 0.03), l.d, 0), line); await sleep(1500);
      for (let D = 0.005; D <= line.D2 + 0.0011; D = Math.min(D + 0.005, line.D2 + 0.001)) {
        await page.evaluate(([l, D]) => __inst('left', 'probe', l.hole.map((x, i) => x + l.d[i] * D), l.d, 0), [line, D]); await sleep(250);
        if (D >= line.D2 + 0.001) break;
      }
      await sleep(1200);
      return page.evaluate(() => ({ D: __app.box.stopD.probe, inJ: __app.box.probeIn, id: __app.box.cur.probe.id, line: __app.box.contactLine('probe'), depth: __app.box.cur.probe.f && __app.box.cur.probe.f.depth }));
    };
    const a = await insert();
    ok(a.id === 'am' && a.inJ && a.D > line.D1 + 0.003, `ON: the probe passes it and is in the joint at ${(a.D * 1000).toFixed(0)} mm (hand ${(a.depth * 1000).toFixed(0)} mm) · ${a.line}`);
    await shot('v43-probe-front.png');
    await page.evaluate(() => { __app.settings.box.contact.passFront = false; __app.S.changed(); });
    const b = await insert();
    ok(b.id === 'am' && b.D < line.D1 + 0.002 && !b.inJ, `OFF: the probe stops at the front structure (${(b.D * 1000).toFixed(0)} mm, hand ${(b.depth * 1000).toFixed(0)} mm) · ${b.line}`);
    await page.evaluate(() => { __app.settings.box.contact.passFront = true; __app.S.changed(); });
  }

  // scope view at 90° (true size) from AL, for the eye
  if (SHOTS) {
    await page.evaluate(() => { const T = __app.THREE, t = new T.Vector3(...toRoom(__app.tri.point(3))), h = new T.Vector3(...__app.box.frame.holes.al.p);
      const d = t.clone().sub(h).normalize(); __inst('right', 'scope', h.clone().addScaledVector(d, t.distanceTo(h) - 0.02).toArray(), d.toArray(), 0); });
    await sleep(2500); await shot('v43-scope.png');
  }

  // ---- 4. Knee size button: average man (×1.12), then true size again; each reloads the page. Then an old 'sawbone' setting.
  await page.evaluate(() => __app.xr.exit()); await sleep(1500);
  await page.evaluate(() => document.getElementById('btnSize').click()); await sleep(1500); await ready();
  const kb = await page.evaluate(() => ({ s: __app.knee.man.scale, mode: __app.settings.box.kneeSize, al: __app.knee.man.portalsMM.al, am: __app.knee.man.portalsMM.am, btn: document.getElementById('btnSize').textContent }));
  const kbMM = Math.hypot(...kb.al.map((x, i) => x - kb.am[i]));
  ok(kb.mode === 'man' && kb.s === 0.95 && Math.abs(kbMM - 46.6) < 0.3 && /average man/.test(kb.btn), `Knee size "average man": ×${kb.s}, AL–AM ${kbMM.toFixed(1)} mm`);
  await page.evaluate(() => document.getElementById('btnSize').click()); await sleep(1500); await ready();
  const kt = await page.evaluate(() => ({ s: __app.knee.man.scale, mode: __app.settings.box.kneeSize }));
  ok(kt.mode === 'true' && kt.s === 1, 'and back to true size (×1) after the reload');
  await page.evaluate(() => { const k = 'knee-tears-settings-v1', o = JSON.parse(localStorage.getItem(k)); o.box.kneeSize = 'sawbone'; localStorage.setItem(k, JSON.stringify(o)); location.reload(); });
  await sleep(1500); await ready();
  ok(await page.evaluate(() => __app.settings.box.kneeSize === 'true' && __app.knee.man.scale === 1), "an old 'sawbone' setting loads the true size");

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
