// Các mặt cắt trung gian khi nối tầng có dẫn hướng. Biên dạng được chuyển dần giữa các tầng đã lưu,
// sau đó đặt dọc đường tâm hoặc co giãn theo phương X để mép bám đường dẫn phụ. Nhân dựng hình nối
// các mặt cắt này thành mặt trơn, nên kết quả bám đường dẫn trong dung sai, không phải tuyệt đối.
import type { Point, Profile } from './profiles.ts';

export type Rail = { path: Point[]; curve?: 'arc' | 'spline' };
export type Shape = { oval: { cx: number; cy: number; rx: number; ry: number } } | { ring: Point[] };
export const STATIONS = 24;
const RESAMPLE = 32;

const centre = (p: Profile): Point => [p.centroid.x, p.centroid.y];
const ringOf = (p: Profile): Point[] => p.oval
  ? Array.from({ length: 128 }, (_, i) => [p.centroid.x + p.oval!.rx * Math.cos(i * Math.PI / 64), p.centroid.y + p.oval!.ry * Math.sin(i * Math.PI / 64)])
  : p.outer.map(({ x, y }): Point => [x, y]);
// Chia đều chu vi thành số điểm cố định, bắt đầu tại chỗ tia +X từ trọng tâm cắt biên.
function resample(ring: Point[], [cx, cy]: Point): Point[] {
  let start = 0, shift = 0, best = -Infinity;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    if ((a[1] <= cy) === (b[1] <= cy)) return;
    const t = (cy - a[1]) / (b[1] - a[1]), x = a[0] + (b[0] - a[0]) * t;
    if (x > cx && x > best) { best = x; start = i; shift = t; }
  });
  const a = ring[start], b = ring[(start + 1) % ring.length], first: Point = [a[0] + (b[0] - a[0]) * shift, a[1] + (b[1] - a[1]) * shift];
  const loop = [first, ...ring.slice(start + 1), ...ring.slice(0, start + 1), first];
  const sums = [0]; for (let i = 1; i < loop.length; i++) sums.push(sums[i - 1] + Math.hypot(loop[i][0] - loop[i - 1][0], loop[i][1] - loop[i - 1][1]));
  return Array.from({ length: RESAMPLE }, (_, k) => {
    const want = sums[sums.length - 1] * k / RESAMPLE; let i = 1; while (i < sums.length - 1 && sums[i] < want) i++;
    const t = (want - sums[i - 1]) / Math.max(sums[i] - sums[i - 1], 1e-12);
    return [loop[i - 1][0] + (loop[i][0] - loop[i - 1][0]) * t, loop[i - 1][1] + (loop[i][1] - loop[i - 1][1]) * t];
  });
}
// Đưa mọi tầng về cùng cách biểu diễn: cùng là elip, cùng số đỉnh, hoặc lấy mẫu lại.
export function matchSections(list: Profile[]): Shape[] {
  if (list.every(p => p.oval)) return list.map(p => ({ oval: { cx: p.centroid.x, cy: p.centroid.y, ...p.oval! } }));
  const n = list[0].outer.length;
  if (list.some(p => p.oval || p.outer.length !== n)) return list.map(p => ({ ring: resample(ringOf(p), centre(p)) }));
  let last = ringOf(list[0]), lastC = centre(list[0]);
  return list.map((p, k) => {
    const ring = ringOf(p), c = centre(p);
    if (k) {
      // Xoay thứ tự đỉnh để mỗi đỉnh nối với đỉnh gần nhất về hướng ở tầng trước, tránh khối bị xoắn.
      const cost = (s: number) => ring.reduce((m, _, i) => { const q = ring[(i + s) % n]; return m + (q[0] - c[0] - last[i][0] + lastC[0]) ** 2 + (q[1] - c[1] - last[i][1] + lastC[1]) ** 2; }, 0);
      const costs = ring.map((_, i) => cost(i)), s = costs.indexOf(Math.min(...costs));
      last = ring.map((_, i) => ring[(i + s) % n]);
    }
    lastC = c;
    return { ring: last };
  });
}
// Nội suy bậc ba qua các tầng (hai tầng thì tuyến tính). at là vị trí tăng dần của từng tầng.
export function blend(shapes: Shape[], at: number[], s: number): Shape {
  let i = 0; while (i < at.length - 2 && s > at[i + 1]) i++;
  const h = at[i + 1] - at[i], t = Math.min(1, Math.max(0, (s - at[i]) / h));
  const mix = (get: (q: Shape) => number) => {
    const v = shapes.map(get), slope = (k: number) => k === 0 ? (v[1] - v[0]) / (at[1] - at[0]) : k === v.length - 1 ? (v[k] - v[k - 1]) / (at[k] - at[k - 1]) : (v[k + 1] - v[k - 1]) / (at[k + 1] - at[k - 1]);
    const a = v[i], b = v[i + 1], p = slope(i) * h, q = slope(i + 1) * h;
    return (2 * t ** 3 - 3 * t ** 2 + 1) * a + (t ** 3 - 2 * t ** 2 + t) * p + (3 * t ** 2 - 2 * t ** 3) * b + (t ** 3 - t ** 2) * q;
  };
  const first = shapes[0];
  if ('oval' in first) { const pick = (k: 'cx' | 'cy' | 'rx' | 'ry') => mix(q => (q as { oval: Record<typeof k, number> }).oval[k]); return { oval: { cx: pick('cx'), cy: pick('cy'), rx: pick('rx'), ry: pick('ry') } }; }
  return { ring: first.ring.map((_, j) => [0, 1].map(d => mix(q => (q as { ring: Point[] }).ring[j][d])) as Point) };
}
export const extentX = (s: Shape): Point => 'oval' in s ? [s.oval.cx - s.oval.rx, s.oval.cx + s.oval.rx] : [Math.min(...s.ring.map(p => p[0])), Math.max(...s.ring.map(p => p[0]))];
export function stretchX(s: Shape, lo: number, hi: number): Shape {
  const [a, b] = extentX(s), k = (hi - lo) / (b - a), f = (x: number) => lo + (x - a) * k;
  return 'oval' in s ? { oval: { ...s.oval, cx: f(s.oval.cx), rx: s.oval.rx * k } } : { ring: s.ring.map(([x, y]): Point => [f(x), y]) };
}
export function toProfile(s: Shape, id: string): Profile {
  if ('oval' in s) return { id, outer: [], holes: [], sourceEntityIds: [], centroid: { x: s.oval.cx, y: s.oval.cy }, areaMm2: Math.PI * s.oval.rx * s.oval.ry, oval: { rx: s.oval.rx, ry: s.oval.ry } };
  return { id, outer: s.ring.map(([x, y]) => ({ x, y })), holes: [], sourceEntityIds: [], centroid: { x: 0, y: 0 }, areaMm2: 0 };
}
// Đường dẫn phụ là các điểm (X, Z) lấy mẫu dày; trả về hàm X theo cao độ.
export function guideAt(points: Point[], from: number, to: number): (z: number) => number {
  const list = points[0][1] <= points[points.length - 1][1] ? points : [...points].reverse();
  if (list.some((p, i) => i > 0 && p[1] <= list[i - 1][1])) throw Error('Đường dẫn phụ phải đi lên liên tục theo Z, không được vòng ngược.');
  if (list[0][1] > from + 0.01 || list[list.length - 1][1] < to - 0.01) throw Error('Đường dẫn phụ phải chạy suốt từ tầng đầu đến tầng cuối (Z từ ' + +from.toFixed(2) + ' đến ' + +to.toFixed(2) + ' mm).');
  return z => {
    let i = 1; while (i < list.length - 1 && list[i][1] < z) i++;
    const [a, b] = [list[i - 1], list[i]], t = Math.min(1, Math.max(0, (z - a[1]) / (b[1] - a[1])));
    return a[0] + (b[0] - a[0]) * t;
  };
}
// Áp các đường dẫn phụ lên mặt cắt ở cao độ z. Một đường: giữ mép đối diện; hai đường: giữ cả hai mép.
export function fitGuides(shapes: Shape[], at: number[], guides: ((z: number) => number)[]): (z: number) => Shape {
  const side = guides.map(g => { const [lo, hi] = extentX(shapes[0]), x = g(at[0]); return Math.abs(x - lo) < Math.abs(x - hi) ? 0 : 1; });
  if (guides.length > 2 || (guides.length === 2 && side[0] === side[1])) throw Error('Chỉ dùng tối đa hai đường dẫn phụ, mỗi đường cho một mép của mặt cắt.');
  shapes.forEach((s, k) => guides.forEach((g, j) => {
    const edge = extentX(s)[side[j]], x = g(at[k]);
    if (Math.abs(edge - x) > 0.1) throw Error('Đường dẫn phụ phải chạm mép mặt cắt: ở tầng ' + (k + 1) + ', mép có X = ' + +edge.toFixed(2) + ' nhưng đường dẫn có X = ' + +x.toFixed(2) + ' mm.');
  }));
  return z => {
    const s = blend(shapes, at, z), ends = extentX(s);
    guides.forEach((g, j) => { ends[side[j]] = g(z); });
    if (ends[1] - ends[0] < 1e-3) throw Error('Đường dẫn phụ cắt qua mép đối diện của mặt cắt.');
    return stretchX(s, ends[0], ends[1]);
  };
}
