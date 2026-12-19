// knee-tears repair R1 browser test (IWER Quest emulator, desktop page): the shared repair engine in the app.
// 1. Repair tab after Tear (10 tabs, labels fit); the Repair page fits above the Exit row.
// 2. Longitudinal tear (medial body): "Debug: 3 stitches" = 3 vertical stitches 4 mm apart, tied; sutures drawn in the room
//    knee and in the scope picture (scope layer, on the torn meniscus); the probe cannot take the held inner part.
// 3. Debug spacing 8 mm: the probe takes the inner part between stitches and lifts it there; the tissue at the stitches
//    does not move; let go = back.
// 4. Remove last stitch; Reset tear clears the stitches (sutures hidden); a new tear clears them too.
// 5. Bucket-handle: displaced = no debug stitches (not reduced); in place = stitches, and a tied handle no longer flips.
// 6. A pass through the radial tear (engine API) crosses it; needle buzz rule; the frame loop runs without errors.
// Run: python3 -m http.server 8123 &  node tests/vr1.test.cjs <dir with pkgs/...> http://localhost:8123/index.html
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
    window.__rm = await import('./js/repairmath.js');
    const btn = (pg, label) => {
      const b = __app.menu.pages[pg].find(i => i.type === 'button' && (i.label === label || (typeof i.label === 'function' && i.label() === label)));
      if (!b) throw new Error('no button ' + label);
      return b;
    };
    window.__btn = btn;
    window.__press = async (label, pg = 'tear') => { btn(pg, label).onPress(); await __app.tear._busy; __app.repair.update(); };
    window.__toKnee = (p, T) => [p[0], p[1], p[2] - T.shiftZ()];
    // a probe tip just inside the top of the inner part, rest frame, at along-tear place a (2 mm in from the tear)
    window.__topAt = (m, a) => {
      const L = __tm.fragLineAt(m, a), V = __tm.V, out = V.mul(V.nrm(V.crs(m.n, L.t)), m.frag.orient), b = V.add(L.p, V.mul(out, -0.002));
      const M = __app.knee.sdf.fields.menisci, d = p => __tm.tearDist(m, __app.tear.st.state, p, q => M.dist(q[0], q[1], q[2])).d;
      let h = 0.008; while (h > -0.008 && d(V.add(b, V.mul(m.n, h))) > 0) h -= 0.0001;
      return V.add(b, V.mul(m.n, h - 0.0002));
    };
  });

  // ---- 1. tabs + page layout
  const lay = await page.evaluate(() => {
    const items = __app.menu.pages.repair, btns = items.filter(i => i.type === 'button');
    const lab = b => (typeof b.label === 'function' ? b.label() : b.label);
    const c = document.createElement('canvas').getContext('2d');
    const tight = btns.filter(b => { c.font = `${b.weight || 600} ${b.size || 32}px system-ui, sans-serif`; return c.measureText(lab(b)).width > b.w - 8; }).map(lab);
    const tabs = btns.filter(b => b.y === 16).map(lab);
    const exit = btns.find(b => typeof b.label === 'function' && /Exit|exit/.test(b.label())), exitTop = exit ? exit.y : 878;
    const low = Math.max(...items.filter(i => i.y >= 84 && i.y < exitTop - 10).map(i => i.y + i.h));
    let overlap = 0;
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
      const a = btns[i], b = btns[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap++;
    }
    return { tight, tabs, low, exitTop, overlap, maxX: Math.max(...btns.filter(b => b.y === 16).map(b => b.x + b.w)) };
  });
  ok(lay.tabs.join() === 'Rod,Box,Scope,Pos,Knee,Tear,Repair,Probe,Drill,Tour', `10 tabs, Repair after Tear (${lay.tabs.join(' ')})`);
  ok(lay.tight.length === 0 && lay.overlap === 0 && lay.maxX <= 580, `labels fit${lay.tight.length ? ' (too wide: ' + lay.tight.join(', ') + ')' : ''}, no overlap, tabs end at ${lay.maxX} <= 580`);
  ok(lay.low <= lay.exitTop, `Repair page fits above the Exit row (lowest ${lay.low} <= ${lay.exitTop})`);

  // ---- 2. longitudinal, medial body: debug stitches
  const r2 = await page.evaluate(async () => {
    const T = __app.tear, R = __app.repair;
    await __press('Medial'); await __press('Body'); await __press('Longitudinal');
    const id = T.cur.model.id, before = R.statusLine();
    await __press('Debug: 3 stitches', 'repair');
    const st = R.stitches, m = T.cur.model, key = T.cur.key;
    const sp = __rm.spacingOf(st).map(x => x.prevMM).filter(x => x !== null);
    const geo = R.room.geometry, P = geo.attributes.position.array;
    // every suture vertex near the meniscus (within 12 mm of a meniscus vertex box)
    const box = new __app.THREE.Box3().setFromBufferAttribute(T.cur.geo.attributes.position).expandByScalar(0.012);
    let outside = 0; for (let i = 0; i < P.length; i += 3) if (!box.containsPoint(new __app.THREE.Vector3(P[i], P[i + 1], P[i + 2]))) outside++;
    // the probe on top of the held inner part (middle stitch)
    const a0 = (m.frag.a0 + m.frag.a1) / 2, tip = __toKnee(__topAt(m, a0), T);
    const ev = T.update(1 / 72, tip); T.update(1 / 72, null);
    return { id, before, n: st.length, kinds: st.map(s => s.kind), tied: st.every(s => s.tied), holds: st.every(s => s.holds), sp, status: R.statusLine(), lines: R.stitchLines(),
      warn: R.warnings(), msg: R.msg, room: R.room.visible && R.room.parent === __app.knee.parts[key], scope: R.scope.visible && R.scope.parent === __app.parts.copies[key] && R.scope.layers.mask === 16,
      verts: P.length / 3, tris: geo.index.count / 3, outside, ev, hold: !!m.hold, untied: R.untied };
  });
  ok(r2.id === 'long-m-body' && /0 stitches/.test(r2.before), `Medial + Body + Longitudinal, no stitches yet ("${r2.before}")`);
  ok(r2.n === 3 && r2.kinds.every(k => k === 'vertical') && r2.tied && r2.holds && r2.hold, `debug: 3 vertical stitches, tied, holding (${r2.kinds}; "${r2.msg}")`);
  ok(r2.sp.length === 2 && r2.sp.every(x => Math.abs(x - 4) < 0.3), `stitches 4 mm apart (${r2.sp.map(x => x.toFixed(1))} mm)`);
  ok(/3 stitches \(3 tied\)/.test(r2.status) && r2.lines.length === 3 && /vertical, TIED/.test(r2.lines[0]) && r2.warn.length === 0, `page: "${r2.status}" · "${r2.lines[0]}" · ${r2.warn.length} warnings`);
  ok(r2.room && r2.scope, 'sutures shown on the torn meniscus in the room and in the scope picture (scope layer)');
  ok(r2.verts > 300 && r2.tris > 300 && r2.outside === 0, `suture tubes: ${r2.verts} vertices, ${r2.tris} triangles, all at the meniscus`);
  ok(!r2.ev.includes('take') && r2.untied === 0, `the probe cannot take the inner part at a tied stitch (${r2.ev})`);

  // ---- 3. 8 mm apart: opens between the stitches only
  const r3 = await page.evaluate(async () => {
    const T = __app.tear, R = __app.repair;
    await __press('Debug spacing 4 mm', 'repair'); const lab1 = __btn('repair', 'Debug spacing 6 mm') && 'Debug spacing 6 mm';
    await __press('Debug spacing 6 mm', 'repair');
    await __press('Debug: 3 stitches', 'repair');
    const m = T.cur.model, c = T.cur, a0 = (m.frag.a0 + m.frag.a1) / 2, warn = R.warnings();
    const g = c.geo.attributes.position.array, snap = g.slice(), sut = R.room.geometry.attributes.position.array.slice();
    const tip = __toKnee(__topAt(m, a0 + 0.004), T), ev = T.update(1 / 72, tip), took = T.held, q = T.st.take && T.st.take.q, a = T.st.take ? T.st.take.a : 0;
    for (let f = 1; f <= 40 && q; f++) { T.update(1 / 72, __toKnee(__tm.pointAt(m, 0, f / 40, q, a), T)); R.update(); }
    const lift = T.st.state[0];
    let heldMove = 0, gapMove = 0;
    for (const i of c.moved) {
      const d = Math.hypot(g[3 * i] - snap[3 * i], g[3 * i + 1] - snap[3 * i + 1], g[3 * i + 2] - snap[3 * i + 2]) * 1000;
      const da = Math.min(...R.stitches.map(s => Math.abs(c.A[i] - s.a)));
      if (da < 0.0024) heldMove = Math.max(heldMove, d);
      if (Math.abs(c.A[i] - (a0 + 0.004)) < 0.0004 && c.W[i] > 0.5) gapMove = Math.max(gapMove, d);
    }
    const sut2 = R.room.geometry.attributes.position.array; let sutMove = 0; for (let i = 0; i < sut.length; i++) sutMove = Math.max(sutMove, Math.abs(sut2[i] - sut[i]) * 1000);
    T.update(1 / 72, [tip[0], tip[1] + 0.03, tip[2]]);
    for (let f = 0; f < 200; f++) T.update(1 / 72, null);
    return { lab1, spacing: R.debugMM, n: R.stitches.length, warn, ev, took, lift, heldMove, gapMove, sutMove, back: T.st.state[0] };
  });
  ok(r3.spacing === 8 && r3.n === 3, `Debug spacing button 4 -> 6 -> 8 mm; 3 stitches 8 mm apart (${r3.spacing} mm)`);
  ok(r3.warn.length >= 3 && r3.warn.every(w => /aim 3–5 mm/.test(w)), `warnings: spacing outside 3–5 mm (${r3.warn[0]})`);
  ok(r3.took && r3.ev.includes('take') && r3.lift > 0.5, `the probe takes the inner part half way between stitches and lifts it (state ${r3.lift.toFixed(2)})`);
  ok(r3.heldMove === 0 && r3.gapMove > 1, `tissue at the stitches stays (${r3.heldMove.toFixed(2)} mm), between them it lifts ${r3.gapMove.toFixed(1)} mm`);
  ok(r3.sutMove < 0.05, `the tied sutures stay put (${r3.sutMove.toFixed(3)} mm)`);
  ok(r3.back === 0, 'let go: back in place');

  // ---- 4. remove last, reset tear, new tear
  const r4 = await page.evaluate(async () => {
    const T = __app.tear, R = __app.repair;
    const tieOff = __btn('repair', 'Tie').disabled();
    await __press('Remove last stitch', 'repair');
    const n1 = R.stitches.length, status1 = R.statusLine();
    await __press('Reset tear', 'repair');
    const n2 = R.stitches.length, vis2 = R.room.visible, hold2 = !!T.cur.model.hold;
    await __press('Debug: 3 stitches', 'repair');
    const n3 = R.stitches.length;
    await __press('Lateral');
    return { tieOff, n1, status1, n2, vis2, hold2, n3, n4: R.stitches.length, vis4: R.room.visible, id: T.cur.model.id, parent: R.room.parent === __app.knee.parts.meniscus_l };
  });
  ok(r4.tieOff, 'Tie is greyed out when every stitch is tied');
  ok(r4.n1 === 2 && /2 stitches \(2 tied\)/.test(r4.status1), `Remove last: 2 stitches left ("${r4.status1}")`);
  ok(r4.n2 === 0 && !r4.vis2 && !r4.hold2, 'Reset tear: stitches gone, sutures hidden, tear free again');
  ok(r4.n3 === 3 && r4.n4 === 0 && !r4.vis4 && r4.id === 'long-l-body' && r4.parent, `a new tear (${r4.id}) clears the stitches; the sutures move to its meniscus`);

  // ---- 5. bucket-handle
  const r5 = await page.evaluate(async () => {
    const T = __app.tear, R = __app.repair;
    await __press('Medial'); await __press('Bucket-handle (displaced)');
    await __press('Debug: 3 stitches', 'repair');
    const dispN = R.stitches.length, dispMsg = R.msg;
    await __press('Bucket-handle (in place)');
    await __press('Debug: 3 stitches', 'repair');
    const m = T.cur.model, n = R.stitches.length, bistable = m.bistable;
    // pull a free part of the handle (near one end, away from the stitches) past half way, let go: springs back (tied)
    const a = m.frag.a0 + 0.012, tip = __toKnee(__topAt(m, a), T);
    T.update(1 / 72, tip); const took = T.held, q = T.st.take && T.st.take.q, aa = T.st.take ? T.st.take.a : 0;
    for (let f = 1; f <= 40 && q; f++) T.update(1 / 72, __toKnee(__tm.pointAt(m, 0, 0.8 * f / 40, q, aa), T));
    const pulled = T.st.state[0];
    T.update(1 / 72, [tip[0], tip[1] + 0.03, tip[2]]);
    for (let f = 0; f < 300; f++) T.update(1 / 72, null);
    return { dispN, dispMsg, n, bistable, took, pulled, back: T.st.state[0], id: m.id };
  });
  ok(r5.dispN === 0 && /displaced/.test(r5.dispMsg), `displaced bucket-handle: no stitches ("${r5.dispMsg}")`);
  ok(r5.n === 3 && r5.bistable === false, `${r5.id} in place: 3 stitches; tied handle no longer flips into the notch`);
  ok(r5.took && r5.pulled > 0.5 && r5.back === 0, `tied handle pulled ${(r5.pulled * 100).toFixed(0)} % toward the notch away from the stitches, let go: springs back (${r5.back})`);

  // ---- 6. radial pass via the engine API, needle buzz, frame loop
  const r6 = await page.evaluate(async () => {
    const T = __app.tear, R = __app.repair, V = __tm.V;
    await __press('Radial');
    const m = T.cur.model, r = m.radial, M = __app.knee.sdf.fields.menisci, d = p => __tm.tearDist(m, T.st.state, p, q => M.dist(q[0], q[1], q[2])).d;
    const aS = r.aIn + 0.4 * (r.a1 - r.aIn), base = V.add(r.M0, V.mul(r.N, aS));
    const top = b => { let h = 0.008; while (h > -0.008 && d(V.add(b, V.mul(m.n, h))) > 0) h -= 0.0001; return V.add(b, V.mul(m.n, h)); };
    const bot = b => { let h = -0.008; while (h < 0.008 && d(V.add(b, V.mul(m.n, h))) > 0) h += 0.0001; return V.add(b, V.mul(m.n, h)); };
    const c0 = top(V.add(base, V.mul(r.T, 0.003))), c1 = top(V.add(base, V.mul(r.T, -0.003))), lo = bot(V.add(base, V.mul(r.T, 0.0006))), hi = top(V.add(base, V.mul(r.T, 0.0006)));
    const midH = V.add(V.add(lo, V.mul(m.n, V.dot(V.sub(hi, lo), m.n) * 0.5)), V.mul(r.T, -0.0006));
    const p = R.addPass([V.add(c0, V.mul(m.n, 0.001)), midH, V.add(c1, V.mul(m.n, 0.001))].map(x => __toKnee(x, T)));
    R.update();
    const shown = R.room.visible && R.room.geometry.attributes.position.count > 0;
    const X = V.add(midH, V.mul(r.T, 0.0018));   // inside the front lip
    const inside = R.needleBuzz(__toKnee(X, T), 1 / 72) === null && R.needleBuzz(__toKnee(V.add(X, V.mul(r.N, 0.0002)), T), 1 / 72);
    const t0 = performance.now(); for (let i = 0; i < 50; i++) { R._dirty = true; R.update(); } const ms = (performance.now() - t0) / 50;
    await new Promise(res => setTimeout(res, 500));
    return { ok: p && p.ok, crosses: p && p.crosses, sides: p && p.cross && p.cross.bites.map(b => b.side), msg: R.msg, shown, buzz: !!inside, ms };
  });
  ok(r6.ok && r6.crosses && r6.sides.join() === 'plus,minus', `radial: a pass across the split crosses it (${r6.sides}); "${r6.msg}"`);
  ok(r6.shown, 'a pass waiting for its partner is drawn as a thread');
  ok(r6.buzz, 'needle buzz: none for the first sample, then inside the meniscus and moving = buzz');
  console.log(`info: suture redraw ${r6.ms.toFixed(2)} ms (desktop Chromium, full rebuild)`);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
