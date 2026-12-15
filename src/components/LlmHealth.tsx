import { InfoTip, Panel } from './ui';
import { LoadError } from './ui/LoadError';
import { reportsApi } from '../features/reports/api';
import type { LlmHealth } from '../features/reports/api';
import { useLoad } from '../features/reports/use-load';
import type { Loaded } from '../features/reports/use-load';
import styles from './ui/ui.module.css';

const number = (value: number | null) => (value == null ? 'chưa đo' : value.toLocaleString('vi-VN'));
const rate = (value: number | null) =>
  value == null ? 'chưa đo' : `${(value * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
export function LlmHealthView({ data, error, retry }: Loaded<LlmHealth>) {
  return (
    <Panel title="Tình trạng hỗ trợ AI">
      {error ? (
        <LoadError error={error} message="Không thể tải tình trạng hỗ trợ AI." onRetry={retry} />
      ) : !data ? (
        <p role="status">Đang tải…</p>
      ) : !data.enabled ? (
        <p>{data.message}</p>
      ) : data.calls === null || data.calls < data.min_count ? (
        <p>Chưa đủ lượt gọi (&lt;{data.min_count}) để thống kê</p>
      ) : (
        <>
          <p>
            Trong {data.window_days} ngày gần nhất. Số liệu dựa trên dưới {data.min_count} lượt được hiển thị là chưa đo.
          </p>
          <ul className={styles.stats}>
            {(
              [
                ['Số lượt gọi', number(data.calls), 'Số lượt gọi dịch vụ hỗ trợ AI.'],
                [
                  'Tỷ lệ dùng bản dự phòng',
                  rate(data.fallback_rate),
                  'Tỷ lệ bản tóm tắt phải dùng nội dung dự phòng trên tổng số bản tóm tắt.',
                ],
                [
                  'Tỷ lệ không qua kiểm tra',
                  rate(data.validation_failed_rate),
                  'Tỷ lệ lượt gọi có kết quả không qua kiểm tra trên tổng số lượt gọi.',
                ],
                [
                  'Thời gian trung vị',
                  data.latency_ms_p50 == null ? 'chưa đo' : `${number(data.latency_ms_p50)} ms`,
                  'Một nửa lượt gọi có thời gian không vượt mức này.',
                ],
                [
                  'Thời gian p95',
                  data.latency_ms_p95 == null ? 'chưa đo' : `${number(data.latency_ms_p95)} ms`,
                  '95% lượt gọi có thời gian không vượt mức này.',
                ],
              ] as const
            ).map(([label, value, tip]) => (
              <li key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
                <InfoTip label={`Giải thích ${label}`}>{tip}</InfoTip>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
export function LlmHealthPanel() {
  const health = useLoad(reportsApi.llmHealth, 'llm-health');
  return <LlmHealthView {...health} />;
}
