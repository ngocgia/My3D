import React, {useState} from 'react';
import {Pressable, Text, View} from 'react-native';
import {createEmptySketch, snapSketchPoint} from './cad/sketch';

type Point = [number,number];
export function SketchPad({points,add}:{points:Point[];add:(point:Point)=>void}){
  const [{width,height},resize]=useState({width:0,height:0});
  const [step,setStep]=useState(5);
  const unit=28/step;
  const ox=width/2,oy=height/2;
  const nx=Math.ceil(width/56),ny=Math.ceil(height/56);
  return <View style={{position:'absolute',inset:0,top:64,backgroundColor:'#f4f6f9'}}>
    <Pressable style={{flex:1,overflow:'hidden'}} accessibilityLabel="Lưới vẽ đa giác"
      onLayout={({nativeEvent:{layout}})=>resize({width:layout.width,height:layout.height})}
      onPress={({nativeEvent:{locationX,locationY}})=>{
        if(points.length>=256)return;
        const cursor={x:(locationX-ox)/unit,y:(oy-locationY)/unit};
        const sketch=createEmptySketch();
        sketch.points=points.map(([x,y],i)=>({x,y,id:String(i)}));
        const {point}=snapSketchPoint(cursor,sketch,{gridStepMm:step,snapRadiusMm:step*.72});
        if(!points.some(([x,y])=>x===point.x&&y===point.y))add([point.x,point.y]);
      }}>
      <View pointerEvents="none" style={{position:'absolute',inset:0}}>
      {Array.from({length:2*nx+1},(_,i)=><View key={'v'+i} style={{position:'absolute',height,width:1,left:ox+28*(i-nx),backgroundColor:i===nx?'#49b497':'#d4dce6'}}/>)}
      {Array.from({length:2*ny+1},(_,i)=><View key={'h'+i} style={{position:'absolute',width,height:1,top:oy+28*(i-ny),backgroundColor:i===ny?'#cc7272':'#d4dce6'}}/>)}
      {points.map(([x,y],i)=>{
        const [u,v]=points[(i+1)%points.length];
        const length=Math.hypot(u-x,v-y)*unit;
        return <React.Fragment key={i}>
          {(i<points.length-1||points.length>2)&&<View style={{position:'absolute',height:3,width:length,left:ox+(x+u)*unit/2-length/2,top:oy-(y+v)*unit/2-1.5,transform:[{rotate:Math.atan2(y-v,u-x)+'rad'}],backgroundColor:i===points.length-1?'#ffbc69':'#0d72da'}}/>}
          <View style={{position:'absolute',left:ox+x*unit-5,top:oy-y*unit-5,width:10,height:10,borderRadius:5,backgroundColor:'#0763bf'}}/>
        </React.Fragment>
      })}
      </View>
    </Pressable>
    <View style={{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:10}}>
      <Text style={{flex:1,color:'#3b5166'}}>Chạm để thêm đỉnh • Nét cam khép kín hình</Text>
      {[1,5,10,25].map(n=><Pressable key={n} onPress={()=>setStep(n)} style={{paddingVertical:14,paddingHorizontal:6}}><Text style={{color:n===step?'#006bd4':'#52677b'}}>{n} mm</Text></Pressable>)}
    </View>
  </View>
}
