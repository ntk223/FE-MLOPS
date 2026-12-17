import { useEffect, useRef, useState } from 'react';
import type { PredictionRescore, StudentPrediction } from '../../contracts/api';
import { apiClient } from '../../api';
import { createRequestGate } from '../../features/advisor/request-gate';
import { Button, InfoTip, Panel } from '../ui';
import styles from '../ui/ui.module.css';

export function rescoreError(error: unknown): string {
  const { code = '', message = '' } = (typeof error === 'object' && error !== null ? error : {}) as { code?: string; message?: string };
  // The backend already words these two for the reader.
  if (code === 'stream_service_offline' || code === 'stream_command_in_progress') return message;
  if (/rescore_not_configured|rescore_artifacts_unavailable/.test(message))
    return 'Chức năng cần được quản trị viên cấu hình mô hình và bộ dữ liệu tuần 4 trước khi sử dụng.';
  if (/prediction_changed|artifacts_changed|preview_expired/.test(message))
    return 'Dữ liệu hoặc mô hình đã thay đổi, hoặc bản xem trước đã hết hạn. Hãy tính lại trước khi lưu.';
  if (/rate_limit/.test(message)) return 'Bạn đã tính lại nhiều lần. Vui lòng đợi một phút rồi thử lại.';
  if (/requires_day_27/.test(`${code} ${message}`)) return 'Chức năng chỉ áp dụng cho dự đoán cuối tuần 4 có ngưỡng đã xác định.';
  return 'Không thể cập nhật dự đoán lúc này. Vui lòng thử lại hoặc liên hệ quản trị viên.';
}

export function scoreText(prediction: StudentPrediction): string {
  return prediction.status === 'insufficient_data' || prediction.status === 'no_prediction' || prediction.riskScore === null
    ? 'Chưa đủ dữ liệu để hiển thị điểm'
    : `${(prediction.riskScore * 100).toFixed(1)}%${prediction.status === 'manual_review' ? ' (tham khảo)' : ''}`;
}
const dateText = (value: string | null) => (value ? new Date(value).toLocaleString('vi-VN') : '—');

