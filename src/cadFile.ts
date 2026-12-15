// Định dạng tệp .my3d đầy đủ CAD: lưu tên, đơn vị, các bước lịch sử theo thứ tự
// và dữ liệu nhập (BREP, STEP, STL) để dựng lại ngoại tuyến bằng cùng bộ dựng hình.
// Tệp chỉ chứa bước lịch sử; hình học được tính lại khi mở, không lưu lưới hiển thị.
import type { Cutter } from './kernel/OcctAdapter.ts';
import type { Rail } from './loftRail.ts';
import { MAX_TEXT } from './textOutline.ts';
import type { Step, Summary } from './kernel/replay';
import { decodeBase64 } from './kernel/transfer.ts';
import { sanitizeProject } from './model.ts';
import { migrateV1ToV2 } from './cad/schema.ts';
import { sanitizeItems, type ItemState } from './itemState.ts';
import { sanitizeDraft, type SketchDraft } from './sketchDoc.ts';
import { profileFromRegion, type RegionData } from './profiles.ts';
import { sanitizePlane } from './sketchPlane.ts';

export const CAD_FILE_FORMAT = 'my3d-cad';
export const CAD_FILE_VERSION = 1;
// Giới hạn đọc tệp; dữ liệu bước còn phải vừa bộ nhớ tự lưu trên máy.
export const MAX_CAD_FILE_BYTES = 32 * 1024 * 1024;
export const MAX_LOCAL_CAD_CHARS = 900000;
export const MAX_CAD_STEPS = 256;
export const MAX_CAD_BODIES = 128;
const LIMIT = 100000;

export type BodyRecord = { bodyId: string; name: string; volumeMm3: number; boundingBox: { min: [number, number, number]; max: [number, number, number] } };
export type CadDocument = { name: string; unit: 'mm'; steps: Step[]; bodies?: BodyRecord[]; items?: ItemState; sketch?: SketchDraft };
export type OpenResult =
  | { ok: true; kind: 'cad' | 'basic'; document: CadDocument }
  | { ok: false; error: string };

