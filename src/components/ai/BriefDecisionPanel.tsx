import { useEffect, useRef, useState } from 'react';
import type { ReactElement, Ref } from 'react';
import type { BriefDecision } from '../../contracts/api';
import {
  MAX_FEEDBACK_LENGTH,
  runDecision,
} from '../../features/briefs/decision-submit';
import type { DecisionChoice, DecisionPhase } from '../../features/briefs/decision-submit';
import { Button } from '../ui';
import styles from './ai.module.css';

const DECISION_LABEL: Record<DecisionChoice, string> = {
  accepted: 'Chấp nhận',
  rejected: 'Từ chối',
};

export interface BriefDecisionViewProps {
  briefId: number;
  phase: DecisionPhase;
  comment: string;
  disabled?: boolean;
  statusRef?: Ref<HTMLDivElement>;
  onCommentChange(comment: string): void;
  onDecide(decision: DecisionChoice): void;
}

export function BriefDecisionView({
  briefId,
  phase,
  comment,
  disabled = false,
  statusRef,
  onCommentChange,
  onDecide,
}: BriefDecisionViewProps): ReactElement {
  const pending = phase.kind === 'pending' ? phase.decision : null;
  const locked = pending !== null || phase.kind === 'success';
  const inputId = `brief-${briefId}-feedback`;
  const headingId = `brief-${briefId}-decision-heading`;
  return (
    <section className={styles.decision} aria-labelledby={headingId}>
      <h3 id={headingId} className={styles.heading}>
        Quyết định của cố vấn
      </h3>
      <label className={styles.label} htmlFor={inputId}>
        Nhận xét (tùy chọn)
      </label>
      <textarea
        id={inputId}
        className={styles.textArea}
        rows={3}
        maxLength={MAX_FEEDBACK_LENGTH}
        value={comment}
        readOnly={locked}
        aria-describedby={`${inputId}-hint`}
        onChange={(event) => onCommentChange(event.target.value)}
      />
      <p id={`${inputId}-hint`} className={styles.hint}>
        {comment.length} / {MAX_FEEDBACK_LENGTH} ký tự
      </p>
      <div className={styles.actions}>
        <Button
          variant="primary"
          loading={pending === 'accepted'}
          disabled={disabled || locked}
          onClick={() => onDecide('accepted')}
        >
          Chấp nhận brief
        </Button>
        <Button
          variant="danger"
          loading={pending === 'rejected'}
          disabled={disabled || locked}
          onClick={() => onDecide('rejected')}
        >
          Từ chối brief
        </Button>
      </div>
      <div ref={statusRef} role="status" tabIndex={-1} className={styles.status}>
        {pending !== null && `Đang gửi quyết định “${DECISION_LABEL[pending]}”…`}
        {phase.kind === 'success' &&
          `Đã ghi nhận quyết định “${DECISION_LABEL[phase.record.decision]}”` +
            (phase.record.feedback ? ' kèm nhận xét.' : '.')}
      </div>
      {phase.kind === 'error' && (
        <p className={styles.error} role="alert">
          {phase.message}
        </p>
      )}
    </section>
  );
}

/** Mount with a key per brief version so a regenerated brief starts clean. */
export function BriefDecisionPanel({
  briefId,
  disabled,
  accept,
  reject,
}: {
  briefId: number;
  disabled?: boolean;
  /** Return null when a submission is already in flight (BriefService). */
  accept(briefId: number, feedback: string): Promise<BriefDecision> | null;
  reject(briefId: number, feedback: string): Promise<BriefDecision> | null;
}): ReactElement {
  const [phase, setPhase] = useState<DecisionPhase>({ kind: 'idle' });
  const [comment, setComment] = useState('');
  const statusRef = useRef<HTMLDivElement>(null);

  // The buttons disable on success; keep keyboard focus on the confirmation.
  useEffect(() => {
    if (phase.kind === 'success') {
      statusRef.current?.focus();
    }
  }, [phase.kind]);

  return (
    <BriefDecisionView
      briefId={briefId}
      phase={phase}
      comment={comment}
      disabled={disabled}
      statusRef={statusRef}
      onCommentChange={setComment}
      onDecide={(decision) => {
        const submit = decision === 'accepted' ? accept : reject;
        void runDecision(decision, () => submit(briefId, comment), setPhase);
      }}
    />
  );
}
