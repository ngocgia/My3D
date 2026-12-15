// Đường bao chữ dùng để đùn khối: giữ nguyên đoạn thẳng và đường cong bậc hai của phông, không lấy mẫu.
import { glyphs } from './vietnameseFont.ts';
import type { Point } from './profiles.ts';

export type Segment = { to: Point; via?: Point };
export type Contour = { start: Point; segments: Segment[] };
// Mỗi vùng gồm một biên ngoài và các lỗ nằm bên trong, ví dụ chữ o có một lỗ.
export type TextRegion = { outer: Contour; holes: Contour[] };
export const MAX_TEXT = 60;
const LINE_HEIGHT = 1500, CAP = capHeight();

function capHeight() { return Math.max(...parse(glyphs.H[1]).flatMap(flat).map(p => p[1])); }
function parse(outline: string): Contour[] {
  const t = outline.split(' '), out: Contour[] = [];
  for (let i = 0; i < t.length;) {
    const op = t[i++], n = () => Number(t[i++]);
    if (op === 'm') out.push({ start: [n(), n()], segments: [] });
    else if (op === 'l') out[out.length - 1].segments.push({ to: [n(), n()] });
    else if (op === 'q') { const to: Point = [n(), n()]; out[out.length - 1].segments.push({ to, via: [n(), n()] }); }
  }
  return out.filter(c => c.segments.length > 1);
}
// Các đỉnh lấy mẫu, chỉ dùng để xét vùng nào nằm trong vùng nào và chiều quay.
function flat(c: Contour): Point[] {
  const out: Point[] = []; let a = c.start;
  for (const { to, via } of c.segments) {
    if (via) for (const t of [.25, .5, .75]) { const s = 1 - t; out.push([s * s * a[0] + 2 * s * t * via[0] + t * t * to[0], s * s * a[1] + 2 * s * t * via[1] + t * t * to[1]]); }
    out.push(to); a = to;
  }
  return out;
}
const area = (p: Point[]) => p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0) / 2;
const inside = ([x, y]: Point, p: Point[]) => p.reduce((r, [a, b], i) => { const [c, d] = p[(i + 1) % p.length]; return (b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a ? !r : r; }, false);

// size là chiều cao chữ in hoa (mm); at là góc trái của đường chân dòng đầu.
export function textRegions(text: string, size: number, at: Point = [0, 0]): TextRegion[] {
  const value = text.normalize('NFC');
  if (!value.trim() || [...value].length > MAX_TEXT) throw Error('Hãy nhập từ 1 đến ' + MAX_TEXT + ' ký tự.');
  if (!Number.isFinite(size) || size <= 0 || size > 10000) throw Error('Chiều cao chữ phải lớn hơn 0.');
  const missing = [...value].find(c => c !== '\n' && !glyphs[c]);
  if (missing) throw Error('Phông chữ chưa có ký tự "' + missing + '".');
  const k = size / CAP, out: TextRegion[] = [];
  let x = 0, y = 0;
  for (const c of value) {
    if (c === '\n') { x = 0; y -= LINE_HEIGHT; continue; }
    const [advance, outline] = glyphs[c], move = ([u, v]: Point): Point => [at[0] + (x + u) * k, at[1] + (y + v) * k];
    const list = parse(outline).map(contour => { const pts = flat(contour); return { contour, pts, area: area(pts) }; });
    // Biên ngoài của phông quay cùng chiều với biên có diện tích lớn nhất, lỗ quay ngược lại.
    const sign = Math.sign(list.reduce((m, v) => Math.abs(v.area) > Math.abs(m) ? v.area : m, 0));
    const place = (v: Contour): Contour => ({ start: move(v.start), segments: v.segments.map(s => ({ to: move(s.to), ...(s.via ? { via: move(s.via) } : {}) })) });
    const outers = list.filter(v => Math.sign(v.area) === sign).map(v => ({ ...v, holes: [] as Contour[] }));
    for (const hole of list.filter(v => Math.sign(v.area) === -sign)) {
      const host = outers.filter(o => inside(hole.pts[0], o.pts)).sort((a, b) => Math.abs(a.area) - Math.abs(b.area))[0];
      host?.holes.push(place(hole.contour));
    }
    out.push(...outers.map(o => ({ outer: place(o.contour), holes: o.holes })));
    x += advance;
  }
  if (!out.length) throw Error('Nội dung chữ không có nét nào để dựng.');
  return out;
}
// Đường bao lấy mẫu của một vùng, dùng để xét hộp bao và đo kích thước.
export const regionOutline = (r: TextRegion): Point[] => flat(r.outer);
// Phông có đủ ký tự này không, và bề rộng một dòng chữ theo chiều cao chữ in hoa.
export const hasGlyph = (c: string) => !!glyphs[c];
export const textWidth = (text: string, size: number) => [...text.normalize('NFC')].reduce((n, c) => n + (glyphs[c]?.[0] ?? 0), 0) * size / CAP;
