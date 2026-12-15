import type { AdminStatistics } from '../../api/client';
import styles from './AdminStatisticsCharts.module.css';

const formatCount = (n: number) => n.toLocaleString('vi-VN');
const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const colors = { success: '#337b65', review: '#c6a35c', error: '#b76d65' };

type Segment = { label: string; value: number; color: string };
function DonutChart({ title, segments, noun, caption }: { title: string; segments: Segment[]; noun: string; caption?: string }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  let offset = 0;
  const gradient = segments
    .map((s) => {
      const start = offset;
      offset += total ? (s.value / total) * 100 : 0;
      return `${s.color} ${start}% ${offset}%`;
    })
    .join(', ');
  const description = total ? segments.map((s) => `${s.label}: ${formatCount(s.value)}`).join('; ') : 'Chưa có dữ liệu';
  return (
    <section className={styles.card} aria-label={title}>
      <div className={styles.cardHeading}>
        <h3>{title}</h3>
        <span>Toàn bộ lịch sử</span>
      </div>
      <div className={styles.donutBody}>
        <div
          className={styles.donut}
          role="img"
          aria-label={`${title}. ${description}`}
          style={{ background: total ? `conic-gradient(${gradient})` : 'var(--color-border-soft)' }}
        >
          <div className={styles.donutCenter}>
            <strong>{formatCount(total)}</strong>
            <span>{noun}</span>
          </div>
        </div>
        <ul className={styles.breakdown}>
          {segments.map((s) => (
            <li key={s.label}>
              <span className={styles.segmentLabel}>
                <i style={{ background: s.color }} />
                {s.label}
              </span>
              <span>
                <strong>{formatCount(s.value)}</strong>
                <small>
                  {total ? `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format((s.value / total) * 100)}%` : '—'}
                </small>
              </span>
            </li>
          ))}
        </ul>
      </div>
      {!total && <p className={styles.emptyNote}>Chưa có dữ liệu để thể hiện tỷ lệ.</p>}
      {total > 0 && caption && <p className={styles.emptyNote}>{caption}</p>}
    </section>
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
}) {
  const { llm, briefs, llmDaily } = statistics;
  const points = llmDaily.items;
  const total = points.reduce((sum, day) => sum + day.totalCalls, 0);
  const ceiling = Math.max(4, Math.ceil(Math.max(0, ...points.map((p) => p.totalCalls)) / 4) * 4);
  const x = (index: number) => 50 + ((index + 0.5) / Math.max(1, points.length)) * 875;
  const y = (value: number) => 235 - (value / ceiling) * 190;
  const width = Math.min(58, (875 / Math.max(1, points.length)) * 0.65);
  return (
    <div className={styles.charts}>
      <section className={styles.card} aria-label="Xu hướng gọi LLM theo ngày">
        <div className={styles.trendHeader}>
          <div>
            <h3>Lượng gọi LLM theo ngày</h3>
            <p>
              <strong>{formatCount(total)}</strong> yêu cầu · {shortDate(llmDaily.startDate)} – {shortDate(llmDaily.endDate)} · giờ Việt Nam
            </p>
          </div>
          <div className={styles.period} role="group" aria-label="Thời gian thống kê LLM">
            {[7, 30].map((value) => (
              <button key={value} type="button" disabled={loading} aria-pressed={days === value} onClick={() => onDaysChange(value)}>
                {value} ngày
              </button>
            ))}
          </div>
        </div>
        <div className={styles.legend}>
          <span>
            <i style={{ background: colors.success }} />
            Phản hồi hợp lệ
          </span>
          <span>
            <i style={{ background: colors.review }} />
            Phản hồi bị loại
          </span>
          <span>
            <i style={{ background: colors.error }} />
            Lỗi yêu cầu
          </span>
        </div>
        {total === 0 ? (
          <div className={styles.emptyTrend}>Chưa có yêu cầu LLM trong {llmDaily.days} ngày này.</div>
        ) : (
          <div className={styles.chartScroll}>
            <svg
              className={styles.trend}
              viewBox="0 0 960 280"
              role="img"
              aria-label={`Số yêu cầu LLM theo ngày, từ ${llmDaily.startDate} đến ${llmDaily.endDate}`}
            >
              <title>Lượng gọi LLM trong {llmDaily.days} ngày</title>
              <desc>Cột xếp chồng theo phản hồi hợp lệ, phản hồi bị loại và lỗi yêu cầu. Ngày không có lượt gọi có giá trị 0.</desc>
              {[0, 1, 2, 3, 4].map((i) => (
                <g key={i}>
                  <line x1="50" x2="925" y1={y((ceiling * i) / 4)} y2={y((ceiling * i) / 4)} className={styles.gridLine} />
                  <text x="38" y={y((ceiling * i) / 4) + 4} textAnchor="end">
                    {formatCount((ceiling * i) / 4)}
                  </text>
                </g>
              ))}
              {points.map((p, i) => {
                let cumulative = 0;
                const label = `${shortDate(p.date)}: ${p.totalCalls} yêu cầu, ${p.successfulCalls} hợp lệ, ${p.validationFailedCalls} bị loại, ${p.apiErrorCalls} lỗi`;
                return (
                  <g key={p.date} tabIndex={0} role="img" aria-label={label} className={styles.barGroup}>
                    <title>{label}</title>
                    {[
                      [p.successfulCalls, colors.success],
                      [p.validationFailedCalls, colors.review],
                      [p.apiErrorCalls, colors.error],
                    ].map(([value, color], segment) => {
                      cumulative += Number(value);
                      return (
                        <rect
                          key={segment}
                          x={x(i) - width / 2}
                          y={y(cumulative)}
                          width={width}
                          height={(Number(value) / ceiling) * 190}
                          fill={String(color)}
                        />
                      );
                    })}
                    {points.length <= 7 && p.totalCalls > 0 && (
                      <text x={x(i)} y={y(p.totalCalls) - 8} textAnchor="middle" className={styles.totalLabel}>
                        {p.totalCalls}
                      </text>
                    )}
                    {(points.length <= 7 || i === 0 || i === points.length - 1 || i % 7 === 0) && (
                      <text x={x(i)} y="262" textAnchor="middle">
                        {shortDate(p.date)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
        <details className={styles.dataTable}>
          <summary>Xem số liệu theo ngày</summary>
          <div className={styles.tableScroll}>
            <table>
              <caption>Số yêu cầu LLM theo ngày, giờ Việt Nam</caption>
              <thead>
                <tr>
                  <th>Ngày</th>
                  <th>Hợp lệ</th>
                  <th>Bị loại</th>
                  <th>Lỗi</th>
                  <th>Tổng</th>
                </tr>
              </thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.date}>
                    <td>{shortDate(p.date)}</td>
                    <td>{formatCount(p.successfulCalls)}</td>
                    <td>{formatCount(p.validationFailedCalls)}</td>
                    <td>{formatCount(p.apiErrorCalls)}</td>
                    <td>{formatCount(p.totalCalls)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <div className={styles.distributions}>
        <DonutChart
          title="Kết quả phản hồi LLM"
          noun="yêu cầu"
          segments={[
            { label: 'Phản hồi hợp lệ', value: llm.successfulCalls, color: colors.success },
            { label: 'Phản hồi bị loại', value: llm.validationFailedCalls, color: colors.review },
            { label: 'Lỗi yêu cầu', value: llm.apiErrorCalls, color: colors.error },
          ]}
        />
        <DonutChart
          title="Trạng thái duyệt brief"
          noun="bản tóm tắt"
          caption="Tỷ trọng trên tổng brief, gồm cả các bản đang chờ duyệt."
          segments={[
            { label: 'Đã chấp nhận', value: briefs.accepted, color: colors.success },
            { label: 'Chờ cố vấn duyệt', value: briefs.awaitingReview, color: colors.review },
            { label: 'Đã từ chối', value: briefs.rejected, color: colors.error },
          ]}
        />
      </div>
    </div>
  );
}
