import React,{useMemo,useState} from 'react';
import {View,Text,Pressable,StyleSheet,ScrollView,Alert} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {WebView} from 'react-native-webview';
import {File,Paths} from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type {ProjectedDrawing2D} from './cad/kernelInterface';
import {layoutDrawing,svg,dxf,pdf,scaleLabel} from './drawing';

export function DrawingPreview({views,close}:{views:ProjectedDrawing2D[];close:()=>void}){
 const [paper,setPaper]=useState<'A4'|'A3'>('A4');
 const [hidden,toggle]=useState(true);
 const [selection,select]=useState(-1);
 const [busy,setBusy]=useState(false);
 const layout=useMemo(()=>layoutDrawing(views,paper,hidden,selection),[views,paper,hidden,selection]);
 const source=useMemo(()=>({html:'<!doctype html><html lang="vi"><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#e7edf4}svg{display:block;width:100vw;height:100vh}</style>'+svg(layout)+'</html>'}),[layout]);
 async function share(format:'pdf'|'svg'|'dxf'){
   if(busy)return;
   setBusy(true);
   try{
     const file=new File(Paths.cache,'My3D-'+Date.now()+'.'+format);
     file.write(format==='pdf'?pdf(layout):format==='svg'?svg(layout):dxf(views[selection],hidden));
     await Sharing.shareAsync(file.uri,{dialogTitle:'Xuất bản vẽ',mimeType:format==='pdf'?'application/pdf':format==='svg'?'image/svg+xml':'application/dxf'});
   }catch{Alert.alert('Không thể xuất bản vẽ','Hãy kiểm tra bộ nhớ trên thiết bị.')}
   finally{setBusy(false)}
 }
 const btn=(title:string,run:()=>void,on=false)=><Pressable accessibilityRole="button" key={title} onPress={run} disabled={busy} style={[s.button,on&&s.on]}><Text style={{color:on?'white':'#21344e',fontWeight:'600'}}>{title}</Text></Pressable>;
 return <SafeAreaView style={{flex:1,backgroundColor:'#fff'}}>
   <ScrollView style={{flexGrow:0}} horizontal contentContainerStyle={s.row}>
     {btn('‹ Về mô hình',close)}
     {['Ba hình chiếu','Đứng','Bằng','Cạnh phải'].map((name,i)=>btn(name,()=>select(i-1),selection===i-1))}
     {btn('Nét khuất',()=>toggle(!hidden),hidden)}
   </ScrollView>
   <WebView<object> source={source} originWhitelist={['about:blank']} javaScriptEnabled={false} style={{flex:1,backgroundColor:'#e7edf4'}}/>
   <ScrollView style={{flexGrow:0}} horizontal contentContainerStyle={s.row}>
     {btn('A4',()=>setPaper('A4'),paper==='A4')}{btn('A3',()=>setPaper('A3'),paper==='A3')}
     <Text style={{color:'#435469'}}>Góc thứ nhất  •  {scaleLabel(layout)}  •  mm</Text>
     {btn('Xuất PDF',()=>void share('pdf'),true)}
     {btn('SVG',()=>void share('svg'))}
     {selection<0?<Text style={{color:'#56677c'}}>Chọn một hình chiếu để xuất DXF</Text>:btn('DXF 1:1',()=>void share('dxf'))}
   </ScrollView>
 </SafeAreaView>
}
const s=StyleSheet.create({
 row:{gap:8,padding:10,alignItems:'center'},button:{paddingHorizontal:14,minHeight:44,borderRadius:10,justifyContent:'center',backgroundColor:'#eaf0f7'},on:{backgroundColor:'#086dda'}
});
