import test from 'node:test';
import assert from 'node:assert/strict';
import { ProjectLibrary, LIBRARY_KEY, LEGACY_STEPS_KEY, stepsKey, versionKey, AUTO_VERSION_MS } from '../src/projectLibrary.ts';

function memory() {
  const map = new Map();
  return { map, getItem: async k => map.has(k) ? map.get(k) : null, setItem: async (k, v) => { map.set(k, v); }, removeItem: async k => { map.delete(k); }, getAllKeys: async () => [...map.keys()] };
}
const box = (id, width = 20) => ({ id, type: 'primitive', name: 'Khối hộp', suppressed: false, kind: 'box', width, height: 10, depth: 10, position: [0, 0, 0], rotationDeg: [0, 0, 0], outputBodyId: id });
let clock = 1000;
const now = () => ++clock;

test('Tạo hai dự án, chỉnh riêng, khởi động lại vẫn mở đúng từng dự án', async () => {
  const storage = memory();
  const lib = new ProjectLibrary(storage, now);
  assert.deepEqual(await lib.list(), []);
  const a = await lib.create('Dự án A', [box('a')]);
  const b = await lib.create('Dự án B');
  assert.notEqual(a.id, b.id);
  assert.equal(await lib.activeId(), b.id);
  await lib.saveSteps(b.id, [box('b', 50)]);
  await lib.saveSteps(a.id, [box('a', 30), box('a2')]);
  await lib.setActive(a.id);
  // Khởi động lại: tạo thư viện mới trên cùng bộ nhớ.
  const again = new ProjectLibrary(storage, now);
  assert.equal(await again.activeId(), a.id);
  assert.deepEqual((await again.loadSteps(a.id)).map(s => [s.id, s.width]), [['a', 30], ['a2', 20]]);
  assert.deepEqual((await again.loadSteps(b.id)).map(s => [s.id, s.width]), [['b', 50]]);
  const list = await again.list();
  assert.equal(list.length, 2);
  assert.deepEqual(list.map(p => p.name).sort(), ['Dự án A', 'Dự án B']);
  assert.equal(list.find(p => p.id === a.id).stepCount, 2);
  await again.rename(b.id, '  Giá đỡ   ');
  assert.equal((await new ProjectLibrary(storage, now).get(b.id)).name, 'Giá đỡ');
});

test('Nhân bản có mã riêng, sửa hoặc xóa bản sao không ảnh hưởng bản gốc', async () => {
  const storage = memory();
  const lib = new ProjectLibrary(storage, now);
  const a = await lib.create('Gốc', [box('a')]);
  const copy = await lib.duplicate(a.id);
  assert.notEqual(copy.id, a.id);
  assert.equal(copy.name, 'Gốc (bản sao)');
  assert.equal(await lib.activeId(), a.id, 'Nhân bản không đổi dự án đang mở');
  assert.deepEqual(await lib.loadSteps(copy.id), await lib.loadSteps(a.id));
  await lib.saveSteps(copy.id, [box('a', 99)]);
  assert.equal((await lib.loadSteps(a.id))[0].width, 20);
  await lib.remove(copy.id);
  assert.equal(storage.map.has(stepsKey(copy.id)), false);
  assert.equal((await lib.loadSteps(a.id))[0].width, 20);
  assert.deepEqual((await lib.list()).map(p => p.id), [a.id]);
  await lib.remove(a.id);
  assert.equal(await lib.activeId(), null);
});

test('Chuyển bản CAD tự lưu cũ thành dự án đầu tiên và khôi phục chỉ mục hỏng', async () => {
  const storage = memory();
  storage.map.set(LEGACY_STEPS_KEY, JSON.stringify([box('cu')]));
  storage.map.set(LEGACY_STEPS_KEY + '.name', 'Bản CAD cũ');
  const lib = new ProjectLibrary(storage, now);
  const [first] = await lib.list();
  assert.equal(first.name, 'Bản CAD cũ');
  assert.equal(await lib.activeId(), first.id);
  assert.equal((await lib.loadSteps(first.id))[0].id, 'cu');
  assert.ok(storage.map.has(LEGACY_STEPS_KEY), 'Giữ nguyên khóa cũ');
  storage.map.set(LIBRARY_KEY, '{hỏng');
  const recovered = new ProjectLibrary(storage, now);
  const list = await recovered.list();
  assert.deepEqual(list.map(p => p.id), [first.id]);
  assert.equal(storage.map.get(LIBRARY_KEY + '.hong'), '{hỏng');
  storage.map.set(stepsKey(first.id), '[{"id":"x","type":"boolean"');
  await assert.rejects(recovered.loadSteps(first.id), /hỏng/);
  await assert.rejects(lib.create('Lỗi', [{ ...box('z'), width: -1 }]));
});