class FileError extends Error {}
const fail = (message: string): never => { throw new FileError(message); };
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function text(v: unknown, label: string, max = 200): string {
  if (typeof v !== 'string' || !v.trim() || v.length > max) fail(label + ' không hợp lệ.');
  return (v as string).trim();
}
function id(v: unknown, label: string): string {
  if (typeof v !== 'string' || !v.length || v.length > 160 || /[\u0000-\u001f]/.test(v)) fail(label + ' không hợp lệ.');
  return v as string;
}
function num(v: unknown, label: string, min = -LIMIT, max = LIMIT): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(label + ' phải là số hữu hạn trong giới hạn cho phép.');
  return v as number;
}
const positive = (v: unknown, label: string) => { const n = num(v, label, 0, LIMIT); if (n <= 0) fail(label + ' phải lớn hơn 0.'); return n; };
function int(v: unknown, label: string, min: number, max: number): number {
  const n = num(v, label, min, max); if (!Number.isInteger(n)) fail(label + ' phải là số nguyên.'); return n;
}
function bool(v: unknown, label: string, fallback?: boolean): boolean {
  if (v === undefined && fallback !== undefined) return fallback;
  if (typeof v !== 'boolean') fail(label + ' không hợp lệ.'); return v as boolean;
}
function vec3(v: unknown, label: string, unit = false): [number, number, number] {
  if (!Array.isArray(v) || v.length !== 3) fail(label + ' cần đúng ba tọa độ.');
  const r = (v as unknown[]).map(n => num(n, label)) as [number, number, number];
  if (unit && Math.hypot(...r) < 1e-9) fail(label + ' phải khác vectơ không.');
  return r;
}
function points(v: unknown, label: string, max: number): [number, number][] {
  if (!Array.isArray(v) || v.length > max) fail(label + ' có số điểm không hợp lệ.');
  return (v as unknown[]).map(p => {
    if (!Array.isArray(p) || p.length !== 2) fail(label + ' có điểm không hợp lệ.');
    return [num((p as unknown[])[0], label), num((p as unknown[])[1], label)] as [number, number];
  });
}
const shapes = ['polygon', 'rectangle', 'circle', 'ellipse'] as const;
function shape(v: unknown): typeof shapes[number] {
  if (!shapes.includes(v as typeof shapes[number])) fail('Loại biên dạng không hợp lệ.'); return v as typeof shapes[number];
}
function outline(v: unknown) {
  if (!isObject(v)) fail('Biên dạng không hợp lệ.');
  const o = v as Record<string, unknown>; const kind = shape(o.kind);
  const pts = points(o.points, 'Biên dạng', 256);
  if (pts.length < (kind === 'polygon' ? 3 : 2)) fail('Biên dạng chưa đủ điểm.');
  return { kind, points: pts };
}
function plane(v: unknown) {
  if (!isObject(v)) fail('Mặt phẳng không hợp lệ.');
  const p = v as Record<string, unknown>;
  return { origin: vec3(p.origin, 'Gốc mặt phẳng'), normal: vec3(p.normal, 'Pháp tuyến', true), xAxis: vec3(p.xAxis, 'Trục X mặt phẳng', true) };
}
// Vùng kín nhiều biên: biên ngoài hoặc đường tròn, kèm tối đa 32 lỗ đa giác.
function regions(v: unknown) {
  if (!Array.isArray(v) || !v.length || v.length > 32) fail('Danh sách vùng kín không hợp lệ.');
  return (v as unknown[]).map(r => {
    if (!isObject(r)) fail('Vùng kín không hợp lệ.');
    const o = r as Record<string, unknown>;
    const out: RegionData = { outer: points(o.outer, 'Biên vùng kín', 256) };
    if (o.holes !== undefined) {
      if (!Array.isArray(o.holes) || o.holes.length > 32) fail('Lỗ của vùng kín không hợp lệ.');
      out.holes = (o.holes as unknown[]).map(h => points(h, 'Lỗ của vùng kín', 256));
    }
    if (o.oval !== undefined) {
      if (!isObject(o.oval)) fail('Đường tròn của vùng kín không hợp lệ.');
      const e = o.oval as Record<string, unknown>;
      out.oval = { cx: num(e.cx, 'Tâm vùng kín'), cy: num(e.cy, 'Tâm vùng kín'), rx: positive(e.rx, 'Bán kính vùng kín'), ry: positive(e.ry, 'Bán kính vùng kín') };
    }
    try { profileFromRegion(out, 'kiem-tra'); } catch (e) { fail(e instanceof Error ? e.message : 'Vùng kín không hợp lệ.'); }
    return out;
  });
}
const modes = ['new', 'union', 'subtract', 'intersect'] as const;
function options(s: Record<string, unknown>) {
  const out: { mode?: typeof modes[number]; target?: string } = {};
  if (s.mode !== undefined) { if (!modes.includes(s.mode as typeof modes[number])) fail('Chế độ kết hợp không hợp lệ.'); out.mode = s.mode as typeof modes[number]; }
  if (s.target !== undefined) out.target = id(s.target, 'Vật thể đích');
  return out;
}
function bodyIds(v: unknown): string[] {
  if (!Array.isArray(v) || !v.length || v.length > MAX_CAD_BODIES) fail('Danh sách vật thể không hợp lệ.');
  return (v as unknown[]).map(x => id(x, 'Mã vật thể'));
}

// Dấu nhận dạng cạnh hoặc mặt: chỉ nhận vectơ đơn vị hợp lệ, sai thì bỏ (không chặn mở tệp).
import { readSignature as topoSig } from './topoRef.ts';

const otherFace = (v: unknown) => isObject(v) ? { bodyId: id((v as Record<string, unknown>).bodyId, 'Vật thể chứa mặt đích'), ...picked(v) } : fail('Mặt đích không hợp lệ.');
// Nét chia: một hình kín, hoặc một nét mở từ 2 đến 64 điểm.
function cutter(v: unknown): Cutter {
  if (!isObject(v)) return fail('Nét chia không hợp lệ.');
  const c = v as Record<string, unknown>, at = c.plane !== undefined ? { plane: framed(c.plane) } : {};
  if (c.outline !== undefined) return { outline: outline(c.outline), ...at };
  return { ...rail(v), ...at };
}
// Nét mở: đường gấp khúc, cung qua ba điểm hoặc đường cong trơn.
function rail(v: unknown): Rail {
  if (!isObject(v)) return fail('Đường dẫn không hợp lệ.');
  const c = v as Record<string, unknown>, path = points(c.path, 'Nét dẫn', 64);
  if (path.length < 2 || (c.curve !== undefined && c.curve !== 'arc' && c.curve !== 'spline') || (c.curve === 'arc' && path.length !== 3)) fail('Nét dẫn không hợp lệ.');
  return { path, ...(c.curve ? { curve: c.curve as 'arc' | 'spline' } : {}) };
}
// Mặt phẳng tùy chỉnh, chuẩn hóa về hệ trục trực chuẩn.
const framed = (v: unknown) => sanitizePlane(plane(v)) ?? fail('Mặt phẳng phác thảo không hợp lệ.');
// Cạnh hoặc mặt đã chọn: chỉ số và dấu nhận dạng.
function picked(v: unknown) {
  const r = isObject(v) ? v as Record<string, unknown> : fail('Cạnh hoặc mặt đã chọn không hợp lệ.'), ref = topoSig(r.ref);
  return { index: int(r.index, 'Chỉ số mặt hoặc cạnh', 0, 1000000), ...(ref ? { ref } : {}) };
}
function morePicks(v: unknown) {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > 63) fail('Danh sách cạnh hoặc mặt thêm không hợp lệ.');
  return (v as unknown[]).length ? (v as unknown[]).map(picked) : undefined;
}

