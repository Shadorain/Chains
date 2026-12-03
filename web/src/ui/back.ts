// Focus back to the opener when a dialog closes (core.js dlgOpen/dlgClose). Radix Dialog returns focus only to its own
// Trigger, and these dialogs open from many places (a key, a menu item, the rail), so each remembers what had focus.
import { useRef } from 'react';

export function useBack(first: () => HTMLElement | null | undefined) {
  const opener = useRef<HTMLElement | null>(null), skip = useRef(false);
  return {
    /** A close that moves focus elsewhere itself (Quick find's pick) calls this first. */
    stay: () => { skip.current = true },
    onOpenAutoFocus(e: Event) { opener.current = document.activeElement as HTMLElement | null; skip.current = false; e.preventDefault(); first()?.focus() },
    onCloseAutoFocus(e: Event) { e.preventDefault(); const b = opener.current; opener.current = null; if (!skip.current && b?.isConnected) b.focus() },
  };
}
