// Relyk Chains: menus, filter menu, dialogs, rail, tabs, keyboard. Runs boot(); load last.
// Classic script, no modules. Top-level names are shared globals across static/js/*.js;
// load order is set in index.html.

// ====================================================================== wiring
// Appbar menus (Settings, More): one open at a time, and opening one closes the toolbar menus.
function closeMenu(){for(const k of ['more','set']){$('#'+k).hidden=true;$('#'+k+'-btn').setAttribute('aria-expanded','false')}}
const barMenu=k=>e=>{e.stopPropagation();fltMenu(false);addMenu(false);vwMenu(false);const h=$('#'+k).hidden;closeMenu();$('#'+k).hidden=!h;$('#'+k+'-btn').setAttribute('aria-expanded',String(h))};
$('#more-btn').onclick=barMenu('more');$('#set-btn').onclick=barMenu('set');
document.addEventListener('click',e=>{if((!$('#more').hidden||!$('#set').hidden)&&!e.target.closest('#more,#set'))closeMenu()});
// Menus inside the toolbar are position:fixed so its sideways scrolling can't clip them.
function placeMenu(m,b){if(m.hidden)return;const r=b.getBoundingClientRect();m.style.top=r.bottom+6+'px';m.style.maxHeight=Math.max(160,innerHeight-r.bottom-14)+'px';m.style.left=Math.max(8,Math.min(r.left,innerWidth-m.offsetWidth-8))+'px'}
const placeMenus=()=>{placeMenu($('#flt'),$('#flt-btn'));placeMenu($('#add'),$('#add-btn'));placeMenu($('#vwl'),$('#vw-btn'));placeMenu($('#lgd'),$('#lgd-btn'))};
addEventListener('scroll',placeMenus,true);addEventListener('resize',placeMenus);
const addItems=()=>[...$('#add').querySelectorAll('[role=menuitem]')];
function addMenu(open,last){
 const m=$('#add');m.hidden=!open;$('#add-btn').setAttribute('aria-expanded',String(open));if(!open)return;
 addState();closeMenu();fltMenu(false);vwMenu(false);placeMenu(m,$('#add-btn'));const it=addItems();it[last?it.length-1:0].focus();
}
// Feature and Task say where they will go, or stay disabled (but focusable, as menus expect) with a hint when there's nowhere yet.
function addState(){
 for(const [t,need] of [['feat','an objective'],['task','a feature']]){
  const b=$(`#add [data-add="${t}"]`),h=addHome(t);
  b.setAttribute('aria-disabled',String(!h));b.querySelector('.msub').textContent=h?`In ${C.lbl[h.id]} ${h.name||'Untitled'}`:`Add ${need} first`;
 }
}
$('#add-btn').onclick=e=>{e.stopPropagation();addMenu($('#add').hidden)};
$('#add-btn').addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();addMenu(true,e.key==='ArrowUp')}});
// Arrow keys, Home and End move through a toolbar menu's items; Tab leaves it.
function menuNav(e,it,close){
 const i=it.indexOf(document.activeElement);
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();it[(i+(e.key==='ArrowDown'?1:-1)+it.length)%it.length].focus()}
 else if(e.key==='Home'||e.key==='End'){e.preventDefault();it[e.key==='Home'?0:it.length-1].focus()}
 else if(e.key==='Tab')close();
}
$('#add').addEventListener('keydown',e=>menuNav(e,addItems(),()=>addMenu(false)));
$('#add').addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(!b||b.getAttribute('aria-disabled')==='true')return;addMenu(false);const t=b.dataset.add;if(t==='rel')addRel();else if(t==='feat'||t==='task')addItem(t,addHome(t).id);else addItem(t)});
document.addEventListener('click',e=>{if(!$('#add').hidden&&e.target.isConnected&&!e.target.closest('#add-m'))addMenu(false)});
// View ▾: the map's secondary toggles (Expand all, Collapse features, Critical path, Link tags) and Find.
// Their own handlers live in board.js and find.js; the menu just closes after any of them runs.
const vwItems=()=>[...$('#vwl').querySelectorAll('[role^=menuitem]:not(:disabled)')];
function vwMenu(open,last){
 const m=$('#vwl');m.hidden=!open;$('#vw-btn').setAttribute('aria-expanded',String(open));if(!open)return;
 closeMenu();fltMenu(false);addMenu(false);placeMenu(m,$('#vw-btn'));const it=vwItems();it[last?it.length-1:0]?.focus();
}
$('#vw-btn').onclick=e=>{e.stopPropagation();vwMenu($('#vwl').hidden)};
$('#vw-btn').addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();vwMenu(true,e.key==='ArrowUp')}});
$('#vwl').addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();vwMenu(false);$('#vw-btn').focus();return}menuNav(e,vwItems(),()=>vwMenu(false))});
$('#vwl').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const kb=$('#vwl').contains(document.activeElement);vwMenu(false);if(b.id==='vw-find')qfOpen();else if(kb)$('#vw-btn').focus()});
document.addEventListener('click',e=>{if(!$('#vwl').hidden&&e.target.isConnected&&!e.target.closest('#vw-m'))vwMenu(false)});
$('#note-x').onclick=()=>{if(cur)LS.set('planner.notex.'+cur.id,'1');$('#note').hidden=true};
function renderFlt(){
 const on=fltOn(),c={};C.order.forEach(t=>{c[C.eff[t.id]]=(c[C.eff[t.id]]||0)+1});
 const shown=on?C.order.filter(t=>C.fs.has(t.id)).length:C.order.length,b=$('#flt-btn');
 b.setAttribute('aria-pressed',String(on));b.textContent=on?`Filter (${flt.hide.length})`:'Filter';
 const m=$('#flt'),ae=document.activeElement,af=ae&&m.contains(ae)?(ae.dataset.fs||(ae.hasAttribute('data-fc')?'*':ae.dataset.fp?'p'+ae.dataset.fp:'')):'';
 m.innerHTML=`<p class="fh">Show tasks that are</p>${FST.map(([k,l])=>`<label class="fo"><input type="checkbox" data-fs="${k}"${flt.hide.includes(k)?'':' checked'}><span class="dot ${k}"></span><span class="fl1">${l}</span><span class="fc">${c[k]||0}</span></label>`).join('')}<hr><label class="fo"><input type="checkbox" data-fc${flt.compact?' checked':''}><span class="fl1">Close up empty steps on the map</span></label><hr><div class="fq"><button class="btn" data-fp="done">Hide done</button><button class="btn" data-fp="stuck">Only blocked and waiting</button><button class="btn" data-fp="all"${on?'':' disabled'}>Show all</button></div><p class="fn">Applies to the map, grid and Gantt. Milestones and external items hide with Done once reached or delivered. The item you have open always stays visible.</p>`;
 if(af){const t=af==='*'?m.querySelector('[data-fc]'):af[0]==='p'?m.querySelector(`[data-fp="${af.slice(1)}"]`):m.querySelector(`[data-fs="${af}"]`);if(t&&!t.disabled)t.focus()}
 const sm=$('#fltsum');sm.hidden=!on;
 sm.innerHTML=on?`Showing <b>${shown}</b> of ${C.order.length} tasks<button data-fp="all">Clear</button>`:'';
}
function fltSave(){if(cur)LS.set('planner.flt.'+cur.id,JSON.stringify(flt))}
function fltLoad(){let v=null;try{v=JSON.parse(LS.get('planner.flt.'+(cur?cur.id:''))||'null')}catch(e){}flt={hide:Array.isArray(v&&v.hide)?FST.map(f=>f[0]).filter(k=>v.hide.includes(k)):[],compact:!(v&&v.compact===false)}}
function fltMenu(open){$('#flt').hidden=!open;$('#flt-btn').setAttribute('aria-expanded',String(open));if(open)placeMenu($('#flt'),$('#flt-btn'))}
$('#flt-btn').onclick=e=>{e.stopPropagation();closeMenu();addMenu(false);vwMenu(false);fltMenu($('#flt').hidden)};
document.addEventListener('click',e=>{if(!$('#flt').hidden&&e.target.isConnected&&!e.target.closest('#flt-m'))fltMenu(false)});
$('#flt').addEventListener('change',e=>{const k=e.target.dataset.fs;if(k){const h=new Set(flt.hide);if(e.target.checked)h.delete(k);else h.add(k);flt.hide=FST.map(f=>f[0]).filter(x=>h.has(x))}else if(e.target.hasAttribute('data-fc'))flt.compact=e.target.checked;else return;fltSave();render()});
document.addEventListener('click',e=>{const p=e.target.closest('[data-fp]');if(!p)return;e.preventDefault();const v=p.dataset.fp;flt.hide=v==='done'?['done']:v==='stuck'?['ready','doing','done']:[];fltSave();render()});
// Legend: a panel over the view, from Legend in the toolbar (also in full screen). Opening it is view-only and isn't saved.
// Esc (board.js keydown) or a click anywhere outside closes it; capture phase so menu buttons that stop clicks still close it.
function lgdOpen(open){const p=$('#lgd'),b=$('#lgd-btn');p.hidden=!open;b.setAttribute('aria-expanded',String(open));if(open){closeMenu();fltMenu(false);addMenu(false);vwMenu(false);placeMenu(p,b);p.focus()}}
$('#lgd-btn').onclick=()=>lgdOpen($('#lgd').hidden);
$('#lgd-x').onclick=()=>{lgdOpen(false);$('#lgd-btn').focus()};
document.addEventListener('click',e=>{if(!$('#lgd').hidden&&e.target.isConnected&&!e.target.closest('#lgd,#lgd-btn'))lgdOpen(false)},true);
// Clicking outside the editor, History or System settings closes it. The click is let through to do its own job,
// and the panel closes once it has run, unless that click opened or switched a panel itself (an item, a link tag,
// Plan settings, History). It stays open for a press or release inside a panel, on a panel's resize edge or in a
// dialog, a line's nudge band (a plain click on a line leaves the editor as it is), a view's sideways scrollbar, the
// end of a drag (noClick), a press that moved (a pan or a text selection) and keyboard clicks, which have no press.
// Capture phase, so menu buttons that stop clicks count.
let outPress=null;
const inPanel=t=>!t.isConnected||!!t.closest('#dr,#hp,#sysp,.drh,.ov,.lnh,.hsb');
const panelSig=()=>[sel,selRel,calOpen,histOpen,sysOpen].join();
document.addEventListener('pointerdown',e=>{outPress=e.button===0&&e.isPrimary!==false&&!inPanel(e.target)?{x:e.clientX,y:e.clientY}:null},true);
addEventListener('pointerup',()=>setTimeout(()=>{outPress=null},0),true);
addEventListener('pointercancel',()=>{outPress=null},true);
document.addEventListener('click',e=>{
 const p=outPress;outPress=null;
 if(!p||noClick||!(sel||selRel||calOpen||histOpen||sysOpen)||inPanel(e.target)||Math.abs(e.clientX-p.x)+Math.abs(e.clientY-p.y)>6)return;
 const k=panelSig();
 setTimeout(()=>{if(panelSig()!==k)return;if(sel||selRel||calOpen)closeEditor();if(histOpen){histOpen=false;renderHist()}if(sysOpen)sysPanel(false)},0);
},true);
$('#more').addEventListener('click',async e=>{
 const b=e.target.closest('[data-m]');if(!b)return;closeMenu();const m=b.dataset.m;
 if(m==='dup'){await flush();try{const p=await Store.create(null,null,cur.id);plans.unshift(p);await openPlan(p.id);toast('Copied. You are now editing the copy.')}catch(err){toast(err.message)}}
 else if(m==='arch'){await flush();try{await Store.patch(cur.id,{archived:true});plans=plans.filter(p=>p.id!==cur.id);cur=null;if(plans.length)await openPlan(plans[0].id);else await newPlan(blank(),'Untitled plan');toast('Plan archived. Find it under Show archived in the sidebar.')}catch(err){toast(err.message)}}
 else if(m==='csvimp')openImport();
 else if(m==='impjson')ov('Import plan file','Paste a plan file downloaded from Relyk Chains (JSON). It opens as a new plan.','','imp');
 else if(m==='json')download('relyk-chains-'+fileSafe(S.title)+'.json',exportText());
 else if(m==='csv')download('relyk-chains-'+fileSafe(S.title)+'.csv',csv(),'text/csv');
 else if(m==='backup'){try{const all=await Store.exportAll();download('relyk-chains-backup-'+todayIso()+'.json',JSON.stringify(all))}catch(err){toast(err.message)}}
 else if(m==='sample')await newPlan(sample(),'Sample plan');
 else if(m==='unnudge'){const ls=S.items.flatMap(i=>i.deps.filter(l=>l.nudge));if(!ls.length){toast('No lines have been moved by hand.');return}mut(()=>ls.forEach(l=>delete l.nudge));toast(`${ls.length===1?'1 line is':ls.length+' lines are'} back on automatic routing. Undo brings ${ls.length===1?'it':'them'} back.`)}
});
$('#set').addEventListener('click',e=>{const b=e.target.closest('[data-set]');if(!b)return;closeMenu();if(b.dataset.set==='plan'){openCal(null);$('#c-ids')?.focus()}else sysPanel(true)});
$('#plans').addEventListener('click',async e=>{
 const u=e.target.closest('[data-unarch]');
 if(u){e.stopPropagation();try{await Store.patch(u.dataset.unarch,{archived:false});archList=archList.filter(p=>p.id!==u.dataset.unarch);plans=await Store.list(false);renderPlans();toast('Plan restored to the list.')}catch(err){toast(err.message)}return}
 const p=e.target.closest('[data-plan]');if(p&&(!cur||p.dataset.plan!==cur.id))openPlan(p.dataset.plan);else $('#app').classList.remove('railopen');
});
$('#plans').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.dataset&&e.target.dataset.plan){e.preventDefault();openPlan(e.target.dataset.plan)}});
$('#plan-q').addEventListener('input',renderPlans);
$('#show-arch').onclick=async()=>{showArch=!showArch;$('#rail-plans').open=true;if(showArch){try{archList=await Store.list(true)}catch(e){archList=[]}}renderPlans()};
$('#new-plan').onclick=async()=>{await newPlan(blank(),'Untitled plan');ttl.focus();ttl.select()};
$('#imp-file').onclick=()=>{$('#app').classList.remove('railopen');openImport()};
$('#me').addEventListener('change',()=>{LS.set('planner.user',$('#me').value.trim());toast('Name saved. Your next changes will show it in History.')});
$('#rail-tg').onclick=()=>$('#app').classList.toggle('railopen');
$('#scrim').onclick=()=>$('#app').classList.remove('railopen');
document.querySelector('.tabs').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(!b)return;view=b.dataset.view;if(view==='rel')relPage=null;tlReset=true;gsel=null;render();if(view==='grid')$('#gridv').focus({preventScroll:true})});
$('#rail-rel-l').addEventListener('click',e=>{const b=e.target.closest('[data-rp]');if(b)openRel(b.dataset.rp)});
// Collapsed sidebar sections, the map zoom, link tags, the Work breakdown width, the step width, the timeline height and the side panel widths are per-viewer preferences.
for(const d of document.querySelectorAll('.rsec[data-ls]')){if(LS.get(d.dataset.ls)==='0')d.open=false;d.addEventListener('toggle',()=>LS.set(d.dataset.ls,d.open?'1':'0'))}
mapZ=zClamp(parseFloat(LS.get('planner.mapzoom')));
tagsOn=LS.get('planner.tags')==='1';
{const v=parseFloat(LS.get('planner.lbw'));lbW=Number.isFinite(v)?Math.max(LBMIN,v):null}
{const v=parseFloat(LS.get('planner.stepw'));stDef=Number.isFinite(v)?stClamp(v):null}
{const v=parseFloat(LS.get('planner.tlh'));tlH=Number.isFinite(v)?Math.max(TLMIN,Math.round(v)):null}
for(const k in pnW){const v=parseFloat(LS.get('planner.'+k));pnW[k]=Number.isFinite(v)?Math.max(DRMIN,Math.round(v)):null;drApply(k)}
// System settings: per-viewer preferences that apply on every plan, kept in this browser and never
// in the plan. Theme: System (no data-theme) follows the OS live through CSS color-scheme; the
// inline script in index.html applies the saved choice before the first paint.
function setTheme(t){
 if(t!=='light'&&t!=='dark')t='system';const r=document.documentElement;
 if(t==='system')delete r.dataset.theme;else r.dataset.theme=t;
 for(const b of document.querySelectorAll('[data-thm]'))b.setAttribute('aria-pressed',String(b.dataset.thm===t));
}
setTheme(LS.get('planner.theme'));
function sysPanel(open){
 sysOpen=open;const p=$('#sysp');p.classList.toggle('open',open);if(!open){p.innerHTML='';return}
 if(histOpen){histOpen=false;renderHist()}
 if(sel||selRel||calOpen)closeEditor();
 p.innerHTML=`<div class="dh"><span>System settings</span><button class="x" data-sp="close" aria-label="Close system settings">×</button></div>
 <p class="dsay" style="margin-top:0">These apply to you, in this browser, on every plan. They are not saved in the plan, so your teammates keep their own.</p>
 <h3 id="thm-l">Theme</h3>
 <div class="seg" role="group" aria-labelledby="thm-l"><button data-thm="system">System</button><button data-thm="light">Light</button><button data-thm="dark">Dark</button></div>
 <p class="none" style="margin-top:6px">System follows your computer's light or dark setting.</p>`;
 setTheme(LS.get('planner.theme'));p.querySelector('[data-thm][aria-pressed=true]').focus();
}
$('#sysp').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.sp==='close'){sysPanel(false);$('#set-btn').focus()}
 else if(b.dataset.thm){setTheme(b.dataset.thm);LS.set('planner.theme',b.dataset.thm)}
});
$('#hist-btn').onclick=()=>{histOpen=!histOpen;if(histOpen&&sysOpen)sysPanel(false);if(histOpen&&(sel||selRel||calOpen))closeEditor();renderHist()};
$('#ver-btn').onclick=()=>{if(Store.mode!=='server'){toast('Named versions need the local server.');return}$('#vdn').value='';$('#vdl').hidden=false;$('#vdn').focus()};
$('#vd-close').onclick=()=>{$('#vdl').hidden=true};
$('#vd-save').onclick=async()=>{
 const note=$('#vdn').value.trim()||'Saved version';$('#vdl').hidden=true;await flush();
 try{const r=await Store.api('POST',`api/plans/${encodeURIComponent(cur.id)}/versions`,{note,base_rev:cur.rev});cur.rev=r.rev;toast('Version saved: '+note);if(histOpen){histTab='versions';renderHist()}}
 catch(err){if(err.status===409){conflicted=true;conflict(err.body)}else toast('Could not save the version: '+err.message)}
};
$('#vdn').addEventListener('keydown',e=>{if(e.key==='Enter')$('#vd-save').click()});
$('#cf-load').onclick=async()=>{$('#cfd').hidden=true;const id=cur.id;lastSaved=JSON.stringify(S);await openPlan(id)};
$('#cf-keep').onclick=async()=>{$('#cfd').hidden=true;await flush(true)};
const ro=new ResizeObserver(()=>{if(C&&Math.abs(views.clientWidth-lastVW)>2)renderView()});
ro.observe(views);
boot();