// Chuẩn hóa một bước: chỉ giữ các trường bộ dựng hình sử dụng, loại bỏ trường lạ.
// Giữ cờ tạm tắt và điểm dừng.
export function sanitizeStep(raw: unknown): Step {
  const step = sanitizeStepBody(raw), s = raw as Record<string, unknown>;
  if (s.suppressed === true) step.suppressed = true;
  if (s.stop === true) step.stop = true;
  if (isObject(s.exprs)) {
    const entries = Object.entries(s.exprs as Record<string, unknown>).filter(([k, v]) => /^[A-Za-z]+(\.[A-Za-z0-9]+)*$/.test(k) && k.length <= 40 && typeof v === 'string' && v.trim() && v.length <= 200).slice(0, 160);
    if (entries.length) step.exprs = Object.fromEntries(entries) as Record<string, string>;
  }
  return step;
}
function sanitizeStepBody(raw: unknown): Step {
  if (!isObject(raw)) fail('Bước lịch sử không hợp lệ.');
  const s = raw as Record<string, unknown>;
  const head = { id: id(s.id, 'Mã bước'), name: text(s.name, 'Tên bước') };
  const suppressed = false;
  switch (s.type) {
    case 'primitive': {
      const kinds = ['box', 'cylinder', 'sphere', 'cone', 'torus'];
      if (!kinds.includes(s.kind as string)) fail('Loại khối cơ bản không hợp lệ.');
      return { ...head, type: 'primitive', suppressed, kind: s.kind as 'box', width: positive(s.width, 'Chiều rộng'), height: positive(s.height, 'Chiều cao'), depth: positive(s.depth, 'Chiều sâu'),
        position: vec3(s.position, 'Vị trí'), rotationDeg: vec3(s.rotationDeg, 'Góc xoay'), outputBodyId: id(s.outputBodyId, 'Mã khối tạo ra') };
    }
    case 'boolean': {
      if (!['union', 'subtract', 'intersect'].includes(s.operation as string)) fail('Phép kết hợp không hợp lệ.');
      return { ...head, type: 'boolean', suppressed, operation: s.operation as 'union', targetBodyId: id(s.targetBodyId, 'Vật thể đích'), toolBodyIds: bodyIds(s.toolBodyIds), keepOriginals: bool(s.keepOriginals, 'Tùy chọn giữ khối gốc', false) };
    }
    case 'transformAxes': {
      const f = vec3(s.scaleAxes, 'Tỷ lệ theo trục');
      if (f.some(v => v <= 0 || v > 1000)) fail('Tỷ lệ theo trục phải lớn hơn 0 và không quá 1.000.');
      const step: Extract<Step, { type: 'transformAxes' }> = { ...head, type: 'transformAxes', bodyIds: bodyIds(s.bodyIds), translationMm: vec3(s.translationMm, 'Độ dịch'), rotationDeg: vec3(s.rotationDeg, 'Góc xoay'), pivotMm: vec3(s.pivotMm, 'Tâm xoay'), scaleAxes: f, copy: bool(s.copy, 'Tùy chọn sao chép') };
      if (s.axisRotation !== undefined) {
        if (!isObject(s.axisRotation)) fail('Trục xoay không hợp lệ.');
        const r = s.axisRotation as Record<string, unknown>;
        step.axisRotation = { origin: vec3(r.origin, 'Gốc trục xoay'), direction: vec3(r.direction, 'Hướng trục xoay', true), deg: num(r.deg, 'Góc xoay quanh trục', -360, 360) };
      }
      return step;
    }
    case 'transform':
      return { ...head, type: 'transform', suppressed, bodyIds: bodyIds(s.bodyIds), translationMm: vec3(s.translationMm, 'Độ dịch'), rotationDeg: vec3(s.rotationDeg, 'Góc xoay'),
        pivotMm: vec3(s.pivotMm, 'Tâm xoay'), scaleFactor: positive(s.scaleFactor, 'Tỷ lệ'), copy: bool(s.copy, 'Tùy chọn sao chép') };
    case 'mirror':
      return { ...head, type: 'mirror', suppressed, bodyIds: bodyIds(s.bodyIds), plane: plane(s.plane), mergeResult: bool(s.mergeResult, 'Tùy chọn gộp', false) };
    case 'patternLinear': {
      const step: Extract<Step, { type: 'patternLinear' }> = { ...head, type: 'patternLinear', suppressed, bodyIds: bodyIds(s.bodyIds), direction: vec3(s.direction, 'Hướng dãy', true),
        count: int(s.count, 'Số lượng', 1, 128), spacingMm: num(s.spacingMm, 'Bước dãy') };
      if (s.secondDirection !== undefined) step.secondDirection = vec3(s.secondDirection, 'Hướng thứ hai', true);
      if (s.secondCount !== undefined) step.secondCount = int(s.secondCount, 'Số lượng thứ hai', 1, 128);
      if (s.secondSpacingMm !== undefined) step.secondSpacingMm = num(s.secondSpacingMm, 'Bước thứ hai');
      return step;
    }
    case 'patternCircular':
      return { ...head, type: 'patternCircular', suppressed, bodyIds: bodyIds(s.bodyIds), axisOrigin: vec3(s.axisOrigin, 'Gốc trục'), axisDirection: vec3(s.axisDirection, 'Hướng trục', true),
        count: int(s.count, 'Số lượng', 1, 128), totalAngleDeg: num(s.totalAngleDeg, 'Góc dãy', -360, 360) };
    case 'splitBody':
      return { ...head, type: 'splitBody', suppressed, bodyId: id(s.bodyId, 'Vật thể'), plane: plane(s.plane), keepBoth: bool(s.keepBoth, 'Tùy chọn giữ hai phần', true) };
    case 'fillet': case 'chamfer': case 'shell': case 'offsetFace':
    {
      const step: Extract<Step, { type: 'fillet' | 'chamfer' | 'shell' | 'offsetFace' }> = { ...head, type: s.type as 'fillet', bodyId: id(s.bodyId, 'Vật thể'), index: int(s.index, 'Chỉ số mặt hoặc cạnh', 0, 1000000), value: num(s.value, 'Giá trị') };
      const ref = topoSig(s.ref);
      if (ref) step.ref = ref;
      const more = morePicks(s.more);
      if (more) step.more = more;
      if (s.value2 !== undefined && (s.type === 'chamfer' || s.type === 'fillet')) step.value2 = positive(s.value2, s.type === 'fillet' ? 'Bán kính cuối cạnh' : 'Khoảng vát thứ hai');
      if (s.outward === true && s.type === 'shell') step.outward = true;
      return step;
    }
    case 'draft': {
      const more = morePicks(s.more), value = num(s.value, 'Góc dốc', -89, 89);
      if (!value) fail('Góc dốc phải khác 0.');
      return { ...head, type: 'draft', bodyId: id(s.bodyId, 'Vật thể'), ...picked(s), ...(more ? { more } : {}), value, neutral: picked(s.neutral) };
    }
    case 'removeFace': {
      const more = morePicks(s.more);
      return { ...head, type: 'removeFace', bodyId: id(s.bodyId, 'Vật thể'), ...picked(s), ...(more ? { more } : {}) };
    }
    case 'hole':
      if (!Array.isArray(s.at) || s.at.length !== 2) fail('Vị trí lỗ không hợp lệ.');
      return { ...head, type: 'hole', bodyId: id(s.bodyId, 'Vật thể'), ...picked(s), at: [num((s.at as unknown[])[0], 'Vị trí lỗ'), num((s.at as unknown[])[1], 'Vị trí lỗ')],
        diameter: positive(s.diameter, 'Đường kính lỗ'), value: positive(s.value, 'Chiều sâu lỗ'), ...(s.through === true ? { through: true } : {}) };
    case 'extrude': case 'revolve': {
      const step: Extract<Step, { type: 'extrude' | 'revolve' }> = { ...head, type: s.type, points: points(s.points, 'Biên dạng', 256), value: num(s.value, 'Giá trị'), ...options(s) };
      if (s.kind !== undefined) step.kind = shape(s.kind);
      if (s.symmetric !== undefined) step.symmetric = bool(s.symmetric, 'Tùy chọn đối xứng');
      if (s.z !== undefined) step.z = num(s.z, 'Cao độ');
      if (s.regions !== undefined) step.regions = regions(s.regions);
      if (s.plane !== undefined) { const p = plane(s.plane); if (!sanitizePlane(p)) fail('Mặt phẳng phác thảo không hợp lệ.'); step.plane = sanitizePlane(p); }
      if (s.type === 'extrude') {
        if (s.second !== undefined) { const v = num(s.second, 'Khoảng đùn phía ngược'); if (v < 0) fail('Khoảng đùn phía ngược không được âm.'); if (v > 0) step.second = v; }
        if (s.through === true) step.through = true;
        if (s.taper !== undefined) { const v = num(s.taper, 'Góc nghiêng', -89, 89); if (v) step.taper = v; }
        if (s.until !== undefined) {
          if (!isObject(s.until)) fail('Mặt đích để đùn tới không hợp lệ.');
          const u = s.until as Record<string, unknown>, ref = topoSig(u.ref);
          step.until = { bodyId: id(u.bodyId, 'Vật thể chứa mặt đích'), index: int(u.index, 'Chỉ số mặt đích', 0, 1000000), ...(ref ? { ref } : {}) };
        }
      }
      return step;
    }
    case 'loft': {
      if (!Array.isArray(s.sections) || s.sections.length < 2 || s.sections.length > 12) fail('Số mặt cắt không hợp lệ.');
      const sections = (s.sections as unknown[]).map(sec => {
        if (!isObject(sec)) fail('Mặt cắt không hợp lệ.');
        const r = sec as Record<string, unknown>;
        return { outline: outline(r.outline), z: num(r.z, 'Cao độ mặt cắt'), ...(r.plane !== undefined ? { plane: framed(r.plane) } : {}) };
      });
      if (s.guides !== undefined && (!Array.isArray(s.guides) || !s.guides.length || s.guides.length > 2)) fail('Đường dẫn phụ không hợp lệ.');
      return { ...head, type: 'loft', sections, ruled: bool(s.ruled, 'Kiểu nối'), ...(s.centre !== undefined ? { centre: rail(s.centre) } : {}), ...(s.guides !== undefined ? { guides: (s.guides as unknown[]).map(rail) } : {}), ...options(s) };
    }
    case 'sweep': {
      if (s.edges !== undefined) {
        const e = isObject(s.edges) ? s.edges as Record<string, unknown> : fail('Chuỗi cạnh dẫn không hợp lệ.');
        if (!Array.isArray(e.items) || !e.items.length || e.items.length > 64) fail('Chuỗi cạnh dẫn phải có từ 1 đến 64 cạnh.');
        return { ...head, type: 'sweep', outline: outline(s.outline), path: [], edges: { bodyId: id(e.bodyId, 'Vật thể chứa đường dẫn'), items: (e.items as unknown[]).map(picked) }, ...options(s) };
      }
      const path = points(s.path, 'Đường dẫn', 64);
      if (path.length < 2) fail('Đường dẫn cần ít nhất hai điểm.');
      if (s.curve !== undefined && s.curve !== 'arc' && s.curve !== 'spline') fail('Loại đường dẫn không hợp lệ.');
      if (s.curve === 'arc' && path.length !== 3) fail('Cung dẫn cần đúng ba điểm.');
      return { ...head, type: 'sweep', outline: outline(s.outline), path, ...(s.curve ? { curve: s.curve as 'arc' | 'spline' } : {}), ...options(s) };
    }
    case 'splitFace': {
      const more = morePicks(s.more);
      return { ...head, type: 'splitFace', bodyId: id(s.bodyId, 'Vật thể'), ...picked(s), ...(more ? { more } : {}), cutter: cutter(s.cutter) };
    }
    case 'splitBy':
      return { ...head, type: 'splitBy', bodyId: id(s.bodyId, 'Vật thể'), ...(s.tool !== undefined ? { tool: otherFace(s.tool) } : { cutter: cutter(s.cutter) }) };
    case 'replaceFace':
      return { ...head, type: 'replaceFace', bodyId: id(s.bodyId, 'Vật thể'), ...picked(s), toFace: otherFace(s.toFace) };
    case 'text': {
      if (typeof s.text !== 'string' || !s.text.trim() || [...s.text].length > MAX_TEXT) fail('Nội dung chữ không hợp lệ.');
      if (!Array.isArray(s.at) || s.at.length !== 2) fail('Vị trí chữ không hợp lệ.');
      return { ...head, type: 'text', text: s.text as string, size: positive(s.size, 'Chiều cao chữ'), value: num(s.value, 'Chiều dày chữ'), at: [num((s.at as unknown[])[0], 'Vị trí chữ'), num((s.at as unknown[])[1], 'Vị trí chữ')],
        ...(s.z !== undefined ? { z: num(s.z, 'Cao độ') } : {}), ...(s.plane !== undefined ? { plane: framed(s.plane) } : {}), ...options(s) };
    }
    case 'helix':
      return { ...head, type: 'helix', outline: outline(s.outline), pitch: positive(s.pitch, 'Bước xoắn'), turns: positive(s.turns, 'Số vòng'), ...(s.left === true ? { left: true } : {}), ...(s.plane !== undefined ? { plane: framed(s.plane) } : {}), ...options(s) };
    case 'thread':
      return { ...head, type: 'thread', bodyId: id(s.bodyId, 'Vật thể'), ...picked(s), value: positive(s.value, 'Chiều dài ren'), pitch: positive(s.pitch, 'Bước ren'), depth: positive(s.depth, 'Chiều sâu ren'), ...(s.left === true ? { left: true } : {}), ...(s.flip === true ? { flip: true } : {}) };
    case 'import': {
      if (!['step', 'brep', 'stl'].includes(s.format as string)) fail('Định dạng dữ liệu nhập không hợp lệ.');
      if (!Array.isArray(s.chunks) || !s.chunks.length || s.chunks.length > 64) fail('Dữ liệu nhập không đầy đủ.');
      const chunks = (s.chunks as unknown[]).map(c => {
        if (typeof c !== 'string') fail('Dữ liệu nhập không hợp lệ.');
        try { decodeBase64(c as string); } catch { fail('Dữ liệu nhập bị hỏng.'); }
        return c as string;
      });
      if (s.outputBodyId !== undefined) {
        if (s.format !== 'brep') fail('Khối hợp nhất phải có dữ liệu BREP.');
        return { ...head, type: 'import', format: 'brep', chunks, outputBodyId: id(s.outputBodyId, 'Vật thể') };
      }
      return { ...head, type: 'import', format: s.format as 'step', chunks };
    }
    case 'delete':
      return { ...head, type: 'delete', bodyId: id(s.bodyId, 'Vật thể') };
    default:
      return fail('Loại bước "' + String(s.type).slice(0, 40) + '" chưa được hỗ trợ.');
  }
}

