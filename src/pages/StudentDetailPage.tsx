import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type {
  AdvisorBrief,
  ApiError,
  BriefStatus,
  StudentPrediction,
} from '../contracts/api';
import type { StudentActivity, ClassStatistics } from '../api/client';
import { apiClient } from '../api';
import { RiskBadge } from '../components/ui/RiskBadge';
import { StudentLearningOverview } from '../components/predictions/StudentLearningOverview';
import { ProfileSupportPanel } from '../components/support/ProfileSupportPanel';
import { PredictionRefresh } from '../components/predictions/PredictionRefresh';
import { AdvisorService } from '../features/advisor/advisor-service';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Spinner,
} from '../components/ui';
import { AdvisorChatDrawer } from '../components/chat';
import { AiReviewNotice } from '../components/ai/AiReviewNotice';
import { describeAiError, describeBriefReview } from '../features/ai/ai-failure';
import { featureLabel, signalLabel } from '../features/advisor/feature-labels';
import { predictionDisplay } from '../features/advisor/prediction-display';
import styles from './StudentDetailPage.module.css';

const advisorService = new AdvisorService(apiClient);
type ActivityLoadState = 'loading' | 'ready' | 'error' | 'hidden';

function formatDateTime(iso: string | null): string {
  if (iso === null) {
    return '—';
  }
  return new Date(iso).toLocaleString('vi-VN');
}

/** Định dạng giá trị thống kê theo ý nghĩa từng chỉ số. */
function formatStatValue(name: string, value: number): string {
  if (name === 'avg_score_submitted') {
    return value.toFixed(1);
  }
  if (name === 'click_trend_w3_w4') {
    return value > 0 ? `+${Math.round(value)}` : Math.round(value).toString();
  }
  return Math.round(value).toLocaleString('vi-VN');
}

/**
 * Tách business feature khỏi tên cột pipeline của model: prefix nhóm nằm
 * trước `__` đầu tiên (vd. `clicks__n_clicks_before_cutoff` →
 * `n_clicks_before_cutoff`). Feature không có prefix (mock/legacy) giữ nguyên.
 */
function businessFeatureName(featureName: string): string {
  const separatorIndex = featureName.indexOf('__');
  return separatorIndex === -1
    ? featureName
    : featureName.slice(separatorIndex + 2);
}

/**
 * Cột "Giá trị của sinh viên" trong bảng tín hiệu — tra giá trị gốc từ
 * prediction.features theo business feature (bỏ prefix `prefix__`).
 * Feature one-hot/nominal không có trong stats gốc → '—'; null → chú thích
 * "Không có dữ liệu"; số → format giống hệt phần thống kê học tập.
 */
function SignalObservedValue({
  featureName,
  features,
}: {
  featureName: string;
  features: Record<string, number | null>;
}): ReactElement {
  const name = businessFeatureName(featureName);
  const value = features[name];
  if (value === undefined) {
    return <span className={styles.muted}>—</span>;
  }
  if (value === null) {
    return <span className={styles.muted}>Không có dữ liệu</span>;
  }
  return <>{formatStatValue(name, value)}</>;
}

/** Bản nháp chỉnh sửa brief (PUT /briefs/{id}, docs/API_CONTRACT.md §1.10). */
interface BriefEditDraft {
  summary: string;
  reasons: Array<{ text: string; evidenceFeatures: string[] }>;
  supportSuggestions: string[];
  limitations: string[];
}

/**
 * Nhãn trạng thái brief (docs/API_CONTRACT.md §1.7). 'fallback_review'/
 * 'unavailable' không được hiển thị như brief do LLM sinh; nguyên nhân cụ thể
 * nằm ở AiReviewNotice (describeBriefReview).
 */
const BRIEF_STATUS_LABEL: Record<BriefStatus, string> = {
  generated: 'Bản tóm tắt đã tạo',
  fallback_review: 'Cần cố vấn xem xét',
  unavailable: 'Chưa tạo được bản tóm tắt',
  accepted: 'Đã chấp nhận',
  rejected: 'Đã từ chối',
};

/** Chỉ true ở mock mode — dùng để hiện/ẩn ghi chú "Chế độ demo". */
const IS_MOCK_MODE = import.meta.env.VITE_USE_MOCK === 'true';

