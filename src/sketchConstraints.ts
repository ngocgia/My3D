// Ràng buộc trên phác thảo nhiều nét: ánh xạ nét sang tài liệu phác thảo của bộ giải
// có sẵn (src/cad/sketch.ts), giải, đưa kết quả về nét và đánh giá bậc tự do theo hạng Jacobian.
import { solveSketchConstraints, type SketchConstraint, type SketchDocument } from './cad/sketch.ts';
import type { Point } from './profiles.ts';
import { CONSTRAINABLE, elementIds, segmentCount, validConstraints, type SketchDraft, type Stroke } from './sketchDoc.ts';

export type ConstraintType = SketchConstraint['type'];
export const CONSTRAINT_LABELS: Record<ConstraintType, string> = {
  horizontal: 'Nằm ngang', vertical: 'Thẳng đứng', parallel: 'Song song', perpendicular: 'Vuông góc', tangent: 'Tiếp tuyến',
  concentric: 'Đồng tâm', coincident: 'Trùng điểm', equal: 'Bằng nhau', midpoint: 'Trung điểm', symmetric: 'Đối xứng',
  distance: 'Khoảng cách', angle: 'Góc', radius: 'Bán kính', fixed: 'Cố định',
};
export const CONSTRAINT_SYMBOLS: Record<ConstraintType, string> = {
  horizontal: 'H', vertical: 'V', parallel: '∥', perpendicular: '⊥', tangent: 'T', concentric: '◎', coincident: '•',
  equal: '=', midpoint: 'M', symmetric: 'S', distance: '↔', angle: '∠', radius: 'R', fixed: '⚓',
};
export type SketchElement = { kind: 'point' | 'line' | 'circle'; id: string };
const TOLERANCE = 1e-6;

const strokeOf = (draft: SketchDraft, ref: string) => draft.strokes.find(s => s.id === ref.split(/[:/]/)[0]);
export function pointOf(draft: SketchDraft, id: string): Point | undefined {
  const s = strokeOf(draft, id), i = Number(id.split(':')[1]);
  return s?.points[i];
}
export function linePoints(draft: SketchDraft, id: string): [Point, Point] | undefined {
  const s = strokeOf(draft, id); if (!s) return;
  const i = Number(id.split('/e')[1]), n = s.points.length;
  return s.points[i] && [s.points[i], s.points[(i + 1) % n]];
}
const radiusOf = (s: Stroke) => Math.hypot(s.points[1][0] - s.points[0][0], s.points[1][1] - s.points[0][1]);

// Chuyển các nét được hỗ trợ thành tài liệu của bộ giải. pinned: điểm giữ cố định khi giải (điểm khóa hoặc điểm đang kéo).
export function toSketch(draft: SketchDraft, pinned: Set<string> = new Set()): SketchDocument {
  const doc: SketchDocument = { id: 'phac-thao', points: [], entities: [], constraints: draft.constraints ? draft.constraints.map(c => ({ ...c })) : [] };
  for (const s of draft.strokes) {
    if (!CONSTRAINABLE.includes(s.kind)) continue;
    if (s.kind === 'circle') {
      const id = s.id + ':0';
      doc.points.push({ id, x: s.points[0][0], y: s.points[0][1], fixed: pinned.has(id) || draft.locked?.includes(id) });
      doc.entities.push({ id: s.id + '/c', type: 'circle', centerId: id, radius: radiusOf(s), construction: !!s.construction });
      continue;
    }
    s.points.forEach(([x, y], i) => { const id = s.id + ':' + i; doc.points.push({ id, x, y, fixed: pinned.has(id) || draft.locked?.includes(id) }); });
    for (let i = 0; i < segmentCount(s); i++) doc.entities.push({ id: s.id + '/e' + i, type: 'line', startId: s.id + ':' + i, endId: s.id + ':' + ((i + 1) % s.points.length), construction: !!s.construction });
  }
  return doc;
}
export function fromSketch(draft: SketchDraft, doc: SketchDocument): SketchDraft {
  const pts = new Map(doc.points.map(p => [p.id, p]));
  return { ...draft, strokes: draft.strokes.map(s => {
    if (!CONSTRAINABLE.includes(s.kind)) return s;
    if (s.kind === 'circle') {
      const c = pts.get(s.id + ':0')!, e = doc.entities.find(x => x.id === s.id + '/c');
      const r = e && e.type === 'circle' ? e.radius : radiusOf(s), old = radiusOf(s) || 1;
      const ux = (s.points[1][0] - s.points[0][0]) / old, uy = (s.points[1][1] - s.points[0][1]) / old;
      return { ...s, points: [[c.x, c.y], [c.x + ux * r, c.y + uy * r]] };
    }
    return { ...s, points: s.points.map((p, i) => { const q = pts.get(s.id + ':' + i); return q ? [q.x, q.y] as Point : p; }) };
  }) };
}

