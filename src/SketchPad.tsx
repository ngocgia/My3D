import React, {useEffect, useRef, useState} from 'react';
import {Pressable, Text, TextInput, View, type GestureResponderEvent} from 'react-native';
import {createEmptySketch, snapSketchPoint} from './cad/sketch';
import {type Point} from './profiles';
import {describe, elementAt, linePoints, pointOf, type SketchElement} from './sketchConstraints';
import {elementsOf, isDimension, labelAt, layoutLabels, sketchLabels} from './sketchLabels';
import {isClosedKind, isClosed, nearestHandle, strokeVertices, previewVertices, type SketchDraft, type StrokeKind, type StrokeParams} from './sketchDoc';

import type {Palette} from './theme';

type Props = {
  palette: Palette;
  focusId?: string | null;
  points: Point[]; add: (point: Point) => void; kind: StrokeKind; params?: StrokeParams; path: boolean;
  draft: SketchDraft; selected: string | null; onSelect: (id: string | null) => void;
  onMove: (id: string, index: number, point: Point) => void;
  // Chế độ ràng buộc: chạm để chọn phần tử, kéo được mọi điểm.
  constrain?: {picked: SketchElement[]; onPick: (el: SketchElement | null) => void};
  // Nhãn trên hình: chạm biểu tượng để chọn ràng buộc, chạm số đo để nhập giá trị mới.
  labels?: {constraintId: string | null; onConstraint: (id: string | null) => void; onMeasure: (key: string) => void; onRemove: (id: string) => void; onValue: (id: string, value: number) => boolean};
  // Công cụ sửa nét (cắt, kéo dài): nhận vị trí chạm và bán kính bắt theo mm.
  // Các vòng của vùng kín đang chọn, tô viền xanh lá.
  highlight?: Point[][];
  // Vẽ tay: gom các điểm khi kéo, trả về khi nhấc tay để nhận dạng.
  onFreehand?: (raw: Point[]) => void;
  tapTool?: {hint: string; onTap: (at: Point, radiusMm: number) => void};
};
const hints: Record<StrokeKind, string> = {
  line: 'Chạm hai điểm để tạo đoạn thẳng', polyline: 'Chạm các điểm • Lưu nét để kết thúc mà không khép kín',
  polygon: 'Chạm để thêm đỉnh • Nét cam khép kín hình', rectangle: 'Chạm hai góc đối diện',
  circle: 'Chạm tâm và một điểm trên đường tròn', ellipse: 'Chạm tâm và góc khung bao',
  arc3: 'Chạm điểm đầu, một điểm trên cung và điểm cuối', arcCenter: 'Chạm tâm rồi điểm đầu cung • Góc quét nhập ở bảng',
  rectCenter: 'Chạm tâm rồi một góc', rect3: 'Chạm hai điểm của một cạnh, điểm thứ ba định chiều cao',
  regular: 'Chạm tâm rồi một đỉnh • Số cạnh nhập ở bảng', slot: 'Chạm hai tâm cung • Bề rộng nhập ở bảng',
  spline: 'Chạm các điểm đường cong đi qua • Lưu nét để kết thúc', bezier: 'Chạm điểm đầu, hai tay nắm, rồi điểm cuối',
};
// Một đoạn thẳng vẽ bằng View xoay, dùng cho cả nét đang vẽ và nét đã lưu.
function Segment({a, b, ox, oy, unit, color, width = 3}: {a: Point; b: Point; ox: number; oy: number; unit: number; color: string; width?: number}) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) * unit;
  return <View style={{position: 'absolute', height: width, width: length, left: ox + (a[0] + b[0]) * unit / 2 - length / 2, top: oy - (a[1] + b[1]) * unit / 2 - width / 2,
    transform: [{rotate: Math.atan2(a[1] - b[1], b[0] - a[0]) + 'rad'}], backgroundColor: color}} />;
}
export function SketchPad({palette, focusId, points, add, kind, params, path, draft, selected, onSelect, onMove, constrain, tapTool, highlight, onFreehand, labels}: Props) {
  const blue = palette.name === 'dark' ? '#82baff' : '#145bcc';
  const closedKind = isClosedKind(kind);
  const vertices = path ? points : previewVertices(kind, points, params);
  const [{width, height}, resize] = useState({width: 0, height: 0});
  const [step, setStep] = useState(5);
  // Điểm đang kéo được xem trước tại chỗ, chỉ ghi vào bản phác thảo khi nhấc tay.
  const [drag, setDrag] = useState<{id: string; index: number; at: Point} | null>(null);
  const start = useRef<{x: number; y: number} | null>(null);
  const [ink, setInk] = useState<Point[]>([]);
  // Cố định tâm trong lúc kéo để con trỏ và tọa độ trên lưới luôn trùng nhau.
  const [focus] = useState(() => {
    const stroke = draft.strokes.find(s => s.id === focusId);
    if (!stroke) return null;
    const pts = strokeVertices(stroke);
    if (!pts.length) return null;
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs)-x, h = Math.max(...ys)-y;
    return { x:x+w/2, y:y+h/2, w, h };
  });
  const [fit,setFit] = useState(!!focus);
  const unit = fit && focus ? Math.max(.00001,Math.min(28,width*.72/Math.max(1,focus.w),height*.72/Math.max(1,focus.h))) : 28 / step;
  const pitch = step * unit * Math.max(1,Math.ceil(18/(step*unit)));
  const ox = width / 2 - (focus?.x??0)*unit, oy = height / 2 + (focus?.y??0)*unit;
  const gx = Math.round(-ox/pitch), gy = Math.round(-oy/pitch);
  const nx = Math.ceil(width / (2*pitch))+1, ny = Math.ceil(height / (2*pitch))+1;
  function toMm(e: GestureResponderEvent) { return {x: (e.nativeEvent.locationX - ox) / unit, y: (oy - e.nativeEvent.locationY) / unit}; }
  function snap(cursor: {x: number; y: number}): Point {
    const sketch = createEmptySketch();
    sketch.points = [...points, ...draft.strokes.flatMap(s => s.points)].map(([x, y], i) => ({x, y, id: String(i)}));
    const {point} = snapSketchPoint(cursor, sketch, {gridStepMm: step, snapRadiusMm: step * .72});
    return [point.x, point.y];
  }
  const shown = draft.strokes.map(s => drag && s.id === drag.id ? {...s, points: s.points.map((p, i) => i === drag.index ? drag.at : p)} : s);
  const boxes = path || points.length || tapTool || onFreehand || !labels ? [] : layoutLabels(sketchLabels({...draft, strokes: shown}, selected), ([x, y]) => [ox + x * unit, oy - y * unit]);
  const chosen = labels && draft.constraints?.find(c => c.id === labels.constraintId);
  const marked = [...(constrain?.picked ?? []), ...(chosen ? elementsOf(chosen) : [])].filter((el, i, all) => all.findIndex(x => x.id === el.id) === i);
  const value = chosen && isDimension(chosen) ? Number(('valueDeg' in chosen ? chosen.valueDeg : 'valueMm' in chosen ? chosen.valueMm : 0).toFixed(4)) : null;
  const [typed, setTyped] = useState('');
  useEffect(() => setTyped(value === null ? '' : String(value).replace('.', ',')), [chosen?.id, value]);
  const typedValue = typed.trim() ? Number(typed.replace(',', '.')) : NaN;
  return <View style={{position: 'absolute', inset: 0, top: 64, backgroundColor: palette.canvas}}>
    <View style={{flex: 1}}>
    <View style={{flex: 1, overflow: 'hidden'}} accessibilityLabel="Lưới phác thảo"
      onLayout={({nativeEvent: {layout}}) => resize({width: layout.width, height: layout.height})}
      onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
      onResponderGrant={e => {
        start.current = {x: e.nativeEvent.locationX, y: e.nativeEvent.locationY};
        if (onFreehand) { const c = toMm(e); setInk([[c.x, c.y]]); return; }
        if ((!selected && !constrain) || path || tapTool) return;
        const c = toMm(e), hit = nearestHandle(draft, [c.x, c.y], 18 / unit, constrain ? undefined : selected!);
        if (hit) setDrag({...hit, at: draft.strokes.find(s => s.id === hit.id)!.points[hit.index]});
      }}
      onResponderMove={e => {
        if (onFreehand) { const c = toMm(e); setInk(k => { const l = k[k.length - 1]; return !l || Math.hypot(c.x - l[0], c.y - l[1]) * unit > 3 ? [...k, [c.x, c.y]] : k; }); return; }
        if (drag) setDrag({...drag, at: snap(toMm(e))});
      }}
      onResponderRelease={e => {
        const s = start.current; start.current = null;
        if (onFreehand) { const raw = ink; setInk([]); if (raw.length > 1) onFreehand(raw); return; }
        const tap = !!s && Math.hypot(e.nativeEvent.locationX - s.x, e.nativeEvent.locationY - s.y) <= 8;
        const label = tap ? labelAt(boxes, e.nativeEvent.locationX, e.nativeEvent.locationY) : null;
        if (label && labels) { setDrag(null); if (label.kind === 'measure') labels.onMeasure(label.key); else labels.onConstraint(label.key === labels.constraintId ? null : label.key); return; }
        if (tap && chosen) labels?.onConstraint(null);
        // Chạm không kéo vào một điểm ở chế độ ràng buộc là để chọn điểm đó.
        if (drag) { const d = drag; setDrag(null); if (!(constrain && tap)) { if (d.at !== draft.strokes.find(x => x.id === d.id)?.points[d.index]) onMove(d.id, d.index, d.at); return; } }
        if (!tap) return;
        const c = toMm(e);
        if (tapTool) { tapTool.onTap([c.x, c.y], 18 / unit); return; }
        if (constrain) { constrain.onPick(elementAt(draft, [c.x, c.y], 18 / unit)); return; }
        // Khi chưa vẽ nét mới, chạm gần điểm của nét đã lưu để chọn nét đó.
        if (!points.length && !path) {
          const hit = nearestHandle(draft, [c.x, c.y], 18 / unit);
          if (hit) { onSelect(hit.id === selected ? null : hit.id); return; }
          if (selected) { onSelect(null); return; }
        }
        if (points.length >= 256) return;
        const p = snap(c);
        if (!points.some(([x, y]) => x === p[0] && y === p[1])) add(p);
      }}
      onResponderTerminate={() => { setDrag(null); setInk([]); start.current = null; }}>
      <View pointerEvents="none" style={{position: 'absolute', inset: 0}}>
      {Array.from({length: 2 * nx + 1}, (_, i) => <View key={'v' + i} style={{position: 'absolute', height, width: 1, left: ox + pitch * (i + gx), backgroundColor: i + gx === 0 ? '#49b497' : palette.gridMajor}} />)}
      {Array.from({length: 2 * ny + 1}, (_, i) => <View key={'h' + i} style={{position: 'absolute', width, height: 1, top: oy + pitch * (i + gy), backgroundColor: i + gy === 0 ? '#cc7272' : palette.gridMajor}} />)}
      {shown.map(s => {
        const pts = strokeVertices(s), closed = isClosed(s), active = s.id === selected;
        const color = active ? blue : s.construction ? palette.iconOff : palette.ink;
        return <React.Fragment key={s.id}>
          {pts.map((p, i) => (i < pts.length - 1 || (closed && pts.length > 2)) && <Segment key={i} a={p} b={pts[(i + 1) % pts.length]} ox={ox} oy={oy} unit={unit} color={color} width={active ? 3 : s.construction ? 1.5 : 2} />)}
          {active && s.points.map(([x, y], i) => <View key={'p' + i} style={{position: 'absolute', left: ox + x * unit - 9, top: oy - y * unit - 9, width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: blue, backgroundColor: '#fff'}} />)}
        </React.Fragment>;
      })}
      {ink.map((p, i) => i > 0 && <Segment key={'i' + i} a={ink[i - 1]} b={p} ox={ox} oy={oy} unit={unit} color="#7b3fe4" />)}
      {highlight?.map((ring, k) => ring.map((p, i) => <Segment key={'g' + k + '_' + i} a={p} b={ring[(i + 1) % ring.length]} ox={ox} oy={oy} unit={unit} color="#1f9d55" width={4} />))}
      {marked.map(el => {
        if (el.kind === 'line') { const l = linePoints(draft, el.id); return l && <Segment key={el.id} a={l[0]} b={l[1]} ox={ox} oy={oy} unit={unit} color="#f08a24" width={5} />; }
        const p = el.kind === 'point' ? pointOf(draft, el.id) : draft.strokes.find(s => s.id + '/c' === el.id)?.points[1];
        return p && <View key={el.id} style={{position: 'absolute', left: ox + p[0] * unit - 8, top: oy - p[1] * unit - 8, width: 16, height: 16, borderRadius: 8, backgroundColor: '#f08a24'}} />;
      })}
      {draft.locked?.map(id => { const p = pointOf(draft, id); return p && <View key={'k' + id} style={{position: 'absolute', left: ox + p[0] * unit - 5, top: oy - p[1] * unit - 5, width: 10, height: 10, backgroundColor: '#c0392b'}} />; })}
      {boxes.map(b => { const on = b.kind === 'constraint' && b.key === labels?.constraintId; return <View key={b.kind + b.key} style={{position: 'absolute', left: b.left, top: b.top, width: b.width, height: b.height, borderRadius: 6, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
        borderColor: on ? '#f08a24' : b.kind === 'measure' ? '#0b6fe0' : '#e2c88f', backgroundColor: on ? '#f08a24' : b.kind === 'measure' ? '#fff' : '#fff3d6'}}>
        <Text style={{fontSize: 13, fontWeight: '600', color: on ? '#fff' : b.kind === 'measure' ? '#0b6fe0' : '#7a4b00'}}>{b.text}</Text></View>; })}
      {vertices.map(([x, y], i) => {
        const [u, v] = vertices[(i + 1) % vertices.length];
        return (i < vertices.length - 1 || (!path && closedKind && vertices.length > 2)) &&
          <Segment key={i} a={[x, y]} b={[u, v]} ox={ox} oy={oy} unit={unit} color={i === vertices.length - 1 && kind === 'polygon' ? '#ffbc69' : blue} />;
      })}
      {points.map(([x, y], i) => <View key={i} style={{position: 'absolute', left: ox + x * unit - 5, top: oy - y * unit - 5, width: 10, height: 10, borderRadius: 5, backgroundColor: blue}} />)}
      </View>
    {chosen && labels && <View style={{position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: '#fff3d6'}}>
      <Text style={{flex: 1, color: '#7a4b00', fontWeight: '600'}}>{describe(chosen)} • Phần liên quan được tô cam</Text>
      {value !== null && <TextInput accessibilityLabel="Giá trị kích thước" value={typed} onChangeText={setTyped} keyboardType="numbers-and-punctuation" selectTextOnFocus
        style={{width: 100, minHeight: 48, borderWidth: 1, borderColor: '#d9b777', borderRadius: 8, paddingHorizontal: 10, color: '#253447', backgroundColor: '#fff'}} />}
      {value !== null && <Pressable accessibilityRole="button" disabled={!Number.isFinite(typedValue)} onPress={() => labels.onValue(chosen.id, typedValue)} style={{minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, opacity: Number.isFinite(typedValue) ? 1 : .4}}><Text style={{color: '#006bd4', fontWeight: '600'}}>Đổi số</Text></Pressable>}
      <Pressable accessibilityRole="button" onPress={() => labels.onRemove(chosen.id)} style={{minHeight: 48, justifyContent: 'center', paddingHorizontal: 12}}><Text style={{color: '#b42318', fontWeight: '600'}}>Xóa ràng buộc</Text></Pressable>
    </View>}
    </View>
    </View>
    <View style={{flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10}}>
      <Text style={{flex: 1, color: palette.ink}}>{path ? 'Đường dẫn XZ • Bắt đầu từ gốc' : onFreehand ? 'Vẽ tay một nét • Nhấc tay để xem gợi ý nhận dạng' : tapTool ? tapTool.hint : constrain ? 'Chạm để chọn phần tử • Kéo điểm, hình giữ các ràng buộc' : selected && !points.length ? 'Kéo chấm tròn để sửa nét đang chọn • Chạm chỗ trống để bỏ chọn' : hints[kind]}</Text>
      {[1, 5, 10, 25].map(n => <Pressable key={n} onPress={() => {setFit(false);setStep(n)}} style={{paddingVertical: 14, paddingHorizontal: 6}}><Text style={{color: n === step ? blue : palette.inkMuted}}>{n} mm</Text></Pressable>)}
    </View>
  </View>;
}
