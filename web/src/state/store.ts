// The one store: the plan S, computed C, the open plan, the plan list, saving, and every piece of view state.
// Components read it through the hooks in hooks.ts and change it only through the actions here:
// - mutate(fn): every plan edit (AGENTS.md rule 4). Takes an Undo snapshot, recomputes, autosaves.
// - beginEdit() + soft(fn): typing in a field. One Undo snapshot per field visit, a debounced recompute and save.
// - setView(patch): view-only state (selection, filters, zoom…). Never saved with the plan, never in Undo.
// Saving, conflicts and the change log follow store.js exactly: PUT with base_rev, 409 opens the conflict dialog and
// holds autosave, the server keeps view-only saves without a new rev and writes the field-level change log.
import { blank, norm, sample } from '../model/core';
import { FST, recalc } from '../model/compute';
import type { Computed, Flt, Plan, View, ViewCtx } from '../model/types';
import { ApiError, db, user, type PlanMeta } from './api';
import { applyTheme, K, LS, type Theme } from './prefs';

type Timer = ReturnType<typeof setTimeout> | undefined;

export interface ViewState extends ViewCtx {
  /** The map's Rows switch: Priority instead of Breakdown (#73). Per viewer and plan. */
  prioRows: boolean;
  critOn: boolean; linesOn: boolean; tagsOn: boolean;
  /** Plan settings open in the drawer; History panel open. */
  calOpen: boolean; histOpen: boolean;
  /** The summary's "need attention" list open on phones. */
  smryOpen: boolean;
  /** Map zoom, 0.5 to 2 (planner.mapzoom). */
  mapZ: number;
  /** Full screen map (#app.fullmap); the rail shown over the page on phones (#app.railopen). */
  full: boolean; railOpen: boolean;
  /** Quick find open (Ctrl/Cmd+K, /, View > Find an item). */
  findOpen: boolean;
  /** The Import dialog open (rail > Import). */
  importOpen: boolean;
}
export interface Cur { id: string; rev: number; name: string; archived?: boolean; updated?: number }
export interface SaveLine { text: string; cls: '' | 'pend' | 'ok' | 'err'; tip: string }
export interface AppState {
  /** S and C together, replaced on every commit so hooks see a new object. S itself is edited in place by mutate(). */
  plan: { S: Plan; C: Computed };
  v: ViewState;
  cur: Cur | null;
  plans: PlanMeta[]; archList: PlanMeta[]; showArch: boolean;
  /** '' until /api/health answers; the server's version after. */
  server: { up: boolean; ver: string };
  save: SaveLine;
  /** Set while a 409 waits on the conflict dialog: its message. */
  conflict: string | null;
  toast: { msg: string; n: number } | null;
  me: string; theme: Theme;
  /** Whether the sample note was dismissed for the open plan. */
  noteX: boolean;
}

const initView = (): ViewState => ({
  sel: null, selRel: null, focus: null, flt: { hide: [], compact: true }, view: 'map', relHide: null, relPage: null,
  prioRows: false, critOn: false, linesOn: LS.get(K.lines) !== '0', tagsOn: LS.get(K.tags) === '1',
  calOpen: false, histOpen: false, smryOpen: false, mapZ: zClamp(parseFloat(LS.get(K.mapzoom) || '')), full: false, railOpen: false, findOpen: false, importOpen: false,
});
export const ZMIN = .5, ZMAX = 2, ZSTEPS = [.5, .67, .75, .8, .9, 1, 1.1, 1.25, 1.5, 1.75, 2];
export const zClamp = (v: number) => Number.isFinite(v) ? Math.min(ZMAX, Math.max(ZMIN, v)) : 1;

function computeAll(S: Plan, v: ViewState) {
  const R = recalc(S, v);
  return { plan: { S, C: R.C }, v: { ...v, sel: R.sel, selRel: R.selRel, relPage: R.relPage, relHide: R.relHide } };
}

// ------------------------------------------------------------------ the store
let state: AppState;
const subs = new Set<() => void>();
function emit() { for (const f of subs) f() }
function set(p: Partial<AppState>) { state = { ...state, ...p }; emit() }
export const store = {
  get: () => state,
  subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f) } },
};
{
  const S = blank(), v = initView();
  state = { ...computeAll(S, v), cur: null, plans: [], archList: [], showArch: false, server: { up: false, ver: '' }, save: { text: '', cls: '', tip: '' }, conflict: null, toast: null, me: LS.get(K.user) || '', theme: applyTheme(LS.get(K.theme)), noteX: false };
}

