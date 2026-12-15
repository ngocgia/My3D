// Nhãn trên lưới phác thảo: biểu tượng ràng buộc và số đo của nét đang chọn.
// Vị trí và vùng chạm tính ở đây để phần vẽ và phần chạm dùng chung một kết quả.
import type { SketchConstraint } from './cad/sketch.ts';
import type { Point } from './profiles.ts';
import { addConstraint, anchorOf, CONSTRAINT_SYMBOLS, pointOf, radiusOf, scaleArc, setDimension, type SketchElement } from './sketchConstraints.ts';
import { constrainable, isArc, movePoint, segmentCount, setLineLength, setSlot, type SketchDraft, type Stroke } from './sketchDoc.ts';

export type SketchLabel = { key: string; at: Point; text: string; kind: 'constraint' | 'measure' };
export type LabelBox = SketchLabel & { left: number; top: number; width: number; height: number };
const MAX_EDGES = 24;
const fmt = (n: number) => Number(n.toFixed(2)).toString().replace('.', ',');
const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const gap = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export const isDimension = (c: SketchConstraint) => c.type === 'distance' || c.type === 'radius' || c.type === 'angle';
function constraintText(c: SketchConstraint): string {
  if (c.type === 'distance') return fmt(c.valueMm);
  if (c.type === 'radius') return 'R' + fmt(c.valueMm);
  if (c.type === 'angle') return fmt(c.valueDeg) + '°';
  return CONSTRAINT_SYMBOLS[c.type];
}
// Các phần tử mà ràng buộc nối với nhau, để tô sáng khi chọn biểu tượng.
export function elementsOf(c: SketchConstraint): SketchElement[] {
  return Object.entries(c).flatMap(([k, v]) => k === 'id' || k === 'type' || typeof v !== 'string' ? []
    : [{ id: v, kind: v.includes('/e') ? 'line' as const : v.endsWith('/c') ? 'circle' as const : 'point' as const }]);
}

// Số đo sửa được của một nét. key phân biệt cạnh, bán kính, bề rộng và chiều cao.
function measures(s: Stroke): { key: string; at: Point; value: number; title: string }[] {
  const p = s.points;
  if (s.kind === 'circle' || (isArc(s) && constrainable(s))) return [{ key: 'r', at: p[1], value: radiusOf(s), title: 'Bán kính (mm)' }];
  if (s.kind === 'slot') return [{ key: 'l', at: middle(p[0], p[1]), value: gap(p[0], p[1]), title: 'Khoảng cách hai tâm (mm)' }];
  if (s.kind === 'rectangle' || s.kind === 'rectCenter') {
    const k = s.kind === 'rectCenter' ? 2 : 1, [a, b] = p, w = Math.abs(b[0] - a[0]) * k, h = Math.abs(b[1] - a[1]) * k;
    const left = k === 2 ? a[0] - w / 2 : Math.min(a[0], b[0]), low = k === 2 ? a[1] - h / 2 : Math.min(a[1], b[1]);
    return [{ key: 'w', at: [left + w / 2, low], value: w, title: 'Chiều rộng (mm)' }, { key: 'h', at: [left + w, low + h / 2], value: h, title: 'Chiều cao (mm)' }];
  }
  return Array.from({ length: Math.min(MAX_EDGES, segmentCount(s)) }, (_, i) => {
    const a = p[i], b = p[(i + 1) % p.length];
    return { key: 'e' + i, at: middle(a, b), value: gap(a, b), title: 'Chiều dài (mm)' };
  });
}
// Kích thước đã gắn cho một số đo, nếu có.
function boundTo(draft: SketchDraft, s: Stroke, key: string): SketchConstraint | undefined {
  return draft.constraints?.find(c => {
    if (key === 'r') return c.type === 'radius' && c.circleId === s.id + '/c';
    if (key[0] !== 'e' || c.type !== 'distance') return false;
    const i = Number(key.slice(1)), a = s.id + ':' + i, b = s.id + ':' + (i + 1) % s.points.length;
    return c.pointA === a && c.pointB === b || c.pointA === b && c.pointB === a;
  });
}

