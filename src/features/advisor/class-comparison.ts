import type { ClassMetric } from '../../api/client';
const format = (n: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(n);

export function compareWithClass(value: number | null | undefined, metric: ClassMetric, unit: string): string {
  if (metric.mean === null || metric.sampleSize === 0) return 'Chưa có dữ liệu lớp để so sánh';
  if (value == null || !Number.isFinite(value)) return 'Chưa có số liệu sinh viên để so sánh';
  const delta = Math.round((value - metric.mean) * 10) / 10;
  return delta === 0 ? 'Tương đương trung bình lớp' : `${delta > 0 ? 'Cao' : 'Thấp'} hơn lớp ${format(Math.abs(delta))} ${unit}`;
}
