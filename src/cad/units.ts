// Hệ thống đơn vị đo CAD chuẩn Shapr3D và bộ tính biểu thức toán học an toàn.

export type LengthUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft';
export type AngleUnit = 'deg' | 'rad';

export interface UnitSpec {
  id: LengthUnit;
  label: string;
  shortLabel: string;
  // Hệ số quy đổi sang milimét (đơn vị lõi thống nhất trong toàn bộ mô hình).
  toMm: number;
  // Số chữ số thập phân hiển thị mặc định trên giao diện.
  decimals: number;
  // Các bước lưới thích ứng theo đơn vị (từ mịn tới thô).
  gridSteps: readonly number[];
}

export const LENGTH_UNITS: Record<LengthUnit, UnitSpec> = {
  mm: { id: 'mm', label: 'Milimét (mm)', shortLabel: 'mm', toMm: 1, decimals: 2, gridSteps: [0.1, 0.5, 1, 5, 10, 50, 100, 500, 1000] },
  cm: { id: 'cm', label: 'Xentimét (cm)', shortLabel: 'cm', toMm: 10, decimals: 2, gridSteps: [0.1, 0.5, 1, 5, 10, 50, 100] },
  m: { id: 'm', label: 'Mét (m)', shortLabel: 'm', toMm: 1000, decimals: 3, gridSteps: [0.01, 0.05, 0.1, 0.5, 1, 5, 10] },
  in: { id: 'in', label: 'Inch (in)', shortLabel: 'in', toMm: 25.4, decimals: 3, gridSteps: [0.0625, 0.125, 0.25, 0.5, 1, 2, 6, 12] },
  ft: { id: 'ft', label: 'Foot (ft)', shortLabel: 'ft', toMm: 304.8, decimals: 3, gridSteps: [0.1, 0.25, 0.5, 1, 2, 5, 10] },
};

const UNIT_ALIASES: Record<string, LengthUnit> = {
  mm: 'mm',
  cm: 'cm',
  m: 'm',
  in: 'in',
  inch: 'in',
  '"': 'in',
  ft: 'ft',
  foot: 'ft',
  "'": 'ft',
};

export function isLengthUnit(value: unknown): value is LengthUnit {
  return typeof value === 'string' && value in LENGTH_UNITS;
}

export function toMillimeters(value: number, unit: LengthUnit): number {
  return value * LENGTH_UNITS[unit].toMm;
}

export function fromMillimeters(valueMm: number, unit: LengthUnit): number {
  return valueMm / LENGTH_UNITS[unit].toMm;
}

export function formatLength(valueMm: number, unit: LengthUnit, includeUnit = true): string {
  const spec = LENGTH_UNITS[unit];
  const converted = fromMillimeters(valueMm, unit);
  const rounded = Number(converted.toFixed(spec.decimals));
  const text = Object.is(rounded, -0) ? '0' : String(rounded);
  return includeUnit ? `${text} ${spec.shortLabel}` : text;
}

export function formatAngle(degrees: number, unit: AngleUnit = 'deg'): string {
  if (unit === 'rad') {
    const rad = (degrees * Math.PI) / 180;
    return `${Number(rad.toFixed(4))} rad`;
  }
  const rounded = Number(degrees.toFixed(2));
  return `${Object.is(rounded, -0) ? '0' : rounded}°`;
}

