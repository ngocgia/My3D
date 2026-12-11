import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { initialProject, Project, Solid, validProject } from './src/model';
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
  const { width } = useWindowDimensions();
  const web = useRef<WebView<object>>(null);
  const [project, setProject] = useState<Project>(initialProject);
  const [selected, setSelected] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState('Đang mở dự án…');
  const [history, setHistory] = useState<Project[]>([]);
  const [future, setFuture] = useState<Project[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const queue = useRef(Promise.resolve());
  const exporting = useRef(false);
  const object = project.solids.find(v => v.id === selected);
  const post = (message: object) => web.current?.postMessage(JSON.stringify(message));
  useEffect(() => {
    AsyncStorage.getItem(key).then(raw => {
      if (raw) { const parsed = JSON.parse(raw); if (!validProject(parsed)) throw Error(); setProject(parsed); }
      setStatus('Sẵn sàng • Đơn vị milimét'); setLoaded(true);
    }).catch(() => {
      setStatus('Không đọc được dự án đã lưu');
      Alert.alert('Không mở được dự án', 'Dữ liệu cũ được giữ nguyên. Hãy mở lại ứng dụng hoặc bắt đầu dự án mới.', [{ text: 'Đóng' }, { text: 'Bắt đầu mới', onPress: () => setLoaded(true) }]);
    });
  }, []);
  useEffect(() => {
    if (!loaded) return;
    setStatus('Đang lưu…');
    const timer = setTimeout(() => {
      queue.current = queue.current.then(() => AsyncStorage.setItem(key, JSON.stringify(project))).then(() => setStatus('Đã lưu trên thiết bị')).catch(() => setStatus('Lưu thất bại • Hãy sao lưu dự án'));
    }, 600);
    return () => clearTimeout(timer);
  }, [project, loaded]);
  useEffect(() => { if (ready) post({ type: 'update', solids: project.solids, selected }); }, [project, selected, ready]);
  useEffect(() => { setDraft(object ? Object.fromEntries(fields.map(([k]) => [k, String(object[k])])) : {}); }, [object]);
  function change(next: Project) { setHistory(h => [...h.slice(-49), project]); setFuture([]); setProject(next); }
  function add(kind: Solid['kind']) {
    if (!loaded || project.solids.length >= 500) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const solid: Solid = { id, kind, name: `${kind === 'box' ? 'Khối hộp' : 'Khối trụ'} ${project.solids.length + 1}`, width: 40, height: 40, depth: 40, x: 0, y: 0, z: 0 };
    change({ ...project, solids: [...project.solids, solid] }); setSelected(id);
  }
  function apply() {
    if (!object) return;
    const values = Object.fromEntries(fields.map(([k]) => [k, Number((draft[k] ?? '').replace(',', '.'))]));
    if (fields.some(([k]) => !(draft[k] ?? '').trim()) || !validProject({ ...project, solids: [{ ...object, ...values }] })) {
      Alert.alert('Kích thước không hợp lệ', 'Kích thước phải lớn hơn 0 và không quá 10.000 mm. Tọa độ nằm trong khoảng ±100.000 mm.'); return;
    }
    change({ ...project, solids: project.solids.map(v => v.id === selected ? { ...v, ...values } : v) });
  }
  async function share(text: string, extension: string) {
    try {
      const file = new File(Paths.cache, `My3D-${Date.now()}.${extension}`); file.write(text);
      if (!await Sharing.isAvailableAsync()) { Alert.alert('Chưa thể chia sẻ', 'Thiết bị không hỗ trợ bảng chia sẻ tệp.'); return; }
      await Sharing.shareAsync(file.uri, { mimeType: extension === 'stl' ? 'model/stl' : 'application/json', dialogTitle: 'Xuất tệp My3D' });
      setStatus('Đã tạo tệp xuất');
    } catch { Alert.alert('Không xuất được tệp', 'Hãy kiểm tra dung lượng lưu trữ và thử lại.'); }
    finally { exporting.current = false; }
  }
  async function openProject() {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
      if (result.canceled) return;
      const asset = result.assets[0];
      if ((asset.size ?? 0) > 2_000_000) throw Error();
      const file = new File(asset.uri);
      if (file.size > 2_000_000) throw Error();
      const parsed: unknown = JSON.parse(await file.text());
      if (!validProject(parsed)) throw Error();
      Alert.alert('Mở dự án?', 'Dự án đang mở sẽ được thay thế. Bạn có thể hoàn tác thao tác này.', [{ text: 'Hủy' }, { text: 'Mở dự án', onPress: () => { change(parsed); setSelected(null); setLoaded(true); } }]);
    } catch { Alert.alert('Không mở được tệp', 'Hãy chọn tệp .my3d hợp lệ, tối đa 2 MB, do My3D xuất ra.'); }
  }
  function message(event: WebViewMessageEvent) {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'ready') setReady(true);
      if (data.type === 'select') setSelected(data.id);
      if (data.type === 'stl' && exporting.current && typeof data.text === 'string') void share(data.text, 'stl');
      if (data.type === 'error') { exporting.current = false; setStatus(data.message); }
    } catch { setStatus('Không nhận được dữ liệu từ không gian 3D'); }
  }
  return <SafeAreaView style={s.safe}><StatusBar style="light" />
    <View style={s.header}><View><Text style={s.brand}>My<Text style={{ color: '#6ce6ce' }}>3D</Text></Text><Text style={s.subtitle}>XƯỞNG THIẾT KẾ CỦA BẠN</Text></View><View style={{ flex: 1 }} /><Text style={s.badge}>BẢN THỬ NGHIỆM</Text></View>
    <View style={s.projectBar}><TextInput accessibilityLabel="Tên dự án" value={project.name} editable={loaded} onChangeText={name => setProject(p => ({ ...p, name }))} maxLength={80} style={s.projectName} /><Text style={s.muted}>{status}</Text></View>
    <ScrollView horizontal style={s.toolbar} contentContainerStyle={s.tools}>
      <Button title="＋ Khối hộp" onPress={() => add('box')} active disabled={!loaded} /><Button title="＋ Khối trụ" onPress={() => add('cylinder')} disabled={!loaded} />
      <Button title="Hoàn tác" disabled={!history.length} onPress={() => { setFuture(f => [...f, project]); setProject(history[history.length - 1]); setHistory(h => h.slice(0, -1)); }} />
      <Button title="Làm lại" disabled={!future.length} onPress={() => { setHistory(h => [...h, project]); setProject(future[future.length - 1]); setFuture(f => f.slice(0, -1)); }} />
      <Button title="Xuất STL" disabled={!ready || !project.solids.length} onPress={() => { if (!exporting.current) { exporting.current = true; post({ type: 'export' }); } }} />
      <Button title="Sao lưu dự án" disabled={!loaded} onPress={() => void share(JSON.stringify(project, null, 2), 'my3d')} />
      <Button title="Mở dự án" onPress={() => void openProject()} />
    </ScrollView>
    <View style={[s.workspace, width < 760 && { flexDirection: 'column' }]}>
      <View style={s.viewport}><WebView<object> ref={web} source={{ html: viewportHtml }} originWhitelist={['about:blank']} onShouldStartLoadWithRequest={r => r.url === 'about:blank'} javaScriptEnabled onMessage={message} scrollEnabled={false} style={{ backgroundColor: '#111d2c' }} onError={() => { setReady(false); setStatus('Không mở được không gian 3D'); }} onRenderProcessGone={() => { setReady(false); web.current?.reload(); }} />
        <View style={s.views}><Button title="Phối cảnh" onPress={() => post({ type: 'view', view: 'iso' })} /><Button title="Mặt trên" onPress={() => post({ type: 'view', view: 'top' })} /><Button title="Mặt trước" onPress={() => post({ type: 'view', view: 'front' })} /></View>
        {!project.solids.length && <View pointerEvents="none" style={s.empty}><Text style={s.emptyTitle}>Từ ý tưởng đến hình khối</Text><Text style={s.muted}>Chọn “Khối hộp” hoặc “Khối trụ” để bắt đầu.</Text></View>}
        <Text pointerEvents="none" style={s.hint}>Một ngón để xoay • Hai ngón để thu phóng và di chuyển</Text>
      </View>
      <ScrollView style={[s.inspector, width < 760 && { width: '100%', maxHeight: 260 }]} contentContainerStyle={{ padding: 18, gap: 12 }} keyboardShouldPersistTaps="handled">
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
    </View>
  </SafeAreaView>;
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0b1420' }, header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, paddingVertical: 12, gap: 16 }, brand: { fontSize: 30, fontWeight: '800', color: '#f2f7ff' }, subtitle: { fontSize: 10, letterSpacing: 2, color: '#a6b8cf', marginTop: 2 }, badge: { color: '#6ce6ce', fontSize: 10, letterSpacing: 1, backgroundColor: '#19382f', padding: 9, borderRadius: 7 }, projectBar: { paddingHorizontal: 22, paddingBottom: 12, gap: 4 }, projectName: { color: '#eff5ff', fontSize: 18, fontWeight: '600', minHeight: 44 }, muted: { color: '#a6b8cf', fontSize: 12, lineHeight: 19 }, toolbar: { flexGrow: 0, maxHeight: 64, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#253447' }, tools: { padding: 9, gap: 8 }, button: { minHeight: 46, minWidth: 46, backgroundColor: '#203147', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 12, justifyContent: 'center' }, active: { backgroundColor: '#6ce6ce' }, buttonText: { color: '#edf4ff', fontSize: 13, fontWeight: '600' }, workspace: { flex: 1, flexDirection: 'row' }, viewport: { flex: 1, minHeight: 220, overflow: 'hidden' }, inspector: { width: 280, backgroundColor: '#101d2d', borderLeftWidth: 1, borderColor: '#253447' }, section: { color: '#e5eefb', fontSize: 12, fontWeight: '700', letterSpacing: 1.2, marginTop: 9 }, label: { color: '#c8d7e9', fontSize: 12, marginBottom: 6 }, input: { color: '#f1f7ff', backgroundColor: '#1b2b40', borderWidth: 1, borderColor: '#40546d', borderRadius: 8, padding: 12, minHeight: 46 }, views: { position: 'absolute', left: 12, top: 12, flexDirection: 'row', gap: 6 }, hint: { position: 'absolute', bottom: 14, alignSelf: 'center', color: '#c5d5e9', backgroundColor: '#101d2de8', padding: 10, fontSize: 11, borderRadius: 8 }, empty: { position: 'absolute', top: '44%', alignSelf: 'center', alignItems: 'center', padding: 16, gap: 8 }, emptyTitle: { color: '#edf5ff', fontSize: 21, fontWeight: '600' },
});
