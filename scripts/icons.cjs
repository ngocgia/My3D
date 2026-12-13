// Vẽ các biểu tượng nét tròn trên lưới 24 đơn vị, lấy mẫu nhiều lần để làm mịn.
const {PNG}=require('pngjs');
const {writeFileSync,mkdirSync}=require('node:fs');
const paths={
 cube:'12 2 21 7 21 17 12 22 3 17 3 7 12 2;3 7 12 12 21 7;12 12 12 22;8 5 16 9',
 down:'6 9 12 15 18 9',
 close:'6 6 18 18;18 6 6 18',
 undo:'8 4 2 10 8 16;3 10 13 10 16 10.4 19 12 21 15 21 19',
 redo:'16 4 22 10 16 16;21 10 11 10 8 10.4 5 12 3 15 3 19',
 sketch:'3 21 4 16 17 3 19 2 22 5 21 7 8 20 3 21;14 6 18 10;4 16 8 20;13 20 21 20',
 add:'12 3 12 21;3 12 21 12',
 edit:'14 4 17 2 16 7 18 9 22 8 20 12 17 13 14 12 6 21 4 21 2 19 2 17 11 9 11 6 14 4',
 move:'12 2 12 22;2 12 22 12;9 5 12 2 15 5;9 19 12 22 15 19;5 9 2 12 5 15;19 9 22 12 19 15',
 history:'2 5 2 10 7 10;2 10 4 6 8 3 13 2 18 4 21 8 22 13 20 18 16 21 11 22 6 20 4 17;12 7 12 12 16 15',
 items:'2 7 12 2 22 7 12 12 2 7;2 12 12 17 22 12;2 17 12 22 22 17',
 share:'12 15 12 2;7 7 12 2 17 7;5 10 3 10 3 21 21 21 21 10 19 10',
 fit:'3 9 3 3 9 3;15 3 21 3 21 9;3 15 3 21 9 21;15 21 21 21 21 15;8 8 16 8 16 16 8 16 8 8',
 grid:'3 3 21 3 21 21 3 21 3 3;9 3 9 21;15 3 15 21;3 9 21 9;3 15 21 15',
 ruler:'2 16 16 2 22 8 8 22 2 16;6 12 9 15;9 9 11 11;12 6 15 9',
 home:'2 11 12 2 22 11;5 9 5 21 10 21 10 14 14 14 14 21 19 21 19 9',
 check:'3 12 9 18 21 5',
};
mkdirSync('assets/tools',{recursive:true});
for(const [name,path] of Object.entries(paths)){
 const size=96,n=3,w=size*n,a=new Uint8Array(w*w);
 for(const line of path.split(';')){
  const p=line.split(' ').map(v=>Number(v)*w/24);
  for(let i=2;i<p.length;i+=2){
   const x=p[i-2],y=p[i-1],dx=p[i]-x,dy=p[i+1]-y;
   for(let u=0;u<w;u++)for(let v=0;v<w;v++){
    const t=Math.min(1,Math.max(0,((u-x)*dx+(v-y)*dy)/(dx*dx+dy*dy)));
    if((u-x-t*dx)**2+(v-y-t*dy)**2<10**2)a[v*w+u]=1;
   }
  }
 }
 const png=new PNG({width:size,height:size});
 for(let i=0;i<a.length;i++)if(a[i])png.data[4*(Math.floor(i/w/n)*size+Math.floor(i%w/n))+3]+=28;
 writeFileSync('assets/tools/'+name+'.png',PNG.sync.write(png));
}
