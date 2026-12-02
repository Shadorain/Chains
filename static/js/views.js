// Relyk Chains: the views switch (renderView, renderGantt) and releases (list and page).
// Classic script, no modules. Top-level names are shared globals across static/js/*.js;
// load order is set in index.html.

// ======================================================================= views
function renderView(){
 board.hidden=view!=='map';$('#gridv').hidden=view!=='grid';$('#ganttv').hidden=view!=='gantt';$('#relv').hidden=view!=='rel';
 // View tabs (APG tabs): the chosen one is the only tab stop; arrow keys move between them (wiring.js).
 document.querySelectorAll('.tabs [data-view]').forEach(b=>{const on=b.dataset.view===view;b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1});
 const rv=view==='rel';for(const s of ['#flt-btn','#vw-btn','#exp','#col','#crit','#tags','#unnudge'])$(s).disabled=rv;for(const s of ['#flt-btn','#vw-btn','#flt-sep'])$(s).hidden=rv;if(rv&&(menuOn==='flt'||menuOn==='vwl'))menuSet(menuOn,false);$('#fltsum').hidden=rv||!fltOn();zoomUi();
 // Dependency lines are map only; Link tags wait for them (their own setting is kept).
 $('#lines').disabled=view!=='map';if(!linesOn)$('#tags').disabled=true;$('#tags').title=linesOn?'':'Turn on Dependency lines to see link tags';
 // The map's Rows switch (#73) shows only on the map. Priority rows have no objective or feature rows to expand or collapse.
 const pr=view==='map'&&prioRows;$('#rows-sw').hidden=$('#rows-sep').hidden=view!=='map';
 syncSeg($('#rows-sw'),'rows',prioRows?'prio':'tree');
 for(const s of ['#exp','#col']){const b=$(s);if(pr)b.disabled=true;b.title=pr?'Priority rows have no objectives or features to expand or collapse':''}
 $('#lgd').dataset.view=view==='map'||view==='gantt'?view:'list';$('#lgd-on').textContent={map:'Dependency map',grid:'Grid',gantt:'Gantt',rel:'Releases'}[view];
 lastVW=views.clientWidth;
 if(view==='map')renderBoard();else if(view==='grid')renderGrid();else if(view==='gantt')renderGantt();else renderRelv();
}
function renderGantt(){
 const el=$('#ganttv'),W=el.clientWidth||1000,LW=W<700?190:320;
 const TL=renderTimeline(rowsVisible(),W,LW,true);el.innerHTML=TL.html+HSB;hsFit('gantt');
 // Opening the view puts today in the middle of the dates; after that a redraw keeps the sideways place.
 if(tlReset&&el.querySelector('.tlb')){hsSet('gantt',TL.tx-LW-(W-LW)/2);tlReset=false}
}

