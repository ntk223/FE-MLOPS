import { useEffect, useState } from 'react';
import { apiClient } from '../../api';
import type { ClassStatistics } from '../../api/client';
import { isForbidden } from './work';

/**
 * Class averages for one module, presentation and cutoff day. A response is only returned
 * while it still matches what the page shows; `cutoffDay` null means nothing to compare yet.
 */
export function useClassStatistics(codeModule: string, codePresentation: string, cutoffDay: number | null) {
  const [retryToken, setRetryToken] = useState(0);
  const key = cutoffDay === null ? '' : `${codeModule}/${codePresentation}/${cutoffDay}/${retryToken}`;
  const [result, setResult] = useState<{ key: string; stats: ClassStatistics | null; forbidden: boolean } | null>(null);
  useEffect(() => {
    if (cutoffDay === null) return;
    let active = true;
    apiClient.getClassStatistics({ codeModule, codePresentation }, cutoffDay).then(
      (stats) => {
        if (active) setResult({ key, stats, forbidden: false });
      },
      (cause: unknown) => {
        if (active) setResult({ key, stats: null, forbidden: isForbidden(cause) });
      },
    );
    return () => {
      active = false;
    };
  }, [key, codeModule, codePresentation, cutoffDay]);
  const current = result !== null && result.key === key ? result : null;
  return {
    stats: current?.stats ?? null,
    loading: key !== '' && current === null,
    // A 403 is a standing rule (no assignment this term), so it is not an error to retry.
    forbidden: current?.forbidden ?? false,
    error: current !== null && current.stats === null && !current.forbidden,
    retry: () => setRetryToken((token) => token + 1),
  };
}
