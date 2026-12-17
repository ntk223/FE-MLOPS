import { useEffect, useState } from 'react';
import type { AdminStatistics } from '../../api/client';
import { AdminStatisticsCharts } from './AdminStatisticsCharts';
import { apiClient } from '../../api';
import { LoadError } from '../ui/LoadError';
import { Panel } from '../ui';
import ui from '../ui/ui.module.css';

const count = (value: number) => value.toLocaleString('vi-VN');
const percent = (value: number | null) =>
  value === null ? '—' : `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value * 100)}%`;
const decimal = (value: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value);

export function AdminStatisticsCards({ statistics }: { statistics: AdminStatistics }) {
  const { llm, briefs } = statistics;
  const items: [string, string, string][] = [
    [
      'Tỷ lệ brief có gọi LLM',
      percent(briefs.llmCallRate),
      briefs.total ? `${count(briefs.withLlmCalls)} / ${count(briefs.total)} brief có lịch sử gọi được ghi nhận` : 'Chưa có bản tóm tắt',
    ],
    [
      'Gọi LLM thành công',
      percent(llm.successRate),
      llm.totalCalls
        ? `${count(llm.successfulCalls)} / ${count(llm.totalCalls)} yêu cầu trả phản hồi hợp lệ`
        : 'Chưa có yêu cầu LLM được ghi nhận',
    ],
    [
      'Tỷ lệ chấp nhận brief',
      percent(briefs.acceptanceRate),
      briefs.reviewed ? `${count(briefs.accepted)} / ${count(briefs.reviewed)} brief đã duyệt được chấp nhận` : 'Chưa có brief được duyệt',
    ],
    [
      'Brief chờ cố vấn duyệt',
      count(briefs.awaitingReview),
      `${count(briefs.accepted)} đã chấp nhận · ${count(briefs.rejected)} đã từ chối`,
    ],
    [
      'Tổng yêu cầu LLM',
      count(llm.totalCalls),
      `${count(llm.apiErrorCalls)} lỗi API/cấu hình · ${count(llm.validationFailedCalls)} phản hồi không hợp lệ`,
    ],
    [
      'Thời gian LLM phản hồi',
      llm.averageSuccessLatencyMs === null ? '—' : `${decimal(llm.averageSuccessLatencyMs / 1000)} giây`,
      'Trung bình các yêu cầu thành công',
    ],
  ];
  return (
    <ul className={ui.stats}>
      {items.map(([label, value, note]) => (
        <li key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
          <span>{note}</span>
        </li>
      ))}
    </ul>
  );
}

export function AdminStatisticsPanel({
  reloadToken,
  days,
  onDaysChange,
}: {
  reloadToken: number;
  days: number;
  onDaysChange(days: number): void;
}) {
  const [statistics, setStatistics] = useState<AdminStatistics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    void apiClient
      .getAdminStatistics(days)
      .then((value) => {
        if (active) setStatistics(value);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadToken, retry, days]);
  const failed = (message: string) => <LoadError error={null} message={message} onRetry={() => setRetry((value) => value + 1)} />;
  return (
    <Panel title="Hoạt động AI & duyệt bản tóm tắt">
      <div className={ui.stack} aria-busy={loading}>
        <p className={ui.muted}>
          Toàn bộ lịch sử.
          {import.meta.env.VITE_USE_MOCK === 'true' && ' Dữ liệu minh họa, chưa có nhật ký gọi LLM thật.'}
        </p>
        {loading && (
          <p className={ui.muted} role="status">
            {statistics ? 'Đang cập nhật biểu đồ…' : 'Đang tải thống kê hoạt động…'}
          </p>
        )}
        {error &&
          failed(
            statistics
              ? 'Chưa cập nhật được số liệu. Đang hiển thị kết quả lần tải gần nhất.'
              : 'Chưa tải được thống kê LLM và bản tóm tắt.',
          )}
        {statistics && (
          <>
            <AdminStatisticsCards statistics={statistics} />
            <p className={ui.meta}>
              Tỷ lệ chấp nhận chỉ tính brief đã duyệt. Mỗi mã brief được đếm một lần theo trạng thái hiện tại. Tỷ lệ gọi LLM tính cả những
              brief từng có lượt gọi thất bại.
            </p>
            <AdminStatisticsCharts statistics={statistics} days={days} onDaysChange={onDaysChange} loading={loading} />
          </>
        )}
      </div>
    </Panel>
  );
}
