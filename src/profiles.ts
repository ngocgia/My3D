import type {ClosedProfile2D} from './cad/sketch.ts';
export type Point=[number,number];
export type Shape2D='polygon'|'rectangle'|'circle'|'ellipse';
export type Outline={kind:Shape2D;points:Point[]};
export type Section={outline:Outline;z:number};
export type Profile=ClosedProfile2D & {oval?:{rx:number;ry:number}};

export function outlinePoints({kind,points}:Outline):Point[]{
  if(kind==='polygon'||points.length<2)return points;
  const [[x,y],[u,v]]=points;
  if(kind==='rectangle')return [[x,y],[u,y],[u,v],[x,v]];
  const rx=kind==='circle'?Math.hypot(u-x,v-y):Math.abs(u-x);
  const ry=kind==='circle'?rx:Math.abs(v-y);
  // Chỉ dùng các điểm lấy mẫu để vẽ bản xem trước.
  return Array.from({length:64},(_,i)=>[x+rx*Math.cos(i*Math.PI/32),y+ry*Math.sin(i*Math.PI/32)]);
}

export function makeProfile(outline:Outline,id:string):Profile{
  const {points,kind}=outline;
  if(points.length>256||points.length<(kind==='polygon'?3:2)||points.some(p=>p.length!==2||p.some(n=>!Number.isFinite(n)||Math.abs(n)>100000)))throw Error('Biên dạng chưa đủ điểm hoặc tọa độ không hợp lệ.');
  const common={id,holes:[],sourceEntityIds:[]};
  if(kind==='circle'||kind==='ellipse'){
    const [[x,y],[u,v]]=points;
    const rx=kind==='circle'?Math.hypot(u-x,v-y):Math.abs(u-x);
    const ry=kind==='circle'?rx:Math.abs(v-y);
    if(Math.min(rx,ry)<1e-6)throw Error('Bán trục phải lớn hơn 0.');
    return {...common,outer:[],centroid:{x,y},areaMm2:Math.PI*rx*ry,oval:{rx,ry}};
  }
  const outer=outlinePoints(outline).map(([x,y])=>({x,y}));
  let twice=0,cx=0,cy=0;
  outer.forEach((p,i)=>{
    const q=outer[(i+1)%outer.length],a=p.x*q.y-p.y*q.x;
    twice+=a;cx+=a*(p.x+q.x);cy+=a*(p.y+q.y);
  });
  if(Math.abs(twice)<1e-8)throw Error('Diện tích biên dạng bằng 0.');
  if(twice<0)outer.reverse();
  return {...common,outer,areaMm2:Math.abs(twice)/2,centroid:{x:cx/(3*twice),y:cy/(3*twice)}};
}
