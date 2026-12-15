import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { workApi } from '../features/advisor/work-api';
import type { Contact, Item, Priority, Ref } from '../features/advisor/work-api';
import { attentionText, displayLevel, peopleByModule, sourceLabel, weekRows } from '../features/advisor/work';
import { shortDate } from '../features/advisor/feedback';
import { channelText, statusText } from '../features/advisor/labels';
import { LoadError } from '../components/ui/LoadError';
import { StudentActions } from '../components/StudentActions';
import { UPDATE_STATUS } from '../components/ContactDrawer';
import { exportError, saveBlob } from '../features/reports/download';
import { Icon, InfoTip, LevelBadge, PageHeader, Panel, Table } from '../components/ui';
import styles from '../components/ui/ui.module.css';

export const profileUrl = (r: Ref): string =>
  `/predictions/${encodeURIComponent(r.code_module)}/${encodeURIComponent(r.code_presentation)}/${encodeURIComponent(r.student_key)}`;
/** Adds `?person=`, so the profile can offer one tab per module. */
export function personUrl(r: Ref, person?: string, query = ''): string {
  const search = new URLSearchParams(query);
  if (person) search.set('person', person);
  const text = search.toString();
  return text ? `${profileUrl(r)}?${text}` : profileUrl(r);
}
const attention = (item: Item | undefined) =>
  item?.total_modules != null && (
    <span className={`${styles.badge} ${item.flagged_modules ? styles.info : ''}`}>
      {attentionText(item.flagged_modules ?? 0, item.total_modules)}
    </span>
  );
const trendLabel: Record<string, string> = { rising: 'Tăng', falling: 'Giảm', flat: 'Ổn định', unknown: 'Chưa đủ dữ liệu' };
export const trendText = (trend: string): string => trendLabel[trend] ?? 'Chưa đủ dữ liệu';
const trendArrow: Record<string, string> = { rising: ' ↑', falling: ' ↓', flat: ' →' };
const rowKey = (r: Ref): string => `${r.code_module}-${r.code_presentation}-${r.student_key}`;

const DEFAULT_ROWS = 15;
const primaryLink = `${styles.linkButton} ${styles.buttonPrimary}`;