// Kích thước nằm giữa hai điểm mà nó đo.
function span(draft: SketchDraft, a: string, b: string): Point | null {
  const p = pointOf(draft, a), q = pointOf(draft, b);
  return p && q ? middle(p, q) : null;
}
export function sketchLabels(draft: SketchDraft, selected: string | null): SketchLabel[] {
  const out: SketchLabel[] = [];
  for (const c of draft.constraints ?? []) { const at = c.type === 'distance' ? span(draft, c.pointA, c.pointB) : anchorOf(draft, c); if (at) out.push({ key: c.id, at, text: constraintText(c), kind: 'constraint' }); }
  const s = draft.strokes.find(x => x.id === selected);
  if (s) for (const m of measures(s)) if (!boundTo(draft, s, m.key)) out.push({ key: m.key, at: m.at, text: (m.key === 'r' ? 'R' : '') + fmt(m.value), kind: 'measure' });
  return out;
}
// Xếp nhãn trên màn hình: ràng buộc cùng chỗ nằm cạnh nhau phía dưới, số đo nằm phía trên.
export function layoutLabels(labels: SketchLabel[], toPx: (p: Point) => Point): LabelBox[] {
  const used = new Map<string, number>();
  return labels.map(l => {
    const [x, y] = toPx(l.at), width = Math.max(24, l.text.length * 8 + 12), height = 24;
    if (l.kind === 'measure') return { ...l, left: x - width / 2, top: y - height - 12, width, height };
    const slot = Math.round(x / 4) + ':' + Math.round(y / 4), shift = used.get(slot) ?? 0;
    used.set(slot, shift + width + 4);
    return { ...l, left: x + 8 + shift, top: y + 8, width, height };
  });
}
// Nhãn dưới ngón tay: vùng chạm rộng hơn nhãn, chọn nhãn có tâm gần nhất.
export function labelAt(boxes: LabelBox[], x: number, y: number, slack = 10): LabelBox | null {
  let best: LabelBox | null = null, d = Infinity;
  for (const b of boxes) {
    if (x < b.left - slack || x > b.left + b.width + slack || y < b.top - slack || y > b.top + b.height + slack) continue;
    const e = Math.hypot(x - b.left - b.width / 2, y - b.top - b.height / 2);
    if (e < d) { d = e; best = b; }
  }
  return best;
}

export function measureOf(draft: SketchDraft, strokeId: string, key: string) {
  const s = draft.strokes.find(x => x.id === strokeId);
  return s && measures(s).find(m => m.key === key);
}
// Nhập số cho một số đo. Đoạn thẳng và bán kính được gắn thành kích thước để giữ giá trị về sau.
export function setMeasure(draft: SketchDraft, strokeId: string, key: string, value: number, newId: string): SketchDraft {
  const s = draft.strokes.find(x => x.id === strokeId), m = measureOf(draft, strokeId, key);
  if (!s || !m) throw Error('Không tìm thấy số đo.');
  if (!Number.isFinite(value) || value <= 0 || value > 100000) throw Error('Kích thước phải lớn hơn 0 và không quá 100.000 mm.');
  if (key === 'l') return setSlot(draft, s.id, s.params?.width ?? 10, value);
  if (key === 'w' || key === 'h') {
    const i = key === 'w' ? 0 : 1, [a, b] = s.points, to: Point = [b[0], b[1]];
    to[i] = a[i] + (b[i] < a[i] ? -1 : 1) * value / (s.kind === 'rectCenter' ? 2 : 1);
    return movePoint(draft, s.id, 1, to);
  }
  const old = boundTo(draft, s, key);
  if (old) return setDimension(draft, old.id, value);
  if (key === 'r') return addConstraint(scaleArc(draft, s.id, value), { id: newId, type: 'radius', circleId: s.id + '/c', valueMm: value });
  const i = Number(key.slice(1));
  // Đoạn thẳng tự do: giữ điểm đầu và hướng, chỉ dời điểm cuối.
  const held = draft.constraints?.some(c => JSON.stringify(c).includes('"' + s.id)) || draft.locked?.some(id => id.startsWith(s.id + ':'));
  const base = s.kind === 'line' && !held ? setLineLength(draft, s.id, value) : draft;
  return addConstraint(base, { id: newId, type: 'distance', pointA: s.id + ':' + i, pointB: s.id + ':' + (i + 1) % s.points.length, valueMm: value });
}
