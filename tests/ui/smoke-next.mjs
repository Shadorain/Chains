// UI smoke test for the React app at /next (R2): the shell and Settings checks from smoke.mjs, run against web/dist.
// Starts server.py with a throwaway data folder and web/scripts/dev.ts in front of it (it builds web/dist first).
//   cd tests/ui && npm install && node smoke-next.mjs        (needs bun on PATH, or BUN=/path/to/bun)
//
// Differences from smoke.mjs, each because of React or Radix, not behaviour:
// - Menus, popovers and dialogs are mounted only while open, so "closed" reads `!$('#more')` instead of `$('#more').hidden`,
//   and Settings is opened before #ap-sample is clicked.
// - There are no page globals (no S, Core, Sync…): checks read the page through the DOM and the server's API.
// - Radix moves focus between menu items in a timeout, so keys sent to a menu are spaced a few ms apart.
// - React tracks input values: a check sets a controlled field through HTMLInputElement's value setter (setv).
// Skipped until their surface is ported (web/ARCHITECTURE.md, Port checklist), with smoke.mjs line numbers:
// - map: checks that need the editor's contents (Plan settings step widths, milestone pins, link cards), L, T and Esc
//   (the keyboard surface), Item IDs and ticket links on the map (448-565, 595-650, with the editor);
// - editor drawer and Plan settings (130-150, 651-700, 761-800, 965-985): item editing, Live sync, More > Plan settings;
// - grid and gantt checks that go through the editor drawer or the map (267-268, 450-457, 466-490, 825-845);
//   the Show on map check reads the editor drawer (#f-rdue), so it checks the map tab only.
// - history, import, quick find, keyboard shortcuts (800-900): their dialogs and panels;
// - grid, gantt and releases pages (440-447, 528-565): view contents (the tabs and panels are checked here);
// - Quick find's "Enter opens the match in the editor" (806-807) needs the editor drawer; here Enter only closes it;
// - the Priority rows, Grid sort and "Enter on a row" checks around Import (822-845, 858-861) belong to the map and grid;
// - the Live sync checks in Plan settings (961-969) need the editor drawer; syncApply (970-976) is a golden test now
//   (web/test/import.test.ts), since there is no Sync global to call.
// The Jira checks read the plan from /api after it saves, and the Jira download through the More menu, not from globals.
// - "a card switched on but not saved" (smoke.mjs 954-959) set Sync.intOn from outside; no such hook exists now.
import {JSDOM} from 'jsdom';
import {spawn} from 'node:child_process';
import {mkdtempSync, rmSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import net from 'node:net';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => {const s = net.createServer().listen(0, () => {const p = s.address().port; s.close(() => r(p))})});
const port = await freePort(), webPort = await freePort();
const data = mkdtempSync(join(tmpdir(), 'planner-ui-next-'));
const py = process.platform === 'win32' ? 'python' : 'python3';
const srv = spawn(py, [join(ROOT, 'server.py'), '--port', String(port), '--data', data, '--integrations', '--integrations-admin-token', 'smoke-admin-token'], {env: {...process.env, PLANNER_QUIET: '1'}, stdio: 'ignore'});
const web = spawn(process.env.BUN || 'bun', [join(ROOT, 'web', 'scripts', 'dev.ts'), '--port', String(webPort), '--api', `http://127.0.0.1:${port}`], {env: {...process.env, BUN_OFFLOAD: '0'}, stdio: 'ignore'});
const origin = `http://127.0.0.1:${webPort}/`, base = origin + 'next/';
let fails = 0, errors = [];
const ok = (cond, msg) => {console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) fails++};
try {
  for (let i = 0; i < 100; i++) {try {if ((await fetch(origin + 'api/health')).ok && (await fetch(base)).ok) break} catch {} await sleep(100)}
  const html = await (await fetch(base)).text();
  let loaded;
  const dom = new JSDOM(html, {url: base, runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, beforeParse(w) {
    w.ResizeObserver = class {observe() {} unobserve() {} disconnect() {}};
    w.Element.prototype.scrollIntoView = function () {w.revealed.push(this)};
    w.revealed = []; w.scrolls = [];
    w.Element.prototype.hasPointerCapture = () => false; w.Element.prototype.releasePointerCapture = () => {};
    w.scrollTo = (x, y) => w.scrolls.push([x, y]); w.scrollBy = () => {};
    w.fetch = (u, o) => fetch(new URL(u, base), o);
    w.localStorage.setItem('planner.user', 'Smoke test');
    w.sessionStorage.setItem('planner.intadmin', 'smoke-admin-token');
    w.localStorage.setItem('planner.theme', 'dark');
    w.addEventListener('error', e => errors.push(e.message));
    w.onunhandledrejection = e => errors.push(String(e.reason && e.reason.stack || e.reason));
    const ce = w.console.error; w.console.error = (...a) => {errors.push(a.map(String).join(' ')); ce(...a)};
    loaded = new Promise(r => w.addEventListener('load', r));
  }});
  const w = dom.window, d = w.document, $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
  const fire = (el, type, x = 5, y = 5) => el.dispatchEvent(new (w.PointerEvent || w.MouseEvent)(type, {bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y, isPrimary: true}));
  const pclick = (el, x = 5, y = 5) => {fire(el, 'pointerdown', x, y); fire(el, 'pointerup', x, y); el.dispatchEvent(new w.MouseEvent('click', {bubbles: true, cancelable: true, clientX: x, clientY: y}))};
  const key = k => d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown', {key: k, bubbles: true, cancelable: true}));
  const api = async (p, o) => (await fetch(origin + 'api/' + p, o)).json();
  await loaded; await sleep(1500);
  ok($('#conn') === null && $('#acct-btn'), 'the account menu is closed at start');
  // No globals: the bundle is one closure. Element ids are on window by spec; anything else is a leak.
  {const own = new Set([...Object.getOwnPropertyNames(new JSDOM('', {runScripts: 'dangerously', pretendToBeVisual: true}).window), 'ResizeObserver', 'fetch', 'revealed', 'scrolls']);
    const got = Object.getOwnPropertyNames(w).filter(k => !own.has(k) && !d.getElementById(k) && !k.startsWith('__REACT'));
    ok(!got.length, 'the page adds no globals' + (got.length ? ': ' + got.join(' ') : ''))}
  ok($$('#plans [data-plan]').length === 1 && $('#ttl').value === 'Sample plan', 'an empty server gets the sample plan, which opens');
  ok(/^6 of 22 tasks done · \d+%$/.test($('#tal .ptx').textContent) && $$('#tal .pbs').length >= 4 && $$('#tal .pbs').every(b => /^[1-9]\d* /.test(b.getAttribute('aria-label'))), 'the summary shows task progress and a bar split by status, labelled with counts');
  ok(!$('#note').hidden, 'the sample note shows on the sample plan');

  // More holds only this plan; app-scoped actions sit in Settings > Plans (decision 36)
  $('#more-btn').click(); await sleep(30);
  ok($('#more') && !$('#more [data-m=sample]') && !$('#more [data-m=backup]') && $$('#more [role=menuitem]').map(b => b.dataset.m).join() === 'plan,dup,json,csv,jira,arch', 'More holds only this plan: settings, duplicate, downloads, archive');
  key('Escape'); await sleep(30);
  ok(!$('#more') && d.activeElement === $('#more-btn'), 'Esc closes More and returns focus to its button');
  $('#app-set').click(); await sleep(400);
  ok($('#apd #ap-sample') && $('#apd #ap-backup'), 'New sample plan and the backup sit in Settings > Plans');
  $('#ap-sample').click(); await sleep(1000);
  ok(!$('#apd') && $$('#plans [data-plan]').length === 2 && $('#plans .rli.on .rln').textContent === 'Sample plan', 'New sample plan closes Settings and opens a second sample');

  // plan summary (#47): a chip only for each non-zero problem; a click presses it and its bar part, again clears
  {const pressed = () => $$('#tal [aria-pressed=true]').map(b => b.className).sort().join(), chip = k => $(`#tal .chip.alert[data-focus=${k}]`);
    ok(chip('blocked') && chip('late') && $$('#tal .chip.alert b').every(b => +b.textContent > 0) && !$('#tal .aok'), 'only problems with a count show as chips');
    chip('blocked').click(); await sleep(30);
    ok(pressed() === 'chip alert a-red,pbs blocked', 'clicking a chip presses the chip and its bar part');
    chip('blocked').click(); await sleep(30);
    ok(pressed() === '', 'clicking it again clears the highlight');
    ok(/^As of \w+ \d+$/.test($('#asof-btn').textContent), 'the app bar shows the status date')}

  // status filter
  $('#flt-btn').click(); await sleep(30);
  ok($('#flt'), 'filter menu opens');
  ok($('#flt [data-fs=waiting]').closest('label').textContent.startsWith('To do, waiting on a link'), 'waiting tasks are labelled "To do, waiting on a link" in the filter');
  $('#flt [data-fs=done]').click(); await sleep(50);
  ok(!$('#fltsum').hidden && /^Showing 16 of 22 tasks/.test($('#fltsum').textContent) && $('#flt-btn').textContent.includes('Filter (1)') && $('#flt-btn').getAttribute('aria-pressed') === 'true', 'unticking Done filters, says how many show and marks the button');
  ok(w.localStorage.getItem('planner.flt.' + w.localStorage.getItem('planner.last')) === '{"hide":["done"],"compact":true}', 'the filter is remembered per plan in this browser');
  $('#fltsum [data-fp=all]').click(); await sleep(50);
  ok($('#fltsum').hidden && $('#flt-btn').textContent.trim() === 'Filter', 'Clear shows every task again');
  pclick($('#tal')); await sleep(30);
  ok(!$('#flt'), 'a click outside closes the filter');

  // ---------------------------------------------------------------- the map (smoke.mjs 57-175, 191-440)
  // Adapted: Esc, L and T belong to the keyboard surface, so a selection is cleared by clicking the bar again and lines and
  // tags are switched from the View menu; checks of the editor's contents are left to the editor's port.
  const mplan = () => api('plans/' + encodeURIComponent(w.localStorage.getItem('planner.last'))), bars = $$('#grid .b').length, PE = w.PointerEvent || w.MouseEvent;
  const at = (el, type, x, y, o = {}) => el.dispatchEvent(new PE(type, {bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y, isPrimary: true, ...o}));
  const barOf = c => $$('#grid .b').find(b => b.querySelector('.cd').textContent === c);
  const viewItem = async id => {$('#vw-btn').click(); await sleep(30); $('#vwl ' + id).click(); await sleep(60)};
  ok(bars > 10, `map shows task bars (${bars})`);
  ok($$('#grid path.e').length > 10, 'map draws dependency links');
  ok($$('#grid .ch').length >= 5, 'map shows step columns');
  {const end = t => $$('#grid path.e').find(p => p.querySelector('title')?.textContent.startsWith(t + ':')).getAttribute('d').match(/-?[\d.]+/g).map(Number).slice(-2);
    const mid = c => parseFloat(barOf(c).style.top) + parseFloat(barOf(c).style.height) / 2;
    const m = end('M1 → 1.1.2'), k = end('1.1.1 → 1.1.2');
    ok(m[0] === k[0] && m[0] === parseFloat(barOf('1.1.2').style.left) && k[1] - m[1] >= 9 && m[1] < mid('1.1.2'), 'two lines into the start of 1.1.2 end an arrowhead apart, the one from higher up on top');
    ok(end('1.1.1 → 1.3.1')[1] === mid('1.3.1'), 'a lone line into a bar edge still ends at its middle');
    const xs = $$('#grid path.e').filter(p => / → M2:/.test(p.querySelector('title')?.textContent)).map(p => p.getAttribute('d').match(/-?[\d.]+/g).map(Number).at(-2)).sort((a, b) => a - b);
    ok(xs.length > 1 && Math.min(...xs.slice(1).map((x, i) => Math.abs(x - xs[i]))) >= 9, 'lines into one milestone end an arrowhead apart')}
  {$('#grid .sp.obj span').click(); await sleep(30);
    ok($('#grid .sp.obj').textContent === '1 of 3 features done' && $('#grid .sp.obj.on'), 'objective bracket shows its features-done count and clicking it selects the objective');
    $('#grid .sp.obj span').click(); await sleep(30)}
  {$('#flt-btn').click(); await sleep(30);
    ok($$('#grid .b.waiting').length > 0 && $$('#grid .b.waiting').every(b => b.title.includes(': To do, waiting on a link')), 'waiting tasks are labelled "To do, waiting on a link" on the map');
    const doneBars = $$('#grid .b.done').length; $('#flt [data-fs=done]').click(); await sleep(60);
    ok($$('#grid .b').length === bars - doneBars && $$('#grid .b.done').length === 0, 'unticking Done hides done tasks on the map');
    $('#fltsum [data-fp=all]').click(); await sleep(60);
    ok($$('#grid .b').length === bars, 'Clear shows every task again');
    $('#tal').click(); await sleep(30)}
  {const chip = k => $(`#tal .chip.alert[data-focus=${k}]`);
    chip('blocked').click(); await sleep(30);
    ok($$('#grid .b.dim').length > 0 && $$('#grid .b:not(.dim)').length > 0, 'clicking a summary chip highlights its tasks on the map');
    chip('blocked').click(); await sleep(30);
    ok(!$('#grid .b.dim'), 'clicking it again clears the highlight')}

  // link tags off by default (#66): a selected item's chain and the line under the pointer still show theirs
  const tags = () => $$('#grid .tp.lk'), tagsOn = () => w.localStorage.getItem('planner.tags') === '1';
  {const over = el => el.dispatchEvent(new PE('pointerover', {bubbles: true})), h = $('#grid .lnh');
    ok(!tags().length, 'a fresh browser opens the map with link tags off');
    over(h); const t = $('#grid .tp.lk.tgh');
    ok(tags().length === 1 && t?.dataset.li === h.dataset.li, 'with tags off, pointing at a line shows its tag');
    over(t); ok($('#grid .tp.lk.tgh') === t, 'the tag stays while the pointer moves onto it');
    over($('#grid .b')); ok(!tags().length, 'and goes when the pointer leaves the line')}
  {const lk = t => $$('#grid path.e').find(p => p.querySelector('title')?.textContent.startsWith(t));
    barOf('2.1.3').click(); await sleep(50);
    const pos = ts => ts.map(t => `${t.dataset.li}@${t.style.left},${t.style.top}`).join(), c0 = pos(tags());
    ok(c0 && tags().every(t => $(`#grid path.e[data-li="${t.dataset.li}"]`).classList.contains('cl')), 'with tags off, selecting a task shows tags on its chain\'s links only');
    await viewItem('#tags');
    ok(tagsOn() && pos($$('#grid .tp.lk:not(.hid)')) === c0, 'turning link tags on keeps the chain\'s tags where they were');
    ok($$('#grid path.e.hid').length > 0 && $$('#grid path.e.hid.cl').length === 0 && $$('#grid .lk.hid').length > 0, 'selecting a task hides links off its chain, with their tags');
    ok(lk('2.1.1 → 2.1.3').classList.contains('cl1') && lk('3.2.2 → M6').classList.contains('cl') && !lk('3.2.2 → M6').classList.contains('cl1'), 'its direct links are boldest; a link five steps down its chain is bold');
    ok(lk('1.1.2 → 1.1.3').classList.contains('hid') && lk('3.1.3 → 3.2.2').classList.contains('hid') && $('#grid svg.edges').lastElementChild.classList.contains('cl1'), 'links next to the chain but not on it are hidden; direct links draw on top');
    ok($$('#grid .lr .chip.dir.fup').length > 0 && $$('#grid .lr .chip.dir.fdn').length > 0 && $('#grid').classList.contains('sfo'), 'chain rows are marked upstream or downstream');
    barOf('2.1.3').click(); await sleep(50);
    ok(!$('#grid .hid, #grid .cl, #grid .chip.dir') && !$('#grid').classList.contains('sfo'), 'clearing the selection brings the full map back')}
  {const shown = () => new Set($$('#grid .labels [data-id]').map(e => e.dataset.id)), n0 = tags().length, l0 = $$('#grid path.e').length;
    ok(n0 > 0, 'with tags on, the whole map shows link tags');
    await viewItem('#col');
    const s = shown();
    ok(tags().length > 0 && tags().length < n0 && tags().every(t => s.has(t.dataset.from) && s.has(t.dataset.lk)), 'collapsed features keep only the tags of links whose ends are both on screen');
    ok($$('#grid path.e').length > 0 && $$('#grid path.e').length < l0, 'links into collapsed features still draw to the collapsed row');
    await viewItem('#exp');
    ok(tags().length === n0, 'expanding brings every tag back');
    await viewItem('#tags');
    ok(!tagsOn() && !tags().length, 'Link tags turns them off again')}
  {const es = () => $$('#grid path.e'), n0 = es().length, g0 = $$('#grid line.g').length;
    await viewItem('#lines');
    ok(!es().length && !$('#grid .tp.lk') && !$('#grid .lnh'), 'Dependency lines off hides every line, tag and nudge band');
    ok($$('#grid line.g').length === g0 && g0 > 0 && $$('#grid .rgl').length > 0, 'milestone, external and release gate lines stay');
    barOf('2.1.3').click(); await sleep(50);
    ok(es().length > 0 && es().length < n0 && es().every(p => p.classList.contains('cl')) && !$('#grid path.e.hid'), 'selecting a task draws only its chain\'s lines');
    barOf('2.1.3').click(); await sleep(50);
    ok(!es().length, 'clearing the selection hides them again');
    $('#grid .rmk.planned').click(); await sleep(50);
    ok(es().length > 0 && !$('#grid path.e.hid'), 'selecting a release draws the lines between the work it needs');
    $('#grid .rmk.planned').click(); await sleep(50);
    await viewItem('#lines');
    ok(es().length === n0, 'Dependency lines on brings every line back')}
  {const h0 = parseFloat($('#grid .b').style.height);
    $('#zm-in').click(); await sleep(60);
    ok(parseFloat($('#grid .b').style.height) > h0 && $('#grid').style.getPropertyValue('--z') === '1.1', 'zoom in redraws the map larger');
    $('#zm-0').click(); await sleep(60);
    ok(parseFloat($('#grid .b').style.height) === h0, 'reset zoom draws it at 100% again')}

  // sizes: the Work breakdown column, steps (#53), the timeline
  {const edge = () => $('#grid .corner .lbw'), lw = () => parseFloat($('#grid .corner').style.width);
    const w0 = lw(), dragTo = async x => {at(edge(), 'pointerdown', w0, 5); at(edge(), 'pointermove', x, 5); await sleep(40); at(w, 'pointerup', x, 5); await sleep(30)};
    const dblPress = async () => {for (let i = 0; i < 2; i++) {at(edge(), 'pointerdown', 0, 5); at(w, 'pointerup', 0, 5)} await sleep(30)};
    await dragTo(w0 + 100);
    ok(lw() === w0 + 100 && $('#grid .labels').style.width === (w0 + 100) + 'px' && w.localStorage.getItem('planner.lbw') === String(w0 + 100), 'dragging the Work breakdown edge widens the column and remembers it');
    edge().focus(); edge().dispatchEvent(new w.KeyboardEvent('keydown', {key: 'ArrowLeft', bubbles: true})); await sleep(30);
    ok(lw() === w0 + 90 && d.activeElement === edge(), 'Left arrow on the focused edge narrows the column and keeps focus');
    await dblPress();
    ok(lw() === w0 && !w.localStorage.getItem('planner.lbw'), 'double-clicking the edge resets the default width');
    await dragTo(0);
    ok(lw() === 120 && $('#grid').classList.contains('lbn'), 'the column stops at 120px and hides owners and release pills when narrow');
    await dblPress()}
  {const sh = (x, s) => ({shiftKey: !!s}), edge = i => $$('#grid .stw')[i], ws = () => $$('#grid .ch').map(c => parseFloat(c.style.width));
    const dragEdge = async (i, dx, s) => {at(edge(i), 'pointerdown', 500, 5, sh(0, s)); at(edge(i), 'pointermove', 500 + dx, 5, sh(0, s)); await sleep(40); at(w, 'pointerup', 500 + dx, 5, sh(0, s)); await sleep(30)};
    const dbl = async (i, s) => {for (let k = 0; k < 2; k++) {at(edge(i), 'pointerdown', 0, 5, sh(0, s)); at(w, 'pointerup', 0, 5, sh(0, s))} await sleep(30)};
    const c0 = ws()[0], n = ws().length, box = b => [parseFloat(b.style.left), parseFloat(b.style.width)], b0 = $$('#grid .b').map(b => [b.dataset.id, ...box(b)]);
    await dragEdge(1, 60);
    ok(ws()[1] === c0 + 60 && ws().every((x, i) => i === 1 || x === c0) && $$('#grid .chart .colln').length === n + 1 && parseFloat($$('#grid .chart .colln')[2].style.left) === 2 * c0 + 60, 'dragging one step edge widens only that step, and the column lines follow');
    ok(b0.some(([, l]) => l > 2 * c0) && b0.every(([id, l, bw]) => {const [l2, w2] = box($(`#grid .b[data-id="${id}"]`)), c = Math.floor(l / c0); return c < 1 ? l2 === l && w2 === bw : c === 1 ? l2 === l && w2 === bw + 60 : l2 === l + 60 && w2 === bw}), 'its bars stretch with it and later steps\' bars shift over');
    ok(!$('#grid .ghost') && !$('#grid').classList.contains('dragging') && !w.localStorage.getItem('planner.stepw') && edge(1).getAttribute('aria-valuenow') === String(c0 + 60), 'the press starts no other drag, and the width is not a browser preference');
    $('#undo').click(); await sleep(40);
    ok(ws()[1] === c0, 'one undo puts the step back');
    await dragEdge(1, 60);
    await sleep(1300); const sw = (await mplan()).data.stepW;
    ok(sw && sw['2'] === c0 + 60 && Object.keys(sw).length === 1, 'the step\'s width is saved with the plan, by step number');
    await dragEdge(0, 20, true);
    ok(ws()[0] === c0 + 20 && ws()[1] === c0 + 60 && ws()[2] === c0 + 20 && w.localStorage.getItem('planner.stepw') === String(c0 + 20), 'Shift+drag resizes every step without its own width and remembers it in this browser');
    edge(2).focus(); edge(2).dispatchEvent(new w.KeyboardEvent('keydown', {key: 'ArrowLeft', bubbles: true})); await sleep(30);
    ok(ws()[2] === c0 + 10 && ws()[3] === c0 + 20 && d.activeElement === edge(2) && edge(2).getAttribute('aria-valuenow') === String(c0 + 10), 'Left arrow on a focused step edge narrows just that step and keeps focus');
    await dbl(2);
    ok(ws()[2] === c0 + 20 && ws()[1] === c0 + 60, 'double-clicking a step edge resets that step to the default width');
    await dbl(0, true);
    ok(ws()[0] === c0 && ws()[1] === c0 + 60 && !w.localStorage.getItem('planner.stepw'), 'Shift+double-click resets the default width');
    await dragEdge(3, -1000); await dragEdge(4, 2000);
    ok(ws()[3] === 60 && ws()[4] === c0 + 2000, 'a step stops at 60px and has no maximum');
    for (let i = 0; i < 5; i++) $('#undo').click(); await sleep(60);
    ok(ws().every(x => x === c0), 'undo puts every step back')}
  {const y = (el, type, yy) => at(el, type, 300, yy);
    ok([...$('#grid .hdr').children].map(c => c.className).join() === 'hst,tl,hrl', 'the map header shows the step row, then the timeline, then the Releases row');
    $('#grid [data-tl=toggle]').click(); await sleep(40);
    const edge = () => $('#grid .tlrz'), tb = () => $('#grid .tl .tlb'), h0 = +edge().getAttribute('aria-valuenow'), m0 = tb().style.maxHeight;
    ok(edge().getAttribute('role') === 'separator' && edge().getAttribute('aria-orientation') === 'horizontal' && m0 && !tb().style.height, 'the open timeline has a resize edge and its automatic height');
    y(edge(), 'pointerdown', 400); y(edge(), 'pointermove', 340); await sleep(40); y(w, 'pointerup', 340); await sleep(30);
    ok(tb().style.height === (h0 - 60) + 'px' && w.localStorage.getItem('planner.tlh') === String(h0 - 60) && !$('#grid .ghost') && !$('#board').classList.contains('panning'), 'dragging the timeline edge up makes it shorter, remembers the height and starts no other drag');
    edge().focus(); edge().dispatchEvent(new w.KeyboardEvent('keydown', {key: 'ArrowDown', bubbles: true})); await sleep(30);
    ok(tb().style.height === (h0 - 50) + 'px' && d.activeElement === edge(), 'Down arrow on the focused edge makes the timeline taller and keeps focus');
    for (let i = 0; i < 2; i++) {y(edge(), 'pointerdown', 0); y(w, 'pointerup', 0)} await sleep(30);
    ok(tb().style.maxHeight === m0 && !tb().style.height && !w.localStorage.getItem('planner.tlh'), 'double-clicking the timeline edge resets the automatic height');
    $('#grid [data-tl=toggle]').click(); await sleep(40)}
  {w.localStorage.setItem('planner.lbw', '400'); $('#app-set').click(); await sleep(300);
    $('#ap-lay').click(); await sleep(60);
    const lw = parseFloat($('#grid .corner').style.width); $('#ap-x').click(); await sleep(200);
    ok(!w.localStorage.getItem('planner.lbw') && $('#zm-0').textContent === '100%' && lw !== 400, 'Settings > Reset sizes and zoom resets the live sizes too')}

  // draw links: drag from an edge handle onto another item; the two edges give the type
  {const edgeAt = (b, side) => [parseFloat(b.style.left) + (side === 'S' ? 4 : parseFloat(b.style.width) - 4), parseFloat(b.style.top) + parseFloat(b.style.height) / 2];
    const startLink = (from, side) => {at(barOf(from), 'pointerover', 0, 0); const h = $(`#grid .lkh[data-side=${side}]`); at(h, 'pointerdown', parseFloat(h.style.left), parseFloat(h.style.top)); return h};
    const drawLink = (from, fs, to, ts) => {const h = startLink(from, fs), [x, y] = edgeAt(barOf(to), ts); at(h, 'pointermove', x, y); const lab = $('#grid .lkt')?.textContent || ''; at(h, 'pointerup', x, y); return lab};
    const deps = async id => (await sleep(1200), (await mplan()).data.items.find(i => i.id === id).deps);
    at(barOf('2.1.1'), 'pointerover', 0, 0);
    ok($$('#grid .lkh').length === 2, 'hovering a bar shows a link handle on each edge');
    const pred = barOf('2.1.1').dataset.id, succ = barOf('3.1.1').dataset.id;
    for (const [fs, ts] of [['F', 'S'], ['S', 'F']]) {
      const lab = drawLink('2.1.1', fs, '3.1.1', ts); await sleep(40);
      ok(lab.startsWith(fs + ts) && (await deps(succ)).some(l => l.id === pred && l.type === fs + ts) && $('#grid .b.on')?.dataset.id === succ, `dragging ${fs === 'S' ? 'start' : 'end'} to ${ts === 'S' ? 'start' : 'end'} draws a ${fs + ts} link and selects the successor`);
      $('#undo').click(); await sleep(40);
      ok(!(await deps(succ)).some(l => l.id === pred), `undo removes the drawn ${fs + ts} link`);
    }
    barOf('3.1.1').click(); await sleep(30);
        // The toast renders after the drop (React), so it's read after a pause.
    {const lab = drawLink('1.1.2', 'F', '1.1.1', 'S'); await sleep(30); ok(lab === 'Would make a loop' && $('#toast').textContent.includes('loop'), 'a link that would loop is refused')}
    ok(drawLink('1.1.1', 'F', '1.1.2', 'S') === 'Already linked', 'a duplicate link is refused');
    {const h = startLink('2.1.1', 'F'), [x, y] = edgeAt(barOf('3.1.1'), 'S'); at(h, 'pointermove', x, y);
      d.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); at(h, 'pointerup', x, y); await sleep(30);
      ok(!$('#grid .lkd') && !$('#grid .b.on'), 'Esc cancels drawing a link')}
    {const b = barOf('2.1.4'), l0 = b.style.left, x = parseFloat(b.style.left) + parseFloat(b.style.width) / 2, y = parseFloat(b.style.top) + 5, cw = parseFloat($('#grid .ch').style.width);
      at(b, 'pointerdown', x, y); at(b, 'pointermove', x + cw, y); at(b, 'pointerup', x + cw, y); await sleep(40);
      ok(barOf('2.1.4').style.left !== l0 && $('#toast').textContent.includes('pinned to step'), 'dragging the middle of a bar moves it');
      $('#undo').click(); await sleep(40)}}

  // sideways scrolling (#51), pan, Space-pan, wheel. jsdom has no layout, so the map is made wider than its box.
  const sx = () => -parseFloat($('#grid').style.transform.replace('translateX(', '')) || 0;
  ok(['#board', '#gridv', '#ganttv'].every(s => {const c = w.getComputedStyle($(s)); return !/auto|scroll|hidden/.test(c.overflow + c.overflowY)}), 'map, grid and Gantt have no vertical scroll box of their own');
  // A drag's end redraws #grid as a new element (React remounts it), so the width is faked for any #grid.
  const ow = Object.getOwnPropertyDescriptor(w.HTMLElement.prototype, 'offsetWidth');
  Object.defineProperty(w.HTMLElement.prototype, 'offsetWidth', {configurable: true, get() {return this.id === 'grid' ? 3000 : ow.get.call(this)}});
  {const bd = $('#board'), bg = () => $('#grid .rbg'), bar = $('#board .hsb');
    $('#grid .b').click(); await sleep(30); w.scrolls.length = 0;
    bar.scrollLeft = 100; bar.dispatchEvent(new w.Event('scroll'));
    ok(!bar.hidden && sx() === 100 && ['.labels', '.corner'].every(s => $('#grid ' + s).style.transform === 'translateX(100px)'), 'the scrollbar under a wide map slides it sideways, with the Work breakdown column pinned');
    at(bg(), 'pointerdown', 300, 200); at(bg(), 'pointermove', 260, 170); at(bd, 'pointerup', 260, 170); bg().click(); await sleep(30);
    ok(sx() === 140 && bar.scrollLeft === 140 && w.scrolls.at(-1)?.[1] === 30 && $('#grid .b.on'), 'dragging empty map space pans the map sideways and the page up and down, and keeps the selection');
    at(bg(), 'pointerdown', 300, 200); at(bg(), 'pointerup', 300, 200); bg().click(); await sleep(30);
    ok(sx() === 140 && !$('#grid .b.on'), 'a click on empty map space without dragging clears the selection');
    const b = barOf('2.1.4'), l0 = b.style.left;
    d.body.dispatchEvent(new w.KeyboardEvent('keydown', {code: 'Space', key: ' ', bubbles: true}));
    at(b, 'pointerdown', 300, 200); at(b, 'pointermove', 200, 200); at(bd, 'pointerup', 200, 200); await sleep(30);
    d.body.dispatchEvent(new w.KeyboardEvent('keyup', {code: 'Space', key: ' ', bubbles: true}));
    ok(sx() === 240 && barOf('2.1.4').style.left === l0 && !$('#grid .ghost'), 'holding Space and dragging a bar pans instead of moving it');
    const wheel = o => {const e = new w.WheelEvent('wheel', {bubbles: true, cancelable: true, ...o}); bg().dispatchEvent(e); return e};
    ok(wheel({deltaX: 60}).defaultPrevented && sx() === 300, 'a sideways trackpad swipe slides the map, not the page');
    ok(wheel({deltaY: 50, shiftKey: true}).defaultPrevented && sx() === 350, 'Shift+wheel slides the map sideways');
    ok(!wheel({deltaY: 50}).defaultPrevented && sx() === 350, 'a plain wheel is left to scroll the page');
    wheel({deltaX: 60, ctrlKey: true}); await sleep(30);
    ok(sx() === 350, 'Ctrl+wheel zooms and does not slide the map');
    $('#grid .b').click(); await sleep(30); const sx0 = sx(); $('#grid .b').click(); await sleep(30);
    ok(sx0 === 350 && sx() === 350, 'redrawing the map keeps its sideways place');
    await viewItem('#tags');
    w.revealed.length = 0; const tg = $$('#grid .tp.lk').find(t => $(`#grid .b[data-id="${t.dataset.lk}"]`)), tid = tg.dataset.lk; tg.click(); await sleep(60);
    ok(w.revealed.some(e => e.matches(`#grid .b[data-id="${tid}"]`)), 'a link tag scrolls the page to the bar it points at');
    $(`#grid .b[data-id="${tid}"]`).click(); await sleep(30); await viewItem('#tags');}
  // nudge lines (#36): drag a piece of a line across; it stops at its limits, is saved, and double-click or Reset line positions put it back
  {const pathOf = t => $$('#grid path.e').find(p => p.querySelector('title')?.textContent.startsWith(t + ':'));
    const lblOf = h => $(`#grid path.e[data-li="${h.dataset.li}"] title`).textContent.split(':')[0];
    const hitOf = (t, k) => $(`#grid .lnh[data-li="${pathOf(t).dataset.li}"][data-k=${k}]`), num = (t, k, a) => +hitOf(t, k).getAttribute(a);
    const toTask = h => {const t = lblOf(h).split(' → ')[1]; return $(`#grid path.e[data-li="${h.dataset.li}"]`).classList.contains('FS') && barOf(t) ? t : null};
    const click = el => el.dispatchEvent(new w.MouseEvent('click', {bubbles: true}));
    const drag = (el, dx, dy) => {at(el, 'pointerdown', 100, 100); at(el, 'pointermove', 100 + dx, 100 + dy); at(el, 'pointerup', 100 + dx, 100 + dy); click(el)};
    const dbl = el => {for (let i = 0; i < 2; i++) {at(el, 'pointerdown', 100, 100); at(el, 'pointerup', 100, 100); click(el)}};
    const sl = sx(); w.scrolls.length = 0;
    const hx = $$('#grid .lnhs .lnh[data-k=x]').find(toTask), L = lblOf(hx), T = toTask(hx), d0 = pathOf(L).getAttribute('d'), x0 = num(L, 'x', 'x1');
    drag(hx, -8, 0); await sleep(40);
    const x1 = num(L, 'x', 'x1'), d1 = pathOf(L).getAttribute('d');
    ok(x1 < x0 && d1 !== d0 && sl > 0 && sx() === sl && !w.scrolls.length && !$('#grid .b.on') && !$('#grid .ghost'), 'dragging a line\'s channel moves it left, without panning, moving a bar or selecting');
    drag(hitOf(L, 'x'), 400, 0); await sleep(40);
    ok(num(L, 'x', 'x1') <= parseFloat(barOf(T).style.left) - 9, 'a channel stops before the bar it enters');
    $('#undo').click(); await sleep(40);
    ok(num(L, 'x', 'x1') === x1 && pathOf(L).getAttribute('d') === d1, 'one undo reverts one drag');
    const b = barOf(T), top = parseFloat(b.style.top), hgt = parseFloat(b.style.height);
    drag(hitOf(L, 'e'), 0, 100); await sleep(40);
    ok(num(L, 'e', 'y1') > top + hgt / 2 && num(L, 'e', 'y1') < top + hgt, 'the end of a line moves down but stays on its bar');
    const d2 = pathOf(L).getAttribute('d'); await sleep(1300);
    const nz = (await mplan()).data.items.flatMap(i => i.deps).filter(l => l.nudge);
    ok(nz.length === 1 && nz[0].nudge.x < 0 && nz[0].nudge.e > 0 && $('#save').textContent.startsWith('Saved'), 'the nudges are saved with the plan when the drag ends');
    dbl(hitOf(L, 'x')); await sleep(40);
    ok(num(L, 'x', 'x1') === x0 && pathOf(L).getAttribute('d') !== d0 && pathOf(L).getAttribute('d') !== d2, 'double-clicking a moved piece puts only that piece back');
    click(barOf(T)); await sleep(40);
    ok($$('#grid .lnh').length > 0 && $$('#grid .lnh').every(h => !$(`#grid path.e[data-li="${h.dataset.li}"]`).classList.contains('hid')), 'with an item selected, only lines on its chain can be grabbed');
    click(barOf(T)); await sleep(40);
    await viewItem('#unnudge');
    ok(pathOf(L).getAttribute('d') === d0 && $('#toast').textContent.includes('automatic routing'), 'View > Reset line positions puts every line back')}
  Object.defineProperty(w.HTMLElement.prototype, 'offsetWidth', ow);
  // reorder rows: drag a Work breakdown row up or down (no layout in jsdom: row i spans y = i*42 to (i+1)*42)
  {const rows = () => $$('#grid .labels > .lr'), row = c => rows().find(r => r.querySelector('.cd')?.textContent === c), yOf = c => rows().indexOf(row(c)) * 42;
    const name = c => row(c).querySelector('.nm').textContent, n1 = name('1.1.1'), n2 = name('1.1.2'), sel = () => $('#grid .lr.on');
    const dragRow = (c, y, esc) => {const r = row(c); at(r, 'pointerdown', 20, yOf(c) + 21); at(r, 'pointermove', 20, y); const hint = $('#grid .rdl')?.textContent || '';
      if (esc) d.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); at(r.isConnected ? r : row(c), 'pointerup', 20, y); row(c).click(); return hint};
    let hint = dragRow('1.1.1', yOf('1.1.2') + 40); await sleep(40);
    ok(hint === 'Move to after 1.1.2' && name('1.1.1') === n2 && name('1.1.2') === n1 && !$('#grid .rdl') && !sel(), 'dragging a task row below the next one swaps their outline numbers without selecting it');
    $('#undo').click(); await sleep(40);
    ok(name('1.1.1') === n1 && name('1.1.2') === n2, 'one undo puts the dragged row back');
    hint = dragRow('1.1.1', yOf('1.2.1') + 40); await sleep(40);
    ok(hint === 'Move to after 1.2.1' && name('1.2.2') === n1 && name('1.1.1') === n2, 'a task row dropped among another feature\'s tasks moves into that feature');
    $('#undo').click(); await sleep(40);
    hint = dragRow('1.1.1', yOf('1') + 10); await sleep(40);
    ok(hint.startsWith('Not here') && name('1.1.1') === n1, 'a task row dropped at objective level is refused');
    hint = dragRow('1.1.1', yOf('1.1.2') + 40, true); await sleep(40);
    ok(name('1.1.1') === n1 && !$('#grid .rdl') && !sel(), 'Esc cancels a row drag');
    row('1.1.2').click(); await sleep(30);
    ok(sel()?.querySelector('.cd').textContent === '1.1.2', 'a plain click on a row selects it');
    row('1.1.2').click(); await sleep(30)}
  // drag a task bar up or down on the map (#48): row i's middle is y = i*42 + 21
  {const rows = () => $$('#grid .labels > .lr'), row = c => rows().find(r => r.querySelector('.cd')?.textContent === c);
    const name = c => row(c).querySelector('.nm').textContent, n1 = name('1.1.1'), n2 = name('1.1.2'), id = barOf('1.1.1').dataset.id;
    const bar = () => $(`#grid .b[data-id="${id}"]`), left0 = bar().style.left, cw = parseFloat($('#grid .ch').style.width), lines = () => $$('#grid .rdl:not([hidden])');
    const dragEl = (el, dx, dy, cancel) => {const x = parseFloat(el.style.left) + 6, y = parseFloat(el.style.top) + 5; at(el, 'pointerdown', x, y); at(el, 'pointermove', x + dx, y + dy);
      const r = {hint: $('#grid .labels .rdl:not([hidden])')?.textContent || '', step: $('#grid .ghost')?.textContent || '', lines: lines().length};
      if (cancel) d.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); at(w, 'pointerup', x + dx, y + dy); return r};
    let r = dragEl(bar(), 0, 52); await sleep(40);
    ok(r.hint === 'Move to after 1.1.2' && r.lines === 2 && name('1.1.2') === n1 && name('1.1.1') === n2 && bar().querySelector('.cd').textContent === '1.1.2' && bar().style.left === left0 && !$('#grid .rdl') && !$('#grid .b.on'), 'dragging a task bar down past the next task swaps their outline numbers and keeps its step');
    $('#undo').click(); await sleep(40);
    ok(name('1.1.1') === n1 && bar().querySelector('.cd').textContent === '1.1.1', 'one undo puts it back');
    r = dragEl(bar(), cw, 18); await sleep(40);
    ok(r.step.startsWith('Move to step') && !r.lines && name('1.1.1') === n1 && bar().style.left !== left0, 'a mostly sideways drag moves only the step');
    $('#undo').click(); await sleep(40);
    r = dragEl(bar(), cw, 52); await sleep(40);
    ok(/^Move to step \d+ · after 1\.1\.2$/.test(r.hint) && name('1.1.2') === n1 && bar().style.left !== left0, 'a diagonal drag changes both step and row, and the hint says both');
    $('#undo').click(); await sleep(40);
    ok(name('1.1.1') === n1 && bar().style.left === left0, 'one undo restores both');
    r = dragEl(bar(), cw, -(rows().indexOf(row('1.1.1')) - rows().indexOf(row('1'))) * 42); await sleep(40);
    ok(/^Move to step \d+ · Not here: tasks go inside a feature/.test(r.hint) && r.lines === 1 && name('1.1.1') === n1 && bar().style.left !== left0, 'a row spot that is not allowed is refused (no drop line across the chart), without losing the step change');
    $('#undo').click(); await sleep(40);
    r = dragEl(bar(), cw, 52, true); await sleep(40);
    ok(name('1.1.1') === n1 && bar().style.left === left0 && !$('#grid .ghost') && !$('#grid .rdl') && !$('#grid .b.on'), 'Esc cancels the whole drag');
    const mk = c => $(`#grid .mk[data-id="${row(c).dataset.id}"]`), m1 = name('M1'), m2 = name('M2');
    r = dragEl(mk('M1'), 0, (rows().indexOf(row('M2')) - rows().indexOf(row('M1'))) * 42 + 10); await sleep(40);
    ok(r.hint === 'Move to after M2' && name('M1') === m2 && name('M2') === m1, 'a milestone drags up or down among its siblings');
    $('#undo').click(); await sleep(40)}
  {const pe = $('#dr + .drh'), drw = () => d.documentElement.style.getPropertyValue('--drw'), saved = () => w.localStorage.getItem('planner.drw');
    pe.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'ArrowLeft', bubbles: true})); await sleep(30);
    ok(drw() === '450px' && saved() === '450' && pe.getAttribute('aria-valuenow') === '450', 'Left arrow on the editor edge widens it and remembers the width');
    for (let i = 0; i < 2; i++) {at(pe, 'pointerdown', 0, 5); at(w, 'pointerup', 0, 5)} await sleep(30);
    ok(drw() === '' && !saved() && pe.getAttribute('aria-valuenow') === '440', 'double-clicking the edge resets the default width')}

  // toolbar: tabs, zoom, full screen, what hides where
  $('#zm-in').click(); await sleep(30);
  ok($('#zm-0').textContent === '110%' && w.localStorage.getItem('planner.mapzoom') === '1.1', 'zoom in shows the level and remembers it');
  $('#zm-0').click(); await sleep(30);
  ok($('#zm-0').textContent === '100%', 'reset zoom returns to 100%');
  {const tb = [...$('.toolbar').children].map(e => e.id), at = id => tb.indexOf(id);
    ok(at('flt-btn') < at('vw-btn') && at('vw-btn') < at('add-btn') && at('add-btn') < at('undo'), 'the toolbar groups what you see (Filter, View) before what you change (Add, Undo)');
    $('.tabs [data-view=gantt]').click(); await sleep(50);
    ok($('.zm>.seg').hidden && !$('#lgd-btn').hidden && !$('#ganttv').hidden && $('#board').hidden && $('#tab-gantt').getAttribute('aria-selected') === 'true' && $('#tab-gantt').tabIndex === 0 && $('#tab-map').tabIndex === -1, 'Gantt shows its panel; map zoom hides off the map; the legend stays');
    $('#tab-gantt').focus(); key('ArrowRight'); await sleep(30);
    ok(!$('#relv').hidden && d.activeElement === $('#tab-rel'), 'arrow keys move along the view tabs and show the view');
    ok($('#flt-btn').hidden && $('#vw-btn').hidden && $('#flt-sep').hidden && $('#rows-sw').hidden, 'Filter, View and Rows are hidden on Releases, where they do not apply');
    $('.tabs [data-view=map]').click(); await sleep(50);
    ok(!$('.zm>.seg').hidden && !$('#flt-btn').hidden && !$('#vw-btn').hidden && !$('#rows-sw').hidden, 'and come back on the map')}
  $('#fs-btn').click(); await sleep(20);
  ok($('#app').classList.contains('fullmap') && $('#fs-btn').getAttribute('aria-pressed') === 'true', 'Full screen hides the sidebar and header');
  $('#fs-btn').click(); await sleep(20);
  ok(!$('#app').classList.contains('fullmap'), 'and the button brings them back');
  $('#lgd-btn').click(); await sleep(30);
  ok($('#lgd') && $('#lgd').dataset.view === 'map' && $('#lgd-on').textContent === 'Dependency map' && $$('#lgd section').length > 5, 'Legend opens for the map view');
  $('#lgd-x').click(); await sleep(30);
  ok(!$('#lgd'), 'and closes from its button');

  // View menu: toggles are per-browser preferences
  $('#vw-btn').click(); await sleep(30);
  ok($('#lines').getAttribute('aria-checked') === 'true' && $('#tags').getAttribute('aria-checked') === 'false' && $('#crit').getAttribute('aria-checked') === 'false', 'View shows lines on, tags and critical path off');
  $('#tags').click(); await sleep(30);
  ok(!$('#vwl') && w.localStorage.getItem('planner.tags') === '1', 'Link tags turns on, is remembered, and closes the menu');
  $('#vw-btn').click(); await sleep(30); $('#lines').click(); await sleep(30); $('#vw-btn').click(); await sleep(30);
  ok($('#tags').getAttribute('aria-disabled') === 'true' && w.localStorage.getItem('planner.lines') === '0', 'with Dependency lines off, Link tags waits for them');
  $('#lines').click(); await sleep(30); $('#vw-btn').click(); await sleep(30); $('#tags').click(); await sleep(30);

  // Rows switch (#73): per viewer and per plan
  $('#rows-sw [data-rows=prio]').click(); await sleep(30);
  ok($('#rows-sw [data-rows=prio]').getAttribute('aria-pressed') === 'true' && w.localStorage.getItem('planner.rows.' + w.localStorage.getItem('planner.last')) === 'prio', 'Rows: Priority is pressed and remembered for this plan');
  $('#vw-btn').click(); await sleep(30);
  ok($('#exp').getAttribute('aria-disabled') === 'true' && $('#col').getAttribute('aria-disabled') === 'true', 'Priority rows have no objectives or features to expand or collapse');
  key('Escape'); await sleep(20); $('#rows-sw [data-rows=tree]').click(); await sleep(30);

  // Add menu, keyboard first
  $('#add-btn').focus(); key('ArrowDown'); await sleep(50);
  ok($('#add') && d.activeElement === $('#add [data-add=obj]'), 'ArrowDown opens the Add menu on its first item');
  // Radix moves focus in a timeout after each key, so the keys are spaced out (smoke.mjs sends them back to back).
  const keys = async (...ks) => {for (const k of ks) {key(k); await sleep(5)}};
  await keys('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown');
  ok(d.activeElement === $('#add [data-add=ext]'), 'arrow keys move through the Add menu');
  await keys('Home', 'ArrowUp');
  ok(d.activeElement === $('#add [data-add=rel]'), 'arrow keys wrap around');
  key('Escape'); await sleep(30);
  ok(!$('#add') && d.activeElement === $('#add-btn'), 'Esc closes the Add menu and returns focus');
  $('#add-btn').click(); await sleep(30);
  ok(/^In 3\.2 Accreditation package$/.test($('#add [data-add=task] .msub').textContent) && /^In 3 Operational readiness$/.test($('#add [data-add=feat] .msub').textContent), 'Add > Feature and Task say where they will go');
  const id = w.localStorage.getItem('planner.last'), plan = () => api('plans/' + encodeURIComponent(id));
  const n0 = (await plan()).data.items.length;
  $('#add [data-add=obj]').click(); await sleep(1500);
  ok(!$('#add') && (await plan()).data.items.length === n0 + 1 && !$('#undo').disabled, 'Add > Objective adds one, autosaves and can be undone');
  $('#undo').click(); await sleep(1500);
  ok((await plan()).data.items.length === n0, 'Undo takes it out again and saves');
  $('#add-btn').click(); await sleep(30); $('#add [data-add=rel]').click(); await sleep(50);
  ok(!$('#relv').hidden && $('#relv .relp h2')?.textContent === 'R4' && $('#rail-rel-n').textContent === '4' && $('#rail-rel-l .rli.on .rln').textContent === 'R4', 'Add > Release opens the new release page, shown in the sidebar');
  $('#undo').click(); await sleep(50);
  ok($('#relv .relp') === null && $$('#relv .rr').length === 3 && $('#rail-rel-n').textContent === '3' && $('#rail-rel-l .rli.on').dataset.rp === '', 'undoing it returns to the release list');
  $('#relv .rr').click(); await sleep(50);
  ok($('#relv .relp h2')?.textContent === 'R0 Foundations' && $$('#relv .relp-t tbody tr').length > 0, 'clicking a release opens its page with its tasks');
  $$('#rail-rel-l [data-rp]')[2].click(); await sleep(30);
  ok($('#relv .relp h2')?.textContent === 'R1 Ingest MVP' && $('#rail-rel-l .on')?.dataset.rp === $$('#rail-rel-l [data-rp]')[2].dataset.rp && !$('#relv').hidden, 'a release in the sidebar opens its page');
  $('#relv [data-act=rel-map]').click(); await sleep(50);
  ok(!$('#board').hidden && $('#tab-map').getAttribute('aria-selected') === 'true', 'Show on map goes to the map with the release selected');
  $('#relv [data-act=rel-back]')?.click();
  $('[data-view=rel]').click(); await sleep(30);
  ok($('#flt-btn').hidden && $('#vw-btn').hidden && $('#flt-sep').hidden, 'Filter and View are hidden on Releases, where they do not apply');
  $('[data-view=map]').click(); await sleep(30);
  ok(!$('#flt-btn').hidden && !$('#vw-btn').hidden, 'and come back on the map');

  // grid and gantt (smoke.mjs 433-442, 458-464, 628-631)
  $('[data-view=grid]').click(); await sleep(50);
  ok($$('#gridv tbody tr').length > 20, 'grid view renders rows');
  {const tab = (o = {}) => {const e = new w.KeyboardEvent('keydown', {key: 'Tab', bubbles: true, cancelable: true, ...o}); $('#gridv').dispatchEvent(e); return e.defaultPrevented};
    $$('#gridv td[data-k]').at(-1).click(); await sleep(20); const outEnd = !tab(); await sleep(20); const backEnd = tab({shiftKey: true}); await sleep(20);
    $$('#gridv td[data-k]')[0].click(); await sleep(20); const outStart = !tab({shiftKey: true}); await sleep(20); const on = tab(); await sleep(20);
    ok(outEnd && backEnd && outStart && on, 'Tab past the last grid cell, or Shift+Tab before the first, leaves the Grid; inside it moves between cells');
    $('#gridv').dispatchEvent(new w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); await sleep(20)}
  {const cell = (c, k) => $$(`#gridv td[data-k=${k}]`).find(t => t.parentNode.querySelector('.gcd')?.textContent === c);
    const typeIn = async (td, v) => {td.dispatchEvent(new w.MouseEvent('dblclick', {bubbles: true})); await sleep(20); const inp = td.querySelector('input'); Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(inp, v); inp.dispatchEvent(new w.Event('input', {bubbles: true})); await sleep(10); inp.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'Enter', bubbles: true})); await sleep(50)};
    ok(cell('1.1.3', 'deps').textContent === '1.1.2 FF', 'grid dependencies show the ID and link type');
    await typeIn(cell('1.1.2', 'key'), 'UDM-1031');
    ok(cell('1.1.2', 'key').textContent === 'UDM-1031' && $('#gridv td.sel')?.dataset.k === 'key' && $('#gridv td.sel') === cell('1.1.3', 'key'), 'a ticket key typed in the grid saves, and Enter moves down a row');
    await typeIn(cell('1.1.3', 'deps'), 'udm-1031 ss');
    ok(cell('1.1.3', 'deps').textContent === '1.1.2 SS', 'typing a key and link type in the grid links to it');
    const nm = cell('1.1.3', 'name'); nm.dispatchEvent(new w.MouseEvent('dblclick', {bubbles: true})); await sleep(20);
    const inp = nm.querySelector('input'); Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(inp, 'Changed'); inp.dispatchEvent(new w.Event('input', {bubbles: true})); await sleep(10);
    inp.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); await sleep(30);
    ok(!cell('1.1.3', 'name').textContent.includes('Changed') && !$('#gridv td.editing'), 'Esc leaves a cell editor without saving');
    for (let i = 0; i < 2; i++) $('#undo').click(); await sleep(50);
    ok(cell('1.1.2', 'key') && cell('1.1.3', 'deps').textContent === '1.1.2 FF', 'undo takes the grid edits back one at a time')}
  {const codes = sel => $$(sel).map(r => r.querySelector('.cd, .gcd')?.textContent);
    const g = codes('#gridv tbody tr');
    ok(g.indexOf('X5') > g.indexOf('1.2.3') && g.indexOf('X5') < g.indexOf('1.3'), 'the grid shows an external under its feature');
    $('#gridv [data-tog]:not(.nmc)').click(); await sleep(30);
    ok($$('#gridv tbody tr').length < g.length, 'a caret collapses an objective in the grid');
    $('#gridv [data-tog]:not(.nmc)').click(); await sleep(30);
    $('#gridv td.rn[data-open]').click(); await sleep(30);
    ok(!$('#gridv').hidden, 'a row number opens the row (the grid stays)');
    $('[data-view=gantt]').click(); await sleep(50);
    ok($('#ganttv').innerHTML.length > 1000 && $$('#ganttv .tll').length > 20 && $('#ganttv .tk[data-tdrag]') && $('#ganttv .tsum') && $('#ganttv .tmk'), 'gantt view renders rows, bars, summaries and markers');
    const t = codes('#ganttv .tll');
    ok(t.indexOf('X5') > t.indexOf('1.2.3') && t.indexOf('X5') < t.indexOf('1.3'), 'the Gantt shows it under the same feature');
    $('#ganttv [data-tl=z-months]').click(); await sleep(30);
    ok($('#ganttv [data-tl=z-months]').getAttribute('aria-pressed') === 'true' && $$('#ganttv .tlu.up').length > 0, 'the Gantt timescale switches to months');
    $('#ganttv [data-tl=z-weeks]').click(); await sleep(30)}
  $('[data-view=map]').click(); await sleep(30);

  // plan title and the plan list
  // React tracks input values, so a test sets one through the prototype's setter for React to see the change.
  const setv = (el, v) => {Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new w.Event('input', {bubbles: true}))};
  {const t = $('#ttl'); t.focus(); setv(t, 'Renamed sample'); await sleep(1500);
    ok((await plan()).data.title === 'Renamed sample' && $('#plans .rli.on .rln').textContent === 'Renamed sample' && $('#save').textContent.startsWith('Saved'), 'typing the plan name saves it and renames it in the list');
    $('#undo').click(); await sleep(1500);
    ok((await plan()).data.title === 'Sample plan', 'one Undo takes back the whole visit to the field')}
  {const q = $('#plan-q');
    setv(q, 'zzz'); await sleep(30);
    ok($('#plans .pe')?.textContent === 'No plans match.', 'plan search says when nothing matches');
    setv(q, ''); await sleep(30);
    ok($$('#plans [data-plan]').length === 2, 'clearing it lists every plan')}
  ok($('#plans .rli.on[data-plan] .pdot + .rln') && $('#rail-rel-l .rli[data-rp=""] .rln').textContent === 'All releases' && $$('#rail-rel-l .rli .rail-rel-d + .rln + .rlt').length === $$('#rail-rel-l .rli').length - 1, 'plans and releases in the sidebar share one row anatomy: dot, name, trailing note');
  $('#more-btn').click(); await sleep(30); $('#more [data-m=dup]').click(); await sleep(1200);
  ok($$('#plans [data-plan]').length === 3 && /^Copy of /.test($('#plans .rli.on .rln').textContent) && /Copied/.test($('#toast').textContent), 'More > Duplicate plan opens the copy');
  $('#more-btn').click(); await sleep(30); $('#more [data-m=arch]').click(); await sleep(1200);
  ok($$('#plans [data-plan]').length === 2 && /archived/.test($('#toast').textContent), 'More > Archive plan takes it off the list');
  $('#show-arch').click(); await sleep(400);
  ok($('#plans-h').textContent === 'Archived plans' && $$('#plans [data-unarch]').length === 1 && $('#show-arch').getAttribute('aria-pressed') === 'true', 'the archive button lists archived plans with Restore');
  $('#plans [data-unarch]').click(); await sleep(400);
  ok(!$('#plans [data-unarch]') && /restored/.test($('#toast').textContent), 'Restore puts it back');
  $('#show-arch').click(); await sleep(50);
  ok($$('#plans [data-plan]').length === 3, 'and Back to plans lists it again');
  $(`#plans [data-plan="${id}"]`).click(); await sleep(600);
  ok($('#plans .rli.on').dataset.plan === id && w.localStorage.getItem('planner.last') === id, 'clicking a plan opens it and remembers it');

  // a save that conflicts with another writer opens the conflict dialog once, holds autosave, and Keep mine saves
  {const url = origin + 'api/plans/' + encodeURIComponent(id);
    await sleep(1200); const sv = await (await fetch(url)).json();
    await fetch(url, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({data: {...sv.data, title: sv.data.title + ' (theirs)'}, base_rev: sv.rev})});
    let puts = 0; const f0 = w.fetch; w.fetch = (u, o) => {if (o && o.method === 'PUT' && String(u).includes('api/plans/')) puts++; return f0(u, o)};
    const t = $('#ttl'); t.focus(); setv(t, 'Conflict edit'); await sleep(1500);
    ok($('#cfd') && puts === 1 && /saved this plan/.test($('#cft').textContent), `a save over someone else's change opens the conflict dialog (${puts} PUT)`);
    $('#undo').click(); await sleep(2500);
    ok(puts === 1 && $('#cfd'), `autosave holds while the conflict dialog is open (${puts} PUT)`);
    $('#cf-keep').click(); await sleep(600);
    const after = await (await fetch(url)).json();
    ok(!$('#cfd') && puts === 2 && after.rev === sv.rev + 2, `Keep mine saves over it and closes the dialog (${puts} PUT, rev ${sv.rev}→${after.rev})`);
    w.fetch = f0}

  // Account menu: name and theme are per browser, outside the plan
  const thm = () => [d.documentElement.dataset.theme || 'system', $('#acct [aria-pressed=true]')?.dataset.thm, w.localStorage.getItem('planner.theme')].join();
  ok(d.documentElement.dataset.theme === 'dark', 'saved Dark theme is applied on load');
  ok($('#avi').textContent === 'ST' && !$('#acct-btn').classList.contains('nudge'), 'the account button shows the name\'s initials');
  $('#acct-btn').click(); await sleep(30);
  ok($('#acct') && thm() === 'dark,dark,dark' && $('#me').value === 'Smoke test' && $('#conn').textContent.includes('local server'), 'the account menu holds the name, the connection and shows Dark as pressed');
  $('#acct [data-thm=light]').click(); await sleep(20);
  ok(thm() === 'light,light,light', 'Light overrides and is remembered');
  $('#acct [data-thm=system]').click(); await sleep(20);
  ok(thm() === 'system,system,system' && !d.documentElement.hasAttribute('data-theme'), 'System hands control back to the OS setting');
  pclick($('#tal')); await sleep(30);
  ok(!$('#acct'), 'a click outside the account menu closes it');
  ok($('.rail-ft #acct-btn') && $('.rail-ft #app-set') && !$('.appbar #acct-btn') && !$('#set-btn'), 'the account button and Settings sit in the rail footer, not the app bar');
  ok($('#me-n').textContent === 'Smoke test', 'the rail footer shows your name');
  $('#acct-btn').click(); await sleep(30);
  $('#acct-set').click(); await sleep(400);
  ok(!$('#acct') && $('#apd') && $('#ap-me').value === 'Smoke test' && $('#ap-conn').textContent.includes('local server'), 'All settings opens app Settings with your name and the connection');
  {const t0 = $('#ap-tags').checked; $('#ap-tags').click(); await sleep(20);
    $('#vw-btn').click(); await sleep(30);
    ok(w.localStorage.getItem('planner.tags') === (t0 ? '' : '1') && $('#tags').getAttribute('aria-checked') === String(!t0), 'Settings > Show link tags is the same preference as View > Link tags');
    key('Escape'); await sleep(20); $('#ap-tags').click(); await sleep(20)}
  {const pn = k => $('#ap-' + k), tab = k => $('#ap-tab-' + k);
    ok($$('#apd .aps-nav [role=tab]').map(b => b.textContent).join('|') === $$('#apd section[data-apsec]').map(s => s.dataset.aplabel).join('|') && tab('plans').getAttribute('aria-controls') === 'ap-plans' && pn('plans').getAttribute('role') === 'tabpanel', 'the Settings section list matches its sections');
    ok(tab('gen').getAttribute('aria-selected') === 'true' && !pn('gen').hidden && pn('map').hidden && pn('plans').hidden, 'Settings shows one section at a time, General first');
    // Radix tabs select on mousedown.
    tab('map').dispatchEvent(new w.MouseEvent('mousedown', {bubbles: true, button: 0})); await sleep(20);
    ok(!pn('map').hidden && pn('gen').hidden && pn('map').contains($('#ap-tags')) && pn('map').contains($('#ap-lay')) && tab('map').tabIndex === 0 && tab('gen').tabIndex === -1, 'Settings > Map holds link tags and Reset sizes');
    tab('map').focus(); key('ArrowDown'); await sleep(20);
    ok(!pn('plans').hidden && d.activeElement === tab('plans') && pn('plans').contains($('#ap-backup')) && pn('plans').contains($('#ap-sample')), 'arrow keys move along the Settings sections; Plans and storage holds backup and the sample plan');
    key('ArrowRight'); await sleep(20);
    ok(!pn('int').hidden && d.activeElement === tab('int'), 'Left and Right move too, for the phone layout\'s row of tabs');
    key('ArrowLeft'); await sleep(20);
    $('#ap-done').click(); await sleep(20); $('#app-set').click(); await sleep(400);
    ok(!pn('plans').hidden && d.activeElement === tab('plans'), 'Settings opens again on the last section shown');
    tab('gen').dispatchEvent(new w.MouseEvent('mousedown', {bubbles: true, button: 0})); await sleep(20)}
  {const f = $('#ap-me');
    setv(f, 'Smoke tester'); await sleep(20);
    ok($('#me-n').textContent === 'Smoke tester' && $('#avi').textContent === 'ST', 'typing your name in Settings updates the account button');
    f.dispatchEvent(new w.Event('change', {bubbles: true})); await sleep(20);
    ok(w.localStorage.getItem('planner.user') === 'Smoke tester' && /Name saved/.test($('#toast').textContent), 'committing it saves it in this browser');
    setv(f, 'Smoke test'); f.dispatchEvent(new w.Event('change', {bubbles: true})); await sleep(20)}
  $('#apd [data-thm=dark]').click(); await sleep(20);
  ok(d.documentElement.dataset.theme === 'dark' && w.localStorage.getItem('planner.theme') === 'dark', 'the theme in Settings sets the same preference');
  $('#apd [data-thm=system]').click(); key('Escape'); await sleep(30);
  ok(!$('#apd') && !$('#dr').classList.contains('open'), 'Esc closes Settings; it is a dialog, not the plan\'s side panel');

  // Integrations: Settings > Integrations has a module card per tracker
  {$('#app-set').click(); await sleep(100); $('#ap-tab-int').dispatchEvent(new w.MouseEvent('mousedown', {bubbles: true, button: 0})); await sleep(400);
    const card = () => $('#ap-intb [data-int=jira]'), chip = () => card().querySelector('.chip').textContent, pane = k => card().querySelector(`[data-pane=${k}]`);
    const submit = async v => {$('#ap-adm').value = v; $('#ap-admf').dispatchEvent(new w.Event('submit', {bubbles: true, cancelable: true})); await sleep(300)};
    const flip = async on => {const s = card().querySelector('[data-ion]'); s.click(); if (s.checked !== on) s.click(); await sleep(400)};
    ok(/Unlocked/.test($('#ap-intb .ilock').textContent) && $('#ap-lock'), 'Settings > Integrations says it is unlocked and offers Lock');
    $('#ap-lock').click(); await sleep(300);
    ok($('#ap-adm') && /Locked/.test($('#ap-intb .ilock').textContent) && /start command or environment/.test($('#ap-intb .ilock').textContent) && card().querySelector('[data-ion]').disabled, 'Lock shows the locked state, why the token exists, and disables the switches');
    await submit('Smoke-admin-token');
    ok($('#ap-adm') && /isn't this server's admin token/.test($('#ap-admmsg').textContent) && /--integrations-admin-token/.test($('#ap-admmsg').textContent), 'a wrong token (here only its case) says so and where the real one is set');
    await submit('smoke-admin-token');
    ok($('#ap-lock') && !$('#ap-adm'), 'the right token unlocks');
    ok(card() && chip() === 'Off' && !card().querySelector('[data-ik]') && card().querySelector('[data-ion][role=switch]'), 'an off Jira card is only its head and switch');
    await flip(true);
    ok(card().querySelector('[data-idep]') && /Fill in the settings below, then Save/.test(card().textContent) && chip() === 'Not saved yet', 'switching a never set up Jira on opens its settings to fill in and says it is not saved yet');
    ok(!pane('cloud').hidden && pane('server').hidden && pane('cloud').querySelector('[data-ik=email]') && !pane('cloud').querySelector('[data-ik=insecure]') && card().querySelector('[data-ik=token]').type === 'password', 'the Cloud tab shows site URL, email and a masked API token, no certificate options');
    card().querySelector('[data-idep=server]').click(); await sleep(20);
    ok(pane('cloud').hidden && !pane('server').hidden && pane('server').querySelector('[data-ik=ca_file]') && !pane('server').querySelector('[data-ik=email]'), 'the Data Center/Server tab swaps in base URL, access token and certificate options');
    ok(!card().querySelector('[data-ik=can_write]').checked && card().querySelector('[data-ik=can_create]').disabled, 'Jira starts read only');
    pane('server').querySelector('[data-ik=base_url]').value = 'https://127.0.0.1:9'; pane('server').querySelector('[data-ik=token]').value = 'tok-123';
    card().querySelector('[data-ia=save]').click();
    for (let i = 0; i < 50 && !(chip() === 'Read only' && /token is saved/.test(card().textContent)); i++) await sleep(100);
    ok(chip() === 'Read only' && /token is saved/.test(card().textContent) && pane('server').querySelector('[data-ik=token]').value === '' && !d.body.innerHTML.includes('tok-123'), 'saving turns Jira on, read only; the token is kept on the server and never shown again');
    await flip(false);
    ok(chip() === 'Off' && !card().querySelector('[data-ik]'), 'switching Jira off hides its settings');
    await flip(true);
    ok(chip() === 'Read only' && !pane('server').hidden && pane('server').querySelector('[data-ik=base_url]').value === 'https://127.0.0.1:9' && /token is saved/.test(card().textContent), 'switching it back on shows the saved settings again');
    {const f = card().querySelector('[data-ik=allow]'); f.value = 'TYPED'; f.dispatchEvent(new w.Event('input', {bubbles: true}))}
    {const cw = card().querySelector('[data-ik=can_write]'); cw.click(); await sleep(20);
      ok(!card().querySelector('[data-ik=can_create]').disabled, 'allowing writing enables creating issues');
      card().querySelector('[data-ik=can_create]').click(); cw.click(); await sleep(20);
      ok(card().querySelector('[data-ik=can_create]').disabled && !card().querySelector('[data-ik=can_create]').checked, 'turning writing off also turns creating off')}
    {const gh = () => $('#ap-intb [data-int=github]'), gp = k => gh().querySelector(`[data-pane=${k}]`), gl = $('#ap-intb [data-int=gitlab]');
      ok(gh() && gl && !gh().querySelector('[data-ik]') && !gl.querySelector('[data-ik]'), 'GitHub and GitLab get their own cards, folded while off');
      const s = gh().querySelector('[data-ion]'); s.focus(); s.click(); await sleep(400);
      ok(!gp('cloud').hidden && gp('cloud').querySelector('input[readonly]').value === 'https://api.github.com' && !gp('cloud').querySelector('[data-ik=base_url]') && !gp('cloud').querySelector('[data-ik=email]') && gp('cloud').querySelector('[data-ik=token]'), 'GitHub.com shows its fixed API address read only, and a token');
      ok(card().querySelector('[data-ik=allow]').value === 'TYPED', 'switching GitHub on redraws only its card: Jira keeps what was typed');
      $('#ap-tab-gen').dispatchEvent(new w.MouseEvent('mousedown', {bubbles: true, button: 0})); await sleep(20); $('#ap-tab-int').dispatchEvent(new w.MouseEvent('mousedown', {bubbles: true, button: 0})); await sleep(20);
      ok(card().querySelector('[data-ik=allow]').value === 'TYPED' && card().hasAttribute('data-dirty'), 'redrawing every card keeps what was typed in one and its unsaved mark');
      gh().querySelector('[data-idep=server]').click(); await sleep(20);
      ok(gp('cloud').hidden && gp('server').querySelector('[data-ik=base_url]').placeholder === 'https://github.example.mil/api/v3' && gp('server').querySelector('[data-ik=ca_file]') && [...gh().querySelectorAll('[data-idep]')].map(b => b.textContent).join('|') === 'GitHub.com|Enterprise Server', 'the Enterprise Server tab swaps in its own address and the certificate options');
      gh().querySelector('[data-ion]').click(); await sleep(400);
      ok(!gh().querySelector('[data-ik]'), 'switching GitHub off folds it again')}
    $('#ap-done').click(); await sleep(50);
    ok($('#apd') && /Not saved/.test(card().textContent) && d.activeElement === card().querySelector('[data-ia=save]'), 'Done with unsaved card edits keeps Settings open, says so and moves to Save');
    $('#ap-done').click(); await sleep(50);
    ok(!$('#apd'), 'Done again closes Settings and drops the edits');
    $('#app-set').click(); await sleep(400);
    ok(card().querySelector('[data-ik=allow]').value === '' && !card().hasAttribute('data-dirty'), 'opening Settings again starts from the server\'s values');
    $('#ap-done').click(); await sleep(20)}

  // Editor drawer and Plan settings (smoke.mjs 130-150, 651-700, 761-800). Items open through Add and the editor's own
  // item links, not map bars, until the map is ported.
  {const open = () => $('#dr').classList.contains('open'), h2 = () => $('#dr .panel-hd h2')?.textContent || '';
    const setta = (el, v) => {Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new w.Event('input', {bubbles: true}))};
    const change = (el, v) => {if (v !== undefined) {const P = el.tagName === 'SELECT' ? w.HTMLSelectElement : w.HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(el, v)} el.dispatchEvent(new w.Event('change', {bubbles: true}))};
    const addTask = async () => {$('#add-btn').click(); await sleep(30); $('#add [data-add=task]').click(); await sleep(80)};
    $('#more-btn').click(); await sleep(30); $('#more [data-m=plan]').click(); await sleep(80);
    ok(open() && h2() === 'Plan settings' && $('#dr .dsay.scope') && d.activeElement === $('#c-ids'), 'More > Plan settings opens the plan-scoped panel, which says it is for everyone, on Item IDs');
    change($('#c-asof'), '2026-11-20'); await sleep(30);
    ok($('#asof-btn').textContent.endsWith('(set)') && $('#dr [data-act=asof-today]'), 'setting the status date shows it in the app bar and offers Use today');
    $('#dr [data-act=asof-today]').click(); await sleep(30);
    ok(!$('#asof-btn').textContent.includes('(set)') && $('#c-asof').value === '' && d.activeElement === $('#c-asof') && /blank, so today/.test($('#dr').textContent), 'Use today instead clears it and keeps focus on the field');
    {const f = $('#c-tku'); f.focus(); change(f, 'javascript:alert(1)'); await sleep(30);
      ok(f.getAttribute('aria-invalid') === 'true' && $('#dr .ferr')?.textContent.startsWith('Only http'), 'a ticket link address that is not http(s) is marked and explained');
      change(f, ''); f.blur(); await sleep(30)}
    change($('#c-tw'), 'fixed'); await sleep(30);
    ok($('#c-twpx')?.value === '140' && /140px wide/.test($('#dr').textContent), 'a fixed task width shows its pixel field');
    change($('#c-twpx'), '9999'); await sleep(30);
    ok($('#c-twpx').value === '400', 'the task width is kept within its limits');
    change($('#c-tw'), 'fill'); await sleep(30);
    ok($('#dr h3:last-of-type')?.textContent === 'Live sync' || $$('#dr h3').some(h => h.textContent === 'Live sync'), 'Plan settings has its Live sync section');
    $('#dr [data-act=close]').focus(); $('#dr [data-act=close]').click(); await sleep(30);
    ok(!open() && d.activeElement === $('#more-btn'), 'closing Plan settings returns focus to More');

    await addTask();
    ok(open() && /^Task /.test(h2()) && d.activeElement === $('#f-name') && $('#f-name').selectionEnd === $('#f-name').value.length, 'Add > Task opens the new task with its name selected');
    {const mo = () => $('#ed-more');
      ok(mo() && !mo().open && mo().contains($('#f-url')), 'rarely used editor fields sit in a closed More options');
      mo().open = true; mo().dispatchEvent(new w.Event('toggle')); await sleep(20);
      ok(w.localStorage.getItem('planner.edmore') === '1', 'More options stays open for this viewer');
      mo().open = false; mo().dispatchEvent(new w.Event('toggle')); await sleep(20)}
    {const sec = k => $(`#dr details[data-sec=${k}]`);
      ok($('#f-name') && $('#f-status') && $('#f-owner') && $('#f-due') && !$('#f-name').closest('details') && !$('#f-status').closest('details') && !$('#f-due').closest('details'), 'a task\'s name, status, owner and dates sit above its sections');
      ok(sec('det') && !sec('det').open && sec('det').contains($('#f-key')) && sec('det').contains($('#f-prio')) && sec('step').contains($('#dr [data-act=mvr]')) && sec('notes').contains($('#f-notes')), 'ticket key, priority, step buttons and notes sit in collapsed sections');
      sec('det').open = true; sec('det').dispatchEvent(new w.Event('toggle')); $('#dr [data-act=close]').click(); await sleep(30);
      await addTask();
      ok(sec('det').open && JSON.parse(w.localStorage.getItem('planner.edsec')).det === true, 'an editor section stays open for this viewer');
      sec('det').open = false; sec('det').dispatchEvent(new w.Event('toggle')); await sleep(20)}
    ok(!$('#f-q') && $('#dr [data-act=pick]').getAttribute('aria-expanded') === 'false', 'the link search stays closed behind Add link');
    $('#dr [data-act=pick]').click(); await sleep(30);
    ok(d.activeElement === $('#f-q') && $('#pick [data-dep]') && $('#dr [data-act=pick]').getAttribute('aria-expanded') === 'true', 'Add link opens the search and focuses it');
    setv($('#f-q'), 'Role mapping'); await sleep(30);
    ok($$('#pick [data-dep]').length === 1 && $('#pick .nm').textContent === 'Role mapping with security office', 'typing in the link search filters it');
    $('#pick [data-dep]').click(); await sleep(30);
    const lid = $('#pick [data-dep]').dataset.dep;
    ok($(`#dep-${lid}`) && $('#pick [data-dep]').checked && /Depends on 1/.test($('#dr h3').textContent), 'ticking an item adds it as a link');
    // typing survives a re-render from another edit (and the autosave landing), with focus and caret
    {const f = $('#f-name'); f.focus(); setv(f, 'Half-typed nam'); f.setSelectionRange(4, 4);
      setv($('#f-q'), ''); await sleep(30); f.focus(); f.setSelectionRange(4, 4); $$('#pick [data-dep]').find(c => !c.checked && !c.disabled).click(); await sleep(1500);
      ok($('#f-name') === f && f.value === 'Half-typed nam' && d.activeElement === f && f.selectionStart === 4 && $('#save').textContent.startsWith('Saved'), 'typing the name survives a re-render from another edit and the autosave, with focus and caret');
      const s = $('#f-status'); s.focus(); change(s, 'doing'); await sleep(30);
      ok(d.activeElement === s && /In progress/.test($('#dr .info').textContent), 'changing the status re-renders the editor and focus stays on the status select')}
    $('#dr [data-act=pick]').click(); await sleep(20);
    ok(d.activeElement === $('#f-pick') && !$('#f-q'), 'Close link search returns focus to its button');
    {const t = $(`#dlo-${lid}`), body = () => $('#dlk-' + lid);
      ok(body().hidden && t.getAttribute('aria-expanded') === 'false', 'a link is one compact row until edited');
      t.click(); await sleep(20);
      ok(!body().hidden && body().querySelector('[data-lf=type]') && $('#dlo-' + lid).getAttribute('aria-expanded') === 'true' && d.activeElement === $('#dlo-' + lid), 'Edit opens a link\'s type, lag, status and note and keeps focus');
      change($('#lt-' + lid), 'SS'); await sleep(20);
      ok($(`#dep-${lid} .tp`).textContent === 'SS' && $(`#dep-${lid}`).classList.contains('SS'), 'changing a link\'s type updates its row');
      {const lg = $('#lg-' + lid); lg.focus(); change(lg, '12'); await sleep(20);
        ok($(`#dep-${lid} .tp`).textContent === 'SS+9', 'lag commits on change, clamped to 9')}
      change($('#ls-' + lid), 'blocked'); await sleep(20);
      ok($(`#dep-${lid}`).classList.contains('bk') && $(`#dep-${lid} .dst`).textContent === 'Blocked', 'a link marked blocked shows it')}
    {const n = $('#f-notes'), pclick2 = (el, x = 5, y = 5, x2 = x) => {fire(el, 'pointerdown', x, y); fire(el, 'pointerup', x2, y); el.dispatchEvent(new w.MouseEvent('click', {bubbles: true, cancelable: true, clientX: x2, clientY: y}))};
      pclick2($('#dr .info')); pclick2($('#tal'), 5, 5, 60); $('#tal').click(); await sleep(30);
      ok(open(), 'clicks inside the editor, a press that moved and keyboard clicks leave it open');
      n.focus(); setta(n, 'Typed before clicking away');
      pclick2($('#rail .brand')); await sleep(30);
      ok(!open() && !$('#dr').contains(d.activeElement), 'clicking the sidebar closes the editor');
      $('#undo').click(); await sleep(30);
      ok(!open(), 'undo after closing leaves it closed')}
    // a chip opens the item it names
    await addTask(); $('#dr [data-act=pick]').click(); await sleep(20); setv($('#f-q'), 'Enforce row-level'); await sleep(20); $('#pick [data-dep]').click(); await sleep(30);
    $('#dr .dep [data-go]').click(); await sleep(50);
    ok(h2() === 'Task 2.2.2' && $('#f-name').value === 'Enforce row-level access' && /Held up by:/.test($('#dr .info').textContent), 'an item link opens that item, with what holds it up');
    {const t = $$('#dr .dep [data-go]').find(b => b.textContent.startsWith('2.2.1')); t.click(); await sleep(50)}
    ok(h2() === 'Task 2.2.1' && /Blocked: Waiting on the approved role list/.test($('#dr .info').textContent), 'a blocked task says why');
    // Move up and down, then Delete with its confirm click
    {const up = $('#dr [data-act=up]'); up.click(); await sleep(30);
      ok(h2() === 'Task 2.2.1', 'Move up at the top of its feature does nothing');
      $('#dr [data-act=down]').click(); await sleep(30);
      ok(h2() === 'Task 2.2.2' && $('#f-name').value === 'Role mapping with security office', 'Move down swaps it with the next task');
      $('#dr [data-act=up]').click(); await sleep(30);
      const del = $('#dr [data-act=del]'); del.click(); await sleep(20);
      ok(open() && del.textContent === 'Click again to delete', 'Delete asks for a second click');
      del.click(); await sleep(50);
      await sleep(1300);
      ok(!open() && !(await plan()).data.items.some(i => i.name === 'Role mapping with security office'), 'the second click deletes it and closes the editor');
      $('#undo').click(); await sleep(30)}
    // a release's editor
    $('#add-btn').click(); await sleep(30); $('#add [data-add=rel]').click(); await sleep(80);
    ok(open() && h2() === 'Release' && d.activeElement === $('#f-name') && /No tasks yet/.test($('#dr .info').textContent), 'Add > Release opens its editor with the name ready to type');
    setv($('#f-name'), 'R9 Smoke'); await sleep(30);
    ok($('#rail-rel-l .rli.on .rln').textContent === 'R9 Smoke', 'typing the release name renames it in the sidebar');
    {const b = $('#dr [data-act=del-rel]'); b.click(); await sleep(20); ok(b.textContent.startsWith('Click again'), 'Delete release asks for a second click'); b.click(); await sleep(50);
      ok(!open() && $('#rail-rel-n').textContent === '3', 'the second click deletes the release')}
    $('[data-view=map]').click(); await sleep(30)}
  // History, Save version, Quick find, the shortcuts panel and Import (smoke.mjs 790-821, 852-857, 862-917)
  {    $('#hist-btn').click(); await sleep(300);
    ok($('#hp #ver-btn') && $('#hist-btn').getAttribute('aria-pressed') === 'true', 'History opens with Save version at its top');
    ok($('#hp.open #hpl .hc') && /Smoke test/.test($('#hpl').textContent), 'the change log lists who changed what');
    $('#ver-btn').click(); await sleep(50);
    ok($('#vdl') && d.activeElement === $('#vdn'), 'Save version opens its dialog with the name field focused');
    setv($('#vdn'), 'Smoke baseline'); $('#vd-save').click(); await sleep(800);
    ok(!$('#vdl') && $('#hp [data-ht=versions]').getAttribute('aria-pressed') === 'true' && $('#hpl .hv b')?.textContent === 'Smoke baseline' && /Current/.test($('#hpl .hv').textContent), 'the named version is saved and shows first in Versions');
    $('#hp [data-hp=close]').click(); await sleep(30);
    ok(!$('#hp').classList.contains('open') && !$('#hp .panel-hd') && d.activeElement === $('#hist-btn'), 'closing History empties it and puts focus back on its button');
    $('#hist-btn').click(); await sleep(50); key('Escape'); await sleep(30);
    ok(!$('#hp').classList.contains('open'), 'Esc closes History')}

  {const key = (k, o = {}, t = d.activeElement || d.body) => t.dispatchEvent(new w.KeyboardEvent('keydown', {key: k, bubbles: true, cancelable: true, ...o}));
    const S = (await api('plans/' + $('#plans .rli.on').dataset.plan)).data, ts = S.items.filter(i => i.type === 'task'), name = ts[ts.length - 1].name;
    const back = $('#hist-btn'); back.focus();
    key('k', {ctrlKey: true}); await sleep(50);
    const dlg = () => $('#qf'), q = $('#qf-q');
    ok(dlg() && dlg().getAttribute('role') === 'dialog' && dlg().getAttribute('aria-modal') === 'true' && d.activeElement === q, 'Ctrl+K opens the Quick find dialog with the search box focused');
    setv(q, name); await sleep(50);
    const opts = $$('#qf-list [role=option]');
    ok(opts.length >= 1 && opts[0].querySelector('.qf-nm').textContent === name && opts[0].querySelector('mark') && q.getAttribute('aria-activedescendant') === opts[0].id, `typing a task name filters to it (${opts.length} match)`);
    key('Enter', {}, q); await sleep(50);
    ok(!dlg(), 'Enter picks the match and closes Quick find');
    back.focus(); key('/'); await sleep(50);
    ok(dlg(), '/ also opens Quick find');
    key('Escape'); await sleep(50);
    ok(!dlg() && d.activeElement === back, 'Esc closes Quick find and puts focus back');
    key('?', {shiftKey: true}); await sleep(50);
    const ks = () => $('#qf-keys');
    ok(ks() && /Quick find/.test(ks().textContent) && /Undo/.test(ks().textContent), '? opens the Keyboard shortcuts panel');
    key('Escape'); await sleep(50);
    ok(!ks(), 'Esc closes the shortcuts panel')}

  {const pl = {title: 'Priority smoke', itemIds: 'key', items: [{id: 'o', type: 'obj', parent: null, name: 'Obj'}, {id: 'f', type: 'feat', parent: 'o', name: 'Feat', color: '#2f6fdb'},
      {id: 'a', type: 'task', parent: 'f', name: 'Task 1', key: 'UDM-101'}, {id: 'b', type: 'task', parent: 'f', name: 'Task 2', key: 'UDM-102', deps: [{id: 'a'}]}, {id: 'c', type: 'task', parent: 'f', name: 'Task 3', key: 'UDM-103', deps: [{id: 'a'}]}]};
    $('#imp-file').click(); await sleep(50); $('#impx').value = JSON.stringify(pl); $('#impparse').click(); await sleep(800);
    ok(!$('#impd') && $('#ttl').value === 'Priority smoke', 'a plan file pasted into Import opens as a new plan');
    const more = $('#imp-file'); more.focus(); more.click(); await sleep(50);
    ok($('#impd') && d.activeElement === $('#impf'), 'a dialog takes focus when it opens');
    d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true, cancelable: true})); await sleep(50);
    ok(!$('#impd') && d.activeElement === more, 'Esc closes the dialog and focus goes back to its opener')}

  // Downloads through More, read back from the Blob they make.
  const grab = async name => {const got = [], co = w.URL.createObjectURL, click = w.HTMLAnchorElement.prototype.click;
    w.URL.createObjectURL = b => {got.push(b); return 'blob:smoke'}; w.URL.revokeObjectURL = () => {}; w.HTMLAnchorElement.prototype.click = function () {got.name = this.download};
    $('#more-btn').click(); await sleep(50); $(`[data-m=${name}]`).click(); await sleep(80);
    w.URL.createObjectURL = co; w.HTMLAnchorElement.prototype.click = click;
    const text = await new Promise(r => {const fr = new w.FileReader(); fr.onload = () => r(fr.result); fr.readAsText(got[0])});
    return {text, name: got.name}};
  const src = readFileSync(join(ROOT, 'static', 'js', 'import.js'), 'utf8'), parseCSV = new Function(src.slice(src.indexOf('function parseCSV'), src.indexOf('const colIdx')) + 'return parseCSV')();
  {const live = async () => (await api('plans')).length, n0 = await live(), all = await (await fetch(origin + 'api/export')).text();
    $('#imp-file').click(); await sleep(50); const imp = $('#impf');
    Object.defineProperty(imp, 'files', {configurable: true, value: [Object.assign(new w.File([all], 'planner-backup-2026-01-01.json'), {text: async () => all})]});
    imp.dispatchEvent(new w.Event('change', {bubbles: true})); await sleep(800);
    const k = JSON.parse(all).plans.length; ok(k > 0 && await live() === n0 + k && !$('#impd'), `an old planner-backup-….json still imports (${k} plans restored)`)}

  // Jira: a Jira CSV export maps to the plan, the Jira download parses back, and importing it into the same plan adds nothing
  {const plan = async () => {await sleep(1300); return (await api('plans/' + $('#plans .rli.on').dataset.plan)).data}, jtxt = readFileSync(join(ROOT, 'tests', 'jira-export.csv'), 'utf8');
    const drop = async (txt, name) => {$('#imp-file').click(); await sleep(50); const imp = $('#impf'); Object.defineProperty(imp, 'files', {configurable: true, value: [Object.assign(new w.File([txt], name), {text: async () => txt})]}); imp.dispatchEvent(new w.Event('change', {bubbles: true})); await sleep(200)};
    const toCur = async () => {const s = $('#im-dest'); s.value = 'cur'; s.dispatchEvent(new w.Event('change', {bubbles: true})); await sleep(50)};
    await drop(jtxt, 'jira-export.csv');
    ok(/Jira export/.test($('#impmap').textContent) && $('#im-blocks').value !== '-1' && $('#im-cat').value !== '-1' && $('#im-parent').value !== '-1', 'a Jira CSV is recognised and its Parent, Blocks and Status Category columns are mapped');
    ok(/2 objectives, 3 features, 5 tasks, 3 links and 2 releases/.test($('#impsum').textContent), 'the import summary counts what it found: ' + $('#impsum').textContent);
    const nt = $('#impnote').textContent;
    ok(/1 sub-task became a task/.test(nt) && /1 dependency entry names no item/.test(nt) && /1 issue with more than one Fix Version/.test(nt) && /Priority, Sprint, Original estimate, Outward issue link \(Relates\)/.test(nt), 'it says what was skipped and why: ' + nt);
    $('#impgo').click(); await sleep(800);
    const p = await plan(), by = k => p.items.find(i => i.key === k), nm = id => p.items.find(i => i.id === id)?.name, rel = k => p.releases.find(r => r.id === by(k).rel)?.name;
    ok(by('INI-1').type === 'obj' && by('PLAT-10').type === 'feat' && by('PLAT-10').parent === by('INI-1').id && by('PLAT-11').parent === by('PLAT-10').id && by('PLAT-13').type === 'task' && by('PLAT-13').parent === by('PLAT-10').id && nm(by('PLAT-20').parent) === 'jira-export' && nm(by('PLAT-30').parent) === 'Ungrouped', 'initiative → objective, epic → feature, story, bug and sub-task → tasks under the epic');
    ok(by('PLAT-12').deps.some(l => l.id === by('PLAT-11').id && l.type === 'FS') && by('PLAT-21').deps.some(l => l.id === by('PLAT-11').id) && by('PLAT-30').deps.map(l => l.id).join() === by('PLAT-21').id, 'outward and inward Blocks links become FS dependencies');
    ok(by('PLAT-11').owner === 'Priya Shah' && by('PLAT-11').status === 'done' && by('PLAT-12').status === 'doing' && by('PLAT-21').status === 'blocked' && by('PLAT-13').status === 'todo' && by('PLAT-11').due === '2027-01-15' && by('PLAT-11').startBy === '2027-01-05' && by('PLAT-11').notes === 'Single sign-on, with "remember me".', 'assignee, status category, dates and description carry over');
    ok(p.releases.map(r => r.name).join() === 'R1,R2' && rel('PLAT-10') === 'R1' && by('PLAT-11').rel === '' && rel('PLAT-21') === 'R2', 'Fix Versions become releases; a task in its epic\'s version inherits it');
    const jd = await grab('jira'), rows = parseCSV(jd.text), h = rows[0], col = n => h.indexOf(n), row = s => rows.find(r => r[col('Summary')] === s), iid = s => row(s)[col('Issue Id')];
    const blk = s => row(s).filter((v, i) => v && h[i] === 'Outward issue link (Blocks)').sort().join();
    ok(rows.length === 11 && row('Profile page')[col('Parent')] === iid('Account portal') && row('Account portal')[col('Issue Type')] === 'Epic' && row('Customer self-service')[col('Issue Type')] === 'Initiative' && blk('Login page') === [iid('Profile page'), iid('Invoice list')].sort().join() && row('Login page')[col('Assignee')] === 'Priya Shah' && row('Login page')[col('Due date')] === '2027-01-15' && row('Login page')[col('Fix Version/s')] === 'R1' && row('Invoice list')[col('Status')] === 'Blocked', 'the Jira download parses back: Issue Id/Parent hierarchy, Blocks links, assignee, due date, Fix Version');
    ok(jd.name === 'relyk-chains-jira-export-jira.csv', 'More > Download for Jira (CSV) saves ' + jd.name);
    await drop(jd.text, 'jira-again.csv'); await toCur();
    ok(/10 already in this plan will be updated; 0 will be added/.test($('#impsum').textContent), 'importing the Jira download into the same plan matches every item: ' + $('#impsum').textContent);
    $('#impgo').click(); await sleep(300);
    const p2 = await plan();
    ok(JSON.stringify(p2.items) === JSON.stringify(p.items) && p2.releases.length === 2, 'and changes nothing');
    $('#app-set').click(); await sleep(400); $('#ap-sample').click(); await sleep(1000);
    const sp = await plan(), sd = await grab('jira'), srows = parseCSV(sd.text), sh = srows[0], lab = srows.filter(r => r.some((v, i) => sh[i] === 'Labels' && v === 'relyk-milestone')).length;
    ok(lab === sp.items.filter(i => i.type === 'ms').length && srows.some(r => /-- Relyk Chains --\n[^]*\(SS/.test(r[sh.indexOf('Description')])), 'milestones go out labelled and SS links as description text');
    await drop(sd.text, 'sample-jira.csv'); await toCur();
    ok(new RegExp(`${sp.items.length} already in this plan will be updated; 0 will be added`).test($('#impsum').textContent), 'the sample plan round-trips through the Jira download without duplicates: ' + $('#impsum').textContent);
    $('#impclose').click(); await sleep(50);
    ok(!$('#impd'), 'Cancel closes Import')}

  // Undo and the L key reach the page when no field has focus
  {const before = $('#ttl').value; const t = $('#ttl'); t.focus(); setv(t, before + ' x'); t.blur(); await sleep(400);
    d.body.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'z', ctrlKey: true, bubbles: true, cancelable: true})); await sleep(50);
    ok($('#ttl').value === before, 'Ctrl+Z outside a field undoes the last change');
    const lines = () => w.localStorage.getItem('planner.lines'), l0 = lines();
    d.body.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'l', bubbles: true, cancelable: true})); await sleep(30);
    ok(lines() !== l0, 'L toggles dependency lines');
    d.body.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'l', bubbles: true, cancelable: true})); await sleep(30)}


  ok(errors.length === 0, 'no script errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) {
  console.log('FAIL crashed: ' + (e.stack || e)); fails++;
} finally {
  srv.kill(); web.kill(); rmSync(data, {recursive: true, force: true});
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
