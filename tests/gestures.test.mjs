import test from 'node:test';
import assert from 'node:assert/strict';
import { createGestureTracker, DOUBLE_MS, LONG_MS, PEN_GRACE_MS } from '../src/gestures.ts';
import { shortcutOf } from '../src/shortcuts.ts';
import { defaultUiPrefs, loadUiPrefs, sanitizeUiPrefs, saveUiPrefs, sides } from '../src/uiPrefs.ts';
import { addView, emptyItems, MAX_VIEWS, removeView, sanitizeItems } from '../src/itemState.ts';

const P = (id, kind, x, y, t, extra = {}) => ({ id, kind, x, y, t, ...extra });

test('chạm, chạm hai lần, nhấn giữ và kéo không bị nhầm với nhau', () => {
  const g = createGestureTracker();
  g.down(P(1, 'touch', 100, 100, 0));
  assert.deepEqual(g.up(P(1, 'touch', 103, 101, 80)), { reject: false, gesture: 'tap', kind: 'touch' });
  g.down(P(2, 'touch', 110, 104, 200));
  assert.equal(g.up(P(2, 'touch', 110, 104, 260)).gesture, 'doubleTap', 'lần chạm thứ hai gần và nhanh');
  // Lần thứ ba ngay sau đó bắt đầu lại từ một lần chạm.
  g.down(P(3, 'touch', 110, 104, 300));
  assert.equal(g.up(P(3, 'touch', 110, 104, 340)).gesture, 'tap');
  // Hai lần chạm cách quá lâu hoặc quá xa là hai lần chạm đơn.
  g.down(P(4, 'touch', 110, 104, 340 + DOUBLE_MS + 50));
  assert.equal(g.up(P(4, 'touch', 110, 104, 340 + DOUBLE_MS + 90)).gesture, 'tap');
  g.down(P(5, 'touch', 300, 104, 1000));
  assert.equal(g.up(P(5, 'touch', 300, 104, 1040)).gesture, 'tap');
  // Kéo để xoay: không chọn gì.
  g.down(P(6, 'touch', 0, 0, 2000)); g.move(P(6, 'touch', 40, 0, 2050));
  assert.equal(g.up(P(6, 'touch', 40, 0, 2100)).gesture, 'none');
  // Nhấn giữ: phát đúng một lần, nhấc lên không thành chạm.
  g.down(P(7, 'touch', 50, 50, 3000));
  assert.equal(g.longPress(3000 + LONG_MS - 100), null, 'chưa đủ thời gian');
  assert.deepEqual(g.longPress(3000 + LONG_MS), P(7, 'touch', 50, 50, 3000));
  assert.equal(g.longPress(3000 + LONG_MS + 200), null);
  assert.equal(g.up(P(7, 'touch', 50, 50, 3800)).gesture, 'none');
  // Giữ nhưng có dịch, hoặc hai ngón: không mở trình đơn.
  g.down(P(8, 'touch', 50, 50, 5000)); g.move(P(8, 'touch', 70, 50, 5100));
  assert.equal(g.longPress(5000 + LONG_MS), null); g.up(P(8, 'touch', 70, 50, 5700));
  g.down(P(9, 'touch', 50, 50, 6000)); g.down(P(10, 'touch', 150, 50, 6010));
  assert.equal(g.longPress(6000 + LONG_MS), null);
  g.up(P(10, 'touch', 150, 50, 6700));
  assert.equal(g.up(P(9, 'touch', 50, 50, 6720)).gesture, 'none', 'cử chỉ hai ngón không thành chạm');
});

