import {DrawingPreview} from './DrawingPreview';
import {newDrawing,newSheet,refsOf,sourcesOf,MAX_SHEETS,type DrawingDoc,type Projections} from './sheets';
import {makeProfile,type Point,type Section,type Outline} from './profiles';
import {routeOf,type SweepRoute} from './sweepPath';
import {isClosedKind,emptyDraft,addStroke,removeStroke,movePoint,toggleConstruction,setLineLength,arcByRadius,setRegularSides,setArcSweep,setSlot,strokeLength,profileOf,pathOf,isComplete,maxPoints,STROKE_LABELS,type StrokeParams,type SketchDraft,type StrokeKind} from './sketchDoc';
import {SketchPad} from './SketchPad';
import {addConstruct,axisThrough,planeIntersection,tangentPlane,renameConstruct,setHidden as hideGuide,removeConstruct,type V3} from './construct';
import {freeHandles,resizableStep,resizeStep,type HandleKey} from './primitiveHandles';
import {alignAxes,alignPlanes,boundsCenter,isIdentity,pointToPoint,type AxisRotation,type Xform} from './transformMath';
import {toLocal,angledPlane,midPlane,offsetPlane,planeLabel,planeThrough,STANDARD,type PlaneFrame} from './sketchPlane';
import {freehandSpline,recognize,type Recognition} from './sketchRecognize';
import {regionAt,regionData,regionsOf} from './sketchRegions';
import {extendAt,mirrorStrokes,offsetStroke,patternStrokes,trimAt} from './sketchEdit';
import {measureOf,setMeasure} from './sketchLabels';
import {areaText,itemText,KIND_LABELS,lengthText,mainKey,MAX_PINS,totals,UNITS,volumeText,type MeasureItem,type MeasureRef} from './measure';
import {addConstraint,analyze,applicable,describe,dragPoint,removeConstraint,setDimension,settle,suggestAxisConstraints,toggleLock,CONSTRAINT_LABELS,type SketchElement} from './sketchConstraints';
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
import {repairReference} from './repairReference';
import type {Step,Summary,PickInfo} from './kernel/replay';
import {viewportHtml} from './viewportHtml';
import {parseMy3dFile,serializeCadDocument,compareBodies,MAX_LOCAL_CAD_CHARS,MAX_CAD_FILE_BYTES,type BodyRecord} from './cadFile';
import {ProjectLibrary,type ProjectEntry,type VersionData,type VersionEntry,type FolderEntry} from './projectLibrary';
import {ProjectLibraryScreen} from './ProjectLibraryScreen';
import {PICK_FILTERS,PICK_FILTER_LABELS,toggleSelection,type PickFilter} from './pickFilter';
import {advance,affectedLocks,emptyHistory,type EditHistory} from './editHistory';
import {activeSteps,dependentsOf,duplicateStep,insertAtStop,moveStep,paramsOf,relatedSteps,renameStep,setStop,setSuppressed,withParams} from './historyOps';
import {applyFormulas,evaluateVariables,nameError,usesOf,setFromText,type Variable} from './paramVars';
import {sigOf,type TopoSig} from './topoRef';
import {SHORTCUT_HELP,type Shortcut} from './shortcuts';
import {DARK,LIGHT,paletteOf,type Palette} from './theme';
import {defaultUiPrefs,loadUiPrefs,saveUiPrefs,sides,type UiPrefs} from './uiPrefs';
import {normalizeSearch,addView,removeView,isLocked,emptyItems,displayName,hiddenIds,renameBody,setBodyHidden,setBodyLocked,showBody,lockedTargets,filterBodies,createGroup,renameGroup,setGroupHidden,moveToGroup,removeGroup,type ItemState} from './itemState';

