import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {advance, affectedLocks, emptyHistory, MAX_EDITS} from '../src/editHistory.ts';
import {parseMy3dFile,serializeCadDocument} from '../src/cadFile.ts';
import {setSuppressed,setStop,withParams} from '../src/historyOps.ts';
import {renameBody,setBodyLocked,displayName} from '../src/itemState.ts';
import {applyFormulas,evaluateVariables,setFromText} from '../src/paramVars.ts';

const {document:doc}=parseMy3dFile(readFileSync('docs/cad05/Thu05.my3d','utf8'));
const {steps,items}=doc;
const original={steps,variables:items.variables};
const edited={steps:applyFormulas(steps,{rong:50}).steps,variables:[{name:'rong',expr:'50'}]};
const locked=setBodyLocked(items,'hop',true);

test('Hoàn tác sửa bước đầu giữ đủ năm bước và dữ liệu nhập, làm lại khôi phục cả biến',()=>{
  assert.equal(steps.length,5);
  assert.equal(edited.steps[0].width,50);
  assert.equal(edited.steps[0].depth,40);
  let history=advance(emptyHistory(),original,'edit');
  const previous=history.past.at(-1);
  assert.equal(previous.steps[0].width,40);
  assert.equal(previous.steps[4],edited.steps[4]);
  history=advance(history,edited,'undo');
  assert.deepEqual(history.future.at(-1),edited);
  assert.equal(previous.variables[0].expr,'40');
  const redo=advance(history,previous,'redo');
  assert.deepEqual(redo.past,[original]);
  assert.deepEqual(redo.future,[]);
  assert.deepEqual(advance(history,original,'edit').future,[]);
});

test('Giới hạn bộ nhớ, không để lẫn thao tác khi đổi dự án hoặc phục hồi',()=>{
  let h=emptyHistory();
  for(let i=0;i<MAX_EDITS+20;i++)h=advance(h,original,'edit');
  assert.equal(h.past.length,MAX_EDITS);
  assert.deepEqual(emptyHistory(),{past:[],future:[]});
  assert.deepEqual(advance(emptyHistory(),original,'undo'),emptyHistory());
});

test('Khóa chặn chỉnh trực tiếp, biến, sửa trụ khoét, xóa, dịch, tắt bước và điểm dừng',()=>{
  const blocked=next=>affectedLocks(steps,next,locked,['hop','nhap:nhap:0']);
  const altered=steps.map((s,i)=>i===1?withParams(s,{width:12}):s);
  for(const next of [edited.steps,altered,steps.slice(0,3),setSuppressed(steps,'lo',true),setStop(steps,0),
    [...steps,{type:'delete',bodyId:'hop',id:'x'}],[...steps,{type:'transform',id:'m',bodyIds:['hop','nhap:nhap:0'],copy:false}]]){
    assert.deepEqual(blocked(next),['hop']);
  }
  assert.deepEqual(blocked(steps.slice(0,4)),[]);
  assert.deepEqual(blocked([...steps,{id:'b',type:'transform',bodyIds:['hop'],copy:true}]),[]);
  assert.deepEqual(affectedLocks(steps,edited.steps,items,['hop']),[]);
  assert.deepEqual(affectedLocks(edited.steps,steps,locked,['hop']),['hop']);
});

test('Khóa bản sao bảo vệ nguồn trước lúc sao chép, cho sửa nguồn ở bước sau',()=>{
  const copy={id:'c',type:'transform',bodyIds:['hop'],copy:true};
  const old=[...steps,copy], meta=setBodyLocked(items,'c:body:0',true);
  assert.deepEqual(affectedLocks(old,[...edited.steps,copy],meta,['c:body:0']),['c:body:0']);
  assert.deepEqual(affectedLocks(old,[...old,{type:'delete',bodyId:'hop',id:'x'}],meta,['c:body:0']),[]);
});

test('Tên vật thể theo mã khối giữ qua sửa biến, hoàn tác và xuất nhập cùng nét và hình phụ',()=>{
  const named=renameBody(items,'hop','Đế giữ ống');
  const before=advance(emptyHistory(),original,'edit').past.at(-1);
  for(const state of [edited,before]){
    const text=serializeCadDocument({...doc,steps:state.steps,items:{...named,variables:state.variables}});
    const opened=parseMy3dFile(text).document;
    assert.equal(displayName(opened.items,{bodyId:'hop',name:'Khối hộp'}),'Đế giữ ống');
    assert.equal(opened.items.constructs.length,2);
    assert.equal(opened.sketch.strokes.length,2);
    assert.equal(opened.steps.length,5);
  }
});

test('Liên kết hai kích thước, mở tệp Android và phát hiện biến phụ thuộc vòng',()=>{
  const created=[{name:'rong',expr:'40'}];
  const box=setFromText({...steps[0],exprs:undefined},{width:'rong',depth:'rong - 10'},evaluateVariables(created).values);
  const saved=parseMy3dFile(readFileSync('docs/cad05/De05.my3d','utf8')).document;
  assert.deepEqual(saved.items.variables,created);
  assert.deepEqual(saved.steps[0].exprs,box.exprs);
  assert.equal(saved.items.bodies.hop.name,'De05');
  const changed=evaluateVariables([{name:'rong',expr:'50'}]);
  const result=applyFormulas(saved.steps,changed.values);
  assert.deepEqual(result.errors,{});
  assert.deepEqual([result.steps[0].width,result.steps[0].depth],[50,40]);
  const cycle=evaluateVariables([{name:'rong',expr:'sau + 10'},{name:'sau',expr:'rong - 10'}]);
  assert.match(cycle.errors.rong,/Vòng phụ thuộc/);
  assert.match(cycle.errors.sau,/Vòng phụ thuộc/);
  assert.equal(cycle.values.rong,undefined);
});
