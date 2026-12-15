// Đo lường giữa một hoặc hai đối tượng đã chọn: khoảng cách, góc, bán kính, tâm đến tâm.
// Số đo lấy từ dữ liệu hình học của nhân; khoảng cách nhỏ nhất do nhân tính và truyền vào (gap).
// Mọi giá trị lưu theo mm và độ; đổi đơn vị chỉ ảnh hưởng cách hiển thị.
import type { LengthUnit } from './cad/units.ts';
import { LENGTH_UNITS } from './cad/units.ts';
import type { TopologyMesh } from './cad/kernelInterface.ts';
import { readSignature, refProblem, targetSignature, type TopoSig } from './topoRef.ts';

export type V3 = [number, number, number];
export type MeasureKind = 'body' | 'face' | 'edge' | 'vertex';
// count: số đỉnh, cạnh hoặc mặt của khối lúc chọn, để biết chỉ số còn dùng được sau khi dựng lại.
export type MeasureRef = { bodyId: string; kind: MeasureKind; index: number; sig?: TopoSig; count?: number };
export type MeasureItem = { key: string; label: string; unit: 'length' | 'angle' | 'area' | 'volume'; value: number; line?: [V3, V3] };
export type Pin = { id: string; key: string; a: MeasureRef; b?: MeasureRef };
export const MAX_PINS = 32;
export const KIND_LABELS: Record<MeasureKind, string> = { body: 'Khối', face: 'Mặt', edge: 'Cạnh', vertex: 'Điểm' };
type Body = Pick<TopologyMesh, 'bodyId' | 'faces' | 'edges' | 'vertices' | 'boundingBox' | 'volumeMm3' | 'surfaceAreaMm2' | 'positions' | 'indices'>;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
// Góc nhọn (0 đến 90 độ) giữa hai phương không xét chiều.
const acute = (a: V3, b: V3) => Math.atan2(len(cross(a, b)), Math.abs(dot(a, b))) * 180 / Math.PI;
const PARALLEL = 1e-4;

type Shape = { at: V3; dir?: V3; type: 'point' | 'line' | 'circle' | 'plane' | 'cylinder' | 'other'; radius?: number; center?: V3 };
export function faceCenter(b: Body, face: number): V3 {
  const f = b.faces[face], p = b.positions, idx = b.indices;
  let sum: V3 = [0, 0, 0], area = 0;
  for (let t = f.startTriangle; t < f.startTriangle + f.triangleCount; t++) {
    const [i, j, k] = [idx[3 * t], idx[3 * t + 1], idx[3 * t + 2]].map(v => [p[3 * v], p[3 * v + 1], p[3 * v + 2]] as V3);
    const w = len(cross(sub(j, i), sub(k, i))) / 2;
    area += w; sum = add(sum, mul(add(add(i, j), k), w / 3));
  }
  return area > 0 ? mul(sum, 1 / area) : [0, 0, 0];
}
function shapeOf(b: Body, ref: MeasureRef): Shape {
  if (ref.kind === 'vertex') return { type: 'point', at: [...b.vertices[ref.index].position] as V3 };
  if (ref.kind === 'body') return { type: 'other', at: b.boundingBox.min.map((v, i) => (v + b.boundingBox.max[i]) / 2) as V3 };
  if (ref.kind === 'edge') {
    const e = b.edges[ref.index], p = e.points, n = p.length, a: V3 = [p[0], p[1], p[2]], z: V3 = [p[n - 3], p[n - 2], p[n - 1]], m = 3 * Math.floor(n / 6);
    if (e.curveType === 'line') return { type: 'line', at: mul(add(a, z), .5), dir: unit(sub(z, a)) };
    if (e.circle && e.radiusMm) return { type: 'circle', at: [p[m], p[m + 1], p[m + 2]], center: [...e.circle.center], dir: unit([...e.circle.axis]), radius: e.radiusMm };
    return { type: 'other', at: [p[m], p[m + 1], p[m + 2]] };
  }
  const f = b.faces[ref.index], at = faceCenter(b, ref.index);
  if (f.planeFrame) return { type: 'plane', at, dir: unit([...f.planeFrame.normal] as V3) };
  if (f.surfaceType === 'cylinder' && f.axis && f.radiusMm) {
    const dir = unit([...f.axis.direction]), along = dot(sub(at, f.axis.origin), dir);
    return { type: 'cylinder', at, dir, center: add(f.axis.origin, mul(dir, along)), radius: f.radiusMm };
  }
  return { type: 'other', at, ...(f.radiusMm ? { radius: f.radiusMm } : {}) };
}

