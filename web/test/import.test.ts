// Golden tests for import and live sync: the classic import.js and sync.js model functions, sliced out of their files and
// run in a vm beside core.js, against the TS port on the same rows. Made-up ids are renamed to positions before comparing.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import * as core from '../src/model/core';
import * as cm from '../src/model/compute';
import * as ex from '../src/model/export';
import * as im from '../src/model/import';
import * as ip from '../src/model/importPick';
import * as sy from '../src/model/sync';
import type { Plan } from '../src/model/types';

const ROOT = join(import.meta.dir, '..', '..'), JS = join(import.meta.dir, 'classic');
const slice = (f: string, from: string, to: string) => { const s = readFileSync(join(JS, f), 'utf8'); return s.slice(s.indexOf(from), s.indexOf(to)) };
/** core.js plus import.js's model part (and sync.js's, on request) in a fresh context. */
function classic() {
  const ctx: any = { document: { querySelector: () => null, addEventListener() {} }, Store: { relPage: null }, console, Date, Math, JSON, Set, Map, Object, Array, String, Number, TextDecoder };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(JS, 'core.js'), 'utf8'), ctx, { filename: 'core.js' });
  vm.runInContext(slice('import.js', 'const IMP=', 'function impPreview') + ';this.Import={IFIELDS,parseCSV,pdate,pstatus,guessMap,buildImport,impMatch,impApply,JMARK};', ctx);
  vm.runInContext(slice('sync.js', 'function syncRows', 'const syncSeenKey') + slice('sync.js', 'const SYST=', 'let syncOut=') + ';this.Sync={syncRows,syncApply,syncGone,syncPending};', ctx);
  return ctx;
}
const put = (ctx: any, name: string, v: unknown) => { ctx.__v = v; vm.runInContext(name + '=__v', ctx) };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
/** JSON with every id from these lists (in order) renamed to its position. */
function canon(v: unknown, ...lists: { id: string }[][]) {
  const m = new Map<string, string>(); lists.forEach((l, k) => l.forEach((x, n) => { if (!m.has(x.id)) m.set(x.id, `#${k}.${n}`) }));
  return JSON.parse(JSON.stringify(v, (_k, x) => typeof x === 'string' && m.has(x) ? m.get(x) : x));
}
const src = (rows: string[][], objName: string, m?: im.FieldMap) => ({ head: rows[0]!.map(h => String(h).trim()), rows: rows.slice(1), m: m || im.guessMap(rows[0]!.map(h => String(h).trim())), objName });
// What the classic import.js has no counterpart for (the preview's row map and links cut by picking rows) is left out.
const builtOut = (b: any) => canon({ ...b, cut: undefined, rowItem: undefined, rowDeps: undefined }, b.items, b.rels);

const jira = readFileSync(join(ROOT, 'tests', 'jira-export.csv'), 'utf8');
const smp = () => core.norm(core.sample())!;
const jiraOf = (S: Plan) => ex.jiraCsv(S, cm.recalc(S, { sel: null, selRel: null, focus: null, flt: { hide: [], compact: true }, view: 'map', relHide: null, relPage: null }).C);
const CSVS: [string, string][] = [
  ['jira export', jira],
  ['sample plan Jira download', jiraOf(smp())],
  ['plain sheet', 'Task name,Owner,Start,Finish,Predecessors,Status,Feature,Notes\nDesign,Ann,3/4/2027,3/14/2027,,Done,UI,"multi\nline"\nBuild,Bo,15/04/2027,2027-05-01,1FS;3,in progress,UI,\nTest,,04-May-27,46000,2 SS,blocked,QA,=1+1\nShip,,,,"1, 2, 9",,QA,\'=x\n'],
  ['semicolons and tabs', 'name;deps;type\nA;;epic\nB;A-1;story\n'],
  ['tabbed', 'Summary\tIssue key\tIssue Type\tParent\nE\tK-1\tEpic\t\nS\tK-2\tStory\tK-1\nSub\tK-3\tSub-task\tK-2\n'],
];