test('Đưa dự án vào thùng rác rồi khôi phục đủ tên, lịch sử và phiên bản', async () => {
  const storage = memory();
  const lib = new ProjectLibrary(storage, now);
  const open = await lib.create('Đang mở');
  const a = await lib.create('Giá đỡ', [box('a')], false);
  await lib.saveSteps(a.id, [box('a', 30)]);
  await assert.rejects(lib.trash(open.id), /đang mở/);
  await lib.trash(a.id);
  assert.deepEqual((await lib.list()).map(p => p.id), [open.id]);
  assert.deepEqual((await lib.listTrash()).map(p => p.name), ['Giá đỡ']);
  await assert.rejects(lib.setActive(a.id));
  const again = new ProjectLibrary(storage, now);
  const restored = await again.restore(a.id);
  assert.equal(restored.name, 'Giá đỡ');
  assert.equal(restored.deletedAt, undefined);
  assert.equal((await again.loadSteps(a.id))[0].width, 30);
  assert.equal((await again.listVersions(a.id)).length, 1);
  await again.trash(a.id);
  assert.equal(await again.emptyTrash(), 1);
  assert.deepEqual([...storage.map.keys()].filter(k => k.includes(a.id)), []);
});

test('Tạo nhiều phiên bản tự động, khôi phục bản trước mà vẫn giữ bản mới', async () => {
  const storage = memory();
  let time = 0;
  const lib = new ProjectLibrary(storage, () => time);
  const p = await lib.create('Phiên bản', [box('a', 10)]);
  time = 1; await lib.saveSteps(p.id, [box('a', 20)]);
  time = 2; await lib.saveSteps(p.id, [box('a', 30)]);
  assert.equal((await lib.listVersions(p.id)).length, 1, 'Chưa đủ khoảng thời gian thì không tạo phiên bản mới');
  time = 1 + 10 * 60 * 1000; await lib.saveSteps(p.id, [box('a', 40)]);
  const versions = await lib.listVersions(p.id);
  assert.equal(versions.length, 2);
  assert.deepEqual(await Promise.all(versions.map(async v => (await lib.loadVersion(p.id, v.id))[0].width)), [30, 10]);
  // Khôi phục bản đầu: giữ trạng thái mới nhất thành phiên bản trước khi thay.
  await lib.snapshot(p.id, 'Trước khi khôi phục');
  const old = await lib.loadVersion(p.id, versions[1].id);
  await lib.saveSteps(p.id, old, Infinity);
  assert.equal((await lib.loadSteps(p.id))[0].width, 10);
  const after = await lib.listVersions(p.id);
  assert.equal(after.length, 3);
  assert.equal(after[0].label, 'Trước khi khôi phục');
  assert.equal((await lib.loadVersion(p.id, after[0].id))[0].width, 40);
  await lib.snapshot(p.id);
  await lib.snapshot(p.id);
  assert.equal((await lib.listVersions(p.id)).length, 4, 'Không chụp trùng trạng thái');
  for (let i = 0; i < 15; i++) { time += 1; await lib.saveSteps(p.id, [box('a', 50 + i)], 0); }
  assert.equal((await lib.listVersions(p.id)).length, 10, 'Giới hạn 10 phiên bản');
  const expected = (await lib.listVersions(p.id)).flatMap(v => ['', '.items', '.sketch'].map(s => versionKey(p.id, v.id) + s));
  assert.deepEqual([...storage.map.keys()].filter(k => k.includes('.v.')).sort(), expected.sort());
});

