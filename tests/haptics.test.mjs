// knee-tears: haptics rule. Vibration ONLY when the probe touches or moves the meniscus (js/contactmath.js pulseFor,
// meniscusBuzz). Bone, cartilage, scuffs, the scope: no vibration. Run: node tests/haptics.test.mjs
import { pulseFor, meniscusBuzz } from '../js/contactmath.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

ok(Array.isArray(pulseFor({ kind: 'touch', part: 'tip', tissue: 'meniscus' })), 'probe tip touches the meniscus: buzz');
ok(Array.isArray(pulseFor({ kind: 'touch', part: 'hook', tissue: 'meniscus' })), 'probe hook touches the meniscus: buzz');
for (const t of ['bone', 'cartilage', '', undefined]) ok(pulseFor({ kind: 'touch', part: 'tip', tissue: t }) === null, `touch on ${t || 'nothing named'}: no buzz`);
ok(pulseFor({ kind: 'scuff', part: 'shaft', tissue: 'cartilage', why: 'shaft' }) === null, 'cartilage scuff: no buzz');
ok(pulseFor({ kind: 'scuff', part: 'tip', tissue: 'cartilage', why: 'scope' }) === null, 'scope scuff: no buzz');

const on = (tissue, gapMM, slideMMs = 0) => ({ tip: { gapMM, tissue, slideMMs }, corner: { gapMM: 9, tissue: '' }, base: { gapMM: 9, tissue: '' } });
ok(meniscusBuzz(on('meniscus', 0.2, 20), 1) !== null, 'probe slides along the meniscus: buzz');
ok(meniscusBuzz(on('meniscus', -0.5, 0), 1, 1.5) !== null, 'probe presses (moves) the meniscus: buzz');
ok(meniscusBuzz(on('meniscus', 0.2, 0), 1, 0) === null, 'probe resting still on the meniscus: no extra buzz (the touch buzzed once)');
ok(meniscusBuzz(on('cartilage', 0.2, 20), 1, 2) === null, 'probe sliding on cartilage: no buzz');
ok(meniscusBuzz(on('bone', -0.5, 20), 1, 2) === null, 'probe pressing bone: no buzz');
ok(meniscusBuzz(on('meniscus', 3, 20), 1) === null, 'probe 3 mm away from the meniscus: no buzz');
ok(meniscusBuzz(null, 1) === null, 'no probe: no buzz');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