describe('import matches import.js', () => {
  test('parseCSV(), pdate(), pstatus()', () => {
    const O = classic().Import;
    for (const [, t] of CSVS) expect(im.parseCSV(t)).toEqual(clone(O.parseCSV(t)));
    for (const v of ['2027-01-05x', '45000', '45000.5', '3/4/27', '13/4/2027', '2/30/2027', '15/Jan/27 12:00 AM', '1 March 2027', 'March 3, 2027', 'nope', '', null, '19999'])
      expect(im.pdate(v)).toBe(O.pdate(v));
    for (const v of ['Closed', 'In Review', 'On hold', 'Backlog', '', null]) expect(im.pstatus(v)).toBe(O.pstatus(v));
  });
  for (const [name, t] of CSVS) test('buildImport(): ' + name, () => {
    const O = classic().Import, rows = im.parseCSV(t);
    expect(im.guessMap(rows[0]!)).toEqual(clone(O.guessMap(rows[0])));
    expect(builtOut(im.buildImport(src(rows, 'Imported work')))).toEqual(builtOut(clone(O.buildImport(src(rows, 'Imported work')))));
  });
  for (const [name, t] of CSVS) test('impApply() into a new plan and again into it: ' + name, () => {
    const old = classic(), rows = im.parseCSV(t);
    const run = (I: any, P: Plan) => { const a = I.impApply(P, I.buildImport(src(rows, 'X'))); const b = I.impApply(P, I.buildImport(src(rows, 'X'))); return { a: [a.upd.length, a.add.length], b: [b.upd.length, b.add.length], P } };
    const mine = run(im, { ...core.blank(), items: [] }), theirs = clone(run(old.Import, { ...old.Core.blank(), items: [] }));
    expect(canon(mine, mine.P.items, mine.P.releases)).toEqual(canon(theirs, theirs.P.items, theirs.P.releases));
  });
  test('impApply() into the sample plan from its own Jira download changes nothing', () => {
    const old = classic(), S = smp(), rows = im.parseCSV(jiraOf(S));
    const P = clone(S), x = im.impApply(P, im.buildImport(src(rows, 'X')));
    const Q = clone(S); put(old, 'S', Q); const y = old.Import.impApply(Q, old.Import.buildImport(src(rows, 'X')));
    expect([x.upd.length, x.add.length]).toEqual([y.upd.length, y.add.length]);
    expect(x.add.length).toBe(0);
    expect(canon(P, P.items, P.releases)).toEqual(canon(clone(Q), Q.items, Q.releases));
    expect(im.impSummary(im.buildImport(src(rows, 'X')), S)).toMatch(new RegExp(`${S.items.length} already in this plan will be updated; 0 will be added`));
  });
});

describe('live sync matches sync.js', () => {
  const rec = (key: string, title: string, type: string, cat: string, o: Partial<sy.SyncRec> = {}): sy.SyncRec => ({ key, title, type, status: '', status_category: cat, assignee: '', due: '', start: '', done: '', parent_key: '', blocks: [], labels: [], release: '', url: 'http://jira.example/browse/' + key, ...o });
  const pull = (): sy.SyncState & { records: sy.SyncRec[] } => ({ label: 'Jira', owns: ['name', 'status', 'owner', 'due'], records: [rec('SYN-1', 'Epic one', 'Epic', 'doing'), rec('SYN-2', 'Story two', 'Story', 'done', { parent_key: 'SYN-1', assignee: 'Kim', due: '2027-05-01', blocks: ['SYN-3'] }), rec('SYN-3', 'Story three', 'Story', 'todo', { parent_key: 'SYN-1', release: 'R9' }), rec('S1-T1', 'Renamed', 'Story', 'done', { assignee: '' })] });
  test('syncApply() three times, syncGone(), syncPending()', () => {
    const old = classic(), S = smp(); S.items.find(i => i.type === 'task')!.key = 'S1-T1'; S.items.filter(i => i.type === 'task')[1]!.key = 'GONE-1';
    const steps = (Sy: any, P: Plan) => {
      const st = pull(), out: any[] = [];
      Sy.syncApply(P, st); out.push(clone(P)); Sy.syncApply(P, st); out.push(JSON.stringify(P) === JSON.stringify(out[0]));
      st.records[1]!.assignee = ''; st.records[1]!.due = ''; st.records[1]!.title = 'Story 2'; Sy.syncApply(P, st); out.push(clone(P));
      out.push(Sy.syncGone(P, st).map((i: any) => i.key));
      P.items.find(i => i.key === 'SYN-3')!.status = 'doing'; P.items.find(i => i.key === 'SYN-2')!.owner = 'Lee';
      out.push(Sy === sy ? sy.syncPending(P, st, true) : (put(old, 'S', P), old.Sync.syncPending(st, true)));
      return { out, P };
    };
    const A = clone(S); put(old, 'S', A);
    const theirs = clone(steps(old.Sync, A)), mine = steps(sy, clone(S));
    expect(canon(mine, mine.P.items, mine.P.releases)).toEqual(canon(theirs, theirs.P.items, theirs.P.releases));
    expect(mine.out[1]).toBe(true);
  });
});