// Sai số của từng ràng buộc, cùng công thức với bộ giải; dùng để tính hạng Jacobian.
function residuals(doc: SketchDocument): number[] {
  const P = new Map(doc.points.map(p => [p.id, p])), E = new Map(doc.entities.map(e => [e.id, e]));
  const line = (id: string) => { const e = E.get(id); return e?.type === 'line' ? [P.get(e.startId)!, P.get(e.endId)!] : null; };
  const circle = (id: string) => { const e = E.get(id); return e?.type === 'circle' ? { c: P.get(e.centerId)!, r: e.radius } : null; };
  const r: number[] = [];
  for (const k of doc.constraints) {
    switch (k.type) {
      case 'coincident': { const a = P.get(k.pointA)!, b = P.get(k.pointB)!; r.push(a.x - b.x, a.y - b.y); break; }
      case 'fixed': { const p = P.get(k.pointId)!; r.push(p.x - k.x, p.y - k.y); break; }
      case 'horizontal': { const l = line(k.lineId)!; r.push(l[1].y - l[0].y); break; }
      case 'vertical': { const l = line(k.lineId)!; r.push(l[1].x - l[0].x); break; }
      case 'distance': { const a = P.get(k.pointA)!, b = P.get(k.pointB)!; r.push(Math.hypot(b.x - a.x, b.y - a.y) - k.valueMm); break; }
      case 'parallel': case 'perpendicular': case 'angle': {
        const a = line(k.lineA)!, b = line(k.lineB)!, ux = a[1].x - a[0].x, uy = a[1].y - a[0].y, vx = b[1].x - b[0].x, vy = b[1].y - b[0].y;
        const s = Math.max(1e-6, Math.hypot(ux, uy) * Math.hypot(vx, vy));
        if (k.type === 'parallel') r.push((ux * vy - uy * vx) / s * 10);
        else if (k.type === 'perpendicular') r.push((ux * vx + uy * vy) / s * 10);
        else { const d = Math.atan2((ux * vy - uy * vx) / s, (ux * vx + uy * vy) / s) - k.valueDeg * Math.PI / 180; r.push(Math.atan2(Math.sin(d), Math.cos(d)) * 10); }
        break;
      }
      case 'equal': {
        const la = line(k.entityA), lb = line(k.entityB), ca = circle(k.entityA), cb = circle(k.entityB);
        if (la && lb) r.push(Math.hypot(la[1].x - la[0].x, la[1].y - la[0].y) - Math.hypot(lb[1].x - lb[0].x, lb[1].y - lb[0].y));
        else if (ca && cb) r.push(ca.r - cb.r);
        break;
      }
      case 'concentric': { const a = circle(k.entityA)!, b = circle(k.entityB)!; r.push(a.c.x - b.c.x, a.c.y - b.c.y); break; }
      case 'radius': r.push(circle(k.circleId)!.r - k.valueMm); break;
      case 'midpoint': { const p = P.get(k.pointId)!, l = line(k.lineId)!; r.push(p.x - (l[0].x + l[1].x) / 2, p.y - (l[0].y + l[1].y) / 2); break; }
      case 'symmetric': {
        const a = P.get(k.pointA)!, b = P.get(k.pointB)!, ax = line(k.axisLineId)!, dx = ax[1].x - ax[0].x, dy = ax[1].y - ax[0].y, len = Math.max(1e-6, Math.hypot(dx, dy));
        r.push((((a.x + b.x) / 2 - ax[0].x) * dy - ((a.y + b.y) / 2 - ax[0].y) * dx) / len, ((b.x - a.x) * dx + (b.y - a.y) * dy) / len); break;
      }
      case 'tangent': {
        const l = line(k.entityA) ?? line(k.entityB), c = circle(k.entityA) ?? circle(k.entityB), c2 = circle(k.entityB);
        if (l && c) { const dx = l[1].x - l[0].x, dy = l[1].y - l[0].y; r.push(Math.abs((c.c.x - l[0].x) * dy - (c.c.y - l[0].y) * dx) / Math.max(1e-6, Math.hypot(dx, dy)) - c.r); }
        else if (c && c2) r.push(Math.hypot(c2.c.x - c.c.x, c2.c.y - c.c.y) - (c.r + c2.r));
        break;
      }
    }
  }
  return r;
}
function rank(rows: number[][], cols: number): number {
  const m = rows.map(r => [...r]); let rk = 0;
  for (let c = 0; c < cols && rk < m.length; c++) {
    let best = rk; for (let i = rk + 1; i < m.length; i++) if (Math.abs(m[i][c]) > Math.abs(m[best][c])) best = i;
    if (Math.abs(m[best][c]) < 1e-7) continue;
    [m[rk], m[best]] = [m[best], m[rk]];
    for (let i = 0; i < m.length; i++) if (i !== rk) { const f = m[i][c] / m[rk][c]; for (let j = c; j < cols; j++) m[i][j] -= f * m[rk][j]; }
    rk++;
  }
  return rk;
}
export type Analysis = { dof: number; status: 'empty' | 'under' | 'full'; constraintCount: number };
// Bậc tự do = số biến tự do − hạng Jacobian, nên ràng buộc thừa nhưng không mâu thuẫn không làm sai trạng thái.
export function analyze(draft: SketchDraft): Analysis {
  const doc = toSketch(draft), free = doc.points.filter(p => !p.fixed);
  const circles = doc.entities.filter(e => e.type === 'circle');
  const nVars = free.length * 2 + circles.length;
  if (!nVars) return { dof: 0, status: doc.points.length ? 'full' : 'empty', constraintCount: doc.constraints.length };
  const vars: { get(): number; set(v: number): void }[] = [
    ...free.flatMap(p => [{ get: () => p.x, set: (v: number) => { p.x = v; } }, { get: () => p.y, set: (v: number) => { p.y = v; } }]),
    ...circles.map(e => ({ get: () => (e as { radius: number }).radius, set: (v: number) => { (e as { radius: number }).radius = v; } })),
  ];
  const base = residuals(doc), h = 1e-6;
  const J = base.map(() => new Array<number>(nVars).fill(0));
  vars.forEach((v, j) => { const o = v.get(); v.set(o + h); const a = residuals(doc); v.set(o - h); const b = residuals(doc); v.set(o); a.forEach((x, i) => { J[i][j] = (x - b[i]) / (2 * h); }); });
  const dof = nVars - rank(J, nVars);
  return { dof, status: dof > 0 ? 'under' : 'full', constraintCount: doc.constraints.length };
}

