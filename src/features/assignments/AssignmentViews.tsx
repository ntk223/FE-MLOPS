import type { ReactElement } from 'react';
import type { Advisor, AdvisorLoad, Assignment, Page, Ref } from '../advisor/work-api';
import { isForbidden } from '../advisor/work';
import { shortDate } from '../advisor/feedback';
import { Dialog } from '../../components/ui/Dialog';
import { LoadError } from '../../components/ui/LoadError';
import { Panel } from '../../components/ui/Panel';
import { Table } from '../../components/ui/Table';
import dialogStyles from '../../components/ui/Dialog.module.css';
import styles from '../../components/ui/ui.module.css';
import { advisorOption, count, failureText, progressText, reassignWarning, refKey } from './assignments';
import type { BatchAction, BatchResult } from './assignments';

export const PAGE_SIZE = 50;

function Pager({ offset, total, onOffset }: { offset: number; total: number; onOffset: (offset: number) => void }): ReactElement | null {
  if (total <= PAGE_SIZE) return null;
  return (
    <p className={styles.pager}>
      <button type="button" className={styles.small} disabled={offset === 0} onClick={() => onOffset(Math.max(0, offset - PAGE_SIZE))}>
        Trang trước
      </button>
      <button type="button" className={styles.small} disabled={offset + PAGE_SIZE >= total} onClick={() => onOffset(offset + PAGE_SIZE)}>
        Trang sau
      </button>
    </p>
  );
}

const allTicked = (page: Ref[], selected: Set<string>): boolean => page.length > 0 && page.every((s) => selected.has(refKey(s)));

