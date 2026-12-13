import {Vector3,type Camera} from 'three';

// Chiếu các mặt khối theo đúng hướng máy ảnh. Nhấn một mặt để nhìn vuông góc.
export function createViewCube(camera:Camera, choose:(view:string)=>void){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=360;
 canvas.style.cssText='position:fixed;right:8px;top:58px;width:130px;height:130px;touch-action:none;display:none';
 document.body.appendChild(canvas);
 const ctx=canvas.getContext('2d')!;
 const faces=[
  ['right','Phải',1,0,0],['left','Trái',-1,0,0],
  ['top','Trên',0,1,0],['bottom','Dưới',0,-1,0],
  ['front','Trước',0,0,1],['back','Sau',0,0,-1],
 ] as const;
 let hits:{path:Path2D;view:string}[]=[];
 canvas.onpointerup=e=>{
   const r=canvas.getBoundingClientRect();
   const face=hits.find(({path})=>ctx.isPointInPath(path,(e.clientX-r.left)*360/r.width,(e.clientY-r.top)*360/r.height));
   choose(face?.view??'iso');
 };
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
     ctx.fillStyle=y?'#ffffff':x?'#c8d0d9':'#e5e9ee';
     ctx.lineWidth=3;ctx.strokeStyle='#8793a4';ctx.fill(path);ctx.stroke(path);
     if(c.z>.24){
       const h=project(u),k=project(v);
       ctx.save();ctx.transform(h.x,-h.y,-k.x,k.y,180+c.x*68,177-c.y*68);
       ctx.fillStyle='#374352';ctx.font='bold 30px sans-serif';ctx.fillText(label,0,1);ctx.restore();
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
 return {draw,show(){canvas.style.display='block';draw()}};
}
