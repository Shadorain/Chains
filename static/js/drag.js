// Relyk Chains: map drags: bars, row reordering, drawing and nudging links, timeline bars, panning.
// Classic script, no modules. Private to this file except the Drag namespace it returns; other files use
// Drag.name. Load-time code may use only earlier files' namespaces (AGENTS.md, Globals).
var Drag=(()=>{
// Dragging a bar or marker. Sideways it moves between steps: a bar into the step under its middle, a marker or release
// triangle to the nearest gate. Up and down (#48) a task, milestone or external whose own row shows moves among the rows
// with the Work breakdown row drag's drop spots (rowSlots/prSlots), once it is more than half a row away. One drop is
// one mut(), step and row together.
Core.views.addEventListener('pointerdown',e=>{
 // A release triangle drags like a milestone, along the gates; it pins the release (moveRelGate) on release.
 const rk=e.target.closest('.rmk');if(rk){const x=e.button===0&&C.rel.find(x=>x.r.id===rk.dataset.rmk);if(x&&x.land)Core.drag={id:x.r.id,rel:true,el:rk,gt:true,l0:parseFloat(rk.style.left)||0,x0:e.clientX,y0:e.clientY,sx:Scroll.hsGet('map'),sy:scrollY,on:false,from:x.at,min:x.land,pid:e.pointerId,tgt:x.at,raf:0};return}
 const b=e.target.closest('.b,.mk,.xk');if(!b||e.button!==0)return;const t=map[b.dataset.id];if(!t)return;
 Core.drag={id:t.id,el:b,gt:t.type!=='task',l0:parseFloat(b.style.left)||0,t0:parseFloat(b.style.top)||0,x0:e.clientX,y0:e.clientY,sx:Scroll.hsGet('map'),sy:scrollY,on:false,from:C.step[t.id],min:C.minOf(t.id),pid:e.pointerId,tgt:C.step[t.id],raf:0};
});
function dragStart(d){
 d.on=true;try{d.el.setPointerCapture(d.pid)}catch(_){}
 d.el.classList.add('drag');Core.grid.classList.add('dragging');Core.grid.style.width=(parseFloat(Core.grid.style.width)+Core.geo.CW)+'px';
 const ch=Core.grid.querySelector('.chart');d.gh=document.createElement('div');d.gh.className='ghost';d.gh.innerHTML='<span></span>';ch.appendChild(d.gh);
 // Rows: as a Work breakdown row drag allows (with Priority rows, tasks only); a marker on a collapsed row has none.
 const it=!d.rel&&map[d.id],rows=it&&Core.rowsVisible({prio:Core.prioRows}),i=rows?rows.findIndex(r=>r.id===d.id):-1;
 if(i<0||Core.prioRows&&it.type!=='task')return;
 d.row={i,lo:-i*Core.geo.RH,hi:(rows.length-1-i)*Core.geo.RH,x:MapV.rowPad(Core.prioRows?0:Core.lvlOf(it),Core.lastW,Sizes.mapZ),pr:Core.prioRows,...(Core.prioRows?prSlots:rowSlots)(it,rows)};
 // The drop line with its hint in the Work breakdown, as there, and the line alone across the chart.
 d.ln=[Core.grid.querySelector('.labels'),ch].map((p,k)=>{const l=document.createElement('div');l.className='rdl';l.hidden=true;if(!k)l.innerHTML='<span></span>';p.appendChild(l);return l});
}
function dragMove(e){
 const d=Core.drag;if(!d||e.pointerId!==d.pid)return;
 if(!d.on){if(Math.hypot(e.clientX-d.x0,e.clientY-d.y0)<6)return;dragStart(d)}
 e.preventDefault();d.cx=e.clientX;d.cy=e.clientY;dragAt();
}
// Follows the pointer, and keeps scrolling while it rests near an edge: sideways by the Work breakdown and the right
// edge, the page (when it can move rows) under the sticky header and at the bottom.
function dragAt(){
 const d=Core.drag;if(!d||!d.on)return;d.raf=0;
 const r=Core.board.getBoundingClientRect(),sx=Scroll.hsGet('map'),sy=scrollY,top=Core.grid.querySelector('.hdr').getBoundingClientRect().bottom,bot=Math.min(r.bottom,innerHeight);
 if(d.cx>r.right-48)Scroll.hsSet('map',sx+16);else if(d.cx<r.left+Core.geo.LW+48)Scroll.hsSet('map',sx-16);
 if(d.row&&r.height){if(d.cy>bot-36)scrollBy(0,14);else if(d.cy<top+36)scrollBy(0,-14)}
 // Steps can differ in width (#53): a gate lands on the gate nearest where the marker is dragged to, a bar in the
 // step under its middle (geo.ex holds the gates, one more past the last step for a new one).
 const dx=d.cx-d.x0+(Scroll.hsGet('map')-d.sx),vs=Core.geo.vs,last=vs[vs.length-1]||0,E=Core.geo.ex,RH=Core.geo.RH;let c=0,tgt;
 if(d.gt){const k0=vs.filter(s=>s<=d.from).length,x=E[k0]+dx;for(let i=1;i<=vs.length+1;i++)if(Math.abs(E[i]-x)<Math.abs(E[c]-x))c=i;if(d.rel&&c>vs.length)c=vs.length;tgt=c===k0?d.from:c===0?(vs[0]||1)-1:c<=vs.length?vs[c-1]:last+1}
 else{const p=Core.geo.pt[d.id],x=(p?(p.l+p.r)/2:E[Math.max(0,vs.indexOf(d.from))])+dx;for(let i=1;i<=vs.length;i++)if(E[i]<=x)c=i;tgt=c<vs.length?vs[c]:Math.min(Core.geo.N+1,last+1)}
 d.tgt=tgt;
 // The row: unchanged (null) until more than half a row up or down, then the spot at the row's middle, or false: not here.
 const R=d.row,dy=R?Math.max(R.lo,Math.min(R.hi,d.cy-d.y0+(scrollY-d.sy))):0,s=R&&Math.abs(dy)>RH/2?rowSlotAt(R,(R.i+.5)*RH+dy)||false:null;
 if(R)R.tgt=s;
 if(d.gt){d.el.style.left=(d.l0+dx)+'px';if(R)d.el.style.top=(d.t0+dy)+'px'}else d.el.style.transform=`translate(${dx}px,${dy}px)`;
 const bad=tgt<d.min,moved=tgt!==d.from;
 d.gh.className='ghost'+(d.gt?' gl':'')+(bad?' bad':'');d.gh.style.cssText=d.gt?`left:${E[c]-1}px;height:${Core.geo.H}px`:`left:${E[c]+3}px;width:${E[c+1]-E[c]-6}px;height:${Core.geo.H}px`;
 const st=d.gt?(bad?(d.rel?`Too early. Its last task lands in step ${d.min}`:`Too early. Snaps to ${Actions.gateTxt(d.min)}`):moved?`Move to ${Actions.gateTxt(tgt)}`:'No change'):bad?`Too early. Step ${d.min} at the soonest`:moved?`Move to step ${tgt}`:`Step ${tgt} (no change)`;
 d.gh.firstChild.textContent=st;
 if(!R)return dragRaf(sx,sy);
 // Once the row is in play, the Work breakdown's drop line and hint ("Move to after 1.2.1") show it, the hint led by
 // the step part when that changes too ("Move to step 4 · after 1.2.1"). A spot that's not allowed has no line, only
 // the hint; the step part still applies.
 const [lw,lc]=d.ln,sp=s&&!s.same&&('at' in s?(s.at===null?'off the priority list':`priority ${s.at+1}`):s.ref?`${s.after?'after':'before'} ${C.lbl[s.ref]}`:`into ${C.lbl[s.p]}`);
 const rw=s===false?(R.pr?'Not here: drop it between tasks, or under Not prioritized':rowNo(map[d.id])):sp&&!(bad||moved)?s.txt||(s.ref?'Move to '+sp:'Move '+sp):sp;
 lw.hidden=s===null;lc.hidden=!s;lw.className='rdl'+(s?'':' bad');lw.style.cssText=`top:${s?s.y:(R.i+.5)*RH+dy}px;left:${R.x}px`;if(s)lc.style.cssText=`top:${s.y}px;left:0`;
 lw.firstChild.textContent=bad||moved?st+(rw?' · '+rw:''):rw||'No change';
 dragRaf(sx,sy);
}
// Keeps dragAt() going while the last one scrolled, so the map scrolls on with the pointer resting by an edge.
function dragRaf(sx,sy){if(Scroll.hsGet('map')!==sx||scrollY!==sy)Core.drag.raf=requestAnimationFrame(dragAt)}
// Swallows the click that ends a drag. After Esc the button is still down, so the click after its release too.
function dragNoClick(esc){
 Core.noClick=true;if(!esc){setTimeout(()=>{Core.noClick=false},0);return}
 const off=()=>{removeEventListener('pointerup',off);removeEventListener('pointercancel',off);setTimeout(()=>{Core.noClick=false},0)};addEventListener('pointerup',off);addEventListener('pointercancel',off);
}
function dragEnd(cancel,esc){
 if(!Core.drag)return;const d=Core.drag;Core.drag=null;if(!d.on)return;
 cancelAnimationFrame(d.raf);Core.grid.classList.remove('dragging');dragNoClick(esc);
 if(cancel){render();return}
 const s=d.row?.tgt;
 if(d.rel)Actions.moveRelGate(d.id,d.tgt);else(d.gt?Actions.moveGate:Actions.moveTo)(d.id,d.tgt,s&&!s.same?rowPut(map[d.id],s):null);
}
// Reordering rows. Press a Work breakdown row (or its grip) and drag it up or down; a line and hint
// show where it lands. Tasks land in any feature and features in any objective (as the editor's
// Feature field does), objectives among objectives, milestones and externals among their siblings.
// What is shown under a row moves with it. Steps and links don't change. One drop is one mut().
let rowMv=null;
const rowUnder=(n,a)=>{for(let p=map[n.parent];p;p=map[p.parent])if(p===a)return true;return false};
const rowNo=it=>'Not here: '+(it.type==='task'?'tasks go inside a feature':it.type==='feat'?'features go inside an objective':it.type==='obj'?'objectives go between objectives':`it stays ${it.parent?'under '+C.lbl[it.parent]:'in its section'}. Show under in its editor moves it`);
Core.views.addEventListener('pointerdown',e=>{
 if(e.button!==0||view!=='map'||!e.target.isConnected)return;
 const el=e.target.closest('.labels>.lr[data-id]');if(!el||!map[el.dataset.id]||Core.prioRows&&map[el.dataset.id].type!=='task')return;
 rowMv={id:el.dataset.id,el,lab:el.parentNode,y0:e.clientY,cy:e.clientY,pid:e.pointerId,on:false,raf:0};
});
// Drop spots for it among the visible rows: before or after a row of its type ("after" is below
// everything shown under that row), or into an objective or feature that shows none of its type.
// Spots at the same height collapse into one; same marks a spot that leaves the order as it is.
// spans are the rows each row of its type covers with what's shown under it: over one, the nearer
// of its two edges is the spot. Elsewhere only a spot within 3/4 of a row counts.
function rowSlots(it,rows){
 const T=it.type,pk=it.parent||null,RH=Core.geo.RH,by=new Map(),spans=[];
 const at=S.items.filter(n=>(n.parent||null)===pk&&n.type===T&&n!==it).map(n=>n.id),now=S.items.filter(n=>(n.parent||null)===pk&&n.type===T).indexOf(it);
 const add=(y,p,ref,after)=>{const same=ref===it.id||p===pk&&(ref?at.indexOf(ref)+(after?1:0):at.length)===now,o=by.get(y);if(o&&(o.same||!same&&!after))return;by.set(y,{y,p,ref,after,same})};
 rows.forEach((n,i)=>{
  if(n.type===T&&(T==='task'||T==='feat'||T==='obj'||(n.parent||null)===pk)){
   let j=i;while(j+1<rows.length&&rowUnder(rows[j+1],n))j++;
   add(i*RH,n.parent||null,n.id,false);add((j+1)*RH,n.parent||null,n.id,true);spans.push([i*RH,(j+1)*RH]);
  }else if((T==='task'&&n.type==='feat'||T==='feat'&&n.type==='obj')&&!(rows[i+1]?.type===T&&rows[i+1].parent===n.id))add((i+1)*RH,n.id,null,false);
 });
 return {by,spans};
}
// Priority rows (#73): drop spots before each ranked task shown and after the last one, and one under the "Not prioritized"
// divider, which takes the task off the list. at is the task's index in the list without it (null: off the list). Over a
// ranked row the nearer edge is the spot; anywhere under the divider, the divider's.
function prSlots(it,rows){
 const RH=Core.geo.RH,by=new Map(),spans=[],p=S.prio.filter(x=>C.rank[x]),q=p.filter(x=>x!==it.id),di=rows.findIndex(r=>r.type==='nph');
 const add=(y,at)=>{const o={y,at,same:at===null?!C.rank[it.id]:p.indexOf(it.id)===at,txt:at===null?'Take it off the priority list':`Move to priority ${at+1}`};by.set(y,o);return o};
 let last=-1;
 rows.forEach((n,i)=>{if(n.type==='task'&&C.rank[n.id]){add(i*RH,n.id===it.id?p.indexOf(it.id):q.indexOf(n.id));spans.push([i*RH,(i+1)*RH]);last=i}});
 if(last<0)add(di*RH,q.length);else add((last+1)*RH,rows[last].id===it.id?p.indexOf(it.id):q.indexOf(rows[last].id)+1);
 spans.push([(di+1)*RH,rows.length*RH,add((di+1)*RH,null)]);
 return {by,spans};
}
function rowSlotAt(m,y){
 const sp=m.spans.find(([a,b])=>y>=a&&y<b);if(sp)return sp[2]||m.by.get(y-sp[0]<sp[1]-y?sp[0]:sp[1]);
 let s=null,bd=Core.geo.RH*.75;for(const o of m.by.values()){const d=Math.abs(o.y-y);if(d<bd){bd=d;s=o}}return s;
}
function rowMvStart(m){
 const it=map[m.id],rows=Core.rowsVisible({prio:Core.prioRows}),i=rows.findIndex(r=>r.id===m.id),els=[...m.lab.children].filter(c=>c.classList.contains('lr'));
 if(i<0||els.length!==rows.length){rowMv=null;return}
 let j=i;while(j+1<rows.length&&rowUnder(rows[j+1],it))j++;
 m.on=true;try{m.el.setPointerCapture(m.pid)}catch(_){}
 m.blk=els.slice(i,j+1);m.blk.forEach(r=>r.classList.add('rmv'));m.lo=-i*Core.geo.RH;m.hi=(rows.length-j-1)*Core.geo.RH;
 m.ly0=m.y0-m.lab.getBoundingClientRect().top;m.pr=Core.prioRows;Object.assign(m,(m.pr?prSlots:rowSlots)(it,rows));m.x=MapV.rowPad(m.pr?0:Core.lvlOf(it),Core.lastW,Sizes.mapZ);
 m.ln=document.createElement('div');m.ln.innerHTML='<span></span>';m.lab.appendChild(m.ln);
 Core.grid.classList.add('rowdrag');lkHide();
}
function rowMvMove(e){
 const m=rowMv;if(!m||e.pointerId!==m.pid)return;
 if(!m.on){if(Math.abs(e.clientY-m.y0)<6)return;rowMvStart(m);if(!rowMv)return}
 e.preventDefault();m.cy=e.clientY;rowMvAt();
}
// Follows the pointer within the rows, and keeps scrolling the page while the pointer rests near the top (under the
// sticky header) or bottom of the visible map.
function rowMvAt(){
 const m=rowMv;if(!m||!m.on)return;m.raf=0;
 const r=Core.board.getBoundingClientRect(),top=Core.grid.querySelector('.hdr').getBoundingClientRect().bottom,bot=Math.min(r.bottom,innerHeight),sy=scrollY;
 const v=r.height?(m.cy>bot-36?1:m.cy<top+36?-1:0):0;if(v)scrollBy(0,v*14);
 const y=m.cy-m.lab.getBoundingClientRect().top,dy=Math.max(m.lo,Math.min(m.hi,y-m.ly0));m.blk.forEach(el=>el.style.transform=`translateY(${dy}px)`);
 const s=rowSlotAt(m,y);
 m.tgt=s;m.ln.className='rdl'+(s?'':' bad');m.ln.style.cssText=`top:${s?s.y:y}px;left:${m.x}px`;
 m.ln.firstChild.textContent=s?(s.same?'No change':s.txt||(s.ref?`Move to ${s.after?'after':'before'} ${C.lbl[s.ref]}`:`Move into ${C.lbl[s.p]}`)):m.pr?'Not here: drop it between tasks, or under Not prioritized':rowNo(map[m.id]);
 if(v&&scrollY!==sy)m.raf=requestAnimationFrame(rowMvAt);
}
// The change a drop spot s makes, to run inside mut(): a priority, or a place in the outline (a parent it lands in opens).
const rowPut=(it,s)=>'at' in s?()=>Core.prioPut(it.id,s.at):()=>{const np=s.p!==(it.parent||null);Actions.placeItem(it.id,s.p,s.ref,s.after);if(np&&map[s.p])map[s.p].collapsed=false};
function rowMvEnd(cancel,esc){
 const m=rowMv;if(!m)return;rowMv=null;if(!m.on)return;
 cancelAnimationFrame(m.raf);Core.grid.classList.remove('rowdrag');dragNoClick(esc);
 const s=m.tgt,it=map[m.id];
 if(cancel||!s||s.same||!it){render();return}
 mut(rowPut(it,s));
}
window.addEventListener('pointermove',rowMvMove,{passive:false});
window.addEventListener('pointerup',()=>rowMvEnd(false));
window.addEventListener('pointercancel',()=>rowMvEnd(true));
// Drawing links. Hovering a task bar, milestone or external shows a handle on its start (left) and
// end (right) edge. Dragging a handle onto another item adds a link to the item it is dropped on:
// the dragged edge is the predecessor's, the drop edge the successor's (end → start = FS, and so on).
let ld=null,lkHov=null;
function lkShow(id){
 const p=Core.geo.pt&&Core.geo.pt[id],ch=Core.grid.querySelector('.chart');if(!p||!ch){lkHide();return}
 if(lkHov&&lkHov.id===id&&lkHov.els[0].isConnected)return;
 lkHide();
 lkHov={id,els:['S','F'].map(s=>{const h=document.createElement('i');h.className='lkh';h.dataset.side=s;h.title=`Drag from the ${s==='S'?'start':'end'} of ${C.lbl[id]} onto another item to link them`;h.style.left=(s==='S'?p.l:p.r)+'px';h.style.top=p.y+'px';ch.appendChild(h);return h})};
}
function lkHide(){if(lkHov){lkHov.els.forEach(h=>h.remove());lkHov=null}}
const lkWhy=(a,b)=>map[b].deps.some(l=>l.id===a)?{tag:'Already linked',msg:`${C.lbl[b]} already depends on ${C.lbl[a]}. Change that link in ${C.lbl[b]}'s editor`}:Core.downOf([b]).has(a)?{tag:'Would make a loop',msg:`${C.lbl[a]} already waits on ${C.lbl[b]}, so the link would make a loop`}:null;
function lkHit(x,y){
 const row=Math.floor(y/Core.geo.RH);let id=null,bd=1e9;
 for(const k in Core.geo.pt){const p=Core.geo.pt[k];if(p.row!==row||k===ld.id||x<p.l-8||x>p.r+8)continue;const d=Math.abs(x-(p.l+p.r)/2);if(d<bd){bd=d;id=k}}
 if(!id)return null;const p=Core.geo.pt[id],side=x<(p.l+p.r)/2?'S':'F';
 return {id,side,type:ld.side+side,x:side==='S'?p.l:p.r,y:p.y,h:p.h,why:lkWhy(ld.id,id)};
}
Core.views.addEventListener('pointerdown',e=>{
 const h=e.target.closest('.lkh');if(!h||e.button!==0||!lkHov)return;const p=Core.geo.pt[lkHov.id],s=h.dataset.side;if(!p)return;
 e.preventDefault();lkHov.els.forEach(x=>{if(x!==h)x.remove()});
 ld={id:lkHov.id,side:s,el:h,x0:e.clientX,y0:e.clientY,sx:s==='S'?p.l:p.r,sy:p.y,on:false,hit:null};lkHov=null;
 try{h.setPointerCapture(e.pointerId)}catch(_){}
});
function lkMove(e){
 if(!ld)return;
 const ch=Core.grid.querySelector('.chart');if(!ch||!ld.el.isConnected){lkEnd(true);return}
 if(!ld.on){if(Math.abs(e.clientX-ld.x0)+Math.abs(e.clientY-ld.y0)<5)return;ld.on=true;
  Core.grid.classList.add('linking');ld.el.classList.add('on');
  ch.insertAdjacentHTML('beforeend','<svg class="lkd idle" aria-hidden="true"><defs><marker id="mlkd" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path class="ah" d="M0,0L8,4L0,8z"/></marker></defs><path class="e" marker-end="url(#mlkd)"/></svg><i class="lke" hidden></i><span class="lkt" hidden></span>');
  ld.svg=ch.querySelector('.lkd');ld.edge=ch.querySelector('.lke');ld.lab=ch.querySelector('.lkt')}
 e.preventDefault();
 const b=Core.board.getBoundingClientRect(),sx=Scroll.hsGet('map'),top=Core.grid.querySelector('.hdr').getBoundingClientRect().bottom;
 if(e.clientX>b.right-48)Scroll.hsSet('map',sx+16);else if(e.clientX<b.left+Core.geo.LW+48)Scroll.hsSet('map',sx-16);
 if(e.clientY>Math.min(b.bottom,innerHeight)-40)scrollBy(0,16);else if(e.clientY<top+40)scrollBy(0,-16);
 const r=ch.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,hit=lkHit(x,y);ld.hit=hit;
 const ex=hit?hit.x:x,ey=hit?hit.y:y,ds=ld.side==='S'?-1:1,de=hit?(hit.side==='S'?-1:1):0,k=Math.max(28*Sizes.mapZ,Math.abs(ex-ld.sx)/3),cls=hit?(hit.why?'bad':hit.type):'idle';
 ld.svg.setAttribute('class','lkd '+cls);
 ld.svg.lastChild.setAttribute('d',`M${ld.sx},${ld.sy}C${ld.sx+ds*k},${ld.sy} ${ex+de*k},${ey} ${ex},${ey}`);
 ld.edge.hidden=ld.lab.hidden=!hit;
 if(hit){ld.edge.className='lke '+cls;ld.edge.style.cssText=`left:${hit.x}px;top:${hit.y}px;height:${hit.h+8*Sizes.mapZ}px`;
  ld.lab.className='lkt '+cls;ld.lab.style.cssText=`left:${hit.x}px;top:${hit.y-hit.h/2-6*Sizes.mapZ}px`;
  ld.lab.textContent=hit.why?hit.why.tag:`${hit.type} · ${Core.TYPES[hit.type]}`}
}
function lkEnd(cancel){
 if(!ld)return;const l=ld;ld=null;Core.grid.classList.remove('linking');
 for(const el of [l.el,l.svg,l.edge,l.lab])if(el)el.remove();
 if(!l.on)return;
 Core.noClick=true;setTimeout(()=>{Core.noClick=false},0);
 if(cancel||!map[l.id])return;
 const h=l.hit,a=C.lbl[l.id];
 if(!h||!map[h.id]){Actions.toast(`To link ${a}, drop the arrow on a task, milestone or external item.`);return}
 const b=C.lbl[h.id];
 if(h.why){Actions.toast(`Can't link ${a} to ${b}: ${h.why.msg}.`);return}
 Editor.edLk.add(h.id+'>'+l.id);mut(()=>{map[h.id].deps.push(Core.link(l.id,h.type));sel=h.id;selRel=null;Core.q=''});
 const c=document.getElementById('dep-'+l.id);if(c){c.scrollIntoView({block:'center'});c.classList.add('flash');document.getElementById('lt-'+l.id)?.focus({preventScroll:true})}
 Actions.toast(`${b} now depends on ${a}: ${h.type}, ${Core.TYPES[h.type].toLowerCase()}. Change the type or lag in the editor.`);
}
window.addEventListener('pointermove',lkMove,{passive:false});
window.addEventListener('pointerup',()=>lkEnd(false));
window.addEventListener('pointercancel',()=>lkEnd(true));
Core.grid.addEventListener('pointerover',e=>{
 if(ld||Core.drag||Core.td||lnd?.on||e.target.closest('.lkh'))return;
 const it=e.target.closest('.chart .b,.chart .mk,.chart .xk');if(it)lkShow(it.dataset.id);else lkHide();
});
Core.grid.addEventListener('pointerleave',()=>{if(!ld)lkHide()});
// A release's faint gate line down the chart shows while its triangle or label is hovered or focused (and while it's selected).
function relHov(id){Core.grid.querySelectorAll('.rgl').forEach(l=>l.classList.toggle('hov',l.dataset.rg===id))}
Core.grid.addEventListener('pointerover',e=>relHov(e.target.closest('[data-rmk]')?.dataset.rmk??null));
Core.grid.addEventListener('pointerleave',()=>relHov(null));
Core.grid.addEventListener('focusin',e=>relHov(e.target.closest('[data-rmk]')?.dataset.rmk??null));
Core.grid.addEventListener('focusout',()=>relHov(null));
// With Link tags off, pointing at a line (its hit band, or the tag shown for it) shows its tag (th from renderBoard).
let tgHov=null;
function tgShow(li){
 if(tgHov&&tgHov.li===li&&tgHov.el.isConnected)return;
 tgHide();const g=li===null?null:Core.geo.lines?.[+li],ch=Core.grid.querySelector('.chart');if(!g?.th||!ch)return;
 ch.insertAdjacentHTML('beforeend',g.th());tgHov={li,el:ch.lastElementChild};
}
function tgHide(){if(tgHov){tgHov.el.remove();tgHov=null}}
Core.grid.addEventListener('pointerover',e=>{if(!lnd?.on)tgShow(e.target.closest('.lnh,.lk.tgh')?.dataset.li??null)});
Core.grid.addEventListener('pointerleave',()=>{if(!lnd?.on)tgHide()});
// Nudging lines (#36). Each piece of a drawn line that can move has a hit band (.lnh, from renderBoard): press
// one and drag across it to slide that piece left/right or up/down, in 4px steps at 100% zoom, stopping at its
// limits (route()). The line, its tag and underlay redraw as it moves. Release saves the offset in the link's
// nudge with one mut(), keeping only pieces its current route has. A second press on the same piece within
// 500ms puts it back (counted here, as the press's default is prevented). Esc cancels.
let lnd=null,lnTap=null;
// Keeps only the nudges the line's route still has (lim), so ones that no longer apply drop out. Call inside mut().
function lnSet(l,nz,lim){const o={};for(const k in nz)if(k in lim&&nz[k])o[k]=nz[k];if(Object.keys(o).length)l.nudge=o;else delete l.nudge}
function lnDraw(g,nz){
 const [R,pa,pts]=g.draw(nz),t=g.tg&&g.tg(pts);
 for(const el of Core.grid.querySelectorAll(`.chart [data-li="${g.i}"]`)){
  const tn=el.tagName.toLowerCase();
  if(tn==='path')el.setAttribute('d',pa);
  else if(tn==='line'){const j=R.ks.indexOf(el.dataset.k);if(j<0)continue;const [x1,y1]=R.p[j],[x2,y2]=R.p[j+1];el.setAttribute('x1',x1);el.setAttribute('y1',y1);el.setAttribute('x2',x2);el.setAttribute('y2',y2)}
  else if(t){el.style.left=t[0]+'px';el.style.top=t[1]+'px'}
 }
}
Core.views.addEventListener('pointerdown',e=>{
 if(e.button!==0||view!=='map'||!e.target.isConnected)return;
 const h=e.target.closest('.lnh'),g=h&&Core.geo.lines?.[+h.dataset.li];if(!g)return;
 e.preventDefault();lkHide();
 const k=h.dataset.k,id=g.n.id+'>'+g.l.id+':'+k,t=lnTap;
 if(t&&t.id===id&&e.timeStamp-t.ts<500&&Math.abs(e.clientX-t.x)+Math.abs(e.clientY-t.y)<6){lnTap=null;if(g.l.nudge?.[k])mut(()=>lnSet(g.l,{...g.l.nudge,[k]:0},g.R.lim));return}
 lnTap={id,ts:e.timeStamp,x:e.clientX,y:e.clientY};
 lnd={g,k,el:h,v:'xab'.includes(k),x0:e.clientX,y0:e.clientY,pid:e.pointerId,on:false,n0:g.l.nudge||{},nz:null};
});
function lnMove(e){
 const m=lnd;if(!m||e.pointerId!==m.pid)return;
 const d=m.v?e.clientX-m.x0:e.clientY-m.y0;
 if(!m.on){if(Math.abs(d)<6)return;m.on=true;lnTap=null;try{m.el.setPointerCapture(m.pid)}catch(_){}m.el.classList.add('on');Core.grid.classList.add(m.v?'lnx':'lny')}
 e.preventDefault();
 const [v0,lo,hi]=m.g.R.lim[m.k],z=Sizes.mapZ,p=Math.max(lo,Math.min(hi,v0+Math.round(((m.n0[m.k]||0)+d/z)/4)*4*z));
 m.nz={...m.n0,[m.k]:Math.round((p-v0)/z)};lnDraw(m.g,m.nz);
}
function lnEnd(cancel){
 const m=lnd;if(!m)return;lnd=null;if(!m.on)return;
 Core.grid.classList.remove('lnx','lny');Core.noClick=true;setTimeout(()=>{Core.noClick=false},0);
 const l=m.g.l;
 if(cancel||!m.nz||Core.nzSig(m.nz)===Core.nzSig(m.n0)||!map[m.g.n.id]?.deps.includes(l)){render();return}
 mut(()=>lnSet(l,m.nz,m.g.R.lim));
}
window.addEventListener('pointermove',lnMove,{passive:false});
window.addEventListener('pointerup',()=>lnEnd(false));
window.addEventListener('pointercancel',()=>lnEnd(true));
Core.views.addEventListener('pointerdown',e=>{
 if(e.button!==0||!Core.tlGeo)return;
 const h=e.target.closest('[data-tdrag]');
 if(h){const n=map[h.dataset.tdrag];if(!n)return;
  if(n.type==='task'){let s0=Core.dn(n.startBy)??Core.dn(n.startedOn)??Core.dn(n.due),e0=Core.dn(n.due)??Core.dn(n.startBy)??Core.dn(n.doneOn);if(s0===null||e0===null)return;if(s0>e0)[s0,e0]=[e0,s0];Core.td={id:n.id,mode:e.target.closest('[data-h]')?.dataset.h||'m',el:h,x0:e.clientX,s0,e0,dx:0,on:false,pid:e.pointerId}}
  else{const d0=Core.dn(n.due);if(d0===null)return;Core.td={id:n.id,mode:'d',el:h,x0:e.clientX,s0:d0,e0:d0,dx:0,on:false,pid:e.pointerId}}
  return}
 const p=e.target.closest('.tlp');if(!p||e.target.closest('.sg,.tsum,.tln,.tko'))return;
 const r=p.getBoundingClientRect(),i=Math.floor((e.clientY-r.top)/Core.tlGeo.RH2),n=map[Core.tlGeo.ids[i]];
 if(!n||n.type!=='task'||n.startBy||n.due)return;
 const d0=Core.tlGeo.lo+Math.floor((e.clientX-r.left)/Core.tlGeo.ppd),g=document.createElement('div');
 g.className='tk draw';g.style.cssText=`left:${(d0-Core.tlGeo.lo)*Core.tlGeo.ppd}px;width:${Math.max(6,Core.tlGeo.ppd)}px;top:${i*Core.tlGeo.RH2+3}px`;p.appendChild(g);
 Core.td={id:n.id,mode:'n',el:g,x0:e.clientX,s0:d0,e0:d0,dx:0,on:false,pid:e.pointerId};
});
function tdRange(t){const D=Math.round(t.dx/Core.tlGeo.ppd);let s=t.s0,en=t.e0;
 if(t.mode==='m'){s+=D;en+=D}else if(t.mode==='s')s=Math.min(t.s0+D,t.e0);else if(t.mode==='e')en=Math.max(t.e0+D,t.s0);else if(t.mode==='n'){const x=t.s0+D;s=Math.min(t.s0,x);en=Math.max(t.s0,x)}else{s=en=t.s0+D}
 return [s,en,D]}
function tip(m){const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(Core.toastT)}
function tdMove(e){
 if(!Core.td)return;Core.td.dx=e.clientX-Core.td.x0;
 if(!Core.td.on){if(Math.abs(Core.td.dx)<4)return;Core.td.on=true;try{Core.td.el.setPointerCapture(Core.td.pid)}catch(_){}Core.td.el.classList.add('tdrag')}
 e.preventDefault();
 const [s,en]=tdRange(Core.td),X=d=>(d-Core.tlGeo.lo)*Core.tlGeo.ppd,n=map[Core.td.id],c=C.lbl[n.id];
 if(Core.td.mode==='d')Core.td.el.style.left=(X(s)+Core.tlGeo.ppd/2-7)+'px';else{Core.td.el.style.left=X(s)+'px';Core.td.el.style.width=Math.max(6,(en-s+1)*Core.tlGeo.ppd)+'px'}
 tip(Core.td.mode==='d'?`${c} ${n.type==='ext'?'expected':'due'} ${Core.fd(s)}`:Core.td.mode==='s'?`${c} start by ${Core.fd(s)} (due ${Core.fd(en)})`:Core.td.mode==='e'?`${c} due ${Core.fd(en)} (start by ${Core.fd(s)})`:`${c} start by ${Core.fd(s)}, due ${Core.fd(en)}`);
}
function tdEnd(cancel){
 if(!Core.td)return;const t=Core.td;Core.td=null;
 if(!t.on){if(t.mode==='n')t.el.remove();return}
 Core.noClick=true;setTimeout(()=>{Core.noClick=false},0);
 if(cancel){$('#toast').hidden=true;render();return}
 const [s,en,D]=tdRange(t),n=map[t.id],c=C.lbl[n.id];
 if(D===0&&t.mode!=='n'){$('#toast').hidden=true;render();return}
 mut(()=>{if(t.mode==='d')n.due=Core.iso(s);else if(t.mode==='s')n.startBy=Core.iso(s);else if(t.mode==='e')n.due=Core.iso(en);else{n.startBy=Core.iso(s);n.due=Core.iso(en)}});
 Actions.toast(t.mode==='d'?`${c} ${n.type==='ext'?'expected':'due'} ${Core.fd(s)}.`:t.mode==='s'?`${c} start by ${Core.fd(s)}.`:t.mode==='e'?`${c} due ${Core.fd(en)}.`:`${c} start by ${Core.fd(s)}, due ${Core.fd(en)}.`);
}
window.addEventListener('pointermove',tdMove,{passive:false});
window.addEventListener('pointerup',()=>tdEnd(false));
window.addEventListener('pointercancel',()=>tdEnd(true));
window.addEventListener('pointermove',dragMove,{passive:false});
window.addEventListener('pointerup',()=>dragEnd(false));
window.addEventListener('pointercancel',()=>dragEnd(true));
// Panning the map is view-only, so it skips mut(). Press on empty map space and drag to scroll the map
// sideways and the page up and down, 1:1 with the pointer; the sticky header and labels column stay put.
// Bars, milestones, externals, link tags and handles keep their own drag and click. Holding Space pans from
// anywhere on the map, bars included. Touch is left to scroll.js (sideways) and the page (up and down).
let pan=null,spaceOn=false;
Core.views.addEventListener('pointerdown',e=>{
 if(e.button!==0||e.pointerType==='touch'||view!=='map'||!Core.grid.contains(e.target)||e.target.closest('button,input,select,textarea,a,label,summary'))return;
 if(!spaceOn&&e.target.closest('[data-id],.lk,.lkh,.lnh,[data-tdrag],[data-tog],.hdr,.labels,.tl'))return;
 pan={x0:e.clientX,y0:e.clientY,sl:Scroll.hsGet('map'),st:scrollY,pid:e.pointerId,on:false};
 // Space-pan starts over bars too, so keep the bar drag, link and date handlers from seeing this press.
 if(spaceOn){e.stopPropagation();e.preventDefault()}
},true);
function panMove(e){
 if(!pan||e.pointerId!==pan.pid)return;
 const dx=e.clientX-pan.x0,dy=e.clientY-pan.y0;
 if(!pan.on){if(Math.abs(dx)+Math.abs(dy)<6)return;pan.on=true;try{Core.board.setPointerCapture(pan.pid)}catch(_){}Core.board.classList.add('panning');lkHide()}
 e.preventDefault();
 Scroll.hsSet('map',pan.sl-dx);scrollTo(scrollX,pan.st-dy);
}
function panEnd(){
 if(!pan)return;const p=pan;pan=null;Core.board.classList.remove('panning');
 if(p.on){Core.noClick=true;setTimeout(()=>{Core.noClick=false},0)}
}
window.addEventListener('pointermove',panMove,{passive:false});
window.addEventListener('pointerup',panEnd);
window.addEventListener('pointercancel',panEnd);
document.addEventListener('selectstart',e=>{if(pan||rowMv)e.preventDefault()});
// Space is only taken over when focus is not on a field, button or row, so typing and keyboard activation still work.
function spacePan(on){if(spaceOn!==on){spaceOn=on;Core.board.classList.toggle('spacepan',on)}}
document.addEventListener('keydown',/** @param {ElEvent<KeyboardEvent>} e */e=>{
 if(e.code!=='Space'||view!=='map'||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('input,textarea,select,button,a,summary,[contenteditable],[role=button],[tabindex]'))return;
 e.preventDefault();spacePan(true);
});
document.addEventListener('keyup',e=>{if(e.code==='Space')spacePan(false)});
window.addEventListener('blur',()=>spacePan(false));
const ns={
 dragEnd,lkEnd,lnEnd,rowMvEnd,tdEnd,
 // State: other files read and set these through the namespace.
 get ld(){return ld},set ld(v){ld=v},get lnd(){return lnd},set lnd(v){lnd=v},get pan(){return pan},set pan(v){pan=v},
 get rowMv(){return rowMv},set rowMv(v){rowMv=v}
};
return /** @type {Closed<typeof ns>} */(ns);
})();