/**
 * List editor cho supportSuggestions/limitations ở chế độ edit brief:
 * mỗi dòng 1 input, có nút xoá dòng và nút thêm dòng.
 */
function StringListEditor({
  label,
  items,
  busy,
  onChange,
}: {
  label: string;
  items: string[];
  busy: boolean;
  onChange(items: string[]): void;
}): ReactElement {
  return (
    <div className={styles.editField}>
      <span className={styles.editLabel}>{label}</span>
      {items.map((item, index) => (
        <div key={index} className={styles.listRow}>
          <input
            className={styles.textInput}
            value={item}
            disabled={busy}
            aria-label={`${label} #${index + 1}`}
            onChange={(event) => {
              const next = [...items];
              next[index] = event.target.value;
              onChange(next);
            }}
          />
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() =>
              onChange(items.filter((_, itemIndex) => itemIndex !== index))
            }
          >
            Xoá
          </Button>
        </div>
      ))}
      <div className={styles.addRow}>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => onChange([...items, ''])}
        >
          + Thêm dòng
        </Button>
      </div>
    </div>
  );
}

export function StudentDetailPage(): ReactElement {
  const params = useParams<{
    codeModule: string;
    codePresentation: string;
    studentKey: string;
  }>();
  const navigate = useNavigate();

  const [prediction, setPrediction] = useState<StudentPrediction | null>(null);
  const [brief, setBrief] = useState<AdvisorBrief | null>(null);
  const [briefAction, setBriefAction] = useState<'generate' | 'accepted' | 'rejected' | null>(null);
  const briefBusy = briefAction !== null;
  const [briefError, setBriefError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [decisionMessage, setDecisionMessage] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [refreshOpen, setRefreshOpen] = useState(false);
  const [editingBrief, setEditingBrief] = useState(false);
  const [editDraft, setEditDraft] = useState<BriefEditDraft | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editValidation, setEditValidation] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [classStats, setClassStats] = useState<ClassStatistics | null>(null);
  const [classStatsLoading, setClassStatsLoading] = useState(false);
  const [classStatsError, setClassStatsError] = useState(false);
  const [activity, setActivity] = useState<StudentActivity | null>(null);
  const [activityState, setActivityState] = useState<ActivityLoadState>('loading');

  useEffect(() => {
    let cancelled = false;
    if (
      params.codeModule === undefined ||
      params.codePresentation === undefined ||
      params.studentKey === undefined
    ) {
      return;
    }
    setLoading(true);
    setError(null);
    advisorService
      .getStudentProfile({
        codeModule: decodeURIComponent(params.codeModule),
        codePresentation: decodeURIComponent(params.codePresentation),
        studentKey: decodeURIComponent(params.studentKey),
      })
      .then((record) => {
        if (!cancelled) {
          setPrediction(record);
          setBrief(null);
          setBriefError(null);
          void apiClient.getLatestBrief({codeModule: record.codeModule, codePresentation: record.codePresentation, studentKey: record.studentKey})
            .then((saved) => { if (!cancelled) setBrief(saved); })
            .catch((cause: unknown) => { if (!cancelled) setBriefError(describeAiError(cause, 'Không tải được bản tóm tắt đã lưu. Vui lòng tải lại trang.')); });
          setLoading(false);
        }
      })
      .catch((cause: unknown) => {
        if (cancelled) {
          return;
        }
        setError({
          code:
            typeof cause === 'object' &&
            cause !== null &&
            typeof (cause as Record<string, unknown>).code === 'string'
              ? ((cause as Record<string, unknown>).code as string)
              : 'UNKNOWN_ERROR',
          message:
            typeof cause === 'object' &&
            cause !== null &&
            typeof (cause as Record<string, unknown>).message === 'string'
              ? ((cause as Record<string, unknown>).message as string)
              : 'Không thể tải hồ sơ dự đoán.',
        });
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params.codeModule, params.codePresentation, params.studentKey]);

  // Brief/version mới không được giữ phản hồi và xác nhận của brief trước.
  useEffect(() => {
    setFeedback('');
    setDecisionMessage(null);
  }, [brief?.briefId, brief?.version]);

  // Card "Hành vi 4 tuần trước ngày cắt" (§1.13) — fetch song song với hồ
  // sơ, lỗi riêng KHÔNG làm chết trang; 404 student_not_found → ẩn card.
  useEffect(() => {
    if (
      params.codeModule === undefined ||
      params.codePresentation === undefined ||
      params.studentKey === undefined
    ) {
      return;
    }
    let cancelled = false;
    setActivityState('loading');
    apiClient
      .getStudentActivity({
        codeModule: decodeURIComponent(params.codeModule),
        codePresentation: decodeURIComponent(params.codePresentation),
        studentKey: decodeURIComponent(params.studentKey),
      })
      .then((record) => {
        if (!cancelled) {
          setActivity(record);
          setActivityState('ready');
        }
      })
      .catch((cause: unknown) => {
        if (cancelled) {
          return;
        }
        const code =
          typeof cause === 'object' &&
          cause !== null &&
          typeof (cause as Record<string, unknown>).code === 'string'
            ? ((cause as Record<string, unknown>).code as string)
            : 'UNKNOWN_ERROR';
        setActivityState(
          code === 'HTTP_404' || code === 'STUDENT_NOT_FOUND'
            ? 'hidden'
            : 'error',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [params.codeModule, params.codePresentation, params.studentKey]);

  useEffect(() => {
    if (!prediction) return;
    let cancelled = false;
    setClassStats(null); setClassStatsLoading(true); setClassStatsError(false);
    void apiClient.getClassStatistics(prediction, prediction.cutoffDay)
      .then(stats => { if (!cancelled) setClassStats(stats); })
      .catch(() => { if (!cancelled) setClassStatsError(true); })
      .finally(() => { if (!cancelled) setClassStatsLoading(false); });
    return () => { cancelled = true; };
  }, [prediction?.codeModule, prediction?.codePresentation, prediction?.cutoffDay, prediction?.runId]);

  async function handleGenerateBrief(): Promise<void> {
    if (prediction === null) {
      return;
    }
    setBriefAction('generate');
    setDecisionMessage(null);
    setBriefError(null);
    try {
      const generated = await apiClient.generateBrief({
        codeModule: prediction.codeModule,
        codePresentation: prediction.codePresentation,
        studentKey: prediction.studentKey,
      });
      setBrief(generated);
    } catch (cause) {
      setBriefError(describeAiError(cause, 'Không tạo được bản tóm tắt.'));
    } finally {
      setBriefAction(null);
    }
  }

  async function handleDecision(decision: 'accepted' | 'rejected'): Promise<void> {
    if (!brief || brief.predictionStale) return;
    setBriefAction(decision);
    setBriefError(null);
    setDecisionMessage(null);
    try {
      await apiClient.saveBriefDecision(brief.briefId, decision, feedback.trim() || undefined);
      setBrief({...brief, reviewStatus: decision});
      setDecisionMessage(decision === 'accepted' ? 'Đã ghi nhận chấp nhận.' : 'Đã ghi nhận từ chối.');
      setFeedback('');
    } catch (cause) {
      setBriefError(describeAiError(cause, 'Không lưu được quyết định.'));
    } finally { setBriefAction(null); }
  }

  /** Vào chế độ edit inline — khởi tạo bản nháp từ brief hiện tại. */
  function handleStartEditBrief(): void {
    if (brief === null) {
      return;
    }
    setEditDraft({
      summary: brief.summary,
      reasons: brief.reasons.map((reason) => ({
        text: reason.text,
        evidenceFeatures: [...reason.evidenceFeatures],
      })),
      // Danh sách rỗng → seed 1 dòng trống để cố vấn có thể thêm nội dung.
      supportSuggestions:
        brief.supportSuggestions.length > 0 ? [...brief.supportSuggestions] : [''],
      limitations: brief.limitations.length > 0 ? [...brief.limitations] : [''],
    });
    setEditError(null);
    setEditValidation(null);
    setEditingBrief(true);
  }

  /** Huỷ edit — quay lại view mode, KHÔNG gọi API. */
  function handleCancelEditBrief(): void {
    setEditingBrief(false);
    setEditDraft(null);
    setEditError(null);
    setEditValidation(null);
  }

  /** Validation client-side — KHÔNG gọi API khi vi phạm. */
  function validateEditDraft(draft: BriefEditDraft): string | null {
    if (draft.summary.trim() === '') {
      return 'Tóm tắt không được để trống.';
    }
    const emptyReasonIndex = draft.reasons.findIndex(
      (reason) => reason.text.trim() === '',
    );
    if (emptyReasonIndex !== -1) {
      return `Lý do #${emptyReasonIndex + 1} đang để trống nội dung.`;
    }
    return null;
  }

  async function handleSaveBriefEdit(): Promise<void> {
    if (brief === null || editDraft === null) {
      return;
    }
    const validation = validateEditDraft(editDraft);
    if (validation !== null) {
      setEditValidation(validation);
      return;
    }
    setEditValidation(null);
    setEditBusy(true);
    setEditError(null);
    try {
      const updated = await apiClient.editBrief(brief.briefId, {
        summary: editDraft.summary.trim(),
        reasons: editDraft.reasons.map((reason) => ({
          text: reason.text.trim(),
          evidenceFeatures: reason.evidenceFeatures,
        })),
        supportSuggestions: editDraft.supportSuggestions
          .map((item) => item.trim())
          .filter((item) => item !== ''),
        limitations: editDraft.limitations
          .map((item) => item.trim())
          .filter((item) => item !== ''),
      });
      setBrief(updated);
      setEditingBrief(false);
      setEditDraft(null);
    } catch (cause) {
      setEditError(describeAiError(cause, 'Không lưu được chỉnh sửa.'));
    } finally {
      setEditBusy(false);
    }
  }

  function updateEditDraft(patch: Partial<BriefEditDraft>): void {
    setEditDraft((previous) => (previous === null ? previous : { ...previous, ...patch }));
  }

  if (loading) {
    return (
      <div className={styles.center}>
        <Spinner label="Đang tải hồ sơ dự đoán…" />
      </div>
    );
  }
  if (error !== null) {
    return (
      <div className={styles.center}>
        <ErrorState code={error.code} message={error.message} />
        <Button variant="secondary" onClick={() => navigate(-1)}>
          Quay lại danh sách
        </Button>
      </div>
    );
  }
  if (prediction === null) {
    return (
      <div className={styles.center}>
        <p>Không tìm thấy dự đoán.</p>
        <Link to="/">Quay lại danh sách</Link>
      </div>
    );
  }

  const display = predictionDisplay(prediction.status, prediction.predictedLabel);
  const briefReview = brief === null ? null : describeBriefReview(brief);

  return (
    <div className={styles.page}>
      <header className={styles.profileHeader}>
        <div>
          <Link to="/" className={styles.backLink}>← Danh sách sinh viên</Link>
          <h1 className={styles.profileTitle}>{prediction.studentKey}</h1>
          <p className={styles.profileSubtitle}>Học phần {prediction.codeModule} · Kỳ {prediction.codePresentation} · Tuần {Math.floor(prediction.cutoffDay / 7) + 1}</p>
        </div>
        <div className={styles.headerActions}>
          {IS_MOCK_MODE && <span className={styles.demoLabel}>Dữ liệu minh họa</span>}
          <Button variant="secondary" onClick={() => setChatOpen(true)}>Hỏi trợ lý AI</Button>
          <Button onClick={() => {
            setRefreshOpen(true);
            requestAnimationFrame(() => {
              const section = document.getElementById('update-student-status');
              section?.querySelector('summary')?.focus({ preventScroll: true });
              section?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            });
          }}>Cập nhật tình trạng sinh viên</Button>
        </div>
      </header>
      <nav className={styles.profileNavigation} aria-label="Nội dung hồ sơ"><a href="#advisor-brief">Bản tóm tắt tư vấn</a><a href="#support-tracking">Sổ hỗ trợ &amp; lịch sử hồ sơ</a></nav>
      <section className={`${styles.riskSummary} ${styles[`riskSummary_${display.tone}`]}`} aria-label="Tình trạng cần quan tâm">
        <div><RiskBadge status={prediction.status} predictedLabel={prediction.predictedLabel} /><p>{display.note}</p></div>
        <span>Cập nhật: {formatDateTime(prediction.scoredAt)}</span>
      </section>
      <StudentLearningOverview key={prediction.studentKey} prediction={prediction} activity={activityState === 'ready' ? activity : null} loading={activityState === 'loading'} error={activityState === 'error'} classStats={classStats} classStatsLoading={classStatsLoading} classStatsError={classStatsError} />
      <p className={styles.profileNote}>Kết quả là gợi ý để cố vấn xem xét. Hãy đối chiếu dữ liệu và trao đổi với sinh viên trước khi lựa chọn hỗ trợ.</p>
      <details id="update-student-status" className={styles.refreshDisclosure} open={refreshOpen} onToggle={(event) => setRefreshOpen(event.currentTarget.open)}>
        <summary>Cập nhật tình trạng &amp; lịch sử đánh giá</summary>
        <PredictionRefresh key={`${prediction.codeModule}/${prediction.codePresentation}/${prediction.studentKey}`}
          prediction={prediction} disabled={briefBusy || editBusy || chatOpen}
          onUpdated={(updated) => {setPrediction(updated); setBrief((old) => old ? {...old, predictionStale: true} : null); setEditingBrief(false);}}
        />
      </details>
      {brief?.predictionStale && <p role="status">Tình trạng đã được cập nhật. Hãy tạo lại bản tóm tắt theo dữ liệu mới trước khi duyệt.</p>}
      <details className={styles.technicalDisclosure}>
        <summary>Thông tin chi tiết về kết quả đánh giá</summary>
        <Card>
          <h2 className={styles.sectionTitle}>Dữ liệu liên quan đến đánh giá</h2>
          <div className={styles.signalScroll}><table className={styles.signalTable}>
            <thead><tr><th>Chỉ số học tập</th><th>Giá trị của sinh viên</th><th>Ảnh hưởng tới đánh giá</th></tr></thead>
            <tbody>{prediction.topSignals.map((signal) => <tr key={signal.featureName}><td>{signalLabel(businessFeatureName(signal.featureName))}</td><td><SignalObservedValue featureName={signal.featureName} features={prediction.features} /></td><td>{signal.direction === 'increases_risk' ? 'Cần lưu ý' : 'Tín hiệu tích cực'}</td></tr>)}</tbody>
          </table></div>
          {!prediction.topSignals.length && <p className={styles.muted}>Chưa có dữ liệu giải thích cho kết quả này.</p>}
          <details className={styles.techDetails}><summary>Thông tin kỹ thuật để đối chiếu</summary>
            <dl className={styles.metaGrid}>
              <div><dt>Điểm dự đoán nội bộ</dt><dd>{prediction.riskScore ?? '—'}</dd></div>
              <div><dt>Ngưỡng đánh giá</dt><dd>{prediction.threshold ?? '—'}</dd></div>
              <div><dt>Phiên bản mô hình</dt><dd><code>{prediction.modelVersion}</code></dd></div>
              <div><dt>Phiên bản dữ liệu</dt><dd><code>{prediction.snapshotVersion}</code></dd></div>
              <div><dt>Đợt xử lý</dt><dd><code>{prediction.runId}</code></dd></div>
            </dl>
          </details>
        </Card>
      </details>

      <Card>
        <h2 id="advisor-brief" className={styles.sectionTitle}>Bản tóm tắt dành cho cố vấn</h2>
        {IS_MOCK_MODE && (
          <p className={styles.demoNote}>
            Chế độ demo — nội dung bên dưới chỉ để minh họa, không phải phản hồi AI thật.
          </p>
        )}
        {brief === null ? (
          <div className={styles.briefActions}>
            <Button
              variant="primary"
              onClick={() => setChatOpen(true)}
            >
              Trao đổi với trợ lý và tạo tóm tắt
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                void handleGenerateBrief();
              }}
              disabled={briefBusy}
            >
              {briefAction === 'generate' ? 'Đang tạo…' : 'Tạo bản tóm tắt nhanh'}
            </Button>
            {briefError !== null && (
              <p className={styles.briefError} role="alert">
                {briefError}
              </p>
            )}
          </div>
        ) : editingBrief && editDraft !== null ? (
          <form
            className={styles.editForm}
            onSubmit={(event) => {
              event.preventDefault();
              void handleSaveBriefEdit();
            }}
          >
            <div className={styles.editField}>
              <label className={styles.editLabel} htmlFor="brief-edit-summary">
                Tóm tắt
              </label>
              <textarea
                id="brief-edit-summary"
                className={styles.textArea}
                rows={4}
                value={editDraft.summary}
                disabled={editBusy}
                onChange={(event) =>
                  updateEditDraft({ summary: event.target.value })
                }
              />
            </div>
            <div className={styles.editField}>
              <span className={styles.editLabel}>Lý do</span>
              {editDraft.reasons.map((reason, index) => (
                <div key={index} className={styles.reasonEditRow}>
                  <input
                    className={styles.textInput}
                    value={reason.text}
                    disabled={editBusy}
                    placeholder={`Nội dung lý do #${index + 1}`}
                    aria-label={`Nội dung lý do #${index + 1}`}
                    onChange={(event) => {
                      const next = editDraft.reasons.map((entry, entryIndex) =>
                        entryIndex === index
                          ? { ...entry, text: event.target.value }
                          : entry,
                      );
                      updateEditDraft({ reasons: next });
                    }}
                  />
                  {reason.evidenceFeatures.length > 0 && (
                    <div className={styles.chipList}>
                      {reason.evidenceFeatures.map((feature) => (
                        <span key={feature} className={styles.chip}>
                          {signalLabel(businessFeatureName(feature))}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <p className={styles.editHint}>
                Các chỉ số được trích dẫn giữ nguyên theo dữ liệu gốc.
              </p>
            </div>
            <StringListEditor
              label="Đề xuất hỗ trợ"
              items={editDraft.supportSuggestions}
              busy={editBusy}
              onChange={(items) => updateEditDraft({ supportSuggestions: items })}
            />
            <StringListEditor
              label="Hạn chế"
              items={editDraft.limitations}
              busy={editBusy}
              onChange={(items) => updateEditDraft({ limitations: items })}
            />
            {editValidation !== null && (
              <p className={styles.validationError} role="alert">
                {editValidation}
              </p>
            )}
            {editError !== null && (
              <p className={styles.briefError} role="alert">
                {editError}
              </p>
            )}
            <div className={styles.editActions}>
              <Button type="submit" disabled={editBusy} loading={editBusy}>
                {editBusy ? 'Đang lưu…' : 'Lưu chỉnh sửa'}
              </Button>
              <Button
                variant="secondary"
                disabled={editBusy}
                onClick={handleCancelEditBrief}
              >
                Huỷ
              </Button>
            </div>
          </form>
        ) : (
          <div className={styles.briefBody}>
            <p>
              <strong>
                Bản tóm tắt #{brief.briefId} · lần {brief.version} ·{' '}
                {IS_MOCK_MODE ? 'Bản tóm tắt minh họa' : BRIEF_STATUS_LABEL[brief.status]}
              </strong>
              {brief.createdAt !== null && brief.createdAt !== undefined && (
                <span> · {formatDateTime(brief.createdAt)}</span>
              )}
            </p>
            {brief.editedAt !== null && brief.editedAt !== undefined && (
              <p className={styles.editedBadge}>
                Đã chỉnh sửa bởi cố vấn · {formatDateTime(brief.editedAt)}
              </p>
            )}
            {briefReview !== null && (
              <AiReviewNotice notice={briefReview} role="alert" />
            )}
            <p>{brief.summary}</p>
            {brief.reasons.length > 0 && (
              <>
                <h3>Lý do</h3>
                <ul>
                  {brief.reasons.map((reason) => (
                    <li key={reason.evidenceFeatures.join('|')}>{reason.text}</li>
                  ))}
                </ul>
              </>
            )}
            {brief.supportSuggestions.length > 0 && (
              <>
                <h3>Đề xuất hỗ trợ</h3>
                <ul>
                  {brief.supportSuggestions.map((suggestion) => (
                    <li key={suggestion}>{suggestion}</li>
                  ))}
                </ul>
              </>
            )}
            {brief.limitations.length > 0 && (
              <>
                <h3>Hạn chế</h3>
                <ul>
                  {brief.limitations.map((limitation) => (
                    <li key={limitation}>{limitation}</li>
                  ))}
                </ul>
              </>
            )}
            <section className={styles.reviewPanel} aria-labelledby="brief-review-heading">
              <div className={styles.reviewHeader}>
                <div>
                  <h4 id="brief-review-heading" className={styles.reviewTitle}>Xem xét bản tóm tắt</h4>
                  <p className={styles.reviewDescription}>Đối chiếu nội dung và ghi lại nhận xét trước khi lưu quyết định.</p>
                </div>
                <Badge color={brief.reviewStatus === 'accepted' ? 'success' : brief.reviewStatus === 'rejected' ? 'neutral' : 'scored'}>
                  {brief.reviewStatus === 'accepted' ? 'Đã chấp nhận' : brief.reviewStatus === 'rejected' ? 'Đã từ chối' : 'Chờ cố vấn xem xét'}
                </Badge>
              </div>
              <div className={styles.feedbackField}>
                <label htmlFor="advisor-feedback" className={styles.feedbackLabel}>
                  Nhận xét của cố vấn <span>Tùy chọn</span>
                </label>
                <textarea
                  id="advisor-feedback"
                  className={`${styles.textArea} ${styles.feedbackInput}`}
                  rows={3}
                  placeholder="Ghi lý do chấp nhận, từ chối hoặc điều cần xác minh…"
                  aria-describedby="feedback-hint feedback-count"
                  value={feedback}
                  maxLength={4000}
                  onChange={(event) => setFeedback(event.target.value)}
                  disabled={briefBusy}
                />
                <div className={styles.feedbackMeta}>
                  <p id="feedback-hint">Quyết định được lưu vào hồ sơ; không tự gửi thông báo cho sinh viên.</p>
                  <span id="feedback-count">{feedback.length.toLocaleString('vi-VN')} / 4.000 ký tự</span>
                </div>
              </div>
              {decisionMessage && <p className={styles.decisionMessage} role="status">{decisionMessage}</p>}
              {briefError && <p className={styles.briefError} role="alert">{briefError}</p>}
              <div className={styles.reviewFooter}>
                <div className={styles.reviewDecisions} role="group" aria-label="Quyết định của cố vấn">
                  <Button disabled={briefBusy || brief.predictionStale} loading={briefAction === 'accepted'} onClick={() => { void handleDecision('accepted'); }}>
                    {briefAction === 'accepted' ? 'Đang lưu…' : 'Chấp nhận'}
                  </Button>
                  <Button disabled={briefBusy || brief.predictionStale} loading={briefAction === 'rejected'} variant="secondary" onClick={() => { void handleDecision('rejected'); }}>
                    {briefAction === 'rejected' ? 'Đang lưu…' : 'Từ chối'}
                  </Button>
                </div>
                <div className={styles.reviewTools} role="group" aria-label="Điều chỉnh bản tóm tắt">
                  <Button variant="ghost" onClick={() => setChatOpen(true)}>Trao đổi với Trợ lý AI</Button>
                  <Button variant="ghost" onClick={handleStartEditBrief} disabled={briefBusy}>Chỉnh sửa</Button>
                  <Button variant="ghost" onClick={() => { void handleGenerateBrief(); }} disabled={briefBusy} loading={briefAction === 'generate'}>
                    {briefAction === 'generate' ? 'Đang tạo lại…' : 'Tạo lại bản tóm tắt'}
                  </Button>
                </div>
              </div>
            </section>
          </div>
        )}
      </Card>

      <ProfileSupportPanel key={`${prediction.codeModule}/${prediction.codePresentation}/${prediction.studentKey}`}
        profile={{codeModule: prediction.codeModule, codePresentation: prediction.codePresentation, studentKey: prediction.studentKey}}
        refreshToken={[prediction.runId, brief?.briefId, brief?.version, brief?.reviewStatus, brief?.editedAt].join('|')} />
      <AdvisorChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        predictionRef={{
          codeModule: prediction.codeModule,
          codePresentation: prediction.codePresentation,
          studentKey: prediction.studentKey,
        }}
        onBriefFinalized={(finalizedBrief) => {
          setBrief(finalizedBrief);
          setBriefError(null);
        }}
      />
    </div>
  );
}
