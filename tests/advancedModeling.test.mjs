import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { workerSource } from '../src/kernel/workerSource.ts';
import { parseMy3dFile, serializeCadDocument } from '../src/cadFile.ts';
import { paramsOf, readsOf } from '../src/historyOps.ts';
import { sigOf } from '../src/topoRef.ts';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
function kernel(t) {
  const w = new Worker(`
  const {parentPort}=require('node:worker_threads');
  globalThis.self=globalThis;globalThis.location={href:'blob:null/my3d'};globalThis.WorkerGlobalScope=Object;
  globalThis.postMessage=(v,b)=>parentPort.postMessage(v,b);globalThis.process=undefined;
  ${workerSource}
  parentPort.on('message',data=>globalThis.onmessage({data}));`, { eval: true });
  t.after(() => w.terminate());
  let id = 0;
  const raw = m => new Promise(resolve => { w.once('message', resolve); w.postMessage({ ...m, id: ++id }); });
  const replay = async steps => { const r = await raw({ type: 'call', method: 'replay', args: [steps] }); if (!r.ok) throw Error(r.error); return r.data; };
  return { raw, replay };
}
const box = (id, size = [20, 20, 20], pos = [0, 0, 0]) => ({ id, type: 'primitive', name: 'Hộp ' + id, suppressed: false, kind: 'box', width: size[0], depth: size[1], height: size[2], position: pos, rotationDeg: [0, 0, 0], outputBodyId: id });
const disc = (id, d, extra = {}) => ({ id, type: 'extrude', name: 'Đùn ' + id, points: [[0, 0], [d / 2, 0]], kind: 'circle', value: 10, ...extra });
const size = b => b.boundingBox.max.map((v, i) => v - b.boundingBox.min[i]);
const faceWith = (b, normal, pick) => b.faces.map((f, i) => [f, i]).filter(([f]) => f.planeFrame && normal.every((v, k) => Math.abs(f.planeFrame.normal[k] - v) < 1e-9)).sort((x, y) => pick(x[0].planeFrame.origin, y[0].planeFrame.origin))[0];
const verticalEdges = b => b.edges.map((e, i) => [e, i]).filter(([e]) => { const p = e.points, n = p.length; return Math.abs(p[n - 1] - p[2]) > 1 && Math.hypot(p[n - 3] - p[0], p[n - 2] - p[1]) < 1e-9; });

// Một bộ dựng dùng chung cho cả tệp; tắt sau khi chạy hết (đăng ký ở cấp tệp, không trong từng ca).
const k = kernel({ after });
test('khởi động bộ dựng', async () => {
  const wasm = await readFile('assets/kernel/occt-wasm.wasm');
  assert.ok((await k.raw({ type: 'init', wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) })).ok);
});

test('đùn hai phía khác nhau, xuyên hết và tới một mặt', async () => {
  // 10 mm một phía và 4 mm phía ngược: tổng 14 mm.
  const [two] = await k.replay([disc('e', 10, { second: 4 })]);
  near(size(two)[2], 14, 1e-6); near(two.boundingBox.min[2], -4, 1e-6);
  // Xuyên hết: lỗ vẫn xuyên khi khối đích dày lên.
  for (const h of [20, 50]) {
    const [b] = await k.replay([box('a', [20, 20, h]), disc('c', 6, { mode: 'subtract', target: 'a', through: true })]);
    near(b.volumeMm3, 400 * h - Math.PI * 9 * h, 0.05 * h);
  }
  // Tới mặt: đùn từ z = 0 tới mặt trên của khối đặt cao 30 mm, rồi dời khối thì khối đùn đổi theo.
  const target = steps => k.replay(steps);
  const base = [box('t', [10, 10, 5], [40, 0, 25])];
  const [tb] = await target(base);
  const [top, index] = faceWith(tb, [0, 0, 1], (a, b) => b[2] - a[2]);
  const until = { bodyId: 't', index, ref: sigOf('face', { plane: top.planeFrame }) };
  const list = await target([...base, disc('u', 8, { until })]);
  near(size(list.find(b => b.bodyId.startsWith('u:'))).at(2), 30, 1e-6);
  const moved = await target([{ ...base[0], position: [40, 0, 45] }, disc('u', 8, { until })]);
  near(size(moved.find(b => b.bodyId.startsWith('u:'))).at(2), 50, 1e-6);
  assert.deepEqual(readsOf(disc('u', 8, { until })), ['t'], 'bước đùn tới mặt phụ thuộc khối chứa mặt đích');
  assert.deepEqual(paramsOf(disc('u', 8, { until })).map(q => q.path), ['profile.d'], 'đùn tới mặt không có ô khoảng đùn');
  // Mặt đích không song song: báo lỗi rõ.
  const side = faceWith(tb, [1, 0, 0], () => 0);
  const bad = await k.raw({ type: 'call', method: 'replay', args: [[...base, disc('u', 8, { until: { bodyId: 't', index: side[1] } })]] });
  assert.equal(bad.ok, false); assert.match(bad.error, /song song/); assert.equal(bad.stepId, 'u');
});

