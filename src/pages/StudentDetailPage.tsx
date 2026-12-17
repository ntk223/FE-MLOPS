import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { AdvisorBrief, ApiError, BriefStatus, StudentPrediction } from '../contracts/api';
import type { StudentActivity } from '../api/client';
import { apiClient } from '../api';
import { RiskTrajectory } from '../components/RiskTrajectory';
import { PredictionRefresh } from '../components/predictions/PredictionRefresh';
import { AdvisorService } from '../features/advisor/advisor-service';
import { Button, ErrorState, Icon, InfoTip, PageHeader, Panel, RiskBar, StatusBadge, Table } from '../components/ui';
import ui from '../components/ui/ui.module.css';
import { AdvisorChatDrawer } from '../components/chat';
import { AiReviewNotice } from '../components/ai/AiReviewNotice';
import { describeAiError, describeBriefReview } from '../features/ai/ai-failure';
import { FEATURE_LABELS, signalLabel } from '../features/advisor/feature-labels';
import { predictionDisplay } from '../features/advisor/prediction-display';
import styles from './StudentDetailPage.module.css';

const advisorService = new AdvisorService(apiClient);

function formatPercent(value: number | null): string {
  return value === null ? '—' : `${Math.round(value * 100)}%`;
}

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
  return separatorIndex === -1 ? featureName : featureName.slice(separatorIndex + 2);
}

/**
 * Cột "Giá trị của sinh viên" trong bảng tín hiệu — tra giá trị gốc từ
 * prediction.features theo business feature (bỏ prefix `prefix__`).
 * Feature one-hot/nominal không có trong stats gốc → '—'; null → chú thích
 * "Không có dữ liệu"; số → format giống hệt phần thống kê học tập.
 */
function SignalObservedValue({ featureName, features }: { featureName: string; features: Record<string, number | null> }): ReactElement {
  const name = businessFeatureName(featureName);
  const value = features[name];
  if (value === undefined) {
    return <span className={ui.muted}>—</span>;
  }
  if (value === null) {
    return <span className={ui.muted}>Không có dữ liệu</span>;
  }
  return <>{formatStatValue(name, value)}</>;
}

const STATUS_EXPLANATION: Record<StudentPrediction['status'], string> = {
  scored: 'Đủ dữ liệu để mô hình chấm điểm tại ngày cắt.',
  insufficient_data: 'Chưa đủ dữ liệu điểm và bài tập tại ngày cắt. Dự đoán sẽ cập nhật khi có thêm dữ liệu.',
  manual_review: 'Mô hình không chắc chắn. Cần xem xét thủ công trước khi kết luận.',
  no_prediction: 'Mô hình không sinh được dự đoán trong đợt chạy gần nhất.',
};

/** Nhãn tiếng Việt cho category click trong activity_breakdown (§1.13). */
const ACTIVITY_CATEGORY_LABELS: Record<string, string> = {
  forum: 'Diễn đàn',
  resources: 'Tài liệu',
  quiz: 'Quiz',
  homepage: 'Trang chủ',
  content: 'Nội dung',
  subpage: 'Trang con',
  oucontent: 'Nội dung học',
  url: 'Liên kết',
  glossary: 'Thuật ngữ',
  wiki: 'Wiki',
  resource: 'Tài liệu',
  forumng: 'Diễn đàn',
  oucollaborate: 'Lớp trực tuyến',
  ouelluminate: 'Lớp trực tuyến',
  ouwiki: 'Wiki',
  externalquiz: 'Quiz ngoài',
  page: 'Trang bài học',
  questionnaire: 'Khảo sát',
  folder: 'Thư mục',
  sharedsubpage: 'Trang dùng chung',
  dataplus: 'Công cụ dữ liệu',
  dualpane: 'Trang hai cột',
  htmlactivity: 'Hoạt động tương tác',
  repeatactivity: 'Hoạt động lặp lại',
};

export function activityCategoryLabel(category: string): string {
  return ACTIVITY_CATEGORY_LABELS[category] ?? 'Hoạt động khác';
}

