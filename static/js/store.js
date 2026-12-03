// Relyk Chains: storage (LS, db), autosave, conflict dialog, plan list, boot().
// Classic script, no modules. Private to this file except the Store namespace it returns; other files use
// Store.name. Load-time code may use only earlier files' namespaces (AGENTS.md, Globals).
var Store=(()=>{
// ===================================================================== storage
const LS={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}};
const db={
 mode:'local',
 // signin: the server takes names from a sign-in proxy (--trust-user-header); who is the name it has for this browser.
 signin:false,who:'',
 async init(){if(/^https?:$/.test(location.protocol)){try{const r=await fetch('api/health',{cache:'no-store'});if(r.ok){const j=await r.json();if(j.ok){this.mode='server';this.ver=j.version||'';this.signin=j.signin===true;this.who=String(j.user||'')}}}catch(e){}}},
 user(){return this.signin?this.who:(LS.get('planner.user')||'').trim()||'me'},
 async api(method,url,body,hdr){
  const r=await fetch(url,{method,headers:{'Content-Type':'application/json','X-User':encodeURIComponent(this.user()),...hdr},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
  let j={};try{j=await r.json()}catch(e){}
  if(!r.ok){const e=new Error(j.error||('HTTP '+r.status));e.status=r.status;e.body=j;throw e}
  return j;
 },
 lidx(){try{return JSON.parse(LS.get('planner.index')||'[]')}catch(e){return []}},
 lput(idx){LS.set('planner.index',JSON.stringify(idx))},
 async list(arch){
  if(this.mode==='server')return this.api('GET','api/plans'+(arch?'?archived=1':''));
  return this.lidx().filter(p=>!!p.archived===!!arch).sort((a,b)=>b.updated-a.updated);
 },
 async get(id){
  if(this.mode==='server')return this.api('GET','api/plans/'+encodeURIComponent(id));
  const p=this.lidx().find(p=>p.id===id);if(!p)throw new Error('Plan not found');
  let d=null;try{d=JSON.parse(LS.get('planner.plan.'+id))}catch(e){}
  return {...p,data:d||Core.blank()};
 },
 async create(name,data,copyFrom){
  if(this.mode==='server')return this.api('POST','api/plans',{name,data,copy_from:copyFrom});
  let d=data;if(copyFrom){const src=await this.get(copyFrom);d=src.data;delete d.sample;name=name||('Copy of '+src.name)}
  d={...(d||Core.blank()),title:name||(d&&d.title)||'Untitled plan'};
  const id='p'+Core.nid(),now=Date.now()/1000,idx=this.lidx(),p={id,name:d.title,created:now,updated:now,updated_by:this.user(),rev:1,archived:false};
  // Straight to localStorage (not LS.set) so a full or private-mode store fails the save instead of reporting it saved.
  localStorage.setItem('planner.plan.'+id,JSON.stringify(d));idx.push(p);localStorage.setItem('planner.index',JSON.stringify(idx));return {...p,data:d};
 },
 async save(id,data,rev,force){
  if(this.mode==='server')return this.api('PUT','api/plans/'+encodeURIComponent(id),{data,base_rev:rev,force:!!force});
  const idx=this.lidx(),p=idx.find(p=>p.id===id);if(!p){const e=new Error('Plan not found');e.status=404;throw e}
  p.updated=Date.now()/1000;p.rev=(p.rev||0)+1;p.name=data.title;p.updated_by=this.user();
  localStorage.setItem('planner.plan.'+id,JSON.stringify(data));localStorage.setItem('planner.index',JSON.stringify(idx));return {rev:p.rev,updated:p.updated};
 },
 async patch(id,b){
  if(this.mode==='server')return this.api('PATCH','api/plans/'+encodeURIComponent(id),b);
  const idx=this.lidx(),p=idx.find(p=>p.id===id);if(p&&b.archived!==undefined)p.archived=!!b.archived;this.lput(idx);return p;
 },
 async exportAll(){
  if(this.mode==='server')return this.api('GET','api/export');
  const all=[];for(const p of [...this.lidx()])all.push(await this.get(p.id));return {exported:Date.now()/1000,plans:all};
 }
};
let cur=null,plans=[],archList=[],showArch=false,lastSaved='',saveT=0,histOpen=false,histTab='changes',relPage=null,gsel=null,gedit=null,lastVW=0;
// Autosave state. savingP: the save in flight, if any. conflicted: a 409 is waiting on the conflict dialog, so autosave
// holds until Keep mine (flush(true)) or Load theirs (openPlan). goneId: a plan the server says no longer exists.
let savingP=null,conflicted=false,goneId=null;
const tmFmt=ts=>{const d=new Date(ts*1000);return d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})};
const dtFmt=ts=>{const d=new Date(ts*1000);return d.toLocaleDateString([],{month:'short',day:'numeric'})+' '+tmFmt(ts)};
const ago=ts=>{const s=Date.now()/1000-ts;return s<60?'just now':s<3600?Math.floor(s/60)+'m ago':s<86400?Math.floor(s/3600)+'h ago':new Date(ts*1000).toLocaleDateString([],{month:'short',day:'numeric'})};
function setSave(t,cls,tip){const e=$('#save');e.textContent=t;e.title=tip||'';e.className='save'+(cls?' '+cls:'')}
function save(){
 if(!cur||conflicted||goneId===cur.id)return;const s=JSON.stringify(S);if(s===lastSaved)return;
 setSave('Unsaved changes','pend');clearTimeout(saveT);saveT=setTimeout(flush,900);
 const p=plans.find(p=>p.id===cur.id);if(p&&p.name!==S.title){p.name=S.title;renderPlans()}
}
// Resolves once S is saved (or the save failed): waits for a save already in flight, then saves what changed since.
async function flush(force){
 clearTimeout(saveT);
 while(savingP)await savingP;
 if(!cur||goneId===cur.id||(conflicted&&force!==true))return;
 const s=JSON.stringify(S);if(s===lastSaved&&force!==true)return;
 conflicted=false;savingP=saveNow(s,force===true);
 try{await savingP}finally{savingP=null}
}
async function saveNow(s,force){
 setSave('Saving…');const id=cur.id;let again=true;
 try{
  const r=await db.save(id,JSON.parse(s),cur.rev,force),ts=r.updated||Date.now()/1000;
  const p=plans.find(p=>p.id===id);if(p){p.updated=ts;p.updated_by=db.user()}
  if(cur&&cur.id===id){cur.rev=r.rev;cur.updated=ts;lastSaved=s;if(p)p.name=S.title;Core.dlgClose($('#cfd'));
   // A save with nothing new gets back the time of the last real change, which may be another day.
   const when=new Date(ts*1000).toDateString()===new Date().toDateString()?tmFmt(ts):dtFmt(ts);
   setSave((db.mode==='server'?'Saved ':'Saved in this browser ')+when,'ok');if(histOpen&&!r.unchanged)HistV.loadHist()}
  plans.sort((a,b)=>b.updated-a.updated);renderPlans();
 }catch(e){
  again=false;if(!cur||cur.id!==id)return;
  // Only view state was unsaved (a tab, a collapsed row): load their version, which keeps this page's view, not the dialog.
  if(e.status===409){if(!edited())setTimeout(poll);else if(!conflicted){conflicted=true;conflict(e.body)}}
  else if(e.status===404){goneId=id;setSave('Not saved: this plan no longer exists','err');Actions.toast('This plan was deleted or is no longer on the server. Export it from the menu to keep your changes.')}
  else if(!e.status||e.status>=500){setSave('Not saved: '+(e.message||'cannot reach the server')+'. Retrying…','err');saveT=setTimeout(flush,5000)}
  else setSave('Not saved: '+e.message,'err');
 }finally{if(again&&cur&&JSON.stringify(S)!==lastSaved)save()}
}
window.addEventListener('beforeunload',e=>{if(cur&&JSON.stringify(S)!==lastSaved){flush();e.preventDefault();e.returnValue=''}});
function conflict(b){
 Core.dlgOpen($('#cfd'),$('#cf-load'));
 $('#cft').textContent=`${b&&b.updated_by?b.updated_by:'Someone'} saved this plan${b&&b.updated?' at '+dtFmt(b.updated):''} after you opened it.`;
 setSave('Not saved: changed elsewhere','err');
}
async function openPlan(id){
 if(cur)await flush();
 let p;try{p=await db.get(id)}catch(e){Actions.toast('Could not open that plan: '+e.message);return false}
 conflicted=false;S=Core.norm(p.data)||Core.blank();if(!S.title)S.title=p.name;
 cur={id:p.id,rev:p.rev,name:p.name,archived:p.archived};view=S.view||'map';Wiring.fltLoad();Wiring.rowsLoad();
 Core.hist=[];sel=null;selRel=null;relPage=null;Core.calOpen=false;Core.focus=null;gsel=null;gedit=null;Core.tlReset=true;
 lastSaved=JSON.stringify(S);LS.set('planner.last',p.id);Sync.syncOpen();savedSay(p);behind=false;
 $('#app').classList.remove('railopen');render();renderPlans();if(histOpen)HistV.loadHist();
 return true;
}
// The save status for a version loaded from the server: when it was saved, and by whom in its tooltip.
function savedSay(p){
 setSave(p.updated?('Saved '+(new Date(p.updated*1000).toDateString()===new Date().toDateString()?tmFmt(p.updated):new Date(p.updated*1000).toLocaleDateString([],{month:'short',day:'numeric'}))):'','','Last saved '+(p.updated?dtFmt(p.updated):'')+(p.updated_by?' by '+p.updated_by:''));
}
// Other people's saves (#56). In server mode the page checks every POLL_MS while the tab is visible, and right away when
// it becomes visible again. The check is the plan list, which carries each plan's rev but no plan data, so one that
// finds nothing new costs a small query; the open plan itself is fetched only when its rev moved.
const POLL_MS=10000;
// Kept as they are on this page when someone else's version loads: the server's VIEW_KEYS, plus each item's collapsed.
const VIEW_KEYS=['view','relOpen','msCollapsed','extCollapsed','relCollapsed','tl','sample'];
// pollP: the check running, if any. behind: the server has a newer rev that waits until the user is done editing.
let pollT=0,pollP=null,behind=false;
function pollLater(){clearTimeout(pollT);if(db.mode==='server'&&document.visibilityState!=='hidden')pollT=setTimeout(poll,POLL_MS)}
// Resolves once the check, and any update it loads, is done. A check already running is shared, not doubled.
function poll(){
 clearTimeout(pollT);
 if(!pollP)pollP=pollRun().catch(()=>{}).finally(()=>{pollP=null;pollLater()});
 return pollP;
}
// A plan field (editor drawer, grid cell, plan name) has focus: a redraw now could overwrite what is being typed.
const typing=()=>{const a=document.activeElement;return !!a&&!!a.closest('#dr,#gridv,#ttl')&&a.matches('input:not([type=checkbox]):not([type=radio]),textarea,[contenteditable]')};
// The plan as the server compares saves, without view state (_view_strip in server.py).
const unview=s=>{const o={...s};for(const k of VIEW_KEYS)delete o[k];o.items=s.items.map(({collapsed,...i})=>i);return JSON.stringify(o)};
// Unsaved edits beyond view state.
const edited=()=>{const s=JSON.stringify(S);return s!==lastSaved&&unview(S)!==unview(JSON.parse(lastSaved))};
// Someone else's version waits while this page has edits of its own: unsaved ones go to autosave, which gets the 409 and
// the conflict dialog as before (merging them is #55), and a save in flight, a focused plan field or a drag finish first.
const busy=()=>!!savingP||conflicted||goneId===cur.id||edited()||typing()||!!Core.drag;
async function pollRun(){
 if(db.mode!=='server')return;
 const [list,arch]=await Promise.all([db.list(false),showArch?db.list(true):null]);
 plans=list;if(arch)archList=arch;
 {const c=cur&&plans.find(p=>p.id===cur.id);if(c)c.name=S.title}
 renderPlans();
 if(!cur)return;
 // An open plan missing from the list was archived, here or by someone else; it can still be edited.
 const id=cur.id,r=plans.find(p=>p.id===id)||(arch||await db.list(true)).find(p=>p.id===id);
 if(!r||!cur||cur.id!==id||!(r.rev>cur.rev))return;
 if(busy()){behind=true;return}
 const p=await db.get(id);
 if(!cur||cur.id!==id||!(p.rev>cur.rev))return;
 if(busy()){behind=true;return}
 pullIn(p);
}
// Loads someone else's version of the open plan, keeping what this page is looking at: view state in the plan, and the
// selection, editor, filters, zoom and scroll, which live outside it. Undo starts over, so it can't revert their changes.
function pullIn(p){
 const mine=S,n=Core.norm(p.data)||Core.blank(),col=new Map(mine.items.map(i=>[i.id,i.collapsed]));
 if(!n.title)n.title=p.name;
 // lastSaved is their version as stored, so view state that differs here is saved back as a view-only save.
 const theirs=JSON.stringify(n);
 for(const k of VIEW_KEYS){if(k in mine)n[k]=mine[k];else delete n[k]}
 for(const i of n.items)if(col.has(i.id))i.collapsed=col.get(i.id);
 const syncWas=JSON.stringify(mine.sync);
 S=n;cur.rev=p.rev;cur.name=p.name;cur.archived=p.archived;lastSaved=theirs;Core.hist=[];behind=false;
 render();savedSay(p);
 if(JSON.stringify(S.sync)!==syncWas)Sync.syncOpen();
 if(histOpen)HistV.loadHist();
 const who=p.updated_by&&p.updated_by!=='me'?p.updated_by+"'s":"someone else's";
 Actions.toast(`Updated with ${who} changes · ${tmFmt(p.updated||Date.now()/1000)}`);
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')clearTimeout(pollT);else poll()});
// Leaving a plan field loads a version that waited for it.
document.addEventListener('focusout',e=>{if(behind&&e.target instanceof Element&&e.target.closest('#dr,#gridv,#ttl'))setTimeout(poll)});
function renderPlans(){
 const qv=$('#plan-q').value.trim().toLowerCase(),list=(showArch?archList:plans).filter(p=>!qv||String(p.name).toLowerCase().includes(qv));
 Core.redraw($('#plans'),list.map(p=>Core.railRow({tag:'div',on:cur&&p.id===cur.id,attrs:` data-plan="${esc(p.id)}" role="button" tabindex="0" title="${esc(p.name)}"`,dot:'pdot',name:esc(p.name)||'Untitled plan',trail:esc(ago(p.updated)),extra:showArch?`<button class="btn sm pa" data-unarch="${esc(p.id)}">Restore</button>`:''})).join('')||`<p class="pe">${showArch?'No archived plans.':qv?'No plans match.':'No plans yet.'}</p>`);
 $('#plans-h').textContent=showArch?'Archived plans':'Plans';$('#plans-n').textContent=(showArch?archList:plans).length;
 {const b=$('#show-arch'),l=showArch?'Back to plans':'Show archived plans';b.setAttribute('aria-pressed',showArch);b.setAttribute('aria-label',l);b.title=l}
 connSet();
 $('#hist-btn').disabled=false;
}
// Where plans are kept: one line in the account menu and in Settings (every .conn), plus Settings' longer note.
function connSet(){
 const sv=db.mode==='server';
 for(const c of document.querySelectorAll('.conn')){c.classList.toggle('off',!sv);c.innerHTML=icn(sv?'server':'alert')+(sv?'Saved on the local server':'Saved in this browser only');c.title=sv?'Plans, versions and the change log are kept in planner.db':'Run server.py to keep plans on disk with versions and history'}
 $('#ap-store').textContent=sv?`In planner.db, with every version and the change log, on the server${db.ver?' '+db.ver:''} at ${location.host}.`:'No versions or history, and clearing the browser\'s data deletes them. Run server.py to keep plans on disk.';
}
async function newPlan(data,name){
 await flush();
 try{const p=await db.create(name||data?.title||'Untitled plan',data||Core.blank());plans.unshift(p);await openPlan(p.id);return p}catch(e){Actions.toast('Could not create the plan: '+e.message)}
}
async function boot(){
 await db.init();
 if(!db.signin&&!LS.get('planner.user')&&!LS.get('planner.namehint')&&db.mode==='server')setTimeout(()=>{LS.set('planner.namehint','1');Actions.toast('Add your name at the foot of the sidebar so history shows who changed what.')},600);
 Wiring.meLoad();
 // Seed only a list that loaded and is empty: a failed load must not add another sample plan to the server.
 let listed=true;try{plans=await db.list(false)}catch(e){plans=[];listed=false;Actions.toast('Could not load the plan list: '+e.message)}
 if(listed&&!plans.length){
  let legacy=null;try{legacy=Core.norm(JSON.parse(LS.get('depmap.v3')))}catch(e){}
  try{
   if(legacy&&!legacy.sample)await db.create(legacy.title||'My plan',legacy);
   await db.create('Sample plan',Core.sample());
   plans=await db.list(false);
  }catch(e){Actions.toast('Could not create the first plan: '+e.message)}
 }
 renderPlans();
 const last=LS.get('planner.last');
 if(plans.length)await openPlan((plans.find(p=>p.id===last)||plans[0]).id);
 pollLater();
}
function download(name,text,type){
 // CSV gets a UTF-8 BOM so Excel reads non-ASCII names correctly.
 const body=/csv/.test(type||'')?'\ufeff'+text:text;
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([body],{type:type||'application/json'}));a.download=name;document.body.appendChild(a);a.click();
 setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}
const fileSafe=s=>String(s||'plan').replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-').slice(0,60)||'plan';
const ns={
 ago,boot,conflict,connSet,db,download,dtFmt,fileSafe,flush,LS,newPlan,openPlan,poll,renderPlans,save,
 // State: other files read and set these through the namespace.
 get archList(){return archList},set archList(v){archList=v},
 get conflicted(){return conflicted},set conflicted(v){conflicted=v},get cur(){return cur},set cur(v){cur=v},
 get gedit(){return gedit},set gedit(v){gedit=v},get gsel(){return gsel},set gsel(v){gsel=v},
 get histOpen(){return histOpen},set histOpen(v){histOpen=v},get histTab(){return histTab},set histTab(v){histTab=v},
 get lastSaved(){return lastSaved},set lastSaved(v){lastSaved=v},get lastVW(){return lastVW},set lastVW(v){lastVW=v},
 get plans(){return plans},set plans(v){plans=v},get relPage(){return relPage},set relPage(v){relPage=v},
 get showArch(){return showArch},set showArch(v){showArch=v}
};
return /** @type {Closed<typeof ns>} */(ns);
})();