// Kiểm tra mã bước duy nhất và mọi tham chiếu vật thể trỏ tới khối đã có ở bước trước.
// Khối tạo bởi nhập tệp hoặc sao chép theo dãy có mã do bộ dựng hình đặt theo tiền tố.
export function checkReferences(steps: Step[]): void {
  const exact = new Set<string>(), prefixes = new Set<string>(), removed = new Set<string>(), seen = new Set<string>();
  const exists = (b: string) => !removed.has(b) && (exact.has(b) || [...prefixes].some(p => b.startsWith(p)));
  const need = (b: string, i: number) => { if (!exists(b)) fail('Bước ' + (i + 1) + ' tham chiếu vật thể chưa tồn tại.'); };
  const drop = (b: string) => { exact.delete(b); removed.add(b); };
  const add = (b: string) => { exact.add(b); removed.delete(b); };
  steps.forEach((s, i) => {
    if (seen.has(s.id)) fail('Mã bước bị trùng ở bước ' + (i + 1) + '.');
    seen.add(s.id);
    switch (s.type) {
      case 'primitive': add(s.outputBodyId); break;
      case 'import':
        if (s.outputBodyId) {
          if (exists(s.outputBodyId)) fail('Trùng mã khối hợp nhất.');
          add(s.outputBodyId);
        } else prefixes.add(s.id + ':nhap:');
        break;
      case 'boolean':
        need(s.targetBodyId, i); s.toolBodyIds.forEach(b => need(b, i));
        if (s.toolBodyIds.includes(s.targetBodyId)) fail('Bước ' + (i + 1) + ' dùng cùng một vật thể làm đích và công cụ.');
        if (s.keepOriginals) add(s.id + ':body:0'); else s.toolBodyIds.forEach(drop);
        break;
      case 'delete': need(s.bodyId, i); drop(s.bodyId); break;
      case 'transform': case 'transformAxes': s.bodyIds.forEach(b => need(b, i)); if (s.copy) s.bodyIds.forEach((_, k) => add(s.id + ':body:' + k)); break;
      case 'mirror': s.bodyIds.forEach(b => need(b, i)); if (!s.mergeResult) s.bodyIds.forEach((_, k) => add(s.id + ':body:' + k)); break;
      case 'patternLinear': case 'patternCircular': s.bodyIds.forEach(b => need(b, i)); prefixes.add(s.id + ':body:'); break;
      case 'splitBody': need(s.bodyId, i); drop(s.bodyId); add(s.id + ':body:0'); if (s.keepBoth) add(s.id + ':body:1'); break;
      case 'splitBy': need(s.bodyId, i); if (s.tool) { if (s.tool.bodyId === s.bodyId) fail('Bước ' + (i + 1) + ' dùng mặt của chính vật thể để chia.'); need(s.tool.bodyId, i); } drop(s.bodyId); prefixes.add(s.id + ':body:'); break;
      case 'replaceFace': need(s.bodyId, i); need(s.toFace.bodyId, i); break;
      case 'fillet': case 'chamfer': case 'shell': case 'offsetFace': case 'draft': case 'removeFace': case 'hole': case 'thread': case 'splitFace': need(s.bodyId, i); break;
      case 'extrude': case 'revolve': case 'loft': case 'sweep': case 'helix': case 'text':
        if (s.type === 'sweep' && s.edges) need(s.edges.bodyId, i);
        if (s.type === 'extrude' && s.until) need(s.until.bodyId, i);
        if ((s.mode ?? 'new') === 'new') prefixes.add(s.id + ':body:');
        else { if (!s.target) fail('Bước ' + (i + 1) + ' thiếu vật thể đích.'); need(s.target!, i); }
        break;
    }
  });
}