test('Ảnh thu nhỏ gắn đúng dự án, cập nhật, đi theo bản sao và bị xóa cùng dự án', async () => {
  const storage = memory();
  const lib = new ProjectLibrary(storage, now);
  const a = await lib.create('A'), b = await lib.create('B');
  const jpeg = n => 'data:image/jpeg;base64,' + Buffer.from('anh-' + n).toString('base64');
  await lib.saveThumbnail(a.id, jpeg(1));
  await lib.saveThumbnail(b.id, jpeg(2));
  await lib.saveThumbnail(a.id, jpeg(3));
  assert.deepEqual(await lib.thumbnails([a.id, b.id]), { [a.id]: jpeg(3), [b.id]: jpeg(2) });
  await assert.rejects(lib.saveThumbnail(a.id, 'javascript:alert(1)'));
  await assert.rejects(lib.saveThumbnail(a.id, 'data:image/jpeg;base64,' + 'A'.repeat(100 * 1024)));
  const copy = await lib.duplicate(a.id);
  assert.equal((await lib.thumbnails([copy.id]))[copy.id], jpeg(3));
  await lib.remove(copy.id);
  assert.deepEqual(await lib.thumbnails([copy.id]), {});
});

test('Tạo, đổi tên thư mục và chuyển dự án giữa hai thư mục', async () => {
  const storage = memory();
  const lib = new ProjectLibrary(storage, now);
  const p = await lib.create('Bánh răng');
  const x = await lib.createFolder('Cơ khí'), y = await lib.createFolder('Đồ gia dụng');
  await lib.moveToFolder(p.id, x.id);
  assert.equal((await lib.get(p.id)).folderId, x.id);
  await lib.moveToFolder(p.id, y.id);
  await lib.renameFolder(y.id, 'Nội thất');
  const again = new ProjectLibrary(storage, now);
  assert.equal((await again.get(p.id)).folderId, y.id);
  assert.deepEqual((await again.folders()).map(f => f.name), ['Cơ khí', 'Nội thất']);
  await assert.rejects(again.moveToFolder(p.id, 'khong-co'));
  await again.deleteFolder(y.id);
  assert.equal((await again.get(p.id)).folderId, undefined, 'Xóa thư mục không xóa dự án');
  assert.equal((await again.list()).length, 1);
  await again.moveToFolder(p.id, x.id);
  await again.moveToFolder(p.id, null);
  assert.equal((await again.get(p.id)).folderId, undefined);
});

test('Hình dựng phụ và mặt phác thảo theo đúng dự án sau nhân bản, ẩn và khởi động lại', async () => {
  const storage = memory(), lib = new ProjectLibrary(storage, now);
  const a = await lib.create('Trụ thử', [box('a')]);
  const plane = { origin: [5, 2, 3], normal: [1, 0, 0], xAxis: [0, 0, 1] };
  const constructs = [
    { id: 'p', name: 'Mặt tiếp tuyến', kind: 'plane', plane, hidden: true },
    { id: 'a', name: 'Đường tâm', kind: 'axis', axis: { origin: [1, 2, 3], direction: [0, 0, 1] } }
  ];
  await lib.saveItems(a.id, { bodies: {}, groups: [], constructs });
  await lib.saveSketch(a.id, { version: 1, strokes: [], plane });
  const b = await lib.duplicate(a.id);
  await lib.saveItems(a.id, { bodies: {}, groups: [] });
  await lib.saveSketch(a.id, { version: 1, strokes: [] });
  const again = new ProjectLibrary(storage, now);
  assert.equal((await again.loadItems(a.id)).constructs, undefined);
  assert.equal((await again.loadSketch(a.id)).plane, undefined);
  assert.deepEqual((await again.loadItems(b.id)).constructs, constructs);
  assert.deepEqual((await again.loadSketch(b.id)).plane, plane);
});

const info = size => ({
  bodies: { a: { name: 'Đế ' + size, locked: true } }, groups: [{ id: 'g', name: 'Cụm ' + size }],
  variables: [{ name: 'd', expr: String(size) }],
  constructs: [{ id: 'p', name: 'Trục', kind: 'axis', hidden: true, axis: { origin: [size, 0, 0], direction: [0, 0, 1] } }],
  views: [{id:'v',name:'Góc',position:[size,5,4],target:[0,0,0],zoom:1,flat:false}]
});
const drawing = size => ({ version: 1, strokes: [{ id: 'l', kind: 'line', points: [[0, 0], [size, 1]] }] });

