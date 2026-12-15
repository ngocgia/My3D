import React,{useEffect,useMemo,useRef,useState} from 'react';
import {View,Text,TextInput,Pressable,StyleSheet,ScrollView,Alert,Modal} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {WebView} from 'react-native-webview';
import {File,Paths} from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {docPdf,dxf,pageSvg} from './drawing';
import {sheetPageHtml} from './sheetPage';
import type {P2,ViewSource} from './drawingViews';
import type {MeasureRef} from './measure';
import {anchorOf,hatch,hitTest,layoutSheet,markValue,MAX_MARKS,MAX_SHEETS,MAX_SHEET_VIEWS,moveSheet,newMark,newSheet,PAPERS,parseScale,parseTolerance,patchSheet,refsOf,removeView,scaleText,sourceKey,sourceOf,sourcesOf,viewName,VIEW_LABELS,
  type DrawingDoc,type Hit,type Mark,type Paper,type Projections,type Sheet,type SheetView} from './sheets';

type Tool='h'|'v'|'free'|'angle'|'diameter'|'radius'|'rough'|'note'|'cutV'|'cutH'|'detail';
const TOOLS:[Tool,string,string][]=[
  ['h','Kích thước ngang','Chạm điểm thứ nhất rồi điểm thứ hai'],['v','Kích thước đứng','Chạm điểm thứ nhất rồi điểm thứ hai'],['free','Kích thước thẳng','Chạm điểm thứ nhất rồi điểm thứ hai'],
  ['angle','Góc','Chạm hai cạnh thẳng'],['diameter','Đường kính Ø','Chạm một đường tròn'],['radius','Bán kính R','Chạm một đường tròn hoặc cung'],
  ['rough','Độ nhám','Chạm cạnh cần ghi độ nhám'],['note','Ghi chú','Chạm điểm mà mũi tên chỉ vào'],
  ['cutV','Cắt đứng','Chạm vị trí đường cắt đứng trên hình đứng, bằng hoặc cạnh'],['cutH','Cắt ngang','Chạm vị trí đường cắt ngang trên hình đứng, bằng hoặc cạnh'],['detail','Trích chi tiết','Chạm tâm vùng cần phóng to']];
type Field={key:string;label:string;value:string;lines?:boolean};
type Form={title:string;fields:Field[];ok:(v:Record<string,string>)=>void};
const uid=(p:string)=>p+Date.now().toString(36)+Math.floor(Math.random()*1296).toString(36);