function bodyRecords(v: unknown): BodyRecord[] | undefined {
  if (!Array.isArray(v) || v.length > MAX_CAD_BODIES) return undefined;
  try {
    return v.map(b => {
      if (!isObject(b) || !isObject(b.boundingBox)) fail('');
      const box = b.boundingBox as Record<string, unknown>;
      return { bodyId: id(b.bodyId, 'Mã khối'), name: text(b.name, 'Tên khối'), volumeMm3: num(b.volumeMm3, 'Thể tích', -1e15, 1e15),
        boundingBox: { min: vec3(box.min, 'Hộp bao'), max: vec3(box.max, 'Hộp bao') } };
    });
  } catch { return undefined; }
}

export function summarizeBodies(bodies: Summary[]): BodyRecord[] {
  return bodies.map(b => ({ bodyId: b.bodyId, name: b.name, volumeMm3: b.volumeMm3, boundingBox: { min: [...b.boundingBox.min] as [number, number, number], max: [...b.boundingBox.max] as [number, number, number] } }));
}

export function serializeCadDocument(doc: CadDocument, savedAt = new Date()): string {
  const steps = doc.steps.map(sanitizeStep);
  checkReferences(steps);
  const body = { format: CAD_FILE_FORMAT, version: CAD_FILE_VERSION, app: 'My3D', name: text(doc.name, 'Tên dự án', 80), unit: 'mm',
    savedAt: savedAt.toISOString(), stepCount: steps.length, steps, bodies: doc.bodies ? summarizeBodies(doc.bodies as Summary[]) : undefined, items: doc.items ? sanitizeItems(doc.items) : undefined, sketch: doc.sketch?.strokes.length || doc.sketch?.plane ? sanitizeDraft(doc.sketch) : undefined };
  const json = JSON.stringify(body);
  if (json.length > MAX_CAD_FILE_BYTES) fail('Tệp CAD vượt giới hạn 32 MB.');
  return json;
}

