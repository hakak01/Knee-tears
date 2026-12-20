// knee-tears repair R2 / R5: tiny 1:1 PDF writer for the box templates (A4, mm; no libraries). Moved here from
// tools/template/box.mjs (repair R5) so tools/template/oiwindow.mjs can use it too. Output unchanged.
export const TAB_MM = 15;
export const PT = 72 / 25.4, A4 = [210, 297];
export class Page {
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
export function tab(pg, a, b, out, len = TAB_MM) {
  const d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...d), u = [d[0] / L, d[1] / L], c = Math.min(len, L / 4);
  const p = (q, s, t) => [q[0] + u[0] * s + out[0] * t, q[1] + u[1] * s + out[1] * t];
  pg.width(0.3).gray(0).dash(false).poly([a, p(a, c, len), p(b, -c, len), b], false);
  pg.width(0.3).gray(0.35).dash(true).line(a[0], a[1], b[0], b[1]).dash(false);
  const m = p(a, L / 2, len / 2);
  pg.gray(0.35).text(m[0] - 7, m[1] + 1, 'glue tab', 2.6);
}
export function hole(pg, x, y, name) {
  pg.width(0.25).gray(0).line(x - 9, y, x + 9, y).line(x, y - 9, x, y + 9);
  pg.width(0.15).gray(0.45).dash(true); for (const d of [6, 8, 10, 12]) pg.circle(x, y, d / 2); pg.dash(false);
  pg.gray(0).text(x + 7.5, y - 7.5, name, 4, true);
}
/** The PDF file (a string) of these pages. */
export function pdfOf(pages) {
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
  return pdf;
}
