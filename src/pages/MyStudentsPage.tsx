import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { workApi } from '../features/advisor/work-api';
import { boardApi, boardError } from '../features/advisor/board-api';
import type { MyStudent, MyStudents, PersonModule } from '../features/advisor/work-api';
import { attentionText, displayLevel } from '../features/advisor/work';
import { shortDate } from '../features/advisor/feedback';
import { personStatuses } from '../features/advisor/labels';
import { LoadError } from '../components/ui/LoadError';
import { LevelBadge, PageHeader, Panel, Table } from '../components/ui';
import { termLabel, useCurrentTerm } from '../features/reports/scope-options';
import { personUrl } from './AdvisorWorkPage';
import styles from '../components/ui/ui.module.css';

export const PAGE_SIZE = 50;
/** The words the work list uses for a level. */
const LEVELS = ['Cao', 'Trung bình', 'Thấp', 'Cần xem xét thủ công'];
const FILTERS = ['search', 'code_module', 'level', 'status'] as const;

export function studentsQuery(params: URLSearchParams): string {
  const query = new URLSearchParams();
  for (const name of FILTERS) {
    const value = params.get(name);
    if (value) query.set(name, value);
  }
  query.set('page', String(Math.max(1, Number(params.get('page')) || 1)));
  query.set('page_size', String(PAGE_SIZE));
  return query.toString();
}

const rank = (m: PersonModule): number =>
  (m.flagged ? 10 : 0) + 3 - Math.max(0, LEVELS.indexOf(displayLevel('scored', m.level, null, null)));

/** The module a row opens: flagged first, then the highest level. */
export const worstModule = (modules: PersonModule[]): PersonModule | undefined => [...modules].sort((a, b) => rank(b) - rank(a))[0];

export function SummaryCards({ summary }: { summary: MyStudents['summary'] }): ReactElement {
  const cards: Array<[string, number]> = [
    ['Sinh viên', summary.total],
    ['Cần chú ý', summary.needs_attention],
    ['Chưa liên hệ', summary.not_contacted],
    ['Đến hạn theo dõi', summary.due_follow_up],
  ];
  return (
    <ul className={styles.stats}>
      {cards.map(([label, value]) => (
        <li key={label}>
          <span>{label}</span>
          <strong>{value.toLocaleString('vi-VN')}</strong>
        </li>
      ))}
    </ul>
  );
}

export async function addStudentToBoard(personKey: string): Promise<'added' | 'exists'> {
  try {
    await boardApi.add({ person_key: personKey, column: 'week' });
    return 'added';
  } catch (cause) {
    const code = typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : '';
    if (code === 'OPEN_ITEM_EXISTS' || code === 'HTTP_409') return 'exists';
    throw cause;
  }
}