// A deliberate fix, not parity: classic import.js keys its lookups by names from the file in plain {} objects, so a
// row named "__proto__" writes key, owner and notes onto Object.prototype. The port uses Maps (web/ARCHITECTURE.md).
describe('names from a file or a tracker never touch Object.prototype', () => {
  const clean = () => expect(Object.keys(Object.prototype)).toEqual([]);
  test('a CSV with an objective, feature and release named __proto__', () => {
    const t = 'Summary,Issue key,Issue Type,Parent,Objective,Feature,Fix Version/s,Assignee,Description\n__proto__,K-1,Initiative,,,,,Ann,obj notes\nF,K-2,Epic,,__proto__,,__proto__,Bo,feat notes\nT,K-3,Story,,__proto__,__proto__,__proto__,Cy,task notes\n';
    const P: Plan = { ...core.blank(), items: [] }, b = im.buildImport(src(im.parseCSV(t), 'X'));
    im.impApply(P, b); clean();
    expect(P.items.map(i => [i.type, i.name])).toEqual(expect.arrayContaining([['obj', '__proto__'], ['task', 'T']]));
    expect(P.releases.map(r => r.name)).toEqual(['__proto__']);
    expect(P.items.find(i => i.name === 'T')!.rel).toBe(P.releases[0]!.id);
  });
  test('a sync pull with an epic, parent and release named __proto__', () => {
    const r = (key: string, title: string, type: string, o: Partial<sy.SyncRec> = {}): sy.SyncRec => ({ key, title, type, status_category: '__proto__', ...o });
    const P = smp(), n = P.items.length;
    sy.syncApply(P, { label: 'Jira', records: [r('__proto__', '__proto__', 'Epic', { assignee: 'Ann' }), r('P-2', 'Story', 'Story', { parent_key: '__proto__', release: '__proto__' })] }); clean();
    expect(P.items.length).toBe(n + 3); // the epic, the story and the "From Jira" objective holding the epic
    expect(P.items.find(i => i.name === 'Story')!.parent).toBe(P.items.find(i => i.key === '__proto__')!.id);
  });
});