test('Khôi phục đủ hai phiên bản, khởi động lại và quay về bản mới nhất', async () => {
  const storage = memory();
  let time = 1;
  const lib = new ProjectLibrary(storage, () => time);
  const { id } = await lib.create('Đế', [box('a', 10)], true, {items:info(10), sketch:drawing(10)});
  await lib.saveSteps(id, [box('a', 20)], undefined, info(20));
  await lib.saveSketch(id, drawing(20));
  time += AUTO_VERSION_MS;
  await lib.saveItems(id, info(30));
  const [b, a] = await lib.listVersions(id);
  assert.equal(b.label, 'Tự động');
  const stateA = await lib.readVersion(id, a.id);
  assert.deepEqual(stateA.items, info(10));
  assert.deepEqual(stateA.sketch, drawing(10));
  assert.deepEqual((await lib.readVersion(id, b.id)).items, info(20));
  await lib.restoreVersion(id, stateA);
  const again = new ProjectLibrary(storage, () => time);
  assert.deepEqual(await again.loadItems(id), info(10));
  assert.deepEqual(await again.loadSketch(id), drawing(10));
  assert.equal((await again.loadSteps(id))[0].width, 10);
  const latest = (await again.listVersions(id))[0];
  assert.equal(latest.label, 'Trước khi khôi phục');
  await again.restoreVersion(id, await again.readVersion(id, latest.id));
  assert.deepEqual(await again.loadItems(id), info(30));
  assert.deepEqual(await again.loadSketch(id), drawing(20));
  assert.equal((await again.loadSteps(id))[0].width, 20);
});

test('Chỉ đổi nét, khóa hoặc hình phụ vẫn tạo phiên bản riêng, không chụp trùng', async () => {
  let time=0;
  const lib = new ProjectLibrary(memory(), () => time);
  const {id} = await lib.create('Nét');
  await lib.saveSketch(id,drawing(10));
  time += AUTO_VERSION_MS;
  await lib.saveSketch(id,drawing(20));
  await lib.snapshot(id);
  await lib.saveItems(id,info(10));
  await lib.snapshot(id);
  await lib.snapshot(id);
  const versions = await lib.listVersions(id);
  assert.equal(versions.length,4);
  assert.deepEqual((await lib.readVersion(id,versions[2].id)).sketch,drawing(10));
  assert.deepEqual((await lib.readVersion(id,versions[0].id)).items,info(10));
});

test('Bản cũ chỉ chứa bước không trộn dữ liệu mới, bản thiếu phác thảo bị từ chối', async () => {
  const storage = memory(), lib = new ProjectLibrary(storage,now);
  const {id} = await lib.create('Cũ',[box('a')]);
  await lib.saveItems(id,info(15));
  const [v] = await lib.listVersions(id);
  storage.map.delete(versionKey(id,v.id)+'.sketch');
  await assert.rejects(lib.readVersion(id,v.id),/thiếu/);
  const index = JSON.parse(storage.map.get(LIBRARY_KEY));
  delete index.projects[0].versions[0].full;
  storage.map.delete(versionKey(id,v.id)+'.items');
  storage.map.set(LIBRARY_KEY,JSON.stringify(index));
  const again = new ProjectLibrary(storage,now);
  const legacy = await again.readVersion(id,v.id);
  assert.ok(legacy.legacy);
  await again.restoreVersion(id,legacy);
  assert.deepEqual(await again.loadItems(id),{bodies:{},groups:[]});
  const [saved] = await again.listVersions(id);
  assert.deepEqual((await again.readVersion(id,saved.id)).items,info(15));
});

test('Hết chỗ trong khi phục hồi không mất dữ liệu hiện hành, chỉ mục hoặc phiên bản cũ', async () => {
  for(const batch of [true,false]){
    const storage=memory(), lib=new ProjectLibrary(storage,now);
    const {id}=await lib.create('Thử',[box('a',10)],true,{items:info(10),sketch:drawing(10)});
    await lib.saveSteps(id,[box('a',20)],undefined,info(20));
    await lib.saveSketch(id,drawing(20));
    const [v]=await lib.listVersions(id);
    const saved=await lib.readVersion(id,v.id), before=new Map(storage.map);
    if(batch)storage.multiSet=async entries=>{
      assert.equal(entries.length,7);
      assert.equal(entries.at(-1)[0],LIBRARY_KEY);
      throw Error('Hết chỗ');
    };
    else {
      const write=storage.setItem;
      storage.setItem=async(k,v)=>{if(k===LIBRARY_KEY)throw Error('Hết chỗ');await write(k,v)};
    }
    await assert.rejects(lib.restoreVersion(id,saved),/Hết chỗ/);
    assert.deepEqual(storage.map,before);
    assert.deepEqual(await lib.listVersions(id),[v]);
    assert.deepEqual(await lib.loadItems(id),info(20));
    assert.deepEqual(await lib.loadSketch(id),drawing(20));
  }
});
