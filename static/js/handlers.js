// Relyk Chains: click and key handlers for the views, releases and drawer fields, and the toolbar toggles.
// Classic script, no modules. Private to this file except the Handlers namespace it returns; other files use
// Handlers.name. Load-time code may use only earlier files' namespaces (AGENTS.md, Globals).
var Handlers=(()=>{
Core.views.addEventListener('click',e=>{
 if(!e.target.isConnected||e.target.closest('#gridv,#relv,.hsb'))return;
 if(Core.noClick){Core.noClick=false;return}
 // A press on a line only nudges it; a plain click on one leaves the editor as it is.
 if(e.target.closest('.lnh'))return;
 // Ticket links open in a new tab on their own; the row under them stays as it is.
 if(e.target.closest('a[href]'))return;
 const tb=e.target.closest('[data-tl]');if(tb){const a=tb.dataset.tl;if(a==='toggle'){S.tl.open=!S.tl.open;Core.tlReset=true}else if(a==='only')S.tl.only=!S.tl.only;else{S.tl.zoom=a.slice(2);Core.tlReset=true}render();return}
 const cb=e.target.closest('[data-cal]');if(cb){Editor.openCal(null);return}
 const lk=e.target.closest('.lk');if(lk){Actions.go(lk.dataset.lk,lk.dataset.from);return}
 const ad=e.target.closest('[data-addto]');if(ad){const p=map[ad.dataset.addto];if(p)Actions.addItem(p.type==='obj'?'feat':'task',p.id);return}
 // A release's triangle or label selects the release, as Show on map does: the editor opens it and the map highlights its work.
 const rm=e.target.closest('[data-rmk]');
 if(rm){const id=rm.dataset.rmk;selRel=selRel===id&&Core.dr.classList.contains('open')?null:id;sel=null;Core.q='';if(selRel)Views.relShow(selRel);render();return}
 const tg=e.target.closest('[data-tog]');
 if(tg){const id=tg.dataset.tog;if(Core.TOGK[id])S[Core.TOGK[id]]=!S[Core.TOGK[id]];else map[id].collapsed=!map[id].collapsed;render();return}
 const el=e.target.closest('[data-id]');
 if(el){sel=sel===el.dataset.id&&Core.dr.classList.contains('open')?null:el.dataset.id;selRel=null;Core.q='';render();return}
 if(sel||selRel||Core.calOpen)Editor.closeEditor();
});
// Enter or Space selects a focused row, link tag or Gantt bar (.tk, .tmk, .tsum), as a click does.
Core.views.addEventListener('keydown',e=>{
 if(e.target.closest('#gridv'))return;
 if(!(e.key==='Enter'||e.key===' '))return;const el=e.target.closest('.lr,.tll,.lk,.tk,.tmk,.tsum');if(!el||e.target!==el)return;e.preventDefault();
 if(el.dataset.tog){const k=Core.TOGK[el.dataset.tog];S[k]=!S[k];render();return}
 // A link tag opens its link in the editor, ready to change its type.
 if(el.dataset.lk){Actions.go(el.dataset.lk,el.dataset.from);document.getElementById('lt-'+el.dataset.from)?.focus();return}
 sel=el.dataset.id;selRel=null;Core.q='';render();const n=$('#f-name');if(n)n.focus();
});
$('#relv').addEventListener('click',e=>{
 if(!e.target.isConnected)return;
 const b=e.target.closest('button'),a=b&&b.dataset.act;
 if(b&&b.dataset.go){Actions.go(b.dataset.go);return}
 if(b&&b.dataset.rel){Views.openRel(b.dataset.rel);return}
 if(a==='add-rel'){Actions.addRel();return}
 if(a==='rel-back'){Views.openRel(null);return}
 if(a==='rel-edit'){selRel=Store.relPage;sel=null;render();const n=$('#f-name');if(n)n.focus();return}
 if(a==='rel-map'){view='map';selRel=Store.relPage;sel=null;Core.tlReset=true;Views.relShow(selRel);render();return}
 if(sel||selRel||Core.calOpen)Editor.closeEditor();
});
$('#tal').addEventListener('click',e=>{
 if(e.target.closest('[data-cal]')){Editor.openCal(null);return}
 const m=e.target.closest('.amore');if(m){MapV.smryOpen=!MapV.smryOpen;$('#tal').classList.toggle('open',MapV.smryOpen);m.setAttribute('aria-expanded',MapV.smryOpen);return}
 const b=e.target.closest('[data-focus]');if(!b)return;const k=b.dataset.focus;
 Core.focus=Core.focus===k?null:k;sel=null;selRel=null;render();
});
$('#asof-btn').addEventListener('click',()=>Editor.openCal(null));
// The plan before a drawer field was edited, pushed to Undo when the edit commits.
let pend=null;
Core.dr.addEventListener('focusin',e=>{const d=e.target.dataset;if(d.f||d.rf||d.lk)pend=JSON.stringify(S)});
// Chrome fires change for each finished segment of a date input; rebuilding the drawer then would drop focus mid-typing.
// Redraw once focus has landed, so the drawer puts it back on the field Tab moved to. Leaving for a drawer button skips
// the redraw: rebuilding the drawer between mousedown and mouseup would lose the click, and the button redraws anyway.
Core.dr.addEventListener('focusout',e=>{const t=e.target;if(t.type!=='date'||!t.dataset.dirty||e.relatedTarget?.closest?.('#dr button'))return;setTimeout(()=>{if(t.dataset.dirty){delete t.dataset.dirty;render()}})});
// A date input reports half-typed years (0002-…) while typing; only accept a plausible full date.
const isoOk=v=>/^\d{4}-\d\d-\d\d$/.test(v)&&+v.slice(0,4)>=1900&&+v.slice(0,4)<=2200;
const pushPend=()=>{if(pend){Core.histPush(pend);pend=null}};
Core.dr.addEventListener('input',e=>{
 const t=e.target;if(t.tagName==='SELECT')return;
 if(t.id==='f-q'){const it=map[sel];if(it){Core.q=t.value;$('#pick').innerHTML=Editor.pickList(it)}return}
 if(t.dataset.cf)return;
 const f=t.dataset.f,rf=t.dataset.rf,lk=t.dataset.lk;
 if(lk&&t.dataset.lf!=='note')return;
 if(!f&&!rf&&!lk)return;
 if(t.type==='date'&&t.value&&!isoOk(t.value))return;
 pushPend();
 if(rf){const r=S.releases.find(r=>r.id===selRel);if(r)r[rf]=t.value}
 else if(lk){const l=map[sel]?.deps.find(x=>x.id===lk);if(l)l.note=t.value}
 else{const it=map[sel];if(!it)return;if(f==='earliest')it.earliest=+t.value>0?Math.floor(+t.value):null;else it[f]=t.value;if(f==='key'||f==='ref'||f==='url'){const p=$('#f-tkl');if(p)p.innerHTML=Editor.tkSay(it);if(f==='url')t.toggleAttribute('aria-invalid',Editor.urlBad(it))}}
 S.sample=false;Editor.soft();
});
Core.dr.addEventListener('change',e=>{
 const t=e.target,f=t.dataset.f;
 if(t.id==='f-rhide'){Core.relHide=t.checked?selRel:null;render();return}
 // Priority (#73): typing n puts the task nth and shifts the rest down; blank takes it off the list.
 if(t.id==='f-prio'){const v=t.value.trim(),n=Math.floor(+v),r=C.rank[sel]||null;if(!map[sel]||(v?!(n>0)||n===r:!r)){render();return}mut(()=>Core.prioPut(sel,v?n-1:null));return}
 if(t.dataset.rf==='status'){const r=S.releases.find(r=>r.id===selRel);if(r)mut(()=>{r.status=t.value});return}
 if(t.dataset.cf){const f=t.dataset.cf;mut(()=>{S.cal[f]=f==='len'?Math.max(1,Math.min(120,Math.round(+t.value)||14)):Core.okd(t.value)});return}
 if(t.dataset.pf==='itemIds'){mut(()=>{S.itemIds=t.value==='key'?'key':'outline'});return}
 if(t.dataset.pf==='ticketUrl'){mut(()=>{S.ticketUrl=t.value.trim()});return}
 if(t.dataset.pf==='taskW'){mut(()=>{S.taskW=t.value==='fixed'?S.taskW||140:null});return}
 if(t.dataset.pf==='taskWpx'){const v=Math.round(+t.value);if(t.value!==''&&Number.isFinite(v))mut(()=>{S.taskW=Math.min(Core.TWMAX,Math.max(Core.TWMIN,v))});else render();return}
 if(t.dataset.pf==='taskLabel'){mut(()=>{S.taskLabel=t.value==='key'?'key':'full'});return}
 if(t.type==='date'&&(f||t.dataset.rf)){const o=t.dataset.rf?S.releases.find(r=>r.id===selRel):map[sel],k=f||t.dataset.rf;
  // activeElement reads <body> for a moment while Chrome moves between segments, so check focus after the event settles.
  const left=()=>document.activeElement!==t;
  if(o&&t.value!==(o[k]||'')){if(t.value&&!isoOk(t.value)){setTimeout(()=>{if(left()&&t.value&&!isoOk(t.value))t.value=o[k]||''});return}pushPend();o[k]=t.value;S.sample=false}
  t.dataset.dirty='1';Editor.soft();setTimeout(()=>{if(t.dataset.dirty&&left()){delete t.dataset.dirty;render()}});return}
 const it=map[sel];if(!it)return;
 if(t.dataset.lk){const lf=t.dataset.lf,l=it.deps.find(x=>x.id===t.dataset.lk);if(!l)return;if(lf==='note'){render();return}pend=null;mut(()=>{l[lf]=lf==='lag'?Core.clampLag(t.value):t.value});return}
 if(t.dataset.dep){const d=t.dataset.dep;mut(()=>{it.deps=t.checked?[...it.deps,Core.link(d)]:it.deps.filter(x=>x.id!==d)});return}
 if(f==='status')mut(()=>{const v=t.value,td=Core.todayIso();it.status=v;if(v==='done')it.blocker='';
  if(it.type==='ext'){if(v==='delivered'){if(!it.doneOn)it.doneOn=td}else it.doneOn=''}
  if(it.type==='task'){if(v==='doing'){if(!it.startedOn)it.startedOn=td;it.doneOn=''}else if(v==='done'){if(!it.startedOn)it.startedOn=td;if(!it.doneOn)it.doneOn=td}else if(v==='todo'){it.startedOn='';it.doneOn=''}else it.doneOn=''}});
 else if(f==='rel')mut(()=>{it.rel=t.value});
 else if(f==='parent'&&it.type==='task')mut(()=>{Actions.placeItem(it.id,t.value,null);map[t.value].collapsed=false});
 // Milestones and externals keep their place in S.items, so their M#/X# code doesn't change.
 else if(f==='parent')mut(()=>{const p=map[t.value];it.parent=p&&(p.type==='obj'||p.type==='feat')?p.id:null;if(!it.parent){if(it.type==='ms')S.msCollapsed=false;else S.extCollapsed=false}for(let a=p;a;a=map[a.parent])a.collapsed=false});
 else if(['earliest','blocker','color'].includes(f))render();
});
Core.dr.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.rl){const k=b.dataset.rl;Core.relLst=Core.relLst&&Core.relLst[0]===selRel&&Core.relLst[1]===k?null:[selRel,k];Editor.renderDrawer();return}
 if(b.dataset.cal){Editor.openCal(+b.dataset.cal||null);return}
 if(b.dataset.col!==undefined&&map[sel]){const c=b.dataset.col;mut(()=>{map[sel].color=c});return}
 if(b.dataset.go){Actions.go(b.dataset.go);return}
 if(b.dataset.rmdep){const d=b.dataset.rmdep;mut(()=>{map[sel].deps=map[sel].deps.filter(x=>x.id!==d)});return}
 if(b.dataset.unnudge){const l=map[sel]?.deps.find(x=>x.id===b.dataset.unnudge);if(l)mut(()=>{delete l.nudge});return}
 if(b.dataset.lko){const k=sel+'>'+b.dataset.lko;if(!Editor.edLk.delete(k))Editor.edLk.add(k);Editor.renderDrawer();document.getElementById('dlo-'+b.dataset.lko)?.focus();return}
 if(b.dataset.act==='pick'){Editor.edPick=Editor.edPick===sel?null:sel;Core.q='';Editor.renderDrawer();(Editor.edPick?$('#f-q'):$('#f-pick'))?.focus();return}
 const a=b.dataset.act;
 if(a==='close')Editor.closeEditor();
 else if(a==='st-reset')mut(()=>{S.stepW={}});
 else if(a==='asof-today'){mut(()=>{S.cal.asof=''});$('#c-asof')?.focus()}
 else if(a==='mvl'||a==='mvr'||a==='unpin')(C.isP(sel)?Actions.moveGate:Actions.moveTo)(sel,a==='unpin'?C.minOf(sel):C.step[sel]+(a==='mvl'?-1:1));
 else if(a==='rg-l'||a==='rg-r'||a==='rg-x'){const x=C.rel.find(x=>x.r.id===selRel);if(x)Actions.moveRelGate(x.r.id,a==='rg-x'?x.land:x.at+(a==='rg-l'?-1:1))}
 else if(a==='add-task')Actions.addItem('task',sel);
 else if(a==='add-feat')Actions.addItem('feat',sel);
 else if(a==='up'||a==='down')(view==='map'&&Core.prioRows&&map[sel]?.type==='task'?Actions.prioMove:Actions.move)(sel,a==='up'?-1:1);
 else if(a==='del'){const it=map[sel],n=Core.tasksUnder(it).length;Actions.arm(b,it.type==='task'||it.type==='ms'||it.type==='ext'?'Click again to delete':`Delete with ${n} ${n===1?'task':'tasks'}?`,()=>Actions.del(sel))}
 else if(a==='del-rel'){const id=selRel;Actions.arm(b,'Click again: tasks keep their place',()=>mut(()=>{S.releases=S.releases.filter(r=>r.id!==id);S.items.forEach(i=>{if(i.rel===id)i.rel=''});selRel=null}))}
});
Core.ttl.addEventListener('input',()=>{S.title=Core.ttl.value;Store.save()});
Core.ttl.addEventListener('change',()=>{if(!Core.ttl.value.trim()){S.title='Untitled plan';Core.ttl.value=S.title;Store.save()}});
$('#undo').onclick=Core.undo;
$('#exp').onclick=()=>{S.items.forEach(i=>i.collapsed=false);S.msCollapsed=false;S.extCollapsed=false;S.relCollapsed=false;render()};
$('#col').onclick=()=>{S.items.forEach(i=>{if(i.type==='feat')i.collapsed=true;if(i.type==='obj')i.collapsed=false});render()};
$('#crit').onclick=()=>{Core.critOn=!Core.critOn;render()};
// Link tags are a per-viewer preference too (localStorage 'planner.tags', '1' on, loaded in wiring.js), off by
// default (#66). T toggles them, like the button, unless focus is in a field.
$('#tags').onclick=()=>{Core.tagsOn=!Core.tagsOn;Store.LS.set('planner.tags',Core.tagsOn?'1':'');render()};
// Dependency lines (#78) are per viewer as well ('planner.lines', '0' off), on by default. L toggles them on the map.
const linesSet=on=>{Core.linesOn=on;Store.LS.set('planner.lines',on?'1':'0');render()};
$('#lines').onclick=()=>linesSet(!Core.linesOn);
document.addEventListener('keydown',e=>{
 const k=e.key.toLowerCase();if((k!=='t'&&k!=='l')||e.ctrlKey||e.metaKey||e.altKey||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'')||document.activeElement?.isContentEditable)return;
 const b=$(k==='t'?'#tags':'#lines');if(b.disabled)return;
 e.preventDefault();b.click();
});
const ns={
 linesSet
};
return /** @type {Closed<typeof ns>} */(ns);
})();
