// Page-wide keys (find.js, handlers.js, sizes.js): Ctrl/Cmd+K and / open Quick find, ? the shortcuts, Ctrl/Cmd+Z undoes,
// L and T toggle lines and tags, and Esc closes the topmost thing. An open dialog or menu answers its own keys (Radix
// handles Esc and marks it handled), and a drag cancelled by Esc marks it too, so a key already handled is skipped.
import { useEffect } from 'react';
import { setLines, setTags, setView, store, undo } from '../state/store';
import { openFind, openKeys } from './Find';
import { escHistory } from './History';
import { mselAll, mselClear } from './Bulk';

const typing = (rich: boolean) => { const a = document.activeElement as HTMLElement | null; return !!a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || rich && a.isContentEditable) };

function keydown(e: KeyboardEvent) {
  if (e.defaultPrevented) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  // Only the conflict dialog may sit open here (every other one takes its keys); Ctrl+K must not open Find over it.
  if (document.querySelector('.ov')) return;
  if (mod && !e.altKey && k === 'k') { e.preventDefault(); openFind(); return }
  if (mod && k === 'z' && !e.shiftKey && !typing(false)) { e.preventDefault(); undo(); return }
  if (e.key === 'Escape') {
    if (escHistory()) return;
    const v = store.get().v;
    if (v.msel.length && !v.sel) { mselClear(); return }
    if (v.sel || v.selRel || v.calOpen) setView({ sel: null, selRel: null, calOpen: false });
    else if (v.full) { if (document.fullscreenElement) Promise.resolve(document.exitFullscreen()).catch(() => {}); setView({ full: false }) }
    return;
  }
  if (mod && !e.altKey && !e.shiftKey && k === 'a' && !typing(true) && !document.querySelector('[role=dialog],[role=menu]') && mselAll()) { e.preventDefault(); return }
  if (mod || e.altKey || typing(true)) return;
  if (e.key === '/') { e.preventDefault(); openFind(); return }
  if (e.key === '?') { e.preventDefault(); openKeys(); return }
  // The View menu's Dependency lines and Link tags, with their disabled rules.
  const v = store.get().v;
  if (k === 'l' && v.view === 'map') { e.preventDefault(); setLines(!v.linesOn) }
  else if (k === 't' && v.view !== 'rel' && v.linesOn) { e.preventDefault(); setTags(!v.tagsOn) }
}

export function Keys() {
  useEffect(() => { document.addEventListener('keydown', keydown); return () => document.removeEventListener('keydown', keydown) }, []);
  return null;
}
