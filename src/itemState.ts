// Trạng thái quản lý vật thể theo dự án: tên riêng, ẩn hiện, khóa và nhóm.
// Gắn theo mã khối ổn định do bước lịch sử sinh ra, nên còn nguyên qua dựng lại và hoàn tác.
import { sanitizeConstructs, type ConstructItem } from './construct.ts';
import { sanitizePins, type Pin } from './measure.ts';
import { sanitizeDrawing, type DrawingDoc } from './sheets.ts';
import type { Step } from './kernel/replay';

export type BodyMeta = { name?: string; hidden?: boolean; locked?: boolean; groupId?: string };
export type GroupMeta = { id: string; name: string; hidden?: boolean };
// Góc nhìn đã lưu: vị trí máy quay, điểm nhìn, độ phóng (phép chiếu song song) và loại phép chiếu.
export type SavedView = { id: string; name: string; position: [number, number, number]; target: [number, number, number]; zoom: number; flat: boolean };
// variables: biến tham số dùng chung của dự án (tên và biểu thức), lưu cùng dự án và trong tệp.
export type ItemState = { bodies: Record<string, BodyMeta>; groups: GroupMeta[]; constructs?: ConstructItem[]; views?: SavedView[]; variables?: { name: string; expr: string }[]; pins?: Pin[]; drawing?: DrawingDoc };
export const MAX_VIEWS = 16;
export const MAX_ITEM_ENTRIES = 512;
export const MAX_GROUPS = 64;
export const emptyItems = (): ItemState => ({ bodies: {}, groups: [] });

const cleanText = (v: unknown, max = 120) => typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '';
const validId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 160 && !/[\u0000-\u001f]/.test(v);

// Đọc dữ liệu lưu hoặc trong tệp: bỏ mục sai, giữ phần hợp lệ, không ném lỗi.
export function sanitizeItems(value: unknown): ItemState {
  const out = emptyItems();
  if (!value || typeof value !== 'object') return out;
  const v = value as { bodies?: unknown; groups?: unknown; views?: unknown; variables?: unknown };
  const constructs = sanitizeConstructs((value as { constructs?: unknown }).constructs);
  if (constructs.length) out.constructs = constructs;
  const pins = sanitizePins((value as { pins?: unknown }).pins);
  if (pins.length) out.pins = pins;
  const drawing = sanitizeDrawing((value as { drawing?: unknown }).drawing);
  if (drawing) out.drawing = drawing;
  if (Array.isArray(v.variables)) for (const raw of v.variables.slice(0, 64)) {
    const r = raw as Record<string, unknown> | null;
    if (!r || typeof r.name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(r.name) || typeof r.expr !== 'string' || !r.expr.trim() || r.expr.length > 200) continue;
    if ((out.variables ?? []).some(x => x.name === r.name)) continue;
    (out.variables ??= []).push({ name: r.name, expr: r.expr.replace(/[\u0000-\u001f]/g, '') });
  }
  const vec = (a: unknown): [number, number, number] | null => Array.isArray(a) && a.length === 3 && a.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e7) ? [a[0], a[1], a[2]] : null;
  if (Array.isArray(v.views)) for (const raw of v.views.slice(0, MAX_VIEWS)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>, position = vec(r.position), target = vec(r.target);
    if (!validId(r.id) || !position || !target || (out.views ?? []).some(x => x.id === r.id)) continue;
    if (Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2]) < 1e-6) continue;
    const zoom = typeof r.zoom === 'number' && Number.isFinite(r.zoom) && r.zoom > 0 && r.zoom < 1e4 ? r.zoom : 1;
    (out.views ??= []).push({ id: r.id, name: cleanText(r.name, 60) || 'Góc nhìn', position, target, zoom, flat: r.flat === true });
  }
  if (Array.isArray(v.groups)) for (const g of v.groups.slice(0, MAX_GROUPS)) {
    if (!g || !validId(g.id) || out.groups.some(x => x.id === g.id)) continue;
    const group: GroupMeta = { id: g.id, name: cleanText(g.name, 80) || 'Nhóm' };
    if (g.hidden === true) group.hidden = true;
    out.groups.push(group);
  }
  if (v.bodies && typeof v.bodies === 'object' && !Array.isArray(v.bodies)) {
    for (const [id, raw] of Object.entries(v.bodies as Record<string, unknown>).slice(0, MAX_ITEM_ENTRIES)) {
      if (!validId(id) || !raw || typeof raw !== 'object') continue;
      const r = raw as BodyMeta, meta: BodyMeta = {};
      const name = cleanText(r.name);
      if (name) meta.name = name;
      if (r.hidden === true) meta.hidden = true;
      if (r.locked === true) meta.locked = true;
      if (typeof r.groupId === 'string' && out.groups.some(g => g.id === r.groupId)) meta.groupId = r.groupId;
      if (Object.keys(meta).length) out.bodies[id] = meta;
    }
  }
  return out;
}