// Tạo tham chiếu kèm dấu nhận dạng để số đo ghim tìm lại đúng đối tượng sau khi sửa mô hình.
export function measureRef(b: Body, kind: MeasureKind, index: number): MeasureRef {
  if (kind === 'body') return { bodyId: b.bodyId, kind, index: -1 };
  if (kind === 'vertex') return { bodyId: b.bodyId, kind, index, count: b.vertices.length };
  const sig = targetSignature(b as TopologyMesh, kind, index);
  return { bodyId: b.bodyId, kind, index, count: (kind === 'face' ? b.faces : b.edges).length, ...(sig ? { sig } : {}) };
}
// Tìm lại đối tượng trong mô hình hiện tại; trả null khi không chắc chắn, không âm thầm đổi đích.
export function locate(bodies: Body[], ref: MeasureRef): { body: Body; ref: MeasureRef } | null {
  const body = bodies.find(b => b.bodyId === ref.bodyId);
  if (!body) return null;
  if (ref.kind === 'body') return { body, ref };
  if (ref.kind === 'vertex') return body.vertices[ref.index] && (ref.count === undefined || ref.count === body.vertices.length) ? { body, ref } : null;
  if (!(ref.kind === 'face' ? body.faces : body.edges)[ref.index]) return null;
  // Kích thước của chính đối tượng được phép đổi: số đo phải cập nhật theo, chỉ cần đúng loại, hướng và vị trí.
  const sig = ref.sig && (({ measure: _m, ...rest }) => rest)(ref.sig);
  const fits = (s?: TopoSig) => !refProblem(body as TopologyMesh, ref.kind as 'face' | 'edge', ref.index, s);
  if (fits(sig)) return { body, ref };
  // Đổi kích thước khối làm lệch vị trí tương đối của lỗ; số cạnh, số mặt không đổi nghĩa là cấu trúc còn nguyên, chỉ cần khớp loại và hướng.
  const same = ref.count === (ref.kind === 'face' ? body.faces : body.edges).length;
  return same && sig && fits((({ relPos: _p, ...rest }) => rest)(sig)) ? { body, ref } : null;
}

function single(b: Body, ref: MeasureRef): MeasureItem[] {
  if (ref.kind === 'body') return [
    { key: 'volume', label: 'Thể tích', unit: 'volume', value: b.volumeMm3 }, { key: 'area', label: 'Diện tích bề mặt', unit: 'area', value: b.surfaceAreaMm2 },
    ...b.boundingBox.max.map((v, i) => ({ key: 'size' + i, label: 'Kích thước ' + 'XYZ'[i], unit: 'length' as const, value: v - b.boundingBox.min[i] }))];
  const s = shapeOf(b, ref), out: MeasureItem[] = [];
  if (ref.kind === 'vertex') return s.at.map((v, i) => ({ key: 'at' + i, label: 'XYZ'[i], unit: 'length', value: v }));
  if (ref.kind === 'edge') {
    const p = b.edges[ref.index].points, n = p.length;
    out.push({ key: 'length', label: 'Chiều dài', unit: 'length', value: b.edges[ref.index].lengthMm, ...(s.type === 'line' ? { line: [[p[0], p[1], p[2]], [p[n - 3], p[n - 2], p[n - 1]]] as [V3, V3] } : {}) });
  } else out.push({ key: 'area', label: 'Diện tích', unit: 'area', value: b.faces[ref.index].areaMm2 });
  if (s.radius) {
    const c = s.center, r = c && (s.type === 'circle' ? s.at : add(c, mul(radial(s), s.radius)));
    out.push({ key: 'radius', label: 'Bán kính R', unit: 'length', value: s.radius, ...(c && r ? { line: [c, r] as [V3, V3] } : {}) },
      { key: 'diameter', label: 'Đường kính Ø', unit: 'length', value: 2 * s.radius, ...(c && r ? { line: [sub(mul(c, 2), r), r] as [V3, V3] } : {}) });
  }
  return out;
}
// Hướng bán kính bất kỳ vuông góc với trục.
function radial(s: Shape): V3 {
  const d = s.dir!;
  return unit(cross(d, Math.abs(d[0]) < .9 ? [1, 0, 0] : [0, 1, 0]));
}
// Đoạn vuông góc từ điểm p tới đường thẳng.
const footOnLine = (p: V3, at: V3, dir: V3): V3 => add(at, mul(dir, dot(sub(p, at), dir)));

