// Thiết lập giao diện lưu trên máy: bên đặt thanh công cụ (thuận tay trái), cách dùng bút,
// chủ đề sáng tối và nhãn kích thước.
import { isLengthUnit, type LengthUnit } from './cad/units.ts';
// unit: đơn vị hiển thị số đo; mô hình luôn lưu theo mm.
export type UiPrefs = { handed: 'right' | 'left'; penOnly: boolean; theme: 'light' | 'dark'; dims: boolean; unit: LengthUnit };
export const UI_PREFS_KEY = 'my3d.uiPrefs';
export const defaultUiPrefs = (): UiPrefs => ({ handed: 'right', penOnly: false, theme: 'light', dims: true, unit: 'mm' });

export function sanitizeUiPrefs(value: unknown): UiPrefs {
  const out = defaultUiPrefs();
  if (!value || typeof value !== 'object') return out;
  const v = value as Record<string, unknown>;
  if (v.handed === 'left') out.handed = 'left';
  if (v.penOnly === true) out.penOnly = true;
  if (v.theme === 'dark') out.theme = 'dark';
  if (v.dims === false) out.dims = false;
  if (isLengthUnit(v.unit)) out.unit = v.unit;
  return out;
}

type Store = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
export async function loadUiPrefs(store: Store): Promise<UiPrefs> {
  try { const raw = await store.getItem(UI_PREFS_KEY); return sanitizeUiPrefs(raw ? JSON.parse(raw) : null); }
  catch { return defaultUiPrefs(); }
}
export const saveUiPrefs = (store: Store, prefs: UiPrefs) => store.setItem(UI_PREFS_KEY, JSON.stringify(sanitizeUiPrefs(prefs)));

// Đặt hai bên trái phải theo tay thuận: bên công cụ chính và bên bảng phụ.
export const sides = (prefs: UiPrefs) => prefs.handed === 'left' ? { tools: 'right' as const, extra: 'left' as const } : { tools: 'left' as const, extra: 'right' as const };