function stepsFromBasic(value: unknown): Step[] {
  const project = sanitizeProject(value);
  if (!project) fail('Tệp dự án cơ bản không hợp lệ.');
  if (project!.solids.length > MAX_CAD_BODIES) fail('Dự án cơ bản có hơn ' + MAX_CAD_BODIES + ' khối, chưa thể chuyển sang CAD.');
  return migrateV1ToV2(project!).features.filter((f): f is Extract<Step, { type: 'primitive' }> => f.type === 'primitive');
}

// Đọc và kiểm tra toàn bộ tệp trước khi dựng thử. Không thay đổi dữ liệu nào khi lỗi.
export function parseMy3dFile(content: string, byteLength = content.length): OpenResult {
  try {
    if (!Number.isFinite(byteLength) || byteLength <= 0) fail('Tệp rỗng.');
    if (byteLength > MAX_CAD_FILE_BYTES || content.length > MAX_CAD_FILE_BYTES) fail('Tệp vượt giới hạn 32 MB.');
    let data: unknown;
    try { data = JSON.parse(content); } catch { fail('Tệp bị hỏng hoặc chưa được lưu đầy đủ.'); }
    if (!isObject(data)) fail('Tệp không phải dự án My3D.');
    const d = data as Record<string, unknown>;
    if (d.format === undefined && d.version === 1 && Array.isArray(d.solids)) {
      const steps = stepsFromBasic(d);
      return { ok: true, kind: 'basic', document: { name: text(d.name, 'Tên dự án', 80), unit: 'mm', steps } };
    }
    if (d.format !== CAD_FILE_FORMAT) fail('Tệp không phải dự án My3D.');
    if (typeof d.version !== 'number' || !Number.isInteger(d.version) || d.version < 1) fail('Phiên bản định dạng không hợp lệ.');
    if ((d.version as number) > CAD_FILE_VERSION) fail('Tệp được tạo bởi phiên bản My3D mới hơn. Hãy cập nhật ứng dụng để mở.');
    if (d.unit !== 'mm') fail('Đơn vị trong tệp chưa được hỗ trợ.');
    if (!Array.isArray(d.steps)) fail('Tệp thiếu danh sách bước.');
    if ((d.steps as unknown[]).length > MAX_CAD_STEPS) fail('Tệp có hơn ' + MAX_CAD_STEPS + ' bước.');
    if (d.stepCount !== undefined && d.stepCount !== (d.steps as unknown[]).length) fail('Số bước không khớp, tệp có thể đã bị cắt.');
    const steps = (d.steps as unknown[]).map((s, i) => {
      try { return sanitizeStep(s); } catch (e) { return fail('Bước ' + (i + 1) + ': ' + (e instanceof FileError ? e.message : 'không hợp lệ.')); }
    });
    checkReferences(steps);
    if (JSON.stringify(steps).length > MAX_LOCAL_CAD_CHARS) fail('Dữ liệu CAD quá lớn để tự lưu trên thiết bị.');
    const document: CadDocument = { name: text(d.name, 'Tên dự án', 80), unit: 'mm', steps, bodies: bodyRecords(d.bodies) };
    if (d.items !== undefined) document.items = sanitizeItems(d.items);
    if (d.sketch !== undefined) document.sketch = sanitizeDraft(d.sketch);
    return { ok: true, kind: 'cad', document };
  } catch (e) {
    return { ok: false, error: e instanceof FileError ? e.message : 'Không đọc được tệp.' };
  }
}

// So sánh kết quả dựng lại với số liệu đã ghi khi lưu tệp.
export function compareBodies(expected: BodyRecord[], actual: Summary[]): string[] {
  const issues: string[] = [];
  if (expected.length !== actual.length) issues.push('Số khối ' + actual.length + ', tệp ghi ' + expected.length + '.');
  for (const e of expected) {
    const a = actual.find(b => b.bodyId === e.bodyId);
    if (!a) { issues.push('Thiếu khối ' + e.name + '.'); continue; }
    const tol = 1e-6 * Math.max(1, Math.abs(e.volumeMm3));
    if (Math.abs(a.volumeMm3 - e.volumeMm3) > tol) issues.push('Thể tích ' + e.name + ' khác bản đã lưu.');
    const box = [...a.boundingBox.min, ...a.boundingBox.max], saved = [...e.boundingBox.min, ...e.boundingBox.max];
    if (box.some((v, i) => Math.abs(v - saved[i]) > 1e-4)) issues.push('Kích thước ' + e.name + ' khác bản đã lưu.');
  }
  return issues;
}
