// Browser test (IWER Quest emulator), Kn33-box phase 3: soft tissue (loads, scope only, bends with the knee positions, free
// tissue out of bone, pushed aside by the scope, red-out in the fat pad), probe hook on the LEFT controller through AM (in a
// hole, in the scope picture, cartilage touch), triangulation drill (5 targets: see, probe in view, touch) and the diagnostic
// tour (9 stops, each reached with a straight 30° scope through AL in the position its hint names; the light post is turned
// to centre the stop). Rod and probe are moved by driving the emulated controllers.
// Run: python3 -m http.server 8123 &  node tests/phase3.test.cjs <dir with pkgs/...> http://localhost:8123/index.html [shots dir]
// (pkgs: three-0.176.0, iwer-2.8.0, three-mesh-bvh-0.9.1, each from `npm pack`, unpacked in <dir>/pkgs/<name>-<version>/package)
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
  await ctx.addInitScript(IWER + `;window.__dev = new IWER.XRDevice(IWER.metaQuest3); __dev.installRuntime({ forceInstall: true });` +
    // v4.2: these checks are written for the TRUE-size knee (AL–AM 35 mm); KNEE_SIZE=sawbone runs them on the default size
    `if (!localStorage.getItem('knee-tears-settings-v1')) localStorage.setItem('knee-tears-settings-v1', JSON.stringify({ box: { kneeSize: '${process.env.KNEE_SIZE || 'true'}' } }));`);
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL_CONNECTION_FAILED/.test(m.text())) errors.push(m.text()); });
  await page.goto(PAGE);
  await page.waitForFunction(() => window.__app && document.getElementById('loading').hidden, null, { timeout: 60000 });
  await page.waitForFunction(() => __app.knee.sdf, null, { timeout: 60000 });
  ok(await page.evaluate(() => Object.keys(__app.parts.copies).length === 16 && Object.keys(__app.parts.bvh).length === 4 && __app.parts.group.parent),
    'scope copy of the 16 knee parts + 4 cartilage BVHs');

  // ---- MR, calibrated rod, controllers driven by target poses (helpers from tests/phase1.test.cjs)
  await page.click('#btnEnter');
  await page.waitForFunction(() => __app.renderer.xr.isPresenting && __app.xr.right && __app.xr.left, null, { timeout: 20000 });
  ok(await page.evaluate(() => __app.monitor.visible), 'OR monitor shown in MR');
  await page.evaluate(() => { const c = __app.settings.calib; c.hasTip = c.hasAxis = true; c.tipM = [0, -0.02, -0.2]; c.axis = [0, -0.0995, -0.995]; c.tipRmsMM = 0.4; __app.calib.reset(); __app.rod.apply(); });
  await page.evaluate(() => {
    const T = __app.THREE, V = (...a) => new T.Vector3(...a); window.V = V; window.__tgt = {};
    for (const h of ['left', 'right']) { const c0 = __dev.controllers[h]; c0.position.set(0, 0, 0); c0.quaternion.set(0, 0, 0, 1); }
  });
  await sleep(500);
  await page.evaluate(() => {
    const T = __app.THREE; window.__G = {};
    for (const h of ['left', 'right']) { const g = __app.xr[h].grip; __G[h] = { p: g.position.clone(), q: g.quaternion.clone() }; }
    const loop = () => {
      for (const hand of ['left', 'right']) {
        const t = __tgt[hand]; if (!t) continue;
        const G = __G[hand], qc = t.q.clone().multiply(G.q.clone().invert()), pc = t.p.clone().sub(G.p.clone().applyQuaternion(qc));
        const c = __dev.controllers[hand]; c.position.set(pc.x, pc.y, pc.z); c.quaternion.set(qc.x, qc.y, qc.z, qc.w);
      }
      requestAnimationFrame(loop);
    };
    loop();
    window.__rodPose = (hand, tipW, dirW) => {
      const g = __app.box._geo('scope'), q = new T.Quaternion().setFromUnitVectors(g.dir, V(...dirW).normalize());
      const tipL = g.H.clone().addScaledVector(g.dir, g.L);
      __tgt[hand] = { p: V(...tipW).sub(tipL.applyQuaternion(q)), q };
      return g.L;
    };
  });
  const pose = (tip, dir) => page.evaluate(([t, d]) => __rodPose('right', t, d), [tip, dir]);
  const press = async (btn, hand = 'right') => {
    await page.evaluate(([b, h]) => __dev.controllers[h].updateButtonValue(b, 1), [btn, hand]); await sleep(150);
    await page.evaluate(([b, h]) => __dev.controllers[h].updateButtonValue(b, 0), [btn, hand]); await sleep(150);
  };
  /** v4.4: touch-calibrate all 6 holes: "Calibrate box" = AL, AM, LOW, LOW-AM; then "Add TOP+TOP-AM" = TOP, TOP-AM.
   *  User at z = 0 looking to -z: front wall at z = -0.5. */
  const touch = async p => { await pose(p, [0, -0.2, -1]); await sleep(900); await press('trigger'); await sleep(1500); };
  const calibrate = async pts => {
    await page.evaluate(() => { __app.menu.setTab('box'); __app.settings.box.method = 'touch'; __app.box.startCalibrate(); });
    for (const p of pts.slice(0, 3)) await touch(p);
    await page.evaluate(() => __app.box.aButton());   // v4.5: A = skip the wall touch
    await touch(pts[3]);
    await page.evaluate(() => __app.box.setHole('top'));
    for (const p of pts.slice(4)) await touch(p);
    return page.evaluate(() => !!(__app.box.frame && __app.box.step === 'idle' && ['low', 'lam', 'top', 'tam'].every(id => __app.box.frame.holes[id])));
  };
  const sp = await page.evaluate(() => __app.knee.man.numbers.alAmMM * __app.knee.man.scale / 1000);   // v4.2: at the knee size   // holes spaced like the knee portals
  const boxR = [[-sp / 2, 1.2, -0.5], [sp / 2, 1.2, -0.5], [-sp / 2, 1.2 - sp, -0.5], [sp / 2, 1.2 - sp, -0.5], [-sp / 2, 1.3, -0.56], [sp / 2, 1.3, -0.56]];
  ok(await calibrate(boxR), 'box calibrated with all 6 holes (AL, AM, LOW, LOW-AM; TOP, TOP-AM)');
  await page.waitForFunction(() => __app.kneePose.model && !__app.kneePose.moving(), null, { timeout: 10000 });

  // ---- 1. soft tissue: loaded, scope picture only
  const sl = await page.evaluate(() => { const s = __app.parts.soft, L = 1 << 4;
    return { keys: Object.keys(s.meshes), layers: Object.values(s.meshes).every(m => m.layers.mask === L), cav: !!(s.cavity && s.cavity.fields.cavity && s.cavity.fields.fat),
      info: s.info && s.info.triangles }; });
  ok(sl.keys.join() === 'synovium,medial_plica,lig_mucosum,fronds' && sl.layers && sl.cav, `soft tissue: ${sl.keys.join(', ')} (${sl.info} triangles), scope layer only, cavity + fat pad fields`);

  // helpers: a knee-frame point / direction -> room; a scope placement through a hole that sees point t (as tools/parts/targets.mjs)
  await page.evaluate(() => {
    const T = __app.THREE;
    window.toRoom = p => new T.Vector3(...p).applyMatrix4(__app.knee.group.matrix).toArray();
    window.dirRoom = d => new T.Vector3(...d).transformDirection(__app.knee.group.matrix).toArray();
    window.holeKnee = id => new T.Vector3(...__app.box.frame.holes[id].p).applyMatrix4(__app.kneeToScan).toArray();
    /** Placement (lens L, shaft u, knee frame) through hole `id` seeing t from minMM–maxMM, t offDeg[0]–[1] off the shaft. */
    window.findView = (t, id = 'al', o = {}) => {
      const minMM = o.minMM ?? 6, maxMM = o.maxMM ?? 18, off = o.off ?? [20, 40], sc = __app.scope, soft = __app.parts.soft;
      const O = holeKnee(id), sub = (a, b) => a.map((x, i) => x - b[i]), len = a => Math.hypot(...a), unit = a => { const l = len(a); return a.map(x => x / l); };
      const clear = (a, b, r, skip) => { const d = sub(b, a), L = len(d); for (let s = 0; s <= L - skip; s += 0.0005) { const k = s / L; if (sc.stopDist(a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k) < r) return false; } return true; };
      const c = unit(sub(t, O)), e1 = unit(Math.abs(c[1]) < 0.9 ? [c[2], 0, -c[0]] : [1, 0, 0]), e2 = [c[1] * e1[2] - c[2] * e1[1], c[2] * e1[0] - c[0] * e1[2], c[0] * e1[1] - c[1] * e1[0]];
      let best = null;
      for (let a = 0; a <= 40; a += 2) for (let b = 0; b < 360; b += a ? 15 : 360) {
        const ca = Math.cos(a * Math.PI / 180), sa = Math.sin(a * Math.PI / 180), u = c.map((x, i) => x * ca + sa * (Math.cos(b * Math.PI / 180) * e1[i] + Math.sin(b * Math.PI / 180) * e2[i]));
        for (let s = 0.02; s <= 0.09; s += 0.002) {
          const L = O.map((x, i) => x + u[i] * s), d = sub(t, L), dm = len(d) * 1000;
          if (dm < minMM || dm > maxMM) continue;
          const ang = Math.acos(Math.max(-1, Math.min(1, d.reduce((q, x, i) => q + x * u[i], 0) / len(d)))) * 180 / Math.PI;
          if (ang < off[0] || ang > off[1]) continue;
          if (!clear(O.map((x, i) => x + u[i] * 0.012), L, 0.003, 0)) continue;
          const ti = soft.tissueAt(L); if (ti && ti.mm > 0.2) continue;   // lens in the joint fluid, not in the fat pad / wall
          if (!clear(L, t, 0.0003, 0.0015) || __app.tri.softHides(L, t)) continue;   // bone, meniscus or soft tissue in the way
          const score = Math.abs(ang - 30) + Math.abs(dm - 11);
          if (!best || score < best.score) best = { L, u, dm, ang, score };
        }
      }
      return best;
    };
  });
  const posture = async (id, flex = 90) => { await page.evaluate(([i, f]) => { __app.settings.box.pose.flexDeg = f; __app.kneePose.set(i); }, [id, flex]);
    await sleep(300); await page.waitForFunction(() => !__app.kneePose.moving(), null, { timeout: 10000 }); await sleep(600); };
  /** Pose the rod at a knee-frame placement, then turn the light post until the view points at t (≤ 3 tries). */
  const aim = async (pl, t, hole = 'al') => {
    const cur = await page.evaluate(() => __app.box.cur.scope.id);
    if (cur && cur !== hole) {   // as a surgeon would: out of this portal before going in through another
      await page.evaluate(id => { const T = __app.THREE, h = __app.box.frame.holes[id], n = new T.Vector3(...h.n);
        __rodPose('right', new T.Vector3(...h.p).addScaledVector(n, -0.08).toArray(), n.toArray()); }, cur);
      await sleep(1200);
    }
    const tipW = await page.evaluate(p => toRoom(p), pl.L), dW = await page.evaluate(d => dirRoom(d), pl.u);
    await pose(tipW, dW); await sleep(1200);
    let err = 180;
    for (let k = 0; k < 4; k++) {
      err = await page.evaluate(t => {
        const T = __app.THREE, sc = __app.scope, v = sc.viewDirWorld(new T.Vector3()), u = __app.rod.dirWorld(new T.Vector3()).normalize();
        const want = new T.Vector3(...toRoom(t)).sub(sc.camera.getWorldPosition(new T.Vector3())).normalize();
        const pv = v.clone().addScaledVector(u, -v.dot(u)).normalize(), pw = want.clone().addScaledVector(u, -want.dot(u)).normalize();
        const turn = Math.atan2(pv.clone().cross(pw).dot(u), pv.dot(pw)) * 180 / Math.PI;
        __app.settings.scope.postDeg = ((__app.settings.scope.postDeg + turn) % 360 + 360) % 360; sc.setLens();
        return v.angleTo(want) * 180 / Math.PI;
      }, t);
      await sleep(250);
      if (err < 4) break;
    }
    return err;
  };
  const shot = async name => { if (!SHOTS) return; const url = await page.evaluate(() => { const n = 384, b = __app.scope.snapshot(n), c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n);
    for (let y = 0; y < n; y++) im.data.set(b.subarray(4 * n * (n - 1 - y), 4 * n * (n - y)), 4 * n * y); x.putImageData(im, 0, 0); return c.toDataURL('image/png'); });
    fs.writeFileSync(path.join(SHOTS, name), Buffer.from(url.split(',')[1], 'base64')); };

  // ---- 2. soft tissue bends with the knee (90°): free tissue out of bone; back to the MRI pose = as built
  await posture('flex90', 90);
  const bend = await page.evaluate(() => {
    const P = __app.parts, out = { moved: 0, inside: 0, n: 0 };
    for (const key of ['synovium', 'medial_plica', 'fronds']) {
      const d = P.follow[key], a = P.soft.meshes[key].geometry.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) {
        if (Math.hypot(a[i] - d.base[i], a[i + 1] - d.base[i + 1], a[i + 2] - d.base[i + 2]) > 0.005) out.moved++;
        if (!d.fixed[i / 3]) { out.n++; if (P.boneDist(a[i], a[i + 1], a[i + 2]) < -0.0005) out.inside++; }
      }
    }
    return out; });
  ok(bend.moved > 2000 && bend.inside <= bend.n * 0.003, `90°: ${bend.moved} soft-tissue points moved with the femur / patella; free points > 0.5 mm inside bone: ${bend.inside} of ${bend.n}`);
  const back = await page.evaluate(() => { const P = __app.parts, F = __app.knee.femMat.toArray(), Pm = __app.knee.patMat.toArray();
    P.setPose(null); const d = P.follow.synovium, a = P.soft.meshes.synovium.geometry.attributes.position.array; let e = 0;
    for (let i = 0; i < a.length; i++) e = Math.max(e, Math.abs(a[i] - d.base[i]));
    P.setPose(F, Pm, __app.kneePose.model.axis.p, true); return e; });
  ok(back === 0, 'MRI pose: the soft tissue is exactly as built');

  // ---- 3. red-out: the fat pad (as built, moved like the tissue) tints the picture yellow; the joint space does not
  // knee-tears (oks008): at 90° some deep fat-pad points are carried into the patella by the follow weights (js/softfollow.js),
  // and then cannot be mapped back (restPoint): use the deepest point that maps back (≤ 0.5 mm); report how many do not.
  const ro = await page.evaluate(() => { const P = __app.parts, fat = P.soft.cavity.fields.fat; let best = null, nF = 0, nBad = 0;
    const back = p => { const f = P.followPoint(p), r = P.restPoint(...f); return Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]); };
    for (let x = -0.02; x <= 0.02; x += 0.002) for (let y = -0.01; y <= 0.02; y += 0.002) for (let z = 0.02; z <= 0.055; z += 0.002) {
      const d = fat.dist(x, y, z); if (d >= 0 || Math.min(...P.restDists([x, y, z])) <= 0.003) continue;   // fat pad, 3 mm off the bones, as built
      nF++; const ok = back([x, y, z]) < 0.0005; if (!ok) nBad++;
      if (ok && (!best || d < best.d)) best = { d, p: [x, y, z] }; }
    const t = P.soft.tissueAt(P.followPoint(best.p));
    const j = P.soft.tissueAt(P.followPoint([0.018, 0.004, 0.012])); return { fat: t && t.fat, amount: t && t.amount, joint: j && j.amount, jmm: j && j.mm, nF, nBad, deepMM: -best.d * 1000 }; });
  ok(ro.fat && ro.amount > 0.3 && ro.joint === 0, `lens in the fat pad (${ro.deepMM.toFixed(0)} mm deep): yellow ${(ro.amount * 100).toFixed(0)} %; in the joint (medial, by the condyle): ${ro.joint} · fat-pad points that do not map back at this pose: ${ro.nBad} of ${ro.nF}`);

  // ---- 4. tour: 9 stops, each in the position its hint names, through the hole the knee's AL portal is on there
  //      (extension / valgus: knee on its back, TOP; 90°: AL; figure-of-4: on its side, LOW)
  await page.evaluate(() => { __app.settings.tour.holdS = 1; __app.menu.setTab('tour'); });
  await press('trigger');   // right trigger on the Tour page = start
  ok(await page.evaluate(() => __app.tour.state === 'run' && __app.tour.i === 0), 'Tour page: right trigger starts the tour');
  const POSN = { Extension: ['ext', 0, 'top'], Valgus: ['valgus', 90, 'top'], '90°': ['flex90', 90, 'al'], 'Figure-of-4': ['fig4', 90, 'low'] };
  const nStops = await page.evaluate(async () => (await import('./js/tour.js')).STOPS.length);
  const seenStops = [];
  for (let i = 0; i < nStops; i++) {
    const st = await page.evaluate(() => ({ i: __app.tour.i, j: __app.tour.j, state: __app.tour.state }));
    if (st.state !== 'run') break;
    const h = await page.evaluate(() => __app.tour.row(__app.tour.i).text);
    const hintText = await page.evaluate(async () => (await import('./js/tour.js')).STOPS[__app.tour.i].hint);
    const [pid, fl, hole] = POSN[Object.keys(POSN).find(k => hintText.startsWith(k))];
    await posture(pid, fl);
    let okStop = true;
    const npts = await page.evaluate(async () => (await import('./js/tour.js')).STOPS[__app.tour.i].pts.length);
    for (let j = 0; j < npts; j++) {
      const t = await page.evaluate(() => __app.tour.point());
      const pl = await page.evaluate(([t, h]) => findView(t, h), [t, hole]);
      if (!pl) { console.log(`     stop ${i + 1}: no placement found`); okStop = false; break; }
      const err = await aim(pl, t, hole);
      let adv = false;   // the emulator runs slower than real time: wait up to 6 s for the hold
      for (let k = 0; k < 30 && !adv; k++) { await sleep(200); adv = await page.evaluate(([i, j]) => __app.tour.i > i || __app.tour.j > j || __app.tour.state === 'done', [i, j]); }
      const why = await page.evaluate(() => __app.tour.whyText());
      console.log(`     stop ${i + 1}${npts > 1 ? '.' + (j + 1) : ''} ${h.replace(/^\d+\s+/, '')} (${pid}, ${hole.toUpperCase()}): lens ${pl.dm.toFixed(0)} mm, ${pl.ang.toFixed(0)}° off the shaft, view error ${err.toFixed(1)}° -> ${adv ? 'SEEN' : why}`);
      if (j === 0) await shot(`p3-tour-${i + 1}.png`);
      if (!adv) { okStop = false; break; }
    }
    if (okStop) seenStops.push(i + 1);
    else await press('a');   // A = skip the stop
  }
  const tr = await page.evaluate(() => ({ state: __app.tour.state, last: __app.tour.last, saved: __app.settings.tour.results.length }));
  ok(tr.state === 'done' && tr.saved >= 1 && seenStops.length >= 8, `tour done: ${seenStops.length} of 9 stops seen (${seenStops.join(', ')}), time ${tr.last && tr.last.timeS} s, saved`);

  // ---- 5. probe hook (LEFT controller) through AM
  await posture('flex90', 90);
  await page.evaluate(() => { const p = __app.settings.probe; Object.assign(p, { on: true, hasTip: true, tipM: [0, -0.02, -0.2], hasAxis: true, axis: [0, -0.0995, -0.995], lenM: 0.15, tipRmsMM: 0.5, inScope: true }); __app.probe.apply(); __app.S.changed(); });
  await page.evaluate(() => {
    const T = __app.THREE;
    window.__probePose = (cornerW, dirW) => {
      const g = __app.box._geo('probe'), q = new T.Quaternion().setFromUnitVectors(g.dir, new T.Vector3(...dirW).normalize());
      const cL = g.H.clone().addScaledVector(g.dir, g.L);
      __tgt.left = { p: new T.Vector3(...cornerW).sub(cL.applyQuaternion(q)), q };
    };
    /** Put the probe TIP on room point tW, the shaft through the AM hole (2 corrections for the hook). */
    window.__probeTip = async tW => {
      const T3 = __app.THREE, hole = new T3.Vector3(...__app.box.frame.holes.am.p), want = new T3.Vector3(...tW);
      let corner = want.clone();
      for (let k = 0; k < 3; k++) {
        __probePose(corner.toArray(), corner.clone().sub(hole).normalize().toArray());
        await new Promise(r => setTimeout(r, 900));
        const tip = __app.probe.tipWorld(new T3.Vector3());
        corner.add(want.clone().sub(tip));
      }
      return __app.probe.tipWorld(new T3.Vector3()).distanceTo(want) * 1000;
    };
  });
  // the probe first waits just outside the AM hole (a big jump from the room origin is held back by the tracking guard)
  await page.evaluate(() => { const T = __app.THREE, h = new T.Vector3(...__app.box.frame.holes.am.p), n = new T.Vector3(...__app.box.frame.holes.am.n);
    __probePose(h.clone().addScaledVector(n, -0.03).toArray(), n.toArray()); });
  await sleep(2500);
  // ---- 6. drill: 5 targets (see it with the scope, probe tip into view, touch it)
  await page.evaluate(() => { __app.settings.tri.reachMM = 3; __app.menu.setTab('drill'); });
  await press('trigger');
  ok(await page.evaluate(() => __app.tri.drill.state === 'run' && __app.tri.marker.visible !== undefined), 'Drill page: right trigger starts the drill');
  let touched = 0, probeChecked = false;
  for (let i = 0; i < 5; i++) {
    const tk = await page.evaluate(i => __app.tri.point(i), i);
    const pl = await page.evaluate(t => findView(t, 'al', { minMM: 8, maxMM: 20, off: [15, 45] }), tk);
    if (!pl) { console.log(`     target ${i + 1}: no scope placement`); await press('a'); continue; }
    await aim(pl, tk); await sleep(800);
    const off = await page.evaluate(async t => { const tW = toRoom(t), c = __app.scope.camera.getWorldPosition(new __app.THREE.Vector3());
      // probe tip 1 mm off the surface toward the lens
      const d = c.clone().sub(new __app.THREE.Vector3(...tW)).normalize().multiplyScalar(0.001).add(new __app.THREE.Vector3(...tW));
      return __probeTip(d.toArray()); }, tk);
    for (let k = 0; k < 30; k++) { await sleep(200); if (await page.evaluate(i => __app.tri.drill.i > i || __app.tri.drill.state === 'done', i)) break; }
    const r = await page.evaluate(i => ({ i: __app.tri.drill.i, state: __app.tri.drill.state, step: __app.tri.drill.step, live: __app.tri.liveText().text, row: __app.tri.row(i).right,
      hole: __app.box.cur.probe.id, inScope: __app.scope.probeScan() !== null, push: __app.parts.soft.U.uPW.value, tip: __app.contact.live && __app.contact.live.tip }), i);
    if (!probeChecked && r.tip) {   // v4.3: at the first target where the probe is IN the joint (Probe to joint: before that it passes)
      ok(r.hole === 'am' && r.inScope && r.push === 1, `probe in the AM hole, drawn in the scope picture, pushes soft tissue (tip ${off.toFixed(1)} mm from where it was put, target ${i + 1})`);
      ok(r.tip && r.tip.gapMM < 2, `probe tip on the knee: ${r.tip && r.tip.gapMM.toFixed(1)} mm from ${r.tip && r.tip.tissue}`);
      await shot('p3-drill-probe.png'); probeChecked = true;
    }
    const done = r.i > i || r.state === 'done';
    console.log(`     target ${i + 1}: lens ${pl.dm.toFixed(0)} mm, probe tip ${off.toFixed(1)} mm off -> ${done ? 'TOUCHED ' + r.row : r.step + ' · ' + r.live}`);
    if (done) touched++; else await press('a');
  }
  if (!probeChecked) ok(false, 'probe tip on the knee: the probe never got into the joint');
  const dr = await page.evaluate(() => ({ state: __app.tri.drill.state, saved: __app.settings.tri.results.length, touches: __app.contact.probeT.touches.tip }));
  ok(dr.state === 'done' && dr.saved >= 1 && touched >= 4, `drill ${dr.state}: ${touched} of 5 targets touched, ${dr.saved} saved; probe tip touches: cartilage ${dr.touches.cartilage}, meniscus ${dr.touches.meniscus}, bone ${dr.touches.bone}`);

  // ---- 7. scope push: the synovium near the lens is pushed out of the scope (js/soft.js softMoveJS)
  const pu = await page.evaluate(() => {
    const s = __app.parts.soft, U = s.U, A = U.uA.value[0], B = U.uB.value[0], g = s.meshes.synovium.geometry, p = g.attributes.position, T = __app.THREE;
    if (!U.uW.value[0]) return null;
    const seg = new T.Line3(A, B), c = new T.Vector3(); let worst = Infinity, n = 0;
    for (let i = 0; i < p.count; i++) {
      const v = new T.Vector3().fromBufferAttribute(p, i); seg.closestPointToPoint(v, true, c);
      if (v.distanceTo(c) > U.uR.value) continue;
      n++; const m = s.moved('synovium', i); seg.closestPointToPoint(m, true, c);
      worst = Math.min(worst, m.distanceTo(c) / (U.uR.value * g.attributes._soft.getX(i) || 1));
    }
    return { n, worst };
  });
  ok(pu && (pu.n === 0 || pu.worst > 0.98), `scope push: ${pu ? pu.n : '-'} synovium points within ${await page.evaluate(() => __app.settings.soft.pushMM)} mm of the shaft are moved out of it`);

  // ---- 8. panel pages
  const pages = await page.evaluate(() => ['probe', 'drill', 'tour', 'knee'].map(t => { __app.menu.setTab(t); __app.menu.panel.draw(); return __app.menu.tab() === t; }));
  ok(pages.every(Boolean), 'Probe, Drill, Tour and Knee pages draw');
  if (SHOTS) { await page.evaluate(() => { __app.menu.setTab('tour'); }); await sleep(300); await page.screenshot({ path: path.join(SHOTS, 'p3-panel.png') }); }

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