const ASSESSMENT_TYPE_LABELS: Record<string, string> = {
  TMA: 'Bài giảng viên chấm',
  CMA: 'Bài máy chấm',
  Exam: 'Bài thi',
};

/**
 * Trạng thái tải card "Hành vi 4 tuần trước ngày cắt" (§1.13):
 * - loading → dòng chờ; error → card hiện dòng nhỏ, không chết trang;
 * - hidden → 404 student_not_found → ẩn card hoàn toàn.
 */
type ActivityLoadState = 'loading' | 'ready' | 'error' | 'hidden';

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
  generated: 'Brief đã tạo (LLM)',
  fallback_review: 'Brief dự phòng — cần cố vấn xem xét',
  unavailable: 'Brief không khả dụng — cần cố vấn xem xét',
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
    <fieldset className={ui.stackTight}>
      <legend>{label}</legend>
      {items.map((item, index) => (
        <div key={index} className={styles.listRow}>
          <input
            value={item}
            disabled={busy}
            aria-label={`${label} #${index + 1}`}
            onChange={(event) => {
              const next = [...items];
              next[index] = event.target.value;
              onChange(next);
            }}
          />
          <Button variant="ghost" disabled={busy} onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))}>
            Xoá
          </Button>
        </div>
      ))}
      <Button variant="secondary" disabled={busy} onClick={() => onChange([...items, ''])}>
        Thêm dòng
      </Button>
    </fieldset>
  );
}

/** Định dạng title của 1 dot timeline bài nộp (§1.13). */
export function submissionTitle(sub: StudentActivity['submissions'][number]): string {
  const type = ASSESSMENT_TYPE_LABELS[sub.assessmentType] ?? 'Bài đánh giá';
  const weight = sub.weight !== null ? ` · trọng số ${sub.weight}` : '';
  if (sub.status === 'not_submitted') {
    return `${type} · không nộp · hạn ngày ${sub.assessmentDay ?? '—'}${weight}`;
  }
  const score = sub.score !== null ? ` · điểm ${sub.score}` : '';
  return `${type} · nộp ngày ${sub.submittedDay ?? '—'}${score}${weight}`;
}

function scoreTone(sub: StudentActivity['submissions'][number]): string {
  if (sub.status === 'not_submitted' || sub.score === null) return '';
  if (sub.score >= 60) return ui.ok;
  return sub.score >= 40 ? ui.warn : ui.danger;
}

