// Relyk Chains: the editor drawer (renderDrawer, closeEditor) and soft().
// Classic script, no modules. Private to this file except the Editor namespace it returns; other files use
// Editor.name. Load-time code may use only earlier files' namespaces (AGENTS.md, Globals).
var Editor=(()=>{
// Editor sections (decision 40): everything past an item's primary fields sits in a collapsed section whose open state
// is kept per viewer (planner.edsec; More options keeps planner.edmore). Its summary names what is set inside, so nothing
// set is out of sight. edLk: link cards opened to edit (item>link); edPick: the item whose Add link picker is open.
let edSec=null,edLk=new Set(),edPick=null;
const edSecs=()=>{if(!edSec){try{edSec=JSON.parse(Store.LS.get('planner.edsec')||'{}')||{}}catch(e){edSec={}}}return edSec};
const edOpen=k=>k==='more'?Store.LS.get('planner.edmore')==='1':!!edSecs()[k];
const edBox=(k,title,body,say)=>`<details class="more" data-sec="${k}"${k==='more'?' id="ed-more"':''}${edOpen(k)?' open':''}><summary>${icn('chev-right','cv')}<span class="edl">${title}</span>${say?` <span class="muted">· ${say}</span>`:''}</summary>${body}</details>`;
function calForm(){
 const k=S.itemIds==='key',a=Core.okUrl(S.ticketUrl),ex=S.items.map(Core.tkKey).find(x=>x&&!Core.okUrl(x))||'UDM-123';
 return `${Core.panelHd('Plan settings','data-act="close"','Close plan settings')}
 <p class="dsay scope">${icn('info')}<span>For everyone on this plan. Your own name, theme and map preferences are in <button class="lnk inl" data-appset>Settings</button> at the foot of the sidebar.</span></p>
 <p class="dsay">Late starts, overdue work and risks are worked out as of the status date.</p>
 <label class="field">Status date${S.cal.asof?'':`<span class="muted"> · blank, so today (${Core.fd(Core.dn(Core.todayIso()))})</span>`}<input id="c-asof" data-cf="asof" type="date" value="${esc(S.cal.asof)}"></label><p class="hint">${S.cal.asof?'<button class="lnk" data-act="asof-today">Use today instead</button>':'Leave it blank to follow today\'s date.'}</p>
 <label class="field">Item IDs<select id="c-ids" data-pf="itemIds"><option value="outline"${k?'':' selected'}>Outline numbers (1.2.3)</option><option value="key"${k?' selected':''}>Ticket keys (UDM-123)</option></select></label><p class="hint">With ticket keys, features and tasks show their ticket key in place of the outline number. Ones without a key keep their number. Objectives, milestones and external items always keep theirs.</p>
 <label class="field">Ticket link address<input id="c-tku" data-pf="ticketUrl" type="url" value="${esc(S.ticketUrl)}"${S.ticketUrl&&!a?' aria-invalid="true"':''} placeholder="e.g. https://jira.example/browse/" autocomplete="off"></label><p class="hint">${a?`Ticket keys open in a new tab. ${esc(ex)} opens ${esc(a+encodeURIComponent(ex))}`:S.ticketUrl?'<span class="ferr">Only http:// and https:// addresses work.</span> Ticket keys stay plain text until this is fixed':'With an address, each ticket key becomes a link to the address plus the key. Leave it blank to keep keys as plain text'}. An item\'s link override always wins.</p>
 ${mapSet()}${Sync.syncSet()}`;
}
// The map's layout settings (#53): task box width and label, and the steps' own widths.
function mapSet(){
 const tw=S.taskW,kl=S.taskLabel==='key',n=Object.keys(S.stepW||{}).length;
 return `<h3>Map layout</h3><label class="field" style="margin-top:0">Task box width<select id="c-tw" data-pf="taskW"><option value="fill"${tw?'':' selected'}>Fill the step</option><option value="fixed"${tw?' selected':''}>Fixed</option></select></label>${tw?`<label class="field">Width in pixels<input id="c-twpx" data-pf="taskWpx" type="number" min="${Core.TWMIN}" max="${Core.TWMAX}" step="10" inputmode="numeric" value="${tw}"></label>`:''}<p class="hint">${tw?`Every task bar on the map is ${tw}px wide (${Core.TWMIN} to ${Core.TWMAX}), at the start of its step. Widen a step to make room for lines after its bars.`:'Task bars on the map stretch to the width of their step.'}</p>
 <label class="field">Task box shows<select id="c-tl" data-pf="taskLabel"><option value="full"${kl?'':' selected'}>ID and name</option><option value="key"${kl?' selected':''}>Ticket key only</option></select></label><p class="hint">${kl?'Task bars on the map show just their ticket key, or their ID when they have no key. The name is in the bar\'s tooltip and everywhere else.':'Task bars on the map show their ID and name.'}</p>
 <div class="field">Step widths</div><p class="hint">${n?`${n} ${n===1?'step has its':'steps have their'} own width. `:'Every step uses the default width. '}Drag a step's right edge on the map to resize just that step, or Shift+drag to resize all of them.</p><div class="btns"><button class="btn" data-act="st-reset"${n?'':' disabled'}>Reset step widths</button></div>`;
}
// Link override for an item's ticket, and a line that opens the ticket (or says why it can't).
// tkSay() is also called while typing, so the line keeps up with the key and override fields.
const urlBad=it=>{const v=String(it.url||'').trim();return !!v&&!Core.okUrl(v)};
function tkSay(it){
 const u=Core.tkUrl(it),k=Core.tkKey(it);
 return urlBad(it)?'<span class="ferr">Only http:// and https:// links work.</span>':u?`<a class="tkl" href="${esc(u)}" target="_blank" rel="noopener noreferrer">Open ${k?esc(k):'ticket'} in a new tab</a>`:k?'Set a ticket link address in <button class="lnk inl" data-cal="0">plan settings</button>, or a link override here, to open this ticket from the plan.':'Leave it blank to use the plan\'s ticket link address.';
}
const tkField=it=>`<label class="field">Link override<input id="f-url" data-f="url" type="url" value="${esc(it.url)}"${urlBad(it)?' aria-invalid="true"':''} placeholder="Optional full https:// link" autocomplete="off"></label><p class="hint" id="f-tkl">${tkSay(it)}</p>`;
function openCal(k){sel=null;selRel=null;Core.calOpen=true;render();if(k){const el=document.getElementById('srow-'+k);if(el)el.scrollIntoView({block:'nearest'})}}
const icon=d=>MapV.kindGlyph(map[d]);
const nameOf=d=>`${esc(C.lbl[d])} ${esc(map[d].name)}`;
// An item as a chip (docs/DESIGN.md, Item chip): its status shape (for milestones and externals, or every kind with all;
// pre replaces it), its ID and name opening it, then an optional link tag for link l and trailing html meta.
const ltag=l=>`<i class="tp ${l.type}${l.st==='blocked'?' bk':''}" title="${Core.TYPES[l.type]}">${esc(Core.tag(l))}</i>`;
// A feature's state as a status dot, so feature rows line up with task rows in item lists.
const featDot=f=>`<span class="dot ${MapV.featDone(f)?'done':MapV.featLate(f)?'blocked':Core.tasksUnder(f).some(t=>t.status==='doing'||t.status==='done')?'doing':''}"></span>`;
const itemChip=(d,o={})=>`<span class="irow">${o.pre??(o.all||C.isP(d)?icon(d):'')}<button class="lnk" data-go="${esc(d)}">${nameOf(d)}</button>${o.l?ltag(o.l):''}${o.meta||''}</span>`;
const relOpts=(cur,first)=>first+S.releases.map(r=>`<option value="${esc(r.id)}"${cur===r.id?' selected':''}>${esc(r.name)||'Untitled release'}</option>`).join('');
function sayLink(n,l){
 const me=esc(C.lbl[n.id]),it=esc(C.lbl[l.id]),lg=l.lag?`, ${l.lag>0?'plus':'minus'} ${Math.abs(l.lag)} ${Math.abs(l.lag)===1?'step':'steps'}`:'',pv=C.isX(l.id)?'is delivered':l.type[0]==='S'?'has started':'finishes';
 if(n.type==='ms')return `${me} is reached only after ${it} ${pv}${lg}.`;
 if(n.type==='ext')return `${me} can be delivered only after ${it} ${pv}${lg}.`;
 const v=l.type[1]==='S'?'starts'+(l.type[0]==='S'&&!C.isX(l.id)?' once':' after'):'can finish only '+(l.type[0]==='S'&&!C.isX(l.id)?'once':'after');
 return `${n.type==='feat'?'Every task in '+me:me} ${v} ${it} ${pv}${lg}.`;
}
// A link as one row (its item, type tag, state, edit and remove); its type, lag, status and note open under it on Edit.
function depCard(n,l){
 const s=Core.linkState(l),bk=l.st==='blocked',id=esc(l.id),on=edLk.has(n.id+'>'+l.id);
 return `<div class="dep ${l.type}${bk?' bk':''}" id="dep-${id}"><div class="dtop">${icon(l.id)}<button class="lnk" data-go="${id}">${nameOf(l.id)}</button><i class="tp ${l.type}${bk?' bk':''}">${esc(l.type+Core.lagTxt(l))}</i><span class="dst ${s.toLowerCase()}">${s}</span><button class="btn icon sm dlk" id="dlo-${id}" data-lko="${id}" aria-expanded="${on}" aria-controls="dlk-${id}" aria-label="Edit the link to ${esc(C.lbl[l.id])}" title="Type, lag, status and note">${icn('chev-down','cv')}</button><button class="btn icon sm danger" data-rmdep="${id}" aria-label="Remove link to ${esc(C.lbl[l.id])}" title="Remove link">${icn('x')}</button></div>
 ${!on&&l.note?`<p class="dnote">${esc(l.note)}</p>`:''}<div class="dbody" id="dlk-${id}"${on?'':' hidden'}>
 <div class="drow"><label>Type<select id="lt-${id}" data-lk="${id}" data-lf="type">${Object.entries(Core.TYPES).map(([k,v])=>`<option value="${k}"${l.type===k?' selected':''}>${k}: ${v}</option>`).join('')}</select></label><label>Lag<input id="lg-${id}" data-lk="${id}" data-lf="lag" type="number" min="-9" max="9" step="1" inputmode="numeric" value="${l.lag}"></label><label>Link status<select id="ls-${id}" data-lk="${id}" data-lf="st"><option value="auto"${bk?'':' selected'}>Automatic</option><option value="blocked"${bk?' selected':''}>Blocked</option></select></label></div>
 <p class="dsay">${sayLink(n,l)}</p>
 <label class="field">Note<input id="ln-${id}" data-lk="${id}" data-lf="note" value="${esc(l.note)}" placeholder="${bk?'What is blocking this handoff?':'Handoff details, ticket link'}"></label>${l.nudge?`<p class="hint">Line position: adjusted · <button class="lnk inl" data-unnudge="${id}" aria-label="Reset the line position of the link to ${esc(C.lbl[l.id])}">Reset</button></p>`:''}</div></div>`;
}
function pickList(it){
 const base=it.type==='feat'?Core.tasksUnder(it).map(t=>t.id):[it.id],bs=new Set(base),down=Core.downOf(base),ql=Core.q.trim().toLowerCase();
 const list=[...C.mss,...C.exts,...C.order].filter(t=>t.id!==it.id&&!bs.has(t.id)&&(!ql||(C.lbl[t.id]+' '+C.code[t.id]+' '+t.name).toLowerCase().includes(ql)));
 if(!list.length)return '<p class="empty">Nothing matches.</p>';
 return list.map(t=>{const loop=down.has(t.id);return Core.checkRow(`pk${loop?' off':''}`,`data-dep="${esc(t.id)}"${it.deps.some(l=>l.id===t.id)?' checked':''}${loop?' disabled':''}`,`<span class="cd">${esc(C.lbl[t.id])}</span><span class="nm">${esc(t.name)}</span>${loop?'<em>would loop</em>':''}`)}).join('');
}
// Links in, as rows, then one Add link button that opens the search picker (which also unticks links), then links out.
function depBlock(it,title,say=''){
 const ls=C.own(it),inh=it.type==='task'?C.links(it).filter(l=>!it.deps.includes(l)):[],out=C.succL[it.id]||[],on=edPick===it.id;
 return `<h3>${title} <span>${ls.length}</span></h3>${say&&ls.length?`<p class="hint">${say}</p>`:''}<div class="ilist">${ls.map(l=>depCard(it,l)).join('')||(inh.length?'':'<p class="muted">None yet.</p>')}</div>${inh.length?`<p class="hint">From feature ${esc(C.lbl[it.parent])} (edit there):</p><div class="ilist">${inh.map(l=>itemChip(l.id,{all:true,l})).join('')}</div>`:''}
 <div class="btns"><button class="btn sm" id="f-pick" data-act="pick" aria-expanded="${on}"${on?' aria-controls="pickw"':''}>${icn(on?'chev-up':'plus')}${on?'Close link search':'Add link'}</button></div>
 ${on?`<div id="pickw" class="pickw"><span class="srch">${icn('search')}<input id="f-q" type="search" aria-label="Find a task, milestone or external item to link" placeholder="Search tasks, milestones, external" value="${esc(Core.q)}" autocomplete="off"></span><div id="pick" class="pick">${pickList(it)}</div><p class="hint">Tick to link, untick to remove. New links start as FS.</p></div>`:''}
 ${it.type==='feat'?'':`<h3>Unlocks <span>${out.length}</span></h3><div class="ilist">${out.map(({n,l})=>itemChip(n.id,{all:true,l})).join('')||'<p class="muted">Nothing waits on this yet.</p>'}</div>`}`;
}
const heldBy=id=>[...Core.upOf([id])].filter(d=>C.eff[d]==='blocked');
const heldTxt=list=>list.length?`<br>Held up by: ${list.map(d=>`<button class="lnk inl bad" data-go="${esc(d)}">${nameOf(d)}</button>`).join(', ')}`:'';
function renderDrawer(){
 const it=sel&&map[sel],rx=selRel&&C.rel.find(x=>x.r.id===selRel);
 if(!it&&!rx&&!Core.calOpen){Core.dr.classList.remove('open');Core.dr.innerHTML='';return}
 const ae=document.activeElement,aa=Core.dr.contains(ae)&&ae.dataset.act;
 let h='';
 if(Core.calOpen)h=calForm();
 else if(rx){
  const r=rx.r,pct=rx.ts.length?Math.round(rx.done/rx.ts.length*100):0;
  // What's left to release it (#70): each part lists its items under the box when clicked (relLst); "Hide the rest" (relHide) is for the map.
  const lp=Views.relLeft(rx),lk=Core.relLst&&Core.relLst[0]===r.id&&lp.some(p=>p.k===Core.relLst[1])?Core.relLst[1]:'',lc=d=>itemChip(d,{all:true});
  h=`${Core.panelHd('Release','data-act="close"','Close editor')}
  <div class="info${rx.ts.length&&!lp.length?' ready':''}">${!rx.ts.length?'<b>No tasks yet</b>. Assign a feature or task to this release to see what is left.':lp.length?`<b>Left to release:</b> ${lp.map(p=>`<button class="lnk rlp" id="rl-${p.k}" data-rl="${p.k}" aria-expanded="${p.k===lk}">${p.t}</button>`).join(' · ')}`:r.status==='released'?'<b>Released</b>. Every task in it is done.':'<b>Ready to release</b>. Every task in it is done and nothing it waits on is still open.'}</div>
  ${lk?`<div class="ilist">${rx[lk].map(lc).join('')}</div>`:''}
  ${view==='map'&&rx.ts.length?`${Core.checkRow('pk rhd',`id="f-rhide"${Core.relHide===r.id?' checked':''}`,'<span class="nm">Hide the rest</span>')}<p class="hint">Shows only the rows with this release's work and what it waits on, until you close the release.</p>`:''}
  <label class="field">Name<input id="f-name" data-rf="name" value="${esc(r.name)}"></label>
  <div class="two"><label class="field">Target<input id="f-target" data-rf="target" value="${esc(r.target)}" placeholder="e.g. end of PI or a date"></label><label class="field">Status<select id="f-rstatus" data-rf="status">${Object.entries(Core.RST).map(([v,l])=>`<option value="${v}"${r.status===v?' selected':''}>${l}</option>`).join('')}</select></label></div>
  <label class="field">Due date<input id="f-rdue" data-rf="due" type="date" value="${esc(r.due)}"></label>${rx.land?Actions.relGateRow(rx):''}${Views.relSay(rx)}
  <div class="info"><b>${rx.done} of ${rx.ts.length} tasks done (${pct}%)</b>${rx.land?`<br>Last task lands after step ${rx.land}.`:''}${rx.blk?`<br>${rx.blk} blocked or held up by a blocker.`:''}</div>
  <h3>Features <span>${rx.feats.length}</span></h3><div class="ilist">${rx.feats.map(d=>itemChip(d,{pre:featDot(map[d])})).join('')||'<p class="muted">Assign a feature from its editor.</p>'}</div>
  <h3>Tasks <span>${rx.ts.length}</span></h3><div class="ilist">${rx.ts.map(t=>lc(t.id)).join('')||'<p class="muted">No tasks yet.</p>'}</div>
  <h3>Needed from outside <span>${rx.up.length}</span></h3><div class="ilist">${rx.up.map(lc).join('')||'<p class="muted">This release depends only on its own work.</p>'}</div>${rx.xt.length?`<h3>Waiting on external teams <span>${rx.xt.length}</span></h3><div class="ilist">${rx.xt.map(d=>itemChip(d)).join('')}</div>`:''}
  <label class="field">Notes<textarea id="f-notes" data-rf="notes" placeholder="Scope, release criteria, links">${esc(r.notes)}</textarea></label>
  <div class="acts"><button class="btn danger" data-act="del-rel">Delete release</button></div>`;
 }else{
  // pm: Priority rows on the map (#73), where a task's Move up and Move down step through the priority order (prioMove).
  const kind=Core.KIND[it.type],pm=view==='map'&&Core.prioRows&&it.type==='task';
  // Primary fields first: name, status, owner, dates, then links. The rest sits in collapsed sections (edBox), each
  // remembered per viewer; More options holds the rarely used ones (link override, pinned step, Show under).
  const mo=[],more=[],hasTk=['task','feat','obj','ext'].includes(it.type),ext=it.type==='ext';
  if(hasTk){more.push(tkField(it));if(Core.okUrl(it.url)||String(it.url||'').trim())mo.push('link override')}
  if(it.type==='task'){more.push(`<label class="field">Pinned to step<input id="f-earliest" data-f="earliest" type="number" min="1" inputmode="numeric" value="${esc(it.earliest||'')}" placeholder="Auto"></label><p class="hint">Keeps it at this step or later.</p>`);if(it.earliest)mo.push('pinned to step '+it.earliest)}
  if(it.type==='ms'||ext){more.push(Actions.underRow(it));if(it.parent)mo.push('shown under '+esc(C.lbl[it.parent]||''))}
  const owner=`<label class="field">${ext?'Contact':'Owner'}<input id="f-owner" data-f="owner" value="${esc(it.owner)}" placeholder="${ext?'Who to ask on their side':'Unassigned'}"></label>`;
  const key=`<label class="field">Ticket key<input id="f-key" data-f="key" value="${esc(it.key||'')}" placeholder="e.g. UDM-1031"></label>`,kk=String(it.key||'').trim();
  const opt=(v,l,on)=>`<option value="${v}"${on?' selected':''}>${l}</option>`;
  const side=[];
  h=`${Core.panelHd(`${kind} ${esc(C.lbl[it.id]||'')}`,'data-act="close"','Close editor')}
  <label class="field">Name<input id="f-name" data-f="name" value="${esc(it.name)}"></label>`;
  if(it.type==='task'){
   const s=C.step[it.id],ef=C.eff[it.id],ls=C.links(it);
   const sw=ls.filter(l=>l.type[1]==='S'&&!C.sat(l)),fw=ls.filter(l=>l.type[1]==='F'&&!C.sat(l)),bl=ls.filter(l=>l.st==='blocked');
   const feats=S.items.filter(f=>f.type==='feat'&&C.lbl[f.id]).map(f=>`<option value="${esc(f.id)}"${f.id===it.parent?' selected':''}>${esc(C.lbl[f.id])} ${esc(f.name)}</option>`).join('');
   const frn=S.releases.find(r=>r.id===map[it.parent]?.rel)?.name,orn=it.rel&&it.rel!=='-'?S.releases.find(r=>r.id===it.rel)?.name:'';
   const w=C.warn[it.id]||[],rk=C.rank[it.id];
   h+=`<div class="two"><label class="field">Status<select id="f-status" data-f="status">${[['todo','Not started'],['doing','In progress'],['done','Done'],['blocked','Blocked']].map(([v,l])=>opt(v,l,it.status===v)).join('')}</select></label>${owner}</div>
   <div class="info ${ef}"><b>Step ${s} of ${C.N}</b>. ${Core.LBL[ef]}${ef==='blocked'&&it.blocker.trim()?`: ${esc(it.blocker)}`:''}${bl.length?`<br>Blocked link${bl.length>1?'s':''}: ${bl.map(l=>`${esc(C.lbl[l.id])}${l.note?` (${esc(l.note)})`:''}`).join(', ')}`:''}${sw.length&&it.status!=='done'?`<br>Can't start until: ${sw.map(l=>esc(C.lbl[l.id])+' '+(C.isX(l.id)?'is delivered':l.type[0]==='S'?'starts':'finishes')).join(', ')}`:''}${fw.length&&it.status!=='done'?`<br>Can't finish until: ${fw.map(l=>esc(C.lbl[l.id])+' '+(C.isX(l.id)?'is delivered':l.type[0]==='S'?'starts':'finishes')).join(', ')}`:''}${ef==='done'?'':heldTxt(heldBy(it.id))+Core.lateTxt(it.id)}${C.crit.has(it.id)?'<br>On the critical path.':''}</div>
   ${w.length?`<div class="info warn">Status breaks ${w.length===1?'a link':w.length+' links'}: ${w.map(l=>`this is ${l.type[1]==='S'?'started':'done'} but ${esc(C.lbl[l.id])} has not ${l.type[0]==='S'?'started':'finished'} (${l.type})`).join('; ')}.</div>`:''}
   <div class="two"><label class="field">Start by<input id="f-startBy" data-f="startBy" type="date" value="${esc(it.startBy)}"></label><label class="field">Due<input id="f-due" data-f="due" type="date" value="${esc(it.due)}"></label></div>${MapV.dateSay(it)}
   ${depBlock(it,'Depends on')}`;
   side.push(edBox('det','Details',`${key}
   <div class="two"><label class="field">Feature<select id="f-parent" data-f="parent">${feats}</select></label><label class="field">Release<select id="f-rel" data-f="rel">${relOpts(it.rel,`<option value="">Same as feature (${frn?esc(frn):'none'})</option><option value="-"${it.rel==='-'?' selected':''}>No release</option>`)}</select></label></div>
   <div class="two"><label class="field">Priority<input id="f-prio" type="number" min="1" step="1" inputmode="numeric" value="${rk||''}" placeholder="Not prioritized" aria-describedby="f-prioh"></label><label class="field">External blocker<input id="f-blocker" data-f="blocker" value="${esc(it.blocker)}" placeholder="Outside this plan"></label></div><p class="hint" id="f-prioh">${rk?`${rk} of ${Object.keys(C.rank).length} prioritized. `:''}Priority 1 comes first; blank takes it off the list.</p>`,
    [kk&&esc(kk),orn&&esc(orn),it.rel==='-'&&'no release',rk&&'priority '+rk,it.blocker.trim()&&'blocker'].filter(Boolean).join(', ')));
   side.push(edBox('step','Step and dates',`${Actions.moveRow(it)}<div class="two"><label class="field">Started<input id="f-startedOn" data-f="startedOn" type="date" value="${esc(it.startedOn)}"></label><label class="field">Done<input id="f-doneOn" data-f="doneOn" type="date" value="${esc(it.doneOn)}"></label></div><p class="hint">Filled in when the status changes.</p>`,
    ['step '+s,it.startedOn&&'started '+Core.fd(Core.dn(it.startedOn)),it.doneOn&&'done '+Core.fd(Core.dn(it.doneOn))].filter(Boolean).join(', ')));
  }else if(it.type==='ms'){
   const ls=C.links(it),dd=ls.filter(C.sat).length,ef=C.eff[it.id];
   h+=`<div class="two"><label class="field">Reached<select id="f-status" data-f="status">${opt('todo','When links are met',it.status!=='done')}${opt('done','Mark as reached',it.status==='done')}</select></label>${owner}</div>
   <div class="info${Core.held(it.id)?' blocked':''}"><b>Gate after step ${C.step[it.id]}</b>. ${ef==='reached'?(it.status==='done'?'Marked as reached':'Reached: every link is satisfied'):ls.length?`Open: ${dd} of ${ls.length} links satisfied`:'Open: add what it requires, or mark it reached'}.${ef==='reached'?'':heldTxt(heldBy(it.id))+Core.lateTxt(it.id)}${C.crit.has(it.id)?'<br>On the critical path.':''}</div>
   <div class="two"><label class="field">Target<input id="f-target" data-f="target" value="${esc(it.target)}" placeholder="e.g. sprint 3"></label><label class="field">Due date<input id="f-due" data-f="due" type="date" value="${esc(it.due)}"></label></div>${MapV.dateSay(it)}
   ${depBlock(it,'Requires')}`;
   side.push(edBox('step','Gate',Actions.gateRow(it),it.gate?'pinned':''));
  }else if(ext){
   const ef=C.eff[it.id],f=C.df[it.id]||{},out=C.succ[it.id]||[];
   h+=`<div class="two"><label class="field">Status<select id="f-status" data-f="status">${Core.XS.map(([v,l])=>opt(v,l,it.status===v)).join('')}</select></label><label class="field">Expected date<input id="f-due" data-f="due" type="date" value="${esc(it.due)}"></label></div>
   <div class="info${ef==='blocked'?' blocked':''}"><b>${Core.LBL[ef]}</b>${it.due?`. Expected ${Core.fd(Core.dn(it.due))}`:''}.${ef!=='delivered'?`<br>${out.length} ${out.length===1?'item waits':'items wait'} on this until it is delivered.`:''}${f.od?`<br><b class="ltc">Overdue by ${Core.days(f.od)}</b>.`:''}${f.rk&&!f.their?`<br><b class="ltc">At risk:</b> ${Core.rkTxt(f)}.`:''}${ef==='delivered'?'':heldTxt(heldBy(it.id))+Core.lateTxt(it.id)}${C.crit.has(it.id)?'<br>On the critical path.':''}</div>
   <div class="two"><label class="field">Team<input id="f-team" data-f="team" value="${esc(it.team)}" placeholder="e.g. Platform team"></label>${owner}</div>
   ${depBlock(it,'Needs from us first')}`;
   side.push(edBox('det','Details',`<div class="two"><label class="field">Their ticket or link<input id="f-ref" data-f="ref" value="${esc(it.ref)}" placeholder="e.g. PLAT-412"></label><label class="field">Delivered on<input id="f-doneOn" data-f="doneOn" type="date" value="${esc(it.doneOn)}"></label></div>`,
    [it.ref&&esc(it.ref),it.doneOn&&'delivered '+Core.fd(Core.dn(it.doneOn))].filter(Boolean).join(', ')));
   side.push(edBox('step','Gate',Actions.gateRow(it),it.gate?'pinned':''));
  }else if(it.type==='feat'){
   const ts=Core.tasksUnder(it),ss=ts.map(t=>C.step[t.id]),own=new Set(ts.map(t=>t.id));
   const waits=[...new Set(ts.flatMap(t=>Core.ids(t)).filter(d=>!own.has(d)).map(d=>C.isP(d)?d:map[d].parent))];
   const feeds=[...new Set(ts.flatMap(t=>C.succ[t.id]||[]).filter(d=>!own.has(d)).map(d=>C.isP(d)?d:map[d].parent))];
   const over=ts.filter(t=>t.rel).length;
   h+=`<div class="two">${owner}<label class="field">Release<select id="f-rel" data-f="rel">${relOpts(it.rel,'<option value="">No release</option>')}</select></label></div>${over?`<p class="hint">${over} ${over===1?'task sets':'tasks set'} its own release.</p>`:''}
   <div class="info"><b>${ts.length} ${ts.length===1?'task':'tasks'}</b>${ts.length?`, steps ${Math.min(...ss)} to ${Math.max(...ss)}, ${ts.filter(t=>t.status==='done').length} done`:''}</div>
   <div class="btns"><button class="btn sm" data-act="add-task">${icn('plus')}Add task</button></div>
   ${depBlock(it,'Feature depends on','Every task in it waits on these.')}`;
   side.push(edBox('flow','Waits on and feeds',`<h3>Waits on, all tasks <span>${waits.length}</span></h3><div class="ilist">${waits.map(d=>itemChip(d)).join('')||'<p class="muted">No outside dependencies.</p>'}</div>
   <h3>Feeds <span>${feeds.length}</span></h3><div class="ilist">${feeds.map(d=>itemChip(d)).join('')||'<p class="muted">Nothing outside this feature waits on it.</p>'}</div>`,`waits on ${waits.length}, feeds ${feeds.length}`));
   side.push(edBox('det','Details',`${key}<div class="field">Color<div class="sws" role="group" aria-label="Feature color">${MapV.PAL.map(c=>`<button class="sw2${MapV.palNow(it.color)===c?' on':''}" data-col="${c}" style="background:${c}" aria-label="Color ${c}" aria-pressed="${MapV.palNow(it.color)===c}"></button>`).join('')}<label class="sw2 cust${it.color&&!MapV.PAL.includes(MapV.palNow(it.color))?' on':''}" title="Pick any color"><input type="color" id="f-color" data-f="color" value="${MapV.palNow(MapV.okc(it.color))||MapV.PAL[0]}" aria-label="Custom color"></label><button class="sw2${it.color?'':' on'}" data-col="" ${Core.tipA('No color')} aria-pressed="${!it.color}">${icn('x')}</button></div></div>`,
    [kk&&esc(kk),it.color&&'color'].filter(Boolean).join(', ')));
  }else{
   const fs=(kids[it.id]||[]).filter(f=>f.type==='feat');
   const fdn=fs.filter(MapV.featDone).length,fl=fs.filter(MapV.featLate).length,frk=fs.filter(MapV.featRisk).length;
   h+=`${owner}<div class="info"><b>${fdn} of ${fs.length} ${fs.length===1?'feature':'features'} done</b>${fl?`<br><span class="ltc">${fl} ${fl===1?'feature has':'features have'} late work</span>`:''}${frk?`<br><span class="ltc">${frk} ${frk===1?'feature is':'features are'} at risk</span>`:''}</div>
   <h3>Features <span>${fs.length}</span></h3><div class="ilist">${fs.map(f=>itemChip(f.id,{pre:featDot(f),meta:`<span class="muted">${Core.tasksUnder(f).filter(t=>t.status==='done').length}/${Core.tasksUnder(f).length} tasks</span>`})).join('')||'<p class="muted">No features yet.</p>'}</div>
   <div class="btns"><button class="btn sm" data-act="add-feat">${icn('plus')}Add feature</button></div>`;
   side.push(edBox('det','Details',key,kk&&esc(kk)));
  }
  const nt=String(it.notes||'').trim();
  h+=`<div class="edsecs">${side.join('')}
  ${edBox('notes','Notes',`<textarea id="f-notes" data-f="notes" aria-label="Notes" placeholder="Acceptance criteria, links, ticket numbers">${esc(it.notes)}</textarea>`,nt&&esc(nt.length>40?nt.slice(0,40).trimEnd()+'…':nt))}
  ${more.length?edBox('more','More options',more.join(''),mo.join(', ')):''}
  <details class="more" data-ih="${esc(it.id)}"><summary>${icn('chev-right','cv')}Change history</summary><div class="ihl"><p class="muted">Loading…</p></div></details></div>
  <div class="acts">${pm?`<button class="btn" data-act="up" title="Move up the priority order"${C.rank[it.id]===1?' disabled':''}>Move up</button><button class="btn" data-act="down" title="Move down the priority order"${C.rank[it.id]?'':' disabled'}>Move down</button>`:'<button class="btn" data-act="up">Move up</button><button class="btn" data-act="down">Move down</button>'}<button class="btn danger" data-act="del" title="Delete this ${kind.toLowerCase()}">Delete</button></div>`;
 }
 Core.dr.classList.add('open');
 // An action button that is now disabled (Move up at the top…) hands focus to its pair.
 if(!Core.redraw(Core.dr,h)&&aa){const pr={up:'down',down:'up',mvl:'mvr',mvr:'mvl','rg-l':'rg-r','rg-r':'rg-l'}[aa];if(pr)Core.dr.querySelector(`[data-act="${pr}"]`)?.focus()}
}
// Closes the editor (an item, a release or Plan settings). A field still in focus is blurred first, so its change handler
// commits it before the drawer is emptied. When focus was in the editor it goes back to where the editor was opened from.
function closeEditor(){const a=document.activeElement,back=!!a&&a!==Core.dr&&Core.dr.contains(a),was=[sel,selRel,Core.calOpen];if(back)a.blur();sel=null;selRel=null;Core.calOpen=false;render();if(back)edBack(...was)}
function edBack(id,rid,cal){
 const qs=(r,s)=>r.querySelector(s);
 const el=id?(view==='gantt'?qs($('#ganttv'),`.tll[data-id="${id}"]`):view==='grid'?$('#gridv'):view==='map'?qs(Core.grid,`.lr[data-id="${id}"]`):null)
  :rid?(view==='map'&&qs(Core.grid,`.rmk[data-rmk="${rid}"]`))||(view==='rel'&&qs($('#relv'),'[data-act="rel-edit"]'))||qs($('#rail-rel-l'),`[data-rp="${rid}"]`):cal?$('#more-btn'):null;
 if(el&&!el.closest('[hidden]'))el.focus({preventScroll:true});
}
// Editor sections stay open or closed for this viewer (decisions 32, 40). Capture phase: toggle doesn't bubble.
Core.dr.addEventListener('toggle',e=>{const k=e.target.dataset?.sec;if(!k)return;if(k==='more')Store.LS.set('planner.edmore',e.target.open?'1':'0');else{edSecs()[k]=e.target.open;Store.LS.set('planner.edsec',JSON.stringify(edSec))}},true);
let tm=0;
function soft(){clearTimeout(tm);tm=setTimeout(()=>{Core.recalc();MapV.renderStats();Views.renderRailRels();Views.renderView();Store.save()},180)}
const ns={
 closeEditor,featDot,itemChip,openCal,pickList,renderDrawer,soft,tkSay,urlBad,
 // State: other files read and set these through the namespace.
 get edLk(){return edLk},set edLk(v){edLk=v},get edPick(){return edPick},set edPick(v){edPick=v}
};
return /** @type {Closed<typeof ns>} */(ns);
})();
