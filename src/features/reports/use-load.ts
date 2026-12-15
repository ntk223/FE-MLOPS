import { useEffect, useState } from 'react';

export interface Loaded<T> {
  data: T | null;
  error: unknown;
  retry: () => void;
}

/** One independent block: its failure does not blank the rest of the page. */
export function useLoad<T>(load: () => Promise<T>, key: string): Loaded<T> {
  const [state, setState] = useState<{ data: T | null; error: unknown }>({ data: null, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setState({ data: null, error: null });
    load().then(
      (data) => {
        if (active) setState({ data, error: null });
      },
      (error: unknown) => {
        if (active) setState({ data: null, error });
      },
    );
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: load is re-created each render; reload only on key or attempt
  }, [key, attempt]);
  return { ...state, retry: () => setAttempt((value) => value + 1) };
}
