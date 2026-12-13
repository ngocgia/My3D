import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { KernelBridge } from './kernel/bridge';
import { workerSource } from './kernel/workerSource';
import { BinaryReceiver, encodeBase64, TRANSFER_CHUNK_BYTES, MAX_KERNEL_BYTES } from './kernel/transfer';
import type { replay, Step, PickInfo } from './kernel/replay';

type Bodies=Awaited<ReturnType<typeof replay>>;
export function cadView(group:THREE.Group,send:(msg:object)=>void,draw:()=>void,dispose:(mesh:THREE.Object3D)=>void){
  let token='', receiver:BinaryReceiver|undefined, bodies:Bodies=[], committed:Step[]=[];
  let active=false;
  const bridge=new KernelBridge(workerSource,message=>send({type:'cadLost',message}));
  const meshes=new Map<string,THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>>();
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
      m.material.color.set(key===id?'#69b4f5':'#a8b1bc');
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
    const t=hit.faceIndex??-1;
    const face=b.faces.findIndex(f=>t>=f.startTriangle&&t<f.startTriangle+f.triangleCount);
    const point=hit.object.worldToLocal(hit.point.clone());
    const line=new THREE.Line3(),near=new THREE.Vector3();
    let edge=-1,best=Infinity;
    b.edges.forEach(({points:p},index)=>{
      for(let i=3;i<p.length;i+=3){
        line.start.fromArray(p,i-3);line.end.fromArray(p,i);
        const d=line.closestPointToPoint(point,true,near).distanceToSquared(point);
        if(d<best){best=d;edge=index}
      }
    });
    send({type:'cadPick',id:bodyId,pick:{bodyId,face,edge,length:b.edges[edge]?.lengthMm,area:b.faces[face]?.areaMm2}});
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
        show(next);committed=msg.steps;
        send({type:'cadBuilt',bodies:bodies.map(({bodyId,name,volumeMm3,surfaceAreaMm2,boundingBox})=>({bodyId,name,volumeMm3,surfaceAreaMm2,boundingBox}))});
      }
      if(msg.type==='cadSelect'){
        for(const [id,mesh] of meshes)mesh.visible=!msg.hidden?.includes(id);
        highlight(msg.id,msg.pick);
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
  return {receive,pick,get active(){return active}};
}
