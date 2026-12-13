import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { workerSource } from '../src/kernel/workerSource.ts';
import { migrateV1ToV2 } from '../src/cad/schema.ts';

test('Nhân đã đóng gói dựng lại lịch sử không cộng dồn, giữ mặt và xuất STEP',async t=>{
 const w=new Worker(`
 const {parentPort}=require('node:worker_threads');
 globalThis.self=globalThis;
 globalThis.location={href:'blob:null/my3d'};
 globalThis.WorkerGlobalScope=Object;
 globalThis.postMessage=(v,b)=>parentPort.postMessage(v,b);
 globalThis.process=undefined;
 ${workerSource}
 parentPort.on('message',data=>globalThis.onmessage({data}));
 `,{eval:true});
 t.after(()=>w.terminate());
 let id=0;
 function send(m){
  return new Promise((resolve,reject)=>{
    const done=v=>{w.off('error',reject);if(v.ok)resolve(v.data);else reject(Error(v.error))};
    w.once('message',done);w.once('error',reject);w.postMessage({...m,id:++id});
  });
 }
 const call=(method,...args)=>send({type:'call',method,args});
 const bytes=await readFile('assets/kernel/occt-wasm.wasm');
 await send({type:'init',wasm:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
 const [box]=migrateV1ToV2({version:1,name:'Mẫu',solids:[{id:'b',name:'Hộp',kind:'box',width:20,height:20,depth:20,x:0,y:0,z:0}]}).features;
 const move={type:'transform',id:'t',bodyIds:['b'],pivotMm:[0,0,0],rotationDeg:[0,0,0],scaleFactor:1,copy:false};
 for(const x of [10,20,0,20]){
   const [body]=await call('replay',[box,{...move,translationMm:[x,0,0]}]);
   const {min,max}=body.boundingBox;
   assert.ok(Math.abs((min[0]+max[0])/2-x)<1e-6);
   assert.equal(body.faces.length,6);
 }
 const steps=[box,{type:'fillet',name:'Bo',bodyId:'b',index:0,value:2}];
 const [a]=await call('replay',steps);
 const [b]=await call('replay',steps);
 assert.ok(a.volumeMm3<8000&&a.volumeMm3===b.volumeMm3);
 assert.match(new TextDecoder().decode(await call('exportFormat',['b'],'step')),/ISO-10303-21/);
 const data=await call('exportFormat',['b'],'brep');
 const imported={id:'nguon',type:'import',name:'Nhập',format:'brep',chunks:[Buffer.from(data).toString('base64')]};
 for(let i=0;i<2;i++){
   const [loaded]=await call('replay',[imported]);
   assert.equal(loaded.bodyId,'nguon:nhap:0');
   assert.ok(Math.abs(loaded.volumeMm3-a.volumeMm3)<1e-5);
 }
 const [extruded]=await call('replay',[{type:'extrude',id:'p',name:'Đùn',points:[[0,0],[10,0],[10,5],[0,5]],value:10}]);
 assert.ok(Math.abs(extruded.volumeMm3-500)<1e-6);
});
