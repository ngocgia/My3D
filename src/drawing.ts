// Xuất bản vẽ: SVG từng trang, PDF nhiều trang và DXF giữ nguyên cung tròn, đường cong.
import type {ProjectedDrawing2D} from './cad/kernelInterface.ts';
import type {P2} from './drawingViews.ts';
import type {Box,PageLayout,Prim,Style} from './sheets.ts';

const round=(v:number)=>Math.round(v*1000)/1000+0;
// Bề rộng nét (mm) và kiểu đứt nét.
const PENS:Record<Style,{width:number;dash:number[];color:string;gray:number}>={
  hatch:{width:.18,dash:[],color:'#5b6b7c',gray:.35},
  hidden:{width:.3,dash:[2,1],color:'#728396',gray:.5},
  thin:{width:.25,dash:[],color:'#24384c',gray:.15},
  center:{width:.25,dash:[8,1.5,1,1.5],color:'#8a3d2b',gray:.3},
  thick:{width:.5,dash:[],color:'#14263a',gray:0},
  cut:{width:.7,dash:[],color:'#14263a',gray:0},
};
const STYLES=Object.keys(PENS) as Style[];

// ---- SVG ----
function svgPrims(prims:Prim[],h:number){
  const pt=([x,y]:P2)=>round(x)+' '+round(h-y);
  let out='';
  for(const s of STYLES){
    let d='',last='';
    // Nối các đoạn liền nhau để nét đứt chạy đều trên đường cong.
    for(const p of prims)if(p.t==='line'&&p.s===s){const a=pt(p.a),b=pt(p.b);d+=(a===last?'':'M'+a)+'L'+b;last=b}
    if(d)out+=`<path d="${d}" fill="none" stroke="${PENS[s].color}" stroke-width="${PENS[s].width}" stroke-linecap="${PENS[s].dash.length?'butt':'round'}"${PENS[s].dash.length?` stroke-dasharray="${PENS[s].dash.join(' ')}"`:''}/>`;
  }
  let fill='';
  for(const p of prims)if(p.t==='fill')for(const c of p.shape)fill+='M'+pt(c.start)+c.segments.map(g=>g.via?'Q'+pt(g.via)+' '+pt(g.to):'L'+pt(g.to)).join('')+'Z';
  return out+(fill?`<path d="${fill}" fill="#14263a" fill-rule="evenodd"/>`:'');
}
// interactive: thêm vùng chạm cho từng hình (v:) và từng ghi chú (m:) để kéo trên màn hình.
export function pageSvg(l:PageLayout,interactive=false,selected=''){
  const area=([x0,y0,x1,y1]:Box,pad:number,key:string)=>interactive?`<rect x="${round(x0-pad)}" y="${round(l.height-y1-pad)}" width="${round(x1-x0+2*pad)}" height="${round(y1-y0+2*pad)}" fill="${selected===key?'#086dda':'#fff'}" fill-opacity="${selected===key?.14:0}"/>`:'';
  const tag=(key:string)=>interactive?` data-id="${key}"`:'';
  const views=l.views.map(v=>`<g${tag('v:'+v.view.id)}>${area(v.box,2,'v:'+v.view.id)}${svgPrims(v.prims,l.height)}${v.marks.map(m=>`<g${tag('m:'+m.id)}>${area([m.tag[0]-7,m.tag[1]-2,m.tag[0]+7,m.tag[1]+5],1,'m:'+m.id)}${svgPrims(m.prims,l.height)}</g>`).join('')}</g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${l.width}mm" height="${l.height}mm" viewBox="0 0 ${l.width} ${l.height}"><rect width="100%" height="100%" fill="white"/>${svgPrims(l.frame,l.height)}${views}</svg>`;
}

// ---- PDF ----
// Luồng PDF chỉ chứa ký tự ASCII để vị trí byte khớp với bảng tham chiếu. Chữ là đường bao, không phải văn bản chọn được.
function pdfPrims(prims:Prim[]){
  const pt=([x,y]:P2)=>round(x)+' '+round(y);
  const out:string[]=[];
  for(const s of STYLES){
    const part:string[]=[];let last='';
    for(const p of prims)if(p.t==='line'&&p.s===s){const a=pt(p.a),b=pt(p.b);if(a!==last)part.push(a+' m');part.push(b+' l');last=b}
    if(part.length)out.push(`${PENS[s].width} w ${PENS[s].gray} G [${PENS[s].dash.join(' ')}] 0 d ${PENS[s].dash.length?0:1} J`,...part,'S');
  }
  const fill:string[]=[];
  for(const p of prims)if(p.t==='fill')for(const c of p.shape){
    let a=c.start;fill.push(pt(a)+' m');
    for(const {to,via} of c.segments){
      if(via){const k=(p:P2,q:P2):P2=>[p[0]+2/3*(q[0]-p[0]),p[1]+2/3*(q[1]-p[1])];fill.push(pt(k(a,via))+' '+pt(k(to,via))+' '+pt(to)+' c')}
      else fill.push(pt(to)+' l');
      a=to;
    }
    fill.push('h');
  }
  if(fill.length)out.push('0 g',...fill,'f*');
  return out.join('\n')+'\n';
}
export function docPdf(pages:PageLayout[]){
  if(!pages.length)throw Error('Bản vẽ chưa có trang nào.');
  const unit=72/25.4,objects=['<< /Type /Catalog /Pages 2 0 R >>',`<< /Type /Pages /Kids [${pages.map((_,i)=>3+2*i+' 0 R').join(' ')}] /Count ${pages.length} >>`];
  pages.forEach((l,i)=>{
    const stream=`q ${unit} 0 0 ${unit} 0 0 cm 1 j\n`+pdfPrims([...l.frame,...l.views.flatMap(v=>[...v.prims,...v.marks.flatMap(m=>m.prims)])])+'Q\n';
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${l.width*unit} ${l.height*unit}] /Resources << >> /Contents ${4+2*i} 0 R >>`,`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
  });
  let out='%PDF-1.4\n',xref=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
  objects.forEach((o,i)=>{xref+=String(out.length).padStart(10,'0')+' 00000 n \n';out+=(i+1)+' 0 obj\n'+o+'\nendobj\n'});
  return out+xref+`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n`+out.length+'\n%%EOF\n';
}

