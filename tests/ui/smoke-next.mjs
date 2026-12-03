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
// - map, links, drag, sizes, timeline (57-175, 191-440, 448-565, 595-650): bars, links, zoom redraws, nudges, steps;
// - editor checks that click map bars (130-150, 651-670), and Live sync in Plan settings (965-985, the data port);
// - grid, gantt and releases pages (440-447, 528-565): view contents (the tabs and panels are checked here);
// - history, import, quick find, keyboard shortcuts (800-900): their dialogs and panels;
// - "a card switched on but not saved" (smoke.mjs 954-959) set Sync.intOn from outside; no such hook exists now.
import {JSDOM} from 'jsdom';
import {spawn} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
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
    w.Element.prototype.scrollIntoView = function () {};
    w.Element.prototype.hasPointerCapture = () => false; w.Element.prototype.releasePointerCapture = () => {};
    w.scrollTo = () => {}; w.scrollBy = () => {};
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
  {const own = new Set([...Object.getOwnPropertyNames(new JSDOM('', {runScripts: 'dangerously', pretendToBeVisual: true}).window), 'ResizeObserver', 'fetch']);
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
  ok(!$('#relv').hidden && $('#rail-rel-n').textContent === '4' && $('#rail-rel-l .rli.on .rln').textContent === 'R4', 'Add > Release opens the new release, shown in the sidebar');
  $('#undo').click(); await sleep(50);
  ok($('#rail-rel-n').textContent === '3' && $('#rail-rel-l .rli.on').dataset.rp === '', 'undoing it returns to the release list');
  $$('#rail-rel-l [data-rp]')[2].click(); await sleep(30);
  ok($('#rail-rel-l .on')?.dataset.rp === $$('#rail-rel-l [data-rp]')[2].dataset.rp && !$('#relv').hidden, 'a release in the sidebar opens its page');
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

  ok(errors.length === 0, 'no script errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) {
  console.log('FAIL crashed: ' + (e.stack || e)); fails++;
} finally {
  srv.kill(); web.kill(); rmSync(data, {recursive: true, force: true});
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
