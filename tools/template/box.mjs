// knee-tears repair R2: the SMALLER BOX and its 1:1 printable template (SPEC "R2 Skin and the smaller box").
// Run (needs `npm install` in tools/parts): node tools/template/box.mjs  ->  docs/box_template.pdf (+ the numbers printed).
// The box: the smallest box that holds, in all 5 knee positions placed as the app places them (tools/template/boxfit.mjs),
// every point of the joint cavity an instrument tip can reach (a straight line from the AL or AM portal clear of bone,
// cartilage and menisci: the app stops the drawn scope / probe on them) with SPARE_MM to spare on every side, and the side
// walls no closer to the knee's skin (at 90° and in extension) than that. Holes as now: AL, AM 49 mm to its right, LOW 49 mm
// straight below AL (front wall), same hole size. Nothing in the app changes: calibrate the new box once (Box page).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { fitAll, ext } from './boxfit.mjs';
import { Page, A4, tab, hole, pdfOf, TAB_MM } from './pdf.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/box_template.pdf');
const SPARE_MM = 10, AL_AM_MM = 49, LOW_MM = 49;
const HOLES = { al: [0, 0, 0], am: [AL_AM_MM, 0, 0], low: [0, -LOW_MM, 0] };

// ---------- 1. the box from the knee ----------
const { out } = await fitAll(HOLES);
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], why = { lo: [], hi: [] };
const take = (pts, tag, axes = [0, 1, 2]) => { const e = ext(pts); for (const k of axes) {
  if (e.lo[k] < lo[k]) { lo[k] = e.lo[k]; why.lo[k] = tag; } if (e.hi[k] > hi[k]) { hi[k] = e.hi[k]; why.hi[k] = tag; } } };
for (const o of Object.values(out)) {
  const inBox = o.reachable.filter(p => p[2] <= 0).map(p => [p[0] - SPARE_MM, p[1] - SPARE_MM, p[2] - SPARE_MM]);
  take(inBox, `${o.name}: reachable cavity + ${SPARE_MM} mm`);
  take(o.reachable.filter(p => p[2] <= 0).map(p => [p[0] + SPARE_MM, p[1] + SPARE_MM, p[2]]), `${o.name}: reachable cavity + ${SPARE_MM} mm`, [0, 1]);
}
// side walls: not inside the skin near the joint at 90° and in extension (the skin within 40 mm of the joint line, in the box)
for (const id of ['flex90', 'ext']) {
  const o = out[id], near = o.skin.filter(p => p[2] <= 0 && p[1] >= lo[1] && p[1] <= hi[1] && Math.abs(p[1] - 0) < 60);
  take(near, `${o.name}: skin`, [0]);
}
const xL = Math.floor(lo[0]), xR = Math.ceil(hi[0]), yB = Math.floor(lo[1]), yT = Math.ceil(hi[1]), zB = Math.floor(lo[2]);
const W = xR - xL, H = yT - yB, D = -zB;
const box = { insideMM: { width: W, height: H, depth: D }, alFromLeftMM: -xL, alFromTopMM: yT, lowFromFloorMM: -LOW_MM - yB,
  amFromRightMM: xR - AL_AM_MM, setBy: { left: why.lo[0], right: why.hi[0], floor: why.lo[1], top: why.hi[1], back: why.lo[2] } };
console.log(`inside: ${W} wide × ${H} high × ${D} deep mm`);
console.log(`AL hole ${-xL} mm from the left wall, ${yT} mm below the top; AM ${xR - AL_AM_MM} mm from the right wall; LOW ${box.lowFromFloorMM} mm above the floor`);
for (const [k, v] of Object.entries(box.setBy)) console.log(`  ${k} wall set by ${v}`);
for (const o of Object.values(out)) {
  const r = ext(o.reachable.filter(p => p[2] <= 0));
  console.log(`  ${o.name.padEnd(12)} spare: left ${(r.lo[0] - xL).toFixed(0)}, right ${(xR - r.hi[0]).toFixed(0)}, floor ${(r.lo[1] - yB).toFixed(0)}, top ${(yT - r.hi[1]).toFixed(0)}, back ${(r.lo[2] - zB).toFixed(0)} mm`);
}

