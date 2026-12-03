// Tooltips (docs/DESIGN.md, Tooltip): one look for every hint, on @radix-ui/react-tooltip, instead of the browser's
// title. TipProvider at the root sets the delay; Tip wraps one element, which keeps its own DOM, ids and handlers.
import * as T from '@radix-ui/react-tooltip';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

/** The page's tooltip timing: a short wait before the first, none while moving between neighbours. */
export function TipProvider({ children }: { children: ReactNode }) {
  return <T.Provider delayDuration={400} skipDelayDuration={300}>{children}</T.Provider>;
}

/**
 * Shows `tip` on hover and keyboard focus of its one child (an element that takes a ref); an empty tip shows nothing. Any
 * other props (a Radix trigger's, when a Tip is a menu's trigger) pass through to the child, merged with its own. A
 * disabled button gets no pointer events, so `wrap` puts it in a span that takes the hover. The tip describes: give an
 * icon-only control its name with aria-label.
 */
export function Tip({ tip, side = 'top', wrap, children, ...pass }: { tip?: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right'; wrap?: boolean; children: ReactElement } & Record<string, unknown>) {
  const has = tip !== undefined && tip !== null && tip !== false && tip !== '', [open, setOpen] = useState(false);
  // Radix would take Esc for itself (closing only the tip, and keeping it from a dialog, menu or page shortcut). The tip
  // is closed first, from window's capture phase, so its layer is gone before the key reaches the document.
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') flushSync(() => setOpen(false)) };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [open]);
  return <T.Root open={has && open} onOpenChange={setOpen}>
    <T.Trigger asChild {...pass}>{wrap ? <span className="tipw">{children}</span> : children}</T.Trigger>
    {has ? <T.Portal><T.Content className="tip" side={side} sideOffset={6} collisionPadding={8}>{tip}</T.Content></T.Portal> : null}
  </T.Root>;
}
