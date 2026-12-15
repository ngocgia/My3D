import {Vector3,type Camera} from 'three';

// Quay vị trí máy ảnh quanh điểm nhìn (trục đứng là Y của cảnh): kéo ngang đổi phương vị,
// kéo dọc đổi độ cao, giữ khoảng cách và không lật qua đỉnh.
export function orbitOffset(offset:[number,number,number],dx:number,dy:number,speed=.01):[number,number,number]{
 const [x,y,z]=offset,r=Math.hypot(x,y,z);
 if(r<1e-12)return offset;
 const eps=.01;
 const phi=Math.min(Math.PI-eps,Math.max(eps,Math.acos(Math.max(-1,Math.min(1,y/r)))-dy*speed));
 const theta=Math.atan2(x,z)-dx*speed;
 return [r*Math.sin(phi)*Math.sin(theta),r*Math.cos(phi),r*Math.sin(phi)*Math.cos(theta)];
}
export const CUBE_DRAG_SLOP=6;

// Chiếu các mặt khối theo đúng hướng máy ảnh. Chạm một mặt để nhìn vuông góc, kéo trên khối để xoay liên tục.
export function createViewCube(camera:Camera, choose:(view:string)=>void, rotate?:(dx:number,dy:number)=>void){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=360;
 canvas.style.cssText='position:fixed;right:60px;top:14px;width:112px;height:112px;touch-action:none;display:none';
 document.body.appendChild(canvas);
 const ctx=canvas.getContext('2d')!;
 const faces=[
  ['right','Phải',1,0,0],['left','Trái',-1,0,0],
  ['top','Trên',0,1,0],['bottom','Dưới',0,-1,0],
  ['front','Trước',0,0,1],['back','Sau',0,0,-1],
 ] as const;
 let hits:{path:Path2D;view:string}[]=[];
 let drag:{id:number;x:number;y:number;moved:boolean}|null=null;
 canvas.onpointerdown=e=>{drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};e.preventDefault();try{canvas.setPointerCapture(e.pointerId)}catch{}};
 canvas.onpointermove=e=>{
   if(!drag||drag.id!==e.pointerId||!rotate)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
   if(!drag.moved&&Math.hypot(dx,dy)<=CUBE_DRAG_SLOP)return;
   drag.moved=true;drag.x=e.clientX;drag.y=e.clientY;rotate(dx,dy);
 };
 canvas.onpointercancel=()=>{drag=null};
 canvas.onpointerup=e=>{
   const was=drag;drag=null;
   if(was?.moved)return;
   const r=canvas.getBoundingClientRect();
   const face=hits.find(({path})=>ctx.isPointInPath(path,(e.clientX-r.left)*360/r.width,(e.clientY-r.top)*360/r.height));
   choose(face?.view??'iso');
 };
 let dark=false;
 function place(left:boolean,night:boolean){
   dark=night;
   canvas.style.left=left?'60px':'auto';
   canvas.style.right=left?'auto':'60px';
   canvas.style.top='clamp(14px, 664px - 100vw, 59px)';
   draw();
 }
 function draw(){
   if(canvas.style.display==='none')return;
   ctx.clearRect(0,0,360,360);hits=[];
   const inv=camera.quaternion.clone().invert();
   const project=(p:Vector3)=>p.clone().applyQuaternion(inv);
   ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
   for(const [view,label,x,y,z] of faces){
     const normal=new Vector3(x,y,z),c=project(normal);
     if(c.z<.001)continue;
     const u=new Vector3().crossVectors(y?new Vector3(0,0,y>0?-1:1):new Vector3(0,1,0),normal);
     const v=new Vector3().crossVectors(normal,u);
     const path=new Path2D();
     for(const [i,j] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
       const a=project(normal.clone().addScaledVector(u,i).addScaledVector(v,j));
       path.lineTo(180+a.x*68,177-a.y*68);
     }
     path.closePath();hits.push({path,view});
     ctx.fillStyle=dark?(y?'#575759':x?'#333336':'#454548'):y?'#ffffff':x?'#c8d0d9':'#e5e9ee';
     ctx.lineWidth=3;ctx.strokeStyle=dark?'#1a1a1c':'#a8a9ad';ctx.fill(path);ctx.stroke(path);
     if(c.z>.24){
       const h=project(u),k=project(v);
       ctx.save();ctx.transform(h.x,-h.y,-k.x,k.y,180+c.x*68,177-c.y*68);
       ctx.fillStyle=dark?'#f1f1f2':'#374352';ctx.font='bold 30px sans-serif';ctx.fillText(label,0,1);ctx.restore();
     }
   }
   for(const [label,color,dir] of [['X','#cf4246',new Vector3(1,0,0)],['Y','#218650',new Vector3(0,0,-1)],['Z','#1477da',new Vector3(0,1,0)]] as const){
     const p=project(dir);
     if(Math.abs(p.z)>.97)continue;
     const a=Math.atan2(-p.y,p.x);
     ctx.font='bold 29px sans-serif';ctx.fillStyle=color;
     ctx.fillText(label,180+145*Math.cos(a),177+145*Math.sin(a));
   }
 }
 return {place,draw,show(){canvas.style.display='block';draw()}};
}
