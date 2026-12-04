// UI smoke test of the team features behind a sign-in, in jsdom against a real server started with --demo-users, so
// the page acts as the sample people (DECISIONS 61). smoke.mjs covers the page without a sign-in. Two pages signed in
// as different people check that one's changes reach the other without a reload.
//   cd tests/ui && npm ci --ignore-scripts && node smoke-team.mjs
// Server: as smoke.mjs (bun run server/main.ts after building web/dist, or PLANNER_SERVER_CMD).
import {JSDOM} from 'jsdom';
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import net from 'node:net';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => {const s = net.createServer().listen(0, () => {const p = s.address().port; s.close(() => r(p))})});
const port = await freePort();
const data = mkdtempSync(join(existsSync('/dev/shm') ? '/dev/shm' : tmpdir(), 'planner-ui-team-'));
const bun = process.env.BUN || 'bun', env = {...process.env, PLANNER_QUIET: '1', BUN_OFFLOAD: '0'};
let cmd = (process.env.PLANNER_SERVER_CMD || '').split(/\s+/).filter(Boolean);
if (!cmd.length) {
  if (spawnSync(bun, [join(ROOT, 'web', 'scripts', 'build.ts')], {env, stdio: 'inherit'}).status !== 0) throw new Error('web build failed');
  cmd = [bun, 'run', join(ROOT, 'server', 'main.ts')];
} else if (cmd[0].includes('/')) cmd[0] = resolve(cmd[0]);
const srv = spawn(cmd[0], [...cmd.slice(1), '--port', String(port), '--data', data, '--demo-users'], {cwd: ROOT, env, stdio: 'ignore'});
const origin = `http://127.0.0.1:${port}/`;
const MO = 'mo@demo.example', PAT = 'pat@demo.example', SAM = 'sam@demo.example';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
let fails = 0;
const errors = [];
const ok = (cond, msg) => {console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) fails++};
const api = async (who, method, p, body) => (await fetch(origin + 'api/' + p, {method, headers: {'Content-Type': 'application/json', 'X-Demo-User': who}, body: body && JSON.stringify(body)})).json();

/** A page signed in as `who` (the demo switcher's last choice in this browser). */
async function page(who, html) {
  let loaded;
  const dom = new JSDOM(html, {url: origin, runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, beforeParse(w) {
    w.ResizeObserver = class {observe() {} unobserve() {} disconnect() {}};
    w.Element.prototype.scrollIntoView = () => {}; w.scrollTo = () => {}; w.scrollBy = () => {};
    w.Element.prototype.hasPointerCapture = () => false; w.Element.prototype.releasePointerCapture = () => {};
    w.PointerEvent = class extends w.MouseEvent {constructor(t, o = {}) {super(t, o); this.pointerType = o.pointerType ?? 'mouse'; this.pointerId = o.pointerId ?? 1}};
    w.fetch = (u, o) => fetch(new URL(u, origin), o);
    w.localStorage.setItem('planner.demo', who);
    w.localStorage.setItem('planner.theme', 'light');
    w.addEventListener('error', e => errors.push(e.message));
    w.onunhandledrejection = e => errors.push(String(e.reason && e.reason.stack || e.reason));
    const ce = w.console.error; w.console.error = (...a) => {errors.push(a.map(String).join(' ')); ce(...a)};
    loaded = new Promise(r => w.addEventListener('load', r));
  }});
  await loaded; await sleep(1200);
  const w = dom.window, d = w.document, $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
  const ptr = (el, type, o = {}) => el.dispatchEvent(new w.PointerEvent(type, {bubbles: true, cancelable: true, button: 0, ...o}));
  const setVal = (el, v) => Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(el, v);
  const typeTo = (el, v) => {el.focus(); setVal(el, v); el.dispatchEvent(new w.Event('input', {bubbles: true}))};
  const commit = (el, v) => {el.focus(); setVal(el, v); el.dispatchEvent(new w.Event('change', {bubbles: true}))};
  const pick = async (el, v) => {el.click(); await sleep(40); const o = $$('.sel-m [role=option]').find(o => o.dataset.v === v); o.click(); await sleep(600)};
  // The page checks for others' changes on a timer and at once when it becomes visible again.
  const refresh = async () => {d.dispatchEvent(new w.Event('visibilitychange')); await sleep(700)};
  const row = id => $(`#ooo-grid tr[data-person="${id}"]`);
  const block = (id, text) => [...(row(id)?.querySelectorAll('.ooo-b') ?? [])].find(b => b.textContent === text);
  return {w, d, $, $$, ptr, typeTo, commit, pick, refresh, row, block, close: () => w.close()};
}

