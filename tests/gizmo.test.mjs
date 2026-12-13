import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGizmo, toKernel, toWorld } from '../src/gizmo.ts';

// Tia đi từ điểm nhìn (tọa độ nhân) tới điểm đích (tọa độ nhân).
const rayTo = (from, to) => { const o = toWorld(from), d = toWorld(to).sub(o).normalize(); return new THREE.Ray(o, d); };

test('tay nắm: chạm mũi tên X rồi kéo chỉ đổi X, chạm vòng Z rồi kéo xoay và hút về 45°', () => {
  const scene = new THREE.Scene(), g = createGizmo(scene);
  assert.deepEqual(toKernel(toWorld([1, 2, 3])), [1, 2, 3]);
  assert.equal(g.begin(rayTo([0, 0, 100], [8, 0, 0])), null, 'chưa hiện thì không bắt');
  g.show([0, 0, 0], 10);
  scene.updateMatrixWorld(true);
  // Nhìn từ trên xuống vào thân mũi tên X (dài 10 mm khi tỷ lệ 10).
  const handle = g.begin(rayTo([7, 0, 100], [7, 0, 0]));
  assert.deepEqual(handle, { kind: 'move', axis: 0 });
  const moved = g.move(rayTo([19.5, 3, 100], [19.5, 3, 0]));
  assert.equal(moved.delta, 12.5);
  g.end();
  // Vòng quanh Z bán kính 6,2 mm: chạm tại góc 45° rồi kéo gần tới 133° (cách 88°, hút về 90°).
  const ring = g.begin(rayTo([4.4, 4.4, 100], [4.4, 4.4, 0]));
  assert.deepEqual(ring, { kind: 'rotate', axis: 2 });
  const a = 133 * Math.PI / 180;
  const turned = g.move(rayTo([6.2 * Math.cos(a), 6.2 * Math.sin(a), 100], [6.2 * Math.cos(a), 6.2 * Math.sin(a), 0]));
  assert.equal(turned.delta, 90);
  g.end();
  // Nhìn từ trên xuống, vòng X và Y nằm cạnh nên không bị bắt nhầm: chạm vùng trùng chỉ ra mũi tên X.
  assert.deepEqual(g.begin(rayTo([6.2, 0.3, 100], [6.2, 0.3, 0])), { kind: 'move', axis: 0 });
  g.hide();
  assert.equal(g.dragging, false);
});
