// Bảng màu giao diện sáng và tối cho màn hình CAD và vùng vẽ 3D.
export type Palette = {
  name: 'light' | 'dark';
  canvas: string; surface: string; border: string; divider: string;
  ink: string; inkStrong: string; inkMuted: string; icon: string; iconOff: string;
  chosen: string; pressed: string; button: string; input: string; inputInk: string; placeholder: string; danger: string; accent: string; onAccent: string;
  // Vùng vẽ: nền, lưới chính và phụ.
  scene: string; gridMajor: string; gridMinor: string;
};
export const LIGHT: Palette = {
  name: 'light', canvas: '#f3f5f7', surface: '#ffffff', border: '#dce2ea', divider: '#e6eaf0',
  ink: '#26384e', inkStrong: '#1d2c40', inkMuted: '#586b7e', icon: '#253447', iconOff: '#6d7d8d',
  chosen: '#e3f0ff', pressed: '#cce5ff', button: '#edf2f8', input: '#eef3f8', inputInk: '#172b40', placeholder: '#6f7f8f', danger: '#c23a3a', accent: '#086dda', onAccent: '#ffffff',
  scene: '#f3f5f7', gridMajor: '#c1cad4', gridMinor: '#d6dde4',
};
export const DARK: Palette = {
  name: 'dark', canvas: '#161c24', surface: '#222b36', border: '#34404e', divider: '#323d4a',
  ink: '#dbe3ec', inkStrong: '#f2f6fa', inkMuted: '#a7b4c2', icon: '#e3eaf2', iconOff: '#8794a3',
  chosen: '#1d3a5c', pressed: '#24476f', button: '#2e3946', input: '#2b3541', inputInk: '#f2f6fa', placeholder: '#93a0ae', danger: '#ff8a80', accent: '#086dda', onAccent: '#ffffff',
  scene: '#161c24', gridMajor: '#3d4a59', gridMinor: '#28323e',
};
export const paletteOf = (theme: 'light' | 'dark') => theme === 'dark' ? DARK : LIGHT;

// Tỷ lệ tương phản WCAG giữa hai màu dạng #rrggbb.
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
