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
// - editor drawer and Plan settings (130-150, 651-700, 761-800, 965-985): item editing, Live sync, More > Plan settings;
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
