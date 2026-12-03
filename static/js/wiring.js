// Relyk Chains: menus, filter menu, dialogs, rail, tabs, keyboard. Runs boot(); load last.
// Classic script, no modules. Private to this file except the Wiring namespace it returns; other files use
// Wiring.name. Load-time code may use only earlier files' namespaces (AGENTS.md, Globals).
var Wiring=(()=>{
// ====================================================================== wiring
// Menus: every popover (More, the account menu in the rail's footer, Filter, Add, View and the Legend) opens and closes through menuSet(). Its
// button names it with aria-haspopup and aria-controls. One is open at a time; a click outside or Esc closes it and Esc
// puts focus back on its button. In a role=menu list, arrow keys, Home and End move through the items, Tab leaves, and
// ArrowDown or ArrowUp on the button opens it on the first or last item. Popovers are position:fixed so the toolbar's
// sideways scrolling can't clip them; placeMenu() puts one under its button and keeps it on screen.
let menuOn=null;
const menuBtn=id=>document.querySelector(`[aria-haspopup][aria-controls="${id}"]`);
const menuItems=id=>[...$('#'+id).querySelectorAll('[role^=menuitem]:not(:disabled)')];
const isMenu=id=>$('#'+id).getAttribute('role')==='menu';
// One whose button sits low (the account menu, at the foot of the rail) opens upward when there's more room above.
function placeMenu(m,b){if(m.hidden)return;const r=b.getBoundingClientRect(),below=innerHeight-r.bottom-14,up=m.scrollHeight>below&&r.top-14>below;m.style.maxHeight=Math.max(160,up?r.top-14:below)+'px';m.style.top=(up?r.top-6-m.offsetHeight:r.bottom+6)+'px';m.style.left=Math.max(8,Math.min(r.left,innerWidth-m.offsetWidth-8))+'px'}
function menuSet(id,open,last){
 if(open&&menuOn&&menuOn!==id)menuSet(menuOn,false);
 const m=$('#'+id),b=menuBtn(id);m.hidden=!open;b.setAttribute('aria-expanded',String(open));
 if(!open){if(menuOn===id)menuOn=null;return}
 menuOn=id;if(id==='add')addState();placeMenu(m,b);
 const it=isMenu(id)?menuItems(id):[];(it.length?it[last?it.length-1:0]:m).focus();
}
function menuClose(back){const id=menuOn;if(!id)return;menuSet(id,false);if(back)menuBtn(id).focus()}
for(const b of document.querySelectorAll('[aria-haspopup][aria-controls]')){
 const id=b.getAttribute('aria-controls'),m=$('#'+id);
 // Popovers live in <body>: inside the sticky app bar or toolbar they'd stack under an open side panel.
 document.body.appendChild(m);
 b.addEventListener('click',()=>menuSet(id,menuOn!==id));
 m.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.stopPropagation();menuClose(true);return}
  // Tab out of a popover closes it and puts focus back on its button (a menu on any Tab, others past their first or last control).
  if(e.key==='Tab'){const f=isMenu(id)?[]:[...m.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),select,textarea,[tabindex="0"]')],i=f.indexOf(document.activeElement);if(isMenu(id)||(e.shiftKey?i<=0:i===f.length-1)){e.preventDefault();menuClose(true)}return}
  if(!isMenu(id))return;
  const it=menuItems(id),i=it.indexOf(document.activeElement);
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();it[(i+(e.key==='ArrowDown'?1:-1)+it.length)%it.length].focus()}
  else if(e.key==='Home'||e.key==='End'){e.preventDefault();it[e.key==='Home'?0:it.length-1].focus()}
 });
 if(!isMenu(id))continue;
 b.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();menuSet(id,true,e.key==='ArrowUp')}});
 // Choosing an item closes the menu first (focus back on its button if it was in the menu), then the item's own handler runs.
 m.addEventListener('click',e=>{const it=e.target.closest('[role^=menuitem]');if(!it||it.getAttribute('aria-disabled')==='true')return;const kb=m.contains(document.activeElement);menuSet(id,false);if(kb)b.focus()});
}
// Capture phase, so buttons that stop their clicks still close an open menu.
document.addEventListener('click',/** @param {ElEvent<MouseEvent>} e */e=>{const id=menuOn;if(id&&e.target.isConnected&&!e.target.closest('#'+id)&&!menuBtn(id).contains(e.target))menuSet(id,false)},true);
const placeOpen=()=>{if(menuOn)placeMenu($('#'+menuOn),menuBtn(menuOn))};
addEventListener('scroll',placeOpen,true);addEventListener('resize',placeOpen);
// Feature and Task say where they will go, or stay disabled (but focusable, as menus expect) with a hint when there's nowhere yet.
function addState(){
 for(const [t,need] of [['feat','an objective'],['task','a feature']]){
  const b=$(`#add [data-add="${t}"]`),h=Actions.addHome(t);
  b.setAttribute('aria-disabled',String(!h));b.querySelector('.msub').textContent=h?`In ${C.lbl[h.id]} ${h.name||'Untitled'}`:`Add ${need} first`;
 }
}
$('#add').addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(!b||b.getAttribute('aria-disabled')==='true')return;const t=b.dataset.add;if(t==='rel')Actions.addRel();else if(t==='feat'||t==='task')Actions.addItem(t,Actions.addHome(t).id);else Actions.addItem(t)});
// View: the map's secondary toggles (Expand all, Collapse features, Critical path, Link tags) and Find.
// Their own handlers live in handlers.js; menuSet() closes the menu after any of them runs.
$('#vw-find').addEventListener('click',()=>{menuClose(true);Find.qfOpen()});
$('#note-x').onclick=()=>{if(Store.cur)Store.LS.set('planner.notex.'+Store.cur.id,'1');$('#note').hidden=true};
function renderFlt(){
 const on=Core.fltOn(),c={};C.order.forEach(t=>{c[C.eff[t.id]]=(c[C.eff[t.id]]||0)+1});
 const shown=on?C.order.filter(t=>C.fs.has(t.id)).length:C.order.length,b=$('#flt-btn');
 b.setAttribute('aria-pressed',String(on));b.innerHTML=icn('filter')+`<span class="tbl">${on?`Filter (${Core.flt.hide.length})`:'Filter'}</span>`+icn('chev-down','cv');
 Core.redraw($('#flt'),`<p class="fh">Show tasks that are</p>${Core.FST.map(([k,l])=>Core.checkRow('fo',`data-fs="${k}"${Core.flt.hide.includes(k)?'':' checked'}`,`<span class="dot ${k}"></span><span class="fl1">${l}</span><span class="fc">${c[k]||0}</span>`)).join('')}<div class="fq" role="group" aria-label="Quick picks"><button class="btn sm" data-fp="done">Hide done</button><button class="btn sm" data-fp="stuck">Blocked and waiting</button><button class="btn sm" data-fp="all"${on?'':' disabled'}>Show all</button></div><p class="fn">Done also hides reached milestones and delivered externals. The open item always shows.</p><p class="fh">On the map</p>${Core.checkRow('fo',`data-fc${Core.flt.compact?' checked':''}`,'<span class="fl1">Close up empty steps</span>')}`);
 const sm=$('#fltsum');sm.hidden=!on;
 sm.innerHTML=on?`Showing <b>${shown}</b> of ${C.order.length} tasks<button data-fp="all">Clear</button>`:'';
}
function fltSave(){if(Store.cur)Store.LS.set('planner.flt.'+Store.cur.id,JSON.stringify(Core.flt))}
function fltLoad(){let v=null;try{v=JSON.parse(Store.LS.get('planner.flt.'+(Store.cur?Store.cur.id:''))||'null')}catch(e){}Core.flt={hide:Array.isArray(v&&v.hide)?Core.FST.map(f=>f[0]).filter(k=>v.hide.includes(k)):[],compact:!(v&&v.compact===false)}}
// The map's Rows switch (#73): Breakdown or Priority, per viewer and per plan, like the filter. View only, so no mut().
function rowsLoad(){Core.prioRows=Store.LS.get('planner.rows.'+(Store.cur?Store.cur.id:''))==='prio'}
$('#rows-sw').addEventListener('click',e=>{const b=e.target.closest('[data-rows]');if(!b||(b.dataset.rows==='prio')===Core.prioRows)return;Core.prioRows=!Core.prioRows;if(Store.cur)Store.LS.set('planner.rows.'+Store.cur.id,Core.prioRows?'prio':'tree');render()});
$('#flt').addEventListener('change',e=>{const k=e.target.dataset.fs;if(k){const h=new Set(Core.flt.hide);if(e.target.checked)h.delete(k);else h.add(k);Core.flt.hide=Core.FST.map(f=>f[0]).filter(x=>h.has(x))}else if(e.target.hasAttribute('data-fc'))Core.flt.compact=e.target.checked;else return;fltSave();render()});
document.addEventListener('click',/** @param {ElEvent<MouseEvent>} e */e=>{const p=e.target.closest('[data-fp]');if(!p)return;e.preventDefault();const v=p.dataset.fp;Core.flt.hide=v==='done'?['done']:v==='stuck'?['ready','doing','done']:[];fltSave();render()});
// Legend: a panel over the view, from Legend in the toolbar (also in full screen), opened like a menu. View-only, not saved.
$('#lgd-x').onclick=()=>menuClose(true);
// Clicking outside the editor or History closes it. The click is let through to do its own job,
// and the panel closes once it has run, unless that click opened or switched a panel itself (an item, a link tag,
// Plan settings, History). It stays open for a press or release inside a panel, on a panel's resize edge or in a
// dialog, a line's nudge band (a plain click on a line leaves the editor as it is), a view's sideways scrollbar, the
// end of a drag (noClick), a press that moved (a pan or a text selection) and keyboard clicks, which have no press.
// Capture phase, so menu buttons that stop clicks count.
let outPress=null;
const inPanel=t=>!t.isConnected||!!t.closest('#dr,#hp,.drh,.ov,.lnh,.hsb');
const panelSig=()=>[sel,selRel,Core.calOpen,Store.histOpen].join();
document.addEventListener('pointerdown',e=>{outPress=e.button===0&&e.isPrimary!==false&&!inPanel(e.target)?{x:e.clientX,y:e.clientY}:null},true);
addEventListener('pointerup',()=>setTimeout(()=>{outPress=null},0),true);
addEventListener('pointercancel',()=>{outPress=null},true);
document.addEventListener('click',e=>{
 const p=outPress;outPress=null;
 if(!p||Core.noClick||!(sel||selRel||Core.calOpen||Store.histOpen)||inPanel(e.target)||Math.abs(e.clientX-p.x)+Math.abs(e.clientY-p.y)>6)return;
 const k=panelSig();
 setTimeout(()=>{if(panelSig()!==k)return;if(sel||selRel||Core.calOpen)Editor.closeEditor();if(Store.histOpen){Store.histOpen=false;HistV.renderHist()}},0);
},true);
$('#more').addEventListener('click',async e=>{
 const b=e.target.closest('[data-m]');if(!b)return;const m=b.dataset.m;
 if(m==='dup'){await Store.flush();try{const p=await Store.db.create(null,null,Store.cur.id);Store.plans.unshift(p);await Store.openPlan(p.id);Actions.toast('Copied. You are now editing the copy.')}catch(err){Actions.toast(err.message)}}
 else if(m==='arch'){await Store.flush();try{await Store.db.patch(Store.cur.id,{archived:true});Store.plans=Store.plans.filter(p=>p.id!==Store.cur.id);Store.cur=null;if(Store.plans.length)await Store.openPlan(Store.plans[0].id);else await Store.newPlan(Core.blank(),'Untitled plan');Actions.toast('Plan archived. Find it with the archive button next to Plans in the sidebar.')}catch(err){Actions.toast(err.message)}}
 else if(m==='plan'){Editor.openCal(null);$('#c-ids')?.focus()}
 else if(m==='json')Store.download('relyk-chains-'+Store.fileSafe(S.title)+'.json',Sizes.exportText());
 else if(m==='csv')Store.download('relyk-chains-'+Store.fileSafe(S.title)+'.csv',Actions.csv(),'text/csv');
 else if(m==='jira')Store.download('relyk-chains-'+Store.fileSafe(S.title)+'-jira.csv',Actions.jiraCsv(),'text/csv');
});
// App-scoped plan actions live in Settings > Plans (decision 36); resetting lines acts on the map, so it's in View.
$('#ap-backup').onclick=async()=>{try{const all=await Store.db.exportAll();Store.download('relyk-chains-backup-'+Core.todayIso()+'.json',JSON.stringify(all))}catch(err){Actions.toast(err.message)}};
$('#ap-sample').onclick=async()=>{Core.dlgClose($('#apd'));await Store.newPlan(Core.sample(),'Sample plan')};
$('#unnudge').onclick=()=>{const ls=S.items.flatMap(i=>i.deps.filter(l=>l.nudge));if(!ls.length){Actions.toast('No lines have been moved by hand.');return}mut(()=>ls.forEach(l=>delete l.nudge));Actions.toast(`${ls.length===1?'1 line is':ls.length+' lines are'} back on automatic routing. Undo brings ${ls.length===1?'it':'them'} back.`)};
$('#plans').addEventListener('click',async e=>{
 const u=e.target.closest('[data-unarch]');
 if(u){e.stopPropagation();try{await Store.db.patch(u.dataset.unarch,{archived:false});Store.archList=Store.archList.filter(p=>p.id!==u.dataset.unarch);Store.plans=await Store.db.list(false);Store.renderPlans();Actions.toast('Plan restored to the list.')}catch(err){Actions.toast(err.message)}return}
 const p=e.target.closest('[data-plan]');if(p&&(!Store.cur||p.dataset.plan!==Store.cur.id))Store.openPlan(p.dataset.plan);else $('#app').classList.remove('railopen');
});
$('#plans').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.dataset&&e.target.dataset.plan){e.preventDefault();Store.openPlan(e.target.dataset.plan)}});
$('#plan-q').addEventListener('input',Store.renderPlans);
$('#show-arch').onclick=async()=>{Store.showArch=!Store.showArch;$('#rail-plans').open=true;if(Store.showArch){try{Store.archList=await Store.db.list(true)}catch(e){Store.archList=[]}}Store.renderPlans()};
$('#new-plan').onclick=async()=>{await Store.newPlan(Core.blank(),'Untitled plan');Core.ttl.focus();Core.ttl.select()};
$('#imp-file').onclick=()=>{$('#app').classList.remove('railopen');Import.openImport()};
// Your name: in the account menu and in Settings, both kept in step and saved per browser. When the server takes names
// from a sign-in proxy (Store.db.signin), both show that name read only.
for(const id of ['me','ap-me']){
 const f=$('#'+id);
 f.addEventListener('input',()=>{for(const o of [$('#me'),$('#ap-me')])if(o!==f)o.value=f.value;meBtn()});
 f.addEventListener('change',()=>{if(f.readOnly)return;Store.LS.set('planner.user',f.value.trim());Actions.toast('Name saved. Your next changes will show it in History.')});
}
function meLoad(){
 const si=Store.db.signin,n=si?Store.db.who:Store.LS.get('planner.user')||'';
 for(const f of [$('#me'),$('#ap-me')]){f.value=n;f.readOnly=si;f.title=si?'From your sign-in. The server records your changes under this name.':''}
 $('#me-h').textContent=!si?'Shown next to your changes in History.':n?'From your sign-in. Shown next to your changes in History.':'Your sign-in did not reach the server. Reload the page, or sign in again.';
 meBtn();
}
// The account button at the foot of the rail: the viewer's initials and name, or a person icon with a small dot and
// "Add your name" while no name is set.
function meBtn(){
 const n=$('#me').value.trim(),ini=n.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase(),b=$('#acct-btn');
 $('#avi').innerHTML=ini?esc(ini):icn('user');$('#me-n').textContent=n||'Add your name';b.classList.toggle('nudge',!n);
 b.title=n?(Store.db.signin?`Signed in as ${n}: theme and connection`:`${n}: your name, theme and connection`):'Add your name, and choose a theme';b.setAttribute('aria-label',b.title);
}
// Settings (decisions 34, 40): the viewer's own preferences and where plans are kept, from the rail's footer or the
// account menu, one section at a time; the last one shown opens again. Plan settings (openCal) stay with the plan, under More.
// apNav() turns every section[data-apsec] in the dialog into a tab and its panel, in markup order, so another feature adds
// a section with markup only: <section id="ap-x" data-apsec="x" data-aplabel="Name" data-apicon="link">. A heading
// inside such a section stays for screen readers only (the tab already names it).
function apNav(){
 const bd=$('#apd .aps-bd'),nav=bd.querySelector('.aps-nav');
 nav.innerHTML=[...$('#apd').querySelectorAll('section[data-apsec]')].map(s=>{
  const k=s.dataset.apsec;s.id||=`ap-${k}`;bd.append(s);s.classList.add('aps-pn');s.setAttribute('role','tabpanel');s.setAttribute('aria-labelledby',`ap-tab-${k}`);s.tabIndex=0;
  return `<button role="tab" id="ap-tab-${esc(k)}" data-aps="${esc(k)}" aria-controls="${esc(s.id)}">${s.dataset.apicon?icn(s.dataset.apicon):''}${esc(s.dataset.aplabel||k)}</button>`;
 }).join('');
}
apNav();
function apTab(k,focus){
 const tabs=[...$('#apd').querySelectorAll('[data-aps]')],t=tabs.find(b=>b.dataset.aps===k)||tabs[0];
 for(const b of tabs){const on=b===t;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;$('#'+b.getAttribute('aria-controls')).hidden=!on}
 Store.LS.set('planner.apsec',t.dataset.aps);if(focus)t.focus();return t;
}
function appSet(){
 if(menuOn)menuClose(true);$('#app').classList.remove('railopen');
 $('#ap-me').value=$('#me').value;$('#ap-lines').checked=Core.linesOn;$('#ap-tags').checked=Core.tagsOn;$('#ap-edmore').checked=Store.LS.get('planner.edmore')==='1';Store.connSet();
 const t=apTab(Store.LS.get('planner.apsec')||'gen');
 Core.dlgOpen($('#apd'),t.dataset.aps==='gen'?$('#ap-me'):t);
 Sync.intOpen();
}
$('#apd .aps-nav').addEventListener('click',e=>{const b=e.target.closest('[data-aps]');if(b)apTab(b.dataset.aps)});
// Arrow keys move along the section list (either direction, so the phone's row of tabs works too), Home and End jump.
$('#apd .aps-nav').addEventListener('keydown',e=>{
 const tabs=[...e.currentTarget.querySelectorAll('[data-aps]')],i=tabs.indexOf(document.activeElement);if(i<0)return;
 const n={ArrowDown:i+1,ArrowRight:i+1,ArrowUp:i-1,ArrowLeft:i-1,Home:0,End:tabs.length-1}[e.key];if(n===undefined)return;
 e.preventDefault();apTab(tabs[(n+tabs.length)%tabs.length].dataset.aps,true);
});
$('#app-set').onclick=appSet;$('#acct-set').onclick=appSet;
document.addEventListener('click',/** @param {ElEvent<MouseEvent>} e */e=>{if(e.target.closest('[data-appset]'))appSet()});
function apClose(){if(Sync.intCanClose())Core.dlgClose($('#apd'))}
$('#ap-x').onclick=$('#ap-done').onclick=apClose;
$('#ap-lines').onchange=e=>Handlers.linesSet(e.target.checked);
$('#ap-tags').onchange=e=>{Core.tagsOn=e.target.checked;Store.LS.set('planner.tags',Core.tagsOn?'1':'');render()};
$('#ap-edmore').onchange=e=>{Store.LS.set('planner.edmore',e.target.checked?'1':'0');const d=$('#ed-more');if(d)d.open=e.target.checked};
$('#ap-lay').onclick=()=>{
 for(const k of ['lbw','gnw','stepw','tlh','mapzoom'])Store.LS.set('planner.'+k,'');
 Sizes.lbW=null;Sizes.gnW=null;Sizes.stDef=null;Sizes.tlH=null;Sizes.mapZ=1;for(const k in Sizes.pnW){Sizes.pnW[k]=null;Store.LS.set('planner.'+k,'');Sizes.drApply(k)}
 render();Sizes.zoomUi();Actions.toast('Sizes and zoom are back to their defaults.');
};
$('#rail-tg').onclick=()=>$('#app').classList.toggle('railopen');
$('#scrim').onclick=()=>$('#app').classList.remove('railopen');
document.querySelector('.tabs').addEventListener('click',/** @param {ElEvent<MouseEvent>} e */e=>{const b=e.target.closest('[data-view]');if(!b)return;view=b.dataset.view;if(view==='rel')Store.relPage=null;Core.tlReset=true;Store.gsel=null;render();if(view==='grid')$('#gridv').focus({preventScroll:true})});
// View tabs (APG tabs, automatic activation): Left and Right, Home and End move to a tab and show its view.
document.querySelector('.tabs').addEventListener('keydown',/** @param {ElEvent<KeyboardEvent>} e */e=>{const ts=[...e.currentTarget.querySelectorAll('[role=tab]')],i=ts.indexOf(e.target),k={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:ts.length-1}[e.key];if(i<0||k===undefined)return;e.preventDefault();const t=ts[(k+ts.length)%ts.length];t.click();t.focus()});
$('#rail-rel-l').addEventListener('click',e=>{const b=e.target.closest('[data-rp]');if(b)Views.openRel(b.dataset.rp)});
// Collapsed sidebar sections, the map zoom, dependency lines, link tags, the Work breakdown width, the Grid's Name column width, the step width, the timeline height and the side panel widths are per-viewer preferences.
for(const d of document.querySelectorAll('.rsec[data-ls]')){if(Store.LS.get(d.dataset.ls)==='0')d.open=false;d.addEventListener('toggle',()=>Store.LS.set(d.dataset.ls,d.open?'1':'0'))}
Sizes.mapZ=Sizes.zClamp(parseFloat(Store.LS.get('planner.mapzoom')));
Core.linesOn=Store.LS.get('planner.lines')!=='0';
Core.tagsOn=Store.LS.get('planner.tags')==='1';
{const v=parseFloat(Store.LS.get('planner.lbw'));Sizes.lbW=Number.isFinite(v)?Math.max(Sizes.LBMIN,v):null}
{const v=parseFloat(Store.LS.get('planner.gnw'));Sizes.gnW=Number.isFinite(v)?Math.max(Sizes.GNMIN,Math.round(v)):null}
{const v=parseFloat(Store.LS.get('planner.stepw'));Sizes.stDef=Number.isFinite(v)?Sizes.stClamp(v):null}
{const v=parseFloat(Store.LS.get('planner.tlh'));Sizes.tlH=Number.isFinite(v)?Math.max(Sizes.TLMIN,Math.round(v)):null}
for(const k in Sizes.pnW){const v=parseFloat(Store.LS.get('planner.'+k));Sizes.pnW[k]=Number.isFinite(v)?Math.max(Sizes.DRMIN,Math.round(v)):null;Sizes.drApply(k)}
// Theme: a per-viewer preference in the account menu and Settings, kept in this browser and never in the plan. System (no
// data-theme) follows the OS live through CSS color-scheme; the inline script in index.html applies the saved
// choice before the first paint.
function setTheme(t){
 if(t!=='light'&&t!=='dark')t='system';const r=document.documentElement;
 if(t==='system')delete r.dataset.theme;else r.dataset.theme=t;
 for(const r of [$('#acct'),$('#apd')])Core.syncSeg(r,'thm',t);
}
setTheme(Store.LS.get('planner.theme'));
for(const r of [$('#acct'),$('#apd')])r.addEventListener('click',e=>{const b=e.target.closest('[data-thm]');if(b){setTheme(b.dataset.thm);Store.LS.set('planner.theme',b.dataset.thm)}});
$('#hist-btn').onclick=()=>{Store.histOpen=!Store.histOpen;if(Store.histOpen&&(sel||selRel||Core.calOpen))Editor.closeEditor();HistV.renderHist()};
// Save version lives at the top of the History panel; versions need the server.
function verOpen(){if(Store.db.mode!=='server'){Actions.toast('Named versions need the local server.');return}$('#vdn').value='';Core.dlgOpen($('#vdl'),$('#vdn'))}
$('#vd-close').onclick=()=>Core.dlgClose($('#vdl'));
$('#vd-save').onclick=async()=>{
 const note=$('#vdn').value.trim()||'Saved version';Core.dlgClose($('#vdl'));await Store.flush();
 // Take the new rev only if nothing else saved in between; otherwise the stale rev makes the next autosave hit the conflict dialog.
 try{const r=await Store.db.api('POST',`api/plans/${encodeURIComponent(Store.cur.id)}/versions`,{note,base_rev:Store.cur.rev});if(r.rev===Store.cur.rev+1)Store.cur.rev=r.rev;Actions.toast('Version saved: '+note);if(Store.histOpen){Store.histTab='versions';HistV.renderHist();$('#ver-btn')?.focus()}}
 catch(err){if(err.status===409){Store.conflicted=true;Store.conflict(err.body)}else Actions.toast('Could not save the version: '+err.message)}
};
$('#vdn').addEventListener('keydown',e=>{if(e.key==='Enter')$('#vd-save').click()});
$('#cf-load').onclick=async()=>{Core.dlgClose($('#cfd'));if(!await Store.openPlan(Store.cur.id))Core.dlgOpen($('#cfd'),$('#cf-load'))};
$('#cf-keep').onclick=async()=>{Core.dlgClose($('#cfd'));await Store.flush(true)};
const ro=new ResizeObserver(()=>{if(C&&Math.abs(Core.views.clientWidth-Store.lastVW)>2)Views.renderView()});
ro.observe(Core.views);
Store.boot();
const ns={
 apClose,apTab,fltLoad,meLoad,menuClose,menuSet,renderFlt,rowsLoad,verOpen,
 // State: other files read and set these through the namespace.
 get menuOn(){return menuOn},set menuOn(v){menuOn=v}
};
return /** @type {Closed<typeof ns>} */(ns);
})();
