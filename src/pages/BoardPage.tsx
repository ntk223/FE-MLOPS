/** Advisor work board: five columns, drag or "Chuyển" to move, pin, snooze, dismiss, add, bulk actions. */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { DragEvent, ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { Dialog } from '../components/ui/Dialog';
import { LoadError } from '../components/ui/LoadError';
import { Icon, PageHeader } from '../components/ui';
import { ContactDrawer, UPDATE_STATUS } from '../components/ContactDrawer';
import { personUrl } from './AdvisorWorkPage';
import { shortDate } from '../features/advisor/feedback';
import { exportError, saveBlob } from '../features/reports/download';
import { termFile, termLabel, useCurrentTerm } from '../features/reports/scope-options';
import {
  ALERT_TEXT,
  COLUMNS,
  DISMISS_REASONS,
  DONE_TEXT,
  LABEL_TEXT,
  NO_FILTER,
  SNOOZE_TEXT,
  alertCounts,
  alertText,
  boardApi,
  boardError,
  checkDismiss,
  columnTitle,
  filterItems,
  mainModule,
  moduleOptions,
  moveLocal,
  moveTargets,
  reasonOptions,
  snoozeDate,
  sortItems,
  validSnooze,
} from '../features/advisor/board-api';
import type { Board, BoardFilter, BoardItem, Column, DismissReason, SnoozePreset } from '../features/advisor/board-api';
import ui from '../components/ui/ui.module.css';
import dialog from '../components/ui/Dialog.module.css';
import css from './board.module.css';

export const BOARD_TITLE = 'Bảng việc';
export const ADD_TEXT = 'Thêm sinh viên';
export const stuName = (item: BoardItem): string => `SV ${item.person_key}`;
const AGE_OPTIONS: Record<string, string> = { '': 'Mọi thời gian', '7': 'Từ 7 ngày', '14': 'Từ 14 ngày' };

export interface BoardActions {
  move: (item: BoardItem, to: Column) => void;
  pin: (item: BoardItem) => void;
  snooze: (ids: number[]) => void;
  dismiss: (ids: number[]) => void;
  update: (item: BoardItem) => void;
  select: (id: number, on: boolean) => void;
}
const NOOP: BoardActions = { move: () => {}, pin: () => {}, snooze: () => {}, dismiss: () => {}, update: () => {}, select: () => {} };

function Card({ item, selected, actions }: { item: BoardItem; selected: boolean; actions: BoardActions }): ReactElement {
  const menu = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!menu.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  const main = mainModule(item);
  const done = item.column === 'done';
  const targets = moveTargets(item.column);
  const drag = (event: DragEvent) => {
    event.dataTransfer.setData('text/plain', String(item.id));
    event.dataTransfer.effectAllowed = 'move';
  };
  return (
    <li className={css.card} data-pinned={item.pinned} data-selected={selected} draggable={!done} onDragStart={done ? undefined : drag}>
      <div className={css.cardTop}>
        <label className={css.pick}>
          <input
            type="checkbox"
            checked={selected}
            disabled={done}
            onChange={(e) => actions.select(item.id, e.target.checked)}
            aria-label={`Chọn ${stuName(item)}`}
          />
        </label>
        {main ? (
          <Link className={css.name} to={personUrl(main, item.person_key)}>
            {stuName(item)}
          </Link>
        ) : (
          <strong className={css.name}>{stuName(item)}</strong>
        )}
        {!done && (
          <button
            type="button"
            className={`${ui.quiet} ${css.pin}`}
            aria-pressed={item.pinned}
            aria-label={item.pinned ? `Bỏ ghim ${stuName(item)}` : `Ghim ${stuName(item)}`}
            onClick={() => actions.pin(item)}
          >
            Ghim
          </button>
        )}
      </div>
      <div className={css.badges}>
        {item.priority === 'P1' && <span className={`${ui.badge} ${ui.danger}`}>Ưu tiên cao</span>}
        {item.priority === 'P2' && <span className={`${ui.badge} ${ui.warn}`}>Ưu tiên vừa</span>}
        {item.alert_state && (
          <span className={`${ui.badge} ${item.alert_state === 'escalated' ? ui.danger : ''}`}>
            {alertText(item.alert_state, item.weeks_open)}
          </span>
        )}
        {item.labels.map((l) => (
          <span key={l} className={`${ui.badge} ${l === 'recovered' ? ui.ok : l === 'worsened' ? ui.danger : ''}`}>
            {LABEL_TEXT[l]}
          </span>
        ))}
        {item.source === 'advisor' && <span className={ui.badge}>Tự thêm</span>}
        {done && item.done_kind && <span className={`${ui.badge} ${ui.ok}`}>{DONE_TEXT[item.done_kind]}</span>}
      </div>
      {item.reasons.length > 0 && <p className={css.reasons}>{item.reasons.map((r) => r.label).join(' · ')}</p>}
      {item.modules.length > 0 && (
        <p className={ui.meta}>{item.modules.map((m) => `${m.code_module}${m.level ? ` (${m.level})` : ''}`).join(' · ')}</p>
      )}
      {item.note && <p className={css.note}>{item.note}</p>}
      <p className={ui.meta}>
        {item.column === 'snoozed' && item.snoozed_until
          ? `Quay lại ngày ${shortDate(item.snoozed_until)}`
          : `Trên bảng ${item.age_days} ngày`}
        {done && item.dismiss_reason ? ` · ${DISMISS_REASONS[item.dismiss_reason]}` : ''}
      </p>
      {main && <Link to={personUrl(main, item.person_key)}>Xem hồ sơ</Link>}
      {!done && (
        <div className={css.actions}>
          <button type="button" className={`${ui.buttonPrimary} ${ui.small}`} disabled={!main} onClick={() => actions.update(item)}>
            {UPDATE_STATUS}
          </button>
          <div
            ref={menu}
            className={css.menu}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setMenuOpen(false);
                event.currentTarget.querySelector('button')?.focus();
              }
            }}
          >
            <button
              type="button"
              aria-label="Chuyển thẻ sang cột khác"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              Chuyển
            </button>
            {menuOpen && (
              <ul role="menu" className={css.menuList}>
                {targets.map((to) => (
                  <li key={to} role="none">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        actions.move(item, to);
                      }}
                    >
                      {columnTitle(to)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" className={ui.small} onClick={() => actions.snooze([item.id])}>
            Hoãn
          </button>
          <button type="button" className={ui.small} onClick={() => actions.dismiss([item.id])}>
            Bỏ qua
          </button>
        </div>
      )}
      {done && main && (
        <Link className={ui.small} to={personUrl(main, item.person_key)}>
          Mở hồ sơ
        </Link>
      )}
    </li>
  );
}

function BacklogFilters({
  items,
  filter,
  onChange,
}: {
  items: BoardItem[];
  filter: BoardFilter;
  onChange: (f: BoardFilter) => void;
}): ReactElement {
  const set = (patch: Partial<BoardFilter>) => onChange({ ...filter, ...patch });
  return (
    <div className={css.filters} role="group" aria-label="Lọc backlog">
      <label className={ui.field}>
        <span>Học phần</span>
        <select aria-label="Học phần" value={filter.module} onChange={(e) => set({ module: e.target.value })}>
          <option value="">Tất cả</option>
          {moduleOptions(items).map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </label>
      <label className={ui.field}>
        <span>Lý do</span>
        <select aria-label="Lý do" value={filter.reason} onChange={(e) => set({ reason: e.target.value })}>
          <option value="">Tất cả</option>
          {reasonOptions(items).map((r) => (
            <option key={r.code} value={r.code}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <label className={ui.field}>
        <span>Thời gian trên bảng</span>
        <select aria-label="Thời gian trên bảng" value={filter.age} onChange={(e) => set({ age: e.target.value as BoardFilter['age'] })}>
          {Object.entries(AGE_OPTIONS).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export interface ViewProps {
  board: Board;
  filter?: BoardFilter;
  onFilter?: (f: BoardFilter) => void;
  selected?: ReadonlySet<number>;
  active?: Column;
  onActive?: (c: Column) => void;
  actions?: BoardActions;
  onDrop?: (id: number, to: Column) => void;
}

/** The five columns. On a phone one column shows at a time, picked from the tab bar. */
export function BoardView({
  board,
  filter = NO_FILTER,
  onFilter = () => {},
  selected = new Set(),
  active = 'today',
  actions = NOOP,
  onDrop = () => {},
}: ViewProps): ReactElement {
  const [over, setOver] = useState<Column | null>(null);
  const [weekLimit, setWeekLimit] = useState(20);
  const [expanded, setExpanded] = useState<Column[]>(['today']);
  return (
    <div className={css.board}>
      {alertCounts(board).length > 0 && (
        <p className={css.badges} aria-label="Số sinh viên theo trạng thái cảnh báo">
          {alertCounts(board).map(([state, count]) => (
            <span key={state} className={`${ui.badge} ${state === 'escalated' ? ui.danger : ''}`}>
              {ALERT_TEXT[state]}: {count}
            </span>
          ))}
        </p>
      )}
      <div className={css.columns}>
        {COLUMNS.map((c) => {
          const all = sortItems(board.columns[c.id]);
          const items = c.id === 'backlog' ? filterItems(all, filter) : all;
          const drop = (event: DragEvent) => {
            event.preventDefault();
            setOver(null);
            const id = Number(event.dataTransfer.getData('text/plain'));
            if (id) onDrop(id, c.id);
          };
          return (
            <section
              key={c.id}
              className={css.column}
              data-active={active === c.id}
              data-over={over === c.id}
              aria-labelledby={`col-${c.id}`}
              onDragOver={(event) => {
                event.preventDefault();
                setOver(c.id);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={drop}
            >
              <button
                className={css.columnToggle}
                type="button"
                aria-expanded={expanded.includes(c.id)}
                aria-controls={`column-${c.id}`}
                onClick={() =>
                  setExpanded((current) => (current.includes(c.id) ? current.filter((id) => id !== c.id) : [...current, c.id]))
                }
              >
                {c.title} <span className={css.count}>{board.totals[c.id]}</span>
              </button>
              <div id={`column-${c.id}`} className={css.columnContent} data-expanded={expanded.includes(c.id)}>
                <header className={css.columnHead}>
                  <h2 id={`col-${c.id}`}>
                    {c.title} <span className={css.count}>{board.totals[c.id]}</span>
                  </h2>
                  <p className={ui.meta}>{c.hint}</p>
                </header>
                {c.id === 'backlog' && all.length > 0 && <BacklogFilters items={all} filter={filter} onChange={onFilter} />}
                {items.length === 0 ? (
                  <p className={css.empty}>{all.length ? 'Không có sinh viên khớp bộ lọc.' : 'Chưa có sinh viên.'}</p>
                ) : (
                  <ul className={css.cards}>
                    {(c.id === 'week' ? items.slice(0, weekLimit) : items).map((item) => (
                      <Card key={item.id} item={item} selected={selected.has(item.id)} actions={actions} />
                    ))}
                  </ul>
                )}
                {c.id === 'week' && items.length > weekLimit && (
                  <button type="button" onClick={() => setWeekLimit((limit) => limit + 20)}>
                    Xem thêm
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function SnoozeDialog({
  today,
  count,
  busy,
  error,
  onSubmit,
  onClose,
}: {
  today: string;
  count: number;
  busy: boolean;
  error: string;
  onSubmit: (date: string) => void;
  onClose: () => void;
}): ReactElement {
  const [custom, setCustom] = useState('');
  const [problem, setProblem] = useState('');
  const pick = (preset: SnoozePreset) => {
    const date = snoozeDate(preset, today);
    if (date) onSubmit(date);
  };
  const submitCustom = () => {
    if (!validSnooze(custom, today)) {
      setProblem('Chọn một ngày sau hôm nay.');
      return;
    }
    setProblem('');
    onSubmit(custom);
  };
  return (
    <Dialog title={count > 1 ? `Hoãn ${count} sinh viên` : 'Hoãn sinh viên'} busy={busy} onClose={onClose}>
      <div className={dialog.form}>
        {error && (
          <p role="alert" className={`${ui.notice} ${ui.danger}`}>
            {error}
          </p>
        )}
        <p className={ui.muted}>Sinh viên sẽ quay lại bảng vào ngày bạn chọn.</p>
        <div className={ui.chips}>
          {(['day', 'three', 'nextWeek'] as const).map((p) => (
            <button key={p} type="button" disabled={busy} onClick={() => pick(p)}>
              {SNOOZE_TEXT[p]}
            </button>
          ))}
        </div>
        <label className={ui.field}>
          <span>{SNOOZE_TEXT.custom}</span>
          <input
            type="date"
            aria-label={SNOOZE_TEXT.custom}
            min={snoozeDate('day', today) ?? undefined}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
        </label>
        {problem && (
          <p role="alert" className={ui.fieldError}>
            {problem}
          </p>
        )}
        <div className={dialog.actions}>
          <button type="button" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button type="button" className={ui.buttonPrimary} disabled={busy || !custom} onClick={submitCustom}>
            Hoãn đến ngày này
          </button>
        </div>
      </div>
    </Dialog>
  );
}

export function DismissDialog({
  count,
  busy,
  error,
  onSubmit,
  onClose,
}: {
  count: number;
  busy: boolean;
  error: string;
  onSubmit: (reason: DismissReason, note?: string) => void;
  onClose: () => void;
}): ReactElement {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const name = useId();
  const submit = () => {
    const check = checkDismiss(reason, note);
    if (!check.ok) {
      setProblem(check.message);
      return;
    }
    setProblem('');
    onSubmit(check.reason, check.note);
  };
  return (
    <Dialog title={count > 1 ? `Bỏ qua ${count} sinh viên` : 'Bỏ qua sinh viên'} busy={busy} onClose={onClose}>
      <div className={dialog.form}>
        {error && (
          <p role="alert" className={`${ui.notice} ${ui.danger}`}>
            {error}
          </p>
        )}
        <fieldset>
          <legend>Lý do *</legend>
          <div className={ui.chips}>
            {(Object.entries(DISMISS_REASONS) as [DismissReason, string][]).map(([code, text]) => (
              <label key={code} className={ui.chip}>
                <input type="radio" name={name} value={code} checked={reason === code} onChange={() => setReason(code)} />
                {text}
              </label>
            ))}
          </div>
        </fieldset>
        {reason === 'other' && (
          <label className={ui.field}>
            <span>Ghi lý do *</span>
            <textarea maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        )}
        {problem && (
          <p role="alert" className={ui.fieldError}>
            {problem}
          </p>
        )}
        <div className={dialog.actions}>
          <button type="button" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button type="button" className={ui.buttonPrimary} disabled={busy} onClick={submit}>
            Bỏ qua
          </button>
        </div>
      </div>
    </Dialog>
  );
}

export function AddDialog({
  busy,
  error,
  onSubmit,
  onClose,
  onClearError = () => {},
}: {
  busy: boolean;
  error: string;
  onSubmit: (body: { person_key: string; column: 'today' | 'week' | 'backlog'; note?: string }) => void;
  onClose: () => void;
  onClearError?: () => void;
}): ReactElement {
  const [key, setKey] = useState('');
  const [column, setColumn] = useState<'today' | 'week' | 'backlog'>('week');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const submit = () => {
    if (!key.trim()) {
      setProblem('Nhập mã sinh viên.');
      return;
    }
    setProblem('');
    onSubmit({ person_key: key.trim(), column, note: note.trim() || undefined });
  };
  return (
    <Dialog title={ADD_TEXT} busy={busy} onClose={onClose}>
      <form
        className={dialog.form}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {error && (
          <p role="alert" className={`${ui.notice} ${ui.danger}`}>
            {error}
          </p>
        )}
        <label className={ui.field}>
          <span>Mã sinh viên *</span>
          <input
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setProblem('');
              onClearError();
            }}
            autoComplete="off"
          />
        </label>
        <label className={ui.field}>
          <span>Đưa vào cột</span>
          <select value={column} onChange={(e) => setColumn(e.target.value as typeof column)}>
            {(['today', 'week', 'backlog'] as const).map((c) => (
              <option key={c} value={c}>
                {columnTitle(c)}
              </option>
            ))}
          </select>
        </label>
        <label className={ui.field}>
          <span>Ghi chú (không bắt buộc)</span>
          <textarea maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {problem && (
          <p role="alert" className={ui.fieldError}>
            {problem}
          </p>
        )}
        <div className={dialog.actions}>
          <button type="button" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button type="submit" className={ui.buttonPrimary} disabled={busy}>
            {busy ? 'Đang thêm…' : 'Thêm'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function BulkBar({
  count,
  busy,
  onMove,
  onSnooze,
  onDismiss,
  onClear,
}: {
  count: number;
  busy: boolean;
  onMove: (c: Column) => void;
  onSnooze: () => void;
  onDismiss: () => void;
  onClear: () => void;
}): ReactElement | null {
  if (count === 0) return null;
  return (
    <div className={css.bulk} role="region" aria-label="Thao tác nhiều sinh viên">
      <strong>Đã chọn {count}</strong>
      {(['today', 'week', 'backlog'] as const).map((c) => (
        <button key={c} type="button" className={ui.small} disabled={busy} onClick={() => onMove(c)}>
          Chuyển sang {columnTitle(c)}
        </button>
      ))}
      <button type="button" className={ui.small} disabled={busy} onClick={onSnooze}>
        Hoãn
      </button>
      <button type="button" className={ui.small} disabled={busy} onClick={onDismiss}>
        Bỏ qua
      </button>
      <button type="button" className={`${ui.quiet} ${ui.small}`} onClick={onClear}>
        Bỏ chọn
      </button>
    </div>
  );
}

type Dlg = { kind: 'snooze' | 'dismiss'; ids: number[] } | { kind: 'add' } | null;

export function BoardPage(): ReactElement {
  const [board, setBoard] = useState<Board | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<BoardFilter>(NO_FILTER);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [active, setActive] = useState<Column>('today');
  const [dlg, setDlg] = useState<Dlg>(null);
  const [dlgError, setDlgError] = useState('');
  const [busy, setBusy] = useState(false);
  const [contactFor, setContactFor] = useState<BoardItem | null>(null);
  const [assistant, setAssistant] = useState(false);
  const term = useCurrentTerm();

  const load = useCallback(async () => {
    try {
      setBoard(await boardApi.board());
      setFailed(null);
    } catch (error) {
      setFailed(error ?? new Error('load'));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const closeDlg = () => {
    setDlg(null);
    setDlgError('');
  };
  const fail = (error: unknown, fallback: string) => setNotice(boardError(error, fallback));

  /** Moves a card at once; puts the board back if the server says no. */
  async function patch(item: BoardItem, to: Column, body: Parameters<typeof boardApi.patch>[1], extra: Partial<BoardItem> = {}) {
    if (!board) return;
    const before = board;
    setBoard(moveLocal(board, item.id, to, extra));
    setNotice('');
    try {
      await boardApi.patch(item.id, body);
      await load();
    } catch (error) {
      setBoard(before);
      fail(error, 'Không thể chuyển. Vui lòng thử lại.');
    }
  }
  const drop = (id: number, to: Column) => {
    const item =
      board &&
      Object.values(board.columns)
        .flat()
        .find((i) => i.id === id);
    if (!item || item.column === to || item.column === 'done') return;
    startMove(item, to);
  };
  function startMove(item: BoardItem, to: Column) {
    if (to === 'snoozed') setDlg({ kind: 'snooze', ids: [item.id] });
    else if (to === 'done') setDlg({ kind: 'dismiss', ids: [item.id] });
    else void patch(item, to, { column: to });
  }
  const pin = (item: BoardItem) => {
    if (!board) return;
    const before = board;
    const next = !item.pinned;
    const movesToday = next && item.column === 'week';
    setBoard(moveLocal(board, item.id, movesToday ? 'today' : item.column, { pinned: next }));
    boardApi
      .patch(item.id, { pinned: next })
      .then(() => {
        if (movesToday) {
          setNotice('Đã chuyển sang Hôm nay');
          window.setTimeout(() => setNotice((current) => (current === 'Đã chuyển sang Hôm nay' ? '' : current)), 3000);
        }
        void load();
      })
      .catch((error) => {
        setBoard(before);
        fail(error, 'Không thể ghim. Vui lòng thử lại.');
      });
  };

  async function run(job: () => Promise<unknown>, fallback: string, done: string) {
    setBusy(true);
    setDlgError('');
    try {
      await job();
      closeDlg();
      setSelected(new Set());
      setNotice(done);
      await load();
    } catch (error) {
      const message = boardError(error, fallback, dlg?.kind === 'add' ? 'add' : dlg?.kind === 'snooze' ? 'snooze' : undefined);
      if (dlg) setDlgError(message);
      else setNotice(message);
    } finally {
      setBusy(false);
    }
  }
  const applySnooze = (ids: number[], date: string) =>
    run(
      () =>
        ids.length === 1 ? boardApi.patch(ids[0], { snoozed_until: date }) : boardApi.bulk({ ids, action: 'snooze', snoozed_until: date }),
      'Không thể hoãn. Vui lòng thử lại.',
      `Đã hoãn đến ${shortDate(date)}.`,
    );
  const applyDismiss = (ids: number[], reason: DismissReason, note?: string) =>
    run(
      () =>
        ids.length === 1
          ? boardApi.patch(ids[0], { dismiss_reason: reason, dismiss_note: note })
          : boardApi.bulk({ ids, action: 'dismiss', dismiss_reason: reason, dismiss_note: note }),
      'Không thể bỏ qua. Vui lòng thử lại.',
      'Đã bỏ qua.',
    );
  const bulkMove = (to: Column) =>
    run(
      () => boardApi.bulk({ ids: [...selected], action: 'move', column: to }),
      'Không thể chuyển. Vui lòng thử lại.',
      `Đã chuyển sang ${columnTitle(to)}.`,
    );
  const add = (body: Parameters<typeof boardApi.add>[0]) =>
    run(() => boardApi.add(body), 'Không thể thêm. Vui lòng thử lại.', 'Đã thêm sinh viên.');
  async function exportCsv() {
    try {
      saveBlob(await boardApi.exportCsv(), termFile('bang-viec.csv', term));
    } catch (error) {
      setNotice(exportError(error));
    }
  }

  const actions: BoardActions = {
    move: startMove,
    pin,
    snooze: (ids) => setDlg({ kind: 'snooze', ids }),
    dismiss: (ids) => setDlg({ kind: 'dismiss', ids }),
    update: (item) => {
      setAssistant(false);
      setContactFor(item);
    },
    select: (id, on) =>
      setSelected((current) => {
        const next = new Set(current);
        if (on) next.add(id);
        else next.delete(id);
        return next;
      }),
  };

  const main = contactFor && mainModule(contactFor);
  return (
    <div className={ui.page}>
      <PageHeader
        title={BOARD_TITLE}
        meta={
          [
            termLabel(term),
            board ? `${board.totals.today} việc hôm nay · ${board.totals.week} trong tuần · ${board.totals.backlog} trong backlog` : '',
          ]
            .filter(Boolean)
            .join(' · ') || undefined
        }
      >
        <button
          type="button"
          onClick={() => {
            setDlgError('');
            setDlg({ kind: 'add' });
          }}
        >
          <Icon name="assign" size={16} />
          {ADD_TEXT}
        </button>
        <button type="button" onClick={exportCsv}>
          <Icon name="download" size={16} />
          Xuất CSV
        </button>
      </PageHeader>
      <section className={ui.notice} aria-label="Hệ thống làm gì và không làm gì">
        <strong>Hệ thống này làm gì / không làm gì:</strong> Gợi ý sinh viên cần xem xét, không đưa ra quyết định. Cố vấn quyết định. Phản
        hồi chỉ giúp đánh giá hệ thống, không tự huấn luyện lại và không dùng để đánh giá bạn.
      </section>
      <div aria-live="polite">
        {notice && (
          <p role="status" className={ui.notice}>
            {notice}
          </p>
        )}
      </div>
      {failed != null && !board && <LoadError error={failed} message="Không tải được bảng việc." onRetry={() => void load()} />}
      {!board && failed == null && (
        <p className={ui.loading} role="status">
          Đang tải…
        </p>
      )}
      {board && (
        <>
          <BulkBar
            count={selected.size}
            busy={busy}
            onMove={bulkMove}
            onSnooze={() => setDlg({ kind: 'snooze', ids: [...selected] })}
            onDismiss={() => setDlg({ kind: 'dismiss', ids: [...selected] })}
            onClear={() => setSelected(new Set())}
          />
          <BoardView
            board={board}
            filter={filter}
            onFilter={setFilter}
            selected={selected}
            active={active}
            onActive={setActive}
            actions={actions}
            onDrop={drop}
          />
        </>
      )}
      {board && dlg?.kind === 'snooze' && (
        <SnoozeDialog
          today={board.today}
          count={dlg.ids.length}
          busy={busy}
          error={dlgError}
          onSubmit={(date) => void applySnooze(dlg.ids, date)}
          onClose={closeDlg}
        />
      )}
      {dlg?.kind === 'dismiss' && (
        <DismissDialog
          count={dlg.ids.length}
          busy={busy}
          error={dlgError}
          onSubmit={(reason, note) => void applyDismiss(dlg.ids, reason, note)}
          onClose={closeDlg}
        />
      )}
      {dlg?.kind === 'add' && (
        <AddDialog
          busy={busy}
          error={dlgError}
          onClearError={() => setDlgError('')}
          onSubmit={(body) => void add(body)}
          onClose={closeDlg}
        />
      )}
      {contactFor && main && (
        <ContactDrawer
          student={main}
          name={stuName(contactFor)}
          contact={null}
          assistantOpen={assistant}
          onAssistantOpen={setAssistant}
          onSaved={() => {
            setContactFor(null);
            setNotice('Đã lưu. Việc này được chuyển theo tình trạng mới.');
            void load();
          }}
          onClose={() => setContactFor(null)}
        />
      )}
    </div>
  );
}
