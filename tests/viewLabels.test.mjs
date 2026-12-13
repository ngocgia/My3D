import test from 'node:test';
import assert from 'node:assert/strict';
import { orbitOffset } from '../src/viewCube.ts';
import { avoidCircle, fmtMm, labelsFor, polylineMidpoint } from '../src/dimLabels.ts';
import { contrast, DARK, LIGHT } from '../src/theme.ts';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('kéo trên khối định hướng xoay quanh điểm nhìn, giữ khoảng cách và không lật qua đỉnh', () => {
  const o = [0, 0, 100];
  // Kéo ngang 90°: từ phía trước sang bên trái hoặc phải, cùng độ cao.
  const side = orbitOffset(o, Math.PI / 2 / 0.01, 0);
  near(Math.hypot(...side), 100, 1e-9); near(side[1], 0, 1e-9); near(Math.abs(side[0]), 100, 1e-9);
  // Kéo dọc thật xa vẫn dừng ngay dưới đỉnh, không lật camera.
  const up = orbitOffset(o, 0, 1e6);
  assert.ok(up[1] < 100 && up[1] > 99.99, 'gần đỉnh nhưng chưa tới');
  const down = orbitOffset(o, 0, -1e6);
  assert.ok(down[1] > -100 && down[1] < -99.99);
  assert.deepEqual(orbitOffset([0, 0, 0], 5, 5), [0, 0, 0]);
});

test('nhãn kích thước: chiều dài cạnh ở giữa cạnh, ba kích thước hộp bao, đẩy khỏi tay nắm', () => {
  const mid = polylineMidpoint([0, 0, 0, 10, 0, 0, 10, 30, 0]);
  near(mid.length, 40); assert.deepEqual(mid.at, [10, 10, 0]);
  const body = { boundingBox: { min: [0, 0, 0], max: [40, 20, 10.5] }, edges: [{ points: [0, 0, 0, 0, 0, 12.345] }] };
  assert.deepEqual(labelsFor(body, { edge: 0, face: -1, length: 12.345 }), [{ at: [0, 0, 6.1725], text: fmtMm(12.345) }]);
  assert.equal(fmtMm(12.345), '12,35 mm');
  assert.deepEqual(labelsFor(body, { edge: -1, face: 2 }), [], 'chọn mặt: không ghi kích thước cạnh');
  assert.deepEqual(labelsFor(body).map(l => l.text), ['X 40 mm', 'Y 20 mm', 'Z 10,5 mm']);
  assert.deepEqual(labelsFor(body)[0].at, [20, 0, 0]);
  assert.deepEqual(avoidCircle([105, 100], [100, 100], 50), [150, 100]);
  assert.deepEqual(avoidCircle([300, 100], [100, 100], 50), [300, 100]);
  assert.deepEqual(avoidCircle([100, 100], [100, 100], 50), [100, 50]);
});

test('giao diện sáng và tối đủ tương phản cho chữ, biểu tượng và lưới', () => {
  for (const p of [LIGHT, DARK]) {
    for (const [fg, bg] of [[p.ink, p.surface], [p.inkStrong, p.surface], [p.inkMuted, p.surface], [p.ink, p.button], [p.inputInk, p.input], [p.icon, p.surface], [p.onAccent, p.accent]])
      assert.ok(contrast(fg, bg) >= 4.5, `${p.name}: ${fg} trên ${bg} = ${contrast(fg, bg).toFixed(2)}`);
    assert.ok(contrast(p.danger, p.surface) >= 4.5, `${p.name}: chữ Xóa`);
    assert.ok(contrast(p.placeholder, p.input) >= 3, `${p.name}: chữ gợi ý`);
    assert.ok(contrast(p.gridMajor, p.scene) > contrast(p.gridMinor, p.scene), `${p.name}: đường lưới chính nổi hơn lưới phụ`);
    assert.ok(contrast(p.gridMinor, p.scene) > 1.1, `${p.name}: lưới phụ vẫn nhìn thấy`);
  }
  near(contrast('#000000', '#ffffff'), 21, 1e-9);
});
