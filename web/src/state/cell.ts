// A value outside the plan store that a few components share (the History tab, the open Quick find or shortcuts panel,
// the integrations list and last pull for Live sync). Not plan or view state: never saved, never in Undo.
import { useSyncExternalStore } from 'react';

export function cell<T>(init: T) {
  let v = init; const subs = new Set<() => void>();
  const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } };
  return {
    get: () => v,
    set(n: T) { if (n === v) return; v = n; for (const f of subs) f() },
    /** Run f after every change, outside React (another cell that follows this one). Returns the unsubscribe. */
    subscribe,
    use: () => useSyncExternalStore(subscribe, () => v),
  };
}
