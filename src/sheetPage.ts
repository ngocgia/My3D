// Trang web nhỏ hiển thị một trang bản vẽ: một ngón dời trang, hoặc kéo mục đang chọn, hai ngón thu phóng, chạm để chọn.
// Toạ độ gửi về ứng dụng tính bằng mm giấy, gốc ở góc dưới trái.
export const sheetPageHtml = `<!doctype html><html lang="vi"><head><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"><style>
html,body{margin:0;height:100%;overflow:hidden;background:#dfe6ee;touch-action:none;user-select:none;-webkit-user-select:none}
#p{position:absolute;left:0;top:0;box-shadow:0 2px 12px rgba(20,38,58,.25)}svg{display:block}
</style></head><body><div id="p"></div><script>
(function(){
var box=document.getElementById('p'),W=0,H=0,k=1,x=0,y=0,sel='',ptr={},start=null,drag=null,tap=null,far=false;
function send(m){window.ReactNativeWebView.postMessage(JSON.stringify(m))}
function place(){box.style.left=x+'px';box.style.top=y+'px';var s=box.firstChild;if(s){s.setAttribute('width',W*k);s.setAttribute('height',H*k)}}
function fit(){k=Math.min((innerWidth-16)/W,(innerHeight-16)/H);x=(innerWidth-W*k)/2;y=(innerHeight-H*k)/2;place()}
window.show=function(svg,selected,dots){
  box.innerHTML=svg;sel=selected;drag=null;
  var v=box.firstChild.viewBox.baseVal;
  dots.forEach(function(d){var c=document.createElementNS('http://www.w3.org/2000/svg','circle');c.setAttribute('cx',d[0]);c.setAttribute('cy',v.height-d[1]);c.setAttribute('r',6/k);c.setAttribute('fill','#f08a24');c.setAttribute('fill-opacity','.8');box.firstChild.appendChild(c)});
  if(v.width!==W||v.height!==H){W=v.width;H=v.height;fit()}else place();
};
function list(){return Object.keys(ptr).map(function(i){return ptr[i]})}
function pair(){var l=list();return {d:Math.hypot(l[0].x-l[1].x,l[0].y-l[1].y)||1,cx:(l[0].x+l[1].x)/2,cy:(l[0].y+l[1].y)/2}}
addEventListener('pointerdown',function(e){
  ptr[e.pointerId]={x:e.clientX,y:e.clientY};var n=list().length;
  if(n===1){far=false;var g=e.target.closest&&e.target.closest('[data-id]');tap=g?g.getAttribute('data-id'):null;g=sel&&g?e.target.closest('[data-id="'+sel+'"]'):null;drag=g?{g:g,id:sel,dx:0,dy:0}:null;start={x:e.clientX,y:e.clientY,px:x,py:y}}
  if(n===2){if(drag&&drag.g)drag.g.removeAttribute('transform');drag=null;far=true;var q=pair();start={pinch:q.d,k:k,mx:(q.cx-x)/k,my:(q.cy-y)/k}}
});
addEventListener('pointermove',function(e){
  if(!ptr[e.pointerId]||!start)return;ptr[e.pointerId]={x:e.clientX,y:e.clientY};
  if(start.pinch){if(list().length<2)return;var q=pair();k=Math.max(.2,Math.min(60,start.k*q.d/start.pinch));x=q.cx-start.mx*k;y=q.cy-start.my*k;return place()}
  var dx=e.clientX-start.x,dy=e.clientY-start.y;
  if(!far&&Math.hypot(dx,dy)<8)return;far=true;
  if(drag){drag.dx=dx/k;drag.dy=dy/k;drag.g.setAttribute('transform','translate('+drag.dx+','+drag.dy+')')}
  else{x=start.px+dx;y=start.py+dy;place()}
});
function end(e){
  if(!ptr[e.pointerId])return;delete ptr[e.pointerId];
  if(e.type==='pointerup'&&start&&!start.pinch){
    if(!far)send({type:'tap',x:(e.clientX-x)/k,y:H-(e.clientY-y)/k,id:tap,reach:22/k});
    else if(drag)send({type:'drag',id:drag.id,dx:drag.dx,dy:-drag.dy});
  }else if(drag&&drag.g)drag.g.removeAttribute('transform');
  if(!list().length)start=null;else far=true;
}
addEventListener('pointerup',end);addEventListener('pointercancel',end);
addEventListener('wheel',function(e){var m=(e.clientX-x)/k,n=(e.clientY-y)/k;k=Math.max(.2,Math.min(60,k*Math.exp(-e.deltaY/500)));x=e.clientX-m*k;y=e.clientY-n*k;place()});
addEventListener('resize',function(){if(W)fit()});
send({type:'ready'});
})();
</script></body></html>`;
