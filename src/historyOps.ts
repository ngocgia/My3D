// Thao tác trên danh sách bước lịch sử: tạm tắt, điểm dừng, đổi thứ tự, sao chép, đổi tên, lọc theo vật thể.
// Quan hệ phụ thuộc suy ra từ mã vật thể: khối mới do một bước tạo luôn mang mã `${bước}:...`
// (hoặc outputBodyId của khối cơ bản), nên biết được bước nào tạo ra khối nào mà không cần dựng.
import type { Step } from './kernel/replay.ts';
import { modifiedBodies } from './itemState.ts';

const BODY_KEYS = ['bodyId', 'bodyIds', 'targetBodyId', 'toolBodyIds', 'target', 'targetBodyIds'] as const;

// Các vật thể bước này cần có sẵn (đọc hoặc sửa).
export function readsOf(step: Step): string[] {
  const out: string[] = [], r = step as unknown as Record<string, unknown>;
  for (const k of BODY_KEYS) {
    const v = r[k];
    if (typeof v === 'string' && v) out.push(v);
    else if (Array.isArray(v)) for (const x of v) if (typeof x === 'string') out.push(x);
  }
  const until = (step as { until?: { bodyId?: unknown } }).until;
  if (until && typeof until.bodyId === 'string') out.push(until.bodyId);
  const edges = (step as { edges?: { bodyId?: unknown } }).edges;
  if (edges && typeof edges.bodyId === 'string') out.push(edges.bodyId);
  for (const k of ['tool', 'toFace'] as const) {
    const face = (step as unknown as Record<string, { bodyId?: unknown } | undefined>)[k];
    if (face && typeof face.bodyId === 'string') out.push(face.bodyId);
  }
  return [...new Set(out)];
}
// Bước có tạo ra vật thể mang mã này không.
export function creates(step: Step, bodyId: string): boolean {
  const out = (step as { outputBodyId?: unknown }).outputBodyId;
  return out === bodyId || bodyId.startsWith(step.id + ':');
}
export const creatorOf = (steps: Step[], bodyId: string) => steps.find(s => creates(s, bodyId));

// Bước liên quan tới một vật thể: tạo ra, đọc hoặc sửa nó, kể cả các bước tạo ra khối nguồn của nó.
export function relatedSteps(steps: Step[], bodyId: string): string[] {
  const ids = new Set<string>(), bodies = new Set([bodyId]);
  // Đi ngược: khối được tạo từ các khối nguồn nào (sao chép, dãy, đối xứng, tách, hợp với khối giữ lại).
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    if ([...bodies].some(b => creates(s, b) || readsOf(s).includes(b))) {
      ids.add(s.id);
      if ([...bodies].some(b => creates(s, b))) for (const r of readsOf(s)) bodies.add(r);
    }
  }
  return steps.filter(s => ids.has(s.id)).map(s => s.id);
}

export type Active = { run: Step[]; skipped: string[]; stopIndex: number };
// Bước sẽ dựng: tới điểm dừng (nếu có), bỏ bước tạm tắt và bước phụ thuộc khối do bước bị bỏ tạo ra.
export function activeSteps(steps: Step[]): Active {
  const stopIndex = steps.findIndex(s => s.stop);
  const upto = stopIndex >= 0 ? steps.slice(0, stopIndex + 1) : steps;
  const removed: Step[] = [], run: Step[] = [], skipped: string[] = [];
  for (const s of upto) {
    if (s.suppressed) { removed.push(s); continue; }
    if (readsOf(s).some(b => removed.some(r => creates(r, b)))) { removed.push(s); skipped.push(s.id); continue; }
    run.push(s);
  }
  return { run, skipped, stopIndex };
}

// Hai bước độc lập: không bước nào đụng tới vật thể mà bước kia tạo, đọc hoặc sửa.
export function independent(a: Step, b: Step): boolean {
  const touches = (s: Step) => new Set([...readsOf(s), ...modifiedBodies(s)]);
  const ta = touches(a), tb = touches(b);
  for (const x of ta) if (tb.has(x) || creates(b, x)) return false;
  for (const x of tb) if (creates(a, x)) return false;
  return true;
}
// Đổi chỗ bước i với bước kề (dir = -1 lên, +1 xuống); từ chối khi có quan hệ phụ thuộc.
export function moveStep(steps: Step[], i: number, dir: -1 | 1): Step[] {
  const j = i + dir;
  if (i < 0 || j < 0 || i >= steps.length || j >= steps.length) throw Error('Không còn chỗ để dời bước.');
  if (!independent(steps[i], steps[j])) throw Error(`"${steps[i].name}" và "${steps[j].name}" phụ thuộc nhau nên không đổi thứ tự được.`);
  const next = [...steps];
  [next[i], next[j]] = [next[j], next[i]];
  // Điểm dừng giữ nguyên vị trí trong danh sách.
  if (steps[i].stop || steps[j].stop) { const k = steps.findIndex(s => s.stop); return setStop(next.map(s => ({ ...s, stop: undefined })).map(clean), k); }
  return next;
}

