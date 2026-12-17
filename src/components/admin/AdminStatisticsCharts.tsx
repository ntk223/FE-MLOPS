import type { ReactElement } from 'react';
import type { AdminStatistics } from '../../api/client';
import { Table } from '../ui';
import ui from '../ui/ui.module.css';
import styles from './AdminStatistics.module.css';

const count = (value: number) => value.toLocaleString('vi-VN');
const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

type Segment = { label: string; value: number; tone: string };

function Shares({ title, segments }: { title: string; segments: Segment[] }): ReactElement {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  return (
    <div className={ui.stackTight}>
      <h3>{title}</h3>
      {total === 0 ? (
        <p className={ui.muted}>Chưa có dữ liệu để thể hiện tỷ lệ.</p>
      ) : (
        segments.map((s) => (
          <div key={s.label} className={ui.barRow}>
            <span>{s.label}</span>
            <span className={ui.bar} aria-hidden="true">
              <span className={s.tone} style={{ width: `${(s.value / total) * 100}%` }} />
            </span>
            <span className={ui.nowrap}>
              {count(s.value)}/{count(total)}
            </span>
          </div>
        ))
      )}
    </div>
  );
}

export function AdminStatisticsCharts({
  statistics,
  days,
  onDaysChange,
  loading = false,
}: {
  statistics: AdminStatistics;
  days: number;
  onDaysChange(days: number): void;
  loading?: boolean;
}): ReactElement {
  const { llm, briefs, llmDaily } = statistics;
  const points = llmDaily.items;
  const total = points.reduce((sum, day) => sum + day.totalCalls, 0);
  const peak = Math.max(1, ...points.map((p) => p.totalCalls));
  return (
    <div className={ui.stack}>
      <div className={ui.stackTight}>
        <div className={styles.head}>
          <h3>Lượng gọi LLM theo ngày</h3>
          <div className={ui.inline} role="group" aria-label="Thời gian thống kê LLM">
            {[7, 30].map((value) => (
              <button
                key={value}
                type="button"
                className={days === value ? `${ui.small} ${ui.buttonPrimary}` : ui.small}
                disabled={loading}
                aria-pressed={days === value}
                onClick={() => onDaysChange(value)}
              >
                {value} ngày
              </button>
            ))}
          </div>
        </div>
        <p className={ui.meta}>
          {count(total)} yêu cầu · {shortDate(llmDaily.startDate)} – {shortDate(llmDaily.endDate)} · giờ Việt Nam
        </p>
        {total === 0 ? (
          <p className={ui.muted}>Chưa có yêu cầu LLM trong {llmDaily.days} ngày này.</p>
        ) : (
          <>
            <div className={ui.legend}>
              <span>
                <i className={styles.valid} />
                Phản hồi hợp lệ
              </span>
              <span>
                <i className={styles.rejected} />
                Phản hồi bị loại
              </span>
              <span>
                <i className={styles.failed} />
                Lỗi yêu cầu
              </span>
            </div>
            <div className={styles.columns}>
              {points.map((p) => {
                const label = `${shortDate(p.date)}: ${p.totalCalls} yêu cầu, ${p.successfulCalls} hợp lệ, ${p.validationFailedCalls} bị loại, ${p.apiErrorCalls} lỗi`;
                return (
                  <div key={p.date} className={styles.column} role="img" tabIndex={0} aria-label={label} title={label}>
                    <span className={styles.failed} style={{ height: `${(p.apiErrorCalls / peak) * 100}%` }} />
                    <span className={styles.rejected} style={{ height: `${(p.validationFailedCalls / peak) * 100}%` }} />
                    <span className={styles.valid} style={{ height: `${(p.successfulCalls / peak) * 100}%` }} />
                  </div>
                );
              })}
            </div>
            <div className={`${styles.head} ${ui.meta}`}>
              <span>{shortDate(llmDaily.startDate)}</span>
              <span>Cao nhất {count(peak)} yêu cầu/ngày</span>
              <span>{shortDate(llmDaily.endDate)}</span>
            </div>
          </>
        )}
        <details className={ui.details}>
          <summary>Xem số liệu theo ngày</summary>
          <Table caption="Số yêu cầu LLM theo ngày, giờ Việt Nam">
            <thead>
              <tr>
                {['Ngày', 'Hợp lệ', 'Bị loại', 'Lỗi', 'Tổng'].map((head) => (
                  <th key={head} scope="col">
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.date}>
                  <th scope="row">{shortDate(p.date)}</th>
                  <td>{count(p.successfulCalls)}</td>
                  <td>{count(p.validationFailedCalls)}</td>
                  <td>{count(p.apiErrorCalls)}</td>
                  <td>{count(p.totalCalls)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </details>
      </div>
      <Shares
        title="Kết quả phản hồi LLM"
        segments={[
          { label: 'Hợp lệ', value: llm.successfulCalls, tone: styles.valid },
          { label: 'Bị loại', value: llm.validationFailedCalls, tone: styles.rejected },
          { label: 'Lỗi yêu cầu', value: llm.apiErrorCalls, tone: styles.failed },
        ]}
      />
      <Shares
        title="Trạng thái duyệt brief"
        segments={[
          { label: 'Chấp nhận', value: briefs.accepted, tone: styles.valid },
          { label: 'Chờ duyệt', value: briefs.awaitingReview, tone: styles.rejected },
          { label: 'Từ chối', value: briefs.rejected, tone: styles.failed },
        ]}
      />
    </div>
  );
}
