import {SketchPad} from './SketchPad';
import React,{useState,useRef,useEffect} from 'react';
import {View,ScrollView,Text,Pressable,TextInput,Alert,Modal,useWindowDimensions,StyleSheet} from 'react-native';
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
const tabs=['Tạo khối','Phác thảo','Sửa khối','Biến đổi','Lịch sử'];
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
 const [tab,setTab]=useState(0),[values,setValues]=useState(defaults),[pad,setPad]=useState<Field>();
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
         loader.current=new NativeKernelLoader(post,p=>progressTo(Math.floor(p*100)));
         statusTo('Đang nạp bộ dựng hình…');await loader.current.load();break;
       case 'kernelAck': loader.current?.acknowledge(m.token,m.index);break;
       case 'cadReady':{
         const raw=await AsyncStorage.getItem(key);
         build(raw?JSON.parse(raw):project.solids.length<=128?imported():[],[],!raw);break;
       }
       case 'cadPick': if(!busy){select(m.id??'');setPick(m.pick);if(m.pick)setTab(2)}break;
       case 'cadBuilt':{
         const next=pending.current;if(!next)return;
         pending.current=null;
         const list:Summary[]=m.bodies;
         setSteps(next.steps);setFuture(next.future);setBodies(list);setPick(undefined);setTool('');
         select(list.find(b=>!bodies.some(old=>old.bodyId===b.bodyId))?.bodyId??list.find(b=>b.bodyId===selected)?.bodyId??list.at(-1)?.bodyId??'');
         if(initial||list.some(b=>!bodies.some(old=>old.bodyId===b.bodyId)))post({type:'view',view:'iso'});
         if(next.save&&next.steps.length>steps.length&&['extrude','revolve'].includes(next.steps.at(-1)?.type??''))setTab(2);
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
   return <Pressable key={label} accessibilityRole="button" disabled={busy||lost||disabled} onPress={action} style={[s.button,active&&s.active,(busy||disabled||lost)&&{opacity:.45}]}><Text style={[s.text,active&&{color:'#071e28',fontWeight:'700'}]}>{label}</Text></Pressable>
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
 const portrait=height>width;
 return <View style={{flex:1,backgroundColor:'#0c1725'}}>
 <View style={[s.row,{padding:8,alignItems:'center'}]}>
 <Pressable disabled={busy&&!initial} onPress={close} style={s.button}><Text style={s.text}>‹ Cơ bản</Text></Pressable>
 <Text style={s.title}>My3D  /  CAD</Text><Text numberOfLines={2} style={[s.small,{flex:1}]}>{status}{initial&&progress?' '+progress+'%':''}</Text>
 {btn('Hoàn tác',()=>build(steps.slice(0,-1),[...future,steps.at(-1)!]),false,!steps.length)}
 {btn('Làm lại',()=>build([...steps,future.at(-1)!],future.slice(0,-1)),false,!future.length)}
 </View>
 <View style={{flex:1,flexDirection:portrait?'column':'row'}}>
 <View style={{flex:1}}>
 <WebView<object> ref={web} source={source} originWhitelist={['about:blank']} onShouldStartLoadWithRequest={r=>r.url==='about:blank'} javaScriptEnabled scrollEnabled={false} style={{backgroundColor:'#111d2c'}} onMessage={message} onRenderProcessGone={()=>error('Đồ họa đã dừng. Hãy mở lại chế độ CAD.',true)}/>
 <View style={{position:'absolute',top:8,left:8,right:8}}><ScrollView horizontal contentContainerStyle={{gap:5}}>{Object.entries({iso:'Vừa khung',top:'Trên',front:'Trước',right:'Phải',left:'Trái',bottom:'Dưới',back:'Sau'}).map(([view,name])=>btn(name,()=>post({type:'view',view})))}</ScrollView></View>
 <Text pointerEvents="none" style={[s.small,{position:'absolute',bottom:10,left:12,backgroundColor:'#101d2de0',padding:8}]}>{current?current.name+'   •   '+fmt(current.volumeMm3)+' mm³   •   '+fmt(current.surfaceAreaMm2)+' mm²':'Chọn khối hoặc tạo hình mới'} </Text>
 {tab===1&&<SketchPad points={points} add={p=>setPoints(prev=>[...prev,p])}/>}
 </View>
 <ScrollView style={{backgroundColor:'#101d2d',flexGrow:0,flexShrink:0,width:portrait?'100%':326,...(portrait?{maxHeight:height*.46}:{})}} contentContainerStyle={{padding:12,gap:10}} keyboardShouldPersistTaps="handled">
 <View style={s.row}>{tabs.map((t,i)=>btn(t,()=>setTab(i),i===tab))}</View>
 <Text style={s.title}>{tabs[tab]}   /   mm</Text>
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
 {(tab===2||tab===3)&&!current&&<Text style={s.small}>Chọn vật thể bên dưới để chỉnh sửa.</Text>}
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
 {steps.map((f,i)=><View key={f.id}>{btn((i+1)+' • '+f.name,()=>build(steps.slice(0,i+1),[...future,...steps.slice(i+1).reverse()]),i===steps.length-1)}</View>)}
 <Text style={s.small}>Chọn bước để quay lại. Dùng Làm lại để tiến tới bước kế tiếp.</Text>
 {steps.at(-1)?.type==='transform'&&<>{inputs('x','y','z')}{btn('Sửa độ dịch bước cuối',()=>{const f=steps.at(-1);if(f?.type==='transform'&&xyz.every(Number.isFinite))build([...steps.slice(0,-1),{...f,translationMm:xyz}])})}</>}
 </>}
 <Text style={s.title}>Vật thể / {bodies.length}</Text>
 <View style={s.row}>{bodies.map(b=><View key={b.bodyId}>{btn(b.name,()=>{select(b.bodyId);setTool('');setPick(undefined)},selected===b.bodyId)}</View>)}</View>
 {btn('Nhập STEP, BREP, STL',()=>void importCad())}
 <Text style={s.small}>Tệp nhập tối đa 512 KB. STL chỉ có lưới tam giác. Thể tích lưới hở không đáng tin cậy.</Text>
 <Text style={s.title}>Xuất tất cả khối</Text>
 <View style={s.row}>{['step','brep','stl'].map(format=>btn(format.toUpperCase(),()=>{lock(true);statusTo('Đang xuất tệp…');post({type:'cadExport',format})},false,!bodies.length))}</View>
 <Text style={s.small}>Bản CAD tự lưu riêng. Thay bản này sẽ xóa lịch sử CAD hiện tại. Hãy xuất tệp trước.</Text>
 {[false,true].map(empty=>{
 const name=empty?'Tạo bản CAD trống':'Chép từ bản cơ bản';return btn(name,()=>Alert.alert(name,'Thay toàn bộ bản CAD hiện tại?',[{text:'Hủy'},{text:'Thay bản',onPress:()=>build(empty?[]:imported())}]),false,!empty&&project.solids.length>128)
 })}
 </ScrollView>
 </View>
 <Modal transparent visible={!!pad} onRequestClose={()=>setPad(undefined)}><ScrollView style={{backgroundColor:'#0009'}} contentContainerStyle={{flexGrow:1,alignItems:'center',justifyContent:'center'}}>{pad&&<CadNumpad title={labels[pad]} unit="mm" allowNegative initialValueMm={num(pad)||0} onCancel={()=>setPad(undefined)} onConfirm={v=>{setValues({...values,[pad]:String(v)});setPad(undefined)}}/>}</ScrollView></Modal>
 </View>
}
const s=StyleSheet.create({
 row:{flexDirection:'row',flexWrap:'wrap',gap:6},title:{color:'#70e6d2',fontWeight:'700',fontSize:16},small:{color:'#aec4db',fontSize:12,lineHeight:19},text:{color:'#edf5ff',fontSize:13},button:{backgroundColor:'#22364c',minHeight:46,paddingHorizontal:11,borderRadius:9,justifyContent:'center'},active:{backgroundColor:'#70e6d2'},input:{color:'#f4faff',backgroundColor:'#1c2d42',padding:11,minHeight:46,borderRadius:8}
});