// Giải lại toàn bộ ràng buộc; trả null nếu không hội tụ (mâu thuẫn hoặc không thể đạt).
export function solveDraft(draft: SketchDraft, pinned: Set<string> = new Set(), allowDegenerate = false): SketchDraft | null {
  if (!draft.constraints?.length) return draft;
  const result = solveSketchConstraints(toSketch(draft, pinned), { maxIterations: 200, tolerance: TOLERANCE });
  if (!result.converged) return null;
  const next = fromSketch(draft, result.sketch);
  if (allowDegenerate) return next;
  // Không chấp nhận lời giải làm nét suy biến (hai điểm liền nhau trùng nhau).
  for (const s of next.strokes) if (s.kind !== 'circle' && CONSTRAINABLE.includes(s.kind)) for (let i = 0; i < segmentCount(s); i++) {
    const a = s.points[i], b = s.points[(i + 1) % s.points.length]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) return null;
  }
  return next;
}
// Tìm các ràng buộc đang có gây mâu thuẫn với ràng buộc mới bằng cách bỏ thử từng cái
// (chỉ xét hội tụ, vì bước giải nhỏ nhất có thể làm nét suy biến dù ràng buộc không mâu thuẫn).
function conflictsWith(draft: SketchDraft, added: SketchConstraint): SketchConstraint[] {
  return (draft.constraints ?? []).filter(c => solveDraft({ ...draft, constraints: [...draft.constraints!.filter(x => x.id !== c.id), added] }, new Set(), true) !== null);
}
export class ConstraintConflict extends Error {
  readonly conflicts: SketchConstraint[];
  constructor(message: string, conflicts: SketchConstraint[]) { super(message); this.conflicts = conflicts; }
}