const clean = (s: Step): Step => { const c = { ...s } as Step & Record<string, unknown>; if (!c.stop) delete c.stop; if (c.suppressed === undefined) delete c.suppressed; return c; };

// Sao chép bước: mã mới, tên kèm "bản sao", khối cơ bản nhận mã vật thể mới. Đặt ngay sau bước gốc.
export function duplicateStep(steps: Step[], i: number, newId: string): Step[] {
  const src = steps[i];
  if (!src) throw Error('Không tìm thấy bước.');
  if (steps.some(s => s.id === newId)) throw Error('Mã bước bị trùng.');
  const copy = { ...structuredClone(src), id: newId, name: (src.name + ' (bản sao)').slice(0, 120) } as Step & { outputBodyId?: string; stop?: boolean };
  if (typeof copy.outputBodyId === 'string') copy.outputBodyId = newId;
  delete copy.stop;
  const next = [...steps];
  next.splice(i + 1, 0, copy as Step);
  return next;
}
export function renameStep(steps: Step[], id: string, name: string): Step[] {
  const n = name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 120);
  if (!n) throw Error('Tên bước không được để trống.');
  return steps.map(s => s.id === id ? { ...s, name: n } : s);
}
export function setSuppressed(steps: Step[], id: string, off: boolean): Step[] {
  return steps.map(s => s.id === id ? { ...s, suppressed: off } : s);
}
// Điểm dừng sau bước k (null hoặc bước cuối: bỏ điểm dừng).
export function setStop(steps: Step[], k: number | null): Step[] {
  const base = steps.map(s => s.stop ? clean({ ...s, stop: undefined } as Step) : s);
  if (k === null || k < 0 || k >= steps.length - 1) return base;
  return base.map((s, i) => i === k ? { ...s, stop: true } : s);
}
// Thêm bước tại điểm dừng (nếu có) và dời điểm dừng sang bước mới.
export function insertAtStop(steps: Step[], step: Step): Step[] {
  const k = steps.findIndex(s => s.stop);
  if (k < 0) return [...steps, step];
  const next = [...steps];
  next.splice(k + 1, 0, step);
  return setStop(next, k + 1);
}

// Thông số số của từng loại bước, để sửa lại sau khi đã tạo. path: đường dẫn trường, ví dụ "translationMm.0".
export type Param = { path: string; label: string; value: number; integer?: boolean; min?: number; max?: number };
const get = (o: unknown, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], o);
const xyz = (key: string, label: string, s: Step): Param[] => ['X', 'Y', 'Z'].map((a, i) => ({ path: `${key}.${i}`, label: `${label} ${a}`, value: Number(get(s, `${key}.${i}`)) }));