function patch(state: ItemState, id: string, change: Partial<BodyMeta>): ItemState {
  const meta: BodyMeta = { ...state.bodies[id], ...change };
  for (const k of Object.keys(meta) as (keyof BodyMeta)[]) if (meta[k] === undefined || meta[k] === false || meta[k] === '') delete meta[k];
  const bodies = { ...state.bodies };
  if (Object.keys(meta).length) bodies[id] = meta; else delete bodies[id];
  if (Object.keys(bodies).length > MAX_ITEM_ENTRIES) throw Error('Quá nhiều vật thể có thiết lập riêng.');
  return { ...state, bodies };
}
export const displayName = (state: ItemState, body: { bodyId: string; name: string }) => state.bodies[body.bodyId]?.name ?? body.name;
export const renameBody = (state: ItemState, id: string, name: string) => patch(state, id, { name: cleanText(name) || undefined });
export const setBodyHidden = (state: ItemState, id: string, hidden: boolean) => patch(state, id, { hidden });
export const setBodyLocked = (state: ItemState, id: string, locked: boolean) => patch(state, id, { locked });
export const isLocked = (state: ItemState, id: string) => !!state.bodies[id]?.locked;
export function isHidden(state: ItemState, id: string): boolean {
  const meta = state.bodies[id];
  return !!meta?.hidden || !!(meta?.groupId && state.groups.find(g => g.id === meta.groupId)?.hidden);
}
export const hiddenIds = (state: ItemState, ids: string[]) => ids.filter(id => isHidden(state, id));
// Hiện một khối: bỏ ẩn riêng và nếu nhóm đang ẩn thì đưa khối ra khỏi trạng thái ẩn bằng cách hiện cả nhóm.
export function showBody(state: ItemState, id: string): ItemState {
  let next = setBodyHidden(state, id, false);
  const group = next.bodies[id]?.groupId;
  if (group) next = setGroupHidden(next, group, false);
  return next;
}

export function createGroup(state: ItemState, name: string, id: string): ItemState {
  if (state.groups.length >= MAX_GROUPS) throw Error('Đã đạt giới hạn ' + MAX_GROUPS + ' nhóm.');
  if (!validId(id) || state.groups.some(g => g.id === id)) throw Error('Mã nhóm không hợp lệ.');
  return { ...state, groups: [...state.groups, { id, name: cleanText(name, 80) || 'Nhóm' }] };
}
export function renameGroup(state: ItemState, id: string, name: string): ItemState {
  return { ...state, groups: state.groups.map(g => g.id === id ? { ...g, name: cleanText(name, 80) || g.name } : g) };
}
export function setGroupHidden(state: ItemState, id: string, hidden: boolean): ItemState {
  return { ...state, groups: state.groups.map(g => { if (g.id !== id) return g; const { hidden: _, ...rest } = g; return hidden ? { ...rest, hidden: true } : rest; }) };
}
export function moveToGroup(state: ItemState, ids: string[], groupId: string | null): ItemState {
  if (groupId !== null && !state.groups.some(g => g.id === groupId)) throw Error('Không tìm thấy nhóm.');
  return ids.reduce((s, id) => patch(s, id, { groupId: groupId ?? undefined }), state);
}
// Xóa nhóm chỉ bỏ liên kết, các khối vẫn còn và giữ trạng thái riêng.
export function removeGroup(state: ItemState, id: string): ItemState {
  let next: ItemState = { ...state, groups: state.groups.filter(g => g.id !== id) };
  for (const [body, meta] of Object.entries(state.bodies)) if (meta.groupId === id) next = patch(next, body, { groupId: undefined });
  return next;
}

// So khớp không phân biệt hoa thường và dấu tiếng Việt.
export function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
}
export function filterBodies<T extends { bodyId: string; name: string }>(bodies: T[], state: ItemState, query: string): T[] {
  const q = normalizeSearch(query);
  if (!q) return bodies;
  return bodies.filter(b => normalizeSearch(displayName(state, b)).includes(q) || normalizeSearch(b.name).includes(q));
}

// Các khối mà bước sẽ sửa, dịch hoặc xóa. Sao chép theo dãy hay tạo bản sao không đổi khối nguồn.
export function modifiedBodies(step: Step): string[] {
  switch (step.type) {
    case 'delete': case 'fillet': case 'chamfer': case 'shell': case 'offsetFace': case 'draft': case 'removeFace': case 'hole': case 'thread': case 'splitFace': case 'splitBy': case 'replaceFace': case 'splitBody': return [step.bodyId];
    case 'boolean': return step.keepOriginals ? [] : [step.targetBodyId, ...step.toolBodyIds];
    case 'transform': case 'transformAxes': return step.copy ? [] : step.bodyIds;
    case 'mirror': return step.mergeResult ? step.bodyIds : [];
    case 'extrude': case 'revolve': case 'loft': case 'sweep': case 'helix': case 'text': return (step.mode ?? 'new') !== 'new' && step.target ? [step.target] : [];
    default: return [];
  }
}
export const lockedTargets = (state: ItemState, step: Step) => modifiedBodies(step).filter(id => isLocked(state, id));

// Thêm góc nhìn mới (giới hạn số lượng, bỏ góc cũ nhất khi đầy) hoặc xóa theo mã.
export function addView(state: ItemState, view: SavedView): ItemState {
  const views = [...(state.views ?? []).filter(v => v.id !== view.id), view].slice(-MAX_VIEWS);
  return sanitizeItems({ ...state, views });
}
export function removeView(state: ItemState, id: string): ItemState {
  const views = (state.views ?? []).filter(v => v.id !== id);
  const { views: _old, ...rest } = state;
  return views.length ? { ...rest, views } : rest;
}