/** Recompute C from S and the view, then publish. The classic page's render(), minus the drawing React now does. */
function commit(S: Plan = state.plan.S, v: ViewState = state.v) {
  S.view = v.view;
  let nv = v;
  if (nv.sel || nv.selRel) nv = { ...nv, calOpen: false };
  if ((nv.sel || nv.selRel || nv.calOpen) && nv.histOpen) nv = { ...nv, histOpen: false };
  set(computeAll(S, nv));
  save();
}

// ------------------------------------------------------------------ edits
let hist: string[] = [];
function histPush(snap: string) { hist.push(snap); while (hist.length > 80) hist.shift() }
/** Every plan edit. fn edits S in place; its return value is passed back. */
export function mutate<T>(fn: (S: Plan, C: Computed) => T): T {
  const S = state.plan.S;
  histPush(JSON.stringify(S));
  const r = fn(S, state.plan.C);
  S.sample = false;
  commit(S);
  return r;
}
export function undo() { const h = hist.pop(); if (!h) return; commit(JSON.parse(h)) }
export const canUndo = () => hist.length > 0;

// Typing: beginEdit() on a field's focus remembers the plan; the first soft() edit pushes it to Undo, so one visit to a
// field is one Undo step. soft() publishes S at once (the field shows what was typed, with the last C, which is safe
// because typing changes values, never structure) and recomputes after a pause, as editor.js soft() did.
let pend: string | null = null, softT: Timer;
export function beginEdit() { pend = JSON.stringify(state.plan.S) }
export function soft(fn: (S: Plan) => void) {
  if (pend) { histPush(pend); pend = null }
  const S = state.plan.S; fn(S); S.sample = false;
  set({ plan: { S, C: state.plan.C } });
  clearTimeout(softT); softT = setTimeout(() => commit(), 180);
}

/** Plan fields that are view state (VIEW_KEYS in server/config.ts, each item's collapsed): saved, but not in Undo, and the
 * server keeps such a save without a new rev, so browsing never causes conflicts. The classic page set them and called render(). */
export function editView(fn: (S: Plan, C: Computed) => void) { fn(state.plan.S, state.plan.C); commit() }
/** View-only state. Never in Undo; saved with the plan only where S keeps it (S.view). */
export function setView(p: Partial<ViewState>) { commit(state.plan.S, { ...state.v, ...p }) }

// ------------------------------------------------------------------ toasts
let toastT: Timer;
export function toast(msg: string) { clearTimeout(toastT); set({ toast: { msg, n: (state.toast?.n || 0) + 1 } }); toastT = setTimeout(() => set({ toast: null }), 4200) }
/** Hides the toast now (a cancelled drag takes back the toast it was updating). */
export function toastClear() { clearTimeout(toastT); if (state.toast) set({ toast: null }) }

// ------------------------------------------------------------------ preferences
export function setTheme(t: string) { const v = applyTheme(t); LS.set(K.theme, v); set({ theme: v }) }
/** Your name as typed (both name fields stay in step); saveMe() stores it when the field commits. */
export function typeMe(me: string) { set({ me }) }
export function saveMe() { LS.set(K.user, state.me.trim()); toast('Name saved. Your next changes will show it in History.') }
export function setLines(on: boolean) { LS.set(K.lines, on ? '1' : '0'); setView({ linesOn: on }) }
export function setTags(on: boolean) { LS.set(K.tags, on ? '1' : ''); setView({ tagsOn: on }) }
export function setFlt(flt: Flt) { if (state.cur) LS.set(K.flt(state.cur.id), JSON.stringify(flt)); setView({ flt }) }
export function setPrioRows(on: boolean) { if (state.cur) LS.set(K.rows(state.cur.id), on ? 'prio' : 'tree'); setView({ prioRows: on }) }
export function dismissNote() { if (state.cur) LS.set(K.notex(state.cur.id), '1'); set({ noteX: true }) }
function fltLoad(id: string): Flt {
  let v: Partial<Flt> | null = null; try { v = JSON.parse(LS.get(K.flt(id)) || 'null') } catch { /* corrupt: defaults */ }
  return { hide: Array.isArray(v?.hide) ? FST.map(f => f[0]).filter(k => v!.hide!.includes(k)) : [], compact: !(v && v.compact === false) };
}