test('bút tì thì bỏ qua lòng bàn tay; ngón tay chạm lại sau khi nhấc bút', () => {
  const g = createGestureTracker();
  // Lòng bàn tay chạm trước, bút hạ sau: lòng bàn tay bị loại nhưng vẫn báo khi nhấc để dọn bộ điều khiển.
  g.down(P(1, 'touch', 400, 500, 0));
  g.down(P(2, 'pen', 100, 100, 50));
  assert.ok(g.penDown);
  assert.deepEqual(g.move(P(1, 'touch', 420, 520, 60)), { reject: true, moved: false });
  assert.deepEqual(g.down(P(3, 'touch', 410, 510, 70)), { reject: true }, 'chạm thêm khi bút đang tì');
  assert.deepEqual(g.up(P(2, 'pen', 101, 100, 120)), { reject: false, gesture: 'tap', kind: 'pen' }, 'bút chạm vẫn chọn');
  assert.deepEqual(g.up(P(1, 'touch', 420, 520, 130)), { reject: true, passThrough: true });
  assert.deepEqual(g.up(P(3, 'touch', 410, 510, 140)), { reject: true, passThrough: false });
  // Ngay sau khi nhấc bút: vẫn bỏ qua ngón tay trong khoảng ân hạn.
  assert.equal(g.down(P(4, 'touch', 10, 10, 120 + PEN_GRACE_MS - 50)).reject, true);
  g.up(P(4, 'touch', 10, 10, 120 + PEN_GRACE_MS));
  assert.equal(g.down(P(5, 'touch', 10, 10, 120 + PEN_GRACE_MS + 10)).reject, false);
  g.up(P(5, 'touch', 10, 10, 120 + PEN_GRACE_MS + 40));
  // Vùng tiếp xúc rộng luôn coi là lòng bàn tay.
  assert.equal(g.down(P(6, 'touch', 10, 10, 9000, { w: 60, h: 45 })).reject, true);
  g.cancel(6);
  assert.equal(g.isRejected(6), false);
  assert.equal(g.count, 0);
});

test('phím tắt bỏ qua khi đang gõ chữ; thiết lập tay thuận lưu và đọc lại', async () => {
  assert.equal(shortcutOf({ key: 'z', ctrl: true }), 'undo');
  assert.equal(shortcutOf({ key: 'Z', ctrl: true, shift: true }), 'redo');
  assert.equal(shortcutOf({ key: 'y', ctrl: true }), 'redo');
  assert.equal(shortcutOf({ key: 'Delete' }), 'delete');
  assert.equal(shortcutOf({ key: 'Escape' }), 'cancel');
  assert.equal(shortcutOf({ key: 'f' }), 'fit');
  assert.equal(shortcutOf({ key: 'h' }), 'toggleUi');
  assert.equal(shortcutOf({ key: 'z', ctrl: true, typing: true }), null);
  assert.equal(shortcutOf({ key: 'Backspace', typing: true }), null);
  assert.equal(shortcutOf({ key: 'x', ctrl: true }), null);
  assert.equal(shortcutOf({ key: 'f', alt: true }), null);
  assert.deepEqual(sanitizeUiPrefs({ handed: 'giữa', penOnly: 'có' }), defaultUiPrefs());
  const mem = new Map(), store = { getItem: async k => mem.get(k) ?? null, setItem: async (k, v) => { mem.set(k, v); } };
  assert.deepEqual(await loadUiPrefs(store), defaultUiPrefs());
  await saveUiPrefs(store, { handed: 'left', penOnly: true });
  const back = await loadUiPrefs(store);
  assert.deepEqual(back, { handed: 'left', penOnly: true, theme: 'light', dims: true, unit: 'mm' });
  assert.deepEqual(sides(back), { tools: 'right', extra: 'left' });
  mem.set('my3d.uiPrefs', '{hỏng');
  assert.deepEqual(await loadUiPrefs(store), defaultUiPrefs());
});

test('góc nhìn đã lưu: giữ đúng vị trí, độ phóng và phép chiếu; bỏ dữ liệu sai', () => {
  const v = { id: 'v1', name: 'Mặt bên', position: [100, 50, 20], target: [0, 10, 0], zoom: 2.5, flat: true };
  let st = addView(emptyItems(), v);
  assert.deepEqual(sanitizeItems(JSON.parse(JSON.stringify(st))).views, [v]);
  for (let i = 0; i < MAX_VIEWS + 3; i++) st = addView(st, { ...v, id: 'k' + i, name: 'G' + i });
  assert.equal(st.views.length, MAX_VIEWS);
  assert.equal(st.views[0].id, 'k3', 'bỏ góc cũ nhất khi đầy');
  st = removeView(st, 'k3');
  assert.equal(st.views.length, MAX_VIEWS - 1);
  const bad = sanitizeItems({ bodies: {}, groups: [], views: [{ id: 'a', position: [0, 0, 0], target: [0, 0, 0] }, { id: 'b', position: [1, 2, 'x'], target: [0, 0, 0] }, { id: 'c', position: [1, 0, 0], target: [0, 0, 0], zoom: -3 }] });
  assert.deepEqual(bad.views, [{ id: 'c', name: 'Góc nhìn', position: [1, 0, 0], target: [0, 0, 0], zoom: 1, flat: false }]);
  assert.equal(removeView({ ...emptyItems(), views: [v] }, 'v1').views, undefined);
});
