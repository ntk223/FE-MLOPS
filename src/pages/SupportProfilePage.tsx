import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { InfoTip, LevelBadge, PageHeader, Panel, Table } from '../components/ui';
import { workApi } from '../features/advisor/work-api';
import type { Contact, Detail, Fact, Person, Ref } from '../features/advisor/work-api';
import { apiClient } from '../api';
import type { ClassStatistics, StudentActivity } from '../api/client';
import type { StudentPrediction } from '../contracts/api';
import { StudentLearningOverview } from '../components/predictions/StudentLearningOverview';
import { PredictionRefresh } from '../components/predictions/PredictionRefresh';
import { ProfileSupportPanel } from '../components/support/ProfileSupportPanel';
import { buildSnapshot, createRequestGate, profileState, retryTarget, type ProfileSnapshot } from '../features/advisor/profile-snapshot';
import { ActivityDetails, ActivityInsight } from '../components/ActivityInsight';
import { canEditContact, displayLevel, formatNumber, isForbidden, sourceLabel } from '../features/advisor/work';
import { recentChange } from '../features/advisor/activity-insight';
import { LoadError } from '../components/ui/LoadError';
import { FeedbackHistory, StudentActions } from '../components/StudentActions';
import { ContactDrawer, UPDATE_STATUS } from '../components/ContactDrawer';
import { Icon } from '../components/ui/Icon';
import { feedbackHistory, modelFlagged, shortDate } from '../features/advisor/feedback';
import type { HistoryLine } from '../features/advisor/feedback';
import { channelText, lastContactText, observations, outcomes, statusText } from '../features/advisor/labels';
import { personUrl } from './AdvisorWorkPage';
import styles from '../components/ui/ui.module.css';

export { ContactForm } from '../components/ContactDrawer';
export { observations, outcomes };

type User = { user_id: number; role: string } | null;

/** One tab per module, only for a person with several of them. */
export function ModuleTabs({ person, current, onSelect }: { person: Person; current: Ref; onSelect: (module: Ref) => void }) {
  if (person.modules.length < 2) return null;
  return (
    <div className={styles.tabs} role="group" aria-label="Môn học">
      {person.modules.map((m) => {
        const active =
          m.code_module === current.code_module &&
          m.code_presentation === current.code_presentation &&
          m.student_key === current.student_key;
        return (
          <button
            type="button"
            key={`${m.code_module}/${m.code_presentation}`}
            aria-pressed={active}
            onClick={() => {
              if (!active) onSelect(m);
            }}
          >
            {m.code_module} · {m.code_presentation}
            <LevelBadge level={displayLevel('scored', m.level, null, null)} />
          </button>
        );
      })}
    </div>
  );
}

/** What a `?case=` / `?contact=1` link opens; null while there is nothing to open. */
export function drawerFromSearch(
  search: URLSearchParams,
  contacts: Contact[] | null,
  user: User,
): { editing: Contact | 'new' | null } | null {
  const id = search.get('case');
  if (id && contacts && user) return { editing: contacts.find((c) => String(c.intervention_id) === id && canEditContact(user, c)) ?? null };
  return search.get('contact') === '1' ? { editing: 'new' } : null;
}

/** SCR-02 header: agree/disagree needs a risk level; "add" only when the model did not flag. */
export function ProfileActions({
  student,
  detail,
  onDone,
}: {
  student: Ref;
  detail: Pick<Detail, 'status' | 'risk_level' | 'risk_score' | 'threshold'>;
  onDone: (message: string) => void;
}) {
  return (
    <div className={styles.inline}>
      <span className={styles.muted}>Cảnh báo này:</span>
      <StudentActions student={student} actions={detail.status === 'scored' ? ['assess', 'defer'] : ['defer']} onDone={onDone} />
      {!modelFlagged(detail) && <StudentActions student={student} actions={['manual']} onDone={onDone} />}
    </div>
  );
}

