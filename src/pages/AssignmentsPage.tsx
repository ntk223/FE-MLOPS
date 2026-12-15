import { useEffect, useState } from 'react';
import { workApi } from '../features/advisor/work-api';
import type { Advisor, AdvisorLoad, Assignment, Page, Ref } from '../features/advisor/work-api';
import { errorCode } from '../features/advisor/feedback';
import { isForbidden } from '../features/advisor/work';
import { collectAll, runBatches, successText, toggleRef, togglePage } from '../features/assignments/assignments';
import type { BatchAction, BatchResult } from '../features/assignments/assignments';
import {
  AdvisorLoadPanel,
  AssignedPanel,
  BatchStatus,
  ConfirmDialog,
  PAGE_SIZE,
  UnassignedPanel,
} from '../features/assignments/AssignmentViews';
import type { ConfirmKind } from '../features/assignments/AssignmentViews';
import { AssignmentSettingsSection } from '../features/assignments/AssignmentSettings';
import { ScopeSelect } from '../features/reports/ScopeSelect';
import { useScopeOptions } from '../features/reports/scope-options';
import { LoadError } from '../components/ui/LoadError';
import { InfoTip, PageHeader } from '../components/ui';
import styles from '../components/ui/ui.module.css';

interface Operation {
  kind: ConfirmKind;
  students: Ref[];
}

