// Relyk Chains: actions (moveTo, moveGate, addItem, addRel, del, move, placeItem, go, reveal) and the CSV and Jira downloads.
// Classic script, no modules. Private to this file except the Actions namespace it returns; other files use
// Actions.name. Load-time code may use only earlier files' namespaces (AGENTS.md, Globals).
var Actions=(()=>{
function moveRow(it){const s=C.step[it.id],mn=C.minOf(it.id),pin=it.earliest&&it.earliest>mn;
 return `<div class="btns"><button class="btn" data-act="mvl"${s<=mn?' disabled':''}>Earlier step</button><button class="btn" data-act="mvr">Later step</button>${pin?'<button class="btn" data-act="unpin">Unpin</button>':''}<span class="muted">${pin?`Pinned. Its links allow step ${mn}.`:s<=mn&&mn>1?`Earliest its links allow: step ${mn}.`:'Or drag its bar on the board.'}</span></div>`}
const gateTxt=g=>g>0?'the gate after step '+g:'the gate before step 1',allowTxt=mn=>mn>0?'Its links allow '+gateTxt(mn):'Without the pin it would sit at the start';
function gateRow(it){const g=C.step[it.id],mn=C.minOf(it.id),p=it.gate;
 return `<div class="btns"><button class="btn" data-act="mvl"${g<=mn?' disabled':''}>Earlier gate</button><button class="btn" data-act="mvr">Later gate</button>${p?'<button class="btn" data-act="unpin">Reset to auto</button>':''}<span class="muted">${p?(p>=mn?`Pinned to ${gateTxt(p)}. ${allowTxt(mn)}.`:`Pinned to ${gateTxt(p)}, but its links push it to ${gateTxt(mn)}.`):`At ${gateTxt(g)}, the earliest its links allow. Drag its marker on the map to pin it.`}</span></div>`}
// "Show under" for milestones and externals: their top section, or any objective or feature. It only moves the row.
function underRow(it){
 const o=(n,pad)=>`<option value="${esc(n.id)}"${n.id===it.parent?' selected':''}>${pad}${esc(C.lbl[n.id])} ${esc(n.name)}</option>`;
 return `<label class="field">Show under<select id="f-parent" data-f="parent"><option value="">${it.type==='ms'?'Milestones':'External dependencies'} section (top)</option>${(kids.root||[]).filter(n=>n.type==='obj').map(ob=>o(ob,'')+MapV.featsOf(ob).map(f=>o(f,'&nbsp;&nbsp;&nbsp;')).join('')).join('')}</select></label><p class="hint">Only where its row is shown. It doesn't add links.</p>`;
}
function toast(m){const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(Core.toastT);Core.toastT=setTimeout(()=>{t.hidden=true},4200)}
// also: a row change from a diagonal bar drag (#48), made in the same mut() so one Undo reverts both.
function moveTo(id,tgt,also){
 const t=map[id];if(!t||t.type!=='task')return;const mn=C.minOf(id),rest=()=>also?mut(also):render();
 if(tgt<mn){toast(`${C.lbl[id]} can't move before step ${mn}: ${C.whyMin(id)}.`);rest();return}
 if(tgt===C.step[id]&&(t.earliest||0)===(tgt>mn?tgt:0)){rest();return}
 mut(()=>{t.earliest=tgt>mn?tgt:null;also?.()});
 toast(tgt>mn?`${C.lbl[id]} pinned to step ${tgt}. Its links allow step ${mn}.`:`${C.lbl[id]} moved to step ${tgt}, the earliest its links allow.`);
}
// Pins a release's map triangle to the gate after step tgt (#45), as moveGate() does for a milestone. It can't sit before
// the step its last task lands in: an earlier target snaps there, which also clears the pin.
function moveRelGate(id,tgt){
 const x=C.rel.find(x=>x.r.id===id);if(!x||!x.land)return;const mn=x.land,g=Math.max(Math.min(tgt,C.N),mn),pin=g>mn?g:null,nm=x.r.name||'The release';
 if((x.r.gate||null)!==pin)mut(()=>{x.r.gate=pin});else render();
 toast(tgt<mn?`${nm} snapped to ${gateTxt(mn)}: its last task lands in step ${mn}.`:pin?`${nm} pinned to ${gateTxt(g)}. Its last task lands in step ${mn}.`:`${nm} moved to ${gateTxt(g)}, where its last task lands.`);
}
function relGateRow(x){const p=x.r.gate;
 return `<div class="btns"><button class="btn" data-act="rg-l"${x.at<=x.land?' disabled':''}>Earlier gate</button><button class="btn" data-act="rg-r"${x.at>=C.N?' disabled title="Already at the last gate"':''}>Later gate</button>${p?'<button class="btn" data-act="rg-x">Reset to auto</button>':''}<span class="muted">${p?(p>=x.land?`Pinned to ${gateTxt(p)}. Its last task lands in step ${x.land}.`:`Pinned to ${gateTxt(p)}, but its last task lands in step ${x.land}.`):`At ${gateTxt(x.at)}, where its last task lands. Drag its triangle on the map to pin it later.`}</span></div>`}
function moveGate(id,tgt,also){
 const n=map[id];if(!n||!C.isP(id))return;const mn=C.minOf(id),g=Math.max(tgt,mn),pin=g>mn?g:null;
 if(tgt===C.step[id]&&(n.gate||null)===pin){also?mut(also):render();return}
 if((n.gate||null)!==pin||also)mut(()=>{if((n.gate||null)!==pin)n.gate=pin;also?.()});else render();
 toast(tgt<mn?`${C.lbl[id]} snapped to ${gateTxt(mn)}, the earliest its links allow: ${C.whyMin(id)}.`:pin?`${C.lbl[id]} pinned to ${gateTxt(g)}. ${allowTxt(mn)}.`:`${C.lbl[id]} moved to ${gateTxt(g)}, the earliest its links allow.`);
}
function addItem(type,parent){
 const it=Core.mk(Core.nid(),type,parent||null,{obj:'New objective',feat:'New feature',task:'New task',ms:'New milestone',ext:'New external dependency'}[type]);
 if(type==='ext')it.status='pending';
 if(view==='rel')view='map';
 mut(()=>{S.items.push(it);for(let p=map[parent];p;p=map[p.parent])p.collapsed=false;if(type==='ms')S.msCollapsed=false;if(type==='ext')S.extCollapsed=false;sel=it.id;selRel=null;Core.q=''});
 const n=$('#f-name');if(n){n.focus();n.select()}
 reveal(it.id);
 // The status filter keeps the selected item visible; say so, or the new task seems to vanish once it's closed.
 const fh=it.type==='task'&&C.fs&&Core.FST.find(f=>f[0]===C.eff[it.id]&&Core.flt.hide.includes(f[0]));
 if(fh)toast(`The filter hides "${fh[1]}" tasks, so ${C.lbl[it.id]} shows only while it's open. Clear the filter to keep it in view.`);
}
// Where the Add menu puts a feature or task: under the selection, else the last objective or feature on the map. null: nowhere yet.
function addHome(type){
 const objs=(kids.root||[]).filter(o=>o.type==='obj'),last=a=>a[a.length-1]||null;let n=map[sel];
 if(type==='feat'){while(n&&n.type!=='obj')n=map[n.parent];return n||last(objs)}
 while(n&&n.type!=='feat'&&n.type!=='obj')n=map[n.parent];
 return (n&&n.type==='obj'?last(MapV.featsOf(n)):n)||last(objs.flatMap(MapV.featsOf));
}
function addRel(){const r={id:Core.nid(),name:'R'+(S.releases.length+1),target:'',status:'planned',notes:''};view='rel';Store.relPage=r.id;mut(()=>{S.releases.push(r);selRel=r.id;sel=null});const n=$('#f-name');if(n){n.focus();n.select()}}
function del(id){
 // Milestones and externals shown under a deleted objective or feature go back to their top section.
 const gone=new Set([id]),back=new Set();let ch=true;
 while(ch){ch=false;for(const i of S.items)if(i.parent&&gone.has(i.parent)&&!gone.has(i.id)){if(i.type==='ms'||i.type==='ext')back.add(i);else{gone.add(i.id);ch=true}}}
 const bl=[...back],ms=bl.some(i=>i.type==='ms'),xs=bl.some(i=>i.type==='ext'),names=bl.map(i=>C.lbl[i.id]).join(', ');
 mut(()=>{bl.forEach(i=>i.parent=null);if(ms)S.msCollapsed=false;if(xs)S.extCollapsed=false;S.items=S.items.filter(i=>!gone.has(i.id));S.items.forEach(i=>i.deps=i.deps.filter(l=>!gone.has(l.id)));S.prio=S.prio.filter(x=>!gone.has(x));sel=null});
 if(bl.length)toast(`${names} ${bl.length===1?'was':'were'} shown under it and ${bl.length===1?'is':'are'} back in ${ms&&xs?'their sections':ms?'the Milestones section':'the External dependencies section'} at the top.`);
}
// Puts item id under parent p (null: top level), just before or after sibling ref, or last when ref is
// null. Sibling order is S.items order among items with the same parent and type, so only S.items
// order and the item's parent change: steps, links and children (they follow via parent) stay. Call inside mut().
function placeItem(id,p,ref,after){
 if(ref===id)return;const it=map[id];S.items.splice(S.items.indexOf(it),1);it.parent=p||null;
 S.items.splice(ref?S.items.indexOf(map[ref])+(after?1:0):S.items.length,0,it);
}
function move(id,dir){
 const it=map[id],sib=S.items.filter(i=>i.parent===it.parent&&i.type===it.type),o=sib[sib.indexOf(it)+dir];if(!o)return;
 mut(()=>placeItem(id,it.parent,o.id,dir>0));
}
// Priority rows (#73): Move up and Move down step a task past the ranked task shown before or after it. A task not yet
// ranked moves up to the end of the list; the last one moves down off it.
function prioMove(id,dir){
 const vis=Core.rowsVisible({prio:true}).filter(r=>r.type==='task'&&C.rank[r.id]).map(r=>r.id),p=S.prio.filter(x=>C.rank[x]),i=vis.indexOf(id);
 let at;
 if(!C.rank[id]){if(dir>0)return;at=p.length}
 else if(i<0)return;
 else if(dir<0){if(!i)return;at=p.indexOf(vis[i-1])}
 else at=i===vis.length-1?null:p.indexOf(vis[i+1]);
 mut(()=>Core.prioPut(id,at));
}
function go(id,from){
 const n=map[id],top=!n?.parent||view==='map'&&Core.prioRows;if(!n)return;if(n.type==='ms'&&top)S.msCollapsed=false;if(n.type==='ext'&&top)S.extCollapsed=false;let p=n;while(p&&(p=map[p.parent]))p.collapsed=false;
 sel=id;selRel=null;Core.q='';if(from)Editor.edLk.add(id+'>'+from);render();reveal(id);
 if(from){const el=document.getElementById('dep-'+from);if(el){el.scrollIntoView({block:'center'});el.classList.add('flash')}}
}
// Brings an item into view: the page scrolls up or down (scroll-margin in app.css keeps it clear of the sticky header), the view sideways.
function reveal(id){const k=view==='grid'||view==='gantt'?view:'map',el=k==='grid'?$('#gridv').querySelector(`td[data-id="${id}"]`):k==='gantt'?$('#ganttv').querySelector(`.tll[data-id="${id}"]`):Core.grid.querySelector(`.b[data-id="${id}"],.mk[data-id="${id}"],.xk[data-id="${id}"]`)||Core.grid.querySelector(`.lr[data-id="${id}"]`);if(el){el.scrollIntoView({block:'nearest'});Scroll.hsReveal(k,el)}}
function arm(b,label,fn){
 if(b.dataset.armed){delete b.dataset.armed;b.textContent=b.dataset.l;fn();return}
 b.dataset.l=b.textContent;b.dataset.armed='1';b.textContent=label;
 setTimeout(()=>{if(b.isConnected&&b.dataset.armed){delete b.dataset.armed;b.textContent=b.dataset.l}},3500);
}
// One CSV cell, for both downloads. A value a spreadsheet would run as a formula gets a leading '. A plain negative number
// stays a number and a "- note" bullet stays as typed; a - before anything else (-2+3+cmd|…) is a formula.
const csvQ=v=>{v=String(v??'');if(/^([=+@\t\r]|-(?!\d+(\.\d+)?$|\s+[^\s\d=+@-]))/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
function csv(){
 const qv=csvQ;
 const rn=id=>S.releases.find(r=>r.id===id)?.name||'';
 const dl=n=>C.links(n).map(l=>`${C.lbl[l.id]} ${Core.tag(l)}${l.note?` (${l.note})`:''}`).join('; ');
 const ul=n=>(C.succL[n.id]||[]).map(({n:s,l})=>`${C.lbl[s.id]} ${Core.tag(l)}`).join('; ');
 const flagT=f=>f.od?`Overdue ${Core.days(f.od)}`:f.ls?`Late start ${Core.days(f.ls)}`:f.their?'At risk (their call)':f.rk?`At risk: ${Core.rkTxt(f)}`:'';
 const dcols=n=>{const f=C.df[n.id]||{};return [n.startBy||'',n.due,n.startedOn||'',n.doneOn||'',flagT(f)]};
 const out=[[S.itemIds==='key'?'ID':'WBS','Level','Name','Owner','Release','Target','Status','State','Step','Depends on (type, lag, status)','Unlocks','External blocker','Notes','Start by','Due','Started','Done','Date flag']];
 for(const m of C.mss)out.push([C.lbl[m.id],'Milestone',m.name,m.owner,'',m.target,m.status==='done'?'Marked reached':'Automatic',Core.LBL[C.eff[m.id]],'after '+C.step[m.id],dl(m),ul(m),'',m.notes,...dcols(m)]);
 for(const x of C.exts)out.push([C.lbl[x.id],'External',x.name,x.owner,'',x.team,Core.XSL[x.status],Core.LBL[C.eff[x.id]],'after '+C.step[x.id],dl(x),ul(x),x.ref,x.notes,...dcols(x)]);
 for(const o of (kids.root||[]).filter(x=>x.type==='obj'))for(const it of [o,...(kids[o.id]||[]).filter(f=>f.type==='feat').flatMap(f=>[f,...(kids[f.id]||[]).filter(t=>t.type==='task')])]){
  const ts=Core.tasksUnder(it),ss=ts.map(t=>C.step[t.id]),isT=it.type==='task';
  out.push([C.lbl[it.id],Core.KIND[it.type],it.name,it.owner,isT?rn(C.relOf[it.id]):it.type==='feat'?rn(it.rel):'','',isT?{todo:'Not started',doing:'In progress',done:'Done',blocked:'Blocked'}[it.status]:'',isT?Core.LBL[C.eff[it.id]]:'',isT?C.step[it.id]:ss.length?Math.min(...ss)+'-'+Math.max(...ss):'',isT||it.type==='feat'?dl(it):'',isT?ul(it):'',it.blocker,it.notes,...(isT?dcols(it):['','','','',''])]);
 }
 for(const x of C.rel)out.push(['','Release',x.r.name,'',x.r.name,x.r.target,Core.RST[x.r.status],`${x.done} of ${x.ts.length} done`,x.land||'',x.up.map(d=>C.lbl[d]).join('; '),'','',x.r.notes,'',x.r.due,'','',x.od?`Overdue ${Core.days(x.od)}`:x.rk?`At risk: ${x.rk} due after release`:'']);
 return out.map(r=>r.map(qv).join(',')).join('\n');
}
// Jira download: a file for Jira's CSV importer, one row per item, parents first. Issue Id numbers the rows and
// Parent holds the parent's Issue Id. FS links become Blocks links; what Jira can't hold (steps, lag, other link
// types, milestones, externals) goes in labels and in the description below JMARK, which import drops again.
function jiraCsv(){
 const qv=csvQ;
 const rn=id=>S.releases.find(r=>r.id===id)?.name||'';
 const tree=(kids.root||[]).filter(x=>x.type==='obj').flatMap(o=>[o,...(kids[o.id]||[]).filter(f=>f.type==='feat').flatMap(f=>[f,...(kids[f.id]||[]).filter(t=>t.type==='task')])]);
 const rows=[...tree,...C.mss,...C.exts],num={},blocks={},extra={};rows.forEach((n,i)=>num[n.id]=i+1);
 for(const n of rows)for(const l of n.deps){if(!num[l.id]||l.id===n.id)continue;
  if(l.type==='FS')(blocks[l.id]??=[]).push(num[n.id]);
  if(l.type!=='FS'||l.lag||l.st==='blocked'||l.note)(extra[n.id]??=[]).push(`Depends on ${C.lbl[l.id]} ${map[l.id].name} (${Core.tag(l)})${l.note?': '+l.note:''}`)}
 const JST={todo:'To Do',doing:'In Progress',done:'Done',blocked:'Blocked'};
 const status=n=>{if(n.type==='task')return JST[n.status];if(n.type==='ms')return n.status==='done'?'Done':'To Do';if(n.type==='ext')return n.status==='delivered'?'Done':'To Do';
  const ts=Core.tasksUnder(n);return ts.length&&ts.every(t=>t.status==='done')?'Done':ts.some(t=>t.status!=='todo')?'In Progress':'To Do'};
 const more=n=>[...(n.type==='task'?[`Step ${C.step[n.id]}`]:n.type==='ms'?[`Milestone after step ${C.step[n.id]}`]:[]),
  ...(n.type==='ext'?[`External dependency: ${Core.XSL[n.status]}${n.team?', team '+n.team:''}${n.ref?', their ticket '+n.ref:''}`]:[]),
  ...(n.blocker?.trim()?['Blocked by: '+n.blocker.trim()]:[]),...(extra[n.id]||[])];
 const lab=n=>n.type==='ms'?['relyk-milestone']:n.type==='ext'?['relyk-external']:[];
 const nl=Math.max(1,...rows.map(n=>lab(n).length)),nb=Math.max(1,...rows.map(n=>(blocks[n.id]||[]).length)),pad=(a,k)=>[...a,...Array(k-a.length).fill('')];
 const out=[['Issue Id','Parent','Issue Type','Summary','Status','Assignee','Start date','Due date','Fix Version/s',...Array(nl).fill('Labels'),...Array(nb).fill('Outward issue link (Blocks)'),'Description','Issue key','Relyk Chains id']];
 for(const n of rows){const m=more(n);
  out.push([num[n.id],(n.type==='feat'||n.type==='task')&&num[n.parent]||'',{obj:'Initiative',feat:'Epic'}[n.type]||'Task',n.name,status(n),n.owner,n.startBy||'',n.due||'',n.type==='task'?rn(C.relOf[n.id]):n.type==='feat'?rn(n.rel):'',
   ...pad(lab(n),nl),...pad(blocks[n.id]||[],nb),[n.notes.trim(),m.length?Import.JMARK+'\n'+m.join('\n'):''].filter(Boolean).join('\n\n'),n.key||'',n.id])}
 return out.map(r=>r.map(qv).join(',')).join('\r\n');
}
const ns={
 addHome,addItem,addRel,arm,csv,del,gateRow,gateTxt,go,jiraCsv,move,moveGate,moveRelGate,moveRow,moveTo,placeItem,
 prioMove,relGateRow,toast,underRow
};
return /** @type {Closed<typeof ns>} */(ns);
})();