export function ProfileSummary({ detail }: { detail: Detail }) {
  return (
    <div className={styles.stackTight}>
      <LevelBadge level={displayLevel(detail.status, detail.risk_level, detail.risk_score, detail.threshold)} />
      {detail.status === 'insufficient_data' && <p>Thiếu dữ liệu để đánh giá. Không hiển thị mức nguy cơ.</p>}
      {detail.action_data_available === false ? (
        <p className={styles.muted}>Thông tin lý do và liên hệ chưa khả dụng.</p>
      ) : (
        <>
          {detail.reasons?.map((reason, i) => (
            <p key={i}>{reason}</p>
          ))}
          <p className={styles.meta}>Liên hệ gần nhất: {lastContactText(detail.last_contact)}</p>
        </>
      )}
    </div>
  );
}

/** Talking points: a fall in activity from the activity data, then facts below the class median (the raw trend metric is not shown). */
export function TalkingPoints({ facts, activity }: { facts: Fact[] | undefined; activity?: StudentActivity | null }) {
  const change = activity ? recentChange(activity.summary, activity.weeks).own : null;
  const fall =
    change && change.to < change.from
      ? `Hoạt động giảm từ ${formatNumber(change.from)} lượt (tuần 1–2) xuống ${formatNumber(change.to)} lượt (tuần 3–4).`
      : '';
  const gaps =
    facts?.filter((f) => f.name !== 'click_trend_w3_w4' && f.class_median !== null && f.value < f.class_median).slice(0, 3) ?? [];
  return gaps.length || fall ? (
    <ul>
      {fall && <li>{fall}</li>}
      {gaps.map((f) => (
        <li key={f.name}>Trao đổi về {f.label.toLowerCase()} và hỏi sinh viên cần hỗ trợ gì.</li>
      ))}
    </ul>
  ) : (
    <p>Hỏi sinh viên về tình hình học tập và nhu cầu hỗ trợ.</p>
  );
}

