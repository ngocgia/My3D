import React from 'react';
import {Image,View,Pressable,ScrollView,Text,StyleSheet,useWindowDimensions} from 'react-native';
import type {Palette} from './theme';

const icons={
  cube:require('../assets/tools/cube.png'),
  down:require('../assets/tools/down.png'),
  close:require('../assets/tools/close.png'),
  undo:require('../assets/tools/undo.png'),
  redo:require('../assets/tools/redo.png'),
  sketch:require('../assets/tools/sketch.png'),
  add:require('../assets/tools/add.png'),
  edit:require('../assets/tools/edit.png'),
  move:require('../assets/tools/move.png'),
  history:require('../assets/tools/history.png'),
  items:require('../assets/tools/items.png'),
  share:require('../assets/tools/share.png'),
  fit:require('../assets/tools/fit.png'),
  grid:require('../assets/tools/grid.png'),
  ruler:require('../assets/tools/ruler.png'),
  home:require('../assets/tools/home.png'),
  check:require('../assets/tools/check.png'),
  search:require('../assets/tools/search.png'),
  section:require('../assets/tools/section.png'),
  more:require('../assets/tools/more.png'),
  line:require('../assets/tools/line.png'),
  rectangle:require('../assets/tools/rectangle.png'),
  circle:require('../assets/tools/circle.png'),
  polygon:require('../assets/tools/polygon.png'),
  extrude:require('../assets/tools/extrude.png'),
};
type Glyph=keyof typeof icons;
export function GlyphImage({name,color,size=22}:{name:Glyph;color:string;size?:number}){
 return <Image accessible={false} source={icons[name]} style={{width:size,height:size,tintColor:color}}/>;
}
const panelIcons:Record<string,Glyph>={
 'Đoạn thẳng':'line','Đa giác':'polygon','Chữ nhật':'rectangle','Tròn':'circle',
 'Cung ba điểm':'sketch','Cung theo tâm':'sketch','Đùn':'extrude','Cắt đoạn thừa':'edit',
 'Phác thảo':'sketch','Thư viện dự án':'items','Hoàn tác nét':'undo','Di chuyển':'move'
};
export function PanelGlyph({label,color}:{label:string;color:string}){
 const name=panelIcons[label];
 return Object.prototype.hasOwnProperty.call(panelIcons,label)?<GlyphImage name={name} color={color} size={18}/>:null;
}
type Props={
 palette:Palette;project:string;tab:number;flipped:boolean;open:(n:number)=>void;
 library:()=>void;undo:()=>void;redo:()=>void;canUndo:boolean;canRedo:boolean;
 fit:()=>void;grid:boolean;toggleGrid:()=>void;section:boolean;done:()=>void;
};
export function TabletChrome(p:Props){
 const {width,height}=useWindowDimensions(),{palette:c,flipped,tab,open}=p;
 const main=flipped?'right':'left',extra=flipped?'left':'right',sketch=tab===1;
 const labels=width>=850&&tab<0, small=height<540, edge=8;
 const face={backgroundColor:c.surface,borderColor:c.border};
 const stack=[s.stack,face];
 function group(children:React.ReactNode,opposite=false){
  const align=opposite?!flipped:flipped;
  return <View style={{alignItems:align?'flex-end':'flex-start'}}>
   <View pointerEvents="none" style={[stack,{elevation:0,position:'absolute',top:0,bottom:0,[align?'right':'left']:0}]}/>
   {children}
  </View>;
 }
 const horizontal=flipped?'row-reverse':'row';
 function key(name:Glyph,title:string,run:()=>void,on=false,disabled=false,caption=false,opposite=false){
  const show=labels&&caption;
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{selected:on,disabled}}
    disabled={disabled} onPress={run} style={({pressed})=>[s.key,show&&{width:'auto',gap:5},{flexDirection:opposite?(flipped?'row':'row-reverse'):horizontal,opacity:disabled ? .34 : pressed ? .62 : 1}]}>
    <View style={[s.tile,on&&{backgroundColor:c.chosen}]}>
     <GlyphImage name={name} color={on?c.accent:c.icon} size={name==='cube'?25:22}/>
    </View>
    {show&&<View style={[s.tag,face]}>
     <Text maxFontSizeMultiplier={1.14} numberOfLines={1} style={[s.title,{color:c.inkStrong}]}>{title}</Text>
    </View>}
  </Pressable>;
 }
 const headerWidth=sketch?width-16:Math.min(470,width-(width>=650?310:120));
 return <>
  <View style={[s.header,face,{maxWidth:headerWidth}]}>
   {sketch&&key('undo','Hoàn tác',p.undo,false,!p.canUndo)}
   {sketch&&key('redo','Làm lại',p.redo,false,!p.canRedo)}
   {width>=460&&key('home','Thư viện dự án',p.library)}
   <Pressable accessibilityLabel="Dự án" accessibilityRole="button" onPress={()=>open(6)} style={s.project}>
    <Text numberOfLines={1} style={[s.title,{color:c.inkStrong,flexShrink:1}]}>{p.project||'My3D'}</Text>
    <View style={[s.arrow,{backgroundColor:c.button}]}><GlyphImage name="down" color={c.icon} size={13}/></View>
   </Pressable>
   <Pressable accessibilityRole="button" accessibilityLabel={sketch?'Xong':'Nhập và xuất'} onPress={sketch?p.done:()=>open(7)} style={s.shareHit}>
    <View style={[s.share,{backgroundColor:c.accent}]}><Text style={[s.title,{color:'white'}]}>{sketch?'Xong':'Xuất'}</Text></View>
   </Pressable>
   {width>=540&&key('more','Tùy chọn dự án',()=>open(6))}
  </View>
  {!sketch&&<>
   <View style={[s.dock,{[main]:edge,top:10}]}>{group(<>
    {key('cube','Dự án',()=>open(6),tab===6,false,true)}
    {key('items','Vật thể',()=>open(5),tab===5,false,true)}
   </>)}</View>
   <View style={[s.dock,{[extra]:edge,top:10,gap:8,alignItems:flipped?'flex-start':'flex-end'}]}>
    <View style={stack}>
     {key('home','Vừa khung',p.fit)}
     <Pressable accessibilityRole="button" accessibilityLabel="Bật hoặc tắt lưới" accessibilityState={{selected:p.grid}} onPress={p.toggleGrid} style={s.tile}>
      <GlyphImage name="grid" color={p.grid?c.icon:c.iconOff} size={17}/>
      <Text style={{color:p.grid?c.ink:c.iconOff,fontSize:11,fontWeight:'600'}}>mm</Text>
     </Pressable>
     {key('fit','Góc nhìn',()=>open(8),tab===8)}
    </View>
    {group(key('history','Lịch sử',()=>open(4),tab===4,false,true,true),true)}
   </View>
   <View pointerEvents="box-none" style={[s.dock,{[main]:edge,top:106,bottom:small?61:158,justifyContent:'center',alignItems:flipped?'flex-end':'flex-start'}]}>
    <ScrollView style={{flexGrow:0,width:labels?163:46}} contentContainerStyle={{alignItems:flipped?'flex-end':'flex-start',gap:8,paddingVertical:2}} showsVerticalScrollIndicator={false}>
     {group(key('search','Tìm vật thể',()=>open(5),false,false,true))}
     {group(<>
      {key('sketch','Phác thảo',()=>open(1),false,false,true)}
      {key('add','Thêm',()=>open(0),tab===0,false,true)}
      {key('move','Biến đổi',()=>open(3),tab===3,false,true)}
      {key('edit','Công cụ',()=>open(2),tab===2,false,true)}
     </>)}
     {small&&modes()}
    </ScrollView>
   </View>
   {!small&&<View style={[s.dock,{[main]:edge,bottom:62}]}>{modes()}</View>}
  </>}
  {!sketch&&<View style={[s.dock,{[main]:edge,bottom:8,flexDirection:horizontal,gap:6}]}>
   <View style={stack}>{key('undo','Hoàn tác',p.undo,false,!p.canUndo)}</View>
   <View style={stack}>{key('redo','Làm lại',p.redo,false,!p.canRedo)}</View>
  </View>}
 </>;
 function modes(){return group(<>
   {key('section','Mặt cắt',()=>open(8),p.section,false,true)}
   {key('ruler','Đo lường',()=>open(9),tab===9,false,true)}
 </>)}
}
const s=StyleSheet.create({
 dock:{position:'absolute'},stack:{width:46,borderWidth:StyleSheet.hairlineWidth,borderRadius:10,elevation:3,shadowColor:'#121720'},
 header:{position:'absolute',top:10,alignSelf:'center',alignItems:'center',flexDirection:'row',borderWidth:StyleSheet.hairlineWidth,borderRadius:11,elevation:4,shadowColor:'#121720',paddingHorizontal:3},
 key:{height:44,width:44,alignItems:'center'},tile:{width:44,height:44,borderRadius:9,justifyContent:'center',alignItems:'center'},
 tag:{borderRadius:7,paddingHorizontal:9,paddingVertical:7,borderWidth:StyleSheet.hairlineWidth,elevation:2,shadowColor:'#151922',minWidth:45,maxWidth:112,alignItems:'center'},
 title:{fontWeight:'600',fontSize:14,lineHeight:19},project:{paddingHorizontal:7,flexDirection:'row',alignItems:'center',gap:10,flexShrink:1,height:44},
 arrow:{width:22,height:22,borderRadius:11,alignItems:'center',justifyContent:'center'},
 shareHit:{height:44,justifyContent:'center',paddingHorizontal:4},share:{borderRadius:7,paddingHorizontal:14,paddingVertical:7}
});