export function addConstraint(draft: SketchDraft, constraint: SketchConstraint): SketchDraft {
  const list = validConstraints(draft, [...(draft.constraints ?? []), constraint]);
  if (!list.some(c => c.id === constraint.id)) throw Error('Ràng buộc không áp dụng được cho phần tử đã chọn.');
  const solved = solveDraft({ ...draft, constraints: list });
  if (!solved) {
    const partners = conflictsWith(draft, constraint);
    throw new ConstraintConflict(CONSTRAINT_LABELS[constraint.type] + ' mâu thuẫn' + (partners.length ? ' với ' + partners.slice(0, 2).map(describe).join(' và ') : ' với hình hiện tại') + '. Giữ nguyên hình trước đó.', partners);
  }
  return solved;
}
export function removeConstraint(draft: SketchDraft, id: string): SketchDraft {
  const constraints = (draft.constraints ?? []).filter(c => c.id !== id);
  const { constraints: _bo, ...rest } = draft;
  return constraints.length ? { ...rest, constraints } : rest;
}
// Đổi giá trị kích thước rồi giải lại; giữ hình trước nếu không đạt.
export function setDimension(draft: SketchDraft, id: string, value: number): SketchDraft {
  const c = draft.constraints?.find(x => x.id === id);
  if (!c || (c.type !== 'distance' && c.type !== 'angle' && c.type !== 'radius')) throw Error('Không tìm thấy kích thước.');
  if (!Number.isFinite(value) || (c.type !== 'angle' && (value <= 0 || value > 100000))) throw Error('Giá trị kích thước không hợp lệ.');
  const changed = { ...c, ...(c.type === 'angle' ? { valueDeg: value } : { valueMm: value }) } as SketchConstraint;
  const solved = solveDraft({ ...draft, constraints: draft.constraints!.map(x => x.id === id ? changed : x) });
  if (!solved) throw new ConstraintConflict('Không đạt được giá trị này với các ràng buộc hiện có. Giữ nguyên hình trước đó.', []);
  return solved;
}
// Kéo một điểm: giữ điểm đó tại vị trí mới và để các ràng buộc kéo theo phần còn lại.
export function dragPoint(draft: SketchDraft, pointId: string, to: Point): SketchDraft {
  if (draft.locked?.includes(pointId)) throw Error('Điểm đang khóa. Mở khóa để chỉnh.');
  const s = strokeOf(draft, pointId), i = Number(pointId.split(':')[1]);
  if (!s || !s.points[i]) throw Error('Không tìm thấy điểm.');
  const moved = { ...draft, strokes: draft.strokes.map(x => x === s ? { ...x, points: x.points.map((p, k) => k === i ? [to[0], to[1]] as Point : p) } : x) };
  if (s.kind === 'circle' && i === 1) return solveDraft(moved) ?? draft;
  const solved = solveDraft(moved, new Set([pointId]));
  if (!solved) throw Error('Không kéo được điểm tới vị trí này vì vi phạm ràng buộc.');
  return solved;
}
export function toggleLock(draft: SketchDraft, pointId: string): SketchDraft {
  if (!elementIds(draft).points.has(pointId)) throw Error('Không tìm thấy điểm.');
  const locked = draft.locked?.includes(pointId) ? draft.locked.filter(p => p !== pointId) : [...(draft.locked ?? []), pointId];
  const { locked: _bo, ...rest } = draft;
  return locked.length ? { ...rest, locked } : rest;
}

// Gợi ý nằm ngang hoặc thẳng đứng cho các đoạn gần trục (lệch dưới 3°) khi vừa vẽ xong nét.
export function suggestAxisConstraints(stroke: Stroke, idPrefix: string): SketchConstraint[] {
  if (stroke.kind !== 'line' && stroke.kind !== 'polyline' && stroke.kind !== 'polygon') return [];
  const out: SketchConstraint[] = [];
  for (let i = 0; i < segmentCount(stroke); i++) {
    const a = stroke.points[i], b = stroke.points[(i + 1) % stroke.points.length];
    const deg = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) % 180;
    const lineId = stroke.id + '/e' + i;
    if (Math.min(deg, 180 - deg) < 3) out.push({ id: idPrefix + i + 'h', type: 'horizontal', lineId });
    else if (Math.abs(deg - 90) < 3) out.push({ id: idPrefix + i + 'v', type: 'vertical', lineId });
  }
  return out;
}

// Phần tử gần vị trí chạm: ưu tiên điểm, sau đó đoạn thẳng, rồi đường tròn.
export function elementAt(draft: SketchDraft, at: Point, radius: number): SketchElement | null {
  const ids = elementIds(draft);
  let best: SketchElement | null = null, d = radius;
  for (const id of ids.points) { const p = pointOf(draft, id)!; const x = Math.hypot(p[0] - at[0], p[1] - at[1]); if (x <= d) { d = x; best = { kind: 'point', id }; } }
  if (best) return best;
  for (const id of ids.lines) {
    const [a, b] = linePoints(draft, id)!, dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / (len2 || 1)));
    const x = Math.hypot(a[0] + t * dx - at[0], a[1] + t * dy - at[1]);
    if (x <= d) { d = x; best = { kind: 'line', id }; }
  }
  if (best) return best;
  for (const id of ids.circles) { const s = strokeOf(draft, id)!; const x = Math.abs(Math.hypot(at[0] - s.points[0][0], at[1] - s.points[0][1]) - radiusOf(s)); if (x <= d) { d = x; best = { kind: 'circle', id }; } }
  return best;
}

