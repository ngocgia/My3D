import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePick, boxSelect, toggleSelection } from '../src/pickFilter.ts';

// Hình vuông 10 × 10 trên mặt z = 0 gồm hai tam giác, bốn cạnh và bốn đỉnh.
const body = {
  bodyId: 'k',
  faces: [{ startTriangle: 0, triangleCount: 2, areaMm2: 100 }],
  edges: [[0, 0, 0, 10, 0, 0], [10, 0, 0, 10, 10, 0], [10, 10, 0, 0, 10, 0], [0, 10, 0, 0, 0, 0]].map(points => ({ points, lengthMm: 10 })),
  vertices: [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]].map(position => ({ position })),
};

test('Mỗi bộ lọc chỉ cho chọn đúng loại hình học', () => {
  const near = [9, 3, 0];
  assert.deepEqual(resolvePick(body, 1, near, 'all'), { bodyId: 'k', face: 0, edge: 1, vertex: -1, length: 10, area: 100, axis: [[10, 0, 0], [10, 10, 0]] });
  assert.deepEqual(resolvePick(body, 1, near, 'body'), { bodyId: 'k', face: -1, edge: -1, vertex: -1, length: 0, area: 0 });
  assert.deepEqual(resolvePick(body, 1, near, 'face'), { bodyId: 'k', face: 0, edge: -1, vertex: -1, length: 0, area: 100 });
  assert.deepEqual(resolvePick(body, 1, near, 'edge'), { bodyId: 'k', face: -1, edge: 1, vertex: -1, length: 10, area: 0, axis: [[10, 0, 0], [10, 10, 0]] });
  assert.deepEqual(resolvePick(body, 1, near, 'vertex'), { bodyId: 'k', face: -1, edge: -1, vertex: 1, length: 0, area: 0, point: [10, 0, 0] });
  assert.equal(resolvePick(body, 99, near, 'face'), null, 'Không trúng mặt thì không chọn mặt');
  assert.equal(resolvePick({ ...body, vertices: [] }, 0, near, 'vertex'), null);
});

test('Vùng quét trái sang phải chọn khối nằm trọn, phải sang trái chọn khối chạm vùng', () => {
  const projected = [
    { id: 'a', points: [[10, 10], [40, 40]] },
    { id: 'b', points: [[50, 10], [90, 40]] },
    { id: 'c', points: [[200, 200], [220, 220]] },
  ];
  assert.deepEqual(boxSelect({ x0: 0, y0: 0, x1: 60, y1: 50 }, projected), ['a']);
  assert.deepEqual(boxSelect({ x0: 60, y0: 0, x1: 0, y1: 50 }, projected), ['a', 'b']);
  assert.deepEqual(boxSelect({ x0: 0, y0: 0, x1: 300, y1: 300 }, projected), ['a', 'b', 'c']);
  assert.deepEqual(boxSelect({ x0: 100, y0: 100, x1: 150, y1: 150 }, projected), []);
});

test('Chạm khi đang chọn nhiều thêm hoặc bỏ từng khối', () => {
  let ids = ['a', 'b'];
  ids = toggleSelection(ids, 'c');
  assert.deepEqual(ids, ['a', 'b', 'c']);
  ids = toggleSelection(ids, 'a');
  assert.deepEqual(ids, ['b', 'c']);
});
