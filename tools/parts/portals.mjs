// v4.3: recompute the AL / AM portal points of models/knee (rule: portalrule.mjs) from knee.glb and write them into
// models/knee/manifest.json (portalsMM, portalRule, numbers.alAmMM). Run: cd tools/parts && node portals.mjs. Prints numbers only.
import fs from 'fs';
import { readKnee } from './kneeglb.mjs';
import { PORTAL, portalsFrom } from './portalrule.mjs';

const FILE = new URL('../../models/knee/manifest.json', import.meta.url);
const { man, parts } = await readKnee();
const jl = man.numbers.jointLineMM, t = parts.patellar_tendon;
const p = portalsFrom(t.pos, t.idx, jl.medial, jl.lateral);
const alAm = +Math.hypot(...[0, 1, 2].map(i => p.al[i] - p.am[i])).toFixed(1);
const m = JSON.parse(fs.readFileSync(FILE, 'utf8'));
m.portalsMM = { al: p.al, am: p.am }; m.portalRule = PORTAL; m.numbers.alAmMM = alAm;
fs.writeFileSync(FILE, JSON.stringify(m, null, 2) + '\n');
const f = x => x.toFixed(1);
console.log(`AL ${p.al.join(', ')} · AM ${p.am.join(', ')} mm · AL–AM ${alAm} mm`);
console.log(`tendon at AL height: lateral edge ${f(p.tendon.al.lat)}, front ${f(p.tendon.al.front)}, back ${f(p.tendon.al.backLat)} · at AM height: medial edge ${f(p.tendon.am.med)}, back ${f(p.tendon.am.backMed)}`);
