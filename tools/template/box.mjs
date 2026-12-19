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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/box_template.pdf');
const SPARE_MM = 10, TAB_MM = 15, AL_AM_MM = 49, LOW_MM = 49;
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

// ---------- 2. the PDF (A4, 1:1, drawn by hand: no libraries) ----------
const PT = 72 / 25.4, A4 = [210, 297];
class Page {
  constructor(land = false) { this.w = land ? A4[1] : A4[0]; this.h = land ? A4[0] : A4[1]; this.s = []; }
  X(x) { return (x * PT).toFixed(2); }
  Y(y) { return ((this.h - y) * PT).toFixed(2); }
  width(mm) { this.s.push(`${(mm * PT).toFixed(2)} w`); return this; }
  dash(on) { this.s.push(on ? '[4 2.5] 0 d' : '[] 0 d'); return this; }
  gray(g) { this.s.push(`${g} G ${g} g`); return this; }
  line(x1, y1, x2, y2) { this.s.push(`${this.X(x1)} ${this.Y(y1)} m ${this.X(x2)} ${this.Y(y2)} l S`); return this; }
  poly(P, close = true) { this.s.push(P.map(([x, y], i) => `${this.X(x)} ${this.Y(y)} ${i ? 'l' : 'm'}`).join(' ') + (close ? ' h S' : ' S')); return this; }
  rect(x, y, w, h) { return this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]); }
  circle(cx, cy, r) {
    const k = 0.5523 * r, p = (x, y) => `${this.X(x)} ${this.Y(y)}`;
    this.s.push(`${p(cx + r, cy)} m ${p(cx + r, cy - k)} ${p(cx + k, cy - r)} ${p(cx, cy - r)} c ${p(cx - k, cy - r)} ${p(cx - r, cy - k)} ${p(cx - r, cy)} c ` +
      `${p(cx - r, cy + k)} ${p(cx - k, cy + r)} ${p(cx, cy + r)} c ${p(cx + k, cy + r)} ${p(cx + r, cy + k)} ${p(cx + r, cy)} c S`);
    return this;
  }
  text(x, y, str, size = 3.5, bold = false, rot = 0) {
    const t = String(str).replace(/[\\()]/g, c => '\\' + c), f = bold ? 'F2' : 'F1';
    if (rot) { const c = Math.cos(rot * Math.PI / 180), s = Math.sin(rot * Math.PI / 180);
      this.s.push(`BT /${f} ${(size * PT).toFixed(2)} Tf ${c.toFixed(4)} ${s.toFixed(4)} ${(-s).toFixed(4)} ${c.toFixed(4)} ${this.X(x)} ${this.Y(y)} Tm (${t}) Tj ET`); }
    else this.s.push(`BT /${f} ${(size * PT).toFixed(2)} Tf ${this.X(x)} ${this.Y(y)} Td (${t}) Tj ET`);
    return this;
  }
  /** 50 mm check ruler (1 mm ticks) at x, y (left end, top of the ticks). */
  ruler(x, y) {
    this.width(0.2).gray(0);
    this.line(x, y, x + 50, y);
    for (let i = 0; i <= 50; i++) this.line(x + i, y, x + i, y + (i % 10 === 0 ? 4 : i % 5 === 0 ? 3 : 1.8));
    for (let i = 0; i <= 50; i += 10) this.text(x + i - (i ? 1.4 : 0.7), y + 7, String(i), 2.6);
    this.text(x + 54, y + 3.5, 'CHECK: this ruler must measure exactly 50 mm (print at 100 % / Actual size).', 2.8, true);
    return this;
  }
}
/** A glue tab outside one edge of a panel (a, b = the edge's ends, out = unit vector away from the panel). */
function tab(pg, a, b, out, len = TAB_MM) {
  const d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...d), u = [d[0] / L, d[1] / L], c = Math.min(len, L / 4);
  const p = (q, s, t) => [q[0] + u[0] * s + out[0] * t, q[1] + u[1] * s + out[1] * t];
  pg.width(0.3).gray(0).dash(false).poly([a, p(a, c, len), p(b, -c, len), b], false);
  pg.width(0.3).gray(0.35).dash(true).line(a[0], a[1], b[0], b[1]).dash(false);
  const m = p(a, L / 2, len / 2);
  pg.gray(0.35).text(m[0] - 7, m[1] + 1, 'glue tab', 2.6);
}
function hole(pg, x, y, name) {
  pg.width(0.25).gray(0).line(x - 9, y, x + 9, y).line(x, y - 9, x, y + 9);
  pg.width(0.15).gray(0.45).dash(true); for (const d of [6, 8, 10, 12]) pg.circle(x, y, d / 2); pg.dash(false);
  pg.gray(0).text(x + 7.5, y - 7.5, name, 4, true);
}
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
// write
const objs = [];
const add = s => { objs.push(s); return objs.length; };
const cat = add('<< /Type /Catalog /Pages 2 0 R >>'), pagesId = add(''), f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'),
  f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
const kids = [];
for (const pg of pages) {
  const body = pg.s.join('\n'), c = add(`<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`);
  kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${(pg.w * PT).toFixed(2)} ${(pg.h * PT).toFixed(2)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`));
}
objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
let pdf = '%PDF-1.4\n', offs = [];
objs.forEach((o, i) => { offs.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
const xref = Buffer.byteLength(pdf);
pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
pdf += `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, pdf);
fs.writeFileSync(path.join(ROOT, 'docs/box_template.json'), JSON.stringify({ date: new Date().toISOString().slice(0, 10), spareMM: SPARE_MM, holesMM: HOLES, ...box }, null, 1));
console.log(`wrote ${path.relative(ROOT, OUT)} (${pages.length} pages, ${(pdf.length / 1024).toFixed(0)} kB) and docs/box_template.json`);