// Mỗi dự án CAD lưu bước ở khóa riêng, quản lý qua thư viện dự án.
const library=new ProjectLibrary(AsyncStorage);
const source={html:viewportHtml};
const defaults={tsize:'10',pitch:'5',turns:'4',tlen:'10',tpitch:'1.5',tdepth:'0.9',taper:'0',r2:'4',dang:'5',hd:'5',hdepth:'10',hx:'0',hy:'0',arcRadius:'10',arcAngle:'90',h2:'4',value2:'3',push:'5',eang:'90',sx:'1',sy:'1',sz:'1',cx:'0',cy:'0',cz:'0',count2:'1',spacing2:'50',pangle:'360',poff:'10',pang:'45',qx:'0',qy:'0',qz:'0',gap:'2',copies:'3',stepx:'20',stepy:'0',dim:'10',slotw:'10',len:'10',offset:'0',tube:'8',px:'0',py:'0',pz:'0',level:'0',turn:'360',w:'40',d:'30',h:'20',x:'0',y:'0',z:'0',angle:'0',scale:'1',value:'2',count:'4',spacing:'50'};
type Field=keyof typeof defaults;
type Opened={name:string;kind:'cad'|'basic';expected?:BodyRecord[];items?:ItemState;sketch?:SketchDraft};
type Target={id:string;name:string};
// projectId là dự án nhận kết quả lưu; opened tạo dự án mới chỉ khi dựng thành công.
type Change={steps:Step[];edits:EditHistory;save:boolean;projectId:string|null;restore?:VersionData;rollback?:boolean;formulaItems?:ItemState;opened?:Opened;switchTo?:Target};
const labels={tsize:'Chiều cao chữ in hoa (mm)',pitch:'Bước xoắn (mm)',turns:'Số vòng',tlen:'Chiều dài ren (mm)',tpitch:'Bước ren (mm)',tdepth:'Chiều sâu ren (mm)',taper:'Góc nghiêng mặt bên (°)',r2:'Bán kính cuối (mm)',dang:'Góc dốc (°)',hd:'Đường kính lỗ (mm)',hdepth:'Chiều sâu lỗ (mm)',hx:'X trên mặt (mm)',hy:'Y trên mặt (mm)',arcRadius:'Bán kính (mm)',arcAngle:'Góc quét (°)',h2:'Khoảng phía ngược (mm)',value2:'Khoảng vát thứ hai (mm)',push:'Khoảng kéo mặt',eang:'Góc quanh cạnh (°)',sx:'Tỷ lệ X',sy:'Tỷ lệ Y',sz:'Tỷ lệ Z',cx:'Tâm X',cy:'Tâm Y',cz:'Tâm Z',count2:'Số lượng hướng 2',spacing2:'Bước hướng 2',pangle:'Góc dãy (°)',poff:'Độ lệch mặt phẳng',pang:'Góc nghiêng (°)',qx:'X điểm',qy:'Y điểm',qz:'Z điểm',gap:'Độ lệch',copies:'Số bản',stepx:'Bước X',stepy:'Bước Y',dim:'Giá trị kích thước',slotw:'Bề rộng rãnh',len:'Chiều dài',offset:'Vị trí mặt cắt',tube:'Ø ống',px:'X',py:'Y',pz:'Z',level:'Cao độ Z',turn:'Góc quay (°)',w:'Rộng / đường kính',d:'Sâu',h:'Cao',x:'X',y:'Y',z:'Z',angle:'Góc (°)',scale:'Tỷ lệ',value:'Khoảng cách',count:'Số lượng',spacing:'Bước'};
// Mặt đã chạm khi căn chỉnh: mặt phẳng hoặc trục của mặt trụ.
type AlignRef={plane:PlaneFrame}|{axis:{origin:Vec3;direction:Vec3}};
function alignRefs(from:AlignRef,to:AlignRef,flip:boolean){
 if('axis' in from&&'axis' in to)return alignAxes(from.axis,to.axis,flip);
 if('plane' in from&&'plane' in to)return alignPlanes(from.plane,to.plane,flip);
 throw Error('Hai mặt phải cùng là mặt phẳng hoặc cùng là mặt trụ.');
}
const tabs=['Thêm','Phác thảo','Công cụ','Biến đổi','Lịch sử','Vật thể','Dự án','Nhập và xuất','Góc nhìn','Đo lường'];
const icons={cube:require('../assets/tools/cube.png'),down:require('../assets/tools/down.png'),close:require('../assets/tools/close.png'),undo:require('../assets/tools/undo.png'),redo:require('../assets/tools/redo.png'),sketch:require('../assets/tools/sketch.png'),add:require('../assets/tools/add.png'),edit:require('../assets/tools/edit.png'),move:require('../assets/tools/move.png'),history:require('../assets/tools/history.png'),items:require('../assets/tools/items.png'),share:require('../assets/tools/share.png'),fit:require('../assets/tools/fit.png'),grid:require('../assets/tools/grid.png'),ruler:require('../assets/tools/ruler.png'),home:require('../assets/tools/home.png'),check:require('../assets/tools/check.png')};
type IconName=keyof typeof icons;
// Màu biểu tượng mặc định theo chủ đề đang dùng.
const InkContext=React.createContext('#253447');
function Icon({name,color,size=23}:{name:IconName;color?:string;size?:number}){
 const ink=React.useContext(InkContext);color??=ink;
 return <Image source={icons[name]} style={{width:size,height:size,tintColor:color}}/>;
}
const blue='#086dda';
const fmt=(n:number)=>Number(n.toFixed(3)).toString().replace('.',',');
export function CadEditor({project,close}:{project:Project;close:()=>void}){
 const {width,height}=useWindowDimensions();
 const web=useRef<WebView<object>>(null);
 const seq=useRef(0);
 function post(msg:object){web.current?.postMessage(JSON.stringify({...msg,seq:++seq.current}))}
 const [flat,setFlat]=useState(false);
 const [cut,setCut]=useState({enabled:false,axis:2,reverse:false,offset:0});
 const [capInfo,setCapInfo]=useState<{areas:{id:string;areaMm2:number}[];message?:string}>({areas:[]});
 // Đo lường: tối đa hai đối tượng đang chọn và kết quả do vùng vẽ gửi về.
 const [probe,setProbe]=useState<{a?:MeasureRef;b?:MeasureRef}>({});
 const [measured,setMeasured]=useState<{items:MeasureItem[];message:string;pins:{id:string;text?:string;label?:string;lost?:boolean}[]}>({items:[],message:'',pins:[]});
 useEffect(()=>{post({type:'section',...cut})},[cut]);
 // Bản vẽ đang mở: trang bắt đầu và các hình nhân đã chiếu. Mỗi lần mở đều chiếu lại từ mô hình hiện tại.
 const [drawing,setDrawing]=useState<{doc:DrawingDoc;page:number;data?:Projections}>();
 const [status,statusTo]=useState('Đang chuẩn bị không gian CAD…');
 const [progress,progressTo]=useState(0);
 const [busy,lock]=useState(true), [lost,fail]=useState(false);
 const [steps,setSteps]=useState<Step[]>([]),[edits,setEdits]=useState(emptyHistory);
 const [rawBodies,setBodies]=useState<Summary[]>([]);
 // Thiết lập vật thể của dự án (tên riêng, ẩn, khóa, nhóm), lưu cùng dự án.
 const [items,setItems]=useState<ItemState>(emptyItems);
 const [isolated,isolate]=useState<string|null>(null);
 const bodies=React.useMemo(()=>rawBodies.map(b=>({...b,name:displayName(items,b)})),[rawBodies,items]);
 const hidden=React.useMemo(()=>{
   const ids=rawBodies.map(b=>b.bodyId),own=hiddenIds(items,ids);
   return isolated?ids.filter(id=>id!==isolated||own.includes(id)):own;
 },[rawBodies,items,isolated]);
 const [selected,select]=useState(''),[tool,setTool]=useState('');
 const [pick,setPick]=useState<PickInfo>();
 const [tab,setTab]=useState(-1),[values,setValues]=useState(defaults),[pad,setPad]=useState<Field>();
 const [points,setPoints]=useState<[number,number][]>([]);
 const [axis,setAxis]=useState(0);
 const pending=useRef<Change|null>(null);
 // Android có thể thu hồi tiến trình WebView khi đang chọn tệp.
 const [generation,setGeneration]=useState(0);
 const epoch=useRef(0);
 const recovering=useRef(false);
 function restartViewport(){
   if(!alive.current||generation!==epoch.current)return;
   if(repick){endCapture();setRepick(null)}
   loader.current?.cancel();loader.current=null;transfer.current=null;
   if(recovering.current){error('Không thể khôi phục vùng vẽ. Hãy mở lại chế độ CAD.',true);return}
   recovering.current=true;lock(true);fail(false);progressTo(0);
   statusTo('Đang khôi phục vùng vẽ…');setGeneration(++epoch.current);
 }
 const loader=useRef<NativeKernelLoader|null>(null);
 const transfer=useRef<{bytes:BinaryReceiver;ext:string}|null>(null);
 const current=bodies.find(b=>b.bodyId===selected);
 const imported=()=>migrateV1ToV2(project).features.filter((f):f is Extract<Step,{type:'primitive'}>=>f.type==='primitive');
 const [initial,init]=useState(true);
 const alive=useRef(true);
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[]);
 useEffect(()=>()=>loader.current?.cancel(),[]);
 // Chọn nhiều khối (vùng quét hoặc chạm lần lượt) và bộ lọc loại hình học khi chạm.
 const [many,setMany]=useState<string[]>([]);
 const [boxMode,setBoxMode]=useState(false);
 // Giao diện: tay thuận, chọn bằng bút, ẩn toàn bộ thanh công cụ, trình đơn nhấn giữ.
 const [prefs,setPrefs]=useState<UiPrefs>(defaultUiPrefs);
 const [bare,setBare]=useState(false);
 const [menu,setMenu]=useState<{id:string|null;pick?:PickInfo;x:number;y:number}|null>(null);
 const viewToken=useRef('');
 useEffect(()=>{loadUiPrefs(AsyncStorage).then(setPrefs)},[]);
 const pal=paletteOf(prefs.theme),s=STYLES[prefs.theme];
 function changePrefs(next:UiPrefs){setPrefs(next);saveUiPrefs(AsyncStorage,next).catch(()=>Alert.alert('Không lưu được thiết lập giao diện'))}
 const [pickFilter,setPickFilter]=useState<PickFilter>('all');
 useEffect(()=>{post({type:'cadFilter',mode:pickFilter})},[pickFilter]);
 useEffect(()=>{post({type:'cadBoxMode',enabled:boxMode})},[boxMode]);
 useEffect(()=>{setMany(ids=>ids.filter(id=>rawBodies.some(b=>b.bodyId===id)&&!hidden.includes(id)))},[rawBodies,hidden]);
 function build(next:Step[],action:'edit'|'undo'|'redo'='edit',save=true,extra:{merge?:boolean;opened?:Opened;switchTo?:Target;restore?:VersionData;rollback?:boolean;formulaItems?:ItemState}={}){
   if(pending.current)return;
   if(JSON.stringify(next).length>MAX_LOCAL_CAD_CHARS){Alert.alert('Bản CAD vượt dung lượng lưu cục bộ. Hãy xuất tệp trước khi tạo bản mới.');lock(false);return}
   if(next.length>256){Alert.alert('Đã đạt giới hạn 256 bước');lock(false);return}
   const reset=!!(extra.switchTo||extra.opened||extra.restore||initial);
   if(!reset&&!extra.rollback){
     const blocked=affectedLocks(steps,next,items,rawBodies.map(b=>b.bodyId));
     if(blocked.length){
       lock(false);
       Alert.alert('Vật thể đang khóa','Mở khóa trong mục Vật thể trước khi thay đổi '+bodies.filter(b=>blocked.includes(b.bodyId)).map(b=>b.name).join(', ')+'.',[{text:'Đóng'}]);
       return;
     }
   }
   const updated=reset?emptyHistory():advance(edits,{steps,variables:items.variables},action);
   pending.current={steps:next,edits:updated,save,projectId:extra.switchTo?.id??projectId,...extra};
   lock(true);
   if(recovering.current)return;
   statusTo('Đang dựng mô hình…');post({type:'cadBuild',steps:next,merge:extra.merge});
 }
 function error(message:string,fatal=false){recovering.current=false;pending.current=null;transfer.current=null;lock(false);statusTo(message);fail(fatal);Alert.alert('My3D',message)}
 async function message(e:WebViewMessageEvent){
   try{
     if(generation!==epoch.current)return;
     const m=JSON.parse(e.nativeEvent.data);
     switch(m.type){
       case 'ready':
         if(loader.current)return;
         post({type:'theme',scene:pal.scene,gridMajor:pal.gridMajor,gridMinor:pal.gridMinor});post({type:'studio'});post({type:'inputPrefs',penOnly:prefs.penOnly});post({type:'cadLabels',enabled:prefs.dims,unit:prefs.unit});
         loader.current=new NativeKernelLoader(post,p=>progressTo(Math.floor(p*100)));
         statusTo('Đang nạp bộ dựng hình…');await loader.current.load();break;
       case 'kernelAck': loader.current?.acknowledge(m.token,m.index);break;
       case 'cadReady':{
         if(recovering.current){
           post({type:'cadFilter',mode:pickFilter});post({type:'cadBoxMode',enabled:boxMode});
           if(!initial){post({type:'cadBuild',steps});break}
           recovering.current=false;
           if(pending.current){post({type:'cadBuild',steps:pending.current.steps});break}
         }
         const id=await library.activeId();
         const entry=id?await library.get(id):await library.create(project.name,project.solids.length<=128?imported():[]);
         if(!entry){build([]);break}
         try{build(await library.loadSteps(entry.id),'edit',false,{switchTo:entry})}
         catch(e){
           lock(false);fail(true);statusTo('Không đọc được dự án '+entry.name);
           Alert.alert('Không thể mở dự án',(e instanceof Error?e.message:'')+' Dữ liệu lỗi được giữ lại trước khi mở bản trống.',[{text:'Đóng',onPress:close},{text:'Thư viện dự án',onPress:()=>{fail(false);void showLibrary()}},{text:'Mở bản trống',onPress:async()=>{await library.backupRaw(entry.id);fail(false);build([],'edit',true,{switchTo:entry})}}]);
         }
         break;
       }
       case 'cadChain':
         if(Array.isArray(m.items)&&m.items.length){setPickSet({bodyId:m.bodyId,kind:'edge',items:m.items.slice(0,64)});statusTo(m.items.length>1?'Đã chọn chuỗi '+m.items.length+' cạnh tiếp tuyến':'Cạnh này không nối tiếp tuyến với cạnh nào')}
         break;
       case 'cadPick':
         if(busy)break;
         if(capture){
           const p=m.pick as PickInfo|undefined;
           if((capture==='repickEdge'||capture==='repickFace')&&repick){
             if(!p){Alert.alert('Chọn lại','Chạm đúng cạnh hoặc mặt của vật thể cần sửa.');break}
             try{
               const {attempt,at,slot}=repick;
               const next=attempt.steps.slice();
               next[at]=repairReference(next[at],slot,p);
               if(JSON.stringify(next).length>MAX_LOCAL_CAD_CHARS)throw Error('Bản CAD vượt dung lượng lưu cục bộ.');
               pending.current={...attempt,steps:next};lock(true);endCapture();setRepick(null);
               statusTo('Đang dựng lại mô hình…');post({type:'cadBuild',steps:next});
             }catch(e){Alert.alert('Chọn lại',e instanceof Error?e.message:'Lựa chọn không hợp lệ.')}
             break;
           }
           if(capture==='edge'){if(p?.axis){const [a,b]=p.axis;setEdgeAxis({origin:a,direction:[b[0]-a[0],b[1]-a[1],b[2]-a[2]]});endCapture()}else Alert.alert('Hãy chạm một cạnh thẳng.');break}
           if(capture==='mirror'){if(p?.plane){append({id:'c'+Date.now(),suppressed:false,bodyIds:targets,type:'mirror',name:'Đối xứng qua mặt',plane:p.plane,mergeResult:false});endCapture()}else Alert.alert('Hãy chạm một mặt phẳng.');break}
           if(capture==='alignFrom'||capture==='alignTo'){
             const ref:AlignRef|undefined=p?.plane?{plane:p.plane}:p?.cylinder?{axis:p.cylinder.axis}:undefined;
             if(!p||!ref){Alert.alert('Hãy chạm một mặt phẳng hoặc mặt trụ.');break}
             if(capture==='alignFrom'&&!targets.includes(p.bodyId)){Alert.alert('Căn chỉnh','Chạm mặt thứ nhất trên vật thể đang biến đổi.');break}
             if(capture==='alignTo'&&targets.includes(p.bodyId)){Alert.alert('Căn chỉnh','Chạm mặt đích trên một vật thể khác.');break}
             if(capture==='alignTo'&&alignFaces.from&&('axis' in alignFaces.from)!==('axis' in ref)){Alert.alert('Căn chỉnh','axis' in ref?'Mặt thứ nhất là mặt phẳng, hãy chạm một mặt phẳng.':'Mặt thứ nhất là mặt trụ, hãy chạm một mặt trụ.');break}
             const next={...alignFaces,[capture==='alignFrom'?'from':'to']:ref};setAlignFaces(next);
             if(capture==='alignFrom'){endCapture();startCapture('alignTo');setCapture('alignTo');break}
             if(next.from&&next.to){const r=alignRefs(next.from,next.to,next.flip);setAlignXf(r);const f=(n:number)=>String(Number(n.toFixed(4)));setValues(v=>({...v,x:f(r.translation[0]),y:f(r.translation[1]),z:f(r.translation[2]),angle:'0'}))}
             endCapture();break;
           }
           if(p?.point)captured(p.point);else Alert.alert('Hãy chạm gần một đỉnh của khối.');break;
         }
         if(many.length||boxMode){if(m.id)setMany(ids=>toggleSelection(ids,m.id));select('');setPick(undefined);break}
         if(tab===9){
           if(m.ref)probeAdd(m.ref,!!m.whole);
           select(m.id??'');setPick(undefined);break;
         }
         if(m.whole){select(m.id??'');setPick(undefined);setTab(-1);break}
         select(m.id??'');setPick(m.pick);setTab(m.pick?2:-1);break;
       case 'cadContext':if(!busy&&!capture&&Number.isFinite(m.x)&&Number.isFinite(m.y))setMenu({id:typeof m.id==='string'?m.id:null,pick:m.pick,x:m.x,y:m.y});break;
       case 'shortcut':runShortcut(m.action);break;
       case 'camera':
         if(m.token===viewToken.current&&m.state){
           viewToken.current='';
           const n=(items.views?.length??0)+1;
           itemsTask(st=>addView(st,{id:'v'+Date.now(),name:'Góc nhìn '+n,position:m.state.position,target:m.state.target,zoom:m.state.zoom,flat:!!m.state.flat}));
         }
         break;
       case 'cadBoxSelect':if(Array.isArray(m.ids)){setMany(m.ids.filter((id:unknown)=>typeof id==='string'));select('');setPick(undefined)}break;
       case 'cadReferenceReady':
         lock(false);post({type:'cadSelect',id:'',ids:[],hidden:[]});post({type:'view',view:'keep'});break;
       case 'cadMerged':build(m.steps,'edit',true,{merge:true});break;
       case 'cadBuilt':{
         if(recovering.current){
           recovering.current=false;setBodies(m.bodies);post({type:'view',view:'iso'});
           // Chỉ xử lý tệp vừa chọn sau khi đã có mô hình dự phòng.
           if(pending.current){statusTo('Đang dựng mô hình…');post({type:'cadBuild',steps:pending.current.steps})}
           else{lock(false);statusTo('Đã khôi phục vùng vẽ')}
           break;
         }
         const next=pending.current;if(!next)return;
         pending.current=null;
         if(next.rollback){setPick(undefined);setBodies(m.bodies);lock(false);statusTo('Đã giữ nguyên dự án hiện tại');break}
         let created:ProjectEntry|undefined;
         try{
           if(next.save&&next.projectId)await library.saveSteps(next.projectId,next.steps,undefined,next.formulaItems);
           if(next.restore&&next.projectId)await library.restoreVersion(next.projectId,next.restore);
           if(next.opened)created=await library.create(next.opened.name,next.steps,true,next.opened);
         }catch{
           build(steps,'edit',false,{rollback:true});
           Alert.alert('Không thể lưu dự án','Hãy kiểm tra dung lượng. My3D đang dựng lại bản trước khi thay đổi.',[{text:'Đóng'}]);
           break;
         }
         const list:Summary[]=m.bodies;
         isolate(null);setSteps(next.steps);setEdits(next.edits);setParamDraft(null);setStepName(null);setBodies(list);setPick(undefined);setPickSet(null);setNeutral(null);setTool('');
         select(list.find(b=>!bodies.some(old=>old.bodyId===b.bodyId))?.bodyId??list.find(b=>b.bodyId===selected)?.bodyId??list.at(-1)?.bodyId??'');
         if(initial||list.some(b=>!bodies.some(old=>old.bodyId===b.bodyId)))post({type:'view',view:'iso'});
         if(tab!==4)setTab(-1);
         setMode('new');drawPath(false);
         if(tab===1&&op==='loft')setSections([]);
         init(false);

         if(next.restore||next.opened||next.switchTo){
           setRenaming(null);setQuery('');setStepSel(null);setOnlyBody(false);setItemKind('all');setGuideFocus(null);setSketchFocus(null);
           setPoints([]);setPath([[0,0]]);setRoute(null);setAlong(false);setCentreId(null);setGuideIds([]);setSections([]);setMany([]);setToolIds([]);setPickSet(null);setUntilFace(null);setGoalFace(null);
           setVarDraft(null);setParamDraft(null);setRepick(null);setRememberedPlane(null);setFirstVertex(undefined);
           setEditTool(null);setConstrainMode(false);setFreehand(false);setSuggestion(null);
           setPlanePts([]);setEditGuide(undefined);resetXform();setSketchUndo([]);setStrokeId(null);
         }
         if(next.restore){
           setItems(next.restore.items);setDraft(next.restore.sketch);
         }else if(next.opened&&created){
           const entry=created;
           setProjectId(entry.id);rename(entry.name);
           const opened=next.opened.items??emptyItems();setItems(opened);
           const sk=next.opened.sketch??emptyDraft();setDraft(sk);
         }else{
           if(next.switchTo){setProjectId(next.switchTo.id);rename(next.switchTo.name);await library.setActive(next.switchTo.id);setItems(await library.loadItems(next.switchTo.id));setDraft(await library.loadSketch(next.switchTo.id));setSketchUndo([]);setStrokeId(null)}
           if(next.formulaItems)setItems(next.formulaItems);
         }
         statusTo(next.restore?'Đã khôi phục phiên bản':'Đã lưu bản CAD trên máy');lock(false);

         if(next.opened)finishOpen(next.opened,list);
         break;
       }
       case 'cadLost':case 'error':error(m.message,true);break;
       case 'cadError':
         if(repick){endCapture();setRepick(null)}
         if(recovering.current){error(m.message,true);break}
         if(initial){
           const target=pending.current?.switchTo;
           pending.current=null;lock(false);fail(true);statusTo(m.message);
           Alert.alert('Không thể mở bản CAD',m.message,[{text:'Đóng',onPress:close},{text:'Thư viện dự án',onPress:()=>{fail(false);void showLibrary()}},{text:'Mở bản trống',onPress:async()=>{
             if(target)await library.backupRaw(target.id);
             fail(false);build([],'edit',true,target?{switchTo:target}:{});
           }}]);
         }else if(m.lost&&typeof m.stepId==='string'&&pending.current&&!pending.current.restore&&!pending.current.rollback&&!pending.current.opened&&!pending.current.switchTo){
           // Mất tham chiếu: dừng lịch sử ngay trước bước lỗi để người dùng chạm lại đúng cạnh hoặc mặt.
           const attempt=pending.current,attempted=attempt.steps,k=attempted.findIndex(x=>x.id===m.stepId),st=attempted[k];
           if(!st||k<=0){error(m.message);break}
           pending.current=null;transfer.current=null;lock(false);statusTo(m.message);fail(false);
           Alert.alert('Mất tham chiếu',m.message+' Mô hình hiện tại được giữ nguyên cho tới khi chọn lại.',[{text:'Để sau'},{text:'Chọn lại',onPress:()=>{
             setRepick({attempt,at:k,slot:m.slot??0,name:st.name});setTab(-1);setBoxMode(false);lock(true);
             startCapture(st.type==='fillet'||st.type==='chamfer'||st.type==='sweep'?'repickEdge':'repickFace');
             post({type:'cadBuild',steps:attempted.slice(0,k),previewReference:true});
           }}]);
         }else error(pending.current?.opened||pending.current?.switchTo?m.message+' Dự án đang mở vẫn được giữ nguyên.':m.message);
         break;
       case 'thumbnail':
         if(typeof m.token==='string'&&typeof m.data==='string'){
           library.saveThumbnail(m.token,m.data).then(()=>setThumbs(old=>({...old,[m.token]:m.data}))).catch(()=>{});
         }
         break;
       case 'cadResize':if(!busy)resizeTo(m.bodyId,m.key,m.value);break;
       case 'cadResizeTap':if(!busy&&Number.isFinite(m.value))setSizing({bodyId:m.bodyId,key:m.key,title:String(m.title)+' (mm)',value:m.value});break;
       case 'cadMeasured':setMeasured({items:Array.isArray(m.items)?m.items:[],message:String(m.message??''),pins:Array.isArray(m.pins)?m.pins:[]});break;
       case 'cadSectioned':setCapInfo({areas:Array.isArray(m.areas)?m.areas:[],message:m.message});break;
       case 'cadPushValue':if(Number.isFinite(m.distance))setValues(v=>({...v,push:String(m.distance)}));break;
       case 'cadGizmo':{
         const t=m.translation,r=m.rotationDeg;
         if(!Array.isArray(t)||!Array.isArray(r))break;
         const k=r.findIndex((v:number)=>v!==0);
         setValues(v=>({...v,x:String(t[0]),y:String(t[1]),z:String(t[2]),...(k>=0?{angle:String(r[k])}:{})}));
         if(k>=0)setAxis(k);
         break;
       }
       case 'cadProjected':
         if(m.error||!Array.isArray(m.points)){Alert.alert('Chiếu cạnh',m.error??'Không chiếu được cạnh.');break}
         if(m.points.length<2){Alert.alert('Chiếu cạnh','Cạnh vuông góc với mặt phẳng nên chiếu thành một điểm.');break}
         {const list=(m.points as Point[]).slice(0,256),id='p'+Date.now().toString(36);
          if(updateDraft(d=>addStroke(d,{id,kind:list.length===2?'line':'polyline',points:list}))){setStrokeId(id);setTab(1);statusTo('Đã chiếu cạnh thành nét phác thảo')}}
         break;
       case 'drawingReady':setDrawing(d=>d&&{...d,data:{views:{...d.data?.views,...m.views},refs:{...d.data?.refs,...m.refs},lost:m.lost}});lock(false);statusTo('Đã lập bản vẽ 2D');break;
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
   }catch{if(alive.current&&generation===epoch.current)error(initial||recovering.current?'Không nạp được dữ liệu CAD. Hãy kiểm tra dung lượng và phiên bản WebView.':'Không thể lưu hoặc chia sẻ tệp. Hãy kiểm tra bộ nhớ.',initial||recovering.current)}
 }
 function btn(label:string,action:()=>void,active=false,disabled=false){
   return <Pressable key={label} accessibilityRole="button" disabled={busy||lost||disabled} onPress={action} style={({pressed})=>[s.button,active&&s.active,(busy||disabled||lost)&&{opacity:.45},pressed&&{opacity:.65}]}><Text style={[s.text,active&&{color:'#fff',fontWeight:'700'}]}>{label}</Text></Pressable>
 }
 function inputs(...names:Field[]){return <View style={s.row}>{names.map(n=><View key={n} style={{flexGrow:1,minWidth:65}}>
   <Pressable onPress={()=>{if(!['angle','turn','arcAngle','scale','count'].includes(n))setPad(n)}}><Text style={s.small}>{labels[n]}</Text></Pressable>
   <TextInput accessibilityLabel={labels[n]} style={s.input} value={values[n]} keyboardType="numbers-and-punctuation" onChangeText={v=>setValues({...values,[n]:v})} selectTextOnFocus/>
 </View>)}</View>}
 const num=(k:Field)=>values[k].trim()?Number(values[k].replace(',','.')):NaN;
 const xyz:Vec3=[num('x'),num('y'),num('z')];
 const dir:Vec3=[0,0,0];dir[axis]=1;
 const base={id:'c'+Date.now(),suppressed:false,bodyIds:[selected]};
 // Biến đổi trực tiếp: các khối đích (chọn nhiều hoặc một), tâm xoay, tỷ lệ từng trục và xem trước.
 const targets=many.length?many:selected?[selected]:[];
 const pivot:Vec3=[num('cx'),num('cy'),num('cz')];
 const [axesScale,setAxesScale]=useState(false);
 const [axis2,setAxis2]=useState(1);
 const [capture,setCapture]=useState<null|'pivot'|'from'|'to'|'edge'|'mirror'|'alignFrom'|'alignTo'|'repickEdge'|'repickFace'>(null);
 // Bước mất tham chiếu đang chờ chọn lại cạnh hoặc mặt (mô hình đang dừng ngay trước bước đó).
 const [repick,setRepick]=useState<{attempt:Change;at:number;slot:number;name:string}|null>(null);
 function cancelRepair(){
   endCapture();setRepick(null);build(steps,'edit',false,{rollback:true});
 }
 // Xoay quanh cạnh và căn hai mặt: trục và hai mặt đã chạm.
 const [edgeAxis,setEdgeAxis]=useState<{origin:Vec3;direction:Vec3}|null>(null);
 const [alignFaces,setAlignFaces]=useState<{from?:AlignRef;to?:AlignRef;flip:boolean}>({flip:false});
 const [alignXf,setAlignXf]=useState<{axisRotation?:AxisRotation;translation:Vec3}|null>(null);
 const [fromPoint,setFromPoint]=useState<Vec3|null>(null);
 const axisRotation:AxisRotation|undefined=alignXf?.axisRotation??(edgeAxis&&num('eang')?{...edgeAxis,deg:num('eang')}:undefined);
 const xform:Xform={translation:xyz,rotationDeg:dir.map(v=>v*num('angle')) as Vec3,pivot,scale:axesScale?1:num('scale'),...(axesScale?{scaleAxes:[num('sx'),num('sy'),num('sz')] as Vec3}:{}),...(axisRotation?{axisRotation}:{})};
 const targetsLocked=targets.some(id=>isLocked(items,id));
 const xformValid=[...xform.translation,...xform.rotationDeg,...xform.pivot,xform.scale,...(xform.scaleAxes??[])].every(Number.isFinite)&&xform.scale>0&&(xform.scaleAxes??[1]).every(v=>v>0);
 function centerPivot(){const c=boundsCenter(bodies.filter(b=>targets.includes(b.bodyId)).map(b=>b.boundingBox as {min:Vec3;max:Vec3}));setValues(v=>({...v,cx:String(Number(c[0].toFixed(4))),cy:String(Number(c[1].toFixed(4))),cz:String(Number(c[2].toFixed(4)))}))}
 function resetXform(){setValues(v=>({...v,x:'0',y:'0',z:'0',angle:'0',scale:'1',sx:'1',sy:'1',sz:'1'}));setCapture(null);setFromPoint(null);setEdgeAxis(null);setAlignFaces({flip:false});setAlignXf(null)}
 function commitXform(copy:boolean){
   if(!xformValid||!targets.length)return Alert.alert('Giá trị biến đổi không hợp lệ.');
   if(isIdentity(xform)&&!copy)return;
   const head={id:'c'+Date.now(),name:copy?'Tạo bản sao':'Biến đổi',bodyIds:targets};
   if(xform.scaleAxes||xform.axisRotation)append({...head,type:'transformAxes',translationMm:xform.translation,rotationDeg:xform.rotationDeg,pivotMm:pivot,scaleAxes:xform.scaleAxes??[xform.scale,xform.scale,xform.scale],copy,...(xform.axisRotation?{axisRotation:xform.axisRotation}:{})});
   else append({...head,suppressed:false,type:'transform',translationMm:xform.translation,rotationDeg:xform.rotationDeg,scaleFactor:xform.scale,pivotMm:pivot,copy});
   resetXform();
 }
 const plane={origin:pivot,normal:dir,xAxis:(axis===0?[0,1,0]:[1,0,0]) as Vec3};
 // Đổi tập khối đích thì đặt tâm xoay về tâm khung bao của chúng.
 const targetKey=targets.join('|');
 useEffect(()=>{if(targets.length)centerPivot()},[targetKey,tab===3]);
 // Gửi xem trước mỗi khi giá trị đổi; rời bảng biến đổi thì trả khối về chỗ cũ.
 useEffect(()=>{post({type:'cadPreview',ids:tab===3&&xformValid&&!targetsLocked?targets:[],xform:tab===3&&xformValid&&!targetsLocked?xform:null,gizmo:tab===3&&!targetsLocked})},[tab,targetKey,JSON.stringify(xform),xformValid,bodies]);
 // Kéo mặt phẳng đang chọn bằng mũi tên theo pháp tuyến.
 const pushable=tab===2&&!isLocked(items,selected)&&!!pick?.plane&&pick.face>=0&&!!current;
 useEffect(()=>{post({type:'cadPush',bodyId:pick?.bodyId,face:pick?.face??-1,distance:num('push'),show:pushable&&Number.isFinite(num('push'))})},[pushable,pick?.bodyId,pick?.face,values.push,bodies]);
 // Mũi tên đổi kích thước của khối cơ bản đang chọn cả khối.
 const [sizing,setSizing]=useState<{bodyId:string;key:HandleKey;title:string;value:number}|null>(null);
 const sizeStep=React.useMemo(()=>selected?resizableStep(activeSteps(steps).run,selected):null,[steps,selected]);
 const sizable=!busy&&!!current&&!pick&&!many.length&&!boxMode&&!isolated&&(tab===-1||tab===2)&&!isLocked(items,selected);
 useEffect(()=>{if(busy)return;post({type:'cadResizeHandles',...(sizable&&sizeStep?{bodyId:selected,keys:freeHandles(sizeStep),shape:{kind:sizeStep.kind,width:sizeStep.width,height:sizeStep.height,depth:sizeStep.depth,position:sizeStep.position,rotationDeg:sizeStep.rotationDeg}}:{})})},[busy,sizable,sizeStep,bodies]);
 function resizeTo(bodyId:string,key:HandleKey,value:number){
   const step=resizableStep(activeSteps(steps).run,bodyId);
   if(!step)return;
   try{const next=resizeStep(step,key,value);build(steps.map(x=>x.id===step.id?next:x))}
   catch(e){Alert.alert('Kích thước',e instanceof Error?e.message:'Giá trị không hợp lệ.')}
 }
 // Chọn điểm trong vùng vẽ cho tâm xoay hoặc di chuyển điểm đến điểm: tạm lọc chọn theo điểm.
 const filterBefore=useRef<PickFilter>('all');
 function startCapture(kind:NonNullable<typeof capture>){if(!capture)filterBefore.current=pickFilter;setCapture(kind);setPickFilter(kind==='edge'||kind==='repickEdge'?'edge':kind==='mirror'||kind==='alignFrom'||kind==='alignTo'||kind==='repickFace'?'face':'vertex')}
 function endCapture(){setCapture(null);setPickFilter(filterBefore.current)}
 function captured(p:Vec3){
   const f=(n:number)=>String(Number(n.toFixed(4)));
   if(capture==='pivot')setValues(v=>({...v,cx:f(p[0]),cy:f(p[1]),cz:f(p[2])}));
   if(capture==='from'){setFromPoint(p);endCapture();setCapture('to');return}
   if(capture==='to'&&fromPoint){const t=pointToPoint(fromPoint,p);setValues(v=>({...v,x:f(t[0]),y:f(t[1]),z:f(t[2])}));setFromPoint(null)}
   endCapture();
 }
 function updateItems(next:ItemState){
   setItems(next);
   if(projectId)library.saveItems(projectId,next).catch(()=>{setItems(current=>current===next?items:current);Alert.alert('Không lưu được thiết lập vật thể')});
 }
 function itemsTask(change:(s:ItemState)=>ItemState){try{updateItems(change(items))}catch(e){Alert.alert('My3D',e instanceof Error?e.message:'')}}
 // Chạm lần một, lần hai để đo một cặp; chạm tiếp thì bắt đầu cặp mới. Chạm đôi đổi mặt vừa chạm thành cả khối.
 function probeAdd(ref:MeasureRef,whole=false){
   setProbe(p=>{
     const last=p.b??p.a;
     if(whole&&last&&last.kind!=='body'&&last.bodyId===ref.bodyId)return p.b?{a:p.a,b:ref}:{a:ref};
     if(!p.a||p.b)return {a:ref};
     return p.a.bodyId===ref.bodyId&&p.a.kind===ref.kind&&p.a.index===ref.index?p:{a:p.a,b:ref};
   });
 }
 const refLabel=(r:MeasureRef)=>KIND_LABELS[r.kind]+(r.kind==='body'?'':' '+(r.index+1))+' · '+(bodies.find(b=>b.bodyId===r.bodyId)?.name??'đã mất');
 function pinMeasure(key:string){
   const {a,b}=probe;if(!a)return;
   if((items.pins?.length??0)>=MAX_PINS){Alert.alert('Đo lường','Chỉ ghim được tối đa '+MAX_PINS+' số đo. Hãy bỏ bớt.');return}
   if(items.pins?.some(p=>p.key===key&&JSON.stringify([p.a,p.b])===JSON.stringify([a,b])))return;
   updateItems({...items,pins:[...(items.pins??[]),{id:'g'+Date.now().toString(36),key,a,...(b?{b}:{})}]});
 }
 function appendAll(list:Step[]){
   const locked=list.flatMap(step=>lockedTargets(items,step));
   if(locked.length)return Alert.alert('Vật thể đang khóa','Mở khóa trước khi xóa hoặc sửa: '+bodies.filter(b=>locked.includes(b.bodyId)).map(b=>b.name).join(', '));
   setMany([]);build(list.reduce(insertAtStop,steps));
 }
 function append(step:Step){
   const locked=lockedTargets(items,step);
   if(locked.length)return Alert.alert('Vật thể đang khóa',bodies.filter(b=>locked.includes(b.bodyId)).map(b=>b.name).join(', ')+' đang khóa. Mở khóa trong mục Vật thể để sửa, dịch hoặc xóa.');
   if(JSON.stringify(step,(_,v)=>{if(typeof v==='number'&&(!Number.isFinite(v)||Math.abs(v)>100000))return 'INVALID';return v}).includes('"INVALID"'))return Alert.alert('Hãy nhập số hợp lệ trong khoảng ±100.000.');
   build(insertAtStop(steps,step));
 }
 const kinds={box:'Khối hộp',cylinder:'Khối trụ',sphere:'Khối cầu',cone:'Khối nón',torus:'Khối xuyến'};
 const [primitive,setPrimitive]=useState<keyof typeof kinds>('box');
 const add=()=>append({...base,type:'primitive',kind:primitive,name:kinds[primitive]+' '+(steps.length+1),outputBodyId:base.id,width:num('w'),height:num(primitive==='sphere'?'w':primitive==='torus'?'tube':'h'),depth:primitive==='box'?num('d'):num('w'),position:xyz,rotationDeg:[0,0,primitive==='box'?num('angle'):0]});
 const [kind,setKind]=useState<StrokeKind>('polygon');
 // Phác thảo nhiều nét của dự án, lưu ngay khi đổi; giữ các bản trước để hoàn tác nét.
 const [draft,setDraft]=useState<SketchDraft>(emptyDraft);
 const [sketchUndo,setSketchUndo]=useState<SketchDraft[]>([]);
 const [strokeId,setStrokeId]=useState<string|null>(null);
 const stroke=draft.strokes.find(st=>st.id===strokeId);
 function updateDraft(change:(d:SketchDraft)=>SketchDraft){
   try{
     const next=change(draft);
     setSketchUndo(u=>[...u.slice(-49),draft]);setDraft(next);
     if(projectId)library.saveSketch(projectId,next).catch(()=>Alert.alert('Không lưu được phác thảo'));
     return true;
   }catch(e){Alert.alert('Phác thảo',e instanceof Error?e.message:'');return false}
 }
 function undoSketch(){
   const prev=sketchUndo.at(-1);if(!prev)return;
   setSketchUndo(sketchUndo.slice(0,-1));setDraft(prev);
   if(!prev.strokes.some(st=>st.id===strokeId))setStrokeId(null);
   if(projectId)library.saveSketch(projectId,prev).catch(()=>{});
 }
 function commitStroke(list=points,k=kind){
   const id='n'+Date.now().toString(36);
   const stroke={id,kind:k,points:list,...(k===kind&&strokeParams?{params:strokeParams}:{})};
   // Tự thêm nằm ngang hoặc thẳng đứng cho đoạn gần trục; bỏ qua gợi ý nào mâu thuẫn.
   if(updateDraft(d=>{let n=addStroke(d,stroke);if(autoAxis)for(const c of suggestAxisConstraints(stroke,'a'+id))try{n=addConstraint(n,c)}catch{}return n})){setPoints([]);setStrokeId(id)}
 }
 // Ràng buộc: chế độ chọn phần tử (điểm, đoạn, đường tròn) để áp ràng buộc.
 const [constrainMode,setConstrainMode]=useState(false);
 const [picked,setPicked]=useState<SketchElement[]>([]);
 const [autoAxis,setAutoAxis]=useState(true);
 const [dimId,setDimId]=useState<string|null>(null);
 // Ràng buộc đang chọn bằng biểu tượng và số đo đang nhập ngay trên nét.
 const [constraintSel,setConstraintSel]=useState<string|null>(null);
 const [measuring,setMeasuring]=useState<{stroke:string;key:string;title:string;value:number}|null>(null);
 const analysis=React.useMemo(()=>analyze(draft),[draft]);
 const choices=React.useMemo(()=>picked.length?applicable(draft,picked,'k'+Date.now().toString(36)):[],[draft,picked]);
 function pickElement(el:SketchElement|null){
   if(!el)return setPicked([]);
   setPicked(p=>p.some(x=>x.id===el.id)?p.filter(x=>x.id!==el.id):[...p.slice(-2),el]);
 }
 function constrain(c:Parameters<typeof addConstraint>[1]){if(updateDraft(d=>addConstraint(d,c)))setPicked([])}
 // Công cụ sửa nét chạm trên lưới: cắt đoạn thừa hoặc kéo dài.
 // Vẽ tay: nét vừa vẽ và gợi ý nhận dạng, người dùng nhận hoặc giữ nét tay.
 // Mặt phẳng phác thảo: mặt nhớ để dựng mặt giữa, các điểm nhập để dựng mặt qua ba điểm.
 const [rememberedPlane,setRememberedPlane]=useState<PlaneFrame|null>(null);
 const [planePts,setPlanePts]=useState<[number,number,number][]>([]);
 const [projectId,setProjectId]=useState<string|null>(null);
 const guides=items.constructs??[];
 const [guideFocus,setGuideFocus]=useState<string|null>(null);
 const [sketchFocus,setSketchFocus]=useState<string|null>(null);
 const [itemKind,setItemKind]=useState<'all'|'body'|'sketch'|'axis'|'plane'>('all');
 const bodiesVisible=itemKind==='all'||itemKind==='body';
 useEffect(()=>{if(tab!==1)setSketchFocus(null)},[tab]);
 useEffect(()=>{if(selected||pick)setGuideFocus(null)},[selected,pick]);
 const [firstVertex,setFirstVertex]=useState<V3>();
 const [editGuide,setEditGuide]=useState<{id:string;name:string}>();
 useEffect(()=>{setProbe({})},[projectId]);
 const measuringNow=tab===9&&!many.length;
 useEffect(()=>{post({type:'cadMeasure',a:measuringNow?probe.a:undefined,b:measuringNow?probe.b:undefined,pins:items.pins??[]})},[probe,measuringNow,items.pins,rawBodies]);
 useEffect(()=>{post({type:'cadSection',...cut})},[cut,rawBodies]);
 useEffect(()=>{post({type:'cadGuides',items:items.constructs??[],focus:guideFocus})},[items.constructs,rawBodies,guideFocus]);
 // Chụp sau khi vùng vẽ đã nhận trạng thái ẩn và hình phụ đúng dự án.
 // Bỏ qua cô lập tạm thời và hủy yêu cầu cũ khi dựng tiếp hoặc đổi dự án.
 useEffect(()=>{
   if(!projectId||busy||initial||lost||isolated)return;
   const timer=setTimeout(()=>post({type:'thumbnail',token:projectId}),160);
   return ()=>clearTimeout(timer);
 },[projectId,busy,initial,lost,isolated,rawBodies,items]);
 useEffect(()=>{setRememberedPlane(null);setFirstVertex(undefined);setPlanePts([]);setEditGuide(undefined);setEdgeAxis(null)},[projectId]);
 function makeGuide(create:()=>Parameters<typeof addConstruct>[1]){
   try{
     const next=addConstruct(guides,create(),'p'+Date.now());
     updateItems({...items,constructs:next});
     statusTo('Đã thêm '+next[next.length-1].name+' vào danh sách vật thể');
     return true;
   }catch(e){Alert.alert('Không thể dựng',e instanceof Error?e.message:'Kiểm tra lựa chọn.');return false}
 }
 function setSketchPlane(plane:PlaneFrame|undefined,open=false){
   if(updateDraft(d=>{const {plane:_cu,...rest}=d;return plane?{...rest,plane}:rest})&&open){setTab(1);setPoints([])}
 }
 const [freehand,setFreehand]=useState(false);
 const [suggestion,setSuggestion]=useState<{rec:Recognition;raw:Point[]}|null>(null);
 function acceptSuggestion(keepInk:boolean){
   const rec=keepInk&&suggestion?freehandSpline(suggestion.raw):suggestion?.rec;
   if(rec)commitStroke(rec.points,rec.kind);
   setSuggestion(null);
 }
 const [editTool,setEditTool]=useState<'trim'|'extend'|'region'|null>(null);
 // Vùng kín tìm từ mọi nét; chọn nhiều vùng để đùn hoặc quay cùng lúc.
 const regions=React.useMemo(()=>regionsOf(draft),[draft]);
 const [pickedRegions,setPickedRegions]=useState<string[]>([]);
 const chosenRegions=regions.filter(r=>pickedRegions.includes(r.key));
 const [bothSides,setBothSides]=useState(false);
 const freshId=(tag:string)=>(i:number|string)=>tag+Date.now().toString(36)+'_'+i;
 function toggleSketchTool(tool:'trim'|'extend'|'region'){
   setEditTool(editTool===tool?null:tool);
   setConstrainMode(false);setFreehand(false);setSuggestion(null);setPoints([]);setStrokeId(null);
 }
 function tapEdit(at:Point,radius:number){
   if(editTool==='region'){const r=regionAt(regions,at);if(r)setPickedRegions(k=>k.includes(r.key)?k.filter(x=>x!==r.key):[...k,r.key]);return}
   updateDraft(d=>editTool==='trim'?trimAt(d,at,radius,freshId('c')):extendAt(d,at,radius));
   setStrokeId(null);
 }
 function mirrorSelected(axis:[Point,Point]){if(stroke)updateDraft(d=>mirrorStrokes(d,[stroke.id],axis,freshId('m')))}
 function movePointConstrained(id:string,index:number,p:Point){
   updateDraft(d=>d.constraints?.length?dragPoint(d,id+':'+index,p):(d.locked?.includes(id+':'+index)?(()=>{throw Error('Điểm đang khóa. Mở khóa để chỉnh.')})():movePoint(d,id,index,p)));
 }
 const opNames={extrude:'Đùn khối',revolve:'Quay tạo khối',sweep:'Quét theo đường dẫn',loft:'Chuyển tiếp mặt cắt',helix:'Quay xoắn ốc',text:'Tạo chữ 3D'};
 const [op,setOp]=useState<keyof typeof opNames>('extrude');
 const [path,setPath]=useState<Point[]>([[0,0]]);
 // Đường dẫn cong lấy từ nét (cung hoặc đường cong trơn); along: quét theo các cạnh trong bộ chọn.
 const [route,setRoute]=useState<SweepRoute|null>(null),[along,setAlong]=useState(false),[leftHand,setLeftHand]=useState(false),[threadFlip,setThreadFlip]=useState(false);
 const [drawingPath,drawPath]=useState(false);
 const [sections,setSections]=useState<Section[]>([]);
 const [ruled,setRuled]=useState(true);
 // Dẫn hướng khi nối tầng: một nét làm đường tâm, hoặc tối đa hai nét làm đường dẫn phụ.
 const [centreId,setCentreId]=useState<string|null>(null),[guideIds,setGuideIds]=useState<string[]>([]);
 const [sym,setSym]=useState(false);
 // Kiểu kết thúc đùn: khoảng cách, hai phía khác nhau, xuyên hết, tới một mặt.
 const [extrudeEnd,setExtrudeEnd]=useState<'distance'|'two'|'through'|'until'>('distance');
 const [untilFace,setUntilFace]=useState<{bodyId:string;index:number;ref?:TopoSig;label:string}|null>(null);
 // Bộ chọn nhiều cạnh hoặc mặt trên cùng một khối cho bo, vát, khoét vỏ.
 const [pickSet,setPickSet]=useState<{bodyId:string;kind:'edge'|'face';items:{index:number;ref?:TopoSig}[]}|null>(null);
 useEffect(()=>{post({type:'cadSelect',id:selected,pick,hidden,ids:many,set:pickSet?{bodyId:pickSet.bodyId,kind:pickSet.kind,indices:pickSet.items.map(x=>x.index)}:null})},[selected,pick,bodies,hidden,many,pickSet]);
 // Bo bán kính thay đổi, mặt trung hòa của độ dốc và lỗ xuyên hết.
 const [fillet2,setFillet2]=useState(false),[holeThrough,setHoleThrough]=useState(false);
 const [neutral,setNeutral]=useState<{bodyId:string;index:number;ref?:TopoSig}|null>(null);
 // Chạm mặt phẳng thì tâm lỗ nhận đúng chỗ chạm, sau đó vẫn sửa số được.
 useEffect(()=>{
   if(!pick?.plane||!pick.at)return;
   const [u,v]=toLocal(pick.plane,pick.at).map(n=>String(Math.round(n*100)/100));
   setValues(old=>({...old,hx:u,hy:v}));
 },[pick]);
 const [chamfer2,setChamfer2]=useState(false),[outward,setOutward]=useState(false);
 const [toolIds,setToolIds]=useState<string[]>([]),[keepOrig,setKeepOrig]=useState(false);
 const [mode,setMode]=useState<'new'|'union'|'subtract'|'intersect'>('new');
 const closedKind=isClosedKind(kind);
 // Tham số của nét đang vẽ lấy từ ô nhập: số cạnh, góc quét, bề rộng rãnh.
 const strokeParams:StrokeParams|undefined=kind==='regular'?{sides:num('count')}:kind==='arcCenter'?{sweepDeg:num('arcAngle')}:kind==='slot'?{width:num('slotw')}:undefined;
 // Nét kín đang chọn được dùng làm biên dạng; nếu không, dùng hình đang vẽ.
 const outline:Outline|null=(stroke&&profileOf(stroke))||(closedKind&&isComplete(kind,points)?(()=>{try{return profileOf({id:'tam',kind,points,params:strokeParams})}catch{return null}})():closedKind&&(kind==='polygon')?{kind:'polygon',points}:null);
 const [words,setWords]=useState('My3D');
 // Mặt đích (phẳng hoặc cong) để thay mặt hoặc chia khối.
 const [goalFace,setGoalFace]=useState<{bodyId:string;index:number;ref?:TopoSig;label:string}|null>(null);
 // Các nét phác thảo dùng được làm nét chia: hình kín hoặc nét mở, trên mặt phẳng phác thảo hiện tại.
 const cutters=draft.strokes.flatMap((st,i)=>{const closed=st.construction?null:profileOf(st),r=closed?null:routeOf(st);if(!closed&&!r)return [];return [{label:(i+1)+' · '+STROKE_LABELS[st.kind],cutter:{...(closed?{outline:closed}:{path:r!.path,...(r!.curve?{curve:r!.curve}:{})}),...(draft.plane?{plane:draft.plane}:{})}}]});
 const edgeSpine=along&&pickSet?.kind==='edge'&&pickSet.items.length?pickSet:null;
 const onXZ=op==='revolve'||op==='helix';
 const activePoints=drawingPath?route?.preview??path:points;
 const pair:Point=[num('px'),num(drawingPath||onXZ?'pz':'py')];
 const full=(drawingPath&&route?0:activePoints.length)>=(drawingPath?64:maxPoints(kind));
 const canPop=activePoints.length>(drawingPath?1:0);
 const valid=React.useMemo(()=>{try{return outline?makeProfile(outline,'p'):null}catch{return null}},[JSON.stringify(outline)]);
 function addPoint(p:Point){
   if(full||busy||activePoints.some(([x,y])=>p[0]===x&&p[1]===y))return;
   if(drawingPath){if(route){setRoute(null);setPath([[0,0],p])}else setPath(prev=>[...prev,p]);return}
   setStrokeId(null);
   // Đoạn thẳng tự lưu thành một nét độc lập khi đủ hai điểm.
   if(kind==='line'&&points.length===1)return commitStroke([points[0],p],'line');
   setPoints(prev=>[...prev,p]);
 }
 function saveSection(){
   const z=draft.plane?0:num('level'),last=sections.at(-1);
   if(draft.plane&&last?.plane&&JSON.stringify(last.plane)===JSON.stringify(draft.plane))return Alert.alert('Mặt cắt','Hai mặt cắt liền nhau không được nằm trên cùng một mặt phẳng. Hãy dời hoặc nghiêng mặt phẳng phác thảo.');
   if(!Number.isFinite(z)||Math.abs(z)>100000||(!draft.plane&&last&&!last.plane&&z<=last.z))return Alert.alert('Cao độ phải lớn hơn tầng trước và trong khoảng ±100.000 mm.');
   if(!outline)return;
   setSections([...sections,{outline,z,...(draft.plane?{plane:draft.plane}:{})}]);if(!stroke)setPoints([]);
   if(!draft.plane)setValues(v=>({...v,level:String(z+20)}));
 }
 function model(){
   const args={id:base.id,name:opNames[op],mode:current?mode:'new' as const,target:current?.bodyId};
   if(op==='text')append({...args,type:op,name:'Chữ '+words.trim().slice(0,30),text:words,size:num('tsize'),value:num('h'),at:[num('px'),num('py')],z:num('level'),...(draft.plane?{plane:draft.plane}:{})});
   else if(op==='loft'){
     const rail=(id:string)=>{const st=draft.strokes.find(x=>x.id===id),r=st&&routeOf(st);return r?{path:r.path,...(r.curve?{curve:r.curve}:{})}:null};
     const centre=centreId?rail(centreId):null,guides=guideIds.flatMap(id=>rail(id)??[]);
     append({...args,type:op,sections,ruled,...(centre?{centre}:guides.length?{guides}:{})});
   }
   else if((op==='extrude'||op==='revolve')&&chosenRegions.length&&!stroke&&!points.length){
     const data=chosenRegions.slice(0,32).map(regionData);
     append({...args,type:op,kind:'polygon',points:chosenRegions[0].outer,regions:data,value:num(op==='extrude'?'h':'turn'),z:op==='extrude'?num('level'):0,symmetric:sym&&extrudeEnd==='distance',...(draft.plane?{plane:draft.plane}:{}),...(op==='extrude'?endOptions():{})});
   }
   else if(!outline)return Alert.alert('Hãy chọn hoặc vẽ một hình kín làm biên dạng.');
   else if(op==='helix')append({...args,type:op,outline,pitch:num('pitch'),turns:num('turns'),...(leftHand?{left:true}:{}),...(draft.plane?{plane:draft.plane}:{})});
   else if(op==='sweep'&&edgeSpine)append({...args,type:op,outline,path:[],edges:{bodyId:edgeSpine.bodyId,items:edgeSpine.items.map(({index,ref})=>({index,...(ref?{ref}:{})}))}});
   else if(op==='sweep'){if(draft.plane)return Alert.alert('Quét hiện chỉ dùng mặt phẳng mặc định. Hãy chọn lại mặt phẳng XY.');append({...args,type:op,outline,path:route?.path??path,...(route?.curve?{curve:route.curve}:{})})}
   else append({...args,type:op,kind:outline.kind,points:outline.points,value:num(op==='extrude'?'h':'turn'),z:op==='extrude'?num('level'):0,symmetric:sym&&extrudeEnd==='distance',...(draft.plane?{plane:draft.plane}:{}),...(op==='extrude'?endOptions():{})});
 }
 function endOptions(){
   const taper=num('taper')&&!sym?{taper:num('taper')}:{};
   if(extrudeEnd==='distance')return taper;
   if(extrudeEnd==='two')return {second:Math.max(0,num('h2'))};
   if(extrudeEnd==='through')return {through:true};
   if(extrudeEnd==='until'&&untilFace)return {...taper,until:{bodyId:untilFace.bodyId,index:untilFace.index,...(untilFace.ref?{ref:untilFace.ref}:{})}};
   return {};
 }
 // id: mở trang dành riêng cho một khối, thêm trang mới khi chưa có.
 function projectDrawing(id?:string){
   let doc=items.drawing??newDrawing(projectName,id),page=id?doc.sheets.findIndex(s=>s.body===id):0;
   if(page<0){
     if(doc.sheets.length>=MAX_SHEETS){Alert.alert('Bản vẽ','Đã đủ '+MAX_SHEETS+' trang.');return}
     page=doc.sheets.length;doc={...doc,sheets:[...doc.sheets,newSheet('t'+Date.now().toString(36),bodies.find(b=>b.bodyId===id)?.name??'Trang '+(page+1),id)]};
   }
   setDrawing({doc,page});lock(true);statusTo('Đang tính nét thấy và nét khuất…');post({type:'cadDrawing',sources:sourcesOf(doc),refs:refsOf(doc)});
 }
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

 // Xuất toàn bộ lịch sử CAD (kể cả dữ liệu nhập) thành tệp .my3d dựng lại được ngoại tuyến.
 async function saveCadFile(){
   try{
     if(!await Sharing.isAvailableAsync())return Alert.alert('Chưa thể chia sẻ','Thiết bị không hỗ trợ bảng chia sẻ tệp.');
     const text=serializeCadDocument({name:projectName,unit:'mm',steps,bodies,items,sketch:draft});
     const safe=projectName.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').replace(/[^A-Za-z0-9-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40)||'Thiet-ke';
     const file=new File(Paths.cache,'My3D-'+safe+'-'+Date.now()+'.my3d');
     file.write(text);
     await Sharing.shareAsync(file.uri,{mimeType:'application/json',dialogTitle:'Lưu tệp My3D đầy đủ CAD'});
     statusTo('Đã tạo tệp My3D gồm '+steps.length+' bước');
   }catch(e){Alert.alert('Không lưu được tệp',e instanceof Error&&e.message?e.message:'Hãy kiểm tra dung lượng lưu trữ và thử lại.')}
 }
 // Kiểm tra toàn bộ tệp trước khi dựng. Bản đang mở chỉ bị thay sau khi dựng thành công.
 async function openCadFile(){
   try{
     const result=await DocumentPicker.getDocumentAsync({type:'*/*',copyToCacheDirectory:false,multiple:false});
     if(result.canceled)return;
     const file=new File(result.assets[0].uri);
     if(!Number.isFinite(file.size)||file.size<=0||file.size>MAX_CAD_FILE_BYTES)return Alert.alert('Không mở được tệp','Tệp rỗng hoặc vượt giới hạn 32 MB.');
     const opened=parseMy3dFile(await file.text(),file.size);
     if(!opened.ok)return Alert.alert('Không mở được tệp',opened.error+' Bản CAD đang mở vẫn được giữ nguyên.');
     const doc=opened.document;
     Alert.alert('Mở “'+doc.name+'”?',(opened.kind==='basic'?'Tệp cơ bản sẽ được chuyển thành ':'')+doc.steps.length+' bước CAD trong một dự án mới. Dự án hiện tại giữ nguyên.',[{text:'Hủy'},{text:'Mở thành dự án mới',onPress:()=>{
       setLibrary(undefined);build(doc.steps,'edit',false,{opened:{name:doc.name,kind:opened.kind,expected:doc.bodies,items:doc.items,sketch:doc.sketch}});
     }}]);
   }catch{Alert.alert('Không mở được tệp','Không đọc được tệp đã chọn. Bản CAD đang mở vẫn được giữ nguyên.')}
 }
 function finishOpen(opened:Opened,list:Summary[]){
   const issues=opened.expected?compareBodies(opened.expected,list):[];
   statusTo('Đã mở '+opened.name);
   Alert.alert(issues.length?'Đã mở, có khác biệt':'Đã mở tệp',issues.length?issues.slice(0,4).join('\n'):opened.expected?'Dựng lại khớp '+list.length+' khối với bản đã lưu.':'Đã dựng '+list.length+' khối.');
 }
 // Thư viện dự án: mỗi thao tác đọc lại danh sách để hiển thị đúng trạng thái đã lưu.

 const [libraryEntries,setLibrary]=useState<ProjectEntry[]>();
 const [trashEntries,setTrash]=useState<ProjectEntry[]>([]);
 const [folders,setFolders]=useState<FolderEntry[]>([]);
 const [thumbs,setThumbs]=useState<Record<string,string>>({});
 async function refreshLibrary(){
   const [list,trash,dirs]=await Promise.all([library.list(),library.listTrash(),library.folders()]);
   setTrash(trash);setFolders(dirs);setThumbs(await library.thumbnails([...list,...trash].map(p=>p.id)));setLibrary(list);
 }
 async function showLibrary(){try{await refreshLibrary()}catch{Alert.alert('Không đọc được thư viện dự án')}}
 async function libraryTask(task:()=>Promise<unknown>){
   try{await task();await refreshLibrary()}
   catch(e){Alert.alert('My3D',e instanceof Error&&e.message?e.message:'Không thực hiện được thao tác.')}
 }
 async function openProject(id:string){
   if(id===projectId)return setLibrary(undefined);
   try{
     const entry=await library.get(id);if(!entry)throw Error('Không tìm thấy dự án.');
     const list=await library.loadSteps(id);
     setLibrary(undefined);setTab(-1);build(list,'edit',false,{switchTo:entry});
   }catch(e){Alert.alert('Không mở được dự án',(e instanceof Error?e.message:'')+' Dự án đang mở vẫn được giữ nguyên.')}
 }
 // Phiên bản: tự tạo khi lưu cách nhau từ 10 phút, hoặc lưu ngay theo yêu cầu.
 const [versions,setVersions]=useState<VersionEntry[]>([]);
 useEffect(()=>{if(tab===6&&projectId)library.listVersions(projectId).then(setVersions).catch(()=>setVersions([]))},[tab,projectId,steps]);
 async function saveVersion(){
   if(!projectId)return;
   try{await library.snapshot(projectId,'Lưu thủ công');setVersions(await library.listVersions(projectId));statusTo('Đã lưu phiên bản')}
   catch(e){Alert.alert('Không lưu được phiên bản',e instanceof Error?e.message:'')}
 }
 function restoreVersion(v:VersionEntry){
   const id=projectId;if(!id)return;
   const note=v.full?'Khôi phục cả vật thể, biến, hình phụ và phác thảo.':'Bản cũ chỉ có các bước CAD. Các thiết lập vật thể, biến, hình phụ và phác thảo sẽ được đặt lại.';
   Alert.alert('Khôi phục phiên bản?',note+' My3D giữ bản hiện tại để bạn có thể quay lại.',[{text:'Hủy'},{text:'Khôi phục',onPress:async()=>{
     lock(true);
     try{
       const data=await library.readVersion(id,v.id);
       build(data.steps,'edit',false,{restore:data});
     }catch(e){lock(false);Alert.alert('Không khôi phục được phiên bản',(e instanceof Error?e.message:'')+' Dự án đang mở vẫn được giữ nguyên.',[{text:'Đóng'}])}
   }}]);
 }
 async function newProject(steps:Step[]=[]){
   try{
     const entry=await library.create('Dự án mới '+((await library.list()).length+1),steps,false);
     setLibrary(undefined);setTab(-1);build(steps,'edit',false,{switchTo:entry});
   }catch(e){Alert.alert('Không tạo được dự án',e instanceof Error?e.message:'')}
 }

 const [query,setQuery]=useState('');
 const filtered=React.useMemo(()=>filterBodies(rawBodies,items,query).map(b=>({...b,name:displayName(items,b)})),[rawBodies,items,query]);
 const search=normalizeSearch(query);
 const visibleGuides=guides.filter(g=>(itemKind==='all'||itemKind===g.kind)&&normalizeSearch(g.name).includes(search));
 const visibleStrokes=draft.strokes.map((st,i)=>({st,label:(i+1)+' · '+STROKE_LABELS[st.kind]+(st.construction?' (dựng phụ)':'')}))
   .filter(row=>(itemKind==='all'||itemKind==='sketch')&&normalizeSearch(row.label).includes(search));
 const matchCount=(bodiesVisible?filtered.length:0)+visibleGuides.length+visibleStrokes.length;
 function locateGuide(id:string){
   const next=hideGuide(guides,id,false);
   if(guides.find(g=>g.id===id)?.hidden)updateItems({...items,constructs:next});
   setPick(undefined);select('');setMany([]);setGuideFocus(id);setTab(-1);
   post({type:'cadGuides',items:next,focus:id});
   post({type:'view',view:'iso',guide:id});
 }
 const [renaming,setRenaming]=useState<string|null>(null);
 const [nameDraft,setNameDraft]=useState('');
 const [grid,toggleGrid]=useState(true);
 const [sketchPanel,showSketchPanel]=useState(true);
 const [projectName,rename]=useState('Thiết kế của tôi');

 const sketch=tab===1;
 const compact=width<780;
 const panel=tab>=0&&(!sketch||sketchPanel);
 function open(n:number){
   if(n===1)showSketchPanel(true);
   setTab(tab===n?-1:n);
 }
 useEffect(()=>{
   const sub=BackHandler.addEventListener('hardwareBackPress',()=>{
     if(repick){if(!busy)cancelRepair();return true}
     if(menu){setMenu(null);return true}
     if(bare){setBare(false);return true}
     if(tab>=0){setTab(-1);return true}
     if(selected){select('');setPick(undefined);return true}
     return false;
   });
   return ()=>sub.remove();
 },[tab,selected,menu,bare,repick,busy]);
 function action(icon:IconName,label:string,run:()=>void,active=false,disabled=false,caption=false){
   return <Pressable key={icon} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected:active,disabled}} disabled={disabled}
     onPress={run} style={({pressed})=>[s.action,caption&&s.caption,active&&s.chosen,pressed&&s.pressed,disabled&&{opacity:.3}]}>
     <Icon name={icon} color={active?blue:pal.icon} size={caption?25:22}/>
     {caption&&<Text style={[s.captionText,active&&{color:blue}]}>{label}</Text>}
   </Pressable>
 }
 const view=(view:string)=>{post({type:'view',view});setTab(-1)};
 // Phóng vừa riêng các vật đang chọn (nhiều khối, hoặc khối đang chọn), giữ hướng nhìn.
 const focusIds=many.length?many:selected?[selected]:[];
 const fitSelected=()=>post({type:'view',view:'keep',ids:focusIds});
 const saveView=()=>{viewToken.current='t'+Date.now();post({type:'cameraGet',token:viewToken.current})};
 function removeBodies(ids:string[]){
   const free=ids.filter(id=>bodies.some(b=>b.bodyId===id));
   if(!free.length)return;
   appendAll(free.map((id,i)=>({id:'d'+Date.now()+'-'+i,type:'delete' as const,bodyId:id,name:'Xóa '+(bodies.find(b=>b.bodyId===id)?.name??'khối')})));
   setMany([]);
 }
 function runShortcut(a:Shortcut){
   if(busy||lost||libraryEntries!==undefined)return;
   if(repick){if(a==='cancel')cancelRepair();return}
   if(a==='undo'){if(edits.past.length&&!sketch)undo();return}
   if(a==='redo'){if(edits.future.length&&!sketch)redo();return}
   if(a==='toggleUi'){setBare(b=>!b);return}
   if(a==='fitAll'){post({type:'view',view:'keep'});return}
   if(a==='fit'){fitSelected();return}
   if(a==='delete'){if(!sketch&&tab!==3)removeBodies(focusIds);return}
   // Esc: hủy chọn điểm, đóng bảng, bỏ chọn nhiều, rồi bỏ chọn.
   if(menu){setMenu(null);return}
   if(capture){endCapture();return}
   if(bare){setBare(false);return}
   if(tab>=0){if(tab===3)resetXform();setTab(-1);return}
   if(many.length){setMany([]);return}
   if(selected){select('');setPick(undefined)}
 }
 // Hoàn tác theo thay đổi đã lưu thành công, kể cả khi sửa bước nằm giữa lịch sử.
 function replayEdit(direction:'undo'|'redo'){
   const state=(direction==='undo'?edits.past:edits.future).at(-1);
   if(!state||busy||lost)return;
   const formulaItems=state.variables===items.variables?undefined:{...items,variables:state.variables};
   build(state.steps,direction,true,{formulaItems});
 }
 const undo=()=>replayEdit('undo'),redo=()=>replayEdit('redo');
 // Lịch sử: bước đang chọn để sửa, giá trị đang nhập, lọc theo vật thể.
 const [stepSel,setStepSel]=useState<string|null>(null);
 const [paramDraft,setParamDraft]=useState<Record<string,string>|null>(null);
 const [stepName,setStepName]=useState<string|null>(null);
 const [onlyBody,setOnlyBody]=useState(false);
 const history=React.useMemo(()=>activeSteps(steps),[steps]);
 // Biến dùng chung: tính theo thứ tự phụ thuộc; đổi biến thì tính lại mọi công thức và dựng lại.
 const variables=items.variables??[];
 const varResult=React.useMemo(()=>evaluateVariables(variables),[items.variables]);
 const formulaErrors=React.useMemo(()=>applyFormulas(steps,varResult.values).errors,[steps,varResult]);
 const [varDraft,setVarDraft]=useState<{name:string;expr:string;editing?:string}|null>(null);
 function changeVariables(next:Variable[]){
   const r=evaluateVariables(next);
   const bad=Object.entries(r.errors).find(([n])=>!evaluateVariables(variables).errors[n]);
   if(bad)return Alert.alert('Biến '+bad[0],bad[1]);
   const applied=applyFormulas(steps,r.values);
   const failed=Object.entries(applied.errors)[0];
   if(failed)return Alert.alert('Công thức không tính được',(steps.find(x=>x.id===failed[0])?.name??'')+': '+failed[1]);
   const formulaItems={...items,variables:next.length?next:undefined};
   build(applied.steps,'edit',true,{formulaItems});

   setVarDraft(null);
 }
 function historyTask(change:()=>Step[]){try{build(change())}catch(e){Alert.alert('Lịch sử',e instanceof Error?e.message:'')}}
 const tools:[IconName,number][]=[['sketch',1],['add',0],['move',3],['edit',2]];
 const panelWidth=Math.min(316,width-(sketch?24:104));
 // Người thuận tay trái: thanh công cụ chính sang phải, bảng phụ sang trái.
 const side=sides(prefs),flipped=prefs.handed==='left';
 const right=(tab===4||tab===7||tab===8||sketch)!==flipped;
 useEffect(()=>{post({type:'inputPrefs',penOnly:prefs.penOnly})},[prefs.penOnly]);
 useEffect(()=>{post({type:'theme',scene:pal.scene,gridMajor:pal.gridMajor,gridMinor:pal.gridMinor})},[prefs.theme]);
 useEffect(()=>{post({type:'cadLabels',enabled:prefs.dims,unit:prefs.unit})},[prefs.dims,prefs.unit]);
 return <InkContext.Provider value={pal.icon}><View style={{flex:1,backgroundColor:pal.canvas}}>
 <WebView<object> key={generation} ref={web} source={source} originWhitelist={['about:blank']} onShouldStartLoadWithRequest={r=>r.url==='about:blank'} javaScriptEnabled scrollEnabled={false} style={{backgroundColor:pal.canvas}} onMessage={message} onRenderProcessGone={restartViewport}/>
 {sketch&&<SketchPad focusId={sketchFocus} points={activePoints} kind={kind} params={strokeParams} path={drawingPath} add={addPoint} draft={draft} selected={strokeId}
   onSelect={id=>{setStrokeId(id);const st=draft.strokes.find(x=>x.id===id);if(st?.kind==='arcCenter')setValues(v=>({...v,arcAngle:String(st.params?.sweepDeg??90)}));if(st?.kind==='line')setValues(v=>({...v,len:String(Number(strokeLength(st).toFixed(4)))}))}}
   onMove={movePointConstrained} constrain={!drawingPath&&constrainMode?{picked,onPick:pickElement}:undefined}
   labels={{constraintId:constraintSel,onConstraint:setConstraintSel,
     onMeasure:key=>{const m=strokeId?measureOf(draft,strokeId,key):undefined;if(m&&strokeId)setMeasuring({stroke:strokeId,key,title:m.title,value:m.value})},
     onRemove:id=>{if(updateDraft(d=>removeConstraint(d,id)))setConstraintSel(null)},
     onValue:(id,v)=>updateDraft(d=>setDimension(d,id,v))}}
   onFreehand={freehand&&!drawingPath?raw=>{const rec=recognize(raw);if(rec)setSuggestion({rec,raw})}:undefined}
   highlight={editTool==='region'||chosenRegions.length?chosenRegions.flatMap(r=>[r.outer,...(r.holes??[])]):undefined}
   tapTool={!drawingPath&&editTool?{hint:editTool==='region'?'Chạm vào vùng kín để chọn hoặc bỏ chọn':editTool==='trim'?'Chạm phần nét cần cắt bỏ giữa hai giao điểm':'Chạm gần đầu đoạn cần kéo dài tới nét phía trước',onTap:tapEdit}:undefined}/>}
 {bare&&<Pressable accessibilityRole="button" accessibilityLabel="Hiện giao diện" onPress={()=>setBare(false)} style={[s.float,s.horizontal,{position:'absolute',top:14,[side.extra]:14,paddingHorizontal:12,paddingVertical:8,opacity:.82}]}>
   <Icon name="fit" size={18} color={blue}/><Text style={[s.text,{marginLeft:6}]}>Hiện giao diện</Text></Pressable>}
 {repick&&<View style={[s.float,s.horizontal,{position:'absolute',top:70,alignSelf:'center',gap:6,padding:6,maxWidth:width-40}]}>
   <Text style={[s.text,{paddingHorizontal:6,flexShrink:1}]}>{'Chọn lại '+(capture==='repickFace'?'mặt':'cạnh')+' thứ '+(repick.slot+1)+' cho bước “'+repick.name+'”.'}</Text>
   {btn('Hủy',cancelRepair)}
 </View>}
 {!bare&&!repick&&<>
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
     {action('undo','Hoàn tác',undo,false,busy||lost||!edits.past.length)}
     {action('redo','Làm lại',redo,false,busy||lost||!edits.future.length)}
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
 {(boxMode||many.length>0)&&<View style={[s.float,s.horizontal,{position:'absolute',top:70,alignSelf:'center',gap:6,padding:6,flexWrap:'wrap',maxWidth:width-40}]}>
   <Text style={[s.text,{paddingHorizontal:6}]}>{many.length?many.length+' khối đang chọn':'Kéo trên vùng vẽ để chọn khối'}</Text>
   {many.length>0&&<>
   {btn('Ẩn',()=>itemsTask(st=>many.reduce((x,id)=>setBodyHidden(x,id,true),st)))}
   {btn('Khóa',()=>itemsTask(st=>many.reduce((x,id)=>setBodyLocked(x,id,true),st)))}
   {btn('Mở khóa',()=>itemsTask(st=>many.reduce((x,id)=>setBodyLocked(x,id,false),st)))}
   {btn('Xóa',()=>Alert.alert('Xóa '+many.length+' khối?','Có thể hoàn tác.',[{text:'Hủy'},{text:'Xóa',onPress:()=>appendAll(many.map((id,i)=>({id:'d'+Date.now()+'-'+i,type:'delete' as const,bodyId:id,name:'Xóa '+(bodies.find(b=>b.bodyId===id)?.name??'khối')})))}]))}
   {btn('Bỏ chọn',()=>setMany([]))}
   </>}
   {btn(boxMode?'Xong':'Chọn vùng',()=>setBoxMode(!boxMode),boxMode)}
 </View>}

 {cut.enabled&&<View style={{position:'absolute',top:many.length||boxMode?128:70,alignSelf:'center'}}>{btn('Tắt mặt cắt '+['X','Y','Z'][cut.axis],()=>setCut({...cut,enabled:false}),true)}</View>}
 <View pointerEvents="box-none" style={{position:'absolute',[side.tools]:12,top:74,bottom:80,justifyContent:'center'}}>
   <View style={[s.float,{maxHeight:'100%',padding:4}]}>
     <ScrollView showsVerticalScrollIndicator={false} style={{flexGrow:0}}>
     {tools.map(([icon,n])=>action(icon,tabs[n],()=>open(n),tab===n,false,true))}
     </ScrollView>
   </View>
 </View>
 <View style={[s.float,s.horizontal,{position:'absolute',bottom:14,[side.tools]:12}]}>
   {action('items','Vật thể',()=>open(5),tab===5)}
   {action('ruler','Đo lường',()=>open(9),tab===9)}
 </View>
 <View style={[s.float,s.horizontal,{position:'absolute',bottom:14,[side.extra]:12}]}>
   {action('fit','Góc nhìn',()=>open(8),tab===8)}
   <Pressable accessibilityLabel="Bật hoặc tắt lưới" onPress={()=>{post({type:'grid',visible:!grid});toggleGrid(!grid)}} style={s.project}>
     <Icon name="grid" size={20} color={grid?blue:pal.iconOff}/><Text style={s.text}>mm</Text>
   </Pressable>
 </View>
 </>}
 {sketch&&!sketchPanel&&<View style={{position:'absolute',top:76,right:14}}>{btn('Thông số',()=>showSketchPanel(true),true)}</View>}
 {(busy||lost||current||(!bodies.length&&tab<0))&&!sketch&&width>515&&
   <View pointerEvents="none" style={[s.float,s.info,{maxWidth:width-292}]}>
     {busy||lost?<Text style={s.text}>{status}{initial&&progress?' '+progress+'%':''}</Text>:
       current?<Text numberOfLines={1} style={s.text}>{current.name}    ·    {volumeText(current.volumeMm3,prefs.unit)}    ·    {areaText(current.surfaceAreaMm2,prefs.unit)}</Text>:
       <Text style={s.small}>Chọn Phác thảo hoặc Thêm để bắt đầu</Text>}
   </View>}
 </>}
 {menu&&<Modal transparent animationType="fade" onRequestClose={()=>setMenu(null)}>
   <Pressable accessibilityLabel="Đóng trình đơn" style={{flex:1}} onPress={()=>setMenu(null)}>
     <View style={[s.float,{position:'absolute',padding:6,width:236,left:Math.max(8,Math.min(menu.x,width-244)),top:Math.max(8,Math.min(menu.y,height-360))}]}>
       {(()=>{
         const id=menu.id,body=id?bodies.find(b=>b.bodyId===id):undefined,locked=id?isLocked(items,id):false,plane=menu.pick?.plane;
         const run=(f:()=>void)=>()=>{setMenu(null);f()};
         const entries:[string,()=>void,boolean?][]=body?[
           ['Chọn cả khối',()=>{select(body.bodyId);setPick(undefined);setTab(-1)}],
           ['Phóng vừa vật này',()=>post({type:'view',view:'keep',ids:[body.bodyId]})],
           ...(plane&&menu.pick?[['Phác thảo trên mặt này',()=>setSketchPlane(plane,true)],['Kéo mặt này',()=>{select(body.bodyId);setPick(menu.pick);setTab(2)}]] as [string,()=>void][]:[]),
           ['Dịch, xoay, tỷ lệ',()=>{select(body.bodyId);setPick(undefined);setTab(3)},locked],
           ['Ẩn',()=>itemsTask(st=>setBodyHidden(st,body.bodyId,true))],
           [locked?'Mở khóa':'Khóa',()=>itemsTask(st=>setBodyLocked(st,body.bodyId,!locked))],
           ['Xóa',()=>removeBodies([body.bodyId]),locked],
         ]:[
           ['Phóng vừa tất cả',()=>post({type:'view',view:'keep'}),!bodies.length],
           ['Lưu góc nhìn này',saveView],
           ['Hiện mọi khối',()=>itemsTask(st=>hidden.reduce((x,h)=>showBody(x,h),st)),!hidden.length],
           ['Ẩn giao diện',()=>setBare(true)],
         ];
         return <>
           {body&&<Text numberOfLines={1} style={[s.title,{paddingHorizontal:8,paddingVertical:4}]}>{body.name}</Text>}
           {entries.map(([label,f,off])=><Pressable key={label} accessibilityRole="menuitem" accessibilityState={{disabled:!!off}} disabled={!!off} onPress={run(f)} style={({pressed})=>[{paddingHorizontal:10,paddingVertical:10,borderRadius:8},pressed&&s.pressed,off&&{opacity:.35}]}>
             <Text style={[s.text,label==='Xóa'&&{color:pal.danger}]}>{label}</Text></Pressable>)}
           <Pressable accessibilityRole="menuitem" onPress={()=>setMenu(null)} style={{paddingHorizontal:10,paddingVertical:10}}><Text style={s.small}>Hủy</Text></Pressable>
         </>;
       })()}
     </View>
   </Pressable>
 </Modal>}
 {panel&&!bare&&<View key={tab} style={[s.float,s.panel,{width:panelWidth,maxHeight:Math.max(140,height-210)},{[right?'right':'left']:(right===flipped)&&tab!==6&&!sketch?93:12},tab===5||tab===9||tab===8?{bottom:74}:{top:74}]}>
   <View style={s.panelHeader}>
     <Text style={s.title}>{tabs[tab]}</Text>
     {action('close',sketch?'Ẩn thông số':'Đóng',()=>sketch?showSketchPanel(false):setTab(-1))}
   </View>
   <ScrollView keyboardShouldPersistTaps="handled" style={{flexGrow:0}} contentContainerStyle={{padding:14,gap:12}}>
 {tab===0&&<>
 <View style={s.row}>{(Object.keys(kinds) as (keyof typeof kinds)[]).map(k=>btn(kinds[k],()=>setPrimitive(k),primitive===k))}</View>
 {primitive==='sphere'?inputs('w'):primitive==='box'?inputs('w','d','h'):primitive==='torus'?inputs('w','tube'):inputs('w','h')}
 {inputs('x','y','z')}{primitive==='box'&&inputs('angle')}
 <Text style={s.small}>Tâm đáy tại X, Y, Z. {primitive==='torus'?'Đường kính ngoài phải lớn hơn hai lần đường kính ống.':'Chạm tên kích thước để mở máy tính.'}</Text>
 {btn('Tạo '+kinds[primitive].toLowerCase(),add,true)}
 </>}
 {tab===1&&<>
 <View style={s.row}>{(['extrude','revolve','sweep','loft','helix','text'] as const).map((v,i)=>btn(['Đùn','Quay','Quét','Nối tầng','Xoắn ốc','Chữ 3D'][i],()=>{setOp(v);drawPath(false)},op===v))}</View>
 {op==='sweep'&&<View style={s.row}>{btn('1. Mặt cắt',()=>drawPath(false),!drawingPath)}{btn('2. Đường dẫn',()=>drawPath(true),drawingPath,!valid||along)}{btn('Theo cạnh đã chọn'+(pickSet?.kind==='edge'?' ('+pickSet.items.length+')':''),()=>{setAlong(!along);drawPath(false)},along,!along&&pickSet?.kind!=='edge')}</View>}
 {op==='sweep'&&<Text style={s.small}>{edgeSpine?'Mặt cắt được đặt vuông góc tại đầu chuỗi '+edgeSpine.items.length+' cạnh; gốc phác thảo nằm đúng trên cạnh.':along?'Bộ chọn cạnh đang trống. Hãy chọn lại các cạnh nối tiếp nhau.':'Để quét theo cạnh vật thể: chạm cạnh, bấm thêm vào bộ chọn hoặc chọn chuỗi cạnh, rồi quay lại đây.'}</Text>}
 {!drawingPath&&<View style={s.row}>{(['line','polyline','arc3','arcCenter','spline','bezier','polygon','rectangle','rectCenter','rect3','regular','circle','ellipse','slot'] as const).map(k=><View key={k}>{btn(STROKE_LABELS[k],()=>{setEditTool(null);setFreehand(false);setConstrainMode(false);if(kind!==k){setKind(k);setPoints([])}},kind===k)}</View>)}</View>}
 <Text style={s.small}>{drawingPath?'Vẽ đường gấp khúc XZ từ gốc. Mặt cắt vuông góc đoạn đầu, nên đặt tâm tại (0, 0).':kind==='line'?'Chọn hai điểm. Đoạn thẳng được lưu ngay thành một nét.':kind==='polyline'?'Chọn các điểm rồi Lưu nét để kết thúc, không nối hai đầu.':kind==='circle'?'Chọn tâm và một điểm trên đường tròn.':kind==='ellipse'?'Chọn tâm và góc khung bao elip.':kind==='rectangle'?'Chọn hai góc đối diện.':kind==='spline'?'Chọn từ 2 đến 64 điểm đường cong đi qua rồi Lưu nét.':kind==='bezier'?'Chọn điểm đầu, hai tay nắm và điểm cuối. Kéo tay nắm để đổi độ cong.':'Chọn tối thiểu ba đỉnh trên lưới.'}</Text>
 {drawingPath&&draft.strokes.map((st,i)=>{
   const r=routeOf(st);
   if(!r)return null;
   return <View key={st.id}>{btn('Dùng nét '+(i+1)+' · '+STROKE_LABELS[st.kind]+' làm đường dẫn',()=>{setRoute(r);setPath(r.path)},route?.path===r.path)}</View>;
 })}
 {drawingPath||onXZ?inputs('px','pz'):inputs('px','py')}
 <View style={s.row}>
 {btn('Thêm điểm',()=>addPoint(pair),false,!pair.every(Number.isFinite)||full)}
 {btn('Bỏ điểm',()=>drawingPath?route?(setRoute(null),setPath([[0,0]])):setPath(path.slice(0,-1)):setPoints(points.slice(0,-1)),false,!canPop)}
 {btn('Xóa nét',()=>drawingPath?(setRoute(null),setPath([[0,0]])):setPoints([]),false,!canPop)}
 </View>
 {!!activePoints.length&&<Text style={s.small}>{activePoints.slice(-5).map(p=>'('+p.map(fmt).join(', ')+')').join(' → ')}</Text>}
 {!drawingPath&&kind==='regular'&&inputs('count')}
 {!drawingPath&&kind==='arcCenter'&&<>{inputs('arcRadius','arcAngle')}
 <Text style={s.small}>Nhập tọa độ tâm ở trên hoặc chạm một điểm làm tâm. Cung theo bán kính bắt đầu về phía X dương.</Text>
 {btn('Tạo cung theo bán kính',()=>{
   try{commitStroke(arcByRadius(points[0]??pair,num('arcRadius')),'arcCenter')}
   catch(e){Alert.alert('Cung theo tâm',e instanceof Error?e.message:'Bán kính không hợp lệ.')}
 },false,points.length>1)}
 <Text style={s.small}>Góc dương quay ngược chiều kim đồng hồ, góc âm quay theo chiều kim đồng hồ.</Text></>}
 {!drawingPath&&kind==='slot'&&inputs('slotw')}
 {!drawingPath&&kind!=='line'&&!freehand&&btn('Lưu nét vào phác thảo',()=>commitStroke(),false,!isComplete(kind,points))}
 {!drawingPath&&btn(freehand?'Đang vẽ tay':'Vẽ tay và nhận dạng',()=>{setFreehand(!freehand);setSuggestion(null);setEditTool(null);setConstrainMode(false);setPoints([])},freehand)}
 {suggestion&&<><Text style={s.text}>Nhận dạng: {suggestion.rec.label}</Text>
 <View style={s.row}>{btn('Nhận gợi ý',()=>acceptSuggestion(false),true)}{suggestion.rec.kind!=='spline'&&btn('Giữ nét tay',()=>acceptSuggestion(true))}{btn('Bỏ',()=>setSuggestion(null))}</View></>}
 {!drawingPath&&<>
 <Text style={s.title}>Các nét đã lưu ({draft.strokes.length})</Text>
 {!draft.strokes.length&&<Text style={s.small}>Nét đã lưu được giữ khi đóng ứng dụng và sửa được từng nét.</Text>}
 {draft.strokes.map((st,i)=><View key={st.id}>{btn((i+1)+'. '+STROKE_LABELS[st.kind]+(st.construction?' (dựng phụ)':'')+' • '+fmt(strokeLength(st))+' mm',()=>{setStrokeId(st.id===strokeId?null:st.id);setPoints([]);if(st.kind==='arcCenter')setValues(v=>({...v,arcAngle:String(st.params?.sweepDeg??90)}));if(st.kind==='line')setValues(v=>({...v,len:String(Number(strokeLength(st).toFixed(4)))}))},st.id===strokeId)}</View>)}
 {stroke&&<>
 <View style={s.row}>{btn(stroke.construction?'Bỏ dựng phụ':'Đặt làm dựng phụ',()=>updateDraft(d=>toggleConstruction(d,stroke.id)))}{btn('Xóa nét',()=>{updateDraft(d=>removeStroke(d,stroke.id));setStrokeId(null)})}</View>
 {stroke.kind==='regular'&&<>{inputs('count')}{btn('Đổi số cạnh',()=>updateDraft(d=>setRegularSides(d,stroke.id,num('count'))))}</>}
 {stroke.kind==='arcCenter'&&<>{inputs('arcAngle')}{btn('Đổi góc quét',()=>updateDraft(d=>settle(setArcSweep(d,stroke.id,num('arcAngle')))))}</>}
 {stroke.kind==='slot'&&<>{inputs('slotw','len')}{btn('Đổi bề rộng và chiều dài',()=>updateDraft(d=>setSlot(d,stroke.id,num('slotw'),num('len'))))}</>}
 {stroke.kind==='line'&&<>{inputs('len')}{btn('Đổi chiều dài',()=>updateDraft(d=>settle(setLineLength(d,stroke.id,num('len')))),false,!Number.isFinite(num('len')))}</>}
 <Text style={s.title}>Sửa nét</Text>
 {inputs('gap')}
 <View style={s.row}>{btn('Tạo đường song song',()=>updateDraft(d=>offsetStroke(d,stroke.id,num('gap'),bothSides,freshId('o'))),false,!Number.isFinite(num('gap')))}{btn('Hai phía',()=>setBothSides(!bothSides),bothSides)}</View>
 <View style={s.row}>{btn('Đối xứng qua trục X',()=>mirrorSelected([[0,0],[1,0]]))}{btn('Đối xứng qua trục Y',()=>mirrorSelected([[0,0],[0,1]]))}
 {draft.strokes.filter(x=>x.kind==='line'&&x.id!==stroke.id).map(x=><View key={x.id}>{btn('Qua nét '+(draft.strokes.indexOf(x)+1),()=>mirrorSelected([x.points[0],x.points[1]]))}</View>)}</View>
 <Text style={s.small}>Số lượng gồm cả nét gốc. Bước X và Y là độ dịch giữa hai bản liên tiếp.</Text>
 {inputs('copies','stepx','stepy')}
 {btn('Sao chép theo dãy',()=>updateDraft(d=>patternStrokes(d,[stroke.id],num('copies'),num('stepx'),num('stepy'),(k,i)=>'d'+Date.now().toString(36)+'_'+k+'_'+i)))}
 <Text style={s.small}>{profileOf(stroke)?'Nét kín này được dùng làm biên dạng khi đùn, quay hoặc lưu mặt cắt.':pathOf(stroke)?'Để dùng nét mở, chọn Quét, chọn mặt cắt rồi mở Đường dẫn. Cung tròn và đường cong giữ trơn.':'Nét dựng phụ không tạo vùng đùn.'} Kéo chấm tròn trên lưới để sửa.</Text>
 </>}
 <View style={s.row}>{btn('Cắt đoạn thừa',()=>toggleSketchTool('trim'),editTool==='trim',!draft.strokes.length)}{btn('Kéo dài',()=>toggleSketchTool('extend'),editTool==='extend',!draft.strokes.length)}</View>
 <Text style={s.title}>Mặt phẳng phác thảo</Text>
 <Text style={s.small}>{planeLabel(draft.plane)}. Tọa độ nét tính trên mặt phẳng này.</Text>
 <View style={s.row}>{(['XY','XZ','YZ'] as const).map(n=><View key={n}>{btn(n,()=>setSketchPlane(n==='XY'?undefined:STANDARD[n]),planeLabel(draft.plane)==='Mặt phẳng '+n)}</View>)}</View>
 {inputs('poff','pang')}
 <View style={s.row}>{btn('Dời theo pháp tuyến',()=>{try{setSketchPlane(offsetPlane(draft.plane??STANDARD.XY,num('poff')))}catch(e){Alert.alert('Mặt phẳng',e instanceof Error?e.message:'')}})}
 {btn('Nghiêng quanh trục X',()=>{try{setSketchPlane(angledPlane(draft.plane??STANDARD.XY,'x',num('pang')))}catch(e){Alert.alert('Mặt phẳng',e instanceof Error?e.message:'')}})}
 {btn('Nghiêng quanh trục Y',()=>{try{setSketchPlane(angledPlane(draft.plane??STANDARD.XY,'y',num('pang')))}catch(e){Alert.alert('Mặt phẳng',e instanceof Error?e.message:'')}})}</View>
 {inputs('qx','qy','qz')}
 <View style={s.row}>{btn('Thêm điểm ('+planePts.length+'/3)',()=>setPlanePts(q=>[...q.slice(-2),[num('qx'),num('qy'),num('qz')]]),false,![num('qx'),num('qy'),num('qz')].every(Number.isFinite))}
 {btn('Mặt phẳng qua ba điểm',()=>{try{setSketchPlane(planeThrough(planePts[0],planePts[1],planePts[2]));setPlanePts([])}catch(e){Alert.alert('Mặt phẳng',e instanceof Error?e.message:'')}},false,planePts.length<3)}
 {btn('Xóa điểm',()=>setPlanePts([]),false,!planePts.length)}</View>
 <Text style={s.title}>Vùng kín ({regions.length})</Text>
 <View style={s.row}>{btn(editTool==='region'?'Đang chọn vùng':'Chọn vùng kín',()=>toggleSketchTool('region'),editTool==='region',!regions.length)}{btn('Chọn tất cả',()=>setPickedRegions(regions.map(r=>r.key)),false,!regions.length)}{btn('Bỏ chọn vùng',()=>setPickedRegions([]),false,!chosenRegions.length)}</View>
 <Text style={s.small}>{chosenRegions.length?'Đã chọn '+chosenRegions.length+' vùng, tổng '+fmt(chosenRegions.reduce((a,r)=>a+r.areaMm2,0))+' mm²'+(chosenRegions.some(r=>r.holes)?', có lỗ':'')+'. Đùn hoặc quay sẽ dùng các vùng này.':'Các nét kín và đoạn ghép thành vòng tạo vùng kín; vòng nằm trong vòng khác thành lỗ.'}</Text>
 <Text style={s.title}>Ràng buộc</Text>
 <Text style={s.small}>{analysis.status==='empty'?'Chưa có nét đoạn thẳng, gấp khúc, đa giác, đường tròn hoặc cung để ràng buộc.':analysis.status==='full'?'Đủ ràng buộc: hình không còn bậc tự do.':'Thiếu ràng buộc: còn '+analysis.dof+' bậc tự do.'}{analysis.constraintCount?' '+analysis.constraintCount+' ràng buộc.':''}</Text>
 <View style={s.row}>{btn(constrainMode?'Đang chọn phần tử':'Chọn để ràng buộc',()=>{setConstrainMode(!constrainMode);setFreehand(false);setSuggestion(null);setEditTool(null);setPicked([]);setPoints([])},constrainMode,analysis.status==='empty')}{btn('Tự thêm ngang/đứng',()=>setAutoAxis(!autoAxis),autoAxis)}</View>
 {constrainMode&&<>
 <Text style={s.small}>{picked.length?'Đã chọn: '+picked.map(e=>e.kind==='point'?'điểm':e.kind==='line'?'đoạn':'đường tròn hoặc cung').join(', '):'Chạm điểm, đoạn, đường tròn hoặc cung trên lưới. Chọn tối đa ba phần tử. Chạm biểu tượng vàng để xem hoặc xóa ràng buộc.'}</Text>
 {!!choices.length&&<View style={s.row}>{choices.map(c=><View key={c.type}>{btn(CONSTRAINT_LABELS[c.type],()=>constrain(c))}</View>)}</View>}
 {picked.length===1&&picked[0].kind==='point'&&btn(draft.locked?.includes(picked[0].id)?'Mở khóa điểm':'Khóa điểm',()=>updateDraft(d=>toggleLock(d,picked[0].id)))}
 {!!picked.length&&!choices.length&&!(picked.length===1&&picked[0].kind==='point')&&<Text style={s.small}>Không có ràng buộc cho tổ hợp này.</Text>}
 </>}
 {(draft.constraints??[]).map(c=><View key={c.id}>
   <View style={s.row}>{btn(describe(c),()=>{if(c.type==='distance'||c.type==='angle'||c.type==='radius'){setDimId(dimId===c.id?null:c.id);setValues(v=>({...v,dim:String(Number((c.type==='angle'?c.valueDeg:c.valueMm).toFixed(4)))}))}},dimId===c.id)}{btn('Xóa',()=>{updateDraft(d=>removeConstraint(d,c.id));if(dimId===c.id)setDimId(null)})}</View>
   {dimId===c.id&&<>{inputs('dim')}{btn('Đổi kích thước',()=>{if(updateDraft(d=>setDimension(d,c.id,num('dim'))))setDimId(null)},true,!Number.isFinite(num('dim')))}</>}
 </View>)}
 {!!draft.locked?.length&&<Text style={s.small}>{draft.locked.length} điểm đang khóa.</Text>}
 {!!sketchUndo.length&&btn('Hoàn tác nét',undoSketch)}
 </>}
 {valid&&!drawingPath&&<Text style={s.text}>Diện tích   {fmt(valid.areaMm2)} mm²{valid.oval?'   •   '+(kind==='circle'?'R '+fmt(valid.oval.rx):fmt(valid.oval.rx)+' × '+fmt(valid.oval.ry))+' mm':''}</Text>}
 {op==='extrude'&&<>
   <View style={s.row}>{([['distance','Khoảng cách'],['two','Hai phía'],['through','Xuyên hết'],['until','Tới mặt']] as const).map(([k,l])=>btn(l,()=>setExtrudeEnd(k),extrudeEnd===k,k==='until'&&!untilFace))}</View>
   {extrudeEnd==='distance'&&<>{inputs('h','level')}{btn(sym?'Đối xứng qua cao độ':'Đùn một phía',()=>setSym(!sym),sym)}{!sym&&inputs('taper')}</>}
   {extrudeEnd==='two'&&<>{inputs('h','h2','level')}<Text style={s.small}>Tổng chiều dày = khoảng đùn + khoảng phía ngược.</Text></>}
   {extrudeEnd==='through'&&<>{inputs('level')}<Text style={s.small}>Đùn hai phía vượt qua toàn bộ vật thể đích, nên lỗ vẫn xuyên hết khi vật thể dày lên. Hợp với chế độ Trừ.</Text></>}
   {extrudeEnd==='until'&&<>{inputs('level','taper')}<Text style={s.small}>{untilFace?'Đùn tới '+untilFace.label+'. Khi mặt đích dịch chuyển, khối đùn tự cập nhật.':'Chọn mặt đích trong mục Sửa: chạm một mặt phẳng rồi bấm Dùng làm mặt đích.'}</Text></>}
 </>}
 {op==='revolve'&&<><Text style={s.small}>Quay biên dạng XZ quanh trục Z. Vẽ về một phía của trục.</Text>{inputs('turn')}</>}
 {op==='text'&&<><Text style={s.text}>Nội dung chữ</Text>
 <TextInput accessibilityLabel="Nội dung chữ" style={s.input} value={words} maxLength={60} multiline onChangeText={setWords} placeholder="Nhập chữ, có thể dùng tiếng Việt có dấu" placeholderTextColor={pal.placeholder}/>
 {inputs('tsize','h','level')}{inputs('px','py')}
 <Text style={s.small}>Góc trái của dòng chữ đặt tại X, Y trên {draft.plane?planeLabel(draft.plane):'mặt phẳng XY'}. Để khắc chìm, chọn chế độ Trừ và nhập chiều dày âm khi phác thảo nằm trên mặt vật thể.</Text></>}
 {op==='helix'&&<><Text style={s.small}>{draft.plane?'Xoắn quanh trục Y của mặt phác thảo.':'Biên dạng XZ xoắn quanh trục Z.'} Vẽ biên dạng ở phía X dương. Bước phải lớn hơn chiều cao biên dạng.</Text>{inputs('pitch','turns')}{btn(leftHand?'Xoắn trái':'Xoắn phải',()=>setLeftHand(!leftHand),leftHand)}</>}
 {op==='loft'&&<>
 {draft.plane?<Text style={s.small}>Mặt cắt sẽ nằm trên {planeLabel(draft.plane)}. Đổi mặt phẳng phác thảo trước khi lưu tầng tiếp theo.</Text>:inputs('level')}
 {btn('Lưu mặt cắt '+(sections.length+1),saveSection,false,!valid||sections.length>=12)}
 {sections.map((sec,i)=><Text key={i} style={s.small}>Tầng {i+1}   •   {sec.plane?planeLabel(sec.plane):'Z = '+fmt(sec.z)+' mm'}   •   {fmt(makeProfile(sec.outline,'s').areaMm2)} mm²</Text>)}
 <View style={s.row}>{btn('Bỏ tầng cuối',()=>setSections(sections.slice(0,-1)),false,!sections.length)}{btn(ruled?'Nối thẳng':'Nối mượt',()=>setRuled(!ruled),ruled)}</View>
 <Text style={s.small}>Lưu ít nhất hai mặt cắt. Trên mặt XY, cao độ phải tăng dần; mặt phẳng nghiêng được nối theo thứ tự lưu. Chỉ các tầng đã lưu được nối.</Text>
 {!sections.some(x=>x.plane)&&draft.strokes.map((st,i)=>{
   const r=routeOf(st);if(!r||(!r.curve&&r.path.length!==2))return null;
   return <View key={st.id} style={s.row}>{btn('Đường tâm: nét '+(i+1),()=>{setCentreId(centreId===st.id?null:st.id);setGuideIds([])},centreId===st.id)}{btn('Dẫn mép: nét '+(i+1),()=>{setCentreId(null);setGuideIds(g=>g.includes(st.id)?g.filter(x=>x!==st.id):[...g,st.id].slice(-2))},guideIds.includes(st.id))}</View>;
 })}
 <Text style={s.small}>{centreId?'Các tầng được rải đều dọc đường tâm, gốc phác thảo nằm trên đường tâm; cao độ đã nhập chỉ dùng để xếp thứ tự.':guideIds.length?'Mép theo phương X của khối sẽ bám đường dẫn. Đường dẫn phải chạm mép ở mọi tầng.':'Có thể chọn một cung, đường cong hoặc đoạn thẳng đã lưu làm dẫn hướng. Trục Y của nét được hiểu là Z.'}</Text>
 </>}
 {current&&<>
 <Text style={s.small}>Kết quả • Đích {current.name}</Text>
 <View style={s.row}>{(['new','union','subtract','intersect'] as const).map((v,i)=>btn(['Mới','Hợp','Trừ','Giao'][i],()=>setMode(v),mode===v))}</View>
 </>}
 {btn(opNames[op],model,true,op==='text'?!words.trim()||!(num('tsize')>0)||!num('h')||![num('px'),num('py'),num('level')].every(Number.isFinite):op==='loft'?sections.length<2:(op==='extrude'||op==='revolve')&&chosenRegions.length&&!stroke&&!points.length?false:!valid||(op==='sweep'&&(along?!edgeSpine:path.length<2))||(op==='helix'&&!(num('pitch')>0&&num('turns')>0)))}
 </>}
 {(tab===2&&!current||tab===3&&!targets.length)&&<Text style={s.small}>Chạm một vật thể hoặc chọn trong danh sách để chỉnh sửa.</Text>}
 {tab===2&&current&&<>
 <Text style={s.text}>Đích • {current.name}</Text>
 {pick?<><Text style={s.small}>Mặt sáng {fmt(pick.area??0)} mm² • Cạnh gần nhất màu cam {fmt(pick.length??0)} mm</Text>
 {inputs('value')}
 {chamfer2&&inputs('value2')}
 {fillet2&&inputs('r2')}
 {(()=>{
   // Bộ chọn nhiều: dùng khi cùng khối và cùng loại (cạnh cho bo, vát; mặt cho khoét vỏ).
   const setFor=(kind:'edge'|'face')=>pickSet&&pickSet.bodyId===selected&&pickSet.kind===kind&&pickSet.items.length?pickSet.items:null;
   const addToSet=(kind:'edge'|'face')=>{
     const index=kind==='edge'?pick.edge:pick.face;if(index<0)return;
     const ref=sigOf(kind,pick),base0=pickSet&&pickSet.bodyId===selected&&pickSet.kind===kind?pickSet.items:[];
     if(base0.some(x=>x.index===index))return;
     if(base0.length>=64)return Alert.alert('Tối đa 64 '+(kind==='edge'?'cạnh':'mặt')+' mỗi bước.');
     setPickSet({bodyId:selected,kind,items:[...base0,{index,...(ref?{ref}:{})}]});
   };
   const edges=setFor('edge'),faces=setFor('face');
   return <>
     <View style={s.row}>
       {btn('Thêm cạnh vào bộ chọn',()=>addToSet('edge'),false,pick.edge<0)}
       {btn('Thêm mặt vào bộ chọn',()=>addToSet('face'),false,pick.face<0)}
       {btn('Chọn chuỗi tiếp tuyến',()=>post({type:'cadChain',bodyId:selected,edge:pick.edge}),false,pick.edge<0)}
       {pickSet&&btn('Bỏ bộ chọn',()=>setPickSet(null))}
     </View>
     {pickSet&&<Text style={s.small}>{'Bộ chọn: '+pickSet.items.length+' '+(pickSet.kind==='edge'?'cạnh':'mặt')+' của '+(bodies.find(b=>b.bodyId===pickSet.bodyId)?.name??'khối')+'. Bo, vát hoặc khoét vỏ sẽ áp lên cả bộ trong một bước.'}</Text>}
     <View style={s.row}>{(['fillet','chamfer','shell','offsetFace'] as const).map((type,i)=>{
       const name=['Bo cạnh','Vát cạnh','Khoét vỏ','Dịch mặt'][i],kind=i<2?'edge':'face';
       const list=type==='offsetFace'?null:kind==='edge'?edges:faces;
       const single={index:kind==='edge'?pick.edge:pick.face,ref:sigOf(kind,pick)};
       const [first,...more]=list??[single];
       return btn(name+(list&&list.length>1?' ('+list.length+')':''),()=>append({...base,type,name,bodyId:selected,index:first.index,value:num('value'),...(first.ref?{ref:first.ref}:{}),...(more.length?{more}:{}),...(type==='chamfer'&&chamfer2?{value2:num('value2')}:type==='fillet'&&fillet2?{value2:num('r2')}:{}),...(type==='shell'&&outward?{outward:true}:{})}),false,first.index<0||(type==='fillet'&&fillet2&&more.length>0))
     })}</View>
     <View style={s.row}>{btn('Bo bán kính thay đổi',()=>setFillet2(!fillet2),fillet2)}{btn('Vát hai khoảng',()=>setChamfer2(!chamfer2),chamfer2)}{btn('Khoét vỏ ra ngoài',()=>setOutward(!outward),outward)}</View>
     {fillet2&&<Text style={s.small}>Bo bán kính thay đổi nhận một cạnh mỗi bước. Nếu đầu to và đầu nhỏ bị ngược, hãy đổi chỗ hai bán kính.</Text>}
     {(()=>{
       const single=pick.face>=0?[{index:pick.face,ref:sigOf('face',pick)}]:[],list=faces??single,[first,...more]=list;
       const picksOf=()=>({index:first.index,...(first.ref?{ref:first.ref}:{}),...(more.length?{more}:{})});
       const base1=neutral&&neutral.bodyId===selected?neutral:null;
       return <>
         <Text style={s.title}>Xóa mặt và tạo độ dốc</Text>
         <Text style={s.small}>Chọn đủ các mặt của một lỗ, gờ, cạnh bo hoặc cạnh vát rồi bấm Xóa mặt để vá kín.</Text>
         <View style={s.row}>{btn('Xóa mặt'+(list.length>1?' ('+list.length+')':''),()=>{append({...base,type:'removeFace',name:'Xóa mặt',bodyId:selected,...picksOf()})},false,!first)}
         {btn(base1?'Đổi mặt trung hòa':'Dùng làm mặt trung hòa',()=>{const ref=sigOf('face',pick);setNeutral({bodyId:selected,index:pick.face,...(ref?{ref}:{})});statusTo('Đã chọn mặt trung hòa. Hãy chọn các mặt cần nghiêng.')},false,!pick.plane)}</View>
         {base1&&<>{inputs('dang')}
         <Text style={s.small}>Góc dương làm khối thu nhỏ dần khi rời mặt trung hòa, góc âm thì nở ra.</Text>
         {btn('Tạo độ dốc'+(list.length>1?' ('+list.length+' mặt)':''),()=>{append({...base,type:'draft',name:'Tạo độ dốc',bodyId:selected,...picksOf(),value:num('dang'),neutral:{index:base1.index,...(base1.ref?{ref:base1.ref}:{})}})},true,!first||!num('dang')||list.some(x=>x.index===base1.index))}</>}
         <Text style={s.title}>Thay mặt, chia mặt và chia khối</Text>
         <Text style={s.small}>{goalFace?'Mặt đích: '+goalFace.label+'.':'Chạm mặt đích (phẳng hoặc cong) rồi bấm Đặt làm mặt đích, sau đó chọn mặt hoặc khối cần sửa.'}</Text>
         <View style={s.row}>{btn('Đặt làm mặt đích',()=>{const ref=sigOf('face',pick);setGoalFace({bodyId:selected,index:pick.face,...(ref?{ref}:{}),label:'một mặt của '+(current?.name??'khối')});statusTo('Đã đặt mặt đích')},false,pick.face<0)}
         {btn('Thay mặt tới mặt đích',()=>{if(!goalFace)return;const {label:_l,...toFace}=goalFace,ref=sigOf('face',pick);append({...base,type:'replaceFace',name:'Thay mặt',bodyId:selected,index:pick.face,...(ref?{ref}:{}),toFace})},false,!goalFace||!pick.plane||goalFace.bodyId===selected&&goalFace.index===pick.face)}
         {btn('Chia khối bằng mặt đích',()=>{if(!goalFace)return;const {label:_l,...tool}=goalFace;append({...base,type:'splitBy',name:'Chia khối',bodyId:selected,tool})},false,!goalFace||goalFace.bodyId===selected)}</View>
         <Text style={s.small}>{cutters.length?'Nét phác thảo được chiếu vuông góc với '+(draft.plane?planeLabel(draft.plane):'mặt phẳng XY')+'. Chia khối cần nét cắt ngang hết vật thể.':'Để chia bằng nét, hãy vẽ và lưu một nét trong Phác thảo trước.'}</Text>
         {cutters.map(c=><View key={c.label} style={s.row}>{btn('Chia mặt bằng nét '+c.label,()=>{append({...base,type:'splitFace',name:'Chia mặt',bodyId:selected,...picksOf(),cutter:c.cutter})},false,!first)}{btn('Chia khối bằng nét '+c.label,()=>{append({...base,type:'splitBy',name:'Chia khối',bodyId:selected,cutter:c.cutter})})}</View>)}
         {pick.cylinder&&pick.face>=0&&<><Text style={s.title}>Tạo ren</Text>
         <Text style={s.small}>Cắt ren tam giác 60° lên mặt trụ Ø{fmt(2*pick.cylinder.radius)}. Mặt trong của lỗ cho ren trong. Nhập chiều dài lớn hơn mặt trụ để ren hết. Ren kết thúc ngay tại hai mút, chưa có đoạn thoát dao.</Text>
         {inputs('tpitch','tdepth','tlen')}
         <View style={s.row}>{btn('Chiều sâu theo bước',()=>setValues(v=>({...v,tdepth:String(Math.round(num('tpitch')*613)/1000)})),false,!(num('tpitch')>0))}{btn(leftHand?'Ren trái':'Ren phải',()=>setLeftHand(!leftHand),leftHand)}{btn('Bắt đầu từ đầu kia',()=>setThreadFlip(!threadFlip),threadFlip)}</View>
         {btn('Tạo ren',()=>{const ref=sigOf('face',pick);append({...base,type:'thread',name:'Ren Ø'+fmt(2*pick.cylinder!.radius)+' × '+fmt(num('tpitch')),bodyId:selected,index:pick.face,...(ref?{ref}:{}),value:num('tlen'),pitch:num('tpitch'),depth:num('tdepth'),...(leftHand?{left:true}:{}),...(threadFlip?{flip:true}:{})})},true,!(num('tpitch')>0&&num('tdepth')>0&&num('tlen')>0))}</>}
         {pick.plane&&pick.face>=0&&<><Text style={s.title}>Tạo lỗ</Text>
         <Text style={s.small}>Tâm lỗ nằm tại chỗ vừa chạm trên mặt. Sửa X, Y theo hệ trục của mặt để đặt chính xác.</Text>
         {inputs('hx','hy')}{holeThrough?inputs('hd'):inputs('hd','hdepth')}
         <View style={s.row}>{btn('Xuyên hết',()=>setHoleThrough(!holeThrough),holeThrough)}
         {btn('Tạo lỗ',()=>{const ref=sigOf('face',pick);append({...base,type:'hole',name:'Lỗ Ø'+fmt(num('hd')),bodyId:selected,index:pick.face,...(ref?{ref}:{}),at:[num('hx'),num('hy')],diameter:num('hd'),value:holeThrough?10:num('hdepth'),...(holeThrough?{through:true}:{})})},true,![num('hx'),num('hy')].every(Number.isFinite)||!(num('hd')>0)||(!holeThrough&&!(num('hdepth')>0)))}</View></>}
       </>;
     })()}
   </>;
 })()}
 <Text style={s.title}>Hình học dựng phụ</Text>
 <View style={s.row}>
 {pick.cylinder&&<>
   {btn('Trục tâm hình trụ',()=>makeGuide(()=>({kind:'axis',axis:pick.cylinder!.axis})))}
   {btn('Mặt phẳng tiếp tuyến',()=>makeGuide(()=>{const c=pick.cylinder!;return {kind:'plane',plane:tangentPlane(c.axis,c.radius,c.at)}}))}
 </>}
 {pick.edgePlane&&btn('Mặt vuông góc cạnh'+(pick.approximate?' (gần đúng)':''),()=>makeGuide(()=>({kind:'plane',plane:pick.edgePlane!})))}
 {pick.point&&btn(firstVertex?'Dựng trục qua hai điểm':'Ghi nhớ điểm đầu trục',()=>{
   if(!firstVertex)setFirstVertex(pick.point);
   else if(makeGuide(()=>({kind:'axis',axis:axisThrough(firstVertex,pick.point!)})))setFirstVertex(undefined)
 })}
 {firstVertex&&btn('Bỏ điểm đầu',()=>setFirstVertex(undefined))}
 {pick.plane&&btn('Lưu mặt phẳng phụ',()=>makeGuide(()=>({kind:'plane',plane:pick.plane!})))}
 {pick.plane&&rememberedPlane&&btn('Trục giao hai mặt',()=>makeGuide(()=>({kind:'axis',axis:planeIntersection(rememberedPlane,pick.plane!)})))}
 {btn('Quản lý hình phụ ('+guides.length+')',()=>setTab(5))}
 </View>
 <Text style={s.small}>Chọn bộ lọc Điểm để dựng trục qua hai đỉnh. Ghi nhớ một mặt rồi chọn mặt thứ hai để dựng giao tuyến.</Text>
 {pick.plane&&<><Text style={s.title}>Kéo mặt</Text>
 <Text style={s.small}>Kéo mũi tên cam trên mặt hoặc nhập khoảng; số dương đẩy ra theo pháp tuyến, số âm lùi vào.</Text>
 {inputs('push')}
 {btn('Áp dụng kéo mặt',()=>append({...base,type:'offsetFace',name:'Kéo mặt',bodyId:selected,index:pick.face,value:num('push'),...(sigOf('face',pick)?{ref:sigOf('face',pick)}:{})}),true,!Number.isFinite(num('push'))||num('push')===0)}</>}
 <Text style={s.title}>Phác thảo từ hình đã chọn</Text>
 <View style={s.row}>{btn('Phác thảo trên mặt này',()=>pick.plane&&setSketchPlane(pick.plane,true),false,!pick.plane)}
 {btn('Dùng làm mặt đích để đùn tới',()=>{if(pick.plane&&pick.face>=0){const ref=sigOf('face',pick);setUntilFace({bodyId:selected,index:pick.face,...(ref?{ref}:{}),label:'một mặt của '+(current?.name??'khối')});setExtrudeEnd('until');statusTo('Đã chọn mặt đích để đùn tới')}},false,!pick.plane)}
 {btn('Ghi nhớ mặt',()=>{if(pick.plane){setRememberedPlane(pick.plane);statusTo('Đã ghi nhớ mặt thứ nhất')}},false,!pick.plane)}
 {btn('Mặt phẳng giữa hai mặt',()=>{try{if(pick.plane&&rememberedPlane)setSketchPlane(midPlane(rememberedPlane,pick.plane),true)}catch(e){Alert.alert('Mặt phẳng',e instanceof Error?e.message:'')}},false,!pick.plane||!rememberedPlane)}
 {btn('Chiếu cạnh lên phác thảo',()=>post({type:'cadProjectEdge',bodyId:pick.bodyId,edge:pick.edge,plane:draft.plane}),false,pick.edge<0)}
 {pick.point&&btn('Dùng điểm này cho mặt phẳng',()=>setPlanePts(q=>[...q.slice(-2),pick.point!]))}</View>
 {!pick.plane&&pick.face>=0&&<Text style={s.small}>Mặt cong không dùng làm mặt phẳng phác thảo.</Text>}
 </>:<Text style={s.small}>Chạm vào mặt khối gần cạnh muốn chọn để bo, vát, khoét vỏ hoặc dịch mặt.</Text>}
 {bodies.length>1&&<><Text style={s.small}>{'Chọn một hoặc nhiều khối công cụ • '+(keepOrig?'Giữ lại khối đích và khối công cụ, kết quả là khối mới.':'Khối công cụ sẽ được dùng hết sau phép tính.')}</Text>
 <View style={s.row}>{bodies.filter(b=>b!==current).map(b=><View key={b.bodyId}>{btn(b.name,()=>setToolIds(ids=>ids.includes(b.bodyId)?ids.filter(x=>x!==b.bodyId):[...ids,b.bodyId]),toolIds.includes(b.bodyId))}</View>)}</View>
 <View style={s.row}>{(['union','subtract','intersect'] as const).map((operation,i)=>{
 const name=['Hợp','Trừ','Giao'][i],chosen=toolIds.filter(id=>id!==selected&&bodies.some(b=>b.bodyId===id));
 return btn(name+(chosen.length>1?' '+chosen.length+' khối':''),()=>{append({...base,type:'boolean',name,operation,targetBodyId:selected,toolBodyIds:chosen,keepOriginals:keepOrig});setToolIds([])},false,!chosen.length)
 })}{btn('Giữ khối gốc',()=>setKeepOrig(!keepOrig),keepOrig)}</View></>}
 {btn('Xóa khối',()=>append({...base,type:'delete',bodyId:selected,name:'Xóa '+current.name}))}
 </>}
 {tab===3&&!!targets.length&&<>
 <Text style={s.text}>Biến đổi {targets.length>1?targets.length+' vật thể':current?.name}</Text>
 <Text style={s.small}>Kéo mũi tên để dịch, kéo vòng để xoay (hút về bội 45°), hoặc nhập số. Khối di chuyển xem trước, chỉ thêm một bước khi Xác nhận.</Text>
 {inputs('x','y','z')}
 <View style={s.row}>{['X','Y','Z'].map((a,i)=>btn('Quanh '+a,()=>setAxis(i),axis===i))}</View>
 {inputs('angle')}
 {axesScale?inputs('sx','sy','sz'):inputs('scale')}
 {btn('Tỷ lệ riêng từng trục',()=>setAxesScale(!axesScale),axesScale)}
 <Text style={s.small}>Tâm xoay, tâm tỷ lệ và mặt phẳng đối xứng</Text>
 {inputs('cx','cy','cz')}
 <View style={s.row}>{btn('Tâm khối',centerPivot)}{btn('Gốc tọa độ',()=>setValues(v=>({...v,cx:'0',cy:'0',cz:'0'})))}{btn(capture==='pivot'?'Chạm một đỉnh…':'Chọn đỉnh làm tâm',()=>capture==='pivot'?endCapture():startCapture('pivot'),capture==='pivot')}</View>
 <View style={s.row}>{btn(capture==='from'?'Chạm điểm nguồn…':capture==='to'?'Chạm điểm đích…':'Di chuyển điểm đến điểm',()=>capture==='from'||capture==='to'?(endCapture(),setFromPoint(null)):startCapture('from'),capture==='from'||capture==='to')}</View>
 <Text style={s.small}>Xoay quanh cạnh, căn chỉnh và đối xứng qua mặt bất kỳ. Chạm hai mặt phẳng để ghép mặt, hoặc hai mặt trụ để trùng trục.</Text>
 <View style={s.row}>{btn(capture==='edge'?'Chạm một cạnh…':edgeAxis?'Đổi cạnh làm trục':'Chọn cạnh làm trục',()=>capture==='edge'?endCapture():startCapture('edge'),capture==='edge')}{edgeAxis&&btn('Bỏ trục cạnh',()=>setEdgeAxis(null))}</View>
 {guides.map(g=>g.kind==='axis'&&<View key={g.id}>{btn('Xoay quanh '+g.name,()=>{setAlignXf(null);setEdgeAxis(g.axis)},edgeAxis===g.axis)}</View>)}
 {edgeAxis&&!alignXf&&inputs('eang')}
 <View style={s.row}>{btn(capture==='alignFrom'?'Chạm mặt cần ghép…':capture==='alignTo'?'Chạm mặt đích…':'Căn hai mặt hoặc hai trục trụ',()=>capture==='alignFrom'||capture==='alignTo'?endCapture():(setAlignFaces({flip:alignFaces.flip}),setAlignXf(null),startCapture('alignFrom')),capture==='alignFrom'||capture==='alignTo')}
 {alignFaces.from&&alignFaces.to&&btn('Đảo hướng',()=>{const flip=!alignFaces.flip;setAlignFaces({...alignFaces,flip});const r=alignRefs(alignFaces.from!,alignFaces.to!,flip);setAlignXf(r);const f=(n:number)=>String(Number(n.toFixed(4)));setValues(v=>({...v,x:f(r.translation[0]),y:f(r.translation[1]),z:f(r.translation[2])}))},alignFaces.flip)}
 {btn(capture==='mirror'?'Chạm mặt gương…':'Đối xứng qua mặt',()=>capture==='mirror'?endCapture():startCapture('mirror'),capture==='mirror')}</View>
 {targetsLocked&&<Text style={s.small}>Vật thể đã khóa. Mở khóa trong bảng Vật thể để biến đổi bản gốc.</Text>}
 <View style={s.row}>{btn('Xác nhận',()=>commitXform(false),true,targetsLocked||!xformValid||isIdentity(xform))}{btn('Xác nhận và sao chép',()=>commitXform(true),false,!xformValid)}{btn('Hủy',resetXform,false,isIdentity(xform)&&!capture)}</View>
 <Text style={s.small}>Mặt phẳng đối xứng đi qua tâm và vuông góc trục đã chọn.</Text>
 <View style={s.row}>{btn('Đối xứng',()=>append({...base,bodyIds:targets,type:'mirror',name:'Đối xứng',plane,mergeResult:false}))}{btn('Tách đôi',()=>append({...base,type:'splitBody',name:'Tách khối',plane,bodyId:selected,keepBoth:true}),false,targets.length!==1||!selected)}</View>
 <Text style={s.small}>Dãy thẳng theo trục đã chọn, thêm hướng 2 để tạo lưới. Dãy tròn quay quanh trục đã chọn đi qua tâm.</Text>
 {inputs('count','spacing')}
 <View style={s.row}>{['X','Y','Z'].map((a,i)=>btn('Hướng 2: '+a,()=>setAxis2(i),axis2===i))}</View>
 {inputs('count2','spacing2')}
 <View style={s.row}>{btn('Dãy thẳng',()=>{const d2:Vec3=[0,0,0];d2[axis2]=1;append({...base,bodyIds:targets,type:'patternLinear',name:'Dãy thẳng',direction:dir,count:num('count'),spacingMm:num('spacing'),...(num('count2')>1?{secondDirection:d2,secondCount:num('count2'),secondSpacingMm:num('spacing2')}:{})})},false,num('count2')>1&&axis2===axis)}</View>
 {inputs('pangle')}
 {btn('Dãy tròn',()=>append({...base,bodyIds:targets,type:'patternCircular',name:'Dãy tròn '+fmt(num('pangle'))+'°',axisOrigin:pivot,axisDirection:dir,count:num('count'),totalAngleDeg:num('pangle')}),false,!Number.isFinite(num('pangle'))||num('pangle')===0||Math.abs(num('pangle'))>360)}
 </>}
 {tab===4&&<>
 {!steps.length&&<Text style={s.small}>Chưa có thao tác nào trong bản CAD.</Text>}
 {selected&&steps.length>0&&<View style={s.row}>{btn(onlyBody?'Đang lọc theo '+(current?.name??'vật đang chọn'):'Chỉ bước của vật đang chọn',()=>setOnlyBody(!onlyBody),onlyBody)}</View>}
 {(()=>{
   const shown=onlyBody&&selected?new Set(relatedSteps(steps,selected)):null;
   return steps.map((f,i)=>{
     if(shown&&!shown.has(f.id))return null;
     const after=history.stopIndex>=0&&i>history.stopIndex,skip=history.skipped.includes(f.id);
     const tag=f.suppressed?' · tạm tắt':skip?' · bị bỏ qua':after?' · sau điểm dừng':'';
     return <View key={f.id}>
       {btn((i+1)+' • '+f.name+tag,()=>{setStepSel(stepSel===f.id?null:f.id);setParamDraft(null);setStepName(null)},stepSel===f.id)}
       {f.stop&&<Text style={[s.small,{color:blue,fontWeight:'700'}]}>— Điểm dừng: các bước bên dưới chưa được dựng —</Text>}
     </View>;
   });
 })()}
 {(()=>{
   const i=steps.findIndex(f=>f.id===stepSel),f=steps[i];
   if(!f)return <Text style={s.small}>Chạm một bước để sửa thông số, đổi tên, tạm tắt, đặt điểm dừng, đổi thứ tự hoặc sao chép.</Text>;
   const params=paramsOf(f);
   return <>
     <Text style={s.title}>{f.name}</Text>
     {stepName!==null?<>
       <TextInput style={s.input} accessibilityLabel="Tên bước" value={stepName} onChangeText={setStepName} maxLength={120}/>
       <View style={s.row}>{btn('Lưu tên',()=>{historyTask(()=>renameStep(steps,f.id,stepName));setStepName(null)},true)}{btn('Hủy',()=>setStepName(null))}</View>
     </>:paramDraft?<>
       {params.map(q=><View key={q.path} style={{gap:4}}><Text style={s.small}>{q.label}</Text>
         <TextInput style={s.input} accessibilityLabel={q.label} autoCapitalize="none" autoCorrect={false} value={paramDraft[q.path]??''} onChangeText={t=>setParamDraft({...paramDraft,[q.path]:t})}/></View>)}
       <View style={s.row}>{btn('Áp dụng',()=>{
         try{
           const changes=Object.fromEntries(params.filter(q=>paramDraft[q.path]!== (f.exprs?.[q.path]??String(Number(q.value.toFixed(6))))).map(q=>[q.path,paramDraft[q.path]]));
           if(!Object.keys(changes).length){setParamDraft(null);return}
           const next=setFromText(f,changes,varResult.values);build(steps.map(x=>x.id===f.id?next:x));setParamDraft(null);
         }catch(e){Alert.alert('Thông số',e instanceof Error?e.message:'')}
       },true)}{btn('Hủy',()=>setParamDraft(null))}</View>
       <Text style={s.small}>Nhập số hoặc công thức theo biến, ví dụ: dai * 2 + 5. Áp dụng sẽ dựng lại toàn bộ lịch sử. Bấm Hủy để giữ nguyên kết quả hiện tại.</Text>
     </>:<>
       <View style={s.row}>
         {btn('Sửa thông số',()=>setParamDraft(Object.fromEntries(params.map(q=>[q.path,f.exprs?.[q.path]??String(Number(q.value.toFixed(6)))]))),false,!params.length)}
         {btn('Đổi tên',()=>setStepName(f.name))}
         {btn(f.suppressed?'Bật lại':'Tạm tắt',()=>historyTask(()=>setSuppressed(steps,f.id,!f.suppressed)),!!f.suppressed)}
       </View>
       <View style={s.row}>
         {btn(f.stop?'Bỏ điểm dừng':'Dừng sau bước này',()=>historyTask(()=>setStop(steps,f.stop?null:i)),!!f.stop,!f.stop&&i===steps.length-1)}
         {btn('Lên',()=>historyTask(()=>moveStep(steps,i,-1)),false,i===0)}
         {btn('Xuống',()=>historyTask(()=>moveStep(steps,i,1)),false,i===steps.length-1)}
         {btn('Sao chép',()=>historyTask(()=>duplicateStep(steps,i,'c'+Date.now())))}
         {btn('Xóa bước',()=>{
           const deps=dependentsOf(steps,i);
           if(deps.length)return Alert.alert('Không xóa được bước','Các bước sau đang dùng khối do bước này tạo: '+deps.join(', ')+'. Có thể Tạm tắt thay vì xóa.');
           Alert.alert('Xóa bước "'+f.name+'"?','Bước sẽ bị gỡ khỏi lịch sử. Muốn giữ lại để dùng sau, hãy chọn Tạm tắt.',[{text:'Hủy'},{text:'Xóa',onPress:()=>{setStepSel(null);historyTask(()=>{const rest=steps.filter(x=>x.id!==f.id);return f.stop?setStop(rest,i-1>=0?i-1:null):rest})}}]);
         })}
       </View>
       {!params.length&&<Text style={s.small}>Bước này không có kích thước để sửa.</Text>}
       {f.exprs&&<Text style={s.small}>Công thức: {Object.entries(f.exprs).map(([k,e])=>(params.find(q=>q.path===k)?.label??k)+' = '+e).join(' · ')}</Text>}
       {formulaErrors[f.id]&&<Text style={[s.small,{color:pal.danger}]}>{formulaErrors[f.id]}</Text>}
     </>}
   </>;
 })()}
 {steps.length>0&&btn('Hợp nhất lịch sử',()=>{
   if(rawBodies.some(b=>items.bodies[b.bodyId]?.locked)){Alert.alert('Vật thể đang khóa','Mở khóa các vật thể trước khi hợp nhất.');return}
   Alert.alert('Hợp nhất lịch sử?', 'Thay '+steps.length+' bước bằng '+rawBodies.length+' khối BREP, gồm cả khối ẩn. Các bước tạm tắt và bước sau điểm dừng sẽ bị bỏ. Không thể sửa thông số cũ hoặc liên kết công thức sau khi gộp. Có thể hoàn tác trong phiên này.',[
     {text:'Hủy',style:'cancel'},{text:'Hợp nhất',onPress:()=>{lock(true);statusTo('Đang hợp nhất lịch sử…');post({type:'cadMerge'})}}
   ]);
 },false,!rawBodies.length)}
 <Text style={s.title}>Biến dùng chung</Text>
 {variables.map(v=><View key={v.name} style={s.row}>
   {btn(v.name+' = '+v.expr+(varResult.errors[v.name]?' · lỗi':v.expr.trim()!==String(varResult.values[v.name])?' → '+Number(varResult.values[v.name]?.toFixed(4)):''),()=>setVarDraft({name:v.name,expr:v.expr,editing:v.name}),varDraft?.editing===v.name)}
   {btn('Xóa',()=>{const used=usesOf(v.name,variables,steps);if(used.length)return Alert.alert('Biến đang được dùng',used.join(', '));changeVariables(variables.filter(x=>x.name!==v.name))})}
 </View>)}
 {varDraft?<>
   {!varDraft.editing&&<TextInput style={s.input} accessibilityLabel="Tên biến" placeholder="Tên biến, ví dụ: dai" placeholderTextColor={pal.placeholder} autoCapitalize="none" autoCorrect={false} value={varDraft.name} onChangeText={t=>setVarDraft({...varDraft,name:t.trim()})}/>}
   <TextInput style={s.input} accessibilityLabel="Giá trị hoặc công thức của biến" placeholder="Giá trị hoặc công thức, ví dụ: rong / 2" placeholderTextColor={pal.placeholder} autoCapitalize="none" autoCorrect={false} value={varDraft.expr} onChangeText={t=>setVarDraft({...varDraft,expr:t})}/>
   <View style={s.row}>{btn('Lưu biến',()=>{
     if(!varDraft.editing){const err=nameError(varDraft.name,variables);if(err)return Alert.alert('Tên biến',err)}
     if(!varDraft.expr.trim())return Alert.alert('Hãy nhập giá trị cho biến.');
     changeVariables(varDraft.editing?variables.map(x=>x.name===varDraft.editing?{...x,expr:varDraft.expr.trim()}:x):[...variables,{name:varDraft.name,expr:varDraft.expr.trim()}]);
   },true)}{btn('Hủy',()=>setVarDraft(null))}</View>
 </>:btn('Thêm biến',()=>setVarDraft({name:'',expr:''}),false,variables.length>=64)}
 <Text style={s.small}>Dùng tên biến trong ô thông số của bước (Sửa thông số). Đổi giá trị biến một lần, mọi kích thước dùng nó được tính và dựng lại. Vòng phụ thuộc giữa các biến bị từ chối.</Text>
 </>}
 {tab===9&&<>
 <Text style={s.small}>Đơn vị hiển thị</Text>
 <View style={s.row}>{UNITS.map(u=><View key={u}>{btn(u,()=>changePrefs({...prefs,unit:u}),prefs.unit===u)}</View>)}</View>
 {many.length?<>
 {(()=>{const list=bodies.filter(b=>many.includes(b.bodyId));if(!list.length)return null;const t=totals(list);return <>
 <Text style={s.title}>Tổng {list.length} khối</Text>
 <Text style={s.text}>Tổng thể tích    {volumeText(t.volumeMm3,prefs.unit)}</Text>
 <Text style={s.text}>Tổng diện tích    {areaText(t.surfaceAreaMm2,prefs.unit)}</Text>
 {t.boundingBox.max.map((v,i)=><Text key={i} style={s.text}>Hộp bao {'XYZ'[i]}    {lengthText(v-t.boundingBox.min[i],prefs.unit)}</Text>)}
 <Text style={s.title}>Từng khối</Text>
 {list.map(b=><Text key={b.bodyId} style={s.small}>{b.name}    {volumeText(b.volumeMm3,prefs.unit)}    {areaText(b.surfaceAreaMm2,prefs.unit)}</Text>)}
 <Text style={s.small}>Tổng cộng thể tích từng khối; phần các khối chồng lên nhau được tính ở mỗi khối.</Text>
 </>})()}
 {btn('Thôi đo nhiều khối',()=>setMany([]))}
 </>:<>
 <Text style={s.small}>Chạm đối tượng thứ nhất rồi đối tượng thứ hai. Chạm hai lần để lấy cả khối. Dùng bộ lọc bên dưới để chạm đúng mặt, cạnh hoặc điểm.</Text>
 {probe.a?<>
 <Text style={s.text}>1. {refLabel(probe.a)}</Text>
 {probe.b&&<Text style={s.text}>2. {refLabel(probe.b)}</Text>}
 {!!measured.message&&<Text style={s.small}>{measured.message}</Text>}
 {measured.items.map(i=><View key={i.key} style={[s.row,{alignItems:'center'}]}><Text style={[s.text,{flex:1}]}>{i.label}    {itemText(i,prefs.unit)}</Text>{btn('Ghim',()=>pinMeasure(i.key),i.key===mainKey(measured.items))}</View>)}
 {btn('Đo lại từ đầu',()=>setProbe({}))}
 </>:<Text style={s.small}>Chưa chọn đối tượng nào.</Text>}
 {bodies.length>1&&btn('Đo nhiều khối',()=>setMany(current?[current.bodyId]:[bodies[0].bodyId]))}
 {items.groups.map(g=>{const ids=bodies.filter(b=>items.bodies[b.bodyId]?.groupId===g.id).map(b=>b.bodyId);return ids.length?<View key={g.id}>{btn('Đo nhóm '+g.name,()=>{select('');setMany(ids)})}</View>:null})}
 </>}
 {!!items.pins?.length&&<>
 <Text style={s.title}>Số đo đã ghim</Text>
 {items.pins.map(p=>{const r=measured.pins.find(x=>x.id===p.id);return <View key={p.id} style={[s.row,{alignItems:'center'}]}>
 <Text style={[s.text,{flex:1}]}>{r?.lost?'Không còn đối tượng đo':r?.text?(r.label+'    '+r.text):'Đang đo…'}</Text>
 {btn('Bỏ ghim',()=>updateItems({...items,pins:items.pins!.filter(x=>x.id!==p.id)}))}</View>})}
 </>}
 </>}
 {(tab===5||tab===2||tab===9)&&<>
 <Text style={s.small}>Chạm để chọn</Text>
 <View style={s.row}>{PICK_FILTERS.map(f=><View key={f}>{btn(PICK_FILTER_LABELS[f],()=>setPickFilter(f),pickFilter===f)}</View>)}</View>
 {tab===5&&btn(boxMode?'Tắt chọn vùng':'Chọn nhiều bằng vùng quét',()=>{setBoxMode(!boxMode);if(!boxMode)setTab(-1)},boxMode)}
 </>}
 {tab===5&&<>
 <Text style={s.title}>Lọc theo loại</Text>
 <View style={s.row}>{(['all','body','sketch','axis','plane'] as const).map((k,i)=>btn(['Tất cả loại','Khối','Phác thảo','Trục','Mặt phẳng'][i],()=>{setItemKind(k);setRenaming(null);setEditGuide(undefined)},itemKind===k))}</View>
 <TextInput style={s.input} accessibilityLabel="Tìm vật thể theo tên" placeholder="Tìm theo tên" placeholderTextColor={pal.placeholder} value={query} onChangeText={setQuery} maxLength={60}/>
 {!!query&&<View style={s.row}><Text style={s.small}>{matchCount} kết quả</Text>{btn('Xóa bộ lọc',()=>setQuery(''))}</View>}
 {!matchCount&&<Text style={s.small}>Không có mục phù hợp.</Text>}
 {visibleStrokes.length>0&&<>
 <Text style={s.title}>Phác thảo · {visibleStrokes.length} nét</Text>
 {visibleStrokes.map(({st,label})=><View key={st.id}>{btn(label,()=>{
   setEditTool(null);setConstrainMode(false);setFreehand(false);setSuggestion(null);setPoints([]);drawPath(false);
   if(st.kind==='arcCenter')setValues(v=>({...v,arcAngle:String(st.params?.sweepDeg??90)}));
   setStrokeId(st.id);setSketchFocus(st.id);setPickedRegions([]);setPicked([]);showSketchPanel(false);setTab(1);
   if(st.kind==='line')setValues(v=>({...v,len:String(Number(strokeLength(st).toFixed(4)))}));
 })}</View>)}
 </>}
 </>}
 {tab===5&&visibleGuides.length>0&&<>
 <Text style={s.title}>Hình học dựng phụ</Text>
 <Text style={s.small}>Mỗi bước lưu riêng vị trí trục hoặc mặt phẳng khi sử dụng. Ẩn hay xóa hình phụ vẫn giữ nguyên các bước đã tạo.</Text>
 {visibleGuides.map(g=><View key={g.id}>
 {btn((g.kind==='axis'?'Trục · ':'Mặt phẳng · ')+g.name+(g.hidden?' (ẩn)':''),()=>locateGuide(g.id),guideFocus===g.id)}
 <View style={s.row}>
 {g.kind==='plane'?btn('Phác thảo',()=>setSketchPlane(g.plane,true)):btn('Dùng làm trục xoay',()=>{setAlignXf(null);setEdgeAxis(g.axis);setTab(3)})}
 {btn(g.hidden?'Hiện':'Ẩn',()=>updateItems({...items,constructs:hideGuide(guides,g.id,!g.hidden)}))}
 {btn('Đổi tên',()=>setEditGuide({id:g.id,name:g.name}))}
 {btn('Xóa',()=>Alert.alert('Xóa '+g.name+'?',undefined,[{text:'Hủy'},{text:'Xóa',onPress:()=>updateItems({...items,constructs:removeConstruct(guides,g.id)})}]))}
 </View>
 {editGuide?.id===g.id&&<>
 <TextInput accessibilityLabel="Tên hình dựng phụ" style={s.input} value={editGuide.name} maxLength={80} onChangeText={name=>setEditGuide({id:g.id,name})}/>
 <View style={s.row}>{btn('Lưu tên',()=>{updateItems({...items,constructs:renameConstruct(guides,g.id,editGuide.name)});setEditGuide(undefined)},true,!editGuide.name.trim())}{btn('Hủy',()=>setEditGuide(undefined))}</View>
 </>}
 </View>)}
 </>}
 {((tab===5&&bodiesVisible)||tab===9||tab===3||tab===2)&&<>
 <Text style={s.small}>{bodies.length?bodies.length+' vật thể':'Chưa có vật thể'}</Text>
 {(tab===5?filtered:bodies).map(b=>{
   const meta=items.bodies[b.bodyId],locked=!!meta?.locked,off=hidden.includes(b.bodyId);
   return <View key={b.bodyId} style={{gap:6}}>
   {renaming===b.bodyId?<View style={s.row}><TextInput autoFocus style={[s.input,{flex:1}]} accessibilityLabel="Tên vật thể" maxLength={120} value={nameDraft} onChangeText={setNameDraft} selectTextOnFocus/>
     {btn('Lưu',()=>{itemsTask(st=>renameBody(st,b.bodyId,nameDraft));setRenaming(null);setQuery('')},true,locked||!nameDraft.trim())}{btn('Hủy',()=>setRenaming(null))}</View>:
   <View style={s.row}>
     <View style={{flex:1}}>{btn((locked?'Đã khóa · ':'')+b.name+(off?' (ẩn)':''),()=>{
       if(tab===9){if(many.length)setMany(ids=>toggleSelection(ids,b.bodyId));else{select(b.bodyId);setPick(undefined);probeAdd({bodyId:b.bodyId,kind:'body',index:-1})}return}
       if(off)itemsTask(st=>showBody(st,b.bodyId));isolate(null);select(b.bodyId);setTool('');setPick(undefined);if(tab===5){setMany([]);post({type:'view',view:'iso',ids:[b.bodyId]})}},tab===9?(many.length?many.includes(b.bodyId):[probe.a,probe.b].some(r=>r?.kind==='body'&&r.bodyId===b.bodyId)):selected===b.bodyId)}</View>
     {tab===5&&btn(off?'Hiện':'Ẩn',()=>{
       if(!off&&selected===b.bodyId){select('');setPick(undefined)}
       if(off){isolate(null);itemsTask(st=>showBody(st,b.bodyId))}else itemsTask(st=>setBodyHidden(st,b.bodyId,true));
     })}
   </View>}
   {tab===5&&selected===b.bodyId&&renaming!==b.bodyId&&<View style={s.row}>
     {btn('Đổi tên',()=>{setNameDraft(b.name);setRenaming(b.bodyId)},false,locked)}
     {btn(locked?'Mở khóa':'Khóa',()=>itemsTask(st=>setBodyLocked(st,b.bodyId,!locked)),locked)}
     {items.groups.map(g=><View key={g.id}>{btn(meta?.groupId===g.id?'Bỏ khỏi '+g.name:'Vào '+g.name,()=>itemsTask(st=>moveToGroup(st,[b.bodyId],meta?.groupId===g.id?null:g.id)),meta?.groupId===g.id)}</View>)}
   </View>}
   </View>})}
 {tab===5&&<>
 <Text style={s.title}>Nhóm</Text>
 {items.groups.map(g=>{const members=bodies.filter(b=>items.bodies[b.bodyId]?.groupId===g.id);return <View key={g.id} style={{gap:6}}>
   {renaming===g.id?<View style={s.row}><TextInput autoFocus style={[s.input,{flex:1}]} accessibilityLabel="Tên nhóm" maxLength={80} value={nameDraft} onChangeText={setNameDraft} selectTextOnFocus/>
     {btn('Lưu',()=>{itemsTask(st=>renameGroup(st,g.id,nameDraft));setRenaming(null)},true)}{btn('Hủy',()=>setRenaming(null))}</View>:
   <Text style={s.text}>{g.name} • {members.length} khối{g.hidden?' • đang ẩn':''}</Text>}
   <View style={s.row}>
     {btn(g.hidden?'Hiện nhóm':'Ẩn nhóm',()=>{if(!g.hidden&&members.some(b=>b.bodyId===selected)){select('');setPick(undefined)}itemsTask(st=>setGroupHidden(st,g.id,!g.hidden))})}
     {btn('Đổi tên',()=>{setNameDraft(g.name);setRenaming(g.id)})}
     {current&&btn(items.bodies[current.bodyId]?.groupId===g.id?'Bỏ khối chọn':'Thêm khối chọn',()=>itemsTask(st=>moveToGroup(st,[current.bodyId],items.bodies[current.bodyId]?.groupId===g.id?null:g.id)))}
     {btn('Xóa nhóm',()=>itemsTask(st=>removeGroup(st,g.id)))}
   </View>
 </View>})}
 {btn('Tạo nhóm',()=>itemsTask(st=>createGroup(st,'Nhóm '+(st.groups.length+1),'g'+Date.now().toString(36))))}
 <Text style={s.small}>Xóa nhóm không xóa khối. Ẩn, khóa, tên và nhóm được lưu cùng dự án và giữ qua dựng lại, hoàn tác và tệp My3D.</Text>
 </>}
 {tab===5&&bodies.length>1&&<>
 <View style={s.row}>{btn('Cô lập',()=>isolate(selected),false,!current)}{btn('Hiện tất cả',()=>{isolate(null);updateItems({...items,bodies:Object.fromEntries(Object.entries(items.bodies).map(([k,v])=>{const {hidden:_,...rest}=v;return [k,rest]})),groups:items.groups.map(({hidden:_,...g})=>g)})})}</View>
 <Text style={s.small}>Cô lập tạm đến lần dựng tiếp theo. Xuất tất cả vẫn gồm các khối ẩn.</Text>
 </>}
 {!bodies.length&&btn('Thêm vật thể',()=>setTab(0),true)}
 </>}
 {tab===8&&<>
 <View style={s.row}>{[false,true].map(v=>btn(v?'Trực giao':'Phối cảnh',()=>{setFlat(v);post({type:'projection',flat:v})},v===flat))}</View>
 <View style={s.row}>{Object.entries({iso:'Vừa khung',top:'Trên',front:'Trước',right:'Phải',left:'Trái',bottom:'Dưới',back:'Sau'}).map(([id,name])=>btn(name,()=>view(id)))}</View>
 <View style={s.row}>{btn('Phóng vừa vật đang chọn',fitSelected,false,!focusIds.length)}{btn('Lưu góc nhìn này',saveView)}</View>
 {(items.views?.length??0)>0&&<><Text style={s.title}>Góc nhìn đã lưu</Text>
 {items.views!.map(v=><View key={v.id} style={s.row}>
   {btn(v.name+(v.flat?' · trực giao':''),()=>{setFlat(v.flat);post({type:'cameraSet',state:v})})}
   {btn('Xóa',()=>itemsTask(st=>removeView(st,v.id)))}
 </View>)}</>}
 <Text style={s.title}>Giao diện</Text>
 <View style={s.row}>{btn('Thuận tay trái',()=>changePrefs({...prefs,handed:flipped?'right':'left'}),flipped)}
 {btn('Chỉ chọn bằng bút',()=>changePrefs({...prefs,penOnly:!prefs.penOnly}),prefs.penOnly)}
 {btn('Ẩn giao diện',()=>{setBare(true);setTab(-1)})}</View>
 <View style={s.row}>{(['light','dark'] as const).map(t=>btn(t==='light'?'Giao diện sáng':'Giao diện tối',()=>changePrefs({...prefs,theme:t}),prefs.theme===t))}
 {btn('Hiện kích thước',()=>changePrefs({...prefs,dims:!prefs.dims}),prefs.dims)}</View>
 <Text style={s.small}>Kích thước: chọn cạnh để xem chiều dài, chọn cả khối để xem ba kích thước hộp bao. Kéo trên khối định hướng ở góc trên để xoay liên tục, chạm một mặt để nhìn vuông góc.</Text>
 <Text style={s.small}>Bút: chạm để chọn, kéo để quét chọn vùng. Ngón tay: kéo để xoay, hai ngón để thu phóng. Khi bút đang tì, chạm của lòng bàn tay bị bỏ qua. Chạm hai lần chọn cả khối, nhấn giữ mở trình đơn.</Text>
 <Text style={s.small}>Phím tắt (bàn phím ngoài, khi vùng vẽ đang nhận phím): {SHORTCUT_HELP.map(([k,d])=>k+' '+d.toLowerCase()).join(' · ')}.</Text>
 <Text style={s.title}>Mặt cắt xem trước</Text>
 <View style={s.row}>{['X','Y','Z'].map((a,i)=>btn(a,()=>{
   const b=current?.boundingBox;
   const offset=b?(b.min[i]+b.max[i])/2:0;
   setValues(v=>({...v,offset:String(Number(offset.toFixed(5)))}));setCut({...cut,enabled:true,axis:i,offset});
 },cut.enabled&&cut.axis===i))}</View>
 {inputs('offset')}
 <View style={s.row}>{btn('Áp dụng',()=>setCut({...cut,enabled:true,offset:num('offset')}),true,!Number.isFinite(num('offset')))}
 {btn('Đảo phía',()=>setCut({...cut,reverse:!cut.reverse}),false,!cut.enabled)}
 {btn('Tắt',()=>setCut({...cut,enabled:false}),false,!cut.enabled)}</View>
 {cut.enabled&&(capInfo.message?<Text style={s.small}>{capInfo.message}</Text>:<Text style={s.text}>Diện tích vật liệu tại mặt cắt    {areaText(capInfo.areas.filter(c=>!hidden.includes(c.id)).reduce((n,c)=>n+c.areaMm2,0),prefs.unit)}</Text>)}
 <Text style={s.small}>Phần tô cam là vật liệu bị cắt, lòng rỗng để trống. Chỉ ẩn phần nằm ngoài mặt phẳng. Hình học và tệp xuất không thay đổi.</Text>
 </>}
 {tab===7&&<>
 <Text style={s.title}>Bản vẽ kỹ thuật</Text>
 {btn(items.drawing?'Mở bản vẽ ('+items.drawing.sheets.length+' trang)':'Lập bản vẽ tất cả khối',()=>projectDrawing(),true,!bodies.length)}
 {current&&btn('Trang riêng cho '+current.name,()=>projectDrawing(current.bodyId))}
 <Text style={s.small}>Bản vẽ lưu cùng dự án và chiếu lại từ mô hình mỗi lần mở. Xuất PDF nhiều trang, SVG và DXF. DXF giữ đường tròn, cung, elip; PDF và SVG chia đường cong thành đoạn ngắn lệch khoảng 0,02 mm.</Text>
 {btn('Nhập STEP, BREP, STL',()=>void importCad())}
 <Text style={s.small}>Tệp nhập tối đa 512 KB. STL chỉ có lưới tam giác. Thể tích lưới hở không đáng tin cậy.</Text>
 <Text style={s.title}>Xuất tất cả khối</Text>
 <View style={s.row}>{['step','brep','stl'].map(format=>btn(format.toUpperCase(),()=>{lock(true);statusTo('Đang xuất tệp…');post({type:'cadExport',format})},false,!bodies.length))}</View>
 </>}
 {tab===6&&<>
 {btn('Thư viện dự án',()=>void showLibrary(),true)}
 <Text style={s.small}>Tên dự án</Text>
 <TextInput style={s.input} accessibilityLabel="Tên dự án" maxLength={64} value={projectName} onChangeText={rename} onEndEditing={()=>{
   const name=projectName.trim()||'Thiết kế của tôi';rename(name);if(projectId)library.rename(projectId,name).then(e=>rename(e.name)).catch(()=>Alert.alert('Không lưu được tên'));
 }}/>
 <Text style={s.small}>{status}</Text>
 <Pressable style={s.button} disabled={busy&&!initial} onPress={close}><Text style={s.text}>Mở chế độ cơ bản</Text></Pressable>
 <Text style={s.title}>Tệp My3D đầy đủ CAD</Text>
 <View style={s.row}>{btn('Lưu tệp My3D',()=>void saveCadFile(),true,!steps.length&&!guides.length&&!draft.strokes.length&&!draft.plane)}{btn('Mở tệp My3D',()=>void openCadFile())}</View>
 <Text style={s.small}>Tệp lưu tên, đơn vị mm, toàn bộ bước lịch sử và dữ liệu nhập để dựng lại ngoại tuyến. Mở tệp tạo dự án mới; tệp hỏng không làm thay đổi dự án đang mở.</Text>
 <Text style={s.title}>Dự án khác</Text>
 <View style={s.row}>{btn('Dự án mới',()=>void newProject())}{btn('Chép từ bản cơ bản',()=>void newProject(imported()),false,project.solids.length>128)}</View>
 <Text style={s.small}>Mỗi dự án tự lưu riêng trên máy. Đổi dự án không làm mất lịch sử của dự án khác.</Text>
 <Text style={s.title}>Phiên bản</Text>
 {btn('Lưu phiên bản ngay',()=>void saveVersion(),false,!projectId)}
 {!versions.length&&<Text style={s.small}>Chưa có phiên bản. Phiên bản được tạo tự động khi lưu cách nhau từ 10 phút.</Text>}
 {versions.map(v=><View key={v.id} style={[s.row,{alignItems:'center'}]}>
   <Text style={[s.small,{flex:1}]}>{new Date(v.savedAt).toLocaleString('vi-VN')} • {v.stepCount} bước{!v.full?' • Chỉ có các bước CAD':''}{v.label?' • '+v.label:''}</Text>
   {btn('Khôi phục',()=>restoreVersion(v))}
 </View>)}
 <Text style={s.small}>Giữ tối đa 10 phiên bản mỗi dự án để tiết kiệm bộ nhớ máy.</Text>
 </>}
 </ScrollView>
 </View>}
 {libraryEntries&&<Modal visible animationType="slide" onRequestClose={()=>setLibrary(undefined)}><ProjectLibraryScreen entries={libraryEntries} trash={trashEntries} folders={folders} thumbs={thumbs} activeId={projectId} busy={busy}
   onCreateFolder={name=>void libraryTask(()=>library.createFolder(name))} onRenameFolder={(id,name)=>void libraryTask(()=>library.renameFolder(id,name))}
   onDeleteFolder={id=>void libraryTask(()=>library.deleteFolder(id))} onMove={(id,folder)=>void libraryTask(()=>library.moveToFolder(id,folder))}
   onOpen={id=>void openProject(id)} onCreate={()=>void newProject()} onImport={()=>void openCadFile()} onClose={()=>setLibrary(undefined)}
   onDuplicate={id=>void libraryTask(()=>library.duplicate(id))} onTrash={id=>void libraryTask(()=>library.trash(id))}
   onRestore={id=>void libraryTask(()=>library.restore(id))} onDeleteForever={id=>void libraryTask(()=>library.remove(id))} onEmptyTrash={()=>void libraryTask(()=>library.emptyTrash())}
   onRename={(id,name)=>void libraryTask(async()=>{const e=await library.rename(id,name);if(id===projectId)rename(e.name)})}/></Modal>}
 {drawing?.data&&<Modal visible onRequestClose={()=>setDrawing(undefined)}><DrawingPreview initial={drawing.doc} page={drawing.page} data={drawing.data} project={(sources,refs)=>post({type:'cadDrawing',sources,refs})} save={doc=>updateItems({...items,drawing:doc})} close={()=>setDrawing(undefined)}/></Modal>}
 <Modal transparent visible={!!measuring} onRequestClose={()=>setMeasuring(null)}><ScrollView style={{backgroundColor:'#0009'}} contentContainerStyle={{flexGrow:1,alignItems:'center',justifyContent:'center'}}>{measuring&&<CadNumpad title={measuring.title} unit="mm" allowNegative={false} initialValueMm={measuring.value} onCancel={()=>setMeasuring(null)} onConfirm={v=>{if(updateDraft(d=>setMeasure(d,measuring.stroke,measuring.key,v,'s'+Date.now().toString(36))))setMeasuring(null)}}/>}</ScrollView></Modal>
 <Modal transparent visible={!!sizing} onRequestClose={()=>setSizing(null)}><ScrollView style={{backgroundColor:'#0009'}} contentContainerStyle={{flexGrow:1,alignItems:'center',justifyContent:'center'}}>{sizing&&<CadNumpad title={sizing.title} unit="mm" allowNegative={false} initialValueMm={sizing.value} variables={varResult.values} onCancel={()=>setSizing(null)} onConfirm={v=>{const q=sizing;setSizing(null);resizeTo(q.bodyId,q.key,v)}}/>}</ScrollView></Modal>
 <Modal transparent visible={!!pad} onRequestClose={()=>setPad(undefined)}><ScrollView style={{backgroundColor:'#0009'}} contentContainerStyle={{flexGrow:1,alignItems:'center',justifyContent:'center'}}>{pad&&<CadNumpad title={labels[pad]} unit="mm" allowNegative initialValueMm={num(pad)||0} onCancel={()=>setPad(undefined)} onConfirm={v=>{setValues({...values,[pad]:String(v)});setPad(undefined)}}/>}</ScrollView></Modal>
 </View></InkContext.Provider>
}
// Kiểu giao diện theo bảng màu; dựng sẵn cho cả hai chủ đề.
const makeStyles=(p:Palette)=>StyleSheet.create({
 float:{backgroundColor:p.surface,borderRadius:14,borderColor:p.border,borderWidth:StyleSheet.hairlineWidth,elevation:5,shadowColor:'#475569'},
 top:{position:'absolute',left:12,right:12,top:10,flexDirection:'row',gap:10,alignItems:'center'},
 horizontal:{flexDirection:'row',alignItems:'center',paddingHorizontal:3},
 action:{width:46,height:46,justifyContent:'center',alignItems:'center',borderRadius:10},
 caption:{width:64,height:66,gap:5},captionText:{fontSize:11,fontWeight:'600',color:p.ink},
 chosen:{backgroundColor:p.chosen},pressed:{backgroundColor:p.pressed},
 project:{flexDirection:'row',alignItems:'center',paddingHorizontal:10,gap:8,minHeight:46,flexShrink:1},
 mark:{backgroundColor:blue,borderRadius:8,width:30,height:30,alignItems:'center',justifyContent:'center'},
 brand:{fontSize:17,fontWeight:'800',color:p.inkStrong},name:{flexShrink:1,maxWidth:220,fontSize:14,fontWeight:'500',color:p.inkMuted},
 primary:{backgroundColor:blue,paddingHorizontal:14,minHeight:46,flexDirection:'row',alignItems:'center',borderRadius:13,gap:7,elevation:3},
 white:{fontSize:14,color:'#fff',fontWeight:'600'},
 info:{position:'absolute',bottom:16,alignSelf:'center',paddingVertical:12,paddingHorizontal:18},
 panel:{position:'absolute',overflow:'hidden'},panelHeader:{paddingLeft:16,paddingRight:4,borderBottomWidth:1,borderColor:p.divider,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
 row:{flexDirection:'row',flexWrap:'wrap',gap:6},title:{color:p.inkStrong,fontWeight:'700',fontSize:17},small:{color:p.inkMuted,fontSize:12,lineHeight:18},text:{color:p.ink,fontSize:13,fontWeight:'500'},
 button:{backgroundColor:p.button,minHeight:44,paddingHorizontal:12,borderRadius:10,justifyContent:'center',alignItems:'center'},active:{backgroundColor:blue},
 input:{color:p.inputInk,backgroundColor:p.input,fontSize:15,padding:10,minHeight:44,borderRadius:9}
});
const STYLES={light:makeStyles(LIGHT),dark:makeStyles(DARK)};