/** SCR-07 (admin). It deliberately shows no risk level for any student. */
export function AssignmentsPage() {
  const [module, setModule] = useState('');
  const [presentation, setPresentation] = useState('');
  const scopeOptions = useScopeOptions();
  const [studentInput, setStudentInput] = useState('');
  const [advisorInput, setAdvisorInput] = useState('');
  const [search, setSearch] = useState({ student: '', advisor: '' });
  const [openOffset, setOpenOffset] = useState(0);
  const [doneOffset, setDoneOffset] = useState(0);
  const [unassigned, setUnassigned] = useState<Page<Ref> | null>(null);
  const [unassignedError, setUnassignedError] = useState<unknown>(null);
  const [assigned, setAssigned] = useState<Page<Assignment> | null>(null);
  const [assignedError, setAssignedError] = useState<unknown>(null);
  const [advisors, setAdvisors] = useState<Advisor[] | null>(null);
  const [advisorError, setAdvisorError] = useState<unknown>(null);
  const [loads, setLoads] = useState<AdvisorLoad[] | null>(null);
  const [loadsError, setLoadsError] = useState<unknown>(null);
  const [openSelected, setOpenSelected] = useState<Ref[]>([]);
  const [doneSelected, setDoneSelected] = useState<Ref[]>([]);
  const [advisor, setAdvisor] = useState('');
  const [confirm, setConfirm] = useState<Operation | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [progress, setProgress] = useState<{ action: BatchAction; done: number; total: number } | null>(null);
  const [failure, setFailure] = useState<{ action: BatchAction; result: BatchResult; operation: Operation } | null>(null);
  const [message, setMessage] = useState('');
  const [selectError, setSelectError] = useState<unknown>(null);

  const query = (offset: number, limit = PAGE_SIZE, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    for (const [name, value] of Object.entries({ code_module: module, code_presentation: presentation, ...extra }))
      if (value) q.set(name, value);
    return q.toString();
  };

  useEffect(() => {
    let active = true;
    setUnassigned(null);
    setUnassignedError(null);
    workApi
      .unassigned(query(openOffset))
      .then((p) => {
        if (active) setUnassigned(p);
      })
      .catch((e: unknown) => {
        if (active) setUnassignedError(e);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: query is derived; reload only on listed inputs
  }, [module, presentation, openOffset, reload]);
  useEffect(() => {
    let active = true;
    setAssigned(null);
    setAssignedError(null);
    workApi
      .assignmentPage(query(doneOffset, PAGE_SIZE, { student_key: search.student, advisor_id: search.advisor }))
      .then((p) => {
        if (active) setAssigned(p);
      })
      .catch((e: unknown) => {
        if (active) setAssignedError(e);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: query is derived; reload only on listed inputs
  }, [module, presentation, search, doneOffset, reload]);
  useEffect(() => {
    let active = true;
    setAdvisorError(null);
    setLoads(null);
    setLoadsError(null);
    workApi
      .advisors()
      .then((r) => {
        if (active) setAdvisors(r.items);
      })
      .catch((e: unknown) => {
        if (active) setAdvisorError(e);
      });
    workApi
      .advisorLoads()
      .then((r) => {
        if (active) setLoads(r.by_advisor);
      })
      .catch((e: unknown) => {
        if (active) setLoadsError(e);
      });
    return () => {
      active = false;
    };
  }, [reload]);

  const retry = () => {
    setSelectError(null);
    setReload((v) => v + 1);
  };
  function changeFilter(change: () => void) {
    change();
    setOpenOffset(0);
    setDoneOffset(0);
    setOpenSelected([]);
    setDoneSelected([]);
    setFailure(null);
    setMessage('');
  }

  async function selectAll(all: boolean) {
    if (!all) {
      setOpenSelected([]);
      return;
    }
    setBusy(true);
    setSelectError(null);
    try {
      setOpenSelected(await collectAll((offset) => workApi.unassigned(query(offset, 500))));
    } catch (cause) {
      setSelectError(cause);
    } finally {
      setBusy(false);
    }
  }

  async function execute(operation: Operation) {
    const action: BatchAction = operation.kind === 'remove' ? 'remove' : 'assign';
    setConfirm(null);
    setBusy(true);
    setMessage('');
    setFailure(null);
    const result = await runBatches(
      operation.students,
      async (batch) =>
        action === 'assign' ? (await workApi.assign(Number(advisor), batch)).assigned : (await workApi.removeAssignments(batch)).removed,
      (done, total) => setProgress({ action, done, total }),
    );
    setProgress(null);
    setBusy(false);
    // Only the students that were not saved stay selected.
    if (operation.kind === 'assign') setOpenSelected(result.remaining);
    else setDoneSelected(result.remaining);
    if (result.error) {
      setFailure({ action, result, operation });
      if (errorCode(result.error) === 'ADVISOR_NOT_FOUND') setAdvisor('');
    } else setMessage(successText(action, result.done));
    if (!isForbidden(result.error)) setReload((v) => v + 1);
  }

  function retryFailed() {
    if (!failure) return;
    const { operation, result } = failure;
    setFailure(null);
    retry();
    // A vanished advisor has to be chosen again; otherwise ask to confirm the rest.
    if (errorCode(result.error) !== 'ADVISOR_NOT_FOUND') setConfirm({ kind: operation.kind, students: result.remaining });
  }

  return (
    <div className={styles.page}>
      <PageHeader title="Phân công">
        <InfoTip end>Mỗi sinh viên có tối đa một cố vấn. Màn hình này không hiển thị mức nguy cơ.</InfoTip>
      </PageHeader>
      <AssignmentSettingsSection reload={reload} />
      <div className={styles.filters}>
        <ScopeSelect
          label="Học phần"
          value={module}
          options={scopeOptions.modules}
          placeholder="Tất cả"
          disabled={busy}
          onChange={(value) => changeFilter(() => setModule(value))}
        />
        <ScopeSelect
          label="Đợt học"
          value={presentation}
          options={scopeOptions.presentations}
          placeholder="Tất cả"
          disabled={busy}
          onChange={(value) => changeFilter(() => setPresentation(value))}
        />
      </div>
      <BatchStatus progress={progress} failure={failure} onRetry={retryFailed} />
      {message && (
        <p role="status" className={`${styles.notice} ${styles.ok}`}>
          {message}
        </p>
      )}
      {selectError ? (
        <LoadError error={selectError} message="Không thể chọn tất cả kết quả lọc." onRetry={() => void selectAll(true)} />
      ) : null}
      <div className={styles.split}>
        <UnassignedPanel
          page={unassigned}
          error={unassignedError}
          selected={openSelected}
          busy={busy}
          advisors={advisors}
          advisorError={advisorError}
          loads={loads}
          advisor={advisor}
          offset={openOffset}
          onRetry={retry}
          onToggle={(s) => setOpenSelected((v) => toggleRef(v, s))}
          onTogglePage={() => setOpenSelected((v) => togglePage(v, unassigned?.items ?? []))}
          onSelectAll={(all) => void selectAll(all)}
          onAdvisor={setAdvisor}
          onAssign={() => setConfirm({ kind: 'assign', students: openSelected })}
          onOffset={setOpenOffset}
        />
        <AdvisorLoadPanel loads={loads} error={loadsError} onRetry={retry} />
      </div>
      <AssignedPanel
        page={assigned}
        error={assignedError}
        advisors={advisors}
        selected={doneSelected}
        busy={busy}
        student={studentInput}
        advisorFilter={advisorInput}
        offset={doneOffset}
        onRetry={retry}
        onStudent={setStudentInput}
        onAdvisorFilter={setAdvisorInput}
        onSearch={() => {
          setSearch({ student: studentInput.trim(), advisor: advisorInput });
          setDoneOffset(0);
          setDoneSelected([]);
        }}
        onToggle={(s) => setDoneSelected((v) => toggleRef(v, s))}
        onTogglePage={() => setDoneSelected((v) => togglePage(v, assigned?.items ?? []))}
        onReassign={(students) => {
          setAdvisor('');
          setConfirm({ kind: 'reassign', students });
        }}
        onRemove={(students) => setConfirm({ kind: 'remove', students })}
        onOffset={setDoneOffset}
      />
      {confirm && (
        <ConfirmDialog
          kind={confirm.kind}
          students={confirm.students.length}
          advisors={advisors ?? []}
          loads={loads}
          advisor={advisor}
          onAdvisor={setAdvisor}
          onClose={() => setConfirm(null)}
          onConfirm={() => void execute(confirm)}
        />
      )}
    </div>
  );
}
