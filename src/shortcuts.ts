// Phím tắt bàn phím ngoài. Chỉ nhận phím khi không gõ chữ trong ô nhập.
export type Shortcut = 'undo' | 'redo' | 'delete' | 'cancel' | 'fit' | 'fitAll' | 'toggleUi';
export type KeyInput = { key: string; ctrl?: boolean; shift?: boolean; alt?: boolean; typing?: boolean };

export function shortcutOf(k: KeyInput): Shortcut | null {
  if (k.typing || k.alt) return null;
  const key = k.key.length === 1 ? k.key.toLowerCase() : k.key;
  if (k.ctrl) {
    if (key === 'z') return k.shift ? 'redo' : 'undo';
    if (key === 'y') return 'redo';
    return null;
  }
  if (key === 'Escape') return 'cancel';
  if (key === 'Delete' || key === 'Backspace') return 'delete';
  if (k.shift) return null;
  if (key === 'f') return 'fit';
  if (key === 'a') return 'fitAll';
  if (key === 'h') return 'toggleUi';
  return null;
}

export const SHORTCUT_HELP: [string, string][] = [
  ['Ctrl + Z', 'Hoàn tác'], ['Ctrl + Y hoặc Ctrl + Shift + Z', 'Làm lại'], ['Delete', 'Xóa khối đang chọn'],
  ['Esc', 'Hủy lệnh hoặc bỏ chọn'], ['F', 'Phóng vừa vật đang chọn'], ['A', 'Phóng vừa tất cả'], ['H', 'Ẩn hoặc hiện giao diện'],
];
