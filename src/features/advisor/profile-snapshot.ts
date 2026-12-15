import type { ClassStatistics, StudentActivity } from '../../api/client';
import type { StudentPrediction } from '../../contracts/api';

/** One consistent set of numbers for a single cutoff day. */
export interface ProfileSnapshot {
  prediction: StudentPrediction;
  activity: StudentActivity;
  classStats: ClassStatistics | null;
  classStatsError: boolean;
}

/**
 * Only the newest request may apply its answer. `begin()` starts a request and returns a check
 * that stays true until a newer request begins or `cancel()` is called.
 */
export function createRequestGate(): { begin: () => () => boolean; cancel: () => void } {
  let latest = 0;
  return {
    begin: () => {
      const id = ++latest;
      return () => id === latest;
    },
    cancel: () => {
      latest += 1;
    },
  };
}

/** Prediction, activity and class statistics all belong to the same cutoff (class statistics may have failed). */
export function isConsistent(
  prediction: StudentPrediction,
  activity: StudentActivity | null,
  classStats: ClassStatistics | null,
  classStatsError: boolean,
): boolean {
  if (!activity || activity.cutoffDay !== prediction.cutoffDay) return false;
  return classStatsError || (classStats !== null && classStats.cutoffDay === prediction.cutoffDay);
}

/** What to show: the new data once it is consistent, otherwise the last consistent snapshot (never a mix). */
export function chooseSnapshot(next: ProfileSnapshot | null, shown: ProfileSnapshot | null): ProfileSnapshot | null {
  return next ?? shown;
}

/** Builds the snapshot when the three parts agree on the cutoff, otherwise null. */
export function buildSnapshot(
  prediction: StudentPrediction | null,
  activity: StudentActivity | null,
  classStats: ClassStatistics | null,
  classStatsError: boolean,
): ProfileSnapshot | null {
  if (!prediction || !isConsistent(prediction, activity, classStats, classStatsError) || !activity) return null;
  return { prediction, activity, classStats, classStatsError };
}

export type ProfileState =
  | { kind: 'ready'; snapshot: ProfileSnapshot }
  | { kind: 'updating'; snapshot: ProfileSnapshot }
  | { kind: 'loading' }
  | { kind: 'mismatch' };

/**
 * `ready` once the parts agree; while something still loads keep the previous snapshot (`updating`);
 * when everything has settled and the parts still disagree, say so (`mismatch`) instead of waiting forever.
 */
export function profileState(next: ProfileSnapshot | null, shown: ProfileSnapshot | null, loading: boolean): ProfileState {
  if (next) return { kind: 'ready', snapshot: next };
  if (!loading) return { kind: 'mismatch' };
  return shown ? { kind: 'updating', snapshot: shown } : { kind: 'loading' };
}

/** Retrying a mismatch re-reads the prediction too; class statistics then use the cutoff the server returns now. */
export function retryTarget(
  current: StudentPrediction,
  fresh: StudentPrediction | null,
): { prediction: StudentPrediction; classCutoff: number; refetch: ('prediction' | 'activity' | 'classStats')[] } {
  const prediction = fresh ?? current;
  return { prediction, classCutoff: prediction.cutoffDay, refetch: ['prediction', 'activity', 'classStats'] };
}