export function PredictionRefresh({
  prediction,
  onUpdated,
  disabled = false,
}: {
  prediction: StudentPrediction;
  onUpdated: (value: StudentPrediction) => void;
  disabled?: boolean;
}) {
  const [preview, setPreview] = useState<PredictionRescore | null>(null);
  const [history, setHistory] = useState<PredictionRescore[]>([]);
  const [busy, setBusy] = useState<'preview' | 'confirm' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const scope = `${prediction.codeModule}/${prediction.codePresentation}/${prediction.studentKey}`;
  const liveScope = useRef(scope);
  liveScope.current = scope;
  // Only the newest confirm may answer, and nothing after unmount or a change of student.
  const gate = useRef(createRequestGate());
  useEffect(() => {
    const current = gate.current;
    return () => current.cancel();
  }, [scope]);
  const previewRegion = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    setHistoryError(false);
    void apiClient
      .predictionHistory(prediction)
      .then((rows) => {
        if (active) setHistory(rows);
      })
      .catch(() => {
        if (active) setHistoryError(true);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: re-run only when scope or history version changes
  }, [scope, historyVersion]);
  useEffect(() => {
    setPreview(null);
    setError(null);
    setMessage(null);
  }, [scope]);
  useEffect(() => {
    if (preview) previewRegion.current?.focus();
  }, [preview]);

  async function calculate() {
    const requestedScope = scope;
    setBusy('preview');
    setError(null);
    setMessage(null);
    setPreview(null);
    try {
      const next = await apiClient.previewPrediction(prediction);
      if (liveScope.current !== requestedScope) return;
      if ('queued' in next) setMessage(next.queued);
      else setPreview(next);
    } catch (cause) {
      if (liveScope.current === requestedScope) setError(rescoreError(cause));
    } finally {
      if (liveScope.current === requestedScope) setBusy(null);
    }
  }
  async function confirm() {
    if (!preview) return;
    const requestedScope = scope;
    const isCurrent = gate.current.begin();
    setBusy('confirm');
    setError(null);
    try {
      await apiClient.confirmPrediction(prediction, preview.requestId);
      const latest = await apiClient.getPrediction(prediction);
      if (!isCurrent() || liveScope.current !== requestedScope) return;
      onUpdated(latest);
      setPreview(null);
      setHistoryVersion((v) => v + 1);
      setMessage('Đã lưu dự đoán và lịch sử. Bản tóm tắt AI trước đó cần được cập nhật.');
    } catch (cause) {
      if (isCurrent() && liveScope.current === requestedScope) setError(rescoreError(cause));
    } finally {
      if (isCurrent() && liveScope.current === requestedScope) setBusy(null);
    }
  }
  return (
    <Panel
      title="Cập nhật dự đoán"
      help={
        <InfoTip>
          {prediction.cutoffDay !== null && prediction.cutoffDay > 27
            ? 'Hồ sơ theo dữ liệu hằng tuần: yêu cầu chấm lại áp dụng cho cả khoá 2014B và tự lưu kết quả.'
            : 'Tính lại từ bộ dữ liệu tuần 4 đã cấu hình. Xem trước kết quả rồi mới lưu.'}
        </InfoTip>
      }
      actions={
        <Button variant="secondary" loading={busy === 'preview'} disabled={disabled || busy !== null} onClick={() => void calculate()}>
          {busy === 'preview' ? 'Đang tính dự đoán…' : 'Tính lại qua ML'}
        </Button>
      }
    >
      <div className={styles.stack}>
        {error && (
          <p role="alert" className={`${styles.notice} ${styles.danger}`}>
            {error}
          </p>
        )}
        {message && (
          <p role="status" className={`${styles.notice} ${styles.ok}`}>
            {message}
          </p>
        )}
        {preview && (
          <div ref={previewRegion} tabIndex={-1} className={styles.stack} role="region" aria-label="So sánh dự đoán trước khi lưu">
            <h3>{preview.demo ? 'Xem trước minh họa, chưa gọi ML thật' : 'Kết quả xem trước, chưa lưu'}</h3>
            <dl className={styles.definitions}>
              <dt>Hiện tại</dt>
              <dd>
                <strong>{scoreText(preview.before)}</strong> · {preview.before.modelVersion} · {dateText(preview.before.scoredAt)}
              </dd>
              <dt>Kết quả mới</dt>
              <dd>
                <strong>{scoreText(preview.after)}</strong> · {preview.after.modelVersion} · dữ liệu {preview.after.snapshotVersion}
              </dd>
              <dt>Mốc dữ liệu</dt>
              <dd>Ngày {preview.after.cutoffDay}</dd>
              <dt>Ngưỡng</dt>
              <dd>{preview.after.threshold === null ? '—' : `${(preview.after.threshold * 100).toFixed(1)}%`}</dd>
            </dl>
            {preview.before.riskScore === preview.after.riskScore && <p>Điểm không thay đổi.</p>}
            <p className={styles.muted}>
              Bản xem trước có hiệu lực 15 phút. Lưu sẽ giữ lịch sử và kết thúc các phiên hỏi đáp đang dùng dữ liệu cũ.
            </p>
            <div className={styles.inline}>
              <Button disabled={disabled || busy !== null} loading={busy === 'confirm'} onClick={() => void confirm()}>
                Xác nhận lưu dự đoán
              </Button>
              <Button variant="ghost" disabled={busy !== null} onClick={() => setPreview(null)}>
                Bỏ bản xem trước
              </Button>
            </div>
          </div>
        )}
        <details className={styles.details}>
          <summary>
            Lịch sử cập nhật ({history.length}
            {history.length === 20 ? ' gần nhất' : ''})
          </summary>
          {historyError ? (
            <p role="status">
              Chưa tải được lịch sử.{' '}
              <button type="button" className={styles.linkButton} onClick={() => setHistoryVersion((v) => v + 1)}>
                Tải lại
              </button>
            </p>
          ) : history.length === 0 ? (
            <p>Chưa có lượt cập nhật đã lưu.</p>
          ) : (
            <ol className={styles.plainList}>
              {history.map((row) => (
                <li key={row.requestId}>
                  <strong>
                    {scoreText(row.before)} thành {scoreText(row.after)}
                  </strong>{' '}
                  <span className={styles.meta}>
                    {dateText(row.confirmedAt)} · Người lưu #{row.actorId}
                    {row.demo ? ' · Minh họa' : ''} · {row.after.modelVersion}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </details>
      </div>
    </Panel>
  );
}
