/** Closed sets for the module and presentation pickers (OULAD): no free typing of codes. */
import { useEffect, useState } from 'react';
import { reportsApi } from './api';
import type { SystemInfo } from './api';

export const OULAD_MODULES: readonly string[] = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG'];
export const CHOOSE = 'Chọn…';

/** `extra` first (data the page already has), then the defaults; sorted, no duplicates, blanks dropped. */
export function mergeOptions(defaults: readonly string[], ...extra: (readonly (string | null | undefined)[])[]): string[] {
  const all = [...defaults, ...extra.flat()].filter((value): value is string => typeof value === 'string' && value.trim() !== '');
  return [...new Set(all)].sort();
}

/** "Kỳ 2014J"; empty when the term is not known (never invented). */
export const termLabel = (term: string | null | undefined): string => (term ? `Kỳ ${term}` : '');
/** "coverage.csv" -> "coverage-2014J.csv". */
export const termFile = (filename: string, term: string | null | undefined): string =>
  term ? filename.replace(/(\.[a-z]+)$/, `-${term}$1`) : filename;

export interface Terms {
  current: string;
  available: string[];
}

/** What data filters may offer: `available_presentations`, or only the current one when the server sends none. */
export function termChoices(info: Partial<SystemInfo> | null): Terms {
  const current = info?.current_presentation ?? '';
  const listed = mergeOptions(info?.available_presentations ?? []);
  return { current, available: listed.length ? listed : mergeOptions([current]) };
}

/** Terms from GET /system/info: `null` while loading, empty when the server does not say. */
function useTerms(): Terms | null {
  const [terms, setTerms] = useState<Terms | null>(null);
  useEffect(() => {
    let active = true;
    reportsApi.systemInfo().then(
      (info) => {
        if (active) setTerms(termChoices(info));
      },
      () => {
        if (active) setTerms(termChoices(null));
      },
    );
    return () => {
      active = false;
    };
  }, []);
  return terms;
}

/** The current presentation: `null` while loading, '' when the server does not say. */
export function useCurrentTerm(): string | null {
  return useTerms()?.current ?? null;
}

/** `ready` turns true once the server answered or failed, so callers never wait forever. */
export function useScopeOptions(modules: readonly string[] = []): {
  modules: string[];
  presentations: string[];
  current: string;
  ready: boolean;
} {
  const terms = useTerms();
  return {
    modules: mergeOptions(OULAD_MODULES, modules),
    presentations: terms?.available ?? [],
    current: terms?.current ?? '',
    ready: terms !== null,
  };
}