try {
  for (let i = 0; i < 100; i++) {try {if ((await fetch(origin + 'api/health')).ok) break} catch {} await sleep(100)}
  const html = await (await fetch(origin)).text();
  const ids = Object.fromEntries((await api(MO, 'GET', 'people')).map(p => [p.login, p.id]));
  const today = (await api(MO, 'GET', 'health')).today;
  // Sam's sample floating day (#149) is this year's unless the seed fell in last year.
  const samLeft = (await api(PAT, 'GET', 'ooo')).floating.people.find(p => p.person_id === ids[SAM]).left;
  const A = await page(MO, html);
  const {$, $$} = A;

  // switching people and the People & teams page (#102)
  ok($('#me-n').textContent === 'Mo Member' && $('#demo-bar'), 'the page signs in as the person picked last, with the demo warning');
  await A.pick($('#demo-as'), SAM);
  ok($('#me-n').textContent === 'Sam Member', 'switching person in Signed in as changes who you are');
  await A.pick($('#demo-as'), MO);
  $('#app-set').click(); await sleep(400);
  $('#ap-tab-people').dispatchEvent(new A.w.MouseEvent('mousedown', {bubbles: true, button: 0})); await sleep(300);
  ok(/^You are a member in Data platform/.test($('#pt-you')?.textContent ?? '') && $$('#pt-people [data-person]').length === 5, 'People & teams lists everyone and says who you are');
  ok(!$('#pt-people .pt-sel[role=combobox]') && !$('#pt-log'), 'a member can\'t change teams or roles and sees no change log');
  $('#ap-x').click(); await sleep(200);

  // the Calendar button (#103)
  const kids = [...$('.rail-ft').children], cal = $('#cal-btn');
  ok(cal && kids.indexOf(cal) + 1 === kids.findIndex(k => k.contains($('#acct-btn'))), 'the Calendar button sits directly above your name');
  ok(cal.getAttribute('aria-label') === 'Calendar, 1 out today', 'its label says how many are out today: ' + cal.getAttribute('aria-label'));
  cal.focus(); await sleep(60);
  ok($('.tip')?.textContent === '1 out today', 'its tooltip says "1 out today"');
  cal.blur(); cal.click(); await sleep(300);
  ok($('#calendar') && !$('#views') && cal.getAttribute('aria-current') === 'page', 'Calendar replaces the plan in the main area');
  ok($('#cal-tab-ooo').getAttribute('aria-selected') === 'true' && $('#cal-month').textContent === `${MONTHS[+today.slice(5, 7) - 1]} ${today.slice(0, 4)}`, 'the OOO tab shows this month');
  ok($$('#ooo-grid tbody tr').map(r => r.querySelector('.ooo-nm').textContent).join() === 'Ada Admin,Mo Member (you),Pat Manager,Sam Member', 'one row per person in my team');
  // floating holidays (#149): my balance under my name, and from 1 November the reminder
  const flText = r => r.querySelector('.ooo-fl')?.textContent;
  ok(flText(A.row(ids[MO])) === `Floating: 2 of 2 left (${today.slice(0, 4)})` && !flText(A.row(ids[SAM])), 'my row shows my floating holidays left; a member sees no one else\'s: ' + flText(A.row(ids[MO])));
  ok(today.slice(5) >= '11-01' ? $('#fl-remind')?.textContent === `2 floating holidays left, use by Dec 31. They don't carry over to ${+today.slice(0, 4) + 1}.` : !$('#fl-remind'),
    'from 1 November a reminder says how many are left to use by Dec 31: ' + $('#fl-remind')?.textContent);
  ok($$('#ooo-grid thead th.wk').length >= 8 && $('#ooo-grid thead th.tdy')?.dataset.date === today, 'weekends are shaded and today is marked');
  ok(A.block(ids[SAM], 'Training'), 'the sample OOO shows: Sam is out today');
  ok($$('#ooo-grid tr.can').map(r => +r.dataset.person).join() === String(ids[MO]), 'a member can change only their own row');
  for (let i = 0; i < 12 && !$('#cal-month').textContent.startsWith('December'); i++) {$('#cal-next').click(); await sleep(250)}
  ok($$('#ooo-grid thead th.hol').some(th => /, Christmas Day$/.test(th.getAttribute('aria-label'))), 'holidays are marked: Christmas Day in December');
  $('#cal-today').click(); await sleep(250);
  ok($('#cal-month').textContent.endsWith(today.slice(0, 4)) && $('#ooo-grid thead th.tdy'), 'Today goes back to this month');
  $('#cal-next').click(); await sleep(250); $('#cal-next').click(); await sleep(300);
  const days = $$('#ooo-grid thead th[data-date]').map(th => th.dataset.date);
  const mon = days.find(x => new Date(x + 'T00:00:00Z').getUTCDay() === 1 && x.slice(8) <= '07'), wed = days[days.indexOf(mon) + 2];

  // adding with the form
  $('#ooo-add').click(); await sleep(200);
  ok($('#ooo-dlg') && !$('#ooo-who'), 'Add OOO opens a form; a member adds only their own');
  // pop-ups opened from a dialog sit over it (#160): the date picker takes the dialog's layer, a picked day fills the
  // field and leaves the dialog open, and Esc closes the picker before the dialog
  const calBtn = () => $('#ooo-start').parentElement.querySelector('.datef-b[aria-label^="Choose date"]');
  const esc = P => (P.d.activeElement ?? P.d.body).dispatchEvent(new P.w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true, cancelable: true}));
  calBtn().click(); await sleep(200);
  const d15 = $$('.dcal td[data-date]').find(td => td.dataset.date.endsWith('-15'))?.dataset.date;
  ok($('.dcal')?.classList.contains('indlg') && !$('.menu:not(.indlg)'), 'the First day picker opens on the layer over the dialog');
  $(`.dcal td[data-date="${d15}"]`).click(); await sleep(200);
  ok($('#ooo-start').value === d15 && !$('.dcal') && $('#ooo-dlg'), 'picking a day fills First day and keeps the dialog open');
  calBtn().click(); await sleep(200); esc(A); await sleep(200);
  ok(!$('.dcal') && $('#ooo-dlg'), 'Esc closes the picker first, leaving the dialog open');
  esc(A); await sleep(200);
  ok(!$('#ooo-dlg'), 'a second Esc closes the dialog');
  $('#ooo-add').click(); await sleep(200);
  A.commit($('#ooo-start'), mon); A.commit($('#ooo-end'), wed); A.typeTo($('#ooo-note'), 'Vacation'); await sleep(50);
  ok($('#ooo-days').textContent.startsWith('3 working days'), 'the form counts working days: ' + $('#ooo-days').textContent);
  $('#ooo-save').click(); await sleep(600);
  const vac = A.block(ids[MO], 'Vacation');
  ok(!$('#ooo-dlg') && vac && vac.closest('td').colSpan === 3, 'saving adds a block over the days');

  // adding by dragging
  const fri = days[days.indexOf(mon) + 4], thu = days[days.indexOf(mon) + 3], cell = x => A.row(ids[MO]).querySelector(`td[data-date="${x}"]`);
  // React applies the drag's start in a microtask, as a browser's next pointer event would come after it.
  A.ptr(cell(thu), 'pointerdown'); await sleep(20); A.ptr(cell(thu), 'pointerout', {relatedTarget: cell(fri)}); A.ptr(cell(fri), 'pointerover', {relatedTarget: cell(thu)}); await sleep(50);
  ok(cell(fri).classList.contains('drag') && cell(thu).classList.contains('drag'), 'dragging across my row marks the days');
  A.ptr(cell(fri), 'pointerup'); await sleep(200);
  ok($('#ooo-start')?.value === thu && $('#ooo-end')?.value === fri, 'letting go opens the form with those days');
  A.typeTo($('#ooo-note'), 'Training'); $('#ooo-save').click(); await sleep(600);
  ok(A.block(ids[MO], 'Training'), 'and saving adds them');

  // editing and deleting
  A.block(ids[MO], 'Training').click(); await sleep(200);
  ok($('#ooo-h').textContent === 'Change Mo Member\'s OOO' && $('#ooo-del'), 'a click on my block opens it to change or delete');
  A.typeTo($('#ooo-note'), 'Course'); $('#ooo-save').click(); await sleep(600);
  ok(A.block(ids[MO], 'Course') && !A.block(ids[MO], 'Training'), 'changing the note saves');
  A.block(ids[MO], 'Course').click(); await sleep(200); $('#ooo-del').click(); await sleep(600);
  ok(!$('#ooo-dlg') && !A.block(ids[MO], 'Course'), 'Delete removes it');

  // marking a floating holiday (#149), with the form and with a right-click
  const year = days[0].slice(0, 4), fday = days[days.indexOf(mon) + 9];
  $('#ooo-add').click(); await sleep(200);
  A.commit($('#ooo-start'), fday); A.commit($('#ooo-end'), fday); await A.pick($('#ooo-kind'), 'floating');
  ok($('#ooo-fl-left')?.textContent === `Mo Member has 2 of 2 floating holidays left in ${year}. Unused days don't carry over.`, 'choosing Floating holiday says how many are left: ' + $('#ooo-fl-left')?.textContent);
  $('#ooo-save').click(); await sleep(600);
  const fl = A.block(ids[MO], 'Floating');
  ok(fl && fl.dataset.kind === 'floating' && fl.classList.contains('fl') && fl.querySelector('svg') && /: Floating holiday, /.test(fl.getAttribute('aria-label')), 'a floating holiday shows with its own mark and says so');
  ok(flText(A.row(ids[MO])) === `Floating: 1 of 2 left (${year})`, 'and the balance goes down: ' + flText(A.row(ids[MO])));
  $('#ooo-add').click(); await sleep(200);
  A.commit($('#ooo-start'), days[days.indexOf(mon) + 14]); A.commit($('#ooo-end'), days[days.indexOf(mon) + 16]); await A.pick($('#ooo-kind'), 'floating');
  $('#ooo-save').click(); await sleep(600);
  ok(new RegExp(`^That would use [23] floating holidays in ${year}, but Mo Member has 1 of 2 left$`).test($('#ooo-err')?.textContent), 'marking more than is left is refused with a message: ' + $('#ooo-err')?.textContent);
  $('#ooo-cancel').click(); await sleep(200);
  const cm = el => el.dispatchEvent(new A.w.MouseEvent('contextmenu', {bubbles: true, cancelable: true, button: 2, clientX: 40, clientY: 40}));
  cm(fl); await sleep(80);
  ok($('#cm [data-kind=floating] .cm-on') && $('#cm [data-kind=ooo]'), 'right-click on my block offers its type, Floating holiday ticked');
  $('#cm [data-kind=ooo]').click(); await sleep(700);
  ok(A.block(ids[MO], 'OOO')?.dataset.kind === 'ooo' && flText(A.row(ids[MO])) === `Floating: 2 of 2 left (${year})`, 'Out of office in the menu turns it back into plain OOO');
  cm(A.block(ids[MO], 'OOO')); await sleep(80); $('#cm [data-kind=floating]').click(); await sleep(700);
  ok(A.block(ids[MO], 'Floating')?.dataset.kind === 'floating' && flText(A.row(ids[MO])) === `Floating: 1 of 2 left (${year})`, 'and Floating holiday marks it again');

  // a second person: the PM, live updates both ways (#135)
  const B = await page(PAT, html);
  B.$('#cal-btn').click(); await sleep(200); B.$('#cal-next').click(); await sleep(250); B.$('#cal-next').click(); await sleep(400);
  ok(B.block(ids[MO], 'Vacation') && B.$$('#ooo-grid tr.can').length === 4, 'the PM sees Mo\'s OOO and can change anyone\'s in the team');
  ok(B.$$('#ooo-grid .ooo-fl').length === 4 && B.block(ids[MO], 'Floating'), 'the PM sees everyone\'s floating holidays left, and Mo\'s floating day');
  ok(today.slice(5) >= '11-01' ? B.$('#fl-remind')?.textContent.endsWith(`Still to use by Dec 31: Ada Admin (2), Mo Member (2)${samLeft ? `, Sam Member (${samLeft})` : ''}.`) : !B.$('#fl-remind'),
    'from 1 November the PM sees who on the team still has days: ' + B.$('#fl-remind')?.textContent);
  B.$('#ooo-add').click(); await sleep(200); B.$('#ooo-who').click(); await sleep(60);
  ok(B.$('.sel-m')?.classList.contains('indlg'), 'the Who list in Add OOO opens over the dialog too');
  esc(B); await sleep(200); esc(B); await sleep(200);
  B.block(ids[MO], 'Vacation').click(); await sleep(200);
  B.typeTo(B.$('#ooo-note'), 'Out sick'); B.$('#ooo-save').click(); await sleep(600);
  await A.refresh();
  ok(A.block(ids[MO], 'Out sick'), 'the PM\'s change shows on Mo\'s page without a reload');
  $('#ooo-add').click(); await sleep(200);
  A.commit($('#ooo-start'), days[days.indexOf(mon) + 7]); A.commit($('#ooo-end'), days[days.indexOf(mon) + 7]); A.typeTo($('#ooo-note'), 'Dentist'); $('#ooo-save').click(); await sleep(600);
  await B.refresh();
  ok(B.block(ids[MO], 'Dentist'), 'Mo\'s new OOO shows on the PM\'s page without a reload');
  await api(PAT, 'PATCH', 'people/' + ids[MO], {name: 'Mo M'});
  await A.refresh();
  ok(A.row(ids[MO]).querySelector('.ooo-nm').textContent === 'Mo M (you)', 'a name the PM changed shows on Mo\'s calendar without a reload');
  B.close();

  // team-wide holidays (#104): on every row, named on hover; everyone reads the list, an admin changes it for everyone
  const december = async P => {for (let i = 0; i < 24 && !P.$('#cal-month').textContent.startsWith('December'); i++) {P.$('#cal-next').click(); await sleep(250)}};
  $('#cal-today').click(); await sleep(250); await december(A);
  const xmas = $$('#ooo-grid thead th.hol').find(th => /, Christmas Day$/.test(th.getAttribute('aria-label')))?.dataset.date;
  const xcells = $$(`#ooo-grid tbody td[data-date="${xmas}"]`);
  ok(xmas && xcells.length && xcells.every(td => td.classList.contains('hol') && td.dataset.tip === 'Christmas Day'), 'a holiday shows on every row, named on hover');
  $('#hol-btn').click(); await sleep(300);
  ok($('#hol-dlg') && $$('#hol-fed li').length >= 11 && !$('#hol-fed [role=switch]') && /Only an admin/.test($('#hol-dlg').textContent), 'a member sees the year\'s holidays but can\'t change them');
  ok(A.d.activeElement?.id === 'hol-close' && !$('.tip'), 'the Holidays dialog opens with focus on Close and no tooltip');
  $('#hol-close').click(); await sleep(200);
  const C = await page('ada@demo.example', html);
  C.$('#cal-btn').click(); await sleep(300); await december(C);
  C.$('#hol-btn').click(); await sleep(400);
  const sw = () => C.$(`#hol-fed li[data-date="${xmas}"] [role=switch]`);
  ok(sw()?.getAttribute('aria-checked') === 'true', 'an admin gets a switch per holiday');
  sw().click(); await sleep(700);
  const extra = $$('#ooo-grid thead th[data-date]').find(th => !th.className && +th.dataset.date.slice(8) > 1)?.dataset.date;
  C.commit(C.$('#hol-date'), extra); C.typeTo(C.$('#hol-name'), 'Office closure'); await sleep(50);
  C.$('#hol-add-btn').click(); await sleep(700);
  ok(sw().getAttribute('aria-checked') === 'false' && /Office closure/.test(C.$('#hol-add')?.textContent ?? ''), 'the admin turns Christmas off for the year and adds a day off');
  await A.refresh();
  ok(!$(`#ooo-grid thead th[data-date="${xmas}"]`).classList.contains('hol') && $(`#ooo-grid thead th[data-date="${extra}"]`).getAttribute('aria-label').endsWith(', Office closure'), 'the changes show on a member\'s calendar without a reload');
  sw().click(); await sleep(700); await A.refresh();
  ok($(`#ooo-grid thead th[data-date="${xmas}"]`).classList.contains('hol'), 'turned back on, Christmas shows again');
  C.close();
  // an admin's team pick doesn't stay with the next person signed in
  await api('ada@demo.example', 'POST', 'teams', {name: 'Web'});
  await A.pick($('#demo-as'), 'ada@demo.example'); await sleep(400);
  await A.pick($('#cal-team'), String((await api('ada@demo.example', 'GET', 'teams')).find(t => t.name === 'Web').id));
  ok($$('#ooo-grid tbody tr').length === 0, 'an admin can look at another team\'s calendar');
  await A.pick($('#demo-as'), MO); await sleep(400);
  ok($$('#ooo-grid tbody tr').length === 4 && !/Couldn't load/.test($('#toast').textContent), 'switching person goes back to their own team');

  // sprints and capacity (#105): members read, the PM adds a sprint, copies SP forward and sets it; live both ways
  $('#cal-tab-cap').click(); await sleep(500);
  const capRow = (P, pid) => P.$(`#cap-table tr[data-person="${pid}"]`);
  ok($('#cal-tab-cap').getAttribute('aria-selected') === 'true' && $$('#cap-table tbody tr').length === 4, 'the Capacity tab shows a row per person in the sprint');
  ok(/^Sprint \d+ · .+ · \d+ working days?$/.test($('#cap-ttl').textContent), 'the sprint shows its working days: ' + $('#cap-ttl').textContent);
  ok(!$('#cap-table input') && !$('#cap-add') && $('#cap-ro'), 'a member sees the table but can\'t change it');
  const moOoo = (await api(MO, 'GET', 'capacity?sprint=' + $('#cap-sprint').getAttribute('value'))).rows.find(r => r.person_id === ids[MO]).ooo_days;
  ok(moOoo > 0 && capRow(A, ids[MO]).querySelector('.cap-ooo').textContent === String(moOoo), 'Mo\'s OOO days next week show in this sprint: ' + moOoo);
  const D = await page(PAT, html);
  D.$('#cal-btn').click(); await sleep(300); D.$('#cal-tab-cap').click(); await sleep(500);
  // OOO flags on capacity (#106): Mo's sample OOO next week is in this sprint, so the PM sees Mo flagged
  const cur = await api(PAT, 'GET', 'capacity?sprint=' + D.$('#cap-sprint').getAttribute('value'));
  const moAv = () => capRow(D, ids[MO]).querySelector('.cap-av').textContent;
  ok(capRow(D, ids[MO]).classList.contains('cap-open') && /^[\d.]+ SP planned, [\d.]+ available \(\d+ days? OOO\)/.test(moAv()), 'the PM sees Mo flagged with planned and available SP: ' + moAv());
  ok(D.$('#cap-sum').textContent === `Planned ${cur.totals.planned_sp} SP · Available ${cur.totals.available_sp} SP · ${cur.totals.flagged} ${cur.totals.flagged === 1 ? 'person' : 'people'} flagged`, 'the sprint line totals planned, available and flagged: ' + D.$('#cap-sum').textContent);
  ok(D.$('#cal-flags') && !$('#cal-flags') && !capRow(A, ids[MO]).querySelector('button'), 'the PM\'s Calendar button has a badge; a member gets none and no actions');
  // the OOO tab's note: Mo adds a free working day in this sprint
  const spr = cur.sprint, busy = (await api(MO, 'GET', `ooo?from=${spr.start}&to=${spr.end}`)).ooo.filter(o => o.person_id === ids[MO]);
  const hols = new Set((await api(MO, 'GET', 'holidays?year=' + spr.start.slice(0, 4))).holidays.map(h => h.date));
  const free = [...Array(14).keys()].map(k => new Date(Date.parse(spr.start + 'T00:00:00Z') + k * 864e5).toISOString().slice(0, 10))
    .find(x => x <= spr.end && x >= today && new Date(x + 'T00:00:00Z').getUTCDay() % 6 && !hols.has(x) && !busy.some(o => o.start <= x && o.end >= x));
  $('#cal-tab-ooo').click(); await sleep(300);
  $('#ooo-add').click(); await sleep(200); A.commit($('#ooo-start'), free); A.commit($('#ooo-end'), free); $('#ooo-save').click(); await sleep(800);
  const note = $('#ooo-capnote')?.textContent ?? '';
  ok(note.startsWith(`This reduces your ${spr.name} capacity from `) && note.endsWith(' SP.'), 'adding OOO in a planned sprint says what it does to capacity: ' + note);
  $('#cal-tab-cap').click(); await sleep(300);
  await D.refresh();
  capRow(D, ids[MO]).querySelector('[data-act=keep]').click(); await sleep(700);
  ok(capRow(D, ids[MO]).classList.contains('cap-ack'), 'Keep anyway leaves the number and quiets the flag');
  capRow(D, ids[MO]).querySelector('[data-act=unkeep]').click(); await sleep(700);
  const av = (await api(PAT, 'GET', 'capacity?sprint=' + spr.id)).rows.find(r => r.person_id === ids[MO]).available_sp;
  capRow(D, ids[MO]).querySelector('[data-act=accept]').click(); await sleep(700);
  ok(!capRow(D, ids[MO]).dataset.flag && capRow(D, ids[MO]).querySelector('input[data-k=planned_sp]').value === String(av), 'Accept sets planned SP to the available number and clears the flag: ' + av);
  // velocity (#107): a chart of the last ended sprints with a table fallback, the average and the next sprint
  ok(A.$$('#vel-chart g[data-sprint]').length === 8 && A.$$('#vel-chart g[data-sprint] rect').length === 24, 'the velocity chart shows planned, available and completed SP for the last 8 sprints');
  const ended = (await api(MO, 'GET', 'sprints')).sprints.filter(s => s.end < today).slice(-3), avg = Math.round(ended.reduce((n, s) => n + s.totals.completed_sp, 0) / ended.length * 10) / 10;
  ok(A.$('#vel-avg').textContent.startsWith(`Average velocity: ${avg} SP a sprint over the last 3 sprints`) && /^Based on the last 3 sprints, the team completes about [\d.]+ SP\. Sprint 10, the next sprint, has [\d.]+ SP available after OOO/.test(A.$('#vel-next').textContent), 'the average of the last 3 and a suggestion for the next sprint show: ' + A.$('#vel-next').textContent);
  A.$('#vel-table-btn').click(); await sleep(200);
  ok(!A.$('#vel-chart') && A.$$('#vel-table tbody tr').length === 8 && A.$('#vel-table-btn').getAttribute('aria-pressed') === 'true', 'Table shows the same numbers as a table');
  A.$('#vel-chart-btn').click(); await sleep(200);
  ok(!A.$('#vel-people') && D.$$('#vel-people tbody tr').length === 4, 'per-person velocity is for the PM only');
  // a sprint that ended without completed SP entered shows as not entered yet and stays out of the average
  const lastEnded = (await api(PAT, 'GET', 'sprints')).sprints.filter(s => s.end < today).at(-1);
  for (const r of (await api(PAT, 'GET', 'capacity?sprint=' + lastEnded.id)).rows) await api(PAT, 'PATCH', `capacity/${lastEnded.id}/${r.person_id}`, {completed_sp: null});
  await A.refresh();
  const prev3 = (await api(MO, 'GET', 'sprints')).sprints.filter(s => s.end < today && s.totals.completed_n > 0).slice(-3), avg2 = Math.round(prev3.reduce((n, s) => n + s.totals.completed_sp, 0) / 3 * 10) / 10;
  ok(A.$(`#vel-chart g[data-sprint="${lastEnded.name}"]`)?.dataset.entered === 'no' && A.$('#vel-avg').textContent.startsWith(`Average velocity: ${avg2} SP`), `an ended sprint without completed SP shows as not entered and is left out of the average (${avg2})`);
  D.$('#cap-prev').click(); await sleep(600);
  D.commit(capRow(D, ids[SAM]).querySelector('input[data-k=completed_sp]'), '4.5'); await sleep(700);
  const prevT = await api(PAT, 'GET', 'capacity?sprint=' + D.$('#cap-sprint').getAttribute('value'));
  ok(prevT.rows.find(r => r.person_id === ids[SAM]).completed_sp === 4.5 && D.$('#cap-done-total').textContent === String(prevT.totals.completed_sp), 'the PM enters completed SP and the team total follows: ' + prevT.totals.completed_sp);
  D.$('#cap-next').click(); await sleep(600);
  const nSprints = (await api(PAT, 'GET', 'sprints')).sprints.length;
  D.$('#cap-add').click(); await sleep(200);
  ok(D.$('#sp-dlg') && D.$('#sp-name').value === `Sprint ${nSprints + 1}` && /^\d+ working days/.test(D.$('#sp-days').textContent), 'Add sprint follows the last one and counts its working days');
  const last = (await api(PAT, 'GET', 'sprints')).sprints.at(-1);
  D.commit(D.$('#sp-start'), last.end); await sleep(50); D.$('#sp-save').click(); await sleep(500);
  ok(/^That overlaps Sprint/.test(D.$('#sp-err')?.textContent ?? ''), 'an overlapping sprint is refused: ' + D.$('#sp-err')?.textContent);
  D.$('#sp-cancel').click(); await sleep(200);
  D.$('#cap-add').click(); await sleep(200); D.$('#sp-save').click(); await sleep(700);
  ok(!D.$('#sp-dlg') && D.$('#cap-ttl').textContent.startsWith(`Sprint ${nSprints + 1} · `) && !D.$('#cap-table input[data-k=planned_sp]').value, 'saving adds the sprint and shows its empty table');
  D.$('#cap-copy').click(); await sleep(700);
  const planned = P => P.$$('#cap-table input[data-k=planned_sp]').map(i => i.value).join();
  ok(planned(D) && !planned(D).split(',').includes(''), 'copy fills planned SP from the previous sprint: ' + planned(D));
  D.commit(capRow(D, ids[MO]).querySelector('input[data-k=planned_sp]'), '12.5'); await sleep(700);
  const total = (await api(PAT, 'GET', 'capacity?sprint=' + (await api(PAT, 'GET', 'sprints')).sprints.at(-1).id)).totals.planned_sp;
  ok(capRow(D, ids[MO]).querySelector('input[data-k=planned_sp]').value === '12.5' && D.$('#cap-total').textContent === String(total), 'the PM sets planned SP in halves and the team total follows: ' + total);
  const samIn = capRow(D, ids[SAM]).querySelector('input[data-k=planned_sp]'), sam0 = Number(samIn.value || 0);
  samIn.focus(); for (let i = 0; i < 3; i++) samIn.dispatchEvent(new D.w.KeyboardEvent('keydown', {key: 'ArrowUp', bubbles: true}));
  await sleep(1200);
  const samSaved = (await api(PAT, 'GET', 'capacity?sprint=' + (await api(PAT, 'GET', 'sprints')).sprints.at(-1).id)).rows.find(r => r.person_id === ids[SAM]).planned_sp;
  ok(samSaved === sam0 + 1.5 && !/wasn't saved/.test(D.$('#toast')?.textContent ?? ''), `three ArrowUps in a row all save: ${sam0} → ${samSaved}`);
  await A.refresh();
  for (let i = 0; i < 4 && !$('#cap-ttl').textContent.startsWith(`Sprint ${nSprints + 1} · `); i++) {$('#cap-next').click(); await sleep(400)}
  ok($('#cap-ttl').textContent.startsWith(`Sprint ${nSprints + 1} · `) && capRow(A, ids[MO]).children[1].textContent === '12.5', 'the new sprint and its SP show on Mo\'s page without a reload');
  D.$('#cap-edit').click(); await sleep(200); D.$('#sp-del').click(); await sleep(700);
  ok(!D.$('#sp-dlg') && (await api(PAT, 'GET', 'sprints')).sprints.length === nSprints, 'the PM deletes the sprint');
  D.close();
  $('#cal-tab-ooo').click(); await sleep(300);

  // export and restore (#136): an admin's backup holds the team data, and restoring it matches what is here
  const backup = await api('ada@demo.example', 'GET', 'export');
  ok(backup.team_data?.sprints.length >= 10 && backup.team_data.people.length === 5 && !('team_data' in await api(MO, 'GET', 'export')), 'an admin\'s backup holds people, teams and calendar data; a member\'s is plans only');
  const E = await page('ada@demo.example', html);
  E.$('#imp-file').click(); await sleep(100);
  E.$('#impx').value = JSON.stringify(backup); E.$('#impparse').click(); await sleep(1500);
  ok(/^Restored \d+ plans? from the backup\. Team data: Nothing new\.$/.test(E.$('#toast').textContent), 'restoring it on the same server matches instead of duplicating: ' + E.$('#toast').textContent);
  E.close();

  // picking a plan switches back
  $('#plans [data-plan]').click(); await sleep(500);
  ok(!$('#calendar') && $('#views') && !$('#cal-btn').hasAttribute('aria-current'), 'picking a plan in the sidebar switches back to it');

  ok(errors.length === 0, 'no script errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  A.close();
} catch (e) {
  console.log('FAIL crashed: ' + (e.stack || e)); fails++;
} finally {
  srv.kill(); rmSync(data, {recursive: true, force: true});
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
