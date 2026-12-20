// knee-tears repair R5: the 4 OUTSIDE-IN WINDOWS of the small box and their 1:1 template (SPEC "R5 Outside-in in MR").
// Run (needs `npm install` in tools/parts): node tools/template/oiwindow.mjs  ->  docs/oiwindow_template.pdf + docs/oiwindow.json
// (+ the OI_WINDOWS_MM line to paste into js/outsidemath.js; tests/outside.test.mjs checks they match).
// A window = a rectangle cut out of a wall of the R2 box (docs/box_template.json), with 2-3 cm of foam glued behind it
// (inside the box) and thin rubber over it: the left rod (OI needle) is pushed through it like a spinal needle through skin.
//  - Front wall, beside AL (lateral anterior horn) and AM (medial anterior horn): the needle enters ~15 mm outside the horn
//    (anterolateral / anteromedial), as for outside-in anterior horn repair. Knee at 90° (the knee faces the front wall).
//  - Side walls at the joint lines (medial = the RIGHT wall, lateral = the LEFT wall at 90°): the needle comes straight in
//    from the side to the meniscus body. Covers 90° and Valgus (25° flexion) as the app places the knee.
//    In full extension the joint lies at the front wall (the leg comes out of it) and figure-of-4 lays the knee on its side:
//    there the windows do not match the knee.
// Box frame (mm): origin = the AL hole; x = AL -> AM (your right); y = up; z = toward you (the front wall is z = 0; inside z < 0).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { fitAll } from './boxfit.mjs';
import { Page, A4, hole, pdfOf } from './pdf.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BOX = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/box_template.json'), 'utf8'));
const OUT = path.join(ROOT, 'docs/oiwindow_template.pdf');
const W = BOX.insideMM.width, H = BOX.insideMM.height, D = BOX.insideMM.depth;
const xL = -BOX.alFromLeftMM, xR = xL + W, yT = BOX.alFromTopMM, yB = yT - H, zB = -D;
const HOLES = BOX.holesMM;
export const OI = {
  outMM: 15,        // front windows: the needle enters this far outside the horn (anterolateral / anteromedial)
  frontMM: [30, 30], // front window width × height
  marginMM: 12,     // side windows: this much round the needle entries
  holeMM: 12,       // window edge >= this far from a hole centre (12 mm holes + a rim)
  edgeMM: 10,       // window edge >= this far from a wall edge
  foamMM: 10,       // foam block: this much bigger than the window on each side (glued behind it, inside the box)
  rubberMM: 15,     // rubber sheet: this much bigger than the window on each side (glued over it, outside)
};

// ---------- 1. where the menisci are (90° and Valgus, placed as the app places them) ----------
const { out, K } = await fitAll(BOX.holesMM, 4);
const pts = k => { const a = K.parts[k].pos, r = []; for (let i = 0; i < a.length; i += 3) r.push([a[i], a[i + 1], a[i + 2]]); return r; };
const mean = P => P.reduce((s, p) => s.map((x, k) => x + p[k]), [0, 0, 0]).map(x => x / P.length);
const ref = {};
for (const [key, m] of [['m', 'meniscus_m'], ['l', 'meniscus_l']]) {
  const P = pts(m), X = P.map(p => p[0]), Z = P.map(p => p[2]), zmax = Math.max(...Z), outer = key === 'm' ? Math.max(...X) : Math.min(...X);
  ref[key] = { ant: mean(P.filter(p => p[2] > zmax - 0.008)), body: mean(P.filter(p => Math.abs(p[0] - outer) < 0.008)) };
}
const r0 = v => Math.round(v), r5 = v => Math.ceil(v / 5) * 5;
const at = (id, p) => out[id].box(p);
/** Move a rectangle (centre c [a, b], size [w, h]) until its edge is >= holeMM from every hole centre: pushed sideways (sx),
 *  or, if that runs into the wall edge (inside(c) false), pushed down from where it started. */