function pair(A: Shape, B: Shape, gap: number): MeasureItem[] {
  const out: MeasureItem[] = [];
  const straight = A.type === 'point' && B.type === 'point';
  out.push({ key: 'gap', label: straight ? 'Khoảng cách' : 'Khoảng cách nhỏ nhất', unit: 'length', value: straight ? len(sub(B.at, A.at)) : gap, ...(straight ? { line: [A.at, B.at] as [V3, V3] } : {}) });
  if (straight) sub(B.at, A.at).forEach((v, i) => out.push({ key: 'delta' + i, label: 'Δ' + 'XYZ'[i], unit: 'length', value: Math.abs(v) }));
  const flat = (s: Shape) => s.type === 'line' || s.type === 'plane';
  if (flat(A) && flat(B)) {
    // Đường thẳng với mặt phẳng: góc với pháp tuyến lấy phần bù tới 90 độ.
    const mixed = A.type !== B.type, deg = mixed ? 90 - acute(A.dir!, B.dir!) : acute(A.dir!, B.dir!);
    out.push({ key: 'angle', label: 'Góc', unit: 'angle', value: deg });
    if (deg > PARALLEL && deg < 90 - PARALLEL) out.push({ key: 'angle2', label: 'Góc bù', unit: 'angle', value: 180 - deg });
    if (deg < PARALLEL) {
      let from = A.at, to: V3;
      if (B.type === 'plane') to = sub(from, mul(B.dir!, dot(sub(from, B.at), B.dir!)));
      else if (A.type === 'plane') { from = B.at; to = sub(from, mul(A.dir!, dot(sub(from, A.at), A.dir!))); }
      else to = footOnLine(from, B.at, B.dir!);
      out.push({ key: 'normal', label: 'Khoảng cách vuông góc', unit: 'length', value: len(sub(to, from)), line: [from, to] });
    }
  }
  if (A.center && B.center) {
    // Hai vòng tròn đo thẳng từ tâm tới tâm; có mặt trụ song song thì đo vuông góc giữa hai trục.
    const axes = (A.type === 'cylinder' || B.type === 'cylinder');
    if (!axes) out.push({ key: 'centers', label: 'Tâm đến tâm', unit: 'length', value: len(sub(B.center, A.center)), line: [A.center, B.center] });
    else if (acute(A.dir!, B.dir!) < PARALLEL) {
      const [p, s] = A.type === 'circle' ? [A.center, B] : [B.center, A], q = footOnLine(p, s.center!, s.dir!);
      out.push({ key: 'centers', label: 'Trục đến trục', unit: 'length', value: len(sub(q, p)), line: [q, p] });
    }
    if (acute(A.dir!, B.dir!) >= PARALLEL) out.push({ key: 'angle', label: 'Góc giữa hai trục', unit: 'angle', value: acute(A.dir!, B.dir!) });
  } else if ((A.center && B.type === 'point') || (B.center && A.type === 'point')) {
    const c = A.center ?? B.center!, p = A.center ? B.at : A.at;
    out.push({ key: 'centers', label: 'Tâm đến điểm', unit: 'length', value: len(sub(p, c)), line: [c, p] });
  }
  return out;
}
// gap: khoảng cách nhỏ nhất do nhân tính, chỉ cần khi có hai đối tượng.
export function measure(bodies: Body[], a: MeasureRef, b?: MeasureRef, gap = NaN): MeasureItem[] {
  const A = locate(bodies, a), B = b && locate(bodies, b);
  if (!A || (b && !B)) throw Error('Đối tượng đo không còn trong mô hình. Hãy chọn lại.');
  return (b && B ? pair(shapeOf(A.body, a), shapeOf(B.body, b), gap) : single(A.body, a)).filter(x => Number.isFinite(x.value));
}
// Vị trí đặt nhãn: giữa đoạn đo, hoặc giữa hai đối tượng khi không có đoạn đo xác định.
export function labelPoint(bodies: Body[], item: MeasureItem, a: MeasureRef, b?: MeasureRef): V3 {
  if (item.line) return mul(add(item.line[0], item.line[1]), .5);
  const A = locate(bodies, a), B = b && locate(bodies, b);
  if (!A) return [0, 0, 0];
  const p = shapeOf(A.body, a).at;
  return B && b ? mul(add(p, shapeOf(B.body, b).at), .5) : p;
}
// Thứ tự ưu tiên khi ghim nhanh một cặp: số đo có ý nghĩa thiết kế trước, khoảng cách nhỏ nhất sau.
export const mainKey = (items: MeasureItem[]) => (['normal', 'centers', 'angle', 'diameter', 'length'].find(k => items.some(i => i.key === k))) ?? items[0]?.key;

