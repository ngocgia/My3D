import {layoutDrawing,svg,dxf,pdf} from '../src/drawing.ts';
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {OcctAdapter} from '../src/kernel/OcctAdapter.ts';
import {replay} from '../src/kernel/replay.ts';
import {makeProfile} from '../src/profiles.ts';

let kernel;
before(async()=>{
 const bytes=await readFile('assets/kernel/occt-wasm.wasm');
 kernel=new OcctAdapter({wasm:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
 await kernel.initialize();
});
after(()=>kernel.dispose());
const near=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,a+' khác '+b);
const run=async(...commands)=>(await replay(kernel,commands.map((f,i)=>({...f,id:'s'+i,name:'Mẫu'}))))[0];
const primitive={type:'primitive',outputBodyId:'b',width:20,height:5,depth:20,position:[0,0,0],rotationDeg:[0,0,0]};
const circle={kind:'circle',points:[[0,0],[2,0]]};
const rect={kind:'rectangle',points:[[-2,-2],[2,2]]};
test('Khối cầu, nón và xuyến có đáy Z bằng 0 và thể tích đúng',async()=>{
 for(const [kind,volume] of [['sphere',4000*Math.PI/3],['cone',500*Math.PI/3],['torus',2*Math.PI**2*7.5*2.5**2]]){
   const m=await run({...primitive,kind});
   near(m.volumeMm3,volume);near(m.boundingBox.min[2],0);
 }
 await assert.rejects(run({...primitive,kind:'torus',height:10}),/Đường kính/);
});
test('Đùn tròn và elip theo hai hướng, giữ đúng bán trục',async()=>{
 const c=await run({type:'extrude',...circle,value:10,symmetric:true,z:3});
 near(c.volumeMm3,40*Math.PI);near(c.boundingBox.min[2],-2);
 assert.ok(c.faces.some(f=>f.surfaceType==='cylinder'));
 for(const [x,y] of [[2,4],[4,2]]){
   const e=await run({type:'extrude',kind:'ellipse',points:[[0,0],[x,y]],value:-10});
   // OpenCASCADE tích phân số trên mặt elip. Cho phép sai số tương đối một phần triệu.
   near(e.volumeMm3,80*Math.PI,80*Math.PI*1e-6);near(e.boundingBox.max[0],x);near(e.boundingBox.max[1],y);
 }
});
test('Đùn cắt tròn và giao trực tiếp, giữ mã khối đích',async()=>{
 for(const mode of ['subtract','intersect']){
  const m=await run({...primitive,kind:'box'},{type:'extrude',...circle,mode,target:'b',value:10});
  assert.equal(m.bodyId,'b');near(m.volumeMm3,mode==='subtract'?2000-20*Math.PI:20*Math.PI);
 }
});
test('Quét biên dạng qua góc vuông và dựng lại không rò rỉ khối',async()=>{
 for(const outline of [circle,rect]){
   const path=[[0,0],[0,10],[10,10]];
   const m=await run({type:'sweep',outline,path});
   near(m.volumeMm3,outline===circle?80*Math.PI:320,.001);
   assert.equal(kernel.getStats().bodyCount,1);
 }
 await assert.rejects(run({type:'sweep',outline:rect,path:[[0,0],[0,0]]}),/trùng/);
 kernel.disposeAll();assert.equal(kernel.getStats().handleCount,0);
});
test('Chuyển tiếp mặt cắt tạo nón cụt và nối ba tầng',async()=>{
 const sections=[{outline:circle,z:0},{outline:{kind:'circle',points:[[0,0],[4,0]]},z:12}];
 near((await run({type:'loft',sections,ruled:true})).volumeMm3,112*Math.PI);
 const three=[0,10,20].map(z=>({outline:rect,z}));
 near((await run({type:'loft',sections:three,ruled:false})).volumeMm3,320);
 await assert.rejects(run({type:'loft',sections:sections.reverse(),ruled:true}),/Cao độ/);
});
test('Phác thảo suy biến bị từ chối và dự án đa giác cũ vẫn đọc được',async()=>{
 assert.throws(()=>makeProfile({kind:'ellipse',points:[[2,0],[2,4]]},'e'));
 near((await run({type:'extrude',points:[[0,0],[5,0],[5,4]],value:3})).volumeMm3,30);
});
test('Chiếu khối có lỗ, lọc nét trùng và xuất PDF, SVG, DXF đơn vị mm',async()=>{
 const box={...primitive,kind:'box'};
 await run(box);
 const initial=kernel.getStats().handleCount;
 const v=await kernel.projectView2D(['b'],[0,0,1],[0,1,0]);
 assert.equal(v.visibleSegments.length,4);assert.equal(v.hiddenSegments.length,0);
 assert.equal(kernel.getStats().handleCount,initial);
 await run(box,{type:'extrude',...circle,mode:'subtract',target:'b',value:20});
 const views=[];
 for(const [dir,up] of [[[0,-1,0],[0,0,1]],[[0,0,1],[0,1,0]],[[1,0,0],[0,0,1]]]){
   views.push(await kernel.projectView2D(['b'],dir,up));
 }
 assert.ok(views[0].hiddenSegments.length>=2);
 assert.ok(views[1].visibleSegments.length>10);
 const layout=layoutDrawing(views,'A4',true,-1);
 assert.ok(layout.hidden.length>0);
 assert.equal(layoutDrawing(views,'A3',false,0).hidden.length,0);
 assert.match(svg(layout),/297mm/);
 const document=pdf(layout);
 assert.ok(document.startsWith('%PDF-1.4'));
 assert.equal(document.indexOf('xref'),Number(document.split('startxref\n')[1].split('\n')[0]));
 assert.match(dxf(views[0],true),/NET_KHUAT/);
 assert.doesNotMatch(dxf(views[0],false),/NET_KHUAT/);
});

import {ReplayCache} from '../src/kernel/replayCache.ts';

test('Chỉ tính lại nhánh bị sửa, dịch 10 thành 20 mm và đối chiếu với dựng từ đầu',async()=>{
 const cache=new ReplayCache();
 const a={...primitive,id:'a',kind:'box',name:'Đế'};
 const b={...a,id:'b',outputBodyId:'khac',position:[50,0,0]};
 const move=x=>({type:'transform',id:'d',name:'Dịch',bodyIds:['b'],translationMm:[x,0,0],rotationDeg:[0,0,0],pivotMm:[0,0,0],scaleFactor:1,copy:false});
 const bo={type:'fillet',name:'Bo',id:'bo',bodyId:'b',index:0,value:1};
 const signature=list=>list.map(m=>[m.bodyId,m.boundingBox,m.volumeMm3,m.surfaceAreaMm2,m.faces.length,m.edges.length]);
 await replay(kernel,[a,move(10),b,bo],cache);
 const steps=[a,move(20),b,bo];
 const changed=await replay(kernel,steps,cache);
 assert.equal(cache.hits,2);
 near(changed[0].boundingBox.min[0],10);
 near(changed[0].boundingBox.max[0],30);
 assert.deepEqual(signature(changed),signature(await replay(kernel,steps)));
 const repeated=await replay(kernel,steps,cache);
 assert.equal(cache.hits,4);
 near(repeated[0].volumeMm3,changed[0].volumeMm3);
 const disabled=new ReplayCache(1);
 await replay(kernel,steps,disabled);
 await replay(kernel,steps,disabled);
 assert.equal(disabled.hits,0);
});

test('Bộ nhớ đệm vô hiệu hóa phép khoét khi khối công cụ đổi kích thước',async()=>{
 const cache=new ReplayCache();
 const original=JSON.parse(await readFile('docs/cad05/De05.my3d','utf8')).steps;
 const before=await replay(kernel,original,cache);
 const steps=structuredClone(original);
 steps[1].width+=2;
 const changed=await replay(kernel,steps,cache);
 assert.equal(cache.hits,2);
 assert.notEqual(changed[0].volumeMm3,before[0].volumeMm3);
 const cold=await replay(kernel,steps);
 near(changed[0].volumeMm3,cold[0].volumeMm3);
 const hot=await replay(kernel,steps,cache);
 assert.equal(cache.hits,5);
 assert.deepEqual(hot.map(b=>b.bodyId),cold.map(b=>b.bodyId));
 assert.equal(kernel.getStats().bodyCount,2);
});

import {pathOf} from '../src/sketchDoc.ts';
test('Quét mặt cắt tròn theo đường gấp khúc ba đoạn mở đã lưu',async()=>{
 const path=pathOf({id:'p',kind:'polyline',points:[[0,0],[0,10],[10,10],[10,20]]});
 const body=await run({type:'sweep',outline:circle,path});
 near(body.volumeMm3,120*Math.PI,0.001);
});
