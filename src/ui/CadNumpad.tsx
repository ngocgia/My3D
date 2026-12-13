// Bàn phím số CAD nổi chuẩn Shapr3D: nhập kích thước, tọa độ, góc bằng ngón tay hoặc bút stylus,
// hỗ trợ biểu thức toán học (+ - × ÷), đổi dấu ± và chuyển đơn vị trực tiếp.

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { evaluateCadExpression, formatLength, LENGTH_UNITS, type LengthUnit } from '../cad/units';

export interface CadNumpadProps {
  title: string;
  initialValueMm: number;
  unit: LengthUnit;
  allowNegative?: boolean;
  minMm?: number;
  maxMm?: number;
  variables?: Record<string, number>;
  onConfirm: (valueMm: number) => void;
  onCancel: () => void;
  onChangeUnit?: (next: LengthUnit) => void;
}

const KEYS: readonly (readonly string[])[] = [
  ['7', '8', '9', '÷'],
  ['4', '5', '6', '×'],
  ['1', '2', '3', '-'],
  ['±', '0', '.', '+'],
];

const QUICK_UNITS: readonly LengthUnit[] = ['mm', 'cm', 'm', 'in'];

export function CadNumpad({
  title,
  initialValueMm,
  unit,
  allowNegative = true,
  minMm = -100000,
  maxMm = 100000,
  variables = {},
  onConfirm,
  onCancel,
  onChangeUnit,
}: CadNumpadProps) {
  const [expr, setExpr] = useState(() => formatLength(initialValueMm, unit, false));
  const [fresh, setFresh] = useState(true);

  const evaluated = useMemo(() => evaluateCadExpression(expr, unit, variables), [expr, unit, variables]);

  const validationError = useMemo(() => {
    if (!evaluated.ok) return evaluated.error;
    if (!allowNegative && evaluated.valueMm <= 0) return 'Giá trị phải lớn hơn 0.';
    if (evaluated.valueMm < minMm || evaluated.valueMm > maxMm) {
      return `Giá trị phải nằm trong khoảng ${formatLength(minMm, unit)} đến ${formatLength(maxMm, unit)}.`;
    }
    return null;
  }, [evaluated, allowNegative, minMm, maxMm, unit]);

  function pressKey(key: string) {
    if (key === '±') {
      if (!allowNegative) return;
      setFresh(false);
      setExpr(prev => (prev.startsWith('-') ? prev.slice(1) : prev ? `-${prev}` : '-'));
      return;
    }
    const isDigitOrDot = /^[0-9.]$/.test(key);
    if (fresh && isDigitOrDot) {
      setFresh(false);
      setExpr(key === '.' ? '0.' : key);
      return;
    }
    setFresh(false);
    setExpr(prev => `${prev}${key}`);
  }

  function backspace() {
    setFresh(false);
    setExpr(prev => prev.slice(0, -1));
  }

  function clearAll() {
    setFresh(false);
    setExpr('');
  }

  function confirm() {
    if (!evaluated.ok || validationError) return;
    onConfirm(evaluated.valueMm);
  }

  return (
    <View style={s.card} accessibilityLabel={`Bàn phím số cho ${title}`}>
      <View style={s.topRow}>
        <Text style={s.title}>{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng bàn phím số" onPress={onCancel} style={s.closeBtn}>
          <Text style={s.closeText}>Đóng</Text>
        </Pressable>
      </View>

      <View style={s.displayBox}>
        <Text style={s.exprText} numberOfLines={1}>{expr || '0'}</Text>
        <Text style={[s.previewText, validationError ? s.errorText : null]}>
          {validationError ?? (evaluated.ok ? `= ${formatLength(evaluated.valueMm, unit)}` : '')}
        </Text>
      </View>

      {onChangeUnit && (
        <View style={s.unitRow}>
          {QUICK_UNITS.map(u => (
            <Pressable
              key={u}
              accessibilityRole="button"
              accessibilityLabel={`Đơn vị ${LENGTH_UNITS[u].label}`}
              onPress={() => onChangeUnit(u)}
              style={[s.unitBtn, unit === u && s.unitActive]}
            >
              <Text style={[s.unitText, unit === u && s.unitTextActive]}>{u}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <View style={s.grid}>
        {KEYS.map((row, rIdx) => (
          <View key={rIdx} style={s.row}>
            {row.map(key => {
              const disabled = key === '±' && !allowNegative;
              const isOp = ['+', '-', '×', '÷'].includes(key);
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={`Phím ${key}`}
                  disabled={disabled}
                  onPress={() => pressKey(key)}
                  style={[s.keyBtn, isOp && s.opBtn, disabled && s.disabled]}
                >
                  <Text style={[s.keyText, isOp && s.opText]}>{key}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}

        <View style={s.row}>
          <Pressable accessibilityRole="button" accessibilityLabel="Xóa hết" onPress={clearAll} style={s.actionBtn}>
            <Text style={s.actionText}>Xóa hết</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Xóa lùi" onPress={backspace} style={s.actionBtn}>
            <Text style={s.actionText}>⌫</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Xác nhận giá trị"
            disabled={!evaluated.ok || Boolean(validationError)}
            onPress={confirm}
            style={[s.confirmBtn, (!evaluated.ok || Boolean(validationError)) && s.disabled]}
          >
            <Text style={s.confirmText}>Áp dụng</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { width: 296, backgroundColor: '#101d2d', borderRadius: 14, borderWidth: 1, borderColor: '#2d4158', padding: 12, gap: 10 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#edf4ff', fontSize: 13, fontWeight: '700' },
  closeBtn: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 },
  closeText: { color: '#a6b8cf', fontSize: 12, fontWeight: '600' },
  displayBox: { backgroundColor: '#18283b', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#364d68', gap: 4 },
  exprText: { color: '#f3f8ff', fontSize: 20, fontWeight: '700', textAlign: 'right' },
  previewText: { color: '#6ce6ce', fontSize: 12, textAlign: 'right' },
  errorText: { color: '#ff8a8a' },
  unitRow: { flexDirection: 'row', gap: 6 },
  unitBtn: { flex: 1, minHeight: 48, borderRadius: 8, backgroundColor: '#1b2c42', justifyContent: 'center', alignItems: 'center' },
  unitActive: { backgroundColor: '#6ce6ce' },
  unitText: { color: '#c5d5e9', fontSize: 12, fontWeight: '700' },
  unitTextActive: { color: '#092921' },
  grid: { gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
  keyBtn: { flex: 1, minHeight: 48, borderRadius: 8, backgroundColor: '#1e3046', justifyContent: 'center', alignItems: 'center' },
  opBtn: { backgroundColor: '#253c56' },
  keyText: { color: '#f1f7ff', fontSize: 18, fontWeight: '600' },
  opText: { color: '#6ce6ce', fontWeight: '700' },
  actionBtn: { flex: 1, minHeight: 48, borderRadius: 8, backgroundColor: '#27384e', justifyContent: 'center', alignItems: 'center' },
  actionText: { color: '#dbe7f5', fontSize: 13, fontWeight: '600' },
  confirmBtn: { flex: 2, minHeight: 48, borderRadius: 8, backgroundColor: '#6ce6ce', justifyContent: 'center', alignItems: 'center' },
  confirmText: { color: '#092921', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.35 },
});
