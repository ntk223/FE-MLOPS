import { useState } from 'react';
import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { workApi } from '../features/advisor/work-api';
import type { StudentMatch } from '../features/advisor/work-api';
import { displayLevel, isForbidden } from '../features/advisor/work';
import { modelFlagged, shortDate } from '../features/advisor/feedback';
import { LoadError } from '../components/ui/LoadError';
import { StudentActions } from '../components/StudentActions';
import { InfoTip, LevelBadge, PageHeader, Panel, Table } from '../components/ui';
import { profileUrl } from './AdvisorWorkPage';
import styles from '../components/ui/ui.module.css';

const NOT_FOUND = 'Không tìm thấy sinh viên trong danh sách được phân công.';

function lastContact(student: StudentMatch): string {
  if (student.action_data_available === false) return 'chưa khả dụng';
  return student.last_contact ? shortDate(student.last_contact.at) : 'chưa ghi nhận';
}

export function SearchOutcome({
  busy,
  error,
  items,
  onRetry,
  onDone,
}: {
  busy: boolean;
  error: unknown;
  items: StudentMatch[] | null;
  onRetry: () => void;
  onDone: (message: string) => void;
}): ReactElement | null {
  if (busy)
    return (
      <p className={styles.loading} role="status">
        Đang tìm…
      </p>
    );
  // The server answers 403 for an unknown key as well as for a student assigned to someone else.
  if (error)
    return isForbidden(error) ? (
      <p className={styles.notice}>{NOT_FOUND}</p>
    ) : (
      <LoadError error={error} message="Không thể tìm kiếm." onRetry={onRetry} />
    );
  if (!items) return null;
  if (!items.length) return <p className={styles.notice}>{NOT_FOUND}</p>;
  return (
    <Panel flush>
      <Table caption="Kết quả tìm">
        <thead>
          <tr>
            <th scope="col">Sinh viên</th>
            <th scope="col">Học phần</th>
            <th scope="col">Mức</th>
            <th scope="col">Liên hệ gần nhất</th>
            <th scope="col">Việc</th>
          </tr>
        </thead>
        <tbody>
          {items.map((student) => (
            <tr key={`${student.code_module}-${student.code_presentation}-${student.student_key}`}>
              <td>
                <strong>{student.student_key}</strong>
              </td>
              <td>
                {student.code_module} · {student.code_presentation}
              </td>
              <td>
                <LevelBadge
                  level={displayLevel(student.status, student.risk_level, student.risk_score ?? null, student.threshold ?? null)}
                />
              </td>
              <td>{lastContact(student)}</td>
              <td>
                <div className={styles.actionsCell}>
                  <Link className={`${styles.linkButton} ${styles.buttonPrimary} ${styles.small}`} to={profileUrl(student)}>
                    Xem hồ sơ
                  </Link>
                  {!modelFlagged(student) && (
                    <StudentActions
                      student={{
                        code_module: student.code_module,
                        code_presentation: student.code_presentation,
                        student_key: student.student_key,
                      }}
                      actions={['manual']}
                      onDone={onDone}
                    />
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Panel>
  );
}

export function StudentSearchPage() {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<StudentMatch[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [last, setLast] = useState('');
  const [toast, setToast] = useState('');
  async function search(value: string) {
    setLast(value);
    setBusy(true);
    setError(null);
    setItems(null);
    setToast('');
    try {
      setItems((await workApi.byStudent(value)).items);
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.page}>
      <PageHeader title="Tìm sinh viên" meta="Chỉ tìm trong danh sách được phân công cho bạn">
        <InfoTip end>Mô hình có thể bỏ sót sinh viên trông vẫn chăm học. Nếu bạn lo ngại, hãy thêm vào theo dõi.</InfoTip>
      </PageHeader>
      <form
        className={styles.filters}
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) void search(query.trim());
        }}
      >
        <label>
          Mã sinh viên
          <input required maxLength={16} value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button type="submit" className={styles.buttonPrimary} disabled={busy || !query.trim()}>
          Tìm
        </button>
      </form>
      {toast && (
        <p role="status" className={`${styles.notice} ${styles.ok}`}>
          {toast}
        </p>
      )}
      <SearchOutcome busy={busy} error={error} items={items} onRetry={() => void search(last)} onDone={setToast} />
    </div>
  );
}