export function UnassignedPanel({
  page,
  error,
  selected,
  busy,
  advisors,
  advisorError,
  loads,
  advisor,
  offset,
  onRetry,
  onToggle,
  onTogglePage,
  onSelectAll,
  onAdvisor,
  onAssign,
  onOffset,
}: {
  page: Page<Ref> | null;
  error: unknown;
  selected: Ref[];
  busy: boolean;
  advisors: Advisor[] | null;
  advisorError: unknown;
  loads: AdvisorLoad[] | null;
  advisor: string;
  offset: number;
  onRetry: () => void;
  onToggle: (student: Ref) => void;
  onTogglePage: () => void;
  onSelectAll: (all: boolean) => void;
  onAdvisor: (id: string) => void;
  onAssign: () => void;
  onOffset: (offset: number) => void;
}): ReactElement {
  const ticked = new Set(selected.map(refKey));
  return (
    <Panel flush title={`SV chưa phân công${page ? ` (${count(page.total)})` : ''}`}>
      {advisorError ? (
        <LoadError error={advisorError} message="Không thể tải danh sách cố vấn." onRetry={onRetry} />
      ) : !advisors ? (
        <p className={styles.loading} role="status">
          Đang tải cố vấn…
        </p>
      ) : advisors.length === 0 ? (
        <p className={styles.empty}>Chưa có tài khoản cố vấn đang hoạt động.</p>
      ) : (
        <div className={`${styles.body} ${styles.filters}`}>
          <label>
            Gán cho
            <select value={advisor} disabled={busy} onChange={(e) => onAdvisor(e.target.value)}>
              <option value="">Chọn cố vấn</option>
              {advisors.map((a) => (
                <option key={a.user_id} value={a.user_id}>
                  {advisorOption(a, loads)}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className={styles.buttonPrimary} disabled={busy || !selected.length || !advisor} onClick={onAssign}>
            Phân công {count(selected.length)} sinh viên
          </button>
        </div>
      )}
      {error ? (
        <LoadError error={error} message="Không thể tải sinh viên chưa phân công." onRetry={onRetry} />
      ) : !page ? (
        <div className={styles.body}>
          <p className={styles.loading} role="status">
            Đang tải phân công…
          </p>
        </div>
      ) : page.total === 0 ? (
        <p className={styles.empty}>Mọi sinh viên đã có cố vấn.</p>
      ) : (
        <>
          <div className={styles.body}>
            <label className={styles.check}>
              <input
                type="checkbox"
                disabled={busy}
                checked={selected.length === page.total}
                onChange={(e) => onSelectAll(e.target.checked)}
              />{' '}
              Chọn tất cả {count(page.total)} kết quả lọc
            </label>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả trang"
                      disabled={busy}
                      checked={allTicked(page.items, ticked)}
                      onChange={onTogglePage}
                    />
                  </th>
                  <th scope="col">Sinh viên</th>
                  <th scope="col">Học phần</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((s) => (
                  <tr key={refKey(s)}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${s.student_key}`}
                        disabled={busy}
                        checked={ticked.has(refKey(s))}
                        onChange={() => onToggle(s)}
                      />
                    </td>
                    <td>{s.student_key}</td>
                    <td>
                      {s.code_module} · {s.code_presentation}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager offset={offset} total={page.total} onOffset={onOffset} />
        </>
      )}
    </Panel>
  );
}

export function AdvisorLoadPanel({
  loads,
  error,
  onRetry,
}: {
  loads: AdvisorLoad[] | null;
  error: unknown;
  onRetry: () => void;
}): ReactElement {
  const rows = loads?.filter((l) => l.advisor_id !== null) ?? null;
  const cell = (value: number | null | undefined): string => (value == null ? '—' : count(value));
  return (
    <Panel flush title="Tải cố vấn">
      {error ? (
        <LoadError error={error} message="Không thể tải số liệu cố vấn." onRetry={onRetry} />
      ) : !rows ? (
        <p className={styles.loading} role="status">
          Đang tải số liệu cố vấn…
        </p>
      ) : rows.length === 0 ? (
        <p className={styles.empty}>Chưa có số liệu cố vấn. Phân công sinh viên để xem tải.</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <th scope="col">Cố vấn</th>
              <th scope="col">SV</th>
              <th scope="col">Ca mở</th>
              <th scope="col">Quá hạn</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.advisor_id}>
                <td>{l.advisor_name}</td>
                <td>{cell(l.students)}</td>
                <td>{cell(l.open_cases)}</td>
                <td>{cell(l.follow_ups_overdue)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Panel>
  );
}

export function AssignedPanel({
  page,
  error,
  advisors,
  selected,
  busy,
  student,
  advisorFilter,
  offset,
  onRetry,
  onStudent,
  onAdvisorFilter,
  onSearch,
  onToggle,
  onTogglePage,
  onReassign,
  onRemove,
  onOffset,
}: {
  page: Page<Assignment> | null;
  error: unknown;
  advisors: Advisor[] | null;
  selected: Ref[];
  busy: boolean;
  student: string;
  advisorFilter: string;
  offset: number;
  onRetry: () => void;
  onStudent: (value: string) => void;
  onAdvisorFilter: (value: string) => void;
  onSearch: () => void;
  onToggle: (student: Ref) => void;
  onTogglePage: () => void;
  onReassign: (students: Ref[]) => void;
  onRemove: (students: Ref[]) => void;
  onOffset: (offset: number) => void;
}): ReactElement {
  const ticked = new Set(selected.map(refKey));
  return (
    <Panel flush title="Đã phân công">
      <form
        className={`${styles.body} ${styles.filters}`}
        onSubmit={(e) => {
          e.preventDefault();
          onSearch();
        }}
      >
        <label>
          Mã sinh viên
          <input maxLength={16} value={student} onChange={(e) => onStudent(e.target.value)} />
        </label>
        <label>
          Cố vấn
          <select value={advisorFilter} onChange={(e) => onAdvisorFilter(e.target.value)}>
            <option value="">Tất cả</option>
            {advisors?.map((a) => (
              <option key={a.user_id} value={a.user_id}>
                {a.full_name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Tìm</button>
      </form>
      {error ? (
        <LoadError error={error} message="Không thể tải phân công." onRetry={onRetry} />
      ) : !page ? (
        <div className={styles.body}>
          <p className={styles.loading} role="status">
            Đang tải phân công…
          </p>
        </div>
      ) : page.total === 0 ? (
        <p className={styles.empty}>Không có sinh viên khớp bộ lọc. Đổi bộ lọc để xem phân công khác.</p>
      ) : (
        <>
          {selected.length > 0 && (
            <div className={`${styles.body} ${styles.inline}`}>
              <button type="button" disabled={busy} onClick={() => onReassign(selected)}>
                Đổi cố vấn cho {count(selected.length)} sinh viên
              </button>
              <button type="button" className={styles.buttonDanger} disabled={busy} onClick={() => onRemove(selected)}>
                Bỏ phân công {count(selected.length)} sinh viên
              </button>
            </div>
          )}
          <div className={styles.body}>
            <label className={`${styles.check} ${styles.phoneOnly}`}>
              <input type="checkbox" disabled={busy} checked={allTicked(page.items, ticked)} onChange={onTogglePage} /> Chọn cả trang
            </label>
          </div>
          <Table>
            <thead>
              <tr>
                <th scope="col">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả trang đã phân công"
                    disabled={busy}
                    checked={allTicked(page.items, ticked)}
                    onChange={onTogglePage}
                  />
                </th>
                <th scope="col">Sinh viên</th>
                <th scope="col">Học phần</th>
                <th scope="col">Cố vấn</th>
                <th scope="col">Ngày gán</th>
                <th scope="col">Việc</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((s) => (
                <tr key={refKey(s)}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Chọn ${s.student_key}`}
                      disabled={busy}
                      checked={ticked.has(refKey(s))}
                      onChange={() => onToggle(s)}
                    />
                  </td>
                  <td>{s.student_key}</td>
                  <td>
                    {s.code_module} · {s.code_presentation}
                  </td>
                  <td>{s.advisor_name}</td>
                  <td>{s.assigned_at ? shortDate(s.assigned_at) : '—'}</td>
                  <td>
                    <div className={styles.actionsCell}>
                      <button type="button" className={styles.small} disabled={busy} onClick={() => onReassign([s])}>
                        Đổi cố vấn
                      </button>
                      <button type="button" className={`${styles.quiet} ${styles.small}`} disabled={busy} onClick={() => onRemove([s])}>
                        Bỏ phân công
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pager offset={offset} total={page.total} onOffset={onOffset} />
        </>
      )}
    </Panel>
  );
}

export type ConfirmKind = 'assign' | 'reassign' | 'remove';

export function ConfirmDialog({
  kind,
  students,
  advisors,
  loads,
  advisor,
  onAdvisor,
  onClose,
  onConfirm,
}: {
  kind: ConfirmKind;
  students: number;
  advisors: Advisor[];
  loads: AdvisorLoad[] | null;
  advisor: string;
  onAdvisor: (id: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}): ReactElement {
  const name = advisors.find((a) => String(a.user_id) === advisor)?.full_name;
  const title = kind === 'assign' ? 'Xác nhận phân công' : kind === 'reassign' ? 'Đổi cố vấn' : 'Bỏ phân công';
  return (
    <Dialog title={title} onClose={onClose}>
      {kind === 'assign' && (
        <p>
          Phân công {count(students)} sinh viên cho {name}?
        </p>
      )}
      {kind === 'reassign' && (
        <>
          <label className={styles.field}>
            Gán cho
            <select value={advisor} onChange={(e) => onAdvisor(e.target.value)}>
              <option value="">Chọn cố vấn</option>
              {advisors.map((a) => (
                <option key={a.user_id} value={a.user_id}>
                  {advisorOption(a, loads)}
                </option>
              ))}
            </select>
          </label>
          {name && <p className={`${styles.notice} ${styles.warn}`}>{reassignWarning(students, name)}</p>}
        </>
      )}
      {kind === 'remove' && (
        <>
          <p>{count(students)} sinh viên được chọn.</p>
          <p>Cố vấn sẽ không còn xem được sinh viên này. Lịch sử hỗ trợ vẫn được giữ.</p>
        </>
      )}
      <div className={dialogStyles.actions}>
        <button type="button" onClick={onClose}>
          Hủy
        </button>
        <button type="button" className={styles.buttonPrimary} disabled={kind !== 'remove' && !name} onClick={onConfirm}>
          {kind === 'assign' ? 'Xác nhận' : kind === 'reassign' ? 'Tiếp tục' : 'Bỏ phân công'}
        </button>
      </div>
    </Dialog>
  );
}

export function BatchStatus({
  progress,
  failure,
  onRetry,
}: {
  progress: { action: BatchAction; done: number; total: number } | null;
  failure: { action: BatchAction; result: BatchResult } | null;
  onRetry: () => void;
}): ReactElement | null {
  if (progress)
    return (
      <p className={styles.notice} role="status">
        {progressText(progress.action, progress.done, progress.total)}
      </p>
    );
  if (!failure) return null;
  return (
    <div role="alert" className={`${styles.notice} ${styles.danger}`}>
      <p>{failureText(failure.action, failure.result)}</p>
      {isForbidden(failure.result.error) ? (
        <a href="/">Về trang chủ</a>
      ) : (
        <button type="button" onClick={onRetry}>
          Tải lại và thử lại
        </button>
      )}
    </div>
  );
}