test('bo nhiều cạnh một bước, vát hai khoảng, khoét vỏ nhiều mặt mở và ra ngoài', async () => {
  const [a] = await k.replay([box('a')]);
  const vert = verticalEdges(a).slice(0, 2);
  const one = (await k.replay([box('a'), { id: 'f', type: 'fillet', name: 'Bo', bodyId: 'a', index: vert[0][1], value: 3 }]))[0];
  const both = (await k.replay([box('a'), { id: 'f', type: 'fillet', name: 'Bo hai cạnh', bodyId: 'a', index: vert[0][1], value: 3, more: [{ index: vert[1][1] }] }]))[0];
  const cut = 8000 - one.volumeMm3;
  near(cut, (9 - Math.PI * 9 / 4) * 20, 1e-3);
  near(8000 - both.volumeMm3, 2 * cut, 1e-3);
  // Vát 2 và 3 mm trên cạnh dài 20 mm: bỏ đi lăng trụ tam giác 0,5 × 2 × 3 × 20.
  const ch = (await k.replay([box('a'), { id: 'v', type: 'chamfer', name: 'Vát', bodyId: 'a', index: vert[0][1], value: 2, value2: 3 }]))[0];
  near(8000 - ch.volumeMm3, 60, 1e-3);
  // Khoét vỏ bỏ mặt trên và mặt dưới, dày 2 mm: còn bốn thành.
  const topF = faceWith(a, [0, 0, 1], () => 0)[1], botF = faceWith(a, [0, 0, -1], () => 0)[1];
  const sh = (await k.replay([box('a'), { id: 's', type: 'shell', name: 'Vỏ', bodyId: 'a', index: topF, more: [{ index: botF }], value: 2 }]))[0];
  near(sh.volumeMm3, 8000 - 16 * 16 * 20, 1e-2);
  near(size(sh)[0], 20, 1e-6);
  // Khoét ra ngoài: giữ lòng trong 20 mm, ngoài lớn thêm đúng độ dày.
  const out = (await k.replay([box('a'), { id: 's', type: 'shell', name: 'Vỏ ngoài', bodyId: 'a', index: topF, value: 2, outward: true }]))[0];
  near(size(out)[0], 24, 1e-5); near(size(out)[1], 24, 1e-5);
  // Mặt ngoài được bù theo khoảng cách nên các cạnh ngoài bo tròn: thể tích nhỏ hơn hộp vuông góc một chút.
  assert.ok(out.volumeMm3 < 24 * 24 * 22 - 8000 && out.volumeMm3 > 0.95 * (24 * 24 * 22 - 8000), String(out.volumeMm3));
});

test('hợp nhiều khối công cụ, giữ khối gốc và lưu các tùy chọn mới trong tệp', async () => {
  const three = [box('a'), box('b', [20, 20, 20], [15, 0, 0]), box('c', [20, 20, 20], [30, 0, 0])];
  const merged = await k.replay([...three, { id: 'u', type: 'boolean', name: 'Hợp', suppressed: false, operation: 'union', targetBodyId: 'a', toolBodyIds: ['b', 'c'], keepOriginals: false }]);
  assert.deepEqual(merged.map(b => b.bodyId), ['a']);
  near(size(merged[0])[0], 50, 1e-6);
  const kept = await k.replay([...three, { id: 'u', type: 'boolean', name: 'Hợp', suppressed: false, operation: 'union', targetBodyId: 'a', toolBodyIds: ['b', 'c'], keepOriginals: true }]);
  assert.equal(kept.length, 4, 'giữ ba khối gốc và thêm khối kết quả');
  const steps = [box('a'), disc('e', 10, { second: 4, until: undefined }), { id: 'v', type: 'chamfer', name: 'Vát', bodyId: 'a', index: 0, value: 2, value2: 3, more: [{ index: 1, ref: { dir: [0, 0, 1] } }] }, { id: 's', type: 'shell', name: 'Vỏ', bodyId: 'a', index: 0, value: 2, outward: true }, disc('x', 4, { mode: 'subtract', target: 'a', through: true })];
  const doc = parseMy3dFile(serializeCadDocument({ name: 'Thử dựng nâng cao', unit: 'mm', steps, bodies: [] }));
  assert.ok(doc.ok, doc.error);
  const back = doc.document.steps;
  assert.equal(back[1].second, 4); assert.equal(back[2].value2, 3); assert.deepEqual(back[2].more, [{ index: 1, ref: { dir: [0, 0, 1] } }]);
  assert.equal(back[3].outward, true); assert.equal(back[4].through, true);
});

import { axisThrough, planeIntersection, tangentPlane, edgePlane, addConstruct, setHidden, renameConstruct, removeConstruct, sanitizeConstructs } from '../src/construct.ts';