// Các ràng buộc áp dụng được cho tập phần tử đang chọn, theo thứ tự chọn.
export function applicable(draft: SketchDraft, sel: SketchElement[], newId: string): SketchConstraint[] {
  const k = sel.map(e => e.kind).sort().join('+'), get = (kind: SketchElement['kind'], n = 0) => sel.filter(e => e.kind === kind)[n]?.id;
  const out: SketchConstraint[] = [];
  const id = (t: string) => newId + t;
  if (k === 'line') {
    const l = get('line')!, [a, b] = linePoints(draft, l)!;
    out.push({ id: id('h'), type: 'horizontal', lineId: l }, { id: id('v'), type: 'vertical', lineId: l },
      { id: id('d'), type: 'distance', pointA: l.split('/e')[0] + ':' + l.split('/e')[1], pointB: l.split('/e')[0] + ':' + ((Number(l.split('/e')[1]) + 1) % strokeOf(draft, l)!.points.length), valueMm: Math.hypot(b[0] - a[0], b[1] - a[1]) });
  }
  if (k === 'line+line') {
    const [a, b] = sel.map(e => e.id), [p, q] = linePoints(draft, a)!, [r, s] = linePoints(draft, b)!;
    const ang = (Math.atan2((q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]), (q[0] - p[0]) * (s[0] - r[0]) + (q[1] - p[1]) * (s[1] - r[1]))) * 180 / Math.PI;
    out.push({ id: id('p'), type: 'parallel', lineA: a, lineB: b }, { id: id('n'), type: 'perpendicular', lineA: a, lineB: b }, { id: id('e'), type: 'equal', entityA: a, entityB: b }, { id: id('g'), type: 'angle', lineA: a, lineB: b, valueDeg: Number(ang.toFixed(3)) });
  }
  if (k === 'point+point') {
    const [a, b] = sel.map(e => e.id), p = pointOf(draft, a)!, q = pointOf(draft, b)!;
    out.push({ id: id('c'), type: 'coincident', pointA: a, pointB: b }, { id: id('d'), type: 'distance', pointA: a, pointB: b, valueMm: Math.max(1e-3, Math.hypot(q[0] - p[0], q[1] - p[1])) });
  }
  if (k === 'line+point') out.push({ id: id('m'), type: 'midpoint', pointId: get('point')!, lineId: get('line')! });
  if (k === 'line+point+point') out.push({ id: id('s'), type: 'symmetric', pointA: get('point', 0)!, pointB: get('point', 1)!, axisLineId: get('line')! });
  if (k === 'circle+circle') out.push({ id: id('o'), type: 'concentric', entityA: sel[0].id, entityB: sel[1].id }, { id: id('e'), type: 'equal', entityA: sel[0].id, entityB: sel[1].id }, { id: id('t'), type: 'tangent', entityA: sel[0].id, entityB: sel[1].id });
  if (k === 'circle+line') out.push({ id: id('t'), type: 'tangent', entityA: get('line')!, entityB: get('circle')! });
  if (k === 'circle') { const s = strokeOf(draft, sel[0].id)!; out.push({ id: id('r'), type: 'radius', circleId: sel[0].id, valueMm: radiusOf(s) }); }
  return out;
}
export function describe(c: SketchConstraint): string {
  const v = c.type === 'distance' || c.type === 'radius' ? ' ' + Number(c.valueMm.toFixed(3)).toString().replace('.', ',') + ' mm' : c.type === 'angle' ? ' ' + Number(c.valueDeg.toFixed(3)).toString().replace('.', ',') + '°' : '';
  return CONSTRAINT_LABELS[c.type] + v;
}
// Vị trí đặt biểu tượng ràng buộc: trung điểm phần tử đầu tiên mà ràng buộc tham chiếu.
export function anchorOf(draft: SketchDraft, c: SketchConstraint): Point | null {
  const ref = (c as Record<string, unknown>)[['lineId', 'lineA', 'entityA', 'pointId', 'pointA', 'circleId'].find(k => k in c)!] as string;
  if (!ref) return null;
  if (ref.includes('/e')) { const l = linePoints(draft, ref); return l ? [(l[0][0] + l[1][0]) / 2, (l[0][1] + l[1][1]) / 2] : null; }
  if (ref.endsWith('/c')) { const s = strokeOf(draft, ref); return s ? s.points[1] : null; }
  return pointOf(draft, ref) ?? null;
}
