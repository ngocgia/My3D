import type {ClosedProfile2D} from './cad/sketch.ts';
export type Point=[number,number];
export type Shape2D='polygon'|'rectangle'|'circle'|'ellipse';
export type Outline={kind:Shape2D;points:Point[]};
// plane: mặt cắt đặt trên mặt phẳng riêng (có thể nghiêng), khi đó bỏ qua z.
export type Section={outline:Outline;z:number;plane?:import('./cad/schema.ts').PlaneFrame};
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

// Vùng kín tìm từ nhiều nét: biên ngoài, các lỗ, và đường tròn chính xác khi biên ngoài là một đường tròn.
// Lỗ luôn là đa giác; lỗ tròn được lấy mẫu thành đa giác, chưa phải đường cong giải tích.
export type RegionData={outer:Point[];holes?:Point[][];oval?:{cx:number;cy:number;rx:number;ry:number}};
const ringArea=(pts:Point[])=>pts.reduce((s,p,i)=>{const q=pts[(i+1)%pts.length];return s+p[0]*q[1]-q[0]*p[1]},0)/2;
const finitePts=(pts:Point[])=>pts.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=100000));
export function profileFromRegion(r:RegionData,id:string):Profile{
  const holes=r.holes??[];
  if(holes.length>32||holes.some(h=>h.length<3||h.length>256||!finitePts(h)))throw Error('Lỗ của vùng kín không hợp lệ.');
  const holesArea=holes.reduce((s,h)=>s+Math.abs(ringArea(h)),0);
  const hv=holes.map(h=>h.map(([x,y])=>({x,y})));
  if(r.oval){
    const {cx,cy,rx,ry}=r.oval;
    if(![cx,cy,rx,ry].every(Number.isFinite)||Math.min(rx,ry)<1e-6||Math.max(rx,ry,Math.abs(cx),Math.abs(cy))>100000)throw Error('Đường tròn của vùng kín không hợp lệ.');
    return {id,outer:[],holes:hv,sourceEntityIds:[],centroid:{x:cx,y:cy},areaMm2:Math.PI*rx*ry-holesArea,oval:{rx,ry}};
  }
  if(r.outer.length<3||r.outer.length>256||!finitePts(r.outer))throw Error('Biên vùng kín không hợp lệ.');
  const base=makeProfile({kind:'polygon',points:r.outer},id);
  if(base.areaMm2-holesArea<=1e-9)throw Error('Vùng kín có diện tích bằng 0.');
  return {...base,holes:hv,areaMm2:base.areaMm2-holesArea};
}
