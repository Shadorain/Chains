// The Import dialog (import.js, #impd): a CSV, .xlsx or plan file chosen or pasted, each plan field's column (guessed,
// then checked by the user), the file's rows as the items they make with a box each to pick which to import
// (ImportPick.tsx, #186), a summary, and Import into a new plan or this one. A plan file or full backup opens as new
// plans, never into the open one. The model is in model/import.ts and model/importPick.ts.
import { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { blank, norm } from '../model/core';
import { buildImport, guessMap, IFIELDS, impApply, impNotes, impResults, impSummary, isJira, parseCSV, readXlsx, type FieldMap, type ImportSrc, type Rows } from '../model/import';
import { impTree, tickParents, type Ticks } from '../model/importPick';
import { api, db } from '../state/api';
import { loadPeople } from '../state/team';
import { usePlan, useStore, useView } from '../state/hooks';
import { mutate, newPlan, reloadPlans, setView, toast } from '../state/store';
import { useBack } from '../ui/back';
import { DialogShell } from '../ui/Dialog';
import { Select } from '../ui/fields';
import { Ico } from '../ui/Icon';
import { ImportPick, type Res } from './ImportPick';

interface File_ { head: string[]; rows: Rows; name: string }
const close = () => setView({ importOpen: false });
const sample = (rows: Rows, i: number) => i < 0 ? '' : String(rows.map(r => r[i]).find(v => String(v ?? '').trim()) ?? '').slice(0, 60);

/** A plan file or a full backup, chosen as a file or pasted. The dialog closes once everything is in; a restore that
 * fails partway says how far it got (say) and leaves the dialog open. */
async function impJson(j: unknown, say: (m: string) => void) {
  const o = j as { plans?: { name?: string; data?: unknown }[]; team_data?: unknown };
  if (Array.isArray(o.plans)) {
    let n = 0;
    for (const p of o.plans) {
      const d = norm(p.data || p); if (!d) continue; delete d.sample;
      try { await db.create(p.name || d.title, d) } catch (e) { await reloadPlans(); say(`Restored ${n} of ${o.plans.length} plans, then the server refused one: ${(e as Error).message}`); return }
      n++;
    }
    await reloadPlans();
    const team = o.team_data ? await restoreTeam(o.team_data) : '';
    close(); toast(`Restored ${n} ${n === 1 ? 'plan' : 'plans'} from the backup.${team}`); return;
  }
  const d = norm(o); if (!d) throw new Error('it is not a plan file from Relyk Chains');
  delete d.sample; if (await newPlan(d, d.title)) { close(); toast('Plan file imported as a new plan.') }
}

/** A backup's people, teams and calendar data (#136), for an admin behind a sign-in; anyone else is told it was left
 * out. Returns the words for the toast. */
async function restoreTeam(td: unknown): Promise<string> {
  try {
    const r = await api<{ summary: string }>('POST', '/api/team/restore', { team_data: td });
    await loadPeople();
    return ` Team data: ${r.summary}.`;
  } catch (e) { return ` Its people, teams and calendar data were left out: ${(e as Error).message}.` }
}

function Mapping({ f, m, setM, obj, setObj, dest, setDest }: { f: File_; m: FieldMap; setM: (m: FieldMap) => void; obj: string; setObj: (s: string) => void; dest: string; setDest: (s: string) => void }) {
  const title = usePlan().S.title, cur = useStore(s => s.cur);
  return <>
    <p className="hint">{`${f.rows.length} rows in ${f.name}.${isJira(f.head) ? ' This looks like a Jira export: epics become features, the issues above them objectives, and other issues tasks.' : ''} Check that each plan field reads from the right column.`}</p>
    <div className="imt">{IFIELDS.map(([k, l, req]) => <Fragment key={k}>
      <label htmlFor={'im-' + k}>{l + (req ? ' *' : '')}</label>
      {/* Columns are positional: their headings may repeat or be blank, so a choice's value is its index. */}
      <Select id={'im-' + k} data-imf={k} value={String(m[k])} onChange={v => setM({ ...m, [k]: +v })}
        options={[{ v: '-1', l: 'Not in file' }, ...f.head.map((h, i) => ({ v: String(i), l: h || 'Column ' + (i + 1) }))]} />
      <span className="muted imex" id={'ix-' + k}>{sample(f.rows, m[k]!)}</span>
    </Fragment>)}</div>
    <div className="two" style={{ marginTop: 'var(--s4)' }}>
      <label className="field">Objective for rows that do not name one<input id="im-objname" value={obj} onChange={e => setObj(e.target.value)} /></label>
      <label className="field">Import into<Select id="im-dest" value={dest} onChange={setDest} options={[{ v: 'new', l: 'A new plan' }, ...(cur ? [{ v: 'cur', l: `This plan (${title})` }] : [])]} /></label>
    </div>
  </>;
}

/** A file read: its mapping, the preview with its ticks, the summary and Import. Keyed by the file, so each file starts
 * with the guessed mapping and every row ticked. */
function Loaded({ f }: { f: File_ }) {
  const { S, C } = usePlan(), [m, setM] = useState<FieldMap>(() => guessMap(f.head)), [obj, setObj] = useState(() => f.name.replace(/\.[^.]+$/, ''));
  const [dest, setDest] = useState('new'), [T, setT] = useState<Ticks>(() => ({ on: new Set(f.rows.map((_, i) => i)), own: new Set() }));
  const src = useMemo<ImportSrc>(() => ({ head: f.head, rows: f.rows, m, objName: (obj || 'Imported work').trim() }), [f, m, obj]);
  const full = useMemo(() => buildImport(src), [src]);
  const nodes = useMemo(() => impTree(full, src), [full, src]);
  const res = useMemo<Res[] | null>(() => {
    if (dest !== 'cur') return null;
    const r = impResults(S, full);
    return nodes.map(n => { const x = n.type ? r.get(n.id) : undefined; return !x ? { k: '', code: '' } : !x.e ? { k: 'new', code: '' } : { k: x.same ? 'same' : 'upd', code: C.lbl[x.e] || '' } });
  }, [dest, S, C, full, nodes]);
  // Ticking a row ticks the groups above it that the import makes anyway: all of them into a new plan, the new ones
  // into this plan (one already in it just places the row).
  const need = useCallback((j: number) => !res || res[j]!.k === 'new', [res]);
  // The summary follows the ticks a moment behind, so a box answers at once on a long file.
  const dT = useDeferredValue(T);
  const prev = useMemo(() => {
    const left = nodes.reduce((s, n) => s + n.rows.filter(r => !dT.on.has(r)).length, 0), b = buildImport(left ? { ...src, pick: dT.on } : src);
    return { b, sum: impSummary(b, dest === 'cur' ? S : null, left), notes: impNotes(b), none: left === nodes.reduce((s, n) => s + n.rows.length, 0) };
  }, [src, nodes, dT, dest, S]);
  const pickDest = (v: string) => { setDest(v); if (v === 'new') setT(T => tickParents(nodes, T)) };
  const go = async () => {
    const left = nodes.some(n => n.rows.some(r => !T.on.has(r))), b = buildImport(left ? { ...src, pick: T.on } : src);
    if (dest === 'cur') { const x = mutate(S => impApply(S, b)); close(); toast(`Imported into this plan: ${x.add.length} added, ${x.upd.length} updated.`) }
    else { const d = blank(); d.items = []; impApply(d, b); d.title = f.name.replace(/\.[^.]+$/, '') || 'Imported plan'; if (await newPlan(d, d.title)) { close(); toast(`Imported ${b.counts.task} tasks into a new plan.`) } }
  };
  const c = prev.b.counts;
  return <>
    <div id="impmap">
      <Mapping f={f} m={m} setM={setM} obj={obj} setObj={setObj} dest={dest} setDest={pickDest} />
      <ImportPick nodes={nodes} T={T} setT={setT} res={res} rowDeps={full.rowDeps} need={need} />
      <p id="impsum" className="dsay">{prev.sum}</p><ul id="impnote" className="hint">{prev.notes.map(t => <li key={t}>{t}</li>)}</ul>
    </div>
    <Foot off={prev.none || !(c.task || c.feat)} go={go} />
  </>;
}

const Foot = ({ off, go }: { off: boolean; go?: () => Promise<void> }) =>
  <div className="btns"><button className="btn pri" id="impgo" disabled={off} onClick={go}>Import</button><button className="btn" id="impclose" onClick={close}>Cancel</button></div>;

function Body({ setDirty }: { setDirty: (d: boolean) => void }) {
  const [msg, setMsg] = useState(''), [f, setF] = useState<File_ | null>(null), [fn, setFn] = useState(0), px = useRef<HTMLTextAreaElement>(null);
  const [typed, setTyped] = useState(false);
  useEffect(() => { setDirty(!!f || typed) }, [f, typed, setDirty]);
  const show = (rows: Rows, name: string) => {
    if (rows.length < 2) { setMsg('That file has no data rows.'); return }
    setF({ head: rows[0]!.map(h => String(h).trim()), rows: rows.slice(1), name }); setFn(n => n + 1);
  };
  const file = async (fl: File) => {
    setMsg('Reading ' + fl.name + '…');
    try {
      if (/\.json$/i.test(fl.name)) { await impJson(JSON.parse(await fl.text()), setMsg); return }
      const rows = /\.xlsx$/i.test(fl.name) ? await readXlsx(await fl.arrayBuffer()) : parseCSV(await fl.text()); setMsg(''); show(rows, fl.name);
    } catch (e) { setMsg('Could not read that file: ' + (e as Error).message) }
  };
  const paste = async () => {
    const t = px.current!.value.trim(); if (!t) { setMsg('Paste CSV text or a plan file first.'); return }
    if (t[0] === '{') { try { await impJson(JSON.parse(t), setMsg) } catch (e) { setMsg('Could not read that plan file: ' + (e as Error).message) } return }
    show(parseCSV(t), 'pasted text');
  };
  return <>
    <h2 id="impt">Import from CSV or Excel</h2>
    <p>Works with Jira and Smartsheet exports (.csv or .xlsx). A plan file or full backup (.json) from Relyk Chains also works. Choose a file, check which column feeds each field and which rows to bring in, then import.</p>
    <div className="btns"><input type="file" id="impf" accept=".csv,.tsv,.txt,.xlsx,.json" aria-label="Choose a CSV, Excel or plan file" onChange={e => { const fl = e.target.files?.[0]; if (fl) void file(fl) }} /><span id="impmsg" className="muted" role="status">{msg}</span></div>
    <details className="impp"><summary><Ico n="chev-right" c="cv" />Or paste CSV text or a plan file</summary><textarea id="impx" ref={px} onChange={e => setTyped(!!e.target.value.trim())} spellCheck={false} aria-label="CSV text or plan file" style={{ height: '140px' }}></textarea><div className="btns"><button className="btn" id="impparse" onClick={paste}>Read pasted text</button></div></details>
    {f ? <Loaded key={fn} f={f} /> : <><div id="impmap"></div><Foot off /></>}
  </>;
}

/** Mounted only while open, so every opening starts empty, as openImport() reset it. */
export function Import() {
  const open = useView().importOpen, back = useBack(() => document.getElementById('impf')), [dirty, setDirty] = useState(false);
  if (!open && dirty) setDirty(false);
  // A click on the backdrop closes Import until a file is read or text pasted; the conflict dialog over it never does.
  return <DialogShell open={open} onClose={close} ovId="impd" className="wide" labelledBy="impt" dismiss="form" dirty={dirty}
    onOpenAutoFocus={back.onOpenAutoFocus} onCloseAutoFocus={back.onCloseAutoFocus}><Body setDirty={setDirty} /></DialogShell>;
}
