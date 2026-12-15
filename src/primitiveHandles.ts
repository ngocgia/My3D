// Mũi tên đổi kích thước khối cơ bản: vị trí và hướng từng mũi tên, đổi khoảng kéo thành kích thước,
// và thông số mới của bước. Tọa độ theo nhân dựng hình (Z hướng lên).
import { apply, matrixOf, type V3 } from './transformMath.ts';
import type { Step } from './kernel/replay.ts';

export type Primitive = { kind: 'box' | 'cylinder' | 'sphere' | 'cone' | 'torus'; width: number; height: number; depth: number; position: V3; rotationDeg: V3 };
export type HandleKey = 'x+' | 'x-' | 'y+' | 'y-' | 'z';
export type ResizeHandle = { key: HandleKey; at: V3; dir: V3; path: 'width' | 'height' | 'depth'; title: string; value: number; rate: 1 | 2 };
const MIN = 0.01, MAX = 100000;

// Ma trận đặt khối: xoay quanh gốc rồi dời tới vị trí, đúng thứ tự nhân áp dụng.
export const placement = (p: Primitive) => matrixOf({ translation: p.position, rotationDeg: p.rotationDeg, pivot: [0, 0, 0], scale: 1 });
const turn = (p: Primitive, v: V3) => apply(matrixOf({ translation: [0, 0, 0], rotationDeg: p.rotationDeg, pivot: [0, 0, 0], scale: 1 }), v);

// rate: kéo 1 mm đổi bao nhiêu mm kích thước (đường kính đổi gấp đôi vì tâm đứng yên).
export function handlesOf(p: Primitive): ResizeHandle[] {
  const m = placement(p), { width: w, height: h, depth: d } = p;
  const make = (key: HandleKey, at: V3, dir: V3, path: ResizeHandle['path'], title: string, rate: 1 | 2 = 1): ResizeHandle =>
    ({ key, at: apply(m, at), dir: turn(p, dir), path, title, value: p[path], rate });
  switch (p.kind) {
    case 'box': return [
      make('x+', [w / 2, 0, h / 2], [1, 0, 0], 'width', 'Chiều rộng'), make('x-', [-w / 2, 0, h / 2], [-1, 0, 0], 'width', 'Chiều rộng'),
      make('y+', [0, d / 2, h / 2], [0, 1, 0], 'depth', 'Chiều sâu'), make('y-', [0, -d / 2, h / 2], [0, -1, 0], 'depth', 'Chiều sâu'),
      make('z', [0, 0, h], [0, 0, 1], 'height', 'Chiều cao')];
    case 'sphere': return [make('x+', [w / 2, 0, w / 2], [1, 0, 0], 'width', 'Đường kính', 2)];
    case 'torus': return [make('x+', [w / 2, 0, h / 2], [1, 0, 0], 'width', 'Đường kính ngoài', 2), make('z', [(w - h) / 2, 0, h], [0, 0, 1], 'height', 'Đường kính ống')];
    default: return [make('x+', [w / 2, 0, p.kind === 'cone' ? 0 : h / 2], [1, 0, 0], 'width', 'Đường kính', 2), make('z', [0, 0, h], [0, 0, 1], 'height', 'Chiều cao')];
  }
}
// Kích thước sau khi kéo một khoảng, giữ trong giới hạn dựng được.
export function draggedValue(p: Primitive, handle: ResizeHandle, distance: number): number {
  let v = Math.min(MAX, Math.max(MIN, handle.value + distance * handle.rate));
  if (p.kind === 'torus') v = handle.path === 'width' ? Math.max(v, 2 * p.height + MIN) : Math.min(v, p.width / 2 - MIN);
  return Math.round(v * 100) / 100;
}
// Khối mới khi đổi một kích thước; mặt đối diện của khối hộp đứng yên.
export function resized(p: Primitive, key: HandleKey, value: number): Primitive {
  const handle = handlesOf(p).find(x => x.key === key);
  if (!handle) throw Error('Khối này không có mũi tên đó.');
  if (!Number.isFinite(value) || value <= 0 || value > MAX) throw Error('Kích thước phải lớn hơn 0 và không quá 100.000 mm.');
  const next = { ...p, [handle.path]: value };
  if (p.kind === 'torus' && next.width <= 2 * next.height) throw Error('Đường kính ngoài phải lớn hơn hai lần đường kính ống.');
  if (p.kind === 'box' && key !== 'z') {
    const by = (value - handle.value) / 2;
    next.position = p.position.map((v, i) => Number((v + handle.dir[i] * by).toFixed(6))) as V3;
  }
  return next;
}

// Bước khối cơ bản có thể kéo trực tiếp: khối chưa bị dời, xoay hoặc đổi tỷ lệ bởi bước sau.
export function resizableStep(run: Step[], bodyId: string): (Step & Primitive) | null {
  const i = run.findIndex(s => s.type === 'primitive' && s.outputBodyId === bodyId);
  if (i < 0 || run.slice(i + 1).some(s => (s.type === 'transform' || s.type === 'transformAxes') && !s.copy && s.bodyIds.includes(bodyId))) return null;
  return run[i] as Step & Primitive;
}
// Bỏ mũi tên của kích thước đang tính bằng công thức, để kéo không làm mất công thức.
export function freeHandles(step: Step & Primitive): HandleKey[] {
  const locked = Object.keys(step.exprs ?? {}), moved = locked.some(k => k.startsWith('position.'));
  return handlesOf(step).filter(h => !locked.includes(h.path) && !(moved && step.kind === 'box' && h.key !== 'z')).map(h => h.key);
}
export function resizeStep(step: Step & Primitive, key: HandleKey, value: number): Step {
  const { width, height, depth, position } = resized(step, key, value);
  return { ...step, width, height, depth, position } as Step;
}