function clearHoles(c0, size, holes, sx, inside) {
  const bad = c => holes.some(([hx, hy]) => { const dx = Math.max(0, Math.abs(hx - c[0]) - size[0] / 2), dy = Math.max(0, Math.abs(hy - c[1]) - size[1] / 2); return Math.hypot(dx, dy) < OI.holeMM; });
  for (const step of [[sx, 0], [0, -1]]) {
    let c = c0.slice();
    for (let it = 0; it < 200 && bad(c); it++) c = [c[0] + step[0], c[1] + step[1]];
    if (!bad(c) && inside(c)) return c;
  }
  throw new Error('window cannot clear the holes');
}
const clampIn = (v, half, lo, hi) => Math.min(hi - OI.edgeMM - half, Math.max(lo + OI.edgeMM + half, v));
const win = {};
// front windows (z = 0): u = +x (your right), v = +y (up)
const frontHoles = Object.values(HOLES).map(h => [h[0], h[1]]);
for (const [id, key, sx, name] of [['fal', 'l', -1, 'Front, beside AL (lateral anterior horn)'], ['fam', 'm', 1, 'Front, beside AM (medial anterior horn)']]) {
  const h = at('flex90', ref[key].ant), entry = [h[0] + sx * OI.outMM, h[1]];
  const inside = c => c[0] === clampIn(c[0], OI.frontMM[0] / 2, xL, xR) && c[1] === clampIn(c[1], OI.frontMM[1] / 2, yB, yT);
  const c = clearHoles(entry.map(r0), OI.frontMM, frontHoles, sx, inside);
  win[id] = { name, wall: 'front', c: [c[0], c[1], 0], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, -1], size: OI.frontMM.slice(), horn: h.map(r0), entry: entry.map(r0) };
}
// side windows: the wall nearer the meniscus body at 90°; u = toward the front (+z), v = +y; covers 90° and Valgus
for (const [key, label] of [['m', 'medial'], ['l', 'lateral']]) {
  const b90 = at('flex90', ref[key].body), bV = at('valgus', ref[key].body), right = b90[0] > HOLES.am[0] / 2;
  const ys = [b90[1], bV[1]], zs = [b90[2], bV[2]];
  const lo = [Math.min(...zs) - OI.marginMM, Math.min(...ys) - OI.marginMM], hi = [Math.max(...zs) + OI.marginMM, Math.max(...ys) + OI.marginMM];
  const size = [r5(hi[0] - lo[0]), r5(hi[1] - lo[1])];
  const c = [clampIn(r0((lo[0] + hi[0]) / 2), size[0] / 2, zB, 0), clampIn(r0((lo[1] + hi[1]) / 2), size[1] / 2, yB, yT)];
  win[key === 'm' ? 'med' : 'lat'] = { name: `${right ? 'Right' : 'Left'} wall at the ${label} joint line (${label} meniscus body)`, wall: right ? 'right' : 'left',
    c: [right ? xR : xL, c[1], c[0]], u: [0, 0, 1], v: [0, 1, 0], n: [right ? -1 : 1, 0, 0], size,
    body90: b90.map(r0), bodyValgus: bV.map(r0) };
}
// corners (box frame, mm): c ± u·w/2 ± v·h/2, in order (-,-) (+,-) (+,+) (-,+)
for (const w of Object.values(win)) {
  const [a, b] = w.size;
  w.corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sv]) => w.c.map((x, k) => r0(x + su * w.u[k] * a / 2 + sv * w.v[k] * b / 2)));
}
for (const [id, w] of Object.entries(win)) console.log(`${id}: ${w.name}: ${w.size[0]} x ${w.size[1]} mm, centre ${w.c.join(', ')} mm (box)`);
const line = `export const OI_WINDOWS_MM = ${JSON.stringify(Object.fromEntries(Object.entries(win).map(([id, w]) => [id, { wall: w.wall, corners: w.corners, n: w.n }])))};`;
console.log('\nPaste into js/outsidemath.js:\n' + line + '\n');