export function DrawingPreview({initial,page:first,data,project,save,close}:{initial:DrawingDoc;page:number;data:Projections;project:(sources:Record<string,ViewSource>,refs:MeasureRef[])=>void;save:(doc:DrawingDoc)=>void;close:()=>void}){
 const [doc,setDoc]=useState(initial),[page,setPage]=useState(first),[selected,select]=useState('');
 const [tool,setTool]=useState<Tool|null>(null),[picks,setPicks]=useState<Hit[]>([]),[form,setForm]=useState<Form|null>(null);
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),past=useRef<DrawingDoc[]>([]),asked=useRef(new Set<string>()),web=useRef<WebView<object>>(null);
 const index=Math.min(page,doc.sheets.length-1),sheet=doc.sheets[index];
 const layout=useMemo(()=>layoutSheet(doc,index,data),[doc,index,data]);
 const source=useMemo(()=>({html:sheetPageHtml}),[]);
 const dots=picks.flatMap(h=>{const v=layout.views.find(x=>x.view.id===h.view);return v?[[v.origin[0]+h.p[0]*v.scale,v.origin[1]+h.p[1]*v.scale]]:[]});
 const content=useMemo(()=>pageSvg(layout,true,selected),[layout,selected]);
 useEffect(()=>{if(ready)web.current?.injectJavaScript('window.show('+JSON.stringify(content)+','+JSON.stringify(tool?'':selected)+','+JSON.stringify(dots)+');true;')},[ready,content,tool,picks,selected]);
 // Hình mới thêm thì xin nhân chiếu bổ sung, mỗi hướng chỉ xin một lần.
 useEffect(()=>{
   const missing=Object.entries(sourcesOf(doc)).filter(([key])=>!data.views[key]&&!asked.current.has(key));
   if(!missing.length)return;
   missing.forEach(([key])=>asked.current.add(key));project(Object.fromEntries(missing),refsOf(doc));
 },[doc,data]);
 function change(next:DrawingDoc){past.current=[...past.current.slice(-29),doc];setDoc(next);save(next)}
 const edit=(patch:Partial<Sheet>)=>change(patchSheet(doc,index,patch));
 const attempt=(run:()=>void)=>{try{run()}catch(e){Alert.alert('Bản vẽ',e instanceof Error?e.message:'Không thực hiện được.')}};
 const stop=()=>{setTool(null);setPicks([])};
 const go=(to:number)=>{stop();select('');setPage(to)};
 const view=selected.startsWith('v:')?sheet.views.find(v=>v.id===selected.slice(2)):undefined;
 const mark=selected.startsWith('m:')?sheet.marks.find(m=>m.id===selected.slice(2)):undefined;
 const setView=(id:string,patch:Partial<SheetView>)=>edit({views:sheet.views.map(v=>v.id===id?{...v,...patch} as SheetView:v)});
 const setMark=(id:string,patch:Partial<Mark>)=>edit({marks:sheet.marks.map(m=>m.id===id?{...m,...patch} as Mark:m)});
 function addMark(type:Exclude<Tool,'cutV'|'cutH'|'detail'>,hits:Hit[],text=''){
   if(sheet.marks.length>=MAX_MARKS)throw Error('Trang đã đủ '+MAX_MARKS+' ghi chú.');
   const made=newMark(uid('m'),type,hits,hits.map(h=>anchorOf(h,data.refs)),layout.views.find(v=>v.view.id===hits[0].view)!.scale,text);
   if(made.type!=='note'&&made.type!=='rough'&&!markValue(made,layout.views.find(v=>v.view.id===made.view)!.snaps))throw Error('Hai điểm trùng nhau theo hướng này. Hãy chọn điểm hoặc hướng khác.');
   edit({marks:[...sheet.marks,made]});stop();select('m:'+made.id);
 }
 function addView(v:SheetView){
   if(sheet.views.length>=MAX_SHEET_VIEWS)throw Error('Trang đã đủ '+MAX_SHEET_VIEWS+' hình.');
   edit({views:[...sheet.views,v]});stop();select('v:'+v.id);
 }
 function tap(at:P2,id:string|null,reach:number){
   if(!tool){select(id&&id!==selected?id:'');return}
   if(tool==='cutV'||tool==='cutH'||tool==='detail'){
     const host=layout.views.find(v=>!v.error&&(tool==='detail'?v.view.kind!=='detail':['front','top','right'].includes(v.view.kind))&&at[0]>v.box[0]-3&&at[0]<v.box[2]+3&&at[1]>v.box[1]-3&&at[1]<v.box[3]+3);
     if(!host)throw Error(tool==='detail'?'Hãy chạm vào một hình trên trang.':'Hãy chạm vào hình đứng, hình bằng hoặc hình cạnh.');
     // Bắt vào tâm lỗ hoặc đỉnh khi chạm gần, để đường cắt đi đúng qua tâm.
     const hit=hitTest(layout,at,'point',reach),raw:P2=[(at[0]-host.origin[0])/host.scale,(at[1]-host.origin[1])/host.scale],p=hit?.view===host.view.id?hit.p:raw;
     if(tool==='detail'){const r=Number((12/host.scale).toPrecision(3));addView({id:uid('v'),kind:'detail',of:host.view.id,center:p,radius:r});return}
     addView({id:uid('v'),kind:'section',of:host.view.id,line:tool==='cutV'?'v':'h',cut:Number(p[tool==='cutV'?0:1].toFixed(4))});return;
   }
   const want=tool==='angle'||tool==='rough'?'line':tool==='diameter'||tool==='radius'?'circle':tool==='note'?'any':'point',hit=hitTest(layout,at,want,reach);
   if(!hit)throw Error({line:'Không có cạnh thẳng ở gần chỗ chạm.',circle:'Không có đường tròn nhìn thẳng ở gần chỗ chạm.',point:'Không có đỉnh hoặc tâm tròn ở gần chỗ chạm. Không ghi kích thước trên hình trục đo.',any:'Không có nét nào ở gần chỗ chạm.'}[want]);
   if(tool==='rough'||tool==='note'){
     const type=tool;setPicks([hit]);
     setForm({title:type==='rough'?'Độ nhám bề mặt':'Ghi chú',fields:[{key:'text',label:type==='rough'?'Ký hiệu và trị số':'Nội dung',value:type==='rough'?'Ra 3,2':'',lines:type==='note'}],ok:v=>{if(!v.text.trim())throw Error('Hãy nhập nội dung.');addMark(type,[hit],v.text.slice(0,300))}});return;
   }
   if(tool==='diameter'||tool==='radius'){addMark(tool,[hit]);return}
   if(!picks.length){setPicks([hit]);return}
   if(picks[0].view!==hit.view)throw Error('Hai lựa chọn phải nằm trên cùng một hình.');
   addMark(tool,[picks[0],hit]);
 }
 function drag(id:string,dx:number,dy:number){
   const key=id.slice(2);
   if(id.startsWith('m:')){const m=sheet.marks.find(x=>x.id===key);if(m)setMark(key,{at:[m.at[0]+dx,m.at[1]+dy]});return}
   const placed=layout.views.find(v=>v.view.id===key);
   if(placed)setView(key,{at:[placed.center[0]+dx,placed.center[1]+dy]});
 }
 async function share(format:'pdf'|'svg'|'dxf'){
   if(busy)return;
   const pages=format==='pdf'?doc.sheets.map((_,i)=>layoutSheet(doc,i,data)):[layout];
   if(pages.some(p=>p.views.some(v=>v.error))){Alert.alert('Chưa xuất được','Có hình chưa chiếu xong hoặc báo lỗi. Hãy sửa hoặc xóa hình đó.');return}
   const lost=pages.reduce((n,p)=>n+p.lost.length,0);
   if(format!=='dxf'&&lost&&!await new Promise<boolean>(ok=>Alert.alert('Có số đo mất liên kết',lost+' ghi chú không còn đối tượng trong mô hình nên sẽ không có trong tệp.',[{text:'Hủy',onPress:()=>ok(false)},{text:'Vẫn xuất',onPress:()=>ok(true)}],{onDismiss:()=>ok(false)})))return;
   setBusy(true);
   try{
     let text='';
     if(format==='dxf'){
       const v=view??sheet.views.find(x=>x.kind==='front')??sheet.views[0],d=data.views[sourceKey(sourceOf(sheet,v))];
       if('error' in d)throw Error();
       const scale=layout.views.find(x=>x.view.id===v.id)!.scale,lines=hatch((d.drawing.cutOutline??[]).map(e=>({a:e.from,b:e.to})),2.5/scale).flatMap(p=>p.t==='line'?[p]:[]);
       text=dxf(d.drawing,sheet.hidden&&v.kind!=='section'&&v.kind!=='iso',lines);
     }else text=format==='pdf'?docPdf(pages):pageSvg(layout);
     const file=new File(Paths.cache,'My3D-'+Date.now()+'.'+format);
     file.write(text);
     await Sharing.shareAsync(file.uri,{dialogTitle:'Xuất bản vẽ',mimeType:format==='pdf'?'application/pdf':format==='svg'?'image/svg+xml':'application/dxf'});
   }catch{Alert.alert('Không thể xuất bản vẽ','Hãy kiểm tra bộ nhớ trên thiết bị.')}
   finally{setBusy(false)}
 }
 const askScale=(title:string,now:number,set:(s?:number)=>void)=>setForm({title,fields:[{key:'scale',label:'Tỷ lệ, ví dụ 1:2 hoặc 2:1. Để trống để tự chọn.',value:scaleText(now)}],ok:v=>{set(v.scale.trim()?parseScale(v.scale):undefined);setForm(null)}});
 const btn=(title:string,run:()=>void,on=false,off=false)=><Pressable accessibilityRole="button" accessibilityState={{selected:on,disabled:busy||off}} key={title} onPress={()=>attempt(run)} disabled={busy||off} style={[s.button,on&&s.on,off&&{opacity:.4}]}><Text style={{color:on?'white':'#21344e',fontWeight:'600'}}>{title}</Text></Pressable>;
 const hint=tool?TOOLS.find(t=>t[0]===tool)![2]+(picks.length?' (đã chọn 1)':''):'';
 const problems=[...layout.warnings,...layout.views.flatMap(v=>v.error?[viewName(sheet,v.view)+': '+v.error]:[]),...(layout.lost.length?[layout.lost.length+' ghi chú mất liên kết với mô hình.']:[])];
 return <SafeAreaView style={{flex:1,backgroundColor:'#fff'}}>
   <ScrollView style={{flexGrow:0}} horizontal contentContainerStyle={s.row}>
     {btn('‹ Về mô hình',close)}
     {btn('Hoàn tác',()=>{const last=past.current.pop();if(last){setDoc(last);save(last);stop();select('')}},false,!past.current.length)}
     {btn('‹',()=>go(index-1),false,index===0)}<Text style={s.text}>{sheet.name} ({index+1}/{doc.sheets.length})</Text>{btn('›',()=>go(index+1),false,index===doc.sheets.length-1)}
     {btn('Thêm trang',()=>{if(doc.sheets.length>=MAX_SHEETS)throw Error('Đã đủ '+MAX_SHEETS+' trang.');change({...doc,sheets:[...doc.sheets,{...newSheet(uid('t'),'Trang '+(doc.sheets.length+1),sheet.body),paper:sheet.paper,angle:sheet.angle}]});go(doc.sheets.length)})}
     {btn('Đưa lên trước',()=>{change(moveSheet(doc,index,-1));go(index-1)},false,index===0)}
     {btn('Đưa ra sau',()=>{change(moveSheet(doc,index,1));go(index+1)},false,index===doc.sheets.length-1)}
     {btn('Xóa trang',()=>Alert.alert('Xóa '+sheet.name+'?',undefined,[{text:'Hủy'},{text:'Xóa',onPress:()=>{change({...doc,sheets:doc.sheets.filter((_,i)=>i!==index)});go(Math.max(0,index-1))}}]),false,doc.sheets.length<2)}
     {btn('Khung tên',()=>setForm({title:'Khung tên',fields:[{key:'project',label:'Dự án',value:doc.title.project},{key:'name',label:'Tên bản vẽ của trang này',value:sheet.name},{key:'author',label:'Người vẽ',value:doc.title.author},{key:'material',label:'Vật liệu',value:doc.title.material},{key:'revision',label:'Phiên bản',value:doc.title.revision}],
       ok:v=>{change(patchSheet({...doc,title:{project:v.project.slice(0,80),author:v.author.slice(0,80),material:v.material.slice(0,80),revision:v.revision.slice(0,20)}},index,{name:v.name.trim().slice(0,80)||sheet.name}));setForm(null)}}))}
   </ScrollView>
   <ScrollView style={{flexGrow:0}} horizontal contentContainerStyle={s.row}>
     {TOOLS.map(([id,name])=>btn(name,()=>{setPicks([]);select('');setTool(tool===id?null:id)},tool===id))}
   </ScrollView>
   {!!(hint||problems.length)&&<Text style={[s.text,{paddingHorizontal:12,paddingBottom:6,color:hint?'#086dda':'#a3401f'}]}>{hint||problems.join('  ')}</Text>}
   <WebView<object> ref={web} source={source} originWhitelist={['about:blank']} onShouldStartLoadWithRequest={r=>r.url==='about:blank'} javaScriptEnabled scrollEnabled={false} style={{flex:1,backgroundColor:'#dfe6ee'}}
     onMessage={e=>attempt(()=>{const m=JSON.parse(e.nativeEvent.data);if(m.type==='ready')setReady(true);if(m.type==='tap')tap([m.x,m.y],m.id??null,m.reach);if(m.type==='drag')drag(m.id,m.dx,m.dy)})}/>
   {(view||mark)&&<ScrollView style={{flexGrow:0}} horizontal contentContainerStyle={s.row}>
     {view&&<><Text style={s.text}>{viewName(sheet,view)}</Text>
       {btn('Tỷ lệ riêng',()=>askScale('Tỷ lệ của hình này',layout.views.find(v=>v.view.id===view.id)!.scale,scale=>setView(view.id,{scale})))}
       {view.kind==='detail'&&btn('Bán kính vùng',()=>setForm({title:'Bán kính vùng trích',fields:[{key:'r',label:'Bán kính trên mô hình (mm)',value:String(view.radius).replace('.',',')}],ok:v=>{const radius=Number(v.r.replace(',','.'));if(!(radius>0&&radius<1e5))throw Error('Bán kính phải lớn hơn 0.');setView(view.id,{radius});setForm(null)}}))}
       {view.kind==='section'&&btn('Vị trí cắt',()=>setForm({title:'Vị trí đường cắt',fields:[{key:'c',label:'Tọa độ theo mô hình (mm)',value:String(view.cut).replace('.',',')}],ok:v=>{const cut=Number(v.c.replace(',','.'));if(!v.c.trim()||!Number.isFinite(cut)||Math.abs(cut)>1e5)throw Error('Vị trí cắt phải là số.');setView(view.id,{cut});setForm(null)}}))}
       {btn('Về vị trí tự động',()=>setView(view.id,{at:undefined}),false,!view.at)}
       {btn('Xóa hình',()=>{edit(removeView(sheet,view.id));select('')},false,sheet.views.length<2)}</>}
     {mark&&<>
       {(mark.type==='rough'||mark.type==='note')?btn('Sửa nội dung',()=>setForm({title:'Sửa nội dung',fields:[{key:'text',label:'Nội dung',value:mark.text,lines:mark.type==='note'}],ok:v=>{if(!v.text.trim())throw Error('Hãy nhập nội dung.');setMark(mark.id,{text:v.text.slice(0,300)});setForm(null)}})):
         btn('Dung sai',()=>setForm({title:'Dung sai',fields:[{key:'up',label:'Giới hạn trên, ví dụ 0,1',value:mark.tol?String(mark.tol.up).replace('.',','):''},{key:'down',label:'Giới hạn dưới, ví dụ -0,1. Để trống cả hai để bỏ dung sai.',value:mark.tol?String(mark.tol.down).replace('.',','):''}],ok:v=>{setMark(mark.id,{tol:parseTolerance(v.up,v.down)});setForm(null)}}))}
       {btn('Xóa',()=>{edit({marks:sheet.marks.filter(m=>m.id!==mark.id)});select('')})}</>}
     <Text style={s.text}>Kéo trên trang để dời</Text>
   </ScrollView>}
   <ScrollView style={{flexGrow:0}} horizontal contentContainerStyle={s.row}>
     {(Object.keys(PAPERS) as Paper[]).map(p=>btn(p,()=>edit({paper:p}),sheet.paper===p))}
     {btn('Tỷ lệ '+scaleText(layout.scale)+(sheet.scale?'':' (tự động)'),()=>askScale('Tỷ lệ của trang',layout.scale,scale=>edit({scale})))}
     {btn(sheet.angle==='first'?'Góc thứ nhất':'Góc thứ ba',()=>edit({angle:sheet.angle==='first'?'third':'first'}))}
     {btn('Nét khuất',()=>edit({hidden:!sheet.hidden}),sheet.hidden)}{btn('Đường tâm',()=>edit({centers:!sheet.centers}),sheet.centers)}
     {(['front','top','right','iso'] as const).map(kind=>{const v=sheet.views.find(x=>x.kind===kind);return btn((v?'Bỏ ':'Thêm ')+VIEW_LABELS[kind].toLowerCase(),()=>{if(v){edit(removeView(sheet,v.id));select('')}else addView({id:uid('v'),kind})},!!v,!!v&&sheet.views.length<2)})}
     {layout.lost.length>0&&btn('Xóa ghi chú mất liên kết',()=>edit({marks:sheet.marks.filter(m=>!layout.lost.includes(m.id))}))}
     {btn('Xuất PDF ('+doc.sheets.length+' trang)',()=>void share('pdf'),true)}{btn('SVG trang này',()=>void share('svg'))}
     {btn('DXF 1:1 '+(view?viewName(sheet,view):viewName(sheet,sheet.views.find(x=>x.kind==='front')??sheet.views[0])),()=>void share('dxf'))}
   </ScrollView>
   {form&&<FormDialog key={form.title} form={form} close={()=>{setForm(null);setPicks([])}} run={v=>attempt(()=>{form.ok(v);setForm(null)})}/>}
 </SafeAreaView>
}
function FormDialog({form,close,run}:{form:Form;close:()=>void;run:(v:Record<string,string>)=>void}){
 const [values,setValues]=useState<Record<string,string>>(()=>Object.fromEntries(form.fields.map(f=>[f.key,f.value])));
 return <Modal transparent animationType="fade" onRequestClose={close}><View style={{flex:1,backgroundColor:'rgba(20,38,58,.35)',alignItems:'center',justifyContent:'center'}}>
   <View style={{width:'90%',maxWidth:440,backgroundColor:'#fff',borderRadius:16,padding:18,gap:10}}>
     <Text style={{fontSize:18,fontWeight:'700',color:'#21344e'}}>{form.title}</Text>
     {form.fields.map((f,i)=><View key={f.key} style={{gap:4}}><Text style={s.text}>{f.label}</Text>
       <TextInput accessibilityLabel={f.label} autoFocus={!i} multiline={f.lines} maxLength={f.lines?300:80} value={values[f.key]} onChangeText={t=>setValues(v=>({...v,[f.key]:t}))} style={{borderWidth:1,borderColor:'#b9c6d4',borderRadius:10,padding:10,minHeight:f.lines?88:44,textAlignVertical:f.lines?'top':'center',color:'#14263a'}}/></View>)}
     <View style={{flexDirection:'row',justifyContent:'flex-end',gap:8}}>
       <Pressable accessibilityRole="button" onPress={close} style={s.button}><Text style={s.text}>Hủy</Text></Pressable>
       <Pressable accessibilityRole="button" onPress={()=>run(values)} style={[s.button,s.on]}><Text style={{color:'#fff',fontWeight:'600'}}>Xong</Text></Pressable>
     </View>
   </View></View></Modal>;
}
const s=StyleSheet.create({
 row:{gap:8,paddingHorizontal:10,paddingVertical:6,alignItems:'center'},button:{paddingHorizontal:14,minHeight:44,borderRadius:10,justifyContent:'center',backgroundColor:'#eaf0f7'},on:{backgroundColor:'#086dda'},text:{color:'#435469'}
});
