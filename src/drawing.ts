import type {ProjectedDrawing2D} from './cad/kernelInterface.ts';

type Segment=ProjectedDrawing2D['visibleSegments'][number];
type Layout={width:number;height:number;scale:number;visible:Segment[];hidden:Segment[]};
const round=(v:number)=>Math.round(v*100000)/100000;

// Hình chiếu góc thứ nhất. Hình bên phải đặt bên trái hình đứng, hình bằng ở dưới.
export function layoutDrawing(views:ProjectedDrawing2D[],paper:'A4'|'A3',hidden:boolean,selection:number):Layout{
 const [width,height]=paper==='A4'?[297,210]:[420,297];
 const all=selection===-1;
 const bundle=all?views:[views[selection]];
 const cells=all?2:1;
 const w=(width-28)/cells,h=(height-36)/cells;
 const limit=Math.min(...bundle.map(({boundingBox:b})=>Math.min((w-14)/(b.maxX-b.minX),(h-14)/(b.maxY-b.minY))));
 const scale=[2,1,.5,.2,.1,.05,.02,.01,.005,.002,.001,.0005,.0002,.0001].find(f=>f<=limit);
 if(!scale)throw Error('Mô hình vượt khổ giấy.');
 const layout:Layout={width,height,scale,visible:[],hidden:[]};
 bundle.forEach(({boundingBox:b,visibleSegments,hiddenSegments},i)=>{
   const cx=14+w*((all&&i!==2?1:0)+.5),cy=height-14-h*((all&&i===1?1:0)+.5);
   const move=([x,y]:[number,number]):[number,number]=>[round(cx+scale*(x-(b.minX+b.maxX)/2)),round(cy+scale*(y-(b.minY+b.maxY)/2))];
   const project=({from,to}:Segment)=>({from:move(from),to:move(to)});
   layout.visible.push(...visibleSegments.map(project));
   if(hidden)layout.hidden.push(...hiddenSegments.map(project));
 });
 return layout;
}
export function scaleLabel(l:Layout){return l.scale>=1?l.scale+':1':'1:'+Math.round(1/l.scale)}
export function svg(l:Layout){
 const path=(lines:Segment[])=>lines.map(e=>'M'+e.from.join(' ')+'L'+e.to.join(' ')).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${l.width}mm" height="${l.height}mm" viewBox="0 0 ${l.width} ${l.height}">
 <rect width="100%" height="100%" fill="white"/>
 <g fill="none" stroke="#24384c" stroke-width="0.35">
 <rect x="8" y="8" width="${l.width-16}" height="${l.height-16}"/>
 <g transform="translate(0,${l.height}) scale(1,-1)">
 <path stroke-dasharray="2 1" stroke="#728396" d="${path(l.hidden)}"/>
 <path d="${path(l.visible)}"/></g></g>
 <text font-family="sans-serif" font-size="4" x="13" y="${l.height-12}">My3D   /   ${scaleLabel(l)}   /   mm</text></svg>`;
}

// DXF giữ nguyên tọa độ mô hình (mm), không áp dụng tỷ lệ khổ giấy.
export function dxf(view:ProjectedDrawing2D,hidden:boolean){
 const lines=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1015','9','$INSUNITS','70','4','0','ENDSEC','0','SECTION','2','ENTITIES'];
 for(const [layer,segments] of [['NET_THAY',view.visibleSegments],['NET_KHUAT',hidden?view.hiddenSegments:[]]] as const){
   for(const {from,to} of segments){
     lines.push('0','LINE','100','AcDbEntity','8',layer,'62',layer==='NET_THAY'?'7':'8','100','AcDbLine',
       '10',String(round(from[0])),'20',String(round(from[1])),'30','0','11',String(round(to[0])),'21',String(round(to[1])),'31','0');
   }
 }
 return [...lines,'0','ENDSEC','0','EOF',''].join('\r\n');
}

// Luồng PDF chỉ chứa ký tự ASCII để vị trí byte khớp với bảng tham chiếu.
export function pdf(l:Layout){
 const unit=72/25.4;
 const path=(lines:Segment[])=>lines.map(e=>e.from.join(' ')+' m '+e.to.join(' ')+' l S\n').join('');
 const stream=`q ${unit} 0 0 ${unit} 0 0 cm
0.35 w 8 8 ${l.width-16} ${l.height-16} re S
BT /F1 4 Tf 13 12 Td (My3D   /   ${scaleLabel(l)}   /   mm) Tj ET
0.5 G [2 1] 0 d
${path(l.hidden)}0 G [] 0 d
${path(l.visible)}Q\n`;
 const objects=[
   '<< /Type /Catalog /Pages 2 0 R >>',
   '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
   `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${l.width*unit} ${l.height*unit}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>`,
   '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
   `<< /Length ${stream.length} >>\nstream\n${stream}endstream`
 ];
 let out='%PDF-1.4\n',xref='xref\n0 6\n0000000000 65535 f \n';
 objects.forEach((o,i)=>{xref+=String(out.length).padStart(10,'0')+' 00000 n \n';out+=(i+1)+' 0 obj\n'+o+'\nendobj\n'});
 return out+xref+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+out.length+'\n%%EOF\n';
}
