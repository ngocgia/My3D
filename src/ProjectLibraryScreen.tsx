// Màn hình thư viện dự án: mở, tạo, nhân bản, đổi tên, xóa và nhập tệp thành dự án mới.
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import type { ProjectEntry } from './projectLibrary';

type Props = {
  entries: ProjectEntry[];
  activeId: string | null;
  busy: boolean;
  onOpen(id: string): void;
  onCreate(): void;
  onDuplicate(id: string): void;
  onRename(id: string, name: string): void;
  onDelete(id: string): void;
  onImport(): void;
  onClose(): void;
};
const blue = '#086dda';
const date = (t: number) => { const d = new Date(t); return d.toLocaleDateString('vi-VN') + ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); };

export function ProjectLibraryScreen({ entries, activeId, busy, onOpen, onCreate, onDuplicate, onRename, onDelete, onImport, onClose }: Props) {
  const { width } = useWindowDimensions();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const columns = width >= 1100 ? 3 : width >= 700 ? 2 : 1;
  const button = (label: string, run: () => void, primary = false, disabled = false) =>
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} disabled={busy || disabled} onPress={run}
      style={({ pressed }) => [s.button, primary && s.primary, (busy || disabled) && { opacity: .4 }, pressed && { opacity: .7 }]}>
      <Text style={[s.buttonText, primary && { color: '#fff' }]}>{label}</Text>
    </Pressable>;
  return <View style={s.screen}>
    <View style={s.header}>
      <Text style={s.title}>Dự án của tôi</Text>
      <Text style={s.count}>{entries.length} dự án</Text>
      <View style={{ flex: 1 }} />
      {button('Mở tệp My3D', onImport)}
      {button('Dự án mới', onCreate, true)}
      {button('Đóng', onClose)}
    </View>
    <ScrollView contentContainerStyle={s.grid} keyboardShouldPersistTaps="handled">
      {!entries.length && <Text style={s.muted}>Chưa có dự án. Chọn Dự án mới để bắt đầu.</Text>}
      {entries.map(p => {
        const active = p.id === activeId;
        return <View key={p.id} style={[s.card, { width: columns === 1 ? '100%' : columns === 2 ? '48.5%' : '32%' }, active && s.activeCard]}>
          {editing === p.id
            ? <TextInput autoFocus style={s.input} accessibilityLabel="Tên dự án" maxLength={80} value={draft} onChangeText={setDraft} selectTextOnFocus
                onSubmitEditing={() => { onRename(p.id, draft); setEditing(null); }} onEndEditing={() => setEditing(null)} />
            : <Pressable accessibilityRole="button" accessibilityLabel={'Mở ' + p.name} disabled={busy || active} onPress={() => onOpen(p.id)}>
                <Text numberOfLines={2} style={s.name}>{p.name}</Text>
              </Pressable>}
          <Text style={s.muted}>{active ? 'Đang mở • ' : ''}{p.stepCount} bước • Sửa {date(p.updatedAt)}</Text>
          <View style={s.row}>
            {button(active ? 'Đang mở' : 'Mở', () => onOpen(p.id), !active, active)}
            {button('Đổi tên', () => { setDraft(p.name); setEditing(p.id); })}
            {button('Nhân bản', () => onDuplicate(p.id))}
            {button('Xóa', () => Alert.alert('Xóa “' + p.name + '”?', 'Dự án và toàn bộ lịch sử CAD của nó sẽ bị xóa vĩnh viễn khỏi máy. Các dự án khác không bị ảnh hưởng.', [{ text: 'Hủy' }, { text: 'Xóa vĩnh viễn', style: 'destructive', onPress: () => onDelete(p.id) }]), false, active)}
          </View>
        </View>;
      })}
      {entries.some(p => p.id === activeId) && <Text style={[s.muted, { width: '100%' }]}>Không xóa được dự án đang mở. Hãy mở dự án khác trước.</Text>}
    </ScrollView>
  </View>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f3f5f7' },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: 16, borderBottomWidth: 1, borderColor: '#dce2ea', backgroundColor: '#fff' },
  title: { fontSize: 22, fontWeight: '800', color: '#1c293d' }, count: { color: '#586b7e', fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 16 },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 14, gap: 8, borderWidth: 1, borderColor: '#dce2ea' },
  activeCard: { borderColor: blue, borderWidth: 2 },
  name: { fontSize: 17, fontWeight: '700', color: '#1d2c40', minHeight: 24 },
  muted: { color: '#586b7e', fontSize: 12, lineHeight: 18 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  button: { backgroundColor: '#edf2f8', minHeight: 44, paddingHorizontal: 12, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  primary: { backgroundColor: blue }, buttonText: { color: '#26384e', fontSize: 13, fontWeight: '600' },
  input: { color: '#172b40', backgroundColor: '#eef3f8', fontSize: 15, padding: 10, minHeight: 44, borderRadius: 9 },
});
