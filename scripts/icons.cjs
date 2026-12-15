// Biểu tượng My3D trên lưới 24 đơn vị. Tô đa giác và làm mịn bằng lấy mẫu dưới điểm ảnh.
const {PNG}=require('pngjs');
const {writeFileSync,mkdirSync}=require('node:fs');
const arc=(x,y,r,a=0,b=360)=>Array.from({length:49},(_,i)=>{
 const t=(a+(b-a)*i/48)*Math.PI/180;
 return [x+r*Math.cos(t),y+r*Math.sin(t)];
}).flat().join(' ');
const circle=(x,y,r)=>'+'+arc(x,y,r);
const paths={
 cube:['+12 1 22 6.5 12 12 2 6.5','+2 8 11.3 13.2 11.3 23 2 17.6','+22 8 12.7 13.2 12.7 23 22 17.6'],
 down:['6 9 12 15 18 9'],close:['6 6 18 18','18 6 6 18'],
 undo:[arc(12,12,10),'10 7 6.5 10.5 10 14','7 10.5 13 10.5 15 11 16.5 13 16.5 16'],
 redo:[arc(12,12,10),'14 7 17.5 10.5 14 14','17 10.5 11 10.5 9 11 7.5 13 7.5 16'],
 sketch:[arc(18,18,14,180,270),'2 18 6 18 6 22 2 22 2 18','17 2 21 2 21 6 17 6 17 2','11 14 17 14','14 11 14 17',circle(8.1,8.1,1.9)],
 add:['+5 2 19 2 21 3 22 5 22 19 21 21 19 22 5 22 3 21 2 19 2 5 3 3','-11 6 13 6 13 11 18 11 18 13 13 13 13 18 11 18 11 13 6 13 6 11 11 11'],
 edit:[arc(5,17.5,3),arc(12,19,2.6),'7 15 18 4 22 3 12 15 12 16','10 12 3 3 6 4 12 10',circle(19,18,1.8),circle(21,13,1.2)],
 move:['+12 6 17 9 12 12 7 9','+6.8 10.5 11.3 13 11.3 18 6.8 15.3','+17.2 10.5 12.7 13 12.7 18 17.2 15.3','12 1 12 4','10 3 12 1 14 3','2 19 5 17','2 16 2 19 5 20','19 17 22 19','19 20 22 19 22 16'],
 history:[arc(12,12,9.5,193,510),'1 6 2.5 10 6 8','12 6 12 12 8.5 14'],
 items:['+1 7 12 1 23 7 12 13','+1 12 4 10.4 12 14.7 20 10.4 23 12 12 18','+1 17 4 15.4 12 19.7 20 15.4 23 17 12 23'],
 share:['12 15 12 2','7 7 12 2 17 7','6 10 3 10 3 21 21 21 21 10 18 10'],
 fit:[arc(12,12,3),'12 2 12 9','3 18 9 14','21 18 15 14',circle(12,3,2),circle(3,18,2),circle(21,18,2)],
 grid:['3 3 21 3 21 21 3 21 3 3','9 3 9 21','15 3 15 21','3 9 21 9','3 15 21 15'],
 ruler:['+7 3 13 3 17 5 18 9 18 13 2 13 2 8 4 5','-'+arc(9,8.5,2.7),'+2 15 22 15 22 21 2 21','-5 15 6 15 6 18 5 18','-10 15 11 15 11 19 10 19','-15 15 16 15 16 18 15 18'],
 home:['+1 11 12 1 23 11 20 11 20 21 4 21 4 11','-10 21 10 13 14 13 14 21'],
 check:['3 12 9 18 21 5'],search:[arc(10,10,7.5),'15.5 15.5 22 22'],
 section:['4 21 4 5 12 2 20 5 20 21','4 10 11 3','4 15 15 4','4 20 19 5','9 20 20 9','14 20 20 14','2 21 22 21'],
 more:[arc(12,12,10),...[7,12,17].map(x=>circle(x,12,1.35))],
 line:['4 20 20 4',circle(4,20,2.5),circle(20,4,2.5)],
 rectangle:['2 5 22 5 22 19 2 19 2 5',circle(2,5,2),circle(22,19,2)],
 circle:[arc(12,12,9),circle(12,12,1.5),'12 12 19 6'],
 polygon:['2 12 7 3 17 3 22 12 17 21 7 21 2 12'],
 extrude:['2 16 12 11 22 16 12 22 2 16','12 15 12 2','8 6 12 2 16 6'],
};
mkdirSync('assets/tools',{recursive:true});
for(const [name,parts] of Object.entries(paths)){
 const size=96,w=size*3,a=new Uint8Array(w*w);
 for(const part of parts){
  const fill=/^[+-]/.test(part),p=part.replace(/^[+-]/,'').split(' ').map(Number);
  if(fill){
   for(let j=0;j<w;j++){
    const y=(j+.5)*24/w,xs=[];
    for(let i=0;i<p.length;i+=2){
     const k=(i+2)%p.length;
     if((p[i+1]>y)!==(p[k+1]>y))xs.push(p[i]+(y-p[i+1])*(p[k]-p[i])/(p[k+1]-p[i+1]));
    }
    xs.sort((a,b)=>a-b);
    for(let i=0;i<xs.length;i+=2)a.fill(part[0]==='+'?1:0,j*w+Math.round(xs[i]*w/24),j*w+Math.round(xs[i+1]*w/24));
   }
   continue;
  }
  for(let i=2;i<p.length;i+=2){
   const x=p[i-2],y=p[i-1],dx=p[i]-x,dy=p[i+1]-y;
   for(let u=0;u<w;u++)for(let v=0;v<w;v++){
    const X=(u+.5)*24/w-x,Y=(v+.5)*24/w-y,t=Math.min(1,Math.max(0,(X*dx+Y*dy)/(dx*dx+dy*dy)));
    if((X-t*dx)**2+(Y-t*dy)**2<.82**2)a[v*w+u]=1;
   }
  }
 }
 const png=new PNG({width:size,height:size});
 for(let i=0;i<a.length;i++)if(a[i])png.data[4*(Math.floor(i/w/3)*size+Math.floor(i%w/3))+3]+=28;
 writeFileSync('assets/tools/'+name+'.png',PNG.sync.write(png));
}
