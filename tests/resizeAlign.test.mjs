import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { OcctAdapter } from '../src/kernel/OcctAdapter.ts';
import { replay } from '../src/kernel/replay.ts';
import { alignAxes, apply, matrixOf } from '../src/transformMath.ts';
import { draggedValue, freeHandles, handlesOf, resizableStep, resized, resizeStep } from '../src/primitiveHandles.ts';

const wasm = await readFile(new URL('../node_modules/occt-wasm/dist/occt-wasm.wasm', import.meta.url));
const kernel = new OcctAdapter({ wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) });
after(() => kernel.dispose());
const near = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const prim = (kind, extra = {}) => ({ id: 'a', type: 'primitive', name: 'a', suppressed: false, kind, width: 20, height: 8, depth: 12, position: [5, -3, 2], rotationDeg: [0, 0, 0], outputBodyId: 'a', ...extra });
const build = async steps => { await kernel.initialize(); return replay(kernel, steps); };

test('kéo mũi tên khối hộp đã xoay: mặt đối diện đứng yên và kích thước khớp nhân dựng hình', async () => {
  const s = prim('box', { rotationDeg: [0, 0, 90] });
  const [h] = handlesOf(s);
  h.dir.forEach((v, i) => near(v, [0, 1, 0][i]));
  h.at.forEach((v, i) => near(v, [5, 7, 6][i]));
  const before = (await build([s]))[0].boundingBox;
  const step = resizeStep(s, 'x+', draggedValue(s, h, 6.5));
  assert.equal(step.width, 26.5);
  const [b] = await build([step]);
  near(b.boundingBox.min[1], before.min[1]); near(b.boundingBox.max[1], before.max[1] + 6.5);
  near(b.boundingBox.min[0], before.min[0]); near(b.volumeMm3, 26.5 * 12 * 8);
  const back = resizeStep(s, 'x-', 10), [c] = await build([back]);
  near(c.boundingBox.max[1], before.max[1]); near(c.volumeMm3, 10 * 12 * 8);
});

test('mũi tên đặt đúng trên bề mặt của năm khối và đường kính đổi gấp đôi khoảng kéo', async () => {
  for (const kind of ['box', 'cylinder', 'sphere', 'cone', 'torus']) {
    const s = prim(kind), [b] = await build([s]);
    for (const h of handlesOf(s)) {
      const i = h.dir.findIndex(v => Math.abs(v) > .5);
      near(h.at[i], h.dir[i] > 0 ? b.boundingBox.max[i] : b.boundingBox.min[i], 1e-2);
      const next = resizeStep(s, h.key, draggedValue(s, h, 1)), [n] = await build([next]);
      near(h.dir[i] > 0 ? n.boundingBox.max[i] : n.boundingBox.min[i], h.at[i] + h.dir[i], 1e-2);
    }
  }
  const c = prim('cylinder');
  assert.equal(draggedValue(c, handlesOf(c)[0], 3), 26);
  assert.equal(draggedValue(c, handlesOf(c)[0], -50), .01);
  const t = prim('torus');
  assert.ok(draggedValue(t, handlesOf(t)[1], 90) < 10);
  assert.throws(() => resized(t, 'z', 15), /hai lần/);
  assert.throws(() => resized(c, 'z', NaN), /lớn hơn 0/);
});

test('chỉ hiện mũi tên cho khối chưa bị dời và kích thước không theo công thức', () => {
  const s = prim('box'), move = { id: 'm', type: 'transform', name: 'm', suppressed: false, bodyIds: ['a'], translationMm: [1, 0, 0], rotationDeg: [0, 0, 0], scaleFactor: 1, copy: false };
  assert.equal(resizableStep([s], 'a'), s);
  assert.equal(resizableStep([s, move], 'a'), null);
  assert.equal(resizableStep([s, { ...move, copy: true }], 'a'), s);
  assert.equal(resizableStep([s], 'khac'), null);
  assert.deepEqual(freeHandles(s), ['x+', 'x-', 'y+', 'y-', 'z']);
  assert.deepEqual(freeHandles({ ...s, exprs: { width: 'dai' } }), ['y+', 'y-', 'z']);
  assert.deepEqual(freeHandles({ ...s, exprs: { 'position.0': 'dai' } }), ['z']);
});

test('căn hai trục trụ: trùng trục, giữ vị trí dọc trục và đảo hướng', async () => {
  const pin = prim('cylinder', { width: 6, height: 30, position: [40, 10, 3], rotationDeg: [90, 0, 0] });
  const hole = prim('cylinder', { id: 'b', outputBodyId: 'b', position: [0, 0, 0] });
  const bodies = await build([pin, hole]);
  const axisOf = id => bodies.find(b => b.bodyId === id).faces.find(f => f.surfaceType === 'cylinder').axis;
  const src = axisOf('a'), dst = axisOf('b');
  for (const flip of [false, true]) {
    const r = alignAxes(src, dst, flip);
    const step = { id: 'm', type: 'transformAxes', name: 'm', bodyIds: ['a'], translationMm: r.translation, rotationDeg: [0, 0, 0], pivotMm: [0, 0, 0], scaleAxes: [1, 1, 1], copy: false, axisRotation: r.axisRotation };
    const moved = (await build([pin, hole, step])).find(b => b.bodyId === 'a');
    near(moved.boundingBox.min[0], -3, 2e-2); near(moved.boundingBox.max[0], 3, 2e-2); near(moved.boundingBox.min[1], -3, 2e-2); near(moved.boundingBox.max[1], 3, 2e-2);
    near(moved.boundingBox.max[2] - moved.boundingBox.min[2], 30, 2e-2); near(moved.volumeMm3, Math.PI * 9 * 30, .5);
  }
  const m = f => { const r = alignAxes(src, dst, f); return matrixOf({ translation: r.translation, rotationDeg: [0, 0, 0], pivot: [0, 0, 0], scale: 1, axisRotation: r.axisRotation }); };
  const tip = f => apply(m(f), src.origin.map((v, i) => v + src.direction[i])).map((v, i) => v - apply(m(f), src.origin)[i]);
  tip(true).forEach((v, i) => near(v, -tip(false)[i]));
  assert.equal(alignAxes({ origin: [1, 2, 0], direction: [0, 0, 1] }, { origin: [4, 6, 9], direction: [0, 0, -2] }).axisRotation, undefined);
  assert.deepEqual(alignAxes({ origin: [1, 2, 0], direction: [0, 0, 1] }, { origin: [4, 6, 9], direction: [0, 0, -2] }).translation, [3, 4, 0]);
  assert.throws(() => alignAxes({ origin: [0, 0, 0], direction: [0, 0, 0] }, dst), /hướng/);
});
