import {CadEditor} from './src/CadEditor';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { initialProject, Project, Solid, validProject, sanitizeProject } from './src/model';
import { exportStl } from './src/exportStl';
import { viewportHtml } from './src/viewportHtml';
const key = 'my3d.project.v1';
const fields = [['width', 'Rộng / đường kính'], ['height', 'Chiều cao'], ['depth', 'Chiều sâu'], ['x', 'Vị trí X'], ['y', 'Vị trí Y'], ['z', 'Vị trí Z']] as const;
function Button({ title, onPress, active = false, disabled = false }: { title: string; onPress: () => void; active?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress} style={[s.button, active && s.active, disabled && { opacity: .35 }]}><Text style={[s.buttonText, active && { color: '#092921' }]}>{title}</Text></Pressable>;
}
export default function App() {
  return <SafeAreaProvider><Editor /></SafeAreaProvider>;
}
function Editor() {
  const { width, height } = useWindowDimensions();
  const compact = width < 900 || height > width;
  const web = useRef<WebView<object>>(null);
  const [project, setProject] = useState<Project>(initialProject);
  const [selected, setSelected] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState('Đang mở dự án…');
  const [history, setHistory] = useState<Project[]>([]);
  const [future, setFuture] = useState<Project[]>([]);
  const [edited, setEdited] = useState(false);
  const [nameDraft, setNameDraft] = useState(initialProject.name);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const queue = useRef(Promise.resolve());
  const exporting = useRef(false);
  const seq = useRef(0);
  const object = project.solids.find(v => v.id === selected);
  const post = (message: object) => web.current?.postMessage(JSON.stringify({ ...message, seq: ++seq.current }));
  useEffect(() => {
    AsyncStorage.getItem(key).then(async raw => {
      if (raw) {
        let parsed: Project | null = null;
        try { parsed = sanitizeProject(JSON.parse(raw)); } catch { /* Giữ nguyên dữ liệu lỗi để sao lưu bên dưới. */ }
        if (!parsed) { await AsyncStorage.setItem(`${key}.corrupt`, raw); throw Error(); }
        setProject(parsed);
      }
      setStatus('Sẵn sàng • Đơn vị milimét'); setLoaded(true);
    }).catch(() => {
      setStatus('Không đọc được dự án đã lưu');
      Alert.alert('Không mở được dự án', 'Hãy mở lại ứng dụng hoặc khôi phục từ tệp .my3d. Nếu dữ liệu cũ bị hỏng và đọc được, ứng dụng giữ bản dự phòng trước khi thay thế.', [{ text: 'Đóng' }, { text: 'Bắt đầu mới', onPress: () => { setEdited(true); setLoaded(true); } }]);
    });
  }, []);
  function save() {
    if (!loaded || !edited) return;
    const clean = sanitizeProject(project);
    if (!clean) { setStatus('Dữ liệu chưa hợp lệ • Chưa lưu'); return; }
    setStatus('Đang lưu…');
    const snapshot = JSON.stringify(clean);
    queue.current = queue.current.then(() => AsyncStorage.setItem(key, snapshot)).then(() => setStatus('Đã lưu trên thiết bị')).catch(() => setStatus('Lưu thất bại • Hãy sao lưu dự án'));
  }
  useEffect(save, [project, loaded, edited]);
  useEffect(() => { const subscription = AppState.addEventListener('change', state => { if (state !== 'active') save(); }); return () => subscription.remove(); }, [project, loaded, edited]);
  useEffect(() => setNameDraft(project.name), [project.name]);
  useEffect(() => { if (selected && !project.solids.some(v => v.id === selected)) setSelected(null); }, [project.solids, selected]);
  useEffect(() => { if (ready) post({ type: 'update', solids: project.solids, selected }); }, [project.solids, selected, ready]);
  useEffect(() => { setDraft(object ? Object.fromEntries(fields.map(([k]) => [k, String(object[k])])) : {}); }, [object]);
  function change(next: Project) { setHistory(h => [...h.slice(-49), project]); setFuture([]); setEdited(true); setProject(next); }
  function add(kind: Solid['kind']) {
    if (!loaded || project.solids.length >= 500) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const solid: Solid = { id, kind, name: `${kind === 'box' ? 'Khối hộp' : 'Khối trụ'} ${project.solids.length + 1}`, width: 40, height: 40, depth: 40, x: 0, y: 0, z: 0 };
    change({ ...project, solids: [...project.solids, solid] }); setSelected(id);
  }
  function apply() {
    if (!object) return;
    const values = Object.fromEntries(fields.map(([k]) => [k, Number((draft[k] ?? '').replace(',', '.'))]));
    if (object.kind === 'cylinder') values.depth = values.width;
    if (fields.some(([k]) => !(draft[k] ?? '').trim()) || !validProject({ ...project, solids: [{ ...object, ...values }] })) {
      Alert.alert('Kích thước không hợp lệ', 'Kích thước phải lớn hơn 0 và không quá 10.000 mm. Tọa độ nằm trong khoảng ±100.000 mm.'); return;
    }
    change({ ...project, solids: project.solids.map(v => v.id === selected ? { ...v, ...values } : v) });
    Keyboard.dismiss();
  }
  async function share(extension: 'stl' | 'my3d') {
    if (exporting.current) return;
    exporting.current = true; setBusy(true);
    try {
      if (!await Sharing.isAvailableAsync()) { Alert.alert('Chưa thể chia sẻ', 'Thiết bị không hỗ trợ bảng chia sẻ tệp.'); return; }
      // Cho giao diện hiển thị trạng thái bận trước khi tính hình học.
      await new Promise(resolve => setTimeout(resolve, 0));
      const directory = Paths.cache;
      for (const item of directory.list()) if (item instanceof File && /^My3D-.*\.(stl|my3d)$/.test(item.name) && (item.modificationTime ?? Date.now()) < Date.now() - 86400000) item.delete();
      const file = new File(Paths.cache, `My3D-${Date.now()}.${extension}`);
      file.write(extension === 'stl' ? exportStl(project.solids) : JSON.stringify(sanitizeProject(project), null, 2));
      await Sharing.shareAsync(file.uri, { mimeType: extension === 'stl' ? 'model/stl' : 'application/json', dialogTitle: 'Xuất tệp My3D' });
      setStatus('Đã tạo tệp xuất');
    } catch { Alert.alert('Không xuất được tệp', 'Hãy kiểm tra dung lượng lưu trữ và thử lại.'); }
    finally { exporting.current = false; setBusy(false); }
  }
  async function openProject() {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: false, multiple: false });
      if (result.canceled) return;
      const asset = result.assets[0];
      if ((asset.size ?? 0) > 2_000_000) throw Error();
      const file = new File(asset.uri);
      if (!Number.isFinite(file.size) || file.size <= 0 || file.size > 2_000_000) throw Error();
      const raw = JSON.parse(await file.text());
      // Tệp đầy đủ CAD được mở trong chế độ CAD để giữ lịch sử dựng hình.
      if (raw?.format === 'my3d-cad') { Alert.alert('Tệp có lịch sử CAD', 'Hãy mở tệp này trong chế độ CAD: chọn Dự án rồi Mở tệp My3D.'); return; }
      const parsed = sanitizeProject(raw);
      if (!parsed) throw Error();
      Alert.alert('Mở dự án?', 'Dự án đang mở sẽ được thay thế. Bạn có thể hoàn tác thao tác này.', [{ text: 'Hủy' }, { text: 'Mở dự án', onPress: () => { change(parsed); setSelected(null); setLoaded(true); } }]);
    } catch { Alert.alert('Không mở được tệp', 'Hãy chọn tệp .my3d hợp lệ, tối đa 2 MB, do My3D xuất ra.'); }
  }
  function message(event: WebViewMessageEvent) {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'ready') setReady(true);
      if (data.type === 'select' && (data.id === null || typeof data.id === 'string')) setSelected(data.id);
      if (data.type === 'error' && typeof data.message === 'string') setStatus(data.message);
    } catch { setStatus('Không nhận được dữ liệu từ không gian 3D'); }
  }
  const [cad,setCad]=useState(true);
  if(cad&&loaded)return <SafeAreaView style={{flex:1,backgroundColor:"#f3f5f7"}}><StatusBar style="dark"/><CadEditor project={project} close={()=>{setReady(false);setCad(false)}}/></SafeAreaView>;
  if(cad)return <SafeAreaView style={{flex:1,backgroundColor:"#f3f5f7",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:30,fontWeight:"800",color:"#1474dc"}}>My3D</Text><Text style={{color:"#42566d"}}>{status}</Text></SafeAreaView>;
  return <SafeAreaView style={s.safe}><StatusBar style="light" />
    <View style={s.header}><View><Text style={s.brand}>My<Text style={{ color: '#6ce6ce' }}>3D</Text></Text><Text style={s.subtitle}>XƯỞNG THIẾT KẾ CỦA BẠN</Text></View><View style={{ flex: 1 }} /><Text style={s.badge}>BẢN THỬ NGHIỆM</Text></View>
    <View style={s.projectBar}><TextInput accessibilityLabel="Tên dự án" value={nameDraft} editable={loaded} onChangeText={setNameDraft} onEndEditing={() => { const name = nameDraft.trim() || project.name; setNameDraft(name); if (name !== project.name) change({ ...project, name }); }} maxLength={80} style={s.projectName} /><Text style={s.muted}>{busy ? 'Đang xuất tệp…' : status}</Text></View>
    <ScrollView horizontal style={s.toolbar} contentContainerStyle={s.tools}>
      <Button title="Mở CAD" active disabled={!loaded||busy} onPress={()=>setCad(true)}/>
      <Button title="＋ Khối hộp" onPress={() => add('box')} disabled={!loaded} /><Button title="＋ Khối trụ" onPress={() => add('cylinder')} disabled={!loaded} />
      <Button title="Hoàn tác" disabled={!history.length} onPress={() => { setFuture(f => [...f, project]); setProject(history[history.length - 1]); setHistory(h => h.slice(0, -1)); }} />
      <Button title="Làm lại" disabled={!future.length} onPress={() => { setHistory(h => [...h, project]); setProject(future[future.length - 1]); setFuture(f => f.slice(0, -1)); }} />
      <Button title="Xuất STL" disabled={busy || !loaded || !project.solids.length} onPress={() => void share('stl')} />
      <Button title="Sao lưu dự án" disabled={busy || !loaded} onPress={() => void share('my3d')} />
      <Button title="Mở dự án" onPress={() => void openProject()} />
    </ScrollView>
    <KeyboardAvoidingView behavior="height" style={[s.workspace, compact && { flexDirection: 'column' }]}>
      <View style={s.viewport}><WebView<object> ref={web} source={{ html: viewportHtml }} originWhitelist={['about:blank']} onShouldStartLoadWithRequest={r => r.url === 'about:blank'} javaScriptEnabled onMessage={message} scrollEnabled={false} style={{ backgroundColor: '#111d2c' }} onError={() => { setReady(false); setStatus('Không mở được không gian 3D'); }} onRenderProcessGone={() => { setReady(false); web.current?.reload(); }} />
        <View style={s.views}><Button title="Phối cảnh" onPress={() => post({ type: 'view', view: 'iso' })} /><Button title="Mặt trên" onPress={() => post({ type: 'view', view: 'top' })} /><Button title="Mặt trước" onPress={() => post({ type: 'view', view: 'front' })} /></View>
        {!project.solids.length && <View pointerEvents="none" style={s.empty}><Text style={s.emptyTitle}>Từ ý tưởng đến hình khối</Text><Text style={s.muted}>Chọn “Khối hộp” hoặc “Khối trụ” để bắt đầu.</Text></View>}
        <Text pointerEvents="none" style={s.hint}>Một ngón để xoay • Hai ngón để thu phóng và di chuyển</Text>
      </View>
      <ScrollView style={[s.inspector, compact && { width: '100%', maxHeight: 300 }]} contentContainerStyle={{ padding: 18, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Text style={s.section}>VẬT THỂ / {project.solids.length}</Text>
        {!project.solids.length && <Text style={s.muted}>Chưa có vật thể trong dự án.</Text>}
        {project.solids.map(v => <Button key={v.id} title={v.name} active={v.id === selected} onPress={() => setSelected(v.id)} />)}
        {object && <><Text style={s.section}>THUỘC TÍNH • mm</Text><Text style={s.muted}>Trục X: đỏ • Y: xanh lá • Z: xanh dương. Vị trí Y tính từ đáy khối.</Text>
          {fields.filter(([k]) => object.kind !== 'cylinder' || k !== 'depth').map(([k, label]) => <View key={k}><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={`${label} (milimét)`} style={s.input} keyboardType="numbers-and-punctuation" value={draft[k] ?? ''} onChangeText={text => setDraft(d => ({ ...d, [k]: text }))} selectTextOnFocus /></View>)}
          <Button title="Áp dụng kích thước" active onPress={apply} /><Button title="Nhân bản vật thể" onPress={() => { const clone = { ...object, id: `${Date.now()}-${Math.random()}`, name: `${object.name} (bản sao)`, x: object.x + object.width + 10 }; const next = { ...project, solids: [...project.solids, clone] }; if (validProject(next)) { change(next); setSelected(clone.id); } else Alert.alert('Không thể nhân bản', 'Vượt giới hạn tọa độ hoặc số vật thể.'); }} />
          <Button title="Xóa vật thể" onPress={() => { change({ ...project, solids: project.solids.filter(v => v.id !== selected) }); setSelected(null); }} />
        </>}
        <Text style={s.section}>DỰ ÁN</Text><Button title="Dự án mới" disabled={!loaded} onPress={() => Alert.alert('Tạo dự án mới?', 'Hãy sao lưu nếu bạn muốn giữ dự án hiện tại.', [{ text: 'Hủy' }, { text: 'Tạo mới', onPress: () => { change({ ...initialProject, solids: [] }); setSelected(null); } }])} />
        <Text style={s.muted}>STL dùng số đo theo mm. Các khối được xuất riêng, chưa hợp nhất phần giao nhau.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0b1420' }, header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, paddingVertical: 12, gap: 16 }, brand: { fontSize: 30, fontWeight: '800', color: '#f2f7ff' }, subtitle: { fontSize: 10, letterSpacing: 2, color: '#a6b8cf', marginTop: 2 }, badge: { color: '#6ce6ce', fontSize: 10, letterSpacing: 1, backgroundColor: '#19382f', padding: 9, borderRadius: 7 }, projectBar: { paddingHorizontal: 22, paddingBottom: 12, gap: 4 }, projectName: { color: '#eff5ff', fontSize: 18, fontWeight: '600', minHeight: 44 }, muted: { color: '#a6b8cf', fontSize: 12, lineHeight: 19 }, toolbar: { flexGrow: 0, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#253447' }, tools: { padding: 9, gap: 8 }, button: { minHeight: 48, minWidth: 48, backgroundColor: '#203147', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 12, justifyContent: 'center' }, active: { backgroundColor: '#6ce6ce' }, buttonText: { color: '#edf4ff', fontSize: 13, fontWeight: '600' }, workspace: { flex: 1, flexDirection: 'row' }, viewport: { flex: 1, minHeight: 220, overflow: 'hidden' }, inspector: { flexGrow: 0, width: 280, backgroundColor: '#101d2d', borderLeftWidth: 1, borderColor: '#253447' }, section: { color: '#e5eefb', fontSize: 12, fontWeight: '700', letterSpacing: 1.2, marginTop: 9 }, label: { color: '#c8d7e9', fontSize: 12, marginBottom: 6 }, input: { color: '#f1f7ff', backgroundColor: '#1b2b40', borderWidth: 1, borderColor: '#40546d', borderRadius: 8, padding: 12, minHeight: 48 }, views: { position: 'absolute', left: 12, top: 12, flexDirection: 'row', gap: 6 }, hint: { position: 'absolute', bottom: 14, alignSelf: 'center', color: '#c5d5e9', backgroundColor: '#101d2de8', padding: 10, fontSize: 11, borderRadius: 8 }, empty: { position: 'absolute', top: '44%', alignSelf: 'center', alignItems: 'center', padding: 16, gap: 8 }, emptyTitle: { color: '#edf5ff', fontSize: 21, fontWeight: '600' },
});
