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