// ----------------------------------------------------------------------- releases
function openRel(id){view='rel';relPage=id||null;sel=null;selRel=null;calOpen=false;gsel=null;$('#app').classList.remove('railopen');render()}
// Opens the objectives and features holding a release's tasks and the outside tasks they wait on, so every one of them has its own bar on the map.
function relShow(id){const x=C.rel.find(x=>x.r.id===id);if(x)for(const d of [...x.ids,...x.up])for(let p=map[map[d].parent];p;p=map[p.parent])p.collapsed=false}
// What's left to release it (#70): a part per kind with something open, k naming its list in relStats() and t its wording.
const relLeft=x=>[['todo','task','tasks','left in the release'],['up','prerequisite','prerequisites','outside it'],['ms','milestone','milestones','not reached'],['xt','external','externals','not delivered']].filter(([k])=>x[k].length).map(([k,a,b,w])=>({k,t:`${x[k].length} ${x[k].length===1?a:b} ${w}`}));
// The same in a few words, for its label in the map's Releases row.
const relLeftShort=x=>x.todo.length?`${x.todo.length} left`:x.need.size?`waiting on ${x.need.size}`:'ready';
function relSay(x){
 const why=[x.after.length?`${x.after.map(t=>esc(C.lbl[t.id])).join(', ')} ${x.after.length===1?'is':'are'} due after the release date`:'',x.xlate.length?`it waits on ${x.xlate.map(d=>esc(C.lbl[d])).join(', ')}, expected after the release date`:''].filter(Boolean).join('; ');
 return (x.od?`<p class="dsay"><b class="ltc">Overdue by ${days(x.od)}</b>.</p>`:'')+(x.rk?`<p class="dsay"><b class="ltc">At risk:</b> ${why}.</p>`:'');
}
function relFlag(x){return x.od?`<i class="chip late">Overdue ${x.od}d</i>`:x.rk?'<i class="chip late rk" title="Work due after the release date">At risk</i>':''}
function relListHtml(){
 const un=C.order.filter(t=>!C.relOf[t.id]).length;
 return `<div class="rh"><h2>Releases <span class="muted">${C.rel.length}</span></h2><button class="btn" data-act="add-rel">Add release</button></div>`+(C.rel.length?`<div class="rl">${C.rel.map(x=>{const pct=x.ts.length?Math.round(x.done/x.ts.length*100):0;return `<button class="rr" data-rel="${esc(x.r.id)}"><span class="rn"><b>${esc(x.r.name)||'Untitled release'}</b><span>${esc(x.r.target)||'No target set'}${x.due!==null?` · due ${fd(x.due)}`:''}</span>${relFlag(x)}</span><span class="pg" title="${pct}% of tasks done"><i style="width:${pct}%"></i></span><span class="rf"><b>${x.done}</b> of ${x.ts.length} done</span><span class="rf">${x.land?`Lands after step <b>${x.land}</b>`:'No tasks yet'}</span><span class="rf${x.blk?' red':''}"><b>${x.blk}</b> blocked</span><span class="rf"><b>${x.up.length}</b> needed from outside${x.xt.length?`, <b>${x.xt.length}</b> external`:''}</span><span class="chip st ${x.r.status}">${RST[x.r.status]}</span></button>`}).join('')}</div><p class="muted">${un?`${un} ${un===1?'task is':'tasks are'} not in any release.`:'Every task is in a release.'} Click a release to open its page.</p>`:'<p class="muted">No releases yet. Add one, then assign features or tasks to it from their editor.</p>');
}
function relPageHtml(x){
 const r=x.r,pct=x.ts.length?Math.round(x.done/x.ts.length*100):0,k=(v,l,c)=>`<div class="kpi${c?' '+c:''}"><b>${v}</b><span>${l}</span></div>`;
 const chips=(ids,none)=>`<div class="ilist">${ids.map(d=>itemChip(d,{all:true})).join('')||`<p class="muted">${none}</p>`}</div>`;
 const rows=x.ts.map(t=>`<tr><td class="gcd">${esc(C.lbl[t.id])}</td><td><button class="lnk" data-go="${esc(t.id)}" title="${esc(t.name)}">${esc(t.name)}</button></td><td>${esc(t.owner)}</td><td>${cellHtml(t,'status')}</td><td>${C.step[t.id]}</td><td>${t.due?fd(dn(t.due)):''}</td><td>${flagsHtml(t)}</td></tr>`).join('');
 return `<div class="relp"><button class="btn quiet" data-act="rel-back">${icn('chev-left')}All releases</button>
 <div class="relp-h"><h2>${esc(r.name)||'Untitled release'}</h2><span class="chip st ${r.status}">${RST[r.status]}</span>${relFlag(x)}<span class="grow"></span><span class="relp-a"><button class="btn" data-act="rel-map"${x.ts.length?'':' disabled'}>Show on map</button><button class="btn pri" data-act="rel-edit">Edit release</button></span></div>
 <p class="muted">${esc(r.target)||'No target set'}${x.due!==null?` · due ${fd(x.due)}`:''}</p>
 <div class="kpis relp-k">${k(`${x.done}/${x.ts.length}`,'tasks done')}${k(pct+'%','complete')}${x.land?k('Step '+x.land,'last task lands'):''}${k(x.blk,'blocked or held up',x.blk?'bad':'')}${k(x.up.length,'needed from outside')}${x.xt.length?k(x.xt.length,'external, not delivered'):''}</div>
 <div class="pg" title="${pct}% of tasks done"><i style="width:${pct}%"></i></div>${relSay(x)}
 <h3>Tasks <span>${x.ts.length}</span></h3>${rows?`<div class="relp-tw"><table class="relp-t"><thead><tr><th>Code</th><th>Task</th><th>Owner</th><th>Status</th><th>Step</th><th>Due</th><th>Flags</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<p class="muted">No tasks yet. Assign a feature or task to this release from its editor.</p>'}
 <div class="relp-g"><section><h3>Features <span>${x.feats.length}</span></h3><div class="ilist">${x.feats.map(d=>itemChip(d,{pre:featDot(map[d])})).join('')||'<p class="muted">Assign a feature from its editor.</p>'}</div></section>
 <section><h3>Needed from outside <span>${x.up.length}</span></h3>${chips(x.up,'This release depends only on its own work.')}${x.xt.length?`<h3>Waiting on external teams <span>${x.xt.length}</span></h3>${chips(x.xt,'')}`:''}</section>
 <section><h3>Notes</h3>${r.notes.trim()?`<p class="relp-nt">${esc(r.notes)}</p>`:'<p class="muted">No notes. Add scope or release criteria with Edit release.</p>'}</section></div></div>`;
}
function renderRelv(){const x=relPage&&C.rel.find(x=>x.r.id===relPage);$('#relv').innerHTML=x?relPageHtml(x):relListHtml()}
function renderRailRels(){
 const on=id=>view==='rel'&&relPage===id;
 $('#rail-rel-n').textContent=C.rel.length;
 $('#rail-rel-l').innerHTML=railRow({on:on(null),attrs:' data-rp=""',name:'All releases'})+C.rel.map(x=>railRow({on:on(x.r.id),attrs:` data-rp="${esc(x.r.id)}" title="${esc(x.r.name)}${x.od?', overdue':x.rk?', at risk':''}"`,dot:`rail-rel-d ${x.r.status}${x.od||x.rk?' bad':''}`,name:esc(x.r.name)||'Untitled release',trail:`${x.done}/${x.ts.length}`})).join('');
}
