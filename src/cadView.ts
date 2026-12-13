import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { KernelBridge } from './kernel/bridge';
import { workerSource } from './kernel/workerSource';
import { BinaryReceiver, encodeBase64, TRANSFER_CHUNK_BYTES, MAX_KERNEL_BYTES } from './kernel/transfer';
import type { replay, Step, PickInfo } from './kernel/replay';
import { projectPoints, sanitizePlane, XY } from './sketchPlane';
import { createGizmo } from './gizmo';
import { matrixOf, type Xform } from './transformMath';
import { resolvePick, boxSelect as selectInBox, type PickFilter, type ScreenRect } from './pickFilter';

type Bodies=Awaited<ReturnType<typeof replay>>;
export function cadView(group:THREE.Group,send:(msg:object)=>void,draw:()=>void,dispose:(mesh:THREE.Object3D)=>void){
  let token='', receiver:BinaryReceiver|undefined, bodies:Bodies=[], committed:Step[]=[];
  let active=false;
  // Bộ lọc chọn hiện tại và các khối đang được chọn nhiều.
  let filter:PickFilter='all', many:string[]=[];
  const bridge=new KernelBridge(workerSource,message=>send({type:'cadLost',message}));
  const meshes=new Map<string,THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>>();
  // Xem trước biến đổi: các khối đang biến đổi được đặt theo ma trận, tay nắm nằm tại tâm xoay sau khi dịch.
  const gizmo=createGizmo(group.parent??group);
  let preview:{ids:string[];xform:Xform;gizmo:boolean}|null=null;
  const upright=new THREE.Matrix4().makeRotationX(-Math.PI/2);
  function applyPreview(){
    for(const [id,m] of meshes){
      if(preview&&preview.ids.includes(id)){
        const r=matrixOf(preview.xform);
        m.matrixAutoUpdate=false;
        m.matrix.copy(upright).multiply(new THREE.Matrix4().set(...(r as [number,number,number,number,number,number,number,number,number,number,number,number,number,number,number,number])));
        m.matrixWorldNeedsUpdate=true;
      }else if(!m.matrixAutoUpdate){m.matrixAutoUpdate=true;m.updateMatrix()}
    }
    const targets=preview?bodies.filter(b=>preview!.ids.includes(b.bodyId)):[];
    if(preview?.gizmo&&targets.length){
      const p=preview.xform.pivot,t=preview.xform.translation;
      const size=Math.max(8,...targets.map(b=>Math.hypot(...b.boundingBox.max.map((v,i)=>v-b.boundingBox.min[i]))))*.45;
      gizmo.show([p[0]+t[0],p[1]+t[1],p[2]+t[2]],size);
    }else gizmo.hide();
    draw();
  }
  let dragBase:Xform|null=null;
  function gizmoDown(ray:THREE.Ray){
    if(!preview||!gizmo.begin(ray))return false;
    dragBase=JSON.parse(JSON.stringify(preview.xform));return true;
  }
  function gizmoMove(ray:THREE.Ray){
    const r=gizmo.move(ray);if(!r||!preview||!dragBase)return;
    const next:Xform=JSON.parse(JSON.stringify(dragBase));
    if(r.handle.kind==='move')next.translation[r.handle.axis]=Math.round((dragBase.translation[r.handle.axis]+r.delta)*100)/100;
    else{const angle=dragBase.rotationDeg[r.handle.axis]+r.delta;next.rotationDeg=[0,0,0];next.rotationDeg[r.handle.axis]=((angle+540)%360)-180}
    preview.xform=next;applyPreview();
    send({type:'cadGizmo',translation:next.translation,rotationDeg:next.rotationDeg});
  }
  function gizmoUp(){gizmo.end();dragBase=null}
  function show(next:Bodies){
    for(const mesh of meshes.values()) dispose(mesh);
    meshes.clear(); bodies=next;
    for(const b of bodies){
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.BufferAttribute(b.positions,3));
      g.setAttribute('normal',new THREE.BufferAttribute(b.normals,3));
      g.setIndex(new THREE.BufferAttribute(b.indices,1));
      const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:'#a8b1bc',roughness:.5,metalness:.12,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}));
      m.userData.id=b.bodyId;
      m.rotation.x=-Math.PI/2;
      const edges=new THREE.BufferGeometry();
      const points:number[]=[];
      for(const {points:p} of b.edges) for(let i=3;i<p.length;i+=3) points.push(p[i-3],p[i-2],p[i-1],p[i],p[i+1],p[i+2]);
      edges.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
      m.add(new THREE.LineSegments(edges,new THREE.LineBasicMaterial({color:'#38485a'})));
      group.add(m);meshes.set(b.bodyId,m);
    }
    draw();
  }
  function highlight(id:string,pick?:PickInfo){
    for(const [key,m] of meshes){
      m.material.color.set(key===id?'#69b4f5':many.includes(key)?'#8fc6f7':'#a8b1bc');
      while(m.children.length>1){const child=m.children[1];m.remove(child);dispose(child)}
      if(key!==id||!pick||pick.bodyId!==key)continue;
      const b=bodies.find(body=>body.bodyId===key)!;
      const f=b.faces[pick.face],edge=b.edges[pick.edge];
      if(f){
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',m.geometry.attributes.position);
        g.setIndex(m.geometry.index);
        g.setDrawRange(3*f.startTriangle,3*f.triangleCount);
        m.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:'#2388eb',side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})));
      }
      const vertex=pick.vertex!==undefined&&pick.vertex>=0?b.vertices[pick.vertex]:undefined;
      if(vertex){
        const size=Math.max(.4,Math.hypot(...b.boundingBox.max.map((v,i)=>v-b.boundingBox.min[i]))/80);
        const dot=new THREE.Mesh(new THREE.SphereGeometry(size,16,12),new THREE.MeshBasicMaterial({color:'#ff9900',depthTest:false}));
        dot.position.fromArray(vertex.position);dot.renderOrder=3;m.add(dot);
      }
      if(edge){
        const g=new LineGeometry().setPositions(edge.points);
        const line=new Line2(g,new LineMaterial({color:'#ff9900',linewidth:4,depthTest:false}));
        line.renderOrder=2;m.add(line);
      }
    }
    draw();
  }
  function pick(hit?:THREE.Intersection){
    const bodyId=hit?.object.userData.id;
    const b=bodies.find(v=>v.bodyId===bodyId);
    if(!hit||!b){ send({type:'cadPick',id:null});return; }
    const point=hit.object.worldToLocal(hit.point.clone());
    const result=resolvePick(b,hit.faceIndex??-1,[point.x,point.y,point.z],filter);
    if(!result){send({type:'cadPick',id:null});return}
    send({type:'cadPick',id:bodyId,pick:filter==='body'?undefined:result});
  }
  async function receive(msg:any){
    try{
      if(msg.type==='kernelStart'){ active=true;token=msg.token;receiver=new BinaryReceiver(msg.byteLength);send({type:'kernelAck',token,index:-1}); }
      if(msg.type==='kernelChunk'&&msg.token===token&&receiver){
        const done=receiver.append(msg.index,msg.encoded);
        send({type:'kernelAck',token,index:msg.index});
        if(done){const buffer=receiver.take();receiver=undefined;await bridge.initialize(buffer);send({type:'cadReady'})}
      }
      if(msg.type==='cadBuild'){
        let next:Bodies;
        try{next=await bridge.call<Bodies>('replay',[msg.steps])}
        catch(error){
          try{await bridge.call('replay',[committed])}catch{send({type:'cadLost',message:'Không khôi phục được mô hình.'});return}
          throw error;
        }
        show(next);committed=msg.steps;applyPreview();
        send({type:'cadBuilt',bodies:bodies.map(({bodyId,name,volumeMm3,surfaceAreaMm2,boundingBox})=>({bodyId,name,volumeMm3,surfaceAreaMm2,boundingBox}))});
      }
      if(msg.type==='cadPreview'){
        const x=msg.xform as Xform|null;
        const ok=(v:unknown)=>Array.isArray(v)&&v.length===3&&v.every(n=>typeof n==='number'&&Number.isFinite(n));
        if(!gizmo.dragging)preview=x&&Array.isArray(msg.ids)&&msg.ids.length&&ok(x.translation)&&ok(x.rotationDeg)&&ok(x.pivot)&&Number.isFinite(x.scale)&&x.scale>0&&(!x.scaleAxes||ok(x.scaleAxes)&&x.scaleAxes.every(v=>v>0))
          ?{ids:msg.ids.filter((id:unknown)=>typeof id==='string'),xform:x,gizmo:!!msg.gizmo}:null;
        applyPreview();
      }
      if(msg.type==='cadFilter'&&['all','body','face','edge','vertex'].includes(msg.mode))filter=msg.mode;
      if(msg.type==='cadSelect'){
        many=Array.isArray(msg.ids)?msg.ids:[];
        for(const [id,mesh] of meshes)mesh.visible=!msg.hidden?.includes(id);
        highlight(msg.id,msg.pick);
      }
      // Chiếu cạnh đã chọn lên mặt phẳng phác thảo, trả về dãy điểm 2D cục bộ.
      if(msg.type==='cadProjectEdge'){
        const b=bodies.find(v=>v.bodyId===msg.bodyId),edge=b?.edges[msg.edge];
        const plane=sanitizePlane(msg.plane)??XY;
        send(edge?{type:'cadProjected',points:projectPoints(plane,edge.points)}:{type:'cadProjected',error:'Hãy chọn một cạnh để chiếu.'});
      }
      if(msg.type==='cadDrawing'){
        const ids=msg.id?[msg.id]:bodies.map(b=>b.bodyId);
        const views=[];
        for(const [direction,up] of [[[0,-1,0],[0,0,1]],[[0,0,1],[0,1,0]],[[1,0,0],[0,0,1]]]){
          views.push(await bridge.call('projectView2D',[ids,direction,up]));
        }
        send({type:'drawingReady',views});
      }
      if(msg.type==='cadExport'){
        const bytes=await bridge.call<Uint8Array>('exportFormat',[bodies.map(b=>b.bodyId),msg.format]);
        if(bytes.length>MAX_KERNEL_BYTES)throw Error('Tệp xuất vượt 32 MB.');
        send({type:'fileStart',length:bytes.length,format:msg.format});
        for(let i=0;i<bytes.length;i+=TRANSFER_CHUNK_BYTES){
          send({type:'fileChunk',index:i/TRANSFER_CHUNK_BYTES,data:encodeBase64(bytes.subarray(i,i+TRANSFER_CHUNK_BYTES))});
          await new Promise(resolve=>setTimeout(resolve,10));
        }
      }
    }catch(e){send({type:msg.type.startsWith('kernel')?'cadLost':'cadError',message:e instanceof Error?e.message:'Không thể dựng hình.'})}
  }
  // Chọn các khối hiển thị theo vùng quét; dùng 8 góc hộp bao chiếu lên màn hình.
  function boxSelect(rect:ScreenRect,project:(v:THREE.Vector3)=>[number,number]){
    const projected=[...meshes].filter(([,m])=>m.visible).map(([id,m])=>{
      m.geometry.computeBoundingBox();const b=m.geometry.boundingBox!;m.updateMatrixWorld();
      const points:[number,number][]=[];
      for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])points.push(project(m.localToWorld(new THREE.Vector3(x,y,z))));
      return {id,points};
    });
    send({type:'cadBoxSelect',ids:selectInBox(rect,projected)});
  }
  return {receive,pick,boxSelect,gizmoDown,gizmoMove,gizmoUp,get active(){return active}};
}
