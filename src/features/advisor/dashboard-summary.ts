import type { QueueStats } from '../../api/client';
import type { PredictionStatus } from '../../contracts/api';

export const DASHBOARD_MODULES = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG'] as const;

export interface DashboardSegment {
  status: PredictionStatus;
  label: string;
  count: number;
  color: string;
}

/** Mutually exclusive statuses: manual review never counts as a scored result. */
export function dashboardSegments(stats: QueueStats): DashboardSegment[] {
  return [
    { status: 'scored', label: 'Đã có đánh giá', count: stats.scored, color: '#437d68' },
    { status: 'manual_review', label: 'Cần cố vấn xem xét', count: stats.manualReview, color: '#bb9147' },
    { status: 'insufficient_data', label: 'Thiếu dữ liệu', count: stats.insufficientData, color: '#7c95a0' },
    { status: 'no_prediction', label: 'Chưa có đánh giá', count: stats.noPrediction, color: '#c6cebd' },
  ];
}

export function dashboardRing(segments: DashboardSegment[]): string {
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  if (total === 0) return '#edf1e8';
  let cursor = 0;
  return `conic-gradient(${segments
    .map((segment) => {
      const start = cursor;
      cursor += (segment.count / total) * 100;
      return `${segment.color} ${start}% ${cursor}%`;
    })
    .join(', ')})`;
}
