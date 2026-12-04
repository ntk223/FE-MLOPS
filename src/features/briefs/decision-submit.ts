import type { BriefDecision } from '../../contracts/api';
import { describeAiError } from '../ai/ai-failure';

/** Backend limit on decision feedback (BriefDecisionRequestBody). */
export const MAX_FEEDBACK_LENGTH = 2000;

export type DecisionChoice = BriefDecision['decision'];

export type DecisionPhase =
  | { kind: 'idle' }
  | { kind: 'pending'; decision: DecisionChoice }
  | { kind: 'success'; record: BriefDecision }
  | { kind: 'error'; message: string };

/**
 * Drives one decision submission. `submit` returns null when a submission is
 * already in flight; the phase is then left untouched.
 */
export async function runDecision(
  decision: DecisionChoice,
  submit: () => Promise<BriefDecision> | null,
  setPhase: (phase: DecisionPhase) => void,
): Promise<void> {
  const request = submit();
  if (request === null) {
    return;
  }
  setPhase({ kind: 'pending', decision });
  try {
    setPhase({ kind: 'success', record: await request });
  } catch (cause) {
    setPhase({ kind: 'error', message: describeAiError(cause, 'Không gửi được quyết định.') });
  }
}