// ---- DXF ----
// DXF R2000 giữ nguyên tọa độ mô hình (mm), không áp dụng tỷ lệ khổ giấy. Đường tròn, cung, elip và đường cong trơn là thực thể riêng.
export function dxf(view:ProjectedDrawing2D,hidden:boolean,extra:{a:P2;b:P2}[]=[]){
  const out:string[]=[],num=(v:number)=>String(Math.round(v*1e8)/1e8+0),deg=(v:number)=>num(((v*180/Math.PI)%360+360)%360);
  let next=0x100;
  const put=(...v:(string|number)[])=>{for(const x of v)out.push(String(x))};
  const handle=()=>(next++).toString(16).toUpperCase();
  const xy=(code:number,[x,y]:P2)=>put(code,num(x),code+10,num(y),code+20,'0');
  const entity=(type:string,layer:string,sub:string)=>put(0,type,5,handle(),330,'1F',100,'AcDbEntity',8,layer,100,sub);
  const lineOf=(a:P2,b:P2,layer:string)=>{if(Math.hypot(a[0]-b[0],a[1]-b[1])>1e-9){entity('LINE',layer,'AcDbLine');xy(10,a);xy(11,b)}};
  const curves=view.curves??[...view.visibleSegments.map(s=>({kind:'line' as const,hidden:false,...s})),...view.hiddenSegments.map(s=>({kind:'line' as const,hidden:true,...s}))];
  for(const c of curves){
    if(c.hidden&&!hidden)continue;
    const layer=c.hidden?'NET_KHUAT':'NET_THAY';
    if(c.kind==='line')lineOf(c.from,c.to,layer);
    else if(c.kind==='circle'){
      const full=c.end-c.start>2*Math.PI-1e-6;
      entity(full?'CIRCLE':'ARC',layer,'AcDbCircle');xy(10,c.center);put(40,num(c.radius));
      if(!full)put(100,'AcDbArc',50,deg(c.start),51,deg(c.end));
    }else if(c.kind==='ellipse'){
      entity('ELLIPSE',layer,'AcDbEllipse');xy(10,c.center);xy(11,c.major);put(210,0,220,0,230,1,40,num(c.ratio),41,num(c.start),42,num(c.end));
    }else if(c.kind==='spline'){
      entity('SPLINE',layer,'AcDbSpline');put(210,0,220,0,230,1,70,c.weights?12:8,71,c.degree,72,c.knots.length,73,c.poles.length,74,0);
      for(const k of c.knots)put(40,num(k));
      for(const w of c.weights??[])put(41,num(w));
      for(const p of c.poles)xy(10,p);
    }else c.points.slice(1).forEach((p,i)=>lineOf(c.points[i],p,layer));
  }
  for(const {a,b} of extra)lineOf(a,b,'GACH_VAT_LIEU');
  const entities=out.splice(0);

  const layers:[string,number][]=[['0',7],['NET_THAY',7],...(hidden?[['NET_KHUAT',8] as [string,number]]:[]),...(extra.length?[['GACH_VAT_LIEU',9] as [string,number]]:[])];
  const table=(name:string,id:string,count:number,body:()=>void)=>{put(0,'TABLE',2,name,5,id,330,0,100,'AcDbSymbolTable',70,count);body();put(0,'ENDTAB')};
  const record=(type:string,id:string,owner:string,sub:string,name:string)=>put(0,type,type==='DIMSTYLE'?105:5,id,330,owner,100,'AcDbSymbolTableRecord',100,sub,2,name);
  put(0,'SECTION',2,'TABLES');
  table('VPORT','8',0,()=>{});
  table('LTYPE','5',3,()=>{for(const [id,name] of [['14','ByBlock'],['15','ByLayer'],['16','Continuous']]){record('LTYPE',id,'5','AcDbLinetypeTableRecord',name);put(70,0,3,'',72,65,73,0,40,0)}});
  table('LAYER','2',layers.length,()=>layers.forEach(([name,color],i)=>{record('LAYER',i?(0x40+i).toString(16).toUpperCase():'10','2','AcDbLayerTableRecord',name);put(70,0,62,color,6,'Continuous')}));
  table('STYLE','3',1,()=>{record('STYLE','11','3','AcDbTextStyleTableRecord','Standard');put(70,0,40,0,41,1,50,0,71,0,42,2.5,3,'txt',4,'')});
  table('VIEW','6',0,()=>{});table('UCS','7',0,()=>{});
  table('APPID','9',1,()=>{record('APPID','12','9','AcDbRegAppTableRecord','ACAD');put(70,0)});
  put(0,'TABLE',2,'DIMSTYLE',5,'A',330,0,100,'AcDbSymbolTable',70,1,100,'AcDbDimStyleTable');record('DIMSTYLE','27','A','AcDbDimStyleTableRecord','Standard');put(70,0,0,'ENDTAB');
  table('BLOCK_RECORD','1',2,()=>{record('BLOCK_RECORD','1F','1','AcDbBlockTableRecord','*Model_Space');put(340,0);record('BLOCK_RECORD','1B','1','AcDbBlockTableRecord','*Paper_Space');put(340,0)});
  put(0,'ENDSEC',0,'SECTION',2,'BLOCKS');
  for(const [name,owner,a,b,paper] of [['*Model_Space','1F','20','21',0],['*Paper_Space','1B','1C','1D',1]] as const){
    put(0,'BLOCK',5,a,330,owner,100,'AcDbEntity');if(paper)put(67,1);
    put(8,'0',100,'AcDbBlockBegin',2,name,70,0,10,0,20,0,30,0,3,name,1,'',0,'ENDBLK',5,b,330,owner,100,'AcDbEntity');if(paper)put(67,1);
    put(8,'0',100,'AcDbBlockEnd');
  }
  put(0,'ENDSEC',0,'SECTION',2,'ENTITIES');
  const before=out.splice(0);
  put(0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1015',9,'$HANDSEED',5,next.toString(16).toUpperCase(),9,'$INSUNITS',70,4,9,'$MEASUREMENT',70,1,0,'ENDSEC',0,'SECTION',2,'CLASSES',0,'ENDSEC');
  const head=out.splice(0);
  put(0,'ENDSEC',0,'SECTION',2,'OBJECTS',0,'DICTIONARY',5,'C',330,0,100,'AcDbDictionary',281,1,3,'ACAD_GROUP',350,'D',0,'DICTIONARY',5,'D',330,'C',100,'AcDbDictionary',281,1,0,'ENDSEC',0,'EOF');
  return [...head,...before,...entities,...out,''].join('\r\n');
}
