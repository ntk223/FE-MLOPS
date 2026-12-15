import { useEffect, useState } from 'react';
import type { AdminStatistics } from '../../api/client';
import { AdminStatisticsCharts } from './AdminStatisticsCharts';
import { apiClient } from '../../api';
import { Button, StatCard } from '../ui';
import styles from './AdminStatisticsPanel.module.css';

const count = (value: number) => value.toLocaleString('vi-VN');
const percent = (value: number | null) =>
  value === null ? '—' : `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value * 100)}%`;
const decimal = (value: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value);

export function AdminStatisticsCards({ statistics }: { statistics: AdminStatistics }) {
  const { llm, briefs } = statistics;
  return (
    <div className={styles.grid}>
      <StatCard
        label="Tỷ lệ brief có gọi LLM"
        value={percent(briefs.llmCallRate)}
        accent="primary"
        note={
          briefs.total ? `${count(briefs.withLlmCalls)} / ${count(briefs.total)} brief có lịch sử gọi được ghi nhận` : 'Chưa có bản tóm tắt'
        }
      />
      <StatCard
        label="Gọi LLM thành công"
        value={percent(llm.successRate)}
        accent="primary"
        note={
          llm.totalCalls
            ? `${count(llm.successfulCalls)} / ${count(llm.totalCalls)} yêu cầu trả phản hồi hợp lệ`
            : 'Chưa có yêu cầu LLM được ghi nhận'
        }
      />
      <StatCard
        label="Tỷ lệ chấp nhận brief"
        value={percent(briefs.acceptanceRate)}
        accent="primary"
        note={
          briefs.reviewed
            ? `${count(briefs.accepted)} / ${count(briefs.reviewed)} brief đã duyệt được chấp nhận`
            : 'Chưa có brief được duyệt'
        }
      />
      <StatCard
        label="Brief chờ cố vấn duyệt"
        value={count(briefs.awaitingReview)}
        accent="manual"
        note={`${count(briefs.accepted)} đã chấp nhận · ${count(briefs.rejected)} đã từ chối`}
      />
      <StatCard
        label="Tổng yêu cầu LLM"
        value={count(llm.totalCalls)}
        accent="scored"
        note={`${count(llm.apiErrorCalls)} lỗi API/cấu hình · ${count(llm.validationFailedCalls)} phản hồi không hợp lệ`}
      />
      <StatCard
        label="Thời gian LLM phản hồi"
        value={llm.averageSuccessLatencyMs === null ? '—' : `${decimal(llm.averageSuccessLatencyMs / 1000)} giây`}
        accent="insufficient"
        note="Trung bình các yêu cầu thành công"
      />
    </div>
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
  return (
    <section className={styles.panel} aria-label="Thống kê LLM và duyệt bản tóm tắt" aria-busy={loading}>
      <div className={styles.header}>
        <h2>Hoạt động AI &amp; duyệt bản tóm tắt</h2>
        <span>Toàn bộ lịch sử</span>
      </div>
      <p className={styles.description}>Theo dõi mức sử dụng trợ lý, chất lượng phản hồi và kết quả xem xét của cố vấn.</p>
      {import.meta.env.VITE_USE_MOCK === 'true' && (
        <p className={styles.note}>Dữ liệu minh họa · chưa có nhật ký gọi LLM thật trong chế độ này.</p>
      )}
      {loading && !statistics ? (
        <p className={styles.message} role="status">
          Đang tải thống kê hoạt động…
        </p>
      ) : error && !statistics ? (
        <div className={styles.error} role="alert">
          <p>Chưa tải được thống kê LLM và bản tóm tắt.</p>
          <Button variant="secondary" onClick={() => setRetry((value) => value + 1)}>
            Thử lại thống kê
          </Button>
        </div>
      ) : (
        statistics && (
          <>
            {loading && (
              <p className={styles.note} role="status">
                Đang cập nhật biểu đồ…
              </p>
            )}
            {error && (
              <div className={styles.error} role="alert">
                <p>Chưa cập nhật được số liệu. Đang hiển thị kết quả lần tải gần nhất.</p>
                <Button variant="secondary" onClick={() => setRetry((value) => value + 1)}>
                  Thử lại thống kê
                </Button>
              </div>
            )}
            <AdminStatisticsCards statistics={statistics} />
            <p className={styles.note}>
              Tỷ lệ chấp nhận chỉ tính brief đã duyệt, không gồm brief đang chờ. Mỗi mã brief được đếm một lần theo trạng thái hiện tại; tạo
              lại trên cùng mã không làm tăng số brief. Tỷ lệ gọi LLM tính cả những brief từng có lượt gọi thất bại.
            </p>
            <AdminStatisticsCharts statistics={statistics} days={days} onDaysChange={onDaysChange} loading={loading} />
          </>
        )
      )}
    </section>
  );
}