test('Trục và mặt tiếp tuyến của trụ nghiêng lấy từ nhân CAD',async()=>{
  const plane={origin:[7,2,3],normal:[0,0.6,0.8],xAxis:[1,0,0]};
  const [b]=await k.replay([disc('e',10,{plane})]);
  const face=b.faces.find(f=>f.surfaceType==='cylinder');
  assert.ok(face.axis);
  near(Math.abs(face.axis.direction[1]),0.6);
  near(Math.abs(face.axis.direction[2]),0.8);
  const p=tangentPlane(face.axis,face.radiusMm,[11.95,5,7]);
  near(p.origin[0],12);near(p.origin[1],5);near(p.origin[2],7);
  near(p.normal[0],1);
  const edge=b.edges.find(e=>e.circle);
  const q=edgePlane(edge,edge.circle.center.map((x,i)=>x+(i?0:5)));
  near(Math.hypot(...q.origin.map((x,i)=>x-edge.circle.center[i])),5);
  near(q.normal.reduce((s,x,i)=>s+x*q.xAxis[i],0),0);
  near(q.normal.reduce((s,x,i)=>s+x*plane.normal[i],0),0);
  const [part]=await k.replay([disc('f',4,{plane:p})]);
  near(part.volumeMm3,40*Math.PI,1e-4);
});

test('Trục hai điểm, giao tuyến và các trường hợp suy biến',()=>{
  const a=axisThrough([1,2,3],[1,5,7]);
  near(a.direction[1],0.6);near(a.direction[2],0.8);
  assert.throws(()=>axisThrough(a.origin,a.origin),/trùng/);
  const p={origin:[2,0,0],normal:[1,0,0],xAxis:[0,1,0]};
  const q={origin:[0,3,0],normal:[0,1,0],xAxis:[1,0,0]};
  assert.deepEqual(planeIntersection(p,q),{origin:[2,3,0],direction:[0,0,1]});
  assert.throws(()=>planeIntersection(p,p),/song song/);
  assert.throws(()=>tangentPlane(a,3,a.origin),/trên trục/);
  assert.throws(()=>edgePlane({points:[1,1,1,1,1,1]},[0,0,0]),/suy biến/);
  const r=edgePlane({points:[0,0,0,4,0,0,4,6,0]},[3.9,3,0]);
  assert.deepEqual(r.origin,[4,3,0]);assert.deepEqual(r.normal,[0,1,0]);
});

test('Tệp My3D giữ tên và trạng thái ẩn, xóa hình phụ không làm mất mặt phẳng của bước đùn',async()=>{
  const axis=axisThrough([1,2,3],[1,2,4]);
  const plane=tangentPlane(axis,4,[5,2,3]);
  let list=addConstruct([], {kind:'axis',axis},'a');
  list=addConstruct(list,{kind:'plane',plane},'b');
  list=setHidden(renameConstruct(list,'b','Mặt bên'),'b',true);
  assert.equal(sanitizeConstructs([...list,list[0],{...list[0],id:'x',axis:{...axis,direction:[0,0,0]}}]).length,2);
  for(const steps of [[],[disc('e',4,{plane})]]){
    const doc=parseMy3dFile(serializeCadDocument({name:'Thử',unit:'mm',steps,sketch:{version:1,strokes:[],plane},items:{groups:[],bodies:{},constructs:list}})).document;
    assert.deepEqual(doc.sketch.plane.origin,plane.origin);
    assert.equal(doc.items.constructs[1].name,'Mặt bên');
    assert.equal(doc.items.constructs[1].hidden,true);
    assert.deepEqual(doc.items.constructs[0].axis,axis);
    doc.items.constructs=removeConstruct(doc.items.constructs,'b');
    if(steps.length)near((await k.replay(doc.steps))[0].volumeMm3,40*Math.PI,1e-4);
  }
});

import {withParams} from '../src/historyOps.ts';
import {advance,emptyHistory} from '../src/editHistory.ts';

test('Hoàn tác và làm lại sau khi sửa hộp, đùn cắt xuyên và bo cạnh trên nhân CAD',async()=>{
  const base = [box('a',[40,30,20]),disc('c',10,{mode:'subtract',target:'a',through:true}),
    {id:'bo',type:'fillet',name:'Bo cạnh',bodyId:'a',index:0,value:1}];
  const original = {steps:base};
  const wider = {steps:[withParams(base[0],{width:50}),base[1],base[2]]};
  const larger = {steps:[wider.steps[0],withParams(base[1],{'profile.d':15}),base[2]]};
  const volume = async state => {
    const text = serializeCadDocument({name:'Đế có lỗ',unit:'mm',steps:state.steps});
    const parsed = parseMy3dFile(text);
    assert.equal(parsed.ok,true);
    const [b] = await k.replay(parsed.document.steps);
    assert.equal(b.bodyId,'a');
    assert.ok(b.faces.some(f=>f.surfaceType==='cylinder' && Math.abs(f.radiusMm-1)<1e-6));
    return b.volumeMm3;
  };
  const a=await volume(original), b=await volume(wider), c=await volume(larger);
  near(b-a,10*30*20,0.01);
  near(b-c,20*Math.PI*(7.5**2-5**2),0.02);
  let h=advance(advance(emptyHistory(),original,'edit'),wider,'edit');
  near(await volume(h.past.at(-1)),b);
  h=advance(h,larger,'undo');
  near(await volume(h.past.at(-1)),a);
  near(await volume(h.future.at(-1)),c);
});