// ------------------------------------------------------------------ saving (store.js save/flush/saveNow)
export const tmFmt = (ts: number) => new Date(ts * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const dtFmt = (ts: number) => new Date(ts * 1000).toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + tmFmt(ts);
export const ago = (ts: number) => { const s = Date.now() / 1000 - ts; return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : new Date(ts * 1000).toLocaleDateString([], { month: 'short', day: 'numeric' }) };
const setSave = (text: string, cls: SaveLine['cls'] = '', tip = '') => set({ save: { text, cls, tip } });

let lastSaved = '', saveT: Timer, savingP: Promise<void> | null = null, conflicted = false, goneId: string | null = null;
/** Schedules a save when S changed since the last one. */
function save() {
  const cur = state.cur; if (!cur || conflicted || goneId === cur.id) return;
  const S = state.plan.S, s = JSON.stringify(S); if (s === lastSaved) return;
  setSave('Unsaved changes', 'pend'); clearTimeout(saveT); saveT = setTimeout(flush, 900);
  const p = state.plans.find(p => p.id === cur.id); if (p && p.name !== S.title) set({ plans: state.plans.map(x => x === p ? { ...p, name: S.title } : x) });
}
/** Resolves once S is saved (or the save failed): waits for a save in flight, then saves what changed since. */
export async function flush(force?: boolean) {
  clearTimeout(saveT);
  while (savingP) await savingP;
  const cur = state.cur;
  if (!cur || goneId === cur.id || (conflicted && force !== true)) return;
  const s = JSON.stringify(state.plan.S); if (s === lastSaved && force !== true) return;
  conflicted = false; set({ conflict: null });
  savingP = saveNow(s, force === true);
  try { await savingP } finally { savingP = null }
}
async function saveNow(s: string, force: boolean) {
  setSave('Saving…'); const id = state.cur!.id; let again = true;
  try {
    const r = await db.save(id, JSON.parse(s), state.cur!.rev, force), ts = r.updated || Date.now() / 1000;
    let plans = state.plans.map(p => p.id === id ? { ...p, updated: ts, updated_by: user() } : p);
    if (state.cur && state.cur.id === id) {
      lastSaved = s; plans = plans.map(p => p.id === id ? { ...p, name: state.plan.S.title } : p);
      // A save with nothing new gets back the time of the last real change, which may be another day.
      const when = new Date(ts * 1000).toDateString() === new Date().toDateString() ? tmFmt(ts) : dtFmt(ts);
      set({ cur: { ...state.cur, rev: r.rev, updated: ts }, conflict: null, save: { text: 'Saved ' + when, cls: 'ok', tip: '' } });
    }
    set({ plans: plans.sort((a, b) => b.updated - a.updated) });
  } catch (err) {
    again = false; if (!state.cur || state.cur.id !== id) return;
    const e = err as ApiError;
    if (e.status === 409) { if (!conflicted) { conflicted = true; conflict(e.body) } }
    else if (e.status === 404) { goneId = id; setSave('Not saved: this plan no longer exists', 'err'); toast('This plan was deleted or is no longer on the server. Export it from the menu to keep your changes.') }
    else if (!e.status || e.status >= 500) { setSave('Not saved: ' + (e.message || 'cannot reach the server') + '. Retrying…', 'err'); saveT = setTimeout(flush, 5000) }
    else setSave('Not saved: ' + e.message, 'err');
  } finally { if (again && state.cur && JSON.stringify(state.plan.S) !== lastSaved) save() }
}
/** Opens the conflict dialog for a 409's body. Also used by Save version. */
export function conflict(b: Record<string, unknown>) {
  conflicted = true;
  const by = typeof b.updated_by === 'string' && b.updated_by ? b.updated_by : 'Someone', at = typeof b.updated === 'number' ? ' at ' + dtFmt(b.updated) : '';
  set({ conflict: `${by} saved this plan${at} after you opened it.`, save: { text: 'Not saved: changed elsewhere', cls: 'err', tip: '' } });
}
/** Conflict dialog: Load saved copy (drops local edits) or Keep mine (saves over it). */
export async function conflictLoad() { set({ conflict: null }); if (!await openPlan(state.cur!.id)) conflict({}) }
export async function conflictKeep() { set({ conflict: null }); await flush(true) }
addEventListener('beforeunload', e => { if (state.cur && JSON.stringify(state.plan.S) !== lastSaved) { flush(); e.preventDefault() } });
/** Import restoring a backup: the plan list again from the server. */
export async function reloadPlans() { set({ plans: await db.list(false) }) }
/** History > Restore: the server's restored plan replaces S, and the plan before it stays in Undo. */
export function restored(data: unknown, rev: number) {
  histPush(JSON.stringify(state.plan.S));
  const S = norm(data) || state.plan.S; lastSaved = JSON.stringify(S);
  if (state.cur) set({ cur: { ...state.cur, rev } });
  commit(S);
}
/** Save version: take the new rev only if nothing else saved in between, or the next autosave would conflict. */
export function versionSaved(rev: number) { if (state.cur && rev === state.cur.rev + 1) set({ cur: { ...state.cur, rev } }) }
/** A 409 waits on the conflict dialog: autosave and live sync hold. */
export const isConflicted = () => conflicted;

// ------------------------------------------------------------------ plans
export async function openPlan(id: string) {
  if (state.cur) await flush();
  let p; try { p = await db.get(id) } catch (e) { toast('Could not open that plan: ' + (e as Error).message); return false }
  conflicted = false; hist = [];
  const S = norm(p.data) || blank(); if (!S.title) S.title = p.name;
  lastSaved = JSON.stringify(S); LS.set(K.last, p.id);
  const today = (ts: number) => new Date(ts * 1000).toDateString() === new Date().toDateString();
  const v: ViewState = { ...state.v, view: (S.view || 'map') as View, flt: fltLoad(p.id), prioRows: LS.get(K.rows(p.id)) === 'prio', sel: null, selRel: null, relPage: null, calOpen: false, focus: null };
  set({
    cur: { id: p.id, rev: p.rev, name: p.name, archived: p.archived, updated: p.updated }, conflict: null, noteX: LS.get(K.notex(p.id)) === '1',
    save: { text: p.updated ? 'Saved ' + (today(p.updated) ? tmFmt(p.updated) : new Date(p.updated * 1000).toLocaleDateString([], { month: 'short', day: 'numeric' })) : '', cls: '', tip: 'Last saved ' + (p.updated ? dtFmt(p.updated) : '') + (p.updated_by ? ' by ' + p.updated_by : '') },
  });
  commit(S, { ...v, railOpen: false });
  return true;
}
export async function newPlan(data: Plan | null, name?: string) {
  await flush();
  try { const p = await db.create(name || data?.title || 'Untitled plan', data || blank()); set({ plans: [p, ...state.plans] }); await openPlan(p.id); return p }
  catch (e) { toast('Could not create the plan: ' + (e as Error).message) }
}
export async function duplicatePlan() {
  await flush();
  try { const p = await db.create(null, null, state.cur!.id); set({ plans: [p, ...state.plans] }); await openPlan(p.id); toast('Copied. You are now editing the copy.') } catch (e) { toast((e as Error).message) }
}
export async function archivePlan() {
  await flush();
  try {
    await db.patch(state.cur!.id, { archived: true }); const rest = state.plans.filter(p => p.id !== state.cur!.id); set({ plans: rest, cur: null });
    if (rest.length) await openPlan(rest[0]!.id); else await newPlan(blank(), 'Untitled plan');
    toast('Plan archived. Find it with the archive button next to Plans in the sidebar.');
  } catch (e) { toast((e as Error).message) }
}
export async function restorePlan(id: string) {
  try { await db.patch(id, { archived: false }); set({ archList: state.archList.filter(p => p.id !== id), plans: await db.list(false) }); toast('Plan restored to the list.') } catch (e) { toast((e as Error).message) }
}
export async function toggleArchived() {
  const showArch = !state.showArch; let archList = state.archList;
  if (showArch) { try { archList = await db.list(true) } catch { archList = [] } }
  set({ showArch, archList });
}

/** Start-up: the server's health, the plan list (seeding a sample into an empty one), then the last plan opened. */
export async function boot() {
  try { const h = await db.health(); set({ server: { up: !!h.ok, ver: h.version || '' } }) } catch { set({ server: { up: false, ver: '' } }) }
  if (!LS.get(K.user) && !LS.get(K.namehint) && state.server.up) setTimeout(() => { LS.set(K.namehint, '1'); toast('Add your name at the foot of the sidebar so history shows who changed what.') }, 600);
  // Seed only a list that loaded and is empty: a failed load must not add another sample plan to the server.
  let plans: PlanMeta[] = [], listed = true;
  try { plans = await db.list(false) } catch (e) { listed = false; toast('Could not load the plan list: ' + (e as Error).message) }
  if (listed && !plans.length) {
    try { await db.create('Sample plan', sample()); plans = await db.list(false) } catch (e) { toast('Could not create the first plan: ' + (e as Error).message) }
  }
  set({ plans });
  const last = LS.get(K.last);
  if (plans.length) await openPlan((plans.find(p => p.id === last) || plans[0]!).id);
}