/** Weekly clicks, submissions before the cutoff and the click breakdown. */
function ActivityPanel({ activity }: { activity: StudentActivity }): ReactElement {
  const weeks = activity.weeks;
  const maxClicks = Math.max(1, ...weeks.map((week) => week.clicks));

  return (
    <div className={ui.stack}>
      {weeks.length === 0 ? (
        <p className={ui.muted}>Không có dữ liệu hoạt động theo tuần.</p>
      ) : (
        <div className={ui.stackTight}>
          <h3>Lượt nhấp theo tuần</h3>
          {weeks.map((week) => (
            <div key={week.label} className={ui.barRow} title={`${week.daysActive} ngày hoạt động`}>
              <span>{week.label}</span>
              <div className={ui.bar}>
                <span
                  className={week.fromDay < 0 ? ui.barTodo : ui.barDone}
                  style={{ width: `${Math.round((week.clicks / maxClicks) * 100)}%` }}
                />
              </div>
              <span className={ui.nowrap}>{week.clicks.toLocaleString('vi-VN')}</span>
            </div>
          ))}
        </div>
      )}

      <div className={ui.stackTight}>
        <h3>Bài nộp trước ngày cắt</h3>
        {activity.submissions.length === 0 ? (
          <p className={ui.muted}>Không có bài nộp nào trước ngày cắt.</p>
        ) : (
          <ul className={ui.plainList}>
            {activity.submissions.map((sub, index) => (
              <li key={`${sub.assessmentType}-${index}`} className={ui.inline}>
                <span className={`${ui.badge} ${scoreTone(sub)}`}>
                  {sub.status === 'not_submitted' ? 'Không nộp' : sub.score !== null ? `Điểm ${sub.score}` : 'Chưa có điểm'}
                </span>
                <span className={ui.meta}>{submissionTitle(sub)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {activity.activityBreakdown.length > 0 && (
        <p className={ui.meta}>
          {activity.activityBreakdown
            .map((category) => `${activityCategoryLabel(category.category)}: ${category.clicks.toLocaleString('vi-VN')} lượt`)
            .join(' · ')}
        </p>
      )}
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
  const [editingBrief, setEditingBrief] = useState(false);
  const [editDraft, setEditDraft] = useState<BriefEditDraft | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editValidation, setEditValidation] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [activity, setActivity] = useState<StudentActivity | null>(null);
  const [activityState, setActivityState] = useState<ActivityLoadState>('loading');

  useEffect(() => {
    let cancelled = false;
    if (params.codeModule === undefined || params.codePresentation === undefined || params.studentKey === undefined) {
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
          void apiClient
            .getLatestBrief({ codeModule: record.codeModule, codePresentation: record.codePresentation, studentKey: record.studentKey })
            .then((saved) => {
              if (!cancelled) setBrief(saved);
            })
            .catch((cause: unknown) => {
              if (!cancelled) setBriefError(describeAiError(cause, 'Không tải được brief đã lưu. Vui lòng tải lại trang.'));
            });
          setLoading(false);
        }
      })
      .catch((cause: unknown) => {
        if (cancelled) {
          return;
        }
        setError({
          code:
            typeof cause === 'object' && cause !== null && typeof (cause as Record<string, unknown>).code === 'string'
              ? ((cause as Record<string, unknown>).code as string)
              : 'UNKNOWN_ERROR',
          message:
            typeof cause === 'object' && cause !== null && typeof (cause as Record<string, unknown>).message === 'string'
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
    if (params.codeModule === undefined || params.codePresentation === undefined || params.studentKey === undefined) {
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
          typeof cause === 'object' && cause !== null && typeof (cause as Record<string, unknown>).code === 'string'
            ? ((cause as Record<string, unknown>).code as string)
            : 'UNKNOWN_ERROR';
        setActivityState(code === 'HTTP_404' || code === 'STUDENT_NOT_FOUND' ? 'hidden' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [params.codeModule, params.codePresentation, params.studentKey]);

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
      setBrief({ ...brief, reviewStatus: decision });
      setDecisionMessage(decision === 'accepted' ? 'Đã ghi nhận chấp nhận.' : 'Đã ghi nhận từ chối.');
      setFeedback('');
    } catch (cause) {
      setBriefError(describeAiError(cause, 'Không lưu được quyết định.'));
    } finally {
      setBriefAction(null);
    }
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
      supportSuggestions: brief.supportSuggestions.length > 0 ? [...brief.supportSuggestions] : [''],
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
    const emptyReasonIndex = draft.reasons.findIndex((reason) => reason.text.trim() === '');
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
        supportSuggestions: editDraft.supportSuggestions.map((item) => item.trim()).filter((item) => item !== ''),
        limitations: editDraft.limitations.map((item) => item.trim()).filter((item) => item !== ''),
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

  const back = { to: '/', label: 'Hồ sơ học tập' };
  if (loading) {
    return (
      <div className={ui.page}>
        <p className={ui.loading} role="status">
          Đang tải hồ sơ dự đoán…
        </p>
      </div>
    );
  }
  if (error !== null) {
    return (
      <div className={ui.page}>
        <ErrorState
          code={error.code}
          message={error.message}
          action={
            <Button variant="secondary" onClick={() => navigate(-1)}>
              Quay lại danh sách
            </Button>
          }
        />
      </div>
    );
  }
  if (prediction === null) {
    return (
      <div className={ui.page}>
        <p>Không tìm thấy dự đoán.</p>
        <Link to="/">Quay lại danh sách</Link>
      </div>
    );
  }

  const display = predictionDisplay(prediction.status, prediction.predictedLabel);
  const briefReview = brief === null ? null : describeBriefReview(brief);
  const reviewText =
    brief?.reviewStatus === 'accepted' ? 'Đã chấp nhận' : brief?.reviewStatus === 'rejected' ? 'Đã từ chối' : 'Chờ cố vấn xem xét';
  const list = (title: string, items: Array<{ key: string; text: string }>) =>
    items.length > 0 && (
      <div className={ui.stackTight}>
        <h3>{title}</h3>
        <ul>
          {items.map((item) => (
            <li key={item.key}>{item.text}</li>
          ))}
        </ul>
      </div>
    );

  return (
    <div className={ui.page}>
      <PageHeader
        title={prediction.studentKey}
        back={back}
        meta={`${prediction.codeModule} · ${prediction.codePresentation} · chấm lúc ${formatDateTime(prediction.scoredAt)}`}
      >
        <Button variant="primary" onClick={() => setChatOpen(true)}>
          <Icon name="chat" /> Hỏi trợ lý AI
        </Button>
      </PageHeader>

      {brief?.predictionStale && (
        <p role="status" className={`${ui.notice} ${ui.warn}`}>
          Dự đoán đã được cập nhật. Bản tóm tắt AI đang hiển thị dựa trên dữ liệu cũ; hãy tạo lại trước khi duyệt.
        </p>
      )}

      <div className={ui.split}>
        <div className={ui.stack}>
          <Panel
            title="Dự đoán"
            help={
              <InfoTip>
                {STATUS_EXPLANATION[prediction.status]} Độ không chắc chắn đo độ gần ranh giới 50%, không phải khoảng tin cậy.
              </InfoTip>
            }
            actions={
              prediction.reviewReason !== null ? (
                <StatusBadge status={prediction.status} reason={prediction.reviewReason} />
              ) : (
                <StatusBadge status={prediction.status} />
              )
            }
          >
            <dl className={ui.definitions}>
              <div>
                <dt>Điểm nguy cơ</dt>
                <dd>
                  {display.showScore ? (
                    <RiskBar
                      riskScore={prediction.riskScore}
                      threshold={prediction.threshold}
                      uncertainty={prediction.uncertainty}
                      scoreLabel={display.scoreLabel}
                    />
                  ) : (
                    <>
                      — <span className={ui.muted}>{display.note}</span>
                    </>
                  )}
                </dd>
              </div>
              <div>
                <dt>Nhãn dự đoán</dt>
                <dd>{display.label}</dd>
              </div>
              <div>
                <dt>Độ không chắc chắn</dt>
                <dd>{display.showUncertainty ? formatPercent(prediction.uncertainty) : '—'}</dd>
              </div>
            </dl>
            <details className={ui.details}>
              <summary>Thông tin kỹ thuật</summary>
              <dl className={ui.definitions}>
                <div>
                  <dt>Ngưỡng quyết định</dt>
                  <dd>{prediction.threshold ?? '—'}</dd>
                </div>
                <div>
                  <dt>Ngày cắt</dt>
                  <dd>{prediction.cutoffDay}</dd>
                </div>
                <div>
                  <dt>Phiên bản model</dt>
                  <dd>
                    <code>{prediction.modelVersion}</code>
                  </dd>
                </div>
                <div>
                  <dt>Phiên bản dữ liệu</dt>
                  <dd>
                    <code>{prediction.snapshotVersion}</code>
                  </dd>
                </div>
                <div>
                  <dt>Đợt chạy</dt>
                  <dd>
                    <code>{prediction.runId}</code>
                  </dd>
                </div>
              </dl>
            </details>
          </Panel>

          <PredictionRefresh
            key={`${prediction.codeModule}/${prediction.codePresentation}/${prediction.studentKey}`}
            prediction={prediction}
            disabled={briefBusy || editBusy || chatOpen}
            onUpdated={(updated) => {
              setPrediction(updated);
              setBrief((old) => (old ? { ...old, predictionStale: true } : null));
              setEditingBrief(false);
            }}
          />

          <RiskTrajectory
            key={`trajectory/${prediction.codeModule}/${prediction.codePresentation}/${prediction.studentKey}`}
            student={{
              code_module: prediction.codeModule,
              code_presentation: prediction.codePresentation,
              student_key: prediction.studentKey,
            }}
          />

          <Panel title={`Học tập đến ngày ${prediction.cutoffDay}`}>
            {Object.keys(prediction.features).length === 0 ? (
              <p className={ui.muted}>Chưa có thống kê học tập cho sinh viên này.</p>
            ) : (
              <dl className={ui.definitions}>
                {Object.entries(FEATURE_LABELS).map(([name, label]) => {
                  const value = prediction.features[name];
                  return (
                    <div key={name}>
                      <dt>{label}</dt>
                      <dd>{value === null ? '—' : formatStatValue(name, value)}</dd>
                    </div>
                  );
                })}
              </dl>
            )}
          </Panel>

          <Panel
            flush
            title="Tín hiệu đóng góp chính"
            help={
              <InfoTip>
                Mức đóng góp tính bằng Linear SHAP. Tín hiệu là tương quan thống kê, không phải nhân quả; cần xác minh trực tiếp với sinh
                viên.
              </InfoTip>
            }
          >
            {prediction.topSignals.length === 0 ? (
              <p className={ui.muted}>Không có tín hiệu nào cho dự đoán này.</p>
            ) : (
              <Table caption="Các tín hiệu đóng góp vào điểm nguy cơ (SHAP) cùng giá trị quan sát được">
                <thead>
                  <tr>
                    <th scope="col">Chỉ số</th>
                    <th scope="col">Giá trị</th>
                    <th scope="col">Đóng góp (SHAP)</th>
                    <th scope="col">Chiều tác động</th>
                  </tr>
                </thead>
                <tbody>
                  {prediction.topSignals.map((signal) => (
                    <tr key={signal.featureName}>
                      <td title={signal.featureName}>{signalLabel(businessFeatureName(signal.featureName))}</td>
                      <td>
                        <SignalObservedValue featureName={signal.featureName} features={prediction.features} />
                      </td>
                      <td>{signal.contribution.toFixed(3)}</td>
                      <td>{signal.direction === 'increases_risk' ? 'Tăng nguy cơ' : 'Giảm nguy cơ'}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Panel>

          {activityState !== 'hidden' && (
            <Panel title={activity ? `Hành vi đến ngày ${activity.cutoffDay}` : 'Hành vi trước ngày cắt'}>
              {activityState === 'loading' && (
                <p className={ui.loading} role="status">
                  Đang tải dữ liệu hành vi…
                </p>
              )}
              {activityState === 'error' && (
                <p className={`${ui.notice} ${ui.danger}`} role="alert">
                  Không tải được dữ liệu hành vi.
                </p>
              )}
              {activityState === 'ready' && activity !== null && <ActivityPanel activity={activity} />}
            </Panel>
          )}
        </div>

        <Panel title="Bản tóm tắt tư vấn">
          {IS_MOCK_MODE && <p className={ui.notice}>Chế độ demo — nội dung chỉ để minh họa, không phải phản hồi từ LLM thật.</p>}
          {brief === null ? (
            <div className={ui.stack}>
              <p className={ui.muted}>Chưa có bản tóm tắt.</p>
              <div className={ui.inline}>
                <Button
                  variant="secondary"
                  onClick={() => {
                    void handleGenerateBrief();
                  }}
                  disabled={briefBusy}
                >
                  {briefAction === 'generate' ? 'Đang tạo…' : 'Tạo bản tóm tắt'}
                </Button>
              </div>
              {briefError !== null && (
                <p className={`${ui.notice} ${ui.danger}`} role="alert">
                  {briefError}
                </p>
              )}
            </div>
          ) : editingBrief && editDraft !== null ? (
            <form
              className={ui.stack}
              onSubmit={(event) => {
                event.preventDefault();
                void handleSaveBriefEdit();
              }}
            >
              <label className={ui.field}>
                Tóm tắt
                <textarea
                  id="brief-edit-summary"
                  rows={4}
                  value={editDraft.summary}
                  disabled={editBusy}
                  onChange={(event) => updateEditDraft({ summary: event.target.value })}
                />
              </label>
              <fieldset className={ui.stackTight}>
                <legend>Lý do</legend>
                {editDraft.reasons.map((reason, index) => (
                  <div key={index} className={ui.stackTight}>
                    <input
                      value={reason.text}
                      disabled={editBusy}
                      placeholder={`Nội dung lý do #${index + 1}`}
                      aria-label={`Nội dung lý do #${index + 1}`}
                      onChange={(event) => {
                        const next = editDraft.reasons.map((entry, entryIndex) =>
                          entryIndex === index ? { ...entry, text: event.target.value } : entry,
                        );
                        updateEditDraft({ reasons: next });
                      }}
                    />
                    {reason.evidenceFeatures.length > 0 && (
                      <p className={ui.meta}>
                        Dựa trên: {reason.evidenceFeatures.map((name) => signalLabel(businessFeatureName(name))).join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </fieldset>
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
                <p className={`${ui.notice} ${ui.danger}`} role="alert">
                  {editValidation}
                </p>
              )}
              {editError !== null && (
                <p className={`${ui.notice} ${ui.danger}`} role="alert">
                  {editError}
                </p>
              )}
              <div className={ui.inline}>
                <Button type="submit" disabled={editBusy} loading={editBusy}>
                  {editBusy ? 'Đang lưu…' : 'Lưu chỉnh sửa'}
                </Button>
                <Button variant="secondary" disabled={editBusy} onClick={handleCancelEditBrief}>
                  Huỷ
                </Button>
              </div>
            </form>
          ) : (
            <div className={ui.stack}>
              <p className={ui.meta}>
                {IS_MOCK_MODE ? 'Bản tóm tắt minh họa' : BRIEF_STATUS_LABEL[brief.status]} · #{brief.briefId} v{brief.version}
                {brief.createdAt ? ` · ${formatDateTime(brief.createdAt)}` : ''}
                {brief.editedAt ? ` · cố vấn sửa ${formatDateTime(brief.editedAt)}` : ''}
              </p>
              {briefReview !== null && <AiReviewNotice notice={briefReview} role="alert" />}
              <p>{brief.summary}</p>
              {list(
                'Lý do',
                brief.reasons.map((reason, index) => ({ key: `${index}-${reason.text}`, text: reason.text })),
              )}
              {list(
                'Đề xuất hỗ trợ',
                brief.supportSuggestions.map((text) => ({ key: text, text })),
              )}
              {list(
                'Hạn chế',
                brief.limitations.map((text) => ({ key: text, text })),
              )}
              <p className={ui.muted}>Trạng thái xem xét: {reviewText}</p>
              <label className={ui.field} htmlFor="advisor-feedback">
                Phản hồi của cố vấn (không bắt buộc)
                <textarea
                  id="advisor-feedback"
                  rows={3}
                  value={feedback}
                  maxLength={4000}
                  disabled={briefBusy}
                  onChange={(event) => setFeedback(event.target.value)}
                />
              </label>
              {decisionMessage && (
                <p role="status" className={`${ui.notice} ${ui.ok}`}>
                  {decisionMessage}
                </p>
              )}
              {briefError && (
                <p className={`${ui.notice} ${ui.danger}`} role="alert">
                  {briefError}
                </p>
              )}
              <div className={ui.inline}>
                <Button
                  disabled={briefBusy || brief.predictionStale}
                  loading={briefAction === 'accepted'}
                  onClick={() => {
                    void handleDecision('accepted');
                  }}
                >
                  {briefAction === 'accepted' ? 'Đang lưu…' : 'Chấp nhận'}
                </Button>
                <Button
                  disabled={briefBusy || brief.predictionStale}
                  loading={briefAction === 'rejected'}
                  variant="secondary"
                  onClick={() => {
                    void handleDecision('rejected');
                  }}
                >
                  {briefAction === 'rejected' ? 'Đang lưu…' : 'Từ chối'}
                </Button>
                <Button variant="ghost" onClick={handleStartEditBrief} disabled={briefBusy}>
                  Chỉnh sửa
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    void handleGenerateBrief();
                  }}
                  disabled={briefBusy}
                >
                  {briefAction === 'generate' ? 'Đang tạo lại…' : 'Tạo lại'}
                </Button>
              </div>
            </div>
          )}
        </Panel>
      </div>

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
