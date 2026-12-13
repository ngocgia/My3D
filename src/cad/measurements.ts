// Công cụ đo đạc hình học nhanh chuẩn Shapr3D (hiển thị trên thanh đo đáy màn hình):
// khoảng cách điểm-điểm, điểm-đoạn, góc 2 véc-tơ/mặt phẳng, chu vi, diện tích và thể tích khối kín.

import type { Vec3 } from './schema.ts';
import type { Vec2 } from './sketch.ts';
import { formatAngle, formatLength, type AngleUnit, type LengthUnit } from './units.ts';

export interface MeasurementItem {
  label: string;
  valueText: string;
}

export function distance3D(a: Vec3, b: Vec3): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

export function angleBetweenVectorsDeg(u: Vec3, v: Vec3): number {
  const lu = Math.hypot(u[0], u[1], u[2]);
  const lv = Math.hypot(v[0], v[1], v[2]);
  if (lu < 1e-12 || lv < 1e-12) return 0;
  const dot = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv);
  const clamped = Math.max(-1, Math.min(1, dot));
  return (Math.acos(clamped) * 180) / Math.PI;
}

// Khoảng cách ngắn nhất từ điểm P tới đoạn thẳng AB trong không gian 3D.
export function pointToSegmentDistance3D(p: Vec3, a: Vec3, b: Vec3): number {
  const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ap: Vec3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const lenSq = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  if (lenSq < 1e-12) return distance3D(p, a);
  const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / lenSq));
  const closest: Vec3 = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t];
  return distance3D(p, closest);
}

// Chu vi đa giác kín hoặc đường gấp khúc 2D.
export function polylineLength2D(points: Vec2[], closed = true): number {
  if (points.length < 2) return 0;
  let total = 0;
  const limit = closed ? points.length : points.length - 1;
  for (let i = 0; i < limit; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

// Tính diện tích bề mặt và thể tích có dấu từ lưới tam giác (positions phẳng [x,y,z,...], indices tùy chọn).
// Lưu ý: chỉ mang tính xấp xỉ lưới khi đầu vào là lưới tam giác; độ chính xác CAD thực thụ cần lấy từ nhân B-rep.
export function computeMeshProperties(
  positions: Float32Array | number[],
  indices?: Uint32Array | Uint16Array | number[],
): { surfaceAreaMm2: number; volumeMm3: number; triangleCount: number } {
  let area = 0;
  let signedVolume = 0;
  const count = indices ? indices.length : positions.length / 3;
  const triangleCount = Math.floor(count / 3);

  for (let t = 0; t < triangleCount; t++) {
    const i0 = (indices ? indices[t * 3] : t * 3) * 3;
    const i1 = (indices ? indices[t * 3 + 1] : t * 3 + 1) * 3;
    const i2 = (indices ? indices[t * 3 + 2] : t * 3 + 2) * 3;

    const ax = positions[i0], ay = positions[i0 + 1], az = positions[i0 + 2];
    const bx = positions[i1], by = positions[i1 + 1], bz = positions[i1 + 2];
    const cx = positions[i2], cy = positions[i2 + 1], cz = positions[i2 + 2];

    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const crx = aby * acz - abz * acy;
    const cry = abz * acx - abx * acz;
    const crz = abx * acy - aby * acx;
    area += 0.5 * Math.hypot(crx, cry, crz);

    // Thể tích tứ diện có dấu OABC = (a · (b × c)) / 6.
    const bcx = by * cz - bz * cy;
    const bcy = bz * cx - bx * cz;
    const bcz = bx * cy - by * cx;
    signedVolume += (ax * bcx + ay * bcy + az * bcz) / 6;
  }

  return {
    surfaceAreaMm2: area,
    volumeMm3: Math.abs(signedVolume),
    triangleCount,
  };
}

export function formatArea(areaMm2: number, unit: LengthUnit): string {
  const factor = unit === 'mm' ? 1 : unit === 'cm' ? 100 : unit === 'm' ? 1_000_000 : unit === 'in' ? 645.16 : 92903.04;
  const value = Number((areaMm2 / factor).toFixed(2));
  return `${value} ${unit}²`;
}

export function formatVolume(volumeMm3: number, unit: LengthUnit): string {
  const factor = unit === 'mm' ? 1 : unit === 'cm' ? 1000 : unit === 'm' ? 1_000_000_000 : unit === 'in' ? 16387.064 : 28316846.592;
  const value = Number((volumeMm3 / factor).toFixed(2));
  return `${value} ${unit}³`;
}

// Tạo danh sách mục hiển thị cho Thanh đo nhanh (Measurement Bar) chuẩn Shapr3D.
export function formatPointPairMeasurements(
  a: Vec3,
  b: Vec3,
  lengthUnit: LengthUnit,
): MeasurementItem[] {
  const dist = distance3D(a, b);
  return [
    { label: 'Khoảng cách', valueText: formatLength(dist, lengthUnit) },
    { label: 'ΔX', valueText: formatLength(Math.abs(b[0] - a[0]), lengthUnit) },
    { label: 'ΔY', valueText: formatLength(Math.abs(b[1] - a[1]), lengthUnit) },
    { label: 'ΔZ', valueText: formatLength(Math.abs(b[2] - a[2]), lengthUnit) },
  ];
}

export function formatAngleMeasurement(degrees: number, angleUnit: AngleUnit = 'deg'): MeasurementItem {
  return { label: 'Góc', valueText: formatAngle(degrees, angleUnit) };
}
