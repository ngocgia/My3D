// Biến tham số dùng chung và công thức gắn vào thông số của bước lịch sử.
// Bước luôn lưu giá trị số đã tính (bộ dựng chỉ đọc số); công thức nằm trong exprs để tính lại khi biến đổi.
import { evaluateCadExpression } from './cad/units.ts';
import type { Step } from './kernel/replay.ts';
import { paramsOf, withParams } from './historyOps.ts';

export type Variable = { name: string; expr: string };
export const MAX_VARIABLES = 64;
const RESERVED = new Set(['pi', 'mm', 'cm', 'm', 'in', 'ft']);

export function nameError(name: string, existing: Variable[] = []): string | null {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(name)) return 'Tên biến chỉ gồm chữ không dấu, số và dấu gạch dưới, bắt đầu bằng chữ.';
  if (RESERVED.has(name.toLowerCase())) return `"${name}" là tên dành riêng.`;
  if (existing.some(v => v.name === name)) return `Đã có biến "${name}".`;
  return null;
}
export const identifiers = (expr: string) => [...new Set((expr.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []).filter(x => !RESERVED.has(x.toLowerCase())))];
// Biểu thức chỉ là một số thì không cần lưu thành công thức.
export const plainNumber = (text: string) => /^\s*-?\d+([.,]\d+)?\s*$/.test(text) ? Number(text.replace(',', '.')) : null;

export type VarResult = { values: Record<string, number>; errors: Record<string, string> };
// Tính mọi biến theo thứ tự phụ thuộc; biến nằm trong vòng phụ thuộc hoặc dùng biến lỗi bị báo lỗi.
export function evaluateVariables(vars: Variable[]): VarResult {
  const byName = new Map(vars.map(v => [v.name, v])), values: Record<string, number> = {}, errors: Record<string, string> = {};
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (name: string, path: string[]): boolean => {
    if (state.get(name) === 'done') return !(name in errors);
    if (state.get(name) === 'visiting') {
      const cycle = [...path.slice(path.indexOf(name)), name].join(' → ');
      for (const n of path.slice(path.indexOf(name))) errors[n] = 'Vòng phụ thuộc: ' + cycle;
      return false;
    }
    const v = byName.get(name)!;
    state.set(name, 'visiting');
    let ok = true;
    for (const dep of identifiers(v.expr)) {
      if (!byName.has(dep)) { errors[name] ??= `Không có biến "${dep}".`; ok = false; continue; }
      if (!visit(dep, [...path, name])) { errors[name] ??= `Biến "${dep}" đang lỗi.`; ok = false; }
    }
    state.set(name, 'done');
    if (!ok || name in errors) return false;
    const r = evaluateCadExpression(v.expr, 'mm', values);
    if (!r.ok) { errors[name] = r.error; return false; }
    values[name] = r.valueMm;
    return true;
  };
  for (const v of vars) visit(v.name, []);
  return { values, errors };
}

// Tính lại thông số có công thức của mọi bước. Trả về bước mới và lỗi theo mã bước.
export function applyFormulas(steps: Step[], values: Record<string, number>): { steps: Step[]; errors: Record<string, string>; changed: boolean } {
  const errors: Record<string, string> = {};
  let changed = false;
  const next = steps.map(step => {
    if (!step.exprs || !Object.keys(step.exprs).length) return step;
    const vals: Record<string, number> = {};
    for (const [path, expr] of Object.entries(step.exprs)) {
      const r = evaluateCadExpression(expr, 'mm', values);
      if (!r.ok) { errors[step.id] = `${expr}: ${r.error}`; return step; }
      vals[path] = r.valueMm;
    }
    try {
      const updated = withParams(step, vals);
      if (JSON.stringify(updated) !== JSON.stringify(step)) changed = true;
      return updated;
    } catch (e) { errors[step.id] = e instanceof Error ? e.message : 'Công thức không hợp lệ.'; return step; }
  });
  return { steps: next, errors, changed };
}

// Gán thông số cho bước từ chữ người dùng nhập: số thường thì bỏ công thức, còn lại lưu công thức và tính ngay.
export function setFromText(step: Step, texts: Record<string, string>, values: Record<string, number>): Step {
  const labels = new Map(paramsOf(step).map(q => [q.path, q.label]));
  const exprs: Record<string, string> = { ...(step.exprs ?? {}) }, vals: Record<string, number> = {};
  for (const [path, raw] of Object.entries(texts)) {
    const text = raw.trim(), n = plainNumber(text);
    if (n !== null) { vals[path] = n; delete exprs[path]; continue; }
    const r = evaluateCadExpression(text, 'mm', values);
    if (!r.ok) throw Error(`${labels.get(path) ?? path}: ${r.error}`);
    vals[path] = r.valueMm; exprs[path] = text.slice(0, 200);
  }
  const next = withParams(step, vals) as Step & { exprs?: Record<string, string> };
  if (Object.keys(exprs).length) next.exprs = exprs; else delete next.exprs;
  return next;
}

// Biến đang được dùng ở đâu (biến khác hoặc công thức của bước), để chặn xóa.
export function usesOf(name: string, vars: Variable[], steps: Step[]): string[] {
  return [
    ...vars.filter(v => v.name !== name && identifiers(v.expr).includes(name)).map(v => 'biến ' + v.name),
    ...steps.filter(s => Object.values(s.exprs ?? {}).some(e => identifiers(e).includes(name))).map(s => 'bước ' + s.name),
  ];
}
