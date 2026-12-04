// The modal dialog shell (docs/DESIGN.md, Dialog): Radix Dialog on the classic markup, .ov the backdrop (with the
// dialog's classic id) and .dlg the box. What closes it:
// - 'esc' (the default): Esc and its own buttons, never a click on the backdrop, as the classic dialogs;
// - 'backdrop': also a click on the backdrop itself (Import), though not a click in a dialog stacked over it;
// - 'any': also any click outside (Quick find and the shortcuts list);
// - 'none': only its buttons (the save conflict, which must be answered).
import * as Dialog from '@radix-ui/react-dialog';
import type { KeyboardEvent, ReactNode } from 'react';
import { InDialog } from './menus';

type Outside = { preventDefault: () => void; target: EventTarget | null };

export function DialogShell({ open, onClose, ovId, top, className, id, label, labelledBy, describedBy, dismiss = 'esc', onKeyDown, onOpenAutoFocus, onCloseAutoFocus, children }: {
  open: boolean; onClose?: () => void; ovId?: string; top?: boolean; className?: string; id?: string;
  label?: string; labelledBy?: string; describedBy?: string; dismiss?: 'esc' | 'backdrop' | 'any' | 'none';
  onKeyDown?: (e: KeyboardEvent) => void; onOpenAutoFocus?: (e: Event) => void; onCloseAutoFocus?: (e: Event) => void; children: ReactNode;
}) {
  const outside = dismiss === 'any' ? undefined
    : dismiss === 'backdrop' ? (e: Outside) => { if (!(e.target as Element | null)?.matches?.('#' + ovId)) e.preventDefault() }
      : (e: Outside) => e.preventDefault();
  return <Dialog.Root open={open} onOpenChange={o => { if (!o) onClose?.() }}>
    <Dialog.Portal>
      <Dialog.Overlay className={top ? 'ov top' : 'ov'} id={ovId}>
        <Dialog.Content className={'dlg' + (className ? ' ' + className : '')} id={id} aria-modal="true" aria-label={label} aria-labelledby={labelledBy} aria-describedby={describedBy}
          onEscapeKeyDown={dismiss === 'none' ? e => e.preventDefault() : undefined} onPointerDownOutside={outside} onInteractOutside={outside}
          onKeyDown={onKeyDown} onOpenAutoFocus={onOpenAutoFocus} onCloseAutoFocus={onCloseAutoFocus}>
          <InDialog value>{children}</InDialog>
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Portal>
  </Dialog.Root>;
}