export function AddToBoard({ personKey, onBoard = false }: { personKey: string; onBoard?: boolean }): ReactElement {
  const [state, setState] = useState<'idle' | 'busy' | 'added' | 'exists'>(onBoard ? 'exists' : 'idle');
  const [error, setError] = useState('');
  async function add() {
    setState('busy');
    setError('');
    try {
      setState(await addStudentToBoard(personKey));
    } catch (cause) {
      setState('idle');
      setError(boardError(cause, 'Không thể thêm vào bảng việc.', 'add'));
    }
  }
  return (
    <div>
      {state === 'added' || state === 'exists' ? (
        <span role="status">
          {state === 'exists' ? 'Đã có trong bảng việc' : 'Đã thêm vào bảng việc'} · <Link to="/priority-list">Xem Bảng việc</Link>
        </span>
      ) : (
        <button type="button" disabled={state === 'busy'} onClick={() => void add()}>
          Thêm vào Bảng việc
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function StudentsTable({
  items,
  from = '/students',
  onOpen,
}: {
  items: MyStudent[];
  from?: string;
  onOpen: (url: string) => void;
}): ReactElement {
  return (
    <Table caption="Sinh viên của tôi">
      <thead>
        <tr>
          {['Sinh viên', 'Môn', 'Mức', 'Cần chú ý', 'Lý do', 'Liên hệ gần nhất', 'Ngày hẹn', 'Tình trạng', 'Thao tác'].map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map((s) => {
          const target = worstModule(s.modules);
          const url = target && personUrl(target, s.person_key);
          return (
            <tr
              key={s.person_key}
              className={url ? styles.clickable : undefined}
              onClick={
                url
                  ? (event) => {
                      if (!(event.target as Element).closest('a, button')) onOpen(url);
                    }
                  : undefined
              }
            >
              <td>
                {url ? (
                  <Link to={url} state={{ from }}>
                    <strong>{s.person_key}</strong>
                  </Link>
                ) : (
                  <strong>{s.person_key}</strong>
                )}
              </td>
              <td>{s.modules.map((m) => m.code_module).join(', ')}</td>
              <td>
                <LevelBadge level={displayLevel('scored', s.level, null, null)} />
              </td>
              <td>{attentionText(s.flagged_modules, s.total_modules)}</td>
              <td>{s.reasons?.length ? s.reasons.map((r) => r.label).join(' · ') : '—'}</td>
              <td>{s.last_contact ? shortDate(s.last_contact) : '—'}</td>
              <td>{s.follow_up_date ? shortDate(s.follow_up_date) : '—'}</td>
              <td>{personStatuses[s.status] ?? s.status}</td>
              <td>
                <AddToBoard personKey={s.person_key} onBoard={s.board_state === 'on_board'} />
                {target && <Link to={personUrl(target, s.person_key, 'contact=1')}>Cập nhật tình trạng</Link>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

export function Pages({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}): ReactElement {
  const last = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className={styles.pager}>
      <span className={styles.meta}>
        {total.toLocaleString('vi-VN')} kết quả · Trang {page}/{last}
      </span>
      {last > 1 && (
        <span className={styles.inline}>
          <button type="button" className={styles.small} disabled={page <= 1} onClick={() => onPage(page - 1)}>
            Trang trước
          </button>
          <button type="button" className={styles.small} disabled={page >= last} onClick={() => onPage(page + 1)}>
            Trang sau
          </button>
        </span>
      )}
    </div>
  );
}

/** Filters and page live in the URL, so "back" from a profile returns to the same list. */
export function MyStudentsPage(): ReactElement {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const query = studentsQuery(params);
  const [data, setData] = useState<MyStudents | null>(null);
  const [summary, setSummary] = useState<MyStudents['summary'] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const [modules, setModules] = useState<string[]>([]);
  const [search, setSearch] = useState(params.get('search') ?? '');
  const term = useCurrentTerm();
  useEffect(() => {
    setSearch(params.get('search') ?? '');
  }, [params]);
  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    workApi
      .myStudents(query)
      .then((next) => {
        if (active) {
          setData(next);
          setSummary(next.summary);
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause);
      });
    return () => {
      active = false;
    };
  }, [query, reload]);
  // The module filter offers the modules of my assignments; without them it only offers "Tất cả".
  useEffect(() => {
    let active = true;
    workApi
      .assignments()
      .then((a) => {
        if (active) setModules([...new Set((a.items ?? []).map((i) => i.code_module))].sort());
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  function change(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }
  const select = (name: string, label: string, options: Array<[string, string]>) => (
    <label>
      {label}
      <select value={params.get(name) ?? ''} onChange={(e) => change(name, e.target.value)}>
        <option value="">Tất cả</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  const from = `/students${params.toString() ? `?${params.toString()}` : ''}`;

  return (
    <div className={styles.page}>
      <PageHeader title="Tất cả sinh viên" meta={termLabel(term) || undefined} />
      {summary && <SummaryCards summary={summary} />}
      <div className={styles.filters}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            change('search', search.trim());
          }}
        >
          <label>
            Mã sinh viên
            <input type="search" maxLength={16} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <button type="submit">Tìm</button>
        </form>
        {select(
          'code_module',
          'Học phần',
          modules.map((m) => [m, m]),
        )}
        {select(
          'level',
          'Mức',
          LEVELS.map((l) => [l, l]),
        )}
        {select('status', 'Tình trạng', Object.entries(personStatuses))}
      </div>
      {error ? (
        <LoadError error={error} message="Không thể tải danh sách sinh viên." onRetry={() => setReload((v) => v + 1)} />
      ) : !data ? (
        <p className={styles.loading} role="status">
          Đang tải sinh viên…
        </p>
      ) : (
        <Panel flush>
          {data.items.length ? (
            <StudentsTable items={data.items} from={from} onOpen={(url) => navigate(url, { state: { from } })} />
          ) : (
            <p className={styles.muted}>Không có sinh viên phù hợp.</p>
          )}
          <Pages page={data.page} pageSize={data.page_size} total={data.total} onPage={(page) => change('page', String(page))} />
        </Panel>
      )}
    </div>
  );
}