export function paramsOf(step: Step): Param[] {
  const p = (path: string, label: string, extra: Partial<Param> = {}): Param => ({ path, label, value: Number(get(step, path)), ...extra });
  switch (step.type) {
    case 'primitive': {
      const size = step.kind === 'box' ? [p('width', 'Chiều rộng (mm)', { min: 0 }), p('depth', 'Chiều sâu (mm)', { min: 0 }), p('height', 'Chiều cao (mm)', { min: 0 })]
        : step.kind === 'sphere' ? [p('width', 'Đường kính (mm)', { min: 0 })]
        : step.kind === 'torus' ? [p('width', 'Đường kính ngoài (mm)', { min: 0 }), p('height', 'Đường kính ống (mm)', { min: 0 })]
        : [p('width', 'Đường kính (mm)', { min: 0 }), p('height', 'Chiều cao (mm)', { min: 0 })];
      return [...size, ...xyz('position', 'Vị trí', step), ...xyz('rotationDeg', 'Góc', step)];
    }
    case 'loft': return step.sections.flatMap(({outline},i)=>[
      ...(step.sections[i].plane?[]:[p('sections.'+i+'.z','Cao độ mặt cắt '+(i+1)+' (mm)')]),
      ...outlineParams(outline,'sections.'+i+'.outline','Mặt cắt '+(i+1)+' · ')
    ]);
    case 'sweep': return [...outlineParams(step.outline,'outline',''),...(step.curve==='spline'?[]:step.path).flatMap((_,i)=>
      ['X','Z'].map((axis,j)=>p('path.'+i+'.'+j,'Điểm dẫn '+(i+1)+' · '+axis+' (mm)')))];
    case 'mirror': case 'splitBody': return xyz('plane.origin','Gốc mặt phẳng',step);
    case 'extrude': return [...(step.through || step.until ? [] : [p('value', 'Khoảng đùn (mm)')]), ...(step.second !== undefined && !step.through && !step.until ? [p('second', 'Khoảng đùn phía ngược (mm)', { min: 0 })] : []), ...(step.z !== undefined ? [p('z', 'Dời mặt phác thảo (mm)')] : []), ...(step.taper !== undefined ? [p('taper', 'Góc nghiêng mặt bên (°)', { min: -89, max: 89 })] : []), ...profileParams(step)];
    case 'revolve': return [p('value', 'Góc quay (°)', { min: -360, max: 360 }), ...profileParams(step)];
    case 'fillet': return step.value2 === undefined ? [p('value', 'Bán kính bo (mm)', { min: 0 })] : [p('value', 'Bán kính đầu cạnh (mm)', { min: 0 }), p('value2', 'Bán kính cuối cạnh (mm)', { min: 0 })];
    case 'chamfer': return [p('value', 'Khoảng vát (mm)', { min: 0 }), ...(step.value2 !== undefined ? [p('value2', 'Khoảng vát thứ hai (mm)', { min: 0 })] : [])];
    case 'shell': return [p('value', 'Độ dày vỏ (mm)', { min: 0 })];
    case 'helix': return [p('pitch', 'Bước xoắn (mm)', { min: 0 }), p('turns', 'Số vòng', { min: 0, max: 60 }), ...outlineParams(step.outline, 'outline', '')];
    case 'text': return [p('size', 'Chiều cao chữ (mm)', { min: 0 }), p('value', 'Chiều dày chữ (mm)'), p('at.0', 'Vị trí X (mm)'), p('at.1', 'Vị trí Y (mm)'), ...(step.z !== undefined ? [p('z', 'Dời mặt phác thảo (mm)')] : [])];
    case 'thread': return [p('pitch', 'Bước ren (mm)', { min: 0 }), p('depth', 'Chiều sâu ren (mm)', { min: 0 }), p('value', 'Chiều dài ren (mm)', { min: 0 })];
    case 'draft': return [p('value', 'Góc dốc (°)', { min: -89, max: 89 })];
    case 'hole': return [p('diameter', 'Đường kính lỗ (mm)', { min: 0 }), ...(step.through ? [] : [p('value', 'Chiều sâu lỗ (mm)', { min: 0 })]), p('at.0', 'Vị trí lỗ X trên mặt (mm)'), p('at.1', 'Vị trí lỗ Y trên mặt (mm)')];
    case 'offsetFace': return [p('value', 'Khoảng dịch mặt (mm)')];
    case 'transform': return [...xyz('translationMm', 'Dịch', step), ...xyz('rotationDeg', 'Xoay', step), ...xyz('pivotMm', 'Tâm', step), p('scaleFactor', 'Tỷ lệ', { min: 0 })];
    case 'transformAxes': return [...xyz('translationMm', 'Dịch', step), ...xyz('rotationDeg', 'Xoay', step), ...xyz('pivotMm', 'Tâm', step), ...['X', 'Y', 'Z'].map((a, i) => p(`scaleAxes.${i}`, `Tỷ lệ ${a}`, { min: 0 })), ...(step.axisRotation ? [p('axisRotation.deg', 'Góc quanh trục (°)', { min: -360, max: 360 })] : [])];
    case 'patternLinear': return [p('count', 'Số bản', { integer: true, min: 1 }), p('spacingMm', 'Khoảng cách (mm)'), ...(step.secondCount !== undefined ? [p('secondCount', 'Số bản hướng 2', { integer: true, min: 1 }), p('secondSpacingMm', 'Khoảng cách hướng 2 (mm)')] : [])];
    case 'patternCircular': return [...xyz('axisOrigin','Gốc trục',step),p('count', 'Số bản', { integer: true, min: 2 }), p('totalAngleDeg', 'Góc trải (°)', { min: -360, max: 360 })];
    default: return [];
  }
}
// Kích thước của biên dạng phác thảo đã dùng để đùn hoặc quay: đường kính tròn, cạnh chữ nhật,
// trục elip, đường kính vùng tròn. Sửa ở đây thì khối 3D dựng lại theo biên dạng mới.
type Profiled = Extract<Step, { type: 'extrude' | 'revolve' }>;
function outlineParams(outline: import('./profiles.ts').Outline, prefix: string, label: string): Param[] {
  return profileParams(outline).map(q=>({...q,path:prefix+'.'+q.path,label:label+q.label}));
}
function profileParams(step: Pick<Profiled,'regions'|'points'|'kind'>): Param[] {
  if (step.regions?.length) return step.regions.flatMap((r, i) => r.oval && Math.abs(r.oval.rx - r.oval.ry) < 1e-9
    ? [{ path: `regions.${i}.d`, label: step.regions!.length > 1 ? `Đường kính vùng ${i + 1} (mm)` : 'Đường kính biên dạng (mm)', value: 2 * r.oval.rx, min: 0 }] : []);
  const [a, b] = step.points;
  if (!a || !b) return [];
  if (step.kind === 'circle') return [{ path: 'profile.d', label: 'Đường kính biên dạng (mm)', value: 2 * Math.hypot(b[0] - a[0], b[1] - a[1]), min: 0 }];
  if (step.kind === 'rectangle') return [{ path: 'profile.w', label: 'Rộng biên dạng (mm)', value: Math.abs(b[0] - a[0]), min: 0 }, { path: 'profile.h', label: 'Cao biên dạng (mm)', value: Math.abs(b[1] - a[1]), min: 0 }];
  if (step.kind === 'ellipse') return [{ path: 'profile.w', label: 'Trục ngang biên dạng (mm)', value: 2 * Math.abs(b[0] - a[0]), min: 0 }, { path: 'profile.h', label: 'Trục dọc biên dạng (mm)', value: 2 * Math.abs(b[1] - a[1]), min: 0 }];
  return [];
}
function setProfile(step: Record<string, unknown>, path: string, v: number) {
  const st = step as unknown as Profiled, parts = path.split('.');
  if (parts[0] === 'regions') { const o = st.regions![Number(parts[1])].oval!; o.rx = o.ry = v / 2; return; }
  const [a, b] = st.points;
  if (st.kind === 'circle') {
    // Giữ hướng bán kính cũ, chỉ đổi độ dài.
    const r = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    st.points[1] = [a[0] + (b[0] - a[0]) / r * v / 2, a[1] + (b[1] - a[1]) / r * v / 2];
  } else {
    const half = st.kind === 'ellipse' ? v / 2 : v, k = parts[1] === 'w' ? 0 : 1;
    const next: [number, number] = [b[0], b[1]];
    next[k] = a[k] + (Math.sign(b[k] - a[k]) || 1) * half;
    st.points[1] = next;
  }
}
// Gán giá trị mới cho các thông số; kiểm tra số hợp lệ, số nguyên và giới hạn.
export function withParams(step: Step, values: Record<string, number>): Step {
  const known = new Map(paramsOf(step).map(q => [q.path, q]));
  const next = structuredClone(step) as unknown as Record<string, unknown>;
  for (const [path, v] of Object.entries(values)) {
    const q = known.get(path);
    if (!q) throw Error('Thông số không thuộc bước này.');
    if (!Number.isFinite(v) || Math.abs(v) > 100000) throw Error(`${q.label}: hãy nhập số trong khoảng ±100.000.`);
    if (q.integer && !Number.isInteger(v)) throw Error(`${q.label} phải là số nguyên.`);
    if (q.min !== undefined && (q.min === 0 ? v <= 0 : v < q.min)) throw Error(`${q.label} phải ${q.min === 0 ? 'lớn hơn 0' : 'từ ' + q.min + ' trở lên'}.`);
    if (q.max !== undefined && v > q.max) throw Error(`${q.label} không được vượt ${q.max}.`);
    const nested = /^(sections\.\d+\.outline|outline)\.(profile\.[dwh])$/.exec(path);
    if (nested) { setProfile(get(next,nested[1]) as Record<string,unknown>,nested[2],v); continue; }
    if (path.startsWith('profile.') || /^regions\.\d+\.d$/.test(path)) { setProfile(next, path, v); continue; }
    const keys = path.split('.'), last = keys.pop()!;
    const holder = keys.reduce<Record<string, unknown>>((o, k) => o[k] as Record<string, unknown>, next);
    holder[last] = v;
  }
  return next as unknown as Step;
}
// Bước còn được bước nào phía sau dùng tới không (để chặn xóa bước gây gãy lịch sử).
export function dependentsOf(steps: Step[], i: number): string[] {
  const s = steps[i];
  if (!s) return [];
  return steps.slice(i + 1).filter(t => readsOf(t).some(b => creates(s, b))).map(t => t.name);
}