// Chọn bước lưới thích ứng giống Shapr3D theo khoảng cách camera (tính bằng mm).
export function adaptiveGridStepMm(cameraDistanceMm: number, unit: LengthUnit): { minorMm: number; majorMm: number } {
  const spec = LENGTH_UNITS[unit];
  const targetMm = Math.max(0.1, cameraDistanceMm / 35);
  let chosen = spec.gridSteps[spec.gridSteps.length - 1] * spec.toMm;
  for (const step of spec.gridSteps) {
    const mm = step * spec.toMm;
    if (mm >= targetMm) {
      chosen = mm;
      break;
    }
  }
  const factor = unit === 'in' ? 4 : 5;
  return { minorMm: chosen, majorMm: chosen * factor };
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' };

export type ExpressionResult =
  | { ok: true; valueMm: number }
  | { ok: false; error: string };

// Phân tích và tính biểu thức CAD không dùng eval().
// Hỗ trợ số âm, dấu phẩy thập phân tiếng Việt, + - * / × ÷ ( ), biến tham số và đơn vị nội tuyến (ví dụ: "2 in + 10 mm").
export function evaluateCadExpression(
  raw: string,
  defaultUnit: LengthUnit = 'mm',
  variables: Record<string, number> = {},
): ExpressionResult {
  const input = raw.trim().replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (!input) return { ok: false, error: 'Biểu thức trống.' };
  if (input.length > 200) return { ok: false, error: 'Biểu thức quá dài.' };

  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) { i++; continue; }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') { tokens.push({ type: 'lparen' }); i++; continue; }
    if (ch === ')') { tokens.push({ type: 'rparen' }); i++; continue; }

    // Đọc số thập phân (hỗ trợ cả '.' và ',').
    if (/[0-9.,]/.test(ch)) {
      const start = i;
      let dots = 0;
      while (i < input.length && /[0-9.,]/.test(input[i])) {
        if (input[i] === '.' || input[i] === ',') dots++;
        i++;
      }
      if (dots > 1) return { ok: false, error: 'Định dạng số không hợp lệ.' };
      const numText = input.slice(start, i).replace(',', '.');
      const num = Number(numText);
      if (!Number.isFinite(num)) return { ok: false, error: 'Giá trị số không hợp lệ.' };

      // Kiểm tra đơn vị đi kèm ngay sau số (tùy chọn, có thể cách bằng khoảng trắng).
      let j = i;
      while (j < input.length && input[j] === ' ') j++;
      let factor = LENGTH_UNITS[defaultUnit].toMm;
      if (j < input.length && (input[j] === '"' || input[j] === "'")) {
        factor = LENGTH_UNITS[UNIT_ALIASES[input[j]]].toMm;
        i = j + 1;
      } else {
        const unitStart = j;
        while (j < input.length && /[a-zA-Z]/.test(input[j])) j++;
        if (j > unitStart) {
          const unitWord = input.slice(unitStart, j).toLowerCase();
          if (unitWord in UNIT_ALIASES) {
            factor = LENGTH_UNITS[UNIT_ALIASES[unitWord]].toMm;
            i = j;
          }
        }
      }
      tokens.push({ type: 'num', value: num * factor });
      continue;
    }

    // Đọc tên biến tham số hoặc hằng số pi.
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) i++;
      const ident = input.slice(start, i);
      if (ident.toLowerCase() === 'pi') {
        tokens.push({ type: 'num', value: Math.PI * LENGTH_UNITS[defaultUnit].toMm });
      } else if (Object.prototype.hasOwnProperty.call(variables, ident)) {
        const val = variables[ident];
        if (!Number.isFinite(val)) return { ok: false, error: `Biến "${ident}" không hợp lệ.` };
        tokens.push({ type: 'num', value: val });
      } else {
        return { ok: false, error: `Không nhận diện được biến "${ident}".` };
      }
      continue;
    }

    return { ok: false, error: `Ký tự không được hỗ trợ: "${ch}".` };
  }

  let pos = 0;
  let depth = 0;

  function parseExpression(): number {
    let left = parseTerm();
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        pos++;
        const right = parseTerm();
        left = tok.value === '+' ? left + right : left - right;
      } else break;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.type === 'op' && (tok.value === '*' || tok.value === '/')) {
        pos++;
        const rightRaw = parseUnary();
        // Khi nhân hoặc chia giữa hai đại lượng đã quy đổi theo defaultUnit, cần chuẩn hóa tỷ lệ không thứ nguyên.
        const scalar = rightRaw / LENGTH_UNITS[defaultUnit].toMm;
        if (tok.value === '/') {
          if (Math.abs(scalar) < 1e-12) throw new Error('Không thể chia cho 0.');
          left = left / scalar;
        } else {
          left = left * scalar;
        }
      } else break;
    }
    return left;
  }

  function parseUnary(): number {
    const tok = tokens[pos];
    if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      pos++;
      const val = parseUnary();
      return tok.value === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = tokens[pos];
    if (!tok) throw new Error('Thiếu toán hạng.');
    if (tok.type === 'num') {
      pos++;
      return tok.value;
    }
    if (tok.type === 'lparen') {
      depth++;
      if (depth > 32) throw new Error('Ngoặc lồng quá sâu.');
      pos++;
      const val = parseExpression();
      const close = tokens[pos];
      if (!close || close.type !== 'rparen') throw new Error('Thiếu dấu ngoặc đóng.');
      pos++;
      depth--;
      return val;
    }
    throw new Error('Cú pháp biểu thức không hợp lệ.');
  }

  try {
    const valueMm = parseExpression();
    if (pos !== tokens.length) return { ok: false, error: 'Biểu thức dư ký tự không hợp lệ.' };
    if (!Number.isFinite(valueMm)) return { ok: false, error: 'Kết quả vượt phạm vi cho phép.' };
    return { ok: true, valueMm };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Không tính được biểu thức.' };
  }
}
