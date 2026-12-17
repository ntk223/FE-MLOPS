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