// Picking rows in Import's preview (#186): beyond classic import.js, which always imported every row.
describe('picking rows', () => {
  const J = () => src(im.parseCSV(jira), 'X'), all = (s: im.ImportSrc) => new Set(s.rows.map((_, i) => i));
  const ri = (s: im.ImportSrc, key: string) => s.rows.findIndex(r => r[1] === key);
  test('every row picked makes the same items, links and releases as no pick', () => {
    // Under a pick the groups the import makes up only place rows (ctx), so they aren't counted as updated.
    const noCtx = (b: im.Built) => builtOut(JSON.parse(JSON.stringify(b, (k, v: unknown) => k === 'ctx' ? undefined : v)));
    for (const [, t] of CSVS) { const s = src(im.parseCSV(t), 'X'); expect(noCtx(im.buildImport({ ...s, pick: all(s) }))).toEqual(noCtx(im.buildImport(s))) }
  });
  test('a row not picked makes nothing; its links are cut once each, not counted as missing', () => {
    const s = J(), pick = all(s); pick.delete(ri(s, 'PLAT-11'));
    const b = im.buildImport({ ...s, pick }), whole = im.buildImport(s);
    expect(b.items.some(i => i.key === 'PLAT-11')).toBe(false);
    // PLAT-11 blocks PLAT-12 and PLAT-21 (the second named on both rows); PLAT-21 still blocks PLAT-30.
    expect([whole.nl, b.nl, b.cut, b.miss]).toEqual([3, 1, 2, whole.miss]);
    expect(im.impSummary(b, null, 1)).toMatch(/^Will import .* 1 row not selected; 2 links to or from them will be skipped\.$/);
  });
  test('into a new plan, the groups above a picked row are made too', () => {
    const s = J(), P: Plan = { ...core.blank(), items: [] };
    im.impApply(P, im.buildImport({ ...s, pick: new Set([ri(s, 'PLAT-12')]) }));
    expect(P.items.map(i => i.key).sort()).toEqual(['INI-1', 'PLAT-10', 'PLAT-12']);
  });
  test('into this plan, a group not picked places a picked row without being updated', () => {
    const s = J(), P: Plan = { ...core.blank(), items: [] }; im.impApply(P, im.buildImport(s));
    const epic = P.items.find(i => i.key === 'PLAT-10')!; epic.owner = 'Someone else';
    const b = im.buildImport({ ...s, pick: new Set([ri(s, 'PLAT-12')]) });
    expect(b.counts).toEqual({ obj: 0, feat: 0, task: 1, ms: 0, ext: 0 });
    const x = im.impApply(P, b);
    expect([x.upd.map(([e]) => e.key), x.add.length, epic.owner]).toEqual([['PLAT-12'], 0, 'Someone else']);
  });
  test('impResults() says what each item would do, and changes nothing', () => {
    const s = J(), P: Plan = { ...core.blank(), items: [] }; im.impApply(P, im.buildImport(s));
    P.items.find(i => i.key === 'PLAT-12')!.owner = 'Someone else'; P.items.splice(P.items.findIndex(i => i.key === 'PLAT-30'), 1);
    const before = JSON.stringify(P), b = im.buildImport(s), r = im.impResults(P, b), of = (k: string) => r.get(b.items.find(i => i.key === k)!.id)!;
    expect([!!of('PLAT-11').e && of('PLAT-11').same, !!of('PLAT-12').e && !of('PLAT-12').same, of('PLAT-30').e]).toEqual([true, true, '']);
    expect(JSON.stringify(P)).toBe(before);
  });
  test('the tree, and how ticks spread to what is under and above a row', () => {
    const s = J(), nodes = ip.impTree(im.buildImport(s), s), at = (k: string) => nodes.findIndex(n => (n.key || n.name) === k), yes = () => true;
    expect(nodes.map(n => `${n.depth}${n.key || n.name}`)).toEqual(['0INI-1', '1PLAT-10', '2PLAT-11', '2PLAT-12', '2PLAT-13', '0X', '1PLAT-20', '2PLAT-21', '1Ungrouped', '2PLAT-30']);
    expect([nodes[at('PLAT-13')]!.under, nodes[at('PLAT-11')]!.done, nodes[at('PLAT-12')]!.done]).toEqual(['Account portal', true, false]);
    let T: ip.Ticks = { on: all(s), own: new Set() };
    const st = (k: string) => ip.tickState(nodes, T.on)[at(k)];
    // Unticking the only task of a feature unticks the feature, unless it was ticked on purpose.
    T = ip.setTicks(nodes, T, [at('PLAT-21')], false, yes); expect(st('PLAT-20')).toBe(0);
    T = ip.setTicks(nodes, T, [at('PLAT-20')], true, yes, true); expect(st('PLAT-21')).toBe(2);
    T = ip.setTicks(nodes, T, [at('PLAT-21')], false, yes); expect(st('PLAT-20')).toBe(1);
    // A group unticks what's under it; ticking a row ticks the groups above it that need, and only them.
    T = ip.setTicks(nodes, T, [at('PLAT-10')], false, yes); expect([st('INI-1'), st('PLAT-12')]).toEqual([0, 0]);
    T = ip.setTicks(nodes, T, [at('PLAT-12')], true, j => j !== at('INI-1'));
    expect([st('INI-1'), st('PLAT-10'), st('PLAT-11')]).toEqual([1, 1, 0]);
    expect(ip.tickParents(nodes, T).on.has(ri(s, 'INI-1'))).toBe(true);
  });
});
