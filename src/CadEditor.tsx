import {SketchPad} from './SketchPad';
import React,{useState,useRef,useEffect} from 'react';
import {Image,BackHandler,View,ScrollView,Text,Pressable,TextInput,Alert,Modal,useWindowDimensions,StyleSheet} from 'react-native';
import {WebView, type WebViewMessageEvent} from 'react-native-webview';
import {File,Paths} from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {Project} from './model';
import {migrateV1ToV2,type Vec3} from './cad/schema';
import {CadNumpad} from './ui/CadNumpad';
import {NativeKernelLoader} from './kernel/NativeKernelLoader';
import * as DocumentPicker from 'expo-document-picker';
import {BinaryReceiver,encodeBase64,TRANSFER_CHUNK_BYTES} from './kernel/transfer';
import type {Step,Summary,PickInfo} from './kernel/replay';
import {viewportHtml} from './viewportHtml';

const key='my3d.cad.steps.1';
const source={html:viewportHtml};
const defaults={w:'40',d:'30',h:'20',x:'0',y:'0',z:'0',angle:'0',scale:'1',value:'2',count:'4',spacing:'50'};
type Field=keyof typeof defaults;
type Change={steps:Step[];future:Step[];save:boolean};
const labels={w:'Rộng / đường kính',d:'Sâu',h:'Cao',x:'X',y:'Y',z:'Z',angle:'Góc (°)',scale:'Tỷ lệ',value:'Khoảng cách',count:'Số lượng',spacing:'Bước'};
const tabs=['Thêm','Phác thảo','Công cụ','Biến đổi','Lịch sử','Vật thể','Dự án','Nhập và xuất','Góc nhìn','Đo lường'];
const icons={cube:require('../assets/tools/cube.png'),down:require('../assets/tools/down.png'),close:require('../assets/tools/close.png'),undo:require('../assets/tools/undo.png'),redo:require('../assets/tools/redo.png'),sketch:require('../assets/tools/sketch.png'),add:require('../assets/tools/add.png'),edit:require('../assets/tools/edit.png'),move:require('../assets/tools/move.png'),history:require('../assets/tools/history.png'),items:require('../assets/tools/items.png'),share:require('../assets/tools/share.png'),fit:require('../assets/tools/fit.png'),grid:require('../assets/tools/grid.png'),ruler:require('../assets/tools/ruler.png'),home:require('../assets/tools/home.png'),check:require('../assets/tools/check.png')};
type IconName=keyof typeof icons;
function Icon({name,color='#253447',size=23}:{name:IconName;color?:string;size?:number}){
 return <Image source={icons[name]} style={{width:size,height:size,tintColor:color}}/>;
}
const blue='#086dda';
const fmt=(n:number)=>Number(n.toFixed(3)).toString().replace('.',',');
export function CadEditor({project,close}:{project:Project;close:()=>void}){
 const {width,height}=useWindowDimensions();
 const web=useRef<WebView<object>>(null);
 const seq=useRef(0);
 function post(msg:object){web.current?.postMessage(JSON.stringify({...msg,seq:++seq.current}))}
 const [status,statusTo]=useState('Đang chuẩn bị không gian CAD…');
 const [progress,progressTo]=useState(0);
 const [busy,lock]=useState(true), [lost,fail]=useState(false);
 const [steps,setSteps]=useState<Step[]>([]),[future,setFuture]=useState<Step[]>([]);
 const [bodies,setBodies]=useState<Summary[]>([]);
 const [selected,select]=useState(''),[tool,setTool]=useState('');
 const [pick,setPick]=useState<PickInfo>();
 const [tab,setTab]=useState(-1),[values,setValues]=useState(defaults),[pad,setPad]=useState<Field>();
 const [points,setPoints]=useState<[number,number][]>([]);
 const [axis,setAxis]=useState(0);
 const pending=useRef<Change|null>(null);
 const loader=useRef<NativeKernelLoader|null>(null);
 const transfer=useRef<{bytes:BinaryReceiver;ext:string}|null>(null);
 const current=bodies.find(b=>b.bodyId===selected);
 const imported=()=>migrateV1ToV2(project).features.filter((f):f is Extract<Step,{type:'primitive'}>=>f.type==='primitive');
 const [initial,init]=useState(true);
 const alive=useRef(true);
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[]);
 useEffect(()=>()=>loader.current?.cancel(),[]);
 useEffect(()=>{post({type:'cadSelect',id:selected,pick})},[selected,pick,bodies]);
 function build(next:Step[],redo:Step[]=[],save=true){
   if(pending.current)return;
   if(JSON.stringify(next).length>900000){Alert.alert('Bản CAD vượt dung lượng lưu cục bộ. Hãy xuất tệp trước khi tạo bản mới.');lock(false);return}
   if(next.length>256){Alert.alert('Đã đạt giới hạn 256 bước');lock(false);return}
   pending.current={steps:next,future:redo,save};lock(true);statusTo('Đang dựng mô hình…');post({type:'cadBuild',steps:next});
 }
 function error(message:string,fatal=false){pending.current=null;transfer.current=null;lock(false);statusTo(message);fail(fatal);Alert.alert('My3D',message)}
 async function message(e:WebViewMessageEvent){
   try{
     const m=JSON.parse(e.nativeEvent.data);
     switch(m.type){
       case 'ready':
         if(loader.current)return;
         post({type:'studio'});
         loader.current=new NativeKernelLoader(post,p=>progressTo(Math.floor(p*100)));
         statusTo('Đang nạp bộ dựng hình…');await loader.current.load();break;
       case 'kernelAck': loader.current?.acknowledge(m.token,m.index);break;
       case 'cadReady':{
         const raw=await AsyncStorage.getItem(key);
         build(raw?JSON.parse(raw):project.solids.length<=128?imported():[],[],!raw);break;
       }
       case 'cadPick': if(!busy){select(m.id??'');setPick(m.pick);setTab(m.pick?2:-1)}break;
       case 'cadBuilt':{
         const next=pending.current;if(!next)return;
         pending.current=null;
         const list:Summary[]=m.bodies;
         setSteps(next.steps);setFuture(next.future);setBodies(list);setPick(undefined);setTool('');
         select(list.find(b=>!bodies.some(old=>old.bodyId===b.bodyId))?.bodyId??list.find(b=>b.bodyId===selected)?.bodyId??list.at(-1)?.bodyId??'');
         if(initial||list.some(b=>!bodies.some(old=>old.bodyId===b.bodyId)))post({type:'view',view:'iso'});
         if(tab!==4)setTab(-1);
         init(false);
         if(next.save)await AsyncStorage.setItem(key,JSON.stringify(next.steps));
         statusTo('Đã lưu bản CAD trên máy');lock(false);break;
       }
       case 'cadLost':case 'error':error(m.message,true);break;
       case 'cadError':
         if(initial){
           pending.current=null;lock(false);fail(true);statusTo(m.message);
           Alert.alert('Không thể mở bản CAD',m.message,[{text:'Đóng',onPress:close},{text:'Mở bản trống',onPress:async()=>{
             const raw=await AsyncStorage.getItem(key);
             if(raw)await AsyncStorage.setItem(key+'.backup',raw);
             fail(false);build([]);
           }}]);
         }else error(m.message);
         break;
       case 'fileStart':transfer.current={bytes:new BinaryReceiver(m.length),ext:m.format};break;
       case 'fileChunk':{
         const t=transfer.current;
         if(t&&t.bytes.append(m.index,m.data)){
           transfer.current=null;
           const file=new File(Paths.cache,'My3D-'+Date.now()+'.'+t.ext);
           file.write(new Uint8Array(t.bytes.take()));
           await Sharing.shareAsync(file.uri,{dialogTitle:'Xuất mô hình CAD',mimeType:'application/octet-stream'});
           lock(false);statusTo('Đã tạo tệp '+t.ext.toUpperCase());
         }break;
       }
     }
   }catch{if(alive.current)error(initial?'Không nạp được dữ liệu CAD. Hãy kiểm tra dung lượng và phiên bản WebView.':'Không thể lưu hoặc chia sẻ tệp. Hãy kiểm tra bộ nhớ.',initial)}
 }
 function btn(label:string,action:()=>void,active=false,disabled=false){
   return <Pressable key={label} accessibilityRole="button" disabled={busy||lost||disabled} onPress={action} style={({pressed})=>[s.button,active&&s.active,(busy||disabled||lost)&&{opacity:.45},pressed&&{opacity:.65}]}><Text style={[s.text,active&&{color:'#fff',fontWeight:'700'}]}>{label}</Text></Pressable>
 }
 function inputs(...names:Field[]){return <View style={s.row}>{names.map(n=><View key={n} style={{flexGrow:1,minWidth:65}}>
   <Pressable onPress={()=>{if(!['angle','scale','count'].includes(n))setPad(n)}}><Text style={s.small}>{labels[n]}</Text></Pressable>
   <TextInput accessibilityLabel={labels[n]} style={s.input} value={values[n]} keyboardType="numbers-and-punctuation" onChangeText={v=>setValues({...values,[n]:v})} selectTextOnFocus/>
 </View>)}</View>}
 const num=(k:Field)=>values[k].trim()?Number(values[k].replace(',','.')):NaN;
 const xyz:Vec3=[num('x'),num('y'),num('z')];
 const dir:Vec3=[0,0,0];dir[axis]=1;
 const base={id:'c'+Date.now(),suppressed:false,bodyIds:[selected]};
 const plane={origin:xyz,normal:dir,xAxis:(axis===0?[0,1,0]:[1,0,0]) as Vec3};
 function append(step:Step){
   if(JSON.stringify(step,(_,v)=>{if(typeof v==='number'&&(!Number.isFinite(v)||Math.abs(v)>100000))return 'INVALID';return v}).includes('"INVALID"'))return Alert.alert('Hãy nhập số hợp lệ trong khoảng ±100.000.');
   build([...steps,step]);
 }
 const add=(kind:'box'|'cylinder')=>append({...base,type:'primitive',kind,name:(kind==='box'?'Hộp ':'Trụ ')+(steps.length+1),outputBodyId:base.id,width:num('w'),height:num('h'),depth:kind==='box'?num('d'):num('w'),position:xyz,rotationDeg:[0,0,num('angle')]});
 async function importCad(){
   try{
     const result=await DocumentPicker.getDocumentAsync({type:'*/*',copyToCacheDirectory:false});
     if(result.canceled)return;
     const file=new File(result.assets[0].uri);
     const ext=result.assets[0].name.split('.').pop()?.toLowerCase();
     const format=ext==='stp'?'step':ext;
     if(format!=='step'&&format!=='brep'&&format!=='stl')throw Error();
     if(!file.size||file.size>524288)throw Error();
     const bytes=await file.bytes(),chunks:string[]=[];
     for(let i=0;i<bytes.length;i+=TRANSFER_CHUNK_BYTES)chunks.push(encodeBase64(bytes.subarray(i,i+TRANSFER_CHUNK_BYTES)));
     append({...base,type:'import',name:result.assets[0].name,format,chunks});
   }catch{Alert.alert('Không nhập được tệp','Hãy chọn tệp STEP, STP, BREP nhị phân hoặc STL tối đa 512 KB.')}
 }

 const [grid,toggleGrid]=useState(true);
 const [sketchPanel,showSketchPanel]=useState(true);
 const [projectName,rename]=useState('Thiết kế của tôi');

 useEffect(()=>{AsyncStorage.getItem(key+'.name').then(v=>{if(v)rename(v)}).catch(()=>{})},[]);
 const sketch=tab===1;
 const compact=width<780;
 const panel=tab>=0&&(!sketch||sketchPanel);
 function open(n:number){
   if(n===1)showSketchPanel(true);
   setTab(tab===n?-1:n);
 }
 useEffect(()=>{
   const sub=BackHandler.addEventListener('hardwareBackPress',()=>{
     if(tab>=0){setTab(-1);return true}
     if(selected){select('');setPick(undefined);return true}
     return false;
   });
   return ()=>sub.remove();
 },[tab,selected]);
 function action(icon:IconName,label:string,run:()=>void,active=false,disabled=false,caption=false){
   return <Pressable key={icon} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected:active,disabled}} disabled={disabled}
     onPress={run} style={({pressed})=>[s.action,caption&&s.caption,active&&s.chosen,pressed&&s.pressed,disabled&&{opacity:.3}]}>
     <Icon name={icon} color={active?blue:'#28384c'} size={caption?25:22}/>
     {caption&&<Text style={[s.captionText,active&&{color:blue}]}>{label}</Text>}
   </Pressable>
 }
 const view=(view:string)=>{post({type:'view',view});setTab(-1)};
 const undo=()=>build(steps.slice(0,-1),[...future,steps.at(-1)!]);
 const redo=()=>build([...steps,future.at(-1)!],future.slice(0,-1));
 const tools:[IconName,number][]=[['sketch',1],['add',0],['move',3],['edit',2]];
 const panelWidth=Math.min(316,width-(sketch?24:104));
 const right=tab===4||tab===7||tab===8||sketch;
 return <View style={{flex:1,backgroundColor:'#f3f5f7'}}>
 <WebView<object> ref={web} source={source} originWhitelist={['about:blank']} onShouldStartLoadWithRequest={r=>r.url==='about:blank'} javaScriptEnabled scrollEnabled={false} style={{backgroundColor:'#f3f5f7'}} onMessage={message} onRenderProcessGone={()=>error('Đồ họa đã dừng. Hãy mở lại chế độ CAD.',true)}/>
 {sketch&&<SketchPad points={points} add={p=>setPoints(prev=>[...prev,p])}/>}
 <View pointerEvents="box-none" style={s.top}>
   <View style={[s.float,s.horizontal,{maxWidth:width*.4}]}>
     <Pressable accessibilityRole="button" accessibilityLabel="Dự án" onPress={()=>open(6)} style={s.project}>
       <View style={s.mark}><Icon name="cube" color="#fff" size={22}/></View>
       {!compact&&<Text style={s.brand}>My3D</Text>}
       {width>550&&<Text numberOfLines={1} style={s.name}>{projectName}</Text>}
       <Icon name="down" size={15}/>
     </Pressable>
   </View>
   <View style={[s.float,s.horizontal]}>
     {action('undo','Hoàn tác',undo,false,busy||lost||!steps.length)}
     {action('redo','Làm lại',redo,false,busy||lost||!future.length)}
   </View>
   <View style={{flex:1}}/>
   {sketch?<Pressable style={s.primary} onPress={()=>setTab(-1)}><Icon name="check" color="white"/><Text style={s.white}>Xong</Text></Pressable>:<>
   <View style={[s.float,s.horizontal]}>
     {action('history','Lịch sử',()=>open(4),tab===4)}
     {width>510&&action('home','Vừa khung',()=>view('iso'))}
   </View>
   <Pressable accessibilityRole="button" accessibilityLabel="Nhập và xuất" style={s.primary} onPress={()=>open(7)}>
     <Icon name="share" color="#fff" size={20}/>{!compact&&<Text style={s.white}>Xuất</Text>}
   </Pressable></>}
 </View>
 {!sketch&&<>
 <View pointerEvents="box-none" style={{position:'absolute',left:12,top:74,bottom:80,justifyContent:'center'}}>
   <View style={[s.float,{maxHeight:'100%',padding:4}]}>
     <ScrollView showsVerticalScrollIndicator={false} style={{flexGrow:0}}>
     {tools.map(([icon,n])=>action(icon,tabs[n],()=>open(n),tab===n,false,true))}
     </ScrollView>
   </View>
 </View>
 <View style={[s.float,s.horizontal,{position:'absolute',bottom:14,left:12}]}>
   {action('items','Vật thể',()=>open(5),tab===5)}
   {action('ruler','Đo lường',()=>open(9),tab===9)}
 </View>
 <View style={[s.float,s.horizontal,{position:'absolute',bottom:14,right:12}]}>
   {action('fit','Góc nhìn',()=>open(8),tab===8)}
   <Pressable accessibilityLabel="Bật hoặc tắt lưới" onPress={()=>{post({type:'grid',visible:!grid});toggleGrid(!grid)}} style={s.project}>
     <Icon name="grid" size={20} color={grid?blue:'#6d7d8d'}/><Text style={s.text}>mm</Text>
   </Pressable>
 </View>
 </>}
 {sketch&&!sketchPanel&&<View style={{position:'absolute',top:76,right:14}}>{btn('Thông số',()=>showSketchPanel(true),true)}</View>}
 {(busy||lost||current||(!bodies.length&&tab<0))&&!sketch&&width>515&&
   <View pointerEvents="none" style={[s.float,s.info,{maxWidth:width-292}]}>
     {busy||lost?<Text style={s.text}>{status}{initial&&progress?' '+progress+'%':''}</Text>:
       current?<Text numberOfLines={1} style={s.text}>{current.name}    ·    {fmt(current.volumeMm3)} mm³    ·    {fmt(current.surfaceAreaMm2)} mm²</Text>:
       <Text style={s.small}>Chọn Phác thảo hoặc Thêm để bắt đầu</Text>}
   </View>}
 {panel&&<View key={tab} style={[s.float,s.panel,{width:panelWidth,maxHeight:Math.max(140,height-210)},right?{right:12}:{left:tab===6?12:93},tab===5||tab===9||tab===8?{bottom:74}:{top:74}]}>
   <View style={s.panelHeader}>
     <Text style={s.title}>{tabs[tab]}</Text>
     {action('close',sketch?'Ẩn thông số':'Đóng',()=>sketch?showSketchPanel(false):setTab(-1))}
   </View>
   <ScrollView keyboardShouldPersistTaps="handled" style={{flexGrow:0}} contentContainerStyle={{padding:14,gap:12}}>
 {tab===0&&<>
 {inputs('w','d','h')}{inputs('x','y','z')}{inputs('angle')}
 <Text style={s.small}>Tâm đáy tại X, Y, Z • Xoay quanh Z. Chạm tên kích thước để mở máy tính.</Text>
 <View style={s.row}>{btn('+ Khối hộp',()=>add('box'),true)}{btn('+ Khối trụ',()=>add('cylinder'),true)}</View>
 </>}
 {tab===1&&<>
 <Text style={s.small}>Nhập các đỉnh theo thứ tự. Điểm cuối tự nối về điểm đầu. Đùn trên XY hoặc quay trên XZ quanh trục Z (Y là chiều cao khi quay).</Text>
 {inputs('x','y')}
 <View style={s.row}>{btn('Thêm đỉnh',()=>setPoints([...points,[xyz[0],xyz[1]]]),true,!xyz.slice(0,2).every(Number.isFinite)||points.length>=256)}{btn('Bỏ đỉnh',()=>setPoints(points.slice(0,-1)))}{btn('Xóa nét',()=>setPoints([]))}</View>
 <Text style={s.text}>{points.map(p=>'('+p.join(', ')+')').join(' → ')}</Text>
 {inputs('h','angle')}
 <View style={s.row}>{btn('Đùn khối',()=>append({...base,type:'extrude',name:'Đùn khối',points,value:num('h')}),true,points.length<3)}{btn('Quay tạo khối',()=>append({...base,type:'revolve',name:'Quay tạo khối',points,value:num('angle')}),false,points.length<3)}</View>
 </>}
 {(tab===2||tab===3)&&!current&&<Text style={s.small}>Chạm một vật thể hoặc chọn trong danh sách để chỉnh sửa.</Text>}
 {tab===2&&current&&<>
 <Text style={s.text}>Đích • {current.name}</Text>
 {pick?<><Text style={s.small}>Mặt sáng {fmt(pick.area??0)} mm² • Cạnh gần nhất màu cam {fmt(pick.length??0)} mm</Text>
 {inputs('value')}
 <View style={s.row}>{(['fillet','chamfer','shell','offsetFace'] as const).map((type,i)=>{
 const name=['Bo cạnh','Vát cạnh','Khoét vỏ','Dịch mặt'][i];const index=i<2?pick.edge:pick.face;
 return btn(name,()=>append({...base,type,name,bodyId:selected,index,value:num('value')}),false,index<0)
 })}</View></>:<Text style={s.small}>Chạm vào mặt khối gần cạnh muốn chọn để bo, vát, khoét vỏ hoặc dịch mặt.</Text>}
 {bodies.length>1&&<><Text style={s.small}>Chọn khối công cụ • Khối này sẽ được dùng hết sau phép tính.</Text>
 <View style={s.row}>{bodies.filter(b=>b!==current).map(b=><View key={b.bodyId}>{btn(b.name,()=>setTool(b.bodyId),tool===b.bodyId)}</View>)}</View>
 <View style={s.row}>{(['union','subtract','intersect'] as const).map((operation,i)=>{
 const name=['Hợp','Trừ','Giao'][i];return btn(name,()=>append({...base,type:'boolean',name,operation,targetBodyId:selected,toolBodyIds:[tool],keepOriginals:false}),false,!tool||tool===selected)
 })}</View></>}
 {btn('Xóa khối',()=>append({...base,type:'delete',bodyId:selected,name:'Xóa '+current.name}))}
 </>}
 {tab===3&&current&&<>
 <Text style={s.small}>Trục biến đổi • Quay và đổi tỷ lệ quanh gốc tọa độ, sau đó dịch theo X, Y, Z.</Text>
 <View style={s.row}>{['X','Y','Z'].map((a,i)=>btn(a,()=>setAxis(i),axis===i))}</View>
 {inputs('x','y','z')}{inputs('angle','scale')}
 <View style={s.row}>{[false,true].map(copy=>{
 const name=copy?'Tạo bản sao':'Biến đổi';return btn(name,()=>append({...base,name,type:'transform',translationMm:xyz,rotationDeg:dir.map(v=>v*num('angle')) as Vec3,scaleFactor:num('scale'),pivotMm:[0,0,0],copy}))
 })}</View>
 <Text style={s.small}>Mặt phẳng đi qua X, Y, Z và vuông góc trục đã chọn.</Text>
 <View style={s.row}>{btn('Đối xứng',()=>append({...base,type:'mirror',name:'Đối xứng',plane,mergeResult:false}))}{btn('Tách đôi',()=>append({...base,type:'splitBody',name:'Tách khối',plane,bodyId:selected,keepBoth:true}))}</View>
 {inputs('count','spacing')}
 <View style={s.row}>{btn('Dãy thẳng',()=>append({...base,type:'patternLinear',name:'Dãy thẳng',direction:dir,count:num('count'),spacingMm:num('spacing')}))}{btn('Dãy tròn 360°',()=>append({...base,type:'patternCircular',name:'Dãy tròn',axisOrigin:xyz,axisDirection:dir,count:num('count'),totalAngleDeg:360}))}</View>
 </>}
 {tab===4&&<>
 {!steps.length&&<Text style={s.small}>Chưa có thao tác nào trong bản CAD.</Text>}
 {steps.map((f,i)=><View key={f.id}>{btn((i+1)+' • '+f.name,()=>build(steps.slice(0,i+1),[...future,...steps.slice(i+1).reverse()]),i===steps.length-1)}</View>)}
 <Text style={s.small}>Chọn bước để quay lại. Dùng Làm lại để tiến tới bước kế tiếp.</Text>
 {steps.at(-1)?.type==='transform'&&<>{inputs('x','y','z')}{btn('Sửa độ dịch bước cuối',()=>{const f=steps.at(-1);if(f?.type==='transform'&&xyz.every(Number.isFinite))build([...steps.slice(0,-1),{...f,translationMm:xyz}])})}</>}
 </>}
 {tab===9&&<>
 {current?<><Text style={s.title}>{current.name}</Text>
 <Text style={s.text}>Thể tích    {fmt(current.volumeMm3)} mm³</Text>
 <Text style={s.text}>Diện tích    {fmt(current.surfaceAreaMm2)} mm²</Text>
 {current.boundingBox.max.map((v,i)=><Text key={i} style={s.text}>Kích thước {['X','Y','Z'][i]}    {fmt(v-current.boundingBox.min[i])} mm</Text>)}
 {pick&&<Text style={s.text}>Cạnh    {fmt(pick.length??0)} mm • Mặt    {fmt(pick.area??0)} mm²</Text>}
 </>:<Text style={s.small}>Chọn vật thể để xem kích thước.</Text>}
 </>}
 {(tab===5||tab===9||tab===3||tab===2)&&<>
 <Text style={s.small}>{bodies.length?bodies.length+' vật thể':'Chưa có vật thể'}</Text>
 {bodies.map(b=><View key={b.bodyId}>{btn(b.name,()=>{select(b.bodyId);setTool('');setPick(undefined);if(tab===5)setTab(-1)},selected===b.bodyId)}</View>)}
 {!bodies.length&&btn('Thêm vật thể',()=>setTab(0),true)}
 </>}
 {tab===8&&<>
 <View style={s.row}>{Object.entries({iso:'Vừa khung',top:'Trên',front:'Trước',right:'Phải',left:'Trái',bottom:'Dưới',back:'Sau'}).map(([id,name])=>btn(name,()=>view(id)))}</View>
 <Text style={s.small}>Chạm một mặt của khối định hướng để nhìn thẳng vào mặt đó.</Text>
 </>}
 {tab===7&&<>
 {btn('Nhập STEP, BREP, STL',()=>void importCad())}
 <Text style={s.small}>Tệp nhập tối đa 512 KB. STL chỉ có lưới tam giác. Thể tích lưới hở không đáng tin cậy.</Text>
 <Text style={s.title}>Xuất tất cả khối</Text>
 <View style={s.row}>{['step','brep','stl'].map(format=>btn(format.toUpperCase(),()=>{lock(true);statusTo('Đang xuất tệp…');post({type:'cadExport',format})},false,!bodies.length))}</View>
 </>}
 {tab===6&&<>
 <Text style={s.small}>Tên bản CAD</Text>
 <TextInput style={s.input} accessibilityLabel="Tên bản CAD" maxLength={64} value={projectName} onChangeText={rename} onEndEditing={()=>{
   const name=projectName.trim()||'Thiết kế của tôi';rename(name);AsyncStorage.setItem(key+'.name',name).catch(()=>Alert.alert('Không lưu được tên'));
 }}/>
 <Text style={s.small}>{status}</Text>
 <Pressable style={s.button} disabled={busy&&!initial} onPress={close}><Text style={s.text}>Mở chế độ cơ bản</Text></Pressable>
 <Text style={s.small}>Bản CAD tự lưu riêng. Thay bản này sẽ xóa lịch sử CAD hiện tại. Hãy xuất tệp trước.</Text>
 {[false,true].map(empty=>{
 const name=empty?'Tạo bản CAD trống':'Chép từ bản cơ bản';return btn(name,()=>Alert.alert(name,'Thay toàn bộ bản CAD hiện tại?',[{text:'Hủy'},{text:'Thay bản',onPress:()=>build(empty?[]:imported())}]),false,!empty&&project.solids.length>128)
 })}
 </>}
 </ScrollView>
 </View>}
 <Modal transparent visible={!!pad} onRequestClose={()=>setPad(undefined)}><ScrollView style={{backgroundColor:'#0009'}} contentContainerStyle={{flexGrow:1,alignItems:'center',justifyContent:'center'}}>{pad&&<CadNumpad title={labels[pad]} unit="mm" allowNegative initialValueMm={num(pad)||0} onCancel={()=>setPad(undefined)} onConfirm={v=>{setValues({...values,[pad]:String(v)});setPad(undefined)}}/>}</ScrollView></Modal>
 </View>
}
const s=StyleSheet.create({
 float:{backgroundColor:'#ffffff',borderRadius:14,borderColor:'#dce2ea',borderWidth:StyleSheet.hairlineWidth,elevation:5,shadowColor:'#475569'},
 top:{position:'absolute',left:12,right:12,top:10,flexDirection:'row',gap:10,alignItems:'center'},
 horizontal:{flexDirection:'row',alignItems:'center',paddingHorizontal:3},
 action:{width:46,height:46,justifyContent:'center',alignItems:'center',borderRadius:10},
 caption:{width:64,height:66,gap:5},captionText:{fontSize:11,fontWeight:'600',color:'#253447'},
 chosen:{backgroundColor:'#e3f0ff'},pressed:{backgroundColor:'#cce5ff'},
 project:{flexDirection:'row',alignItems:'center',paddingHorizontal:10,gap:8,minHeight:46,flexShrink:1},
 mark:{backgroundColor:blue,borderRadius:8,width:30,height:30,alignItems:'center',justifyContent:'center'},
 brand:{fontSize:17,fontWeight:'800',color:'#1c293d'},name:{flexShrink:1,maxWidth:220,fontSize:14,fontWeight:'500',color:'#4b5c71'},
 primary:{backgroundColor:blue,paddingHorizontal:14,minHeight:46,flexDirection:'row',alignItems:'center',borderRadius:13,gap:7,elevation:3},
 white:{fontSize:14,color:'#fff',fontWeight:'600'},
 info:{position:'absolute',bottom:16,alignSelf:'center',paddingVertical:12,paddingHorizontal:18},
 panel:{position:'absolute',overflow:'hidden'},panelHeader:{paddingLeft:16,paddingRight:4,borderBottomWidth:1,borderColor:'#e6eaf0',flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
 row:{flexDirection:'row',flexWrap:'wrap',gap:6},title:{color:'#1d2c40',fontWeight:'700',fontSize:17},small:{color:'#586b7e',fontSize:12,lineHeight:18},text:{color:'#26384e',fontSize:13,fontWeight:'500'},
 button:{backgroundColor:'#edf2f8',minHeight:44,paddingHorizontal:12,borderRadius:10,justifyContent:'center',alignItems:'center'},active:{backgroundColor:blue},
 input:{color:'#172b40',backgroundColor:'#eef3f8',fontSize:15,padding:10,minHeight:44,borderRadius:9}
});