// ---------- 2. the PDF (A4, 1:1, drawn by hand: no libraries; tools/template/pdf.mjs) ----------
const pages = [];
const F = v => String(v);
// page 1: what to build
{
  const p = new Page(); pages.push(p);
  p.gray(0).text(15, 22, 'knee-tears: the smaller box (template, 1:1)', 6, true);
  const L = [
    `Inside size: ${W} mm wide x ${H} mm high x ${D} mm deep.`,
    `Holes (front wall, same size as the holes of your present box): AL; AM ${AL_AM_MM} mm to the right of AL; LOW ${LOW_MM} mm straight below AL.`,
    `AL is ${-xL} mm from the left wall and ${yT} mm below the top; AM is ${xR - AL_AM_MM} mm from the right wall; LOW is ${box.lowFromFloorMM} mm above the floor.`,
    '',
    'Why this size: in all 5 knee positions (flexion 90, extension, valgus, figure-of-4, PM horn), placed exactly as the app',
    `places them, every point of the joint cavity that a scope or probe tip can reach (a straight line from the AL or AM`,
    `portal that does not pass through bone, cartilage or a meniscus) has at least ${SPARE_MM} mm to the nearest wall.`,
    `Walls set by: left = ${box.setBy.left}; right = ${box.setBy.right};`,
    `top = ${box.setBy.top}; floor = ${box.setBy.floor}; back = ${box.setBy.back}.`,
    '',
    'How to make it:',
    '1. Print every page at 100 % ("Actual size", no "fit to page"). Check each 50 mm ruler with a real ruler.',
    '2. Glue the pages onto stiff card or foam board. Cut along the SOLID lines. Fold along the DASHED lines.',
    '3. Cut the 3 holes: same size as the holes in your present box (guide circles 6 / 8 / 10 / 12 mm; centre = cross).',
    '4. Side walls go between the front and the back wall: their tabs glue on the INSIDE of the front, back and floor.',
    '5. Floor tabs glue on the inside of the front and back walls. The lid is optional (leave it off to see inside).',
    '6. The printed side of every panel faces OUT. The front wall is drawn as you see it standing in front of the box.',
    '7. In the app: Box page > Calibrate box (AL, AM, LOW, then the 2 wall touches). Nothing else changes.',
    '',
    `Pages: 2 front wall (3 holes), 3 back wall, 4 left wall, 5 right wall, 6 floor, 7 lid (optional).`,
    'Made by tools/template/box.mjs (knee-tears) from the Open Knee(s) oks008 knee (CC BY 4.0).',
  ];
  L.forEach((s, i) => p.text(15, 36 + i * 6.5, s, 3.3, i === 0 || s.endsWith(':')));
  p.ruler(15, 250);
}
// page 2 + 3: front (holes) and back walls
for (const front of [true, false]) {
  const p = new Page(); pages.push(p);
  const x0 = (A4[0] - W) / 2, y0 = 30;
  p.gray(0).text(15, 15, front ? `FRONT WALL (you stand here): ${W} x ${H} mm, holes AL, AM, LOW` : `BACK WALL: ${W} x ${H} mm (no holes)`, 4.5, true);
  p.width(0.35).gray(0).rect(x0, y0, W, H);
  p.text(x0 + 2, y0 + 5, 'TOP edge', 2.8).text(x0 + 2, y0 + H - 2, 'FLOOR edge', 2.8);
  if (front) {
    const al = [x0 - xL, y0 + yT];
    hole(p, al[0], al[1], 'AL (scope)'); hole(p, al[0] + AL_AM_MM, al[1], 'AM (probe)'); hole(p, al[0], al[1] + LOW_MM, 'LOW');
    p.width(0.15).gray(0.3).dash(true).line(x0, al[1], al[0] - 10, al[1]).line(al[0], y0, al[0], al[1] - 10).dash(false);
    p.text(x0 + 2, al[1] - 1.5, `${-xL} mm`, 2.8).text(al[0] + 1.5, y0 + 8, `${yT} mm`, 2.8);
    p.text(al[0] + 12, al[1] + 5, `${AL_AM_MM} mm`, 2.8).text(al[0] + 2, al[1] + LOW_MM / 2 + 4, `${LOW_MM} mm`, 2.8);
    p.text(x0 + 2, y0 + H + 6, 'Your LEFT', 3).text(x0 + W - 17, y0 + H + 6, 'Your RIGHT', 3);
  }
  p.ruler(15, 272);
}
// pages 4 + 5: left and right walls (one each), tabs on the front, back and floor edges
for (const left of [true, false]) {
  const p = new Page(); pages.push(p);
  const x0 = (A4[0] - D) / 2, y0 = 30;
  p.gray(0).text(15, 15, `${left ? 'LEFT' : 'RIGHT'} WALL: ${D} x ${H} mm. Tabs glue inside the front wall, back wall and floor.`, 4, true);
  // seen from outside: the front edge is on your right for the LEFT wall, on your left for the RIGHT wall
  tab(p, [x0, y0], [x0, y0 + H], [-1, 0]); tab(p, [x0 + D, y0], [x0 + D, y0 + H], [1, 0]); tab(p, [x0, y0 + H], [x0 + D, y0 + H], [0, 1]);
  p.width(0.35).gray(0).dash(false).rect(x0, y0, D, H);
  const fr = left ? x0 + D : x0, bk = left ? x0 : x0 + D;
  p.gray(0).text(x0 + D / 2 - 12, y0 + 14, `${left ? 'LEFT' : 'RIGHT'} wall`, 4.5, true).text(x0 + D / 2 - 15, y0 + 20, '(printed side out)', 3);
  p.text(fr + (left ? -15 : 2), y0 + H / 2, 'FRONT', 3.2, true).text(bk + (left ? 2 : -13), y0 + H / 2, 'BACK', 3.2, true);
  p.text(x0 + 2, y0 + 5, 'TOP edge', 2.8).text(x0 + 2, y0 + H - 2, 'FLOOR edge', 2.8);
  p.ruler(15, 272);
}
// pages 6 + 7: floor and lid (one each), tabs on the front and back edges
for (const floor of [true, false]) {
  const p = new Page(); pages.push(p);
  const x0 = (A4[0] - W) / 2, y0 = 30 + TAB_MM;
  p.gray(0).text(15, 15, floor ? `FLOOR: ${W} x ${D} mm. Tabs glue inside the front and back walls.` : `LID (optional): ${W} x ${D} mm. Leave it off to see inside.`, 4, true);
  tab(p, [x0, y0], [x0 + W, y0], [0, -1]); tab(p, [x0, y0 + D], [x0 + W, y0 + D], [0, 1]);
  p.width(0.35).gray(0).dash(false).rect(x0, y0, W, D);
  p.gray(0).text(x0 + W / 2 - 10, y0 + D / 2, floor ? 'FLOOR' : 'LID', 5, true).text(x0 + 2, y0 + 5, 'BACK edge', 2.8).text(x0 + 2, y0 + D - 2, 'FRONT edge (the wall with the holes)', 2.8);
  p.ruler(15, 272);
}
const pdf = pdfOf(pages);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, pdf);
fs.writeFileSync(path.join(ROOT, 'docs/box_template.json'), JSON.stringify({ date: new Date().toISOString().slice(0, 10), spareMM: SPARE_MM, holesMM: HOLES, ...box }, null, 1));
console.log(`wrote ${path.relative(ROOT, OUT)} (${pages.length} pages, ${(pdf.length / 1024).toFixed(0)} kB) and docs/box_template.json`);