// ---------- 2. the PDF (1:1) ----------
const pages = [], F0 = v => String(Math.abs(Math.round(v)));
{
  const p = new Page(); pages.push(p);
  p.gray(0).text(15, 22, 'knee-tears: outside-in WINDOWS for the small box (template, 1:1)', 5.5, true);
  const L = [
    'Four windows let the left rod (the "OI needle") go through a wall of the box like a spinal needle through skin.',
    'Each window = a rectangle CUT OUT of the wall + a foam block glued behind it (inside the box, 2-3 cm thick)',
    '+ thin rubber stretched over it (outside: glove rubber, balloon or exercise band).',
    '',
    'Windows:',
    ...Object.values(win).map(w => `- ${w.name}: ${w.size[0]} x ${w.size[1]} mm (page ${w.wall === 'front' ? 2 : w.wall === 'right' ? 3 : 4}).`),
    '',
    'Where they fit (as the app places the knee):',
    '- Front windows: knee at 90 deg (the knee faces the front wall). Needle in ~15 mm outside the anterior horn.',
    '- Side windows: knee at 90 deg and at Valgus (25 deg). They match the virtual skin only in those positions:',
    '  in full extension the joint lies at the front wall (the leg comes out of it) and figure-of-4 lays the knee',
    '  on its side, so there the windows are not over the joint.',
    '',
    'How to make them:',
    '1. Print at 100 % ("Actual size"). Check the 50 mm ruler on each page.',
    '2. Lay each page on the OUTSIDE of its wall (the holes / edges must match), mark the window corners, cut it out.',
    `3. Foam: a block ${OI.foamMM} mm bigger than the window on every side, 20-30 mm thick, glued on the INSIDE over the opening.`,
    `4. Rubber: a sheet ${OI.rubberMM} mm bigger than the window on every side, stretched and taped / glued on the OUTSIDE.`,
    '5. In the app (Outside-in page): "Window ..." buttons, then touch its 4 corners with the scope tip (right trigger),',
    '   like the wall touches. Without that the app uses the places on this template.',
    '',
    'Made by tools/template/oiwindow.mjs (knee-tears) for the box of docs/box_template.pdf.',
  ];
  L.forEach((s, i) => p.text(15, 34 + i * 6.3, s, 3.2, i === 0 || s.endsWith(':')));
  p.ruler(15, 250);
}
/** A window on a panel: the cut-out rectangle (bold), corner marks, its name and size. P(b) = box point (mm) -> page [x, y]. */
function drawWin(p, w, P) {
  const C = w.corners.map(P);
  p.width(0.6).gray(0).dash(false).poly(C);
  p.width(0.2).gray(0.5); for (let i = 0; i < 4; i++) p.line(C[i][0], C[i][1], C[(i + 2) % 4][0], C[(i + 2) % 4][1]);
  const m = P(w.c);
  p.gray(0).text(m[0] - 13, m[1] - 3, 'CUT OUT', 3.4, true).text(m[0] - 13, m[1] + 2.5, `${w.size[0]} x ${w.size[1]} mm`, 3);
  p.width(0.15).gray(0.6).dash(true);
  p.rect(Math.min(...C.map(q => q[0])) - OI.foamMM, Math.min(...C.map(q => q[1])) - OI.foamMM, w.size[0] + 2 * OI.foamMM, w.size[1] + 2 * OI.foamMM).dash(false);
}
// page 2: front wall (holes + 2 windows), seen from in front
{
  const p = new Page(); pages.push(p);
  const x0 = (A4[0] - W) / 2, y0 = 30, P = b => [x0 + (b[0] - xL), y0 + (yT - b[1])];
  p.gray(0).text(15, 15, `FRONT WALL from outside: ${W} x ${H} mm. Cut out the 2 windows (bold). Dashed = foam block (inside).`, 3.6, true);
  p.width(0.35).gray(0).rect(x0, y0, W, H);
  for (const [id, h] of Object.entries(HOLES)) { const q = P(h); hole(p, q[0], q[1], id.toUpperCase()); }
  for (const id of ['fal', 'fam']) {
    const w = win[id]; drawWin(p, w, P);
    const C = w.corners.map(P), lo = [Math.min(...C.map(q => q[0])), Math.max(...C.map(q => q[1]))];
    p.gray(0).text(lo[0], lo[1] + 5, id === 'fal' ? 'Beside AL (lateral horn)' : 'Beside AM (medial horn)', 2.8, true);
    const ex = w.corners[0][0], ey = w.corners[0][1];
    p.text(lo[0], lo[1] + 9, `edge ${F0(ex)} mm ${ex < 0 ? 'left' : 'right'} of AL, ${F0(ey)} mm ${ey < 0 ? 'below' : 'above'} AL`, 2.6);
  }
  p.text(x0 + 2, y0 + H + 6, 'Your LEFT', 3).text(x0 + W - 17, y0 + H + 6, 'Your RIGHT', 3);
  p.ruler(15, 272);
}
// pages 3 + 4: right and left walls (seen from outside, as in docs/box_template.pdf)
for (const right of [true, false]) {
  const p = new Page(); pages.push(p);
  const x0 = (A4[0] - D) / 2, y0 = 30, P = b => [right ? x0 - b[2] : x0 + D + b[2], y0 + (yT - b[1])];
  const w = win[right ? 'med' : 'lat'];
  p.gray(0).text(15, 15, `${right ? 'RIGHT' : 'LEFT'} WALL from outside: ${D} x ${H} mm. Cut out the window (bold).`, 4, true);
  p.width(0.35).gray(0).rect(x0, y0, D, H);
  p.text(right ? x0 + 2 : x0 + D - 15, y0 + 16, 'FRONT', 3.2, true).text(right ? x0 + D - 13 : x0 + 2, y0 + 16, 'BACK', 3.2, true);
  p.text(x0 + 2, y0 + 5, 'TOP edge', 2.8).text(x0 + 2, y0 + H - 2, 'FLOOR edge', 2.8);
  drawWin(p, w, P);
  const fr = Math.min(...w.corners.map(q => -q[2])), top = Math.min(...w.corners.map(q => yT - q[1]));
  p.gray(0).text(15, y0 + H + 8, `${w.name}.`, 3, true)
    .text(15, y0 + H + 13, `Window edge ${F0(fr)} mm from the FRONT edge and ${F0(top)} mm from the TOP edge. AL hole height = ${F0(yT)} mm below the top.`, 2.8);
  p.ruler(15, 272);
}
fs.writeFileSync(OUT, pdfOf(pages));
fs.writeFileSync(path.join(ROOT, 'docs/oiwindow.json'), JSON.stringify({ date: new Date().toISOString().slice(0, 10), box: 'docs/box_template.json', ...OI, windows: win }, null, 1));
console.log(`wrote ${path.relative(ROOT, OUT)} (${pages.length} pages) and docs/oiwindow.json`);