function observationText(c: Contact): string {
  return [
    c.needs_support && `Cần hỗ trợ: ${observations.needs_support[c.needs_support]}`,
    c.main_barrier && `Rào cản: ${observations.main_barrier[c.main_barrier]}`,
    c.support_given && `Hỗ trợ: ${observations.support_given[c.support_given]}`,
    c.note && `Ghi chú: ${c.note}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function HistoryTable({ contacts, user, onEdit }: { contacts: Contact[]; user: User; onEdit: (contact: Contact) => void }) {
  return (
    <Table caption="Lịch sử hỗ trợ">
      <thead>
        <tr>
          {['Ngày', 'Người', 'Kênh', 'Trạng thái', 'Hẹn', 'Quan sát', 'Việc'].map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {contacts.map((c) => (
          <tr key={c.intervention_id}>
            <td>{shortDate(c.created_at)}</td>
            <td>{user?.user_id === c.advisor_id ? 'Tôi' : c.advisor_name}</td>
            <td>
              {channelText(c.channel)}
              {sourceLabel(c) && (
                <>
                  {' '}
                  <span className={styles.badge}>{sourceLabel(c)}</span>
                </>
              )}
            </td>
            <td>
              {[statusText(c.status), c.outcome_code && (outcomes[c.outcome_code] ?? c.outcome_code), c.outcome]
                .filter(Boolean)
                .join(' · ')}
            </td>
            <td>{c.follow_up_date ? shortDate(c.follow_up_date) : '—'}</td>
            <td>{observationText(c) || '—'}</td>
            <td>
              {canEditContact(user, c) ? (
                <button
                  type="button"
                  className={styles.small}
                  onClick={() => onEdit(c)}
                  aria-label={`Sửa ca ngày ${shortDate(c.created_at)}`}
                >
                  Sửa
                </button>
              ) : user ? (
                'Ca của người khác'
              ) : (
                '—'
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

/**
 * Main's learning overview (with the class comparison) and the prediction refresh.
 * The overview replaces the older activity cards, which showed the same numbers.
 */
export function ProfileInsightsView({
  prediction,
  activity,
  classStats,
  classStatsLoading,
  classStatsError,
  onUpdated,
}: {
  prediction: StudentPrediction;
  activity: StudentActivity;
  classStats: ClassStatistics | null;
  classStatsLoading: boolean;
  classStatsError: boolean;
  onUpdated: (value: StudentPrediction) => void;
}) {
  return (
    <>
      <StudentLearningOverview
        key={prediction.studentKey}
        prediction={prediction}
        activity={activity}
        loading={false}
        error={false}
        classStats={classStats}
        classStatsLoading={classStatsLoading}
        classStatsError={classStatsError}
      />
      <ActivityDetails activity={activity} />
      <PredictionRefresh prediction={prediction} onUpdated={onUpdated} />
    </>
  );
}

/** Loads the prediction and class averages; falls back to the older activity cards if the prediction is unavailable. */
function ProfileInsights({
  student,
  activity,
  activityError,
  activityLoading,
  onRetry,
  onPrediction,
  onRefreshed,
}: {
  student: Ref;
  activity: StudentActivity | null;
  activityError: unknown;
  activityLoading: boolean;
  onRetry: () => void;
  onPrediction: (prediction: StudentPrediction | null) => void;
  /** Load the activity again (after a re-score, or to retry a cutoff mismatch). */
  onRefreshed: () => void;
}) {
  const [prediction, setPrediction] = useState<StudentPrediction | null>(null);
  const [failed, setFailed] = useState(false);
  const [classStats, setClassStats] = useState<ClassStatistics | null>(null);
  const [classError, setClassError] = useState(false);
  const [shown, setShown] = useState<ProfileSnapshot | null>(null);
  const classGate = useRef(createRequestGate());
  const [classVersion, setClassVersion] = useState(0);
  const [classDone, setClassDone] = useState('');
  const [retrying, setRetrying] = useState(false);
  const retryGate = useRef(createRequestGate());
  useEffect(() => {
    const gate = retryGate.current;
    return () => gate.cancel();
  }, []);
  // The prediction follows the student.
  useEffect(() => {
    let active = true;
    retryGate.current.cancel();
    setRetrying(false);
    setPrediction(null);
    setShown(null);
    setFailed(false);
    apiClient
      .getPrediction({ codeModule: student.code_module, codePresentation: student.code_presentation, studentKey: student.student_key })
      .then((value) => {
        if (!active) return;
        setPrediction(value);
        onPrediction(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the student changes
  }, [student.code_module, student.code_presentation, student.student_key]);
  // Class averages follow the prediction's cutoff and run; a late answer for an older cutoff is dropped.
  const scope = prediction ? `${prediction.codeModule}/${prediction.codePresentation}/${prediction.cutoffDay}/${prediction.runId}` : '';
  const classKey = `${scope}#${classVersion}`;
  useEffect(() => {
    if (!prediction) return;
    const gate = classGate.current;
    const isCurrent = gate.begin();
    setClassStats(null);
    setClassError(false);
    apiClient
      .getClassStatistics(prediction, prediction.cutoffDay)
      .then((stats) => {
        if (isCurrent()) setClassStats(stats);
      })
      .catch(() => {
        if (isCurrent()) setClassError(true);
      })
      .finally(() => {
        if (isCurrent()) setClassDone(classKey);
      });
    return () => gate.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by `scope`, which covers the fields used
  }, [classKey]);
  const next = buildSnapshot(prediction, activity, classStats, classError);
  useEffect(() => {
    if (next) setShown(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `next` is rebuilt every render; its parts are the inputs
  }, [prediction, activity, classStats, classError]);
  if (activityError) return <LoadError error={activityError} message="Không thể tải dữ liệu hoạt động." onRetry={onRetry} />;
  if (!activity && !shown)
    return (
      <p className={styles.loading} role="status">
        Đang tải hoạt động…
      </p>
    );
  if (!prediction) return failed && activity ? <ActivityInsight activity={activity} /> : null;
  // Until activity and class statistics for the new cutoff arrive, the previous snapshot stays whole on screen.
  const state = profileState(next, shown, activityLoading || retrying || classDone !== classKey);
  if (state.kind === 'loading')
    return (
      <p className={styles.loading} role="status">
        Đang tải số liệu học tập…
      </p>
    );
  if (state.kind === 'mismatch')
    return (
      <p className={styles.notice} role="alert">
        Số liệu hoạt động và so sánh lớp chưa khớp với kỳ cập nhật hiện tại.{' '}
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => {
            // The server may have moved to a new cutoff: read the prediction again, then reload the rest for it.
            const isCurrent = retryGate.current.begin();
            const requested = prediction;
            setRetrying(true);
            apiClient
              .getPrediction({
                codeModule: student.code_module,
                codePresentation: student.code_presentation,
                studentKey: student.student_key,
              })
              .catch(() => null)
              .then((fresh) => {
                if (!isCurrent()) return;
                const target = retryTarget(requested, fresh);
                setPrediction(target.prediction);
                onPrediction(target.prediction);
                setClassVersion((n) => n + 1);
                onRefreshed();
                setRetrying(false);
              });
          }}
        >
          Tải lại
        </button>
      </p>
    );
  const view = state.snapshot;
  return (
    <>
      {state.kind === 'updating' && (
        <p className={styles.loading} role="status">
          Đang cập nhật số liệu theo kỳ cập nhật mới…
        </p>
      )}
      <ProfileInsightsView
        prediction={view.prediction}
        activity={view.activity}
        classStats={view.classStats}
        classStatsLoading={false}
        classStatsError={view.classStatsError}
        onUpdated={(value) => {
          setPrediction(value);
          onPrediction(value);
          onRefreshed();
        }}
      />
    </>
  );
}

/** Header actions: both open the same docked panel; "Hỏi trợ lý AI" also opens its assistant part. */
export function PanelButtons({
  open,
  assistant,
  onUpdate,
  onChat,
}: {
  open: boolean;
  assistant: boolean;
  onUpdate: () => void;
  onChat: () => void;
}) {
  return (
    <>
      <button type="button" aria-expanded={open && assistant} onClick={onChat}>
        <Icon name="chat" />
        Hỏi trợ lý AI
      </button>
      <button type="button" className={styles.buttonPrimary} aria-expanded={open} onClick={onUpdate}>
        {UPDATE_STATUS}
      </button>
    </>
  );
}

export function SupportProfilePage() {
  const params = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const student: Ref = {
    code_module: params.codeModule ?? '',
    code_presentation: params.codePresentation ?? '',
    student_key: params.studentKey ?? '',
  };
  const [detail, setDetail] = useState<Detail | null>(null);
  const [activity, setActivity] = useState<StudentActivity | null>(null);
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [activityError, setActivityError] = useState<unknown>(null);
  const [contactsError, setContactsError] = useState<unknown>(null);
  const [user, setUser] = useState<User>(null);
  const [reload, setReload] = useState(0);
  const [runId, setRunId] = useState('');
  const [activityVersion, setActivityVersion] = useState(0);
  const [activityLoading, setActivityLoading] = useState(true);
  const activityKey = useRef('');
  const activityGate = useRef(createRequestGate());
  const [editing, setEditing] = useState<Contact | 'new' | null>(null);
  const [saved, setSaved] = useState(false);
  const [assistant, setAssistant] = useState(false);
  const [focusAssistant, setFocusAssistant] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  const personKey = searchParams.get('person') ?? '';
  const from = (location.state as { from?: string } | null)?.from;
  const [loaded, setLoaded] = useState<Person | null>(null);
  const [personError, setPersonError] = useState<unknown>(null);
  useEffect(() => {
    let active = true;
    setPersonError(null);
    if (personKey)
      workApi
        .myStudent(personKey)
        .then((p) => {
          if (active) setLoaded(p);
        })
        .catch((cause: unknown) => {
          if (active) setPersonError(cause);
        });
    return () => {
      active = false;
    };
  }, [personKey, reload]);
  // A `?person=` that does not hold this module is ignored.
  const person =
    loaded?.person_key === personKey &&
    loaded.modules.some(
      (m) =>
        m.student_key === student.student_key && m.code_module === student.code_module && m.code_presentation === student.code_presentation,
    )
      ? loaded
      : null;
  const update = (target: Contact | 'new') => {
    setEditing(target);
    setAssistant(false);
    setFocusAssistant(0);
    setSaved(false);
  };
  // A panel left open must not carry over to another student.
  useEffect(() => {
    setEditing(null);
    setSaved(false);
    setToast('');
  }, [params.codeModule, params.codePresentation, params.studentKey]);
  const [toast, setToast] = useState('');
  const [feedback, setFeedback] = useState<HistoryLine[] | null>(null);
  const [feedbackError, setFeedbackError] = useState<unknown>(null);
  useEffect(() => {
    let active = true;
    setDetail(null);
    setError(null);
    setContacts(null);
    setContactsError(null);
    workApi
      .detail(student)
      .then((d) => {
        if (active) setDetail(d);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause);
      });
    workApi
      .contacts(student)
      .then((c) => {
        if (active) setContacts(c.items);
      })
      .catch((cause: unknown) => {
        if (active) setContactsError(cause);
      });
    setFeedback(null);
    setFeedbackError(null);
    Promise.all([workApi.assessments(student), workApi.deferrals(student)])
      .then(([a, d]) => {
        if (active) setFeedback(feedbackHistory(a.items, d.items));
      })
      .catch((cause: unknown) => {
        if (active) setFeedbackError(cause);
      });
    workApi
      .currentUser()
      .then((u) => {
        if (active) setUser(u);
      })
      .catch(() => {
        if (active) setUser(null);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: run on listed inputs only
  }, [params.codeModule, params.codePresentation, params.studentKey, reload]);
  // Activity is loaded for the student and again after a re-score, keeping the old data on screen meanwhile.
  useEffect(() => {
    const isCurrent = activityGate.current.begin();
    const key = `${params.codeModule}/${params.codePresentation}/${params.studentKey}`;
    if (activityKey.current !== key) setActivity(null);
    activityKey.current = key;
    setActivityError(null);
    setActivityLoading(true);
    workApi
      .activity(student)
      .then((a) => {
        if (isCurrent()) setActivity(a);
      })
      .catch((cause: unknown) => {
        if (isCurrent()) setActivityError(cause);
      })
      .finally(() => {
        if (isCurrent()) setActivityLoading(false);
      });
    const gate = activityGate.current;
    return () => gate.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: run on listed inputs only
  }, [params.codeModule, params.codePresentation, params.studentKey, reload, activityVersion]);
  const open = contacts?.find((c) => c.status !== 'closed' && canEditContact(user, c));
  useEffect(() => {
    const next = drawerFromSearch(searchParams, contacts, user);
    if (!next) return;
    if (next.editing) update(next.editing);
    setSearchParams(personKey ? { person: personKey } : {}, { replace: true, state: location.state });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: run on listed inputs only
  }, [searchParams, setSearchParams, contacts, user]);
  const loading = (text: string) => (
    <p className={styles.loading} role="status">
      {text}
    </p>
  );
  const retry = () => setReload((v) => v + 1);
  return (
    <>
      <div className={styles.page}>
        <PageHeader
          title={person?.person_key ?? student.student_key}
          back={from?.startsWith('/my-students') ? { to: from, label: 'Sinh viên của tôi' } : { to: '/priority-list', label: 'Bảng việc' }}
          meta={`${student.code_module} · ${student.code_presentation}${detail ? ` · Tuần ${Math.ceil(detail.cutoff_day / 7)}` : ''}`}
        >
          {detail && (
            <PanelButtons
              open={editing !== null}
              assistant={assistant}
              onChat={() => {
                if (!editing) update(open ?? 'new');
                setAssistant(true);
                setFocusAssistant((n) => n + 1);
              }}
              onUpdate={() => update(editing ?? open ?? 'new')}
            />
          )}
        </PageHeader>
        {person && (
          <ModuleTabs
            person={person}
            current={student}
            onSelect={(m) => navigate(personUrl(m, personKey), { replace: true, state: location.state })}
          />
        )}
        {personKey && personError && !isForbidden(personError) ? (
          <LoadError error={personError} message="Không thể tải các môn của sinh viên." onRetry={() => setReload((v) => v + 1)} />
        ) : null}
        {saved && (
          <p role="status" className={`${styles.notice} ${styles.ok}`}>
            Đã cập nhật tình trạng sinh viên.
          </p>
        )}
        {toast && (
          <p role="status" className={`${styles.notice} ${styles.ok}`}>
            {toast}
          </p>
        )}
        {error ? (
          <LoadError
            error={error}
            message="Không thể tải hồ sơ. Vui lòng thử lại."
            forbidden="Bạn không có quyền xem sinh viên này."
            onRetry={retry}
          />
        ) : !detail ? (
          loading('Đang tải hồ sơ…')
        ) : (
          <>
            <ProfileInsights
              key={`${student.code_module}/${student.code_presentation}/${student.student_key}`}
              student={student}
              activity={activity}
              activityError={activityError}
              activityLoading={activityLoading}
              onRetry={retry}
              onPrediction={(value) => setRunId(value?.runId ?? '')}
              onRefreshed={() => {
                setActivityLoading(true);
                setActivityVersion((n) => n + 1);
              }}
            />
            <div className={styles.fluidHalves}>
              <div className={styles.stack}>
                <Panel title="Tình hình">
                  <ProfileSummary detail={detail} />
                  <ProfileActions
                    student={student}
                    detail={detail}
                    onDone={(message) => {
                      setSaved(false);
                      setToast(message);
                      retry();
                    }}
                  />
                </Panel>
              </div>
              <div className={styles.stack}>
                <Panel
                  title="Gợi ý trao đổi"
                  help={
                    <InfoTip end>
                      Đây là gợi ý, không phải quyết định. <Link to="/about">Hệ thống hoạt động thế nào?</Link>
                    </InfoTip>
                  }
                >
                  <TalkingPoints facts={detail.facts} activity={activity} />
                </Panel>
                <Panel title="Đánh giá và hoãn">
                  <FeedbackHistory lines={feedback} error={feedbackError} onRetry={retry} />
                </Panel>
              </div>
            </div>
            <Panel flush title="Lịch sử hỗ trợ">
              {contactsError ? (
                <LoadError error={contactsError} message="Không thể tải lịch sử." onRetry={retry} />
              ) : !contacts ? (
                <div className={styles.body}>{loading('Đang tải lịch sử…')}</div>
              ) : contacts.length === 0 ? (
                <p className={styles.muted}>Chưa có lần liên hệ nào.</p>
              ) : (
                <HistoryTable contacts={contacts} user={user} onEdit={update} />
              )}
            </Panel>
          </>
        )}
        {!error && (
          <ProfileSupportPanel
            key={`${student.code_module}/${student.code_presentation}/${student.student_key}`}
            profile={{ codeModule: student.code_module, codePresentation: student.code_presentation, studentKey: student.student_key }}
            refreshToken={runId}
          />
        )}
      </div>
      {/* Outside the page body, so a reload behind the panel does not drop what is being typed. */}
      {editing && (
        <ContactDrawer
          key={`${student.code_module}/${student.code_presentation}/${student.student_key}/${editing === 'new' ? 'new' : editing.intervention_id}`}
          student={student}
          name={person?.person_key}
          contact={editing === 'new' ? null : editing}
          assistantOpen={assistant}
          onAssistantOpen={setAssistant}
          focusAssistant={focusAssistant}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setSaved(true);
            retry();
          }}
        />
      )}
    </>
  );
}