// ---- Nhiều khối ----
export type BodySize = { bodyId: string; volumeMm3: number; surfaceAreaMm2: number; boundingBox: { min: number[]; max: number[] } };
export function totals(list: BodySize[]) {
  const min = [0, 1, 2].map(i => Math.min(...list.map(b => b.boundingBox.min[i]))), max = [0, 1, 2].map(i => Math.max(...list.map(b => b.boundingBox.max[i])));
  return { volumeMm3: list.reduce((n, b) => n + b.volumeMm3, 0), surfaceAreaMm2: list.reduce((n, b) => n + b.surfaceAreaMm2, 0), boundingBox: { min, max } };
}

// ---- Hiển thị theo đơn vị ----
const DIGITS: Record<LengthUnit, number> = { mm: 3, cm: 4, m: 6, in: 4, ft: 5 };
export const UNITS: LengthUnit[] = ['mm', 'cm', 'm', 'in', 'ft'];
const plain = (n: number, digits: number) => { const v = Number(n.toFixed(digits)); return (v === 0 ? '0' : v.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 12 })).replace('.', ','); };
// Diện tích và thể tích đổi theo bình phương, lập phương nên giữ theo số chữ số có nghĩa.
const scaled = (n: number) => plain(n, Math.max(0, Math.min(12, (Math.abs(n) >= 1000 ? 3 : 6 - Math.ceil(Math.log10(Math.abs(n) || 1))))));
export const lengthText = (mm: number, u: LengthUnit) => plain(mm / LENGTH_UNITS[u].toMm, DIGITS[u]) + ' ' + u;
export const areaText = (mm2: number, u: LengthUnit) => scaled(mm2 / LENGTH_UNITS[u].toMm ** 2) + ' ' + u + '²';
export const volumeText = (mm3: number, u: LengthUnit) => scaled(mm3 / LENGTH_UNITS[u].toMm ** 3) + ' ' + u + '³';
export function itemText(i: Pick<MeasureItem, 'unit' | 'value'>, u: LengthUnit): string {
  return i.unit === 'angle' ? plain(i.value, 3) + '°' : i.unit === 'area' ? areaText(i.value, u) : i.unit === 'volume' ? volumeText(i.value, u) : lengthText(i.value, u);
}
// Chữ trên nhãn ghim: thêm ký hiệu R, Ø để đọc được mà không cần mở bảng.
export const pinText = (i: MeasureItem, u: LengthUnit) => (i.key === 'radius' ? 'R' : i.key === 'diameter' ? 'Ø' : '') + itemText(i, u);

// Đọc lại từ dự án hoặc tệp: bỏ mục hỏng, không chặn mở dự án.
export function sanitizePins(value: unknown): Pin[] {
  if (!Array.isArray(value)) return [];
  const ref = (v: unknown): MeasureRef | null => {
    if (!v || typeof v !== 'object') return null;
    const r = v as Record<string, unknown>, body = r.kind === 'body';
    if (typeof r.bodyId !== 'string' || !r.bodyId || r.bodyId.length > 160 || !(r.kind as string in KIND_LABELS) || !Number.isInteger(r.index) || (r.index as number) < (body ? -1 : 0)) return null;
    const out: MeasureRef = { bodyId: r.bodyId, kind: r.kind as MeasureKind, index: body ? -1 : r.index as number };
    if (Number.isInteger(r.count)) out.count = r.count as number;
    if (r.sig !== undefined) { try { const sig = readSignature(r.sig); if (sig) out.sig = sig; } catch { return null; } }
    return out;
  };
  const out: Pin[] = [];
  for (const raw of value.slice(0, MAX_PINS)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>, a = ref(r.a), b = r.b === undefined ? undefined : ref(r.b);
    if (!a || b === null || typeof r.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(r.id) || typeof r.key !== 'string' || !/^[a-z0-9]{1,16}$/.test(r.key) || out.some(p => p.id === r.id)) continue;
    out.push({ id: r.id, key: r.key, a, ...(b ? { b } : {}) });
  }
  return out;
}