export function Rows({ items, contact = false, onDone }: { items: Item[]; contact?: boolean; onDone?: (message: string) => void }) {
  if (!items.length) return <p>Không có sinh viên trong nhóm này.</p>;
  return (
    <ul className={styles.rows}>
      {items.map((item) => (
        <li className={styles.row} key={item.person_key ?? rowKey(item)}>
          <div className={styles.who}>
            <strong>{item.person_key ?? item.student_key}</strong>
            <span className={styles.meta}>
              {item.code_module} · {item.code_presentation}
            </span>
            <LevelBadge level={displayLevel(item.status, item.risk_level, item.risk_score, item.threshold)} />
            {attention(item)}
          </div>
          <div className={styles.why}>
            {item.reasons?.slice(0, 2).map((reason, i) => (
              <p key={i}>{reason}</p>
            ))}
            <p className={styles.meta}>
              Xu hướng: {trendText(item.trend)}
              {trendArrow[item.trend]} · Liên hệ gần nhất:{' '}
              {item.last_contact
                ? `${shortDate(item.last_contact.at)}, ${statusText(item.last_contact.status).toLowerCase()}`
                : 'Chưa ghi nhận'}
            </p>
            {item.last_deferral?.reason_code === 'overloaded' && (
              <p>
                <span className={`${styles.badge} ${styles.warn}`}>Đã hoãn: quá tải ({shortDate(item.last_deferral.created_at)})</span>
              </p>
            )}
          </div>
          <div className={styles.rowActions}>
            {contact && (
              <Link className={primaryLink} to={personUrl(item, item.person_key, 'contact=1')}>
                {UPDATE_STATUS}
              </Link>
            )}
            <Link className={contact ? styles.quiet : styles.linkButton} to={personUrl(item, item.person_key)}>
              Xem hồ sơ
            </Link>
            {contact && <StudentActions student={item} actions={['defer']} onDone={onDone} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Whole days between the appointment and today; negative while it is still ahead. */
export function daysOverdue(followUp: string | null, today: string): number {
  return followUp ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${followUp}T00:00:00Z`)) / 86400000) : 0;
}
export function dueText(days: number): string {
  if (days < 0) return 'Sắp tới';
  return days === 0 ? 'Đến hạn hôm nay' : `Quá hạn ${days} ngày`;
}
const dueTone = (days: number): string => (days > 0 ? styles.danger : days === 0 ? styles.warn : '');
const caseUrl = (c: Contact, person?: string): string => personUrl(c, person, `case=${c.intervention_id}`);

export function DueList({
  followups,
  today,
  people = () => undefined,
}: {
  followups: Contact[];
  today: string;
  people?: (ref: Ref) => Item | undefined;
}) {
  if (!followups.length) return <p>Không có lượt hẹn đến hạn.</p>;
  return (
    <ul className={styles.rows}>
      {followups.map((c) => {
        const days = daysOverdue(c.follow_up_date, today);
        const person = people(c);
        const personKey = c.person_key ?? person?.person_key;
        return (
          <li className={styles.row} key={c.intervention_id}>
            <div className={styles.who}>
              <strong>{personKey ?? c.student_key}</strong>
              <span className={styles.meta}>
                {c.code_module} · {c.code_presentation}
              </span>
              {attention(person)}
              <span className={`${styles.badge} ${dueTone(days)}`}>{dueText(days)}</span>
            </div>
            <div className={styles.why}>
              <p>
                Lần trước {shortDate(c.contacted_at ?? c.created_at)}: {channelText(c.channel).toLowerCase()},{' '}
                {statusText(c.status).toLowerCase()}
              </p>
              {(sourceLabel(c) || days > 7) && (
                <p className={styles.inline}>
                  {sourceLabel(c) && <span className={styles.badge}>{sourceLabel(c)}</span>}
                  {days > 7 && <span className={`${styles.badge} ${styles.danger}`}>Cần ưu tiên theo dõi</span>}
                </p>
              )}
            </div>
            <div className={styles.rowActions}>
              <Link className={primaryLink} to={caseUrl(c, personKey)}>
                {UPDATE_STATUS}
              </Link>
              <Link className={styles.quiet} to={personUrl(c, personKey)}>
                Xem hồ sơ
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** SCR-01b table. */
export function FollowUpTable({ followups, today }: { followups: Contact[]; today: string }) {
  if (!followups.length)
    return (
      <div className={`${styles.empty} ${styles.body}`}>
        <p>Không có ca nào đến hạn theo dõi.</p>
        <Link className={styles.linkButton} to="/priority-list">
          Về việc tuần này
        </Link>
      </div>
    );
  return (
    <Table caption="Ca có ngày hẹn">
      <thead>
        <tr>
          {['Sinh viên', 'Học phần', 'Lần trước', 'Ngày hẹn', 'Tình trạng', 'Việc'].map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {followups.map((c) => {
          const days = daysOverdue(c.follow_up_date, today);
          return (
            <tr key={c.intervention_id}>
              <td>
                <Link to={personUrl(c, c.person_key)}>
                  <strong>{c.person_key ?? c.student_key}</strong>
                </Link>
              </td>
              <td>
                {c.code_module} · {c.code_presentation}
              </td>
              <td>
                {channelText(c.channel)} · {statusText(c.status)}
                {sourceLabel(c) && (
                  <>
                    {' '}
                    <span className={styles.badge}>{sourceLabel(c)}</span>
                  </>
                )}
              </td>
              <td>{c.follow_up_date ? shortDate(c.follow_up_date) : '—'}</td>
              <td>
                <span className={`${styles.badge} ${dueTone(days)}`}>
                  {dueText(days)}
                  {days > 7 ? ' (trên 7 ngày)' : ''}
                </span>
              </td>
              <td>
                <Link className={`${primaryLink} ${styles.small}`} to={caseUrl(c, c.person_key)}>
                  {UPDATE_STATUS}
                </Link>
              </td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

export function FollowUpsPage() {
  const [data, setData] = useState<{ items: Contact[]; today: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const [daysAhead, setDaysAhead] = useState(7);
  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    workApi
      .followups(daysAhead)
      .then((follow) => {
        if (active) setData(follow);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause);
      });
    return () => {
      active = false;
    };
  }, [reload, daysAhead]);
  return (
    <div className={styles.page}>
      <PageHeader
        title="Theo dõi đến hạn"
        meta={data ? `Hôm nay ${shortDate(data.today)}/${data.today.slice(0, 4)} · ${data.items.length} ca` : undefined}
      />
      <div className={styles.filters}>
        <label>
          Hiển thị
          <select value={daysAhead} onChange={(e) => setDaysAhead(Number(e.target.value))}>
            <option value={7}>Đến hạn và 7 ngày tới</option>
            <option value={0}>Chỉ đến hạn</option>
          </select>
        </label>
      </div>
      {error ? (
        <LoadError error={error} message="Không thể tải lịch hẹn." onRetry={() => setReload(reload + 1)} />
      ) : !data ? (
        <p className={styles.loading} role="status">
          Đang tải lịch hẹn…
        </p>
      ) : (
        <Panel flush>
          <FollowUpTable followups={data.items} today={data.today} />
        </Panel>
      )}
    </div>
  );
}

export interface Week {
  priority: Priority;
  followups: Contact[];
  assigned: number;
  modules: string[];
  predictions: number | null;
}

/** Loads SCR-01. `predictions` is only asked for when the week is empty, to tell "not scored" from "done". */
export async function loadWeek(module: string): Promise<Week> {
  const [priority, follow, assignments] = await Promise.all([workApi.priority(module), workApi.followups(), workApi.assignments()]);
  const followups = follow.items.filter((c) => !module || c.code_module === module);
  const empty = !priority.items.length && !priority.needs_review.total && !followups.length;
  const predictions = empty && assignments.total > 0 ? (await workApi.predictionTotal(module)).total : null;
  const modules = [...new Set((assignments.items ?? []).map((a) => a.code_module))].sort();
  return { priority, followups, assigned: assignments.total, modules, predictions };
}

export type Notice = 'unassigned' | 'unscored' | 'done' | 'full' | null;

export function weekNotice(week: Week, limit: number): Notice {
  if (week.assigned === 0) return 'unassigned';
  if (week.predictions === 0) return 'unscored';
  if (week.predictions !== null) return 'done';
  const rows = weekRows(week.followups, week.priority.items, limit);
  return rows.due.length >= limit && !rows.contact.length ? 'full' : null;
}

export const NOTICE_TEXT: Record<Exclude<Notice, null>, string> = {
  unassigned: 'Bạn chưa được phân công sinh viên. Liên hệ quản trị.',
  unscored: 'Chưa có dữ liệu mốc tuần — danh sách có sau ngày 13 của học phần.',
  done: 'Bạn đã xử lý hết việc tuần này.',
  full: 'Bạn đã đủ việc tuần này.',
};

/** Number of student rows WeekSections puts on screen; the CSV asks for the same number. */
export function shownRowCount(week: Week, limit: number): number {
  const notice = weekNotice(week, limit);
  if (notice !== null && notice !== 'full') return 0;
  const rows = weekRows(week.followups, week.priority.items, limit, week.priority.needs_review.items);
  return rows.due.length + rows.contact.length + rows.review.length;
}

/** The body of SCR-01 once loaded. */
export function WeekSections({
  week,
  limit,
  onDone,
  onMore,
}: {
  week: Week;
  limit: number;
  onDone: (message: string) => void;
  onMore: () => void;
}) {
  const notice = weekNotice(week, limit);
  const rows = weekRows(week.followups, week.priority.items, limit, week.priority.needs_review.items);
  const hidden = week.priority.needs_review.items.length - rows.review.length;
  if (notice === 'unassigned' || notice === 'unscored') return <p className={styles.notice}>{NOTICE_TEXT[notice]}</p>;
  if (notice === 'done')
    return (
      <div className={`${styles.notice} ${styles.ok}`}>
        <p>{NOTICE_TEXT.done}</p>
      </div>
    );
  return (
    <>
      {notice === 'full' && (
        <p className={styles.notice} role="status">
          {NOTICE_TEXT.full}
        </p>
      )}
      <Panel flush title={`Đến hạn theo dõi (${rows.dueTotal})`}>
        <DueList
          followups={rows.due}
          today={week.priority.today}
          people={peopleByModule([...week.priority.items, ...week.priority.needs_review.items])}
        />
      </Panel>
      <Panel flush title={`Cần liên hệ (${rows.contact.length})`}>
        <Rows contact onDone={onDone} items={rows.contact} />
      </Panel>
      <Panel
        flush
        title={`Cần xem xét thủ công (${week.priority.needs_review.total - hidden})`}
        help={<InfoTip>Hệ thống chưa đủ dữ liệu để xếp mức cho những sinh viên này. Mở hồ sơ để tự xem.</InfoTip>}
      >
        <Rows items={rows.review} />
      </Panel>
      {rows.moreDue && (
        <div>
          <button type="button" onClick={onMore}>
            Xem thêm
          </button>
        </div>
      )}
    </>
  );
}

export function AdvisorWorkPage() {
  const [week, setWeek] = useState<Week | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const [toast, setToast] = useState('');
  const done = (message: string) => {
    setToast(message);
    setReload((v) => v + 1);
  };
  const [module, setModule] = useState('');
  const [modules, setModules] = useState<string[]>([]);
  // The server picks the weekly list size; "Xem thêm" only shows more of the due follow-ups already loaded.
  const [extra, setExtra] = useState(0);
  const base = week?.priority.capacity ?? DEFAULT_ROWS;
  const limit = base + extra;
  useEffect(() => {
    let active = true;
    setWeek(null);
    setError(null);
    loadWeek(module)
      .then((next) => {
        if (active) {
          setWeek(next);
          setModules(next.modules);
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause);
      });
    return () => {
      active = false;
    };
  }, [reload, module]);
  const shown = week ? shownRowCount(week, limit) : 0;
  async function exportCsv() {
    try {
      saveBlob(await workApi.exportQueue(module, shown), 'viec-tuan.csv');
      setToast('Đã tải viec-tuan.csv (không có điểm mô hình).');
    } catch (cause) {
      setToast(exportError(cause));
    }
  }
  const first = week?.priority.items[0] ?? week?.priority.needs_review.items[0];
  const rows = week && weekRows(week.followups, week.priority.items, limit);
  const meta = [
    first?.cutoff_day != null && `Mốc tuần ${Math.ceil(first.cutoff_day / 7)}`,
    first?.scored_at && `chấm ngày ${new Date(first.scored_at).toLocaleDateString('vi-VN')}`,
    rows && `${rows.due.length + rows.contact.length}/${limit} ca trong tuần`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className={styles.page}>
      <PageHeader title="Việc tuần này" meta={meta}>
        <button type="button" onClick={exportCsv} disabled={!shown}>
          <Icon name="download" />
          Xuất CSV
        </button>
      </PageHeader>
      <div className={styles.filters}>
        <label>
          Học phần
          <select value={module} onChange={(e) => setModule(e.target.value)}>
            <option value="">Tất cả</option>
            {modules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </div>
      {toast && (
        <p role="status" className={`${styles.notice} ${styles.ok}`}>
          {toast}
        </p>
      )}
      {error ? (
        <LoadError error={error} message="Không thể tải công việc tuần này." onRetry={() => setReload(reload + 1)} />
      ) : !week ? (
        <p className={styles.loading} role="status">
          Đang tải công việc…
        </p>
      ) : (
        <WeekSections week={week} limit={limit} onDone={done} onMore={() => setExtra((v) => v + base)} />
      )}
    </div>
  );
}
