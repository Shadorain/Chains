// Relyk Chains: the plan summary, feature colours, row helpers, the timeline and the map (renderBoard).
// Classic script, no modules. Private to this file except the MapV namespace it returns; other files use
// MapV.name. Load-time code may use only earlier files' namespaces (AGENTS.md, Globals).
var MapV=(()=>{
// The plan summary above the views (#47): progress on the left, then only the problems that need attention.
// Each segment, chip and the externals count sets `focus` by data-focus, which focusSet() turns into the highlight.
let smryOpen=false;
function renderStats(){
 const c={};C.order.forEach(t=>{c[C.eff[t.id]]=(c[C.eff[t.id]]||0)+1});
 const down=C.order.filter(t=>Core.held(t.id)&&C.eff[t.id]!=='blocked').length,mr=C.mss.filter(m=>C.done(m.id)).length;
 const all=[...C.mss,...C.exts,...C.order,...C.feats].flatMap(n=>C.own(n)),bl=all.filter(l=>l.st==='blocked').length,nw=Object.keys(C.warn).length;
 const dfl=[...C.mss,...C.exts,...C.order].map(n=>C.df[n.id]||{}),nl=dfl.filter(f=>f.ls||f.od).length,no=dfl.filter(f=>f.od).length,nr=dfl.filter(f=>f.rk).length;
 const lh=[...C.mss,...C.exts,...C.order].filter(n=>Core.lateHeld(n.id)&&!C.df[n.id]?.od&&!C.df[n.id]?.ls).length;
 const xd=C.exts.filter(x=>C.done(x.id)).length,xo=C.exts.filter(x=>!C.done(x.id)),xbad=xo.some(x=>C.df[x.id]?.od||C.df[x.id]?.rk);
 const n=C.order.length,nd=c.done||0,pct=n?Math.min(nd<n?99:100,Math.round(nd/n*100)):0,pr=k=>`data-focus="${k}" aria-pressed="${Core.focus===k}"`;
 const segs=[['done','done'],['doing','in progress'],['ready','ready now'],['waiting','waiting'],['blocked','blocked']].filter(([k])=>c[k]);
 const bar=n?`<div class="pb" role="group" aria-label="Tasks by status. Click a part to highlight those tasks">${segs.map(([k,l])=>`<button class="pbs ${k}" style="flex-grow:${c[k]}" ${pr(k)} ${Core.tipA(`${c[k]} ${l}`)}></button>`).join('')}</div>`:'';
 const meta=[C.mss.length?`${mr} of ${C.mss.length} milestones`:'',C.exts.length?`<button class="pmx" ${pr('ext')} title="Highlight the external items not yet delivered and the work that waits on them">${xd} of ${C.exts.length} externals delivered</button>`:''].filter(Boolean).join(' · ');
 const chip=(k,cls,html,tip)=>`<button class="chip alert ${cls}" ${pr(k)} title="${tip}. Click to highlight them"><span>${html}</span></button>`,s=(v,one,many)=>v===1?one:many;
 const chips=[
  c.blocked||down?chip('blocked','a-red',`<b>${c.blocked||0}</b> blocked${down?` · ${down} held up`:''}`,'Blocked tasks and the tasks held up behind them'):'',
  nl||lh?chip('late','a-late',`<b>${nl}</b> late${no?` · ${no} overdue`:''}${lh?` · ${lh} held up`:''}`,'Late or overdue items and the ones held up by overdue work'):'',
  nr?chip('risk','a-risk',`<b>${nr}</b> at risk`,'Items at risk of missing their date'):'',
  nw?chip('warn','a-red',`<b>${nw}</b> ${s(nw,'link conflict','link conflicts')}`,'Tasks whose status breaks a link: started or finished before what they wait on'):'',
  bl?chip('bklink','a-red',`<b>${bl}</b> blocked ${s(bl,'link','links')}`,`${bl} of ${all.length} links are marked blocked`):'',
  xbad?chip('ext','a-late',`<b>${xo.length}</b> ${s(xo.length,'external','externals')} not delivered`,'External items not yet delivered, some overdue or at risk, and the work that waits on them'):''
 ].filter(Boolean);
 // The status date sits in the header next to Last saved; phones hide that, so the summary carries its own copy there.
 const asTx=`As of ${Core.fd(C.T)}${S.cal.asof?' (set)':''}`,asTip=(S.cal.asof?'Status date, set in Plan settings':'Status date: today')+'. Late, overdue and at-risk are worked out as of this date. Click to change it';
 const tal=$('#tal');tal.classList.toggle('open',smryOpen);
 Core.redraw(tal,`<div class="tpg">${bar}<span class="ptx">${n?`<b>${nd} of ${n}</b> ${s(n,'task','tasks')} done · ${pct}%`:'No tasks yet'}</span>${meta?`<span class="pmeta"><span>${meta}</span></span>`:''}<button class="pmx asof" data-cal="0" title="${asTip}">${asTx}</button></div>`+
  (chips.length?`<button class="chip amore" aria-expanded="${smryOpen}" aria-controls="att">${chips.length} need attention ${icn('chev-down')}</button>`:'')+
  `<div class="att${chips.length?' has':''}" id="att" role="group" aria-label="Needs attention">${chips.join('')||`<span class="aok">${icn('check')}Nothing blocked or late</span>`}</div>`);
 const ab=$('#asof-btn');ab.innerHTML=icn('calendar')+asTx;ab.title=asTip;
 $('#undo').disabled=!Core.hist.length;
 $('#note').hidden=!S.sample||!!(Store.cur&&Store.LS.get('planner.notex.'+Store.cur.id));
 for(const [s,on] of [['#crit',Core.critOn],['#lines',Core.linesOn],['#tags',Core.tagsOn]])$(s).setAttribute('aria-checked',on);
 if(document.activeElement!==Core.ttl)Core.ttl.value=S.title;
 Wiring.renderFlt();
}
// Feature colours (docs/DESIGN.md, Colour): one lightness and chroma, the same hue families in the same places. Plans
// store the literal hex, so PAL0, the palette before the retune (decision 35), shows as the swatch in its place.
const PAL=['#3673cb','#038586','#725abd','#b64466','#cd9130','#3b874a','#708c34','#93499e','#4391b1','#535c66'],PAL0=['#2f6fdb','#0c8599','#7048e8','#c2255c','#f59f00','#2b8a3e','#5c940d','#9c36b5','#1098ad','#495057'],palNow=c=>{const i=PAL0.indexOf(c);return i<0?c:PAL[i]},okc=v=>/^#[0-9a-fA-F]{6}$/.test(String(v??''))?String(v):'';
const fcol=n=>{const f=n.type==='feat'?n:n.type==='obj'?null:map[n.parent]?.type==='feat'?map[n.parent]:null;return f&&palNow(okc(f.color))};
const fcs=n=>{const c=fcol(n);return c?`<i class="fcs ${n.type}" style="background:${c}"></i>`:''};
const featsOf=o=>(kids[o.id]||[]).filter(f=>f.type==='feat');
const featDone=f=>{const ts=Core.tasksUnder(f);return ts.length>0&&ts.every(t=>t.status==='done')};
const featLate=f=>Core.tasksUnder(f).some(t=>C.df[t.id]?.od||C.df[t.id]?.ls);
const featRisk=f=>!featLate(f)&&Core.tasksUnder(f).some(t=>C.df[t.id]?.rk);
const objCount=o=>{const fs=featsOf(o);return {n:fs.length,d:fs.filter(featDone).length,fs}};
// Left padding of a Work breakdown row at outline level lvl. The first 14px hold the reorder grip.
const rowPad=(lvl,W,zf)=>(14+lvl*(W<600?10:18))*zf;
// A collapsible section row in the Work breakdown (Milestones, External dependencies, Releases): tog is its TOGK key.
const secRow=(tog,cls,open,name,meta,style,extra='',attrs='')=>`<div class="lr ${cls}" data-tog="${tog}" role="button" tabindex="0" aria-expanded="${open}"${attrs} style="${style}"><span class="car" aria-hidden="true">${icn(open?'chev-down':'chev-right')}</span><span class="nm">${name}</span><span class="ow">${meta}</span>${extra}</div>`;
// A row's accessible name: kind, ID, name and state, which the map and Gantt otherwise show only by colour and shape.
const rowLbl=n=>{const ts=n.type==='obj'||n.type==='feat'?Core.tasksUnder(n):null,f=C.df[n.id]||{};return esc(`${Core.KIND[n.type]} ${C.lbl[n.id]} ${n.name||'Untitled'}: ${ts?`${ts.filter(t=>t.status==='done').length} of ${ts.length} tasks done`:Core.LBL[C.eff[n.id]]}${f.od?`, overdue ${Core.days(f.od)}`:f.ls?`, late start ${Core.days(f.ls)}`:''}${f.rk&&!f.od?', at risk':''}${!ts&&Core.held(n.id)?', held up by blocked work':''}`)};
// The status glyph of a task (dot), milestone (diamond) or external item (square), '' for objectives and features: one
// per-kind hook for every item row. rich (the map's Work breakdown) adds the held-up marks and a tooltip.
const GLYPH={task:'dot',ms:'dia',ext:'xq'};
const kindGlyph=(n,rich)=>{const g=GLYPH[n.type],ef=C.eff[n.id];if(!g)return '';if(!rich)return `<span class="${g} ${ef}"></span>`;const lh=n.type==='task'&&Core.lateHeld(n.id);return `<span class="${g} ${ef}${lh?' lchain':''}${n.type!=='ext'&&Core.held(n.id)?' chain':''}" title="${Core.LBL[ef]}${lh?', held up by overdue work':''}"></span>`};
function tlDates(n){
 if(n.type==='task')return [n.startBy,n.startedOn,n.due,n.doneOn].map(Core.dn).filter(v=>v!==null);
 if(n.type==='ms')return [Core.dn(n.due)].filter(v=>v!==null);
 if(n.type==='ext')return [n.due,n.doneOn].map(Core.dn).filter(v=>v!==null);
 if(n.type==='feat'||n.type==='obj')return Core.tasksUnder(n).flatMap(tlDates);
 return [];
}
// flat: the map's Priority rows (#73), where every label sits at the left edge.
function renderTimeline(rows,W,LW,full,flat){
 const tl=S.tl,z=Core.ZO[tl.zoom],T=C.T;
 const list=rows.filter(r=>r.type!=='msh'&&r.type!=='exth'&&r.type!=='nph'&&(!tl.only||tlDates(r).length));
 const all=[...list.flatMap(tlDates),...S.releases.map(r=>Core.dn(r.due)).filter(v=>v!==null),T];
 // ±10 years around the status date: one stray date (year 0002, 9999) would otherwise build millions of cells.
 const lo0=Math.max(T-3653,Math.min(...all)),hi0=Math.min(T+3653,Math.max(...all));
 const mY=n=>{const d=Core.dObj(n);return Core.MON[d.getUTCMonth()]+' '+d.getUTCFullYear()};
 const rangeTxt=list.length?`${mY(lo0)} to ${mY(hi0)}`:'No dates yet';
 const open=full||tl.open;
 const head=`<div class="tlh">${full?'':`<button class="car" data-tl="toggle" aria-expanded="${tl.open}" aria-label="${tl.open?'Collapse':'Expand'} timeline">${icn(tl.open?'chev-down':'chev-right')}</button>`}<b>${full?'Gantt':'Timeline'}</b><span class="muted">${rangeTxt}</span>${open?`<span class="tlsp"></span>${Core.segHtml('Timeline scale','tl',Object.entries(Core.ZO).map(([k,o])=>['z-'+k,o.label]),'z-'+tl.zoom)}<button class="btn sm" data-tl="only" aria-pressed="${tl.only}">Dated items only</button>`:''}</div>`;
 if(!open){Core.tlGeo=null;return {html:`<div class="tl" style="width:${W}px">${head}</div>`,h:36,tx:0}}
 const ppd=z.ppd,lo=Core.uStart(lo0-2,z.bot);let hi=Core.uNext(Core.uStart(hi0+3,z.bot),z.bot);
 while((hi-lo)*ppd<W-LW-6)hi=Core.uNext(hi,z.bot);
 const span=Math.round((hi-lo)*ppd),X=d=>(d-lo)*ppd,RH2=30,H2=Math.max(list.length,1)*RH2;
 let ax='',gl='',bars='',lab='';
 // A month cutting into the range's start can be too narrow for "Oct 2026": it says "Oct '26", or nothing when narrower still.
 const mYfit=(n,w)=>w>=76?mY(n):w>=46?`${Core.MON[Core.dObj(n).getUTCMonth()]} '${String(Core.dObj(n).getUTCFullYear()).slice(2)}`:'';
 for(const [u,cls] of [[z.top,'up'],[z.bot,'lo']]){for(let n=Core.uStart(lo,u);n<hi;n=Core.uNext(n,u)){const a=Math.max(n,lo),b=Math.min(Core.uNext(n,u),hi),now=cls==='lo'&&T>=n&&T<Core.uNext(n,u);const txt=cls==='up'?(u==='month'?mYfit(n,(b-a)*ppd):Core.uLabel(n,u)):Core.uLabel(n,u);ax+=`<span class="tlu ${cls}${now?' now':''}" style="left:${X(a)}px;width:${(b-a)*ppd}px">${txt}</span>`;if(cls==='lo')gl+=`<i class="tlg" style="left:${X(n)}px"></i>`}}
 if(z.bot==='day')for(let n=lo;n<hi;n++){const w=Core.dObj(n).getUTCDay();if(w===0||w===6)gl+=`<i class="tlw" style="left:${X(n)}px;width:${ppd}px"></i>`}
 S.releases.forEach(r=>{const d=Core.dn(r.due);if(d!==null&&d>=lo&&d<hi)gl+=`<i class="tlr" style="left:${X(d)+ppd/2}px" title="${esc(r.name)} due ${Core.fd(d)}"></i>`});
 const tx=X(T)+ppd/2;gl+=`<i class="tlt" style="left:${tx-1}px" title="Today, ${Core.fd(T)}"></i>`;
 const tipD=(l,v)=>v?`${l} ${Core.fd(Core.dn(v))}`:'';
 list.forEach((n,i)=>{
  const y=i*RH2,lvl=flat?0:Core.lvlOf(n),cd=esc(C.lbl[n.id]);
  lab+=`<div class="tlrow"><div class="tll ${n.type}" data-id="${esc(n.id)}" role="button" tabindex="0" aria-label="${rowLbl(n)}" style="width:${LW}px;padding-left:${6+lvl*14}px">${fcs(n)}${kindGlyph(n)}<span class="cd${Core.idk(n.id)}">${cd}</span><span class="nm">${esc(n.name)||'Untitled'}</span></div></div>`;
  const f=C.df[n.id]||{};
  if(n.type==='task'){
   const sb=Core.dn(n.startBy),du=Core.dn(n.due),st=Core.dn(n.startedOn),dd=Core.dn(n.doneOn),done=n.status==='done',started=done||n.status==='doing'||st!==null;
   let s0=sb??du,e0=du??sb;if(s0!==null&&s0>e0)[s0,e0]=[e0,s0];
   const a0=st??(done?dd:n.status==='doing'?(s0??T):null),a1=done?(dd??a0):(started?T:null),segs=[];
   if(a0!==null&&a1!==null&&a1>=a0){const c=done?'done':'prog';if(du!==null&&a1>du){if(du>=a0)segs.push([a0,du,c]);segs.push([Math.max(a0,du+1),a1,'over'])}else segs.push([a0,a1,c])}
   if(!started&&s0!==null&&T>s0)segs.push([s0,T,'ls']);
   const what=done?'Done':n.status==='doing'?'In progress':n.status==='blocked'?'Blocked':'Not started';
   const tip=esc(`${C.lbl[n.id]} ${n.name}. ${what}. `+[tipD('Start by',n.startBy),tipD('due',n.due),tipD('started',n.startedOn),tipD('done',n.doneOn)].filter(Boolean).join(', ')+(f.od?`. ${Core.days(f.od)} past due`:'')+(f.ls?`. Should have started ${Core.days(f.ls)} ago`:''));
   const seg=(base)=>segs.map(([a,b,c])=>`<i class="sg ${c}" style="left:${X(a)-base}px;width:${Math.max(4,(b-a+1)*ppd)}px"></i>`).join('');
   if(s0!==null)bars+=`<div class="tk${n.status==='blocked'||C.eff[n.id]==='blocked'?' blk':''}" data-id="${esc(n.id)}" data-tdrag="${esc(n.id)}" role="button" tabindex="0" ${Core.tipA(`${tip}`)} style="left:${X(s0)}px;width:${Math.max(6,(e0-s0+1)*ppd)}px;top:${y+6}px">${seg(X(s0))}<i class="th l" data-h="s"></i><i class="th r" data-h="e"></i></div>`;
   else if(segs.length)bars+=`<div class="tko" data-id="${esc(n.id)}" title="${tip}" style="left:0;top:${y+6}px">${seg(0)}</div>`;
  }else if(n.type==='ms'||n.type==='ext'){
   const d=Core.dn(n.due),dd=n.type==='ext'&&n.status==='delivered'?Core.dn(n.doneOn):null,cls=n.type==='ms'?'dia':'xq';
   const tip=esc(`${C.lbl[n.id]} ${n.name}. ${Core.LBL[C.eff[n.id]]}. ${[tipD(n.type==='ms'?'Due':'Expected',n.due),tipD('delivered',dd!==null?n.doneOn:'')].filter(Boolean).join(', ')}${f.od?`. ${Core.days(f.od)} past due`:''}`);
   if(d!==null&&dd!==null&&d!==dd)bars+=`<i class="tln" style="left:${X(Math.min(d,dd))+ppd/2}px;width:${Math.abs(dd-d)*ppd}px;top:${y+14}px"></i>`;
   if(d!==null)bars+=`<span class="tmk${f.od?' od':''}" data-id="${esc(n.id)}" data-tdrag="${esc(n.id)}" role="button" tabindex="0" aria-label="${tip}" title="${tip}. Drag to change the date" style="left:${X(d)+ppd/2-8}px;top:${y+7}px"><span class="${cls} ${dd!==null?'':C.eff[n.id]}"></span></span>`;
   if(dd!==null)bars+=`<span class="tmk" data-id="${esc(n.id)}" role="button" tabindex="0" ${Core.tipA(`${tip}`)} style="left:${X(dd)+ppd/2-8}px;top:${y+7}px"><span class="${cls} delivered"></span></span>`;
  }else{
   const ds=tlDates(n);if(ds.length){
    const a=Math.min(...ds),b=Math.max(...ds),ob=n.type==='obj',ts=Core.tasksUnder(n),x=X(a),wd=Math.max(6,(b-a+1)*ppd);
    const relPast=f=>{const rr=S.releases.find(r=>r.id===f.rel),rd=rr?Core.dn(rr.due):null,e=Math.max(...tlDates(f),-1e9);return rd!==null&&e>rd?rr:null};
    // past: for an objective, how many of its features end after their release is due; for a feature, that release.
    /** @type {number|Release} */
    let past;
    let nd,tot,late,risk,unit;
    if(ob){const fs=featsOf(n).filter(f=>Core.tasksUnder(f).length);unit=fs.length===1?'feature':'features';tot=fs.length;nd=fs.filter(featDone).length;late=fs.filter(featLate).length;risk=fs.filter(featRisk).length;past=fs.filter(relPast).length}
    else{unit=ts.length===1?'task':'tasks';tot=ts.length;nd=ts.filter(t=>t.status==='done').length;late=ts.filter(t=>C.df[t.id]?.od||C.df[t.id]?.ls).length;risk=ts.filter(t=>C.df[t.id]?.rk&&!C.df[t.id]?.od).length;past=relPast(n)}
    const pct=tot?Math.round(nd/tot*100):0;
    const info=`<b>${nd} of ${tot} ${unit} done</b> · ${Core.fr(a,b)}${late?` · <span class="ltc">${late}${ob?(late===1?' feature':' features')+' with late work':' late'}</span>`:''}${risk?` · <span class="ltc">${risk}${ob?(risk===1?' feature':' features'):''} at risk</span>`:''}${past?` · <span class="ltc">${ob?`${past} ${past===1?'feature ends':'features end'} after release due`:`ends after ${esc(/** @type {Release} */(past).name)} due ${Core.fd(Core.dn(/** @type {Release} */(past).due))}`}</span>`:''}`;
    bars+=`<div class="tsum ${n.type}${late||past?' late':''}" data-id="${esc(n.id)}" role="button" tabindex="0" title="${cd} ${esc(n.name)}: ${nd} of ${tot} ${unit} done (${pct}%), ${Core.fd(a)} to ${Core.fd(b)}" style="left:${x}px;width:${wd}px;top:${y+(ob?8:10)}px"><i style="width:${pct}%"></i>${!ob&&fcol(n)?`<b class="cap" style="background:${fcol(n)}"></b>`:''}</div><span class="tsl" style="left:${x+wd+10}px;top:${y+6}px">${info}</span>`;
   }
  }
 });
 Core.tlGeo={lo,ppd,RH2,ids:list.map(n=>n.id)};
 // The Gantt's is as tall as its rows: the page does the vertical scrolling (#51). The map's is pinned in the header, so
 // it is as tall as its rows up to TLAUTO, or the viewer's chosen height (tlH), within tlMax(); taller content scrolls
 // inside it. Its bottom edge (.tlrz) resizes it. bh estimates the box's height where there's no layout.
 const tb=full?0:Sizes.tlBody(),bh=full?42+H2+3:Sizes.tlH===null?Math.min(43+H2,tb):tb;
 const body=list.length?`<div class="tlb"${full?'':` style="${Sizes.tlH===null?'max-':''}height:${tb}px"`}><div class="tli" style="width:${LW+span}px"><div class="tla"><div class="tlc" style="width:${LW}px">Calendar</div><div class="tlx" style="width:${span}px">${ax}</div></div>${lab}<div class="tlp" style="left:${LW}px;top:42px;width:${span}px;height:${H2}px">${gl}${bars}</div></div></div>`:`<p class="empty">Add start-by, due, started or done dates to tasks, or due dates to milestones and external items, to see them here.</p>`;
 const rz=full||!list.length?'':Core.sepHandle('tlrz','h','Drag to resize the timeline. Double-click to reset it',{label:'Timeline height',min:Math.min(Sizes.TLMIN,bh),max:Sizes.tlMax(),now:bh});
 return {html:`<div class="tl" style="width:${W}px">${head}${body}${rz}</div>`,h:(full?52:54)+(list.length?bh:48),tx:LW+tx,tb,bh};
}
// Width at 100% zoom of the widest ticket key shown on a task bar (0 when none is): its ID when that's a key,
// or with Task box shows set to the ticket key (S.taskLabel 'key', #53), the key or ID it shows. renderBoard()
// widens the default step width so a bar that fills its step fits that key in full, plus its padding, borders and
// status square (68px). Keys past 156px (12em, the row label cap) don't widen columns further.
function keyW(){
 const ks=S.taskLabel==='key'?C.order.map(t=>Core.tkKey(t)||C.lbl[t.id]):C.order.filter(t=>C.lbl[t.id]!==C.code[t.id]).map(t=>C.lbl[t.id]);if(!ks.length)return 0;
 const m=document.createElement('span');m.style.cssText='position:absolute;visibility:hidden;font-size:13px;font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap';
 m.innerHTML=ks.map(k=>`<div>${esc(k)}</div>`).join('');document.body.appendChild(m);const w=m.getBoundingClientRect().width;m.remove();
 return Math.min(156,Math.ceil(w));
}
function renderBoard(){
 const W=Core.board.clientWidth||960,zf=Sizes.mapZ;Core.lastW=W;
 // Zoom scales the map's geometry here; --z (set on #grid below) scales its text and markers in app.css.
 const N=C.N,X0=18*zf,LW0=Sizes.lbWidth(W),LW=Math.round(LW0*zf),FV=C.fs,vs=Core.stepsShown(),NC=Math.max(1,vs.length),RH=Math.round(42*zf),P=14*zf,D=10*zf;
 // Task bars are TW wide when the plan fixes their width (S.taskW, #53), else they fill their step (TW 0). SM is the
 // narrowest a step may be, at 100% zoom (stMin()).
 const TW=S.taskW?S.taskW*zf:0,SM=Sizes.stMin(),KW=TW?0:keyW();
 // Default step width at 100% zoom: the viewer's chosen width (stDef), or by default the room left after the labels;
 // never narrower than a ticket key needs (when bars fill the step) or SM. Steps with their own width (stOwn(), from
 // S.stepW) use that instead, at least SM. cws holds each visible step's drawn width, ex the x of each one's left edge
 // (ex[NC] is the chart's right end; one entry with no steps shown).
 const CW0=Math.max(Sizes.stDef===null?Math.max(W<600?126:146,Math.floor((W-LW0-18-28)/NC)):Sizes.stClamp(Sizes.stDef),KW?KW+68:0,SM),CW=Math.round(CW0*zf);
 const w0=vs.map(k=>{const o=Sizes.stOwn(k);return o?Math.max(SM,o):CW0}),cws=vs.length?w0.map(w=>Math.round(w*zf)):[CW],ex=[0];cws.forEach((w,i)=>ex.push(ex[i]+w));
 const bc=Array(N+2).fill(0);{const vset=new Set(vs);let k=0;for(let g=0;g<=N+1;g++){if(vset.has(g))k++;bc[g]=k}}
 const bx=g=>ex[bc[Math.max(0,Math.min(N+1,g))]];
 // A task bar in step s runs from bL(s) to bR(s). gap(j) is the free space at the gate before visible column j: from the
 // end of column j-1's bars to the start of column j's (2P wide when bars fill their steps). Lines run in it.
 const bL=s=>bx(s-1)+P,bR=s=>TW?bx(s-1)+P+TW:bx(s)-P;
 const gap=j=>{j=Math.max(0,Math.min(NC,j));return [j>0?ex[j-1]+P+(TW||cws[j-1]-2*P):-P,ex[j]+P]};
 // A chart x as a position counted in visible steps (u, 2.5 is halfway through the third) and back, for keeping a step in place across redraws.
 const cu=x=>{if(x<0)return x/cws[0];for(let i=0;i<cws.length;i++)if(x<ex[i+1])return i+(x-ex[i])/cws[i];return cws.length+(x-ex[cws.length])/CW};
 const cx=u=>{const i=Math.floor(u);return u<0?u*cws[0]:i>=cws.length?ex[cws.length]+(u-cws.length)*CW:ex[i]+(u-i)*cws[i]};
 // Releases row (#45), pinned in the header under the timeline. Each release with tasks sits on the gate after the step
 // its last task lands in, or the later gate it's pinned to (x.at; bx, so one in a hidden step sits at the gap marker);
 // releases on the same gate share a group.
 const RL=C.rel,rcol=!!S.relCollapsed,rgs=new Map();RL.forEach(x=>{if(x.at){const k=bx(x.at);if(!rgs.has(k))rgs.set(k,[]);rgs.get(k).push(x)}});
 const SH=Math.round(50*zf),RRH=RL.length?Math.round((rcol?30:8+16*Math.max(2,...[...rgs.values()].map(g=>g.length)))*zf):0;
 // With a release selected (rx), F is its tasks and the unfinished work they wait on (rx.need). The outside part (rxP) is
 // outlined (.b.rpre) and gets a Needed pill and tooltip; the release's done tasks show quieter (rdn).
 // PM: Priority rows (#73). Only the rows differ: steps, bars and links are those of the Breakdown rows.
 const PM=Core.prioRows,rows=Core.rowsVisible({prio:PM}),TL=renderTimeline(rows,W,LW,false,PM),H=Math.max(rows.length,1)*RH,F=Core.focusSet(),rx=selRel&&C.rel.find(x=>x.r.id===selRel),SC=Core.selChain();
 const rxP=new Set(rx&&F?[...rx.need].filter(d=>!rx.ids.has(d)):[]),rxN=rx?esc(rx.r.name||'Untitled release'):'',rdn=id=>rx&&F&&rx.ids.has(id)&&C.done(id)?' rdn':'';
 const preTip=id=>rxP.has(id)?`. Needed for ${rxN}, outside the release`:'';
 const prePill=id=>rxP.has(id)?`<i class="chip dir rpre" title="Needed for ${rxN}: not in the release, but it must be done before the release can ship">Needed</i>`:'';
 // With an item selected: its chain items are marked upstream (fup, it waits on them) or downstream (fdn, they wait on it),
 // on the map by tooltip and in the Work breakdown by a pill that shortens to Up or Down when the column is under 300px.
 const cdir=id=>!SC||SC.base.has(id)?'':SC.up.has(id)?'fup':SC.down.has(id)?'fdn':'',dirTip=id=>cdir(id)?`. ${cdir(id)==='fup'?'Upstream':'Downstream'} of ${esc(C.lbl[sel])}`:'';
 const dirPill=id=>{const c=cdir(id);return c?`<i class="chip dir ${c}" title="${c==='fup'?`Upstream: ${esc(C.lbl[sel])} waits on this`:`Downstream: this waits on ${esc(C.lbl[sel])}`}">${c==='fup'?'Up':'Down'}${LW0<300?'':'stream'}</i>`:''};
 const ri={};rows.forEach((r,i)=>ri[r.id]=i);const kinds=rows.map(r=>r.type),occ=[];
 const free=(r,x,w)=>{const o=occ[r];return !o||x+w/2+3<o[0]||x-w/2-3>o[1]};
 const anc=id=>{if(id in ri)return ri[id];const n=map[id];if(!n)return -1;if(n.type==='ms'&&(PM||!n.parent))return ri.__ms??-1;if(n.type==='ext'&&(PM||!n.parent))return ri.__ext??-1;let p=map[n.parent];while(p&&!(p.id in ri))p=map[p.parent];return p?ri[p.id]:-1};
 const per=Array(N+2).fill(0),lateS=Array(N+2).fill(0);C.order.forEach(t=>{if(FV&&!FV.has(t.id))return;per[C.step[t.id]]++;const f=C.df[t.id];if(f.ls||f.od)lateS[C.step[t.id]]++});
 const grpIn=it=>!F||Core.tasksUnder(it).some(t=>F.has(t.id));
 const cy=i=>i*RH+RH/2;
 let L='',B='',BG='',E='',G='',T='';
 // Edge points per task, milestone and external, for the link handles (lkShow) and drop targets (lkHit).
 const pt={},ptM=(id,i)=>{const x=bx(C.step[id]);pt[id]={l:x-16*zf,r:x+16*zf,y:cy(i),h:20*zf,row:i}};
 const msMark=(m,i)=>{ptM(m.id,i);const g=C.step[m.id],ef=C.eff[m.id],cls=[ef,Core.lateHeld(m.id)?'lchain':'',Core.held(m.id)?'chain':'',C.df[m.id]?.od?'late':C.df[m.id]?.rk?'risk':'',Core.critOn&&C.crit.has(m.id)?'crit':'',sel===m.id?'on':'',cdir(m.id),F&&!F.has(m.id)?'dim':''].join(' ');return `<div class="mk ${cls}" data-id="${esc(m.id)}" title="${esc(C.lbl[m.id])} ${esc(m.name)}: ${Core.LBL[ef]}, gate after step ${g}${m.gate?' (pinned)':''}${dirTip(m.id)}${preTip(m.id)}. Drag to move" style="left:${bx(g)-7.5*zf}px;top:${cy(i)-7.5*zf}px"></div>`};
 const dueTag=(n,i,x)=>{const f=C.df[n.id]||{},dl=n.type==='ext'&&n.status==='delivered'?(n.doneOn?'Delivered '+Core.fd(Core.dn(n.doneOn)):''):n.due?(n.type==='ext'?'Expected ':'Due ')+Core.fd(Core.dn(n.due)):'';return dl?`<span class="xd${f.od?' late':''}${F&&!F.has(n.id)?' dim':''}" style="left:${x}px;top:${cy(i)-9*zf}px">${dl}</span>`:''};
 const xMark=(x,i,bar)=>{ptM(x.id,i);const g=C.step[x.id],ef=C.eff[x.id],f=C.df[x.id]||{},dm=F&&!F.has(x.id)?' dim':'',cls=[ef,Core.lateHeld(x.id)?'lchain':'',f.od?'late':'',Core.critOn&&C.crit.has(x.id)?'crit':'',sel===x.id?'on':'',cdir(x.id)].join(' ');const tip=`${esc(C.lbl[x.id])} ${esc(x.name)}${x.team?' ('+esc(x.team)+')':''}: ${Core.LBL[ef]}${x.due?', expected '+Core.fd(Core.dn(x.due)):''}${dirTip(x.id)}${preTip(x.id)}`;return (bar&&g>0?`<div class="xb ${ef}${dm}" data-id="${esc(x.id)}" title="${tip}" style="left:0;width:${Math.max(0,bx(g)-12*zf)}px;top:${cy(i)-4*zf}px"></div>`:'')+`<div class="xk ${cls}${dm}" data-id="${esc(x.id)}" title="${tip}${x.gate?`, pinned to ${Actions.gateTxt(g)}`:''}. Drag to move" style="left:${bx(g)-7*zf}px;top:${cy(i)-7*zf}px"></div>`};
 rows.forEach((it,i)=>{
  const y=i*RH;
  // Section headers count and, when collapsed, mark only the items in their section (not those shown under an objective or feature).
  if(it.type==='exth'){BG+=`<div class="rbg exth" style="top:${y}px;height:${RH}px"></div>`;const xs=C.exts.filter(x=>PM||!x.parent),xd=xs.filter(x=>C.done(x.id)).length;L+=secRow('__ext','exth',!S.extCollapsed,'External dependencies',`${xd} of ${xs.length} delivered`,`height:${RH}px;padding-left:${rowPad(0,W,zf)}px`);if(S.extCollapsed)xs.filter(x=>!FV||FV.has(x.id)).forEach(x=>B+=xMark(x,i,false));return}
  // Priority rows (#73): the divider over the tasks with no priority yet. Dropping a task under it takes it off the list.
  if(it.type==='nph'){BG+=`<div class="rbg nph" style="top:${y}px;height:${RH}px"></div>`;const n=C.order.filter(t=>!C.rank[t.id]).length;L+=`<div class="lr nph" title="Tasks with no priority yet, in outline order. Drag a task here to take it off the priority list" style="height:${RH}px;padding-left:${rowPad(0,W,zf)}px"><span class="nm">Not prioritized</span><span class="ow">${n} ${n===1?'task':'tasks'}</span></div>`;return}
  BG+=`<div class="rbg ${it.type}" style="top:${y}px;height:${RH}px"></div>`;
  if(it.type==='msh'){
   const ms=C.mss.filter(m=>PM||!m.parent),mr=ms.filter(m=>C.done(m.id)).length;
   L+=secRow('__ms','msh',!S.msCollapsed,'Milestones',`${mr} of ${ms.length} reached`,`height:${RH}px;padding-left:${rowPad(0,W,zf)}px`);
   if(S.msCollapsed)ms.filter(m=>!FV||FV.has(m.id)).forEach(m=>B+=msMark(m,i));
   return;
  }
  const lvl=PM?0:Core.lvlOf(it),cd=esc(C.lbl[it.id]),pad=rowPad(lvl,W,zf);
  const dim=(it.type==='task'||it.type==='ms'||it.type==='ext'?F&&!F.has(it.id):!grpIn(it))?' dim':'',on=sel===it.id?' on':'';
  const ef=C.eff[it.id],chn=(it.type==='task'||it.type==='ms'||it.type==='ext')&&Core.held(it.id)?' chain':'';
  const relN=it.type==='task'?S.releases.find(r=>r.id===C.relOf[it.id])?.name:it.type==='feat'?S.releases.find(r=>r.id===it.rel)?.name:'';
  const icon=kindGlyph(it,true)||`<button class="car" data-tog="${esc(it.id)}" aria-expanded="${!it.collapsed}" aria-label="${it.collapsed?'Expand':'Collapse'} ${cd}">${icn(it.collapsed?'chev-right':'chev-down')}</button>`;
  // "+" at the end of objective and feature rows adds a feature or task under it (styled in app.css: hover/focus on mouse, always on touch).
  const add=it.type==='obj'||it.type==='feat'?`<button class="lra" data-addto="${esc(it.id)}" ${Core.tipA(`Add ${it.type==='obj'?'feature':'task'} to ${cd} ${esc(it.name)||'Untitled'}`)}>${icn('plus')}</button>`:'';
  // Priority rows (#73): a task shows its rank and its feature (pill), as there are no feature rows. Only tasks drag there.
  const rk=PM&&C.rank[it.id],fp=PM&&it.type==='task'&&map[it.parent],fpl=fp?`<i class="fpl" title="Feature: ${esc(C.lbl[fp.id])} ${esc(fp.name)}"${fcol(it)?` style="--fpc:${fcol(it)}"`:''}><b>${esc(C.lbl[fp.id])}</b><span>${esc(fp.name)||'Untitled'}</span></i>`:'';
  L+=`<div class="lr ${it.type}${PM?' pm':''}${on}${dim}${rdn(it.id)}" data-id="${esc(it.id)}" role="button" tabindex="0" aria-label="${rowLbl(it)}" style="height:${RH}px;padding-left:${pad}px">${fcs(it)}${PM&&it.type!=='task'?'':`<span class="grip" style="left:${pad-13*zf}px" title="Drag up or down to ${PM?'change its priority':'reorder'}. Or use Move up and Move down in its editor" aria-hidden="true">${icn('grip')}</span>`}${rk?`<span class="prk" title="Priority ${rk}">${rk} ·</span>`:''}${icon}${Core.idk(it.id)?Core.tkHtml(it,cd,'cd idk'):`<span class="cd">${cd}</span>`}${it.key&&!(S.itemIds==='key'&&(it.type==='feat'||it.type==='task'))?Core.tkHtml(it,esc(it.key),'ky'):''}<span class="nm">${esc(it.name)||'Untitled'}</span>${fpl}${dirPill(it.id)}${prePill(it.id)}${lrMeta(it,ef)}${add}</div>`;
  if(it.type==='task'){
   const s=C.step[it.id],h=Math.round(RH-14*zf);occ[i]=[bL(s),bR(s)];pt[it.id]={l:bL(s),r:bR(s),y:cy(i),h,row:i};
   const df=C.df[it.id]||{},cls=[ef,Core.lateHeld(it.id)?'lchain':'',chn,C.warn[it.id]?'warn':'',df.ls?'lstart':'',df.od?'over':df.rk?'risk':'',Core.critOn&&C.crit.has(it.id)?'crit':'',rxP.has(it.id)?'rpre':'',rdn(it.id),cdir(it.id),on,dim].join(' ');
   // With Task box shows set to the ticket key (#53) the bar shows only its key, or its ID when it has none; the name stays in the tooltip.
   B+=`<div class="b ${cls}" data-id="${esc(it.id)}" title="${cd} ${esc(it.name)}: ${Core.LBL[ef]}${relN?', '+esc(relN):''}${C.warn[it.id]?'. Status breaks a link':''}${dateTip(it.id)}${dirTip(it.id)}${preTip(it.id)}" style="${fcol(it)?`--fc:inset 0 4px 0 ${fcol(it)};`:''}left:${bL(s)}px;top:${y+7*zf}px;width:${TW||bx(s)-bx(s-1)-2*P}px;height:${h}px;line-height:${h-3}px">${S.taskLabel==='key'?`<span class="cd">${esc(Core.tkKey(it))||cd}</span>`:`<span class="cd">${cd}</span>${esc(it.name)}`}</div>`;
  }else if(it.type==='ext'){
   B+=xMark(it,i,true)+dueTag(it,i,bx(C.step[it.id])+16*zf);occ[i]=[0,bx(C.step[it.id])+150*zf];
  }else if(it.type==='ms'){
   B+=msMark(it,i)+dueTag(it,i,bx(C.step[it.id])+16*zf);
   const g=C.step[it.id];occ[i]=[bx(g)-10*zf,bx(g)+(it.due?110:10)*zf];G+=`<line class="g ${ef}${chn}${dim}" x1="${bx(g)}" y1="${cy(i)+D}" x2="${bx(g)}" y2="${H}"/>`;
  }else{
   // Collapsed: milestones and externals shown under it put their markers on this row, as on a collapsed top section.
   if(it.collapsed)Core.placedIn(it).filter(n=>!FV||FV.has(n.id)).forEach(n=>B+=n.type==='ms'?msMark(n,i):xMark(n,i,false));
   const ts=Core.tasksUnder(it);if(!ts.length)return;
   const ss=ts.map(t=>C.step[t.id]),a=Math.min(...ss),z=Math.max(...ss),d=ts.filter(t=>t.status==='done').length,h=Math.round(RH-20*zf),l=bx(a-1)+P/2,w=Math.max(24*zf,bx(z)-bx(a-1)-P);occ[i]=[l,bx(z)-P/2];
   if(it.type==='obj'){
    // A thin summary bracket in a transparent hit area that fills most of the row, so clicks and selection still cover the row. --p fills the bar by the share of features done.
    const oc=objCount(it),ct=`${oc.d} of ${oc.n} ${oc.n===1?'feature':'features'} done`;
    B+=`<div class="sp obj${on}${dim}" data-id="${esc(it.id)}" title="${cd} spans steps ${a} to ${z}. ${ct}" style="--p:${oc.n?Math.round(oc.d/oc.n*100):0}%;left:${l}px;top:${y+4*zf}px;width:${w}px;height:${RH-8*zf}px"><span>${ct}</span></div>`;
   }else B+=`<div class="sp feat${on}${dim}" data-id="${esc(it.id)}" title="${cd} spans steps ${a} to ${z}" style="${fcol(it)?`background:color-mix(in srgb,${fcol(it)} 14%,var(--bg));box-shadow:inset 4px 0 0 ${fcol(it)};`:''}left:${l}px;top:${y+10*zf}px;width:${w}px;height:${h}px;line-height:${h}px">${d} of ${ts.length} done</div>`;
  }
 });
 // A port is where a line attaches: x on the item's edge, y its row centre c until fanOut() spreads the lines on
 // one edge, d the way a line leaves it (1 right, -1 left). On a bar, hh is half its height and sl how far a stub
 // on it may be nudged up or down, staying on the bar; on a task bar, m is the free space beside that edge (gap()).
 // Milestones and externals (v) attach vd above or below their marker's centre.
 const port=(id,side,row,tgt)=>{const n=map[id],y=cy(row);if(n.type==='ms'||n.type==='ext')return {x:bx(C.step[id]),y,c:y,row,v:true,vd:D,ms:n.type==='ms'};const hh=Math.round(RH-(rows[row].type==='task'?14:20)*zf)/2,o={y,c:y,row,hh,sl:Math.max(0,hh-4*zf)};if(n.type==='feat'){const ss=Core.tasksUnder(n).map(t=>C.step[t.id]),a=Math.min(...ss),z=Math.max(...ss);return side==='S'?{...o,x:bx(a-1)+P/2,d:tgt?1:-1}:{...o,x:bx(z)-P/2,d:tgt?-1:1}}const s=C.step[id],g=gap(bc[s]-(side==='S'?1:0)),m=g[1]-g[0];return side==='S'?{...o,x:bL(s),d:tgt?1:-1,m}:{...o,x:bR(s),d:tgt?-1:1,m}};
 /** @typedef {{l:Link,n:Item,m:Item,r:number,vis:boolean,t:{a:object,b:object,ln:object},draw?:(nz:Nudge)=>[ReturnType<typeof Links.route>,string,number[][]],R?:ReturnType<typeof Links.route>,pa?:string,pts?:number[][]}} MapLine */
 /** @type {MapLine[]} */
 const ls=[];
 const seen={},rts={};
 const inF=id=>!F||F.has(id)||(map[id]?.type==='feat'&&Core.tasksUnder(map[id]).some(t=>F.has(t.id)));
 // With an item selected, each link gets a chain rank: 2 a direct link of the selection, 1 further along its chain
 // (into something it waits on, or out of something that waits on it), 0 off the chain, which is hidden.
 // A link drawn on a feature counts as drawn on each of its tasks.
 const hasT=(s,id)=>s.has(id)||(map[id]?.type==='feat'&&Core.tasksUnder(map[id]).some(t=>s.has(t.id)));
 const rank=(l,n)=>hasT(SC.base,n.id)||SC.base.has(l.id)?2:hasT(SC.up,n.id)||(SC.down.has(l.id)&&hasT(SC.down,n.id))?1:0;
 // With a release selected, a link shows only when both its ends are highlighted (F); the rest are hidden too (lhid).
 const lhid=(l,n,r)=>SC?!r:!!(rx&&F)&&!(inF(l.id)&&inF(n.id));
 // With Dependency lines off (#78) only the links a selection shows are drawn at all (off): the rest are skipped, not
 // hidden, so they take no lane, tag room or nudge band. With nothing selected, none are.
 const off=(l,n,r)=>!Core.linesOn&&(lhid(l,n,r)||!SC&&!(rx&&F));
 for(const n of [...C.mss,...C.exts,...C.order,...C.feats])for(const l of C.own(n)){
  if(n.type==='feat'&&!Core.tasksUnder(n).length)continue;
  if(FV&&(!FV.has(l.id)||!FV.has(n.id)))continue;
  // m is the row end the line draws to: n itself, or with Priority rows (no feature rows, #73) each task shown of feature n.
  const ra=anc(l.id);if(ra<0)continue;
  for(const m of PM&&n.type==='feat'?Core.tasksUnder(n).filter(t=>t.id in ri):[n]){
   const rb=anc(m.id);if(rb<0||ra===rb)continue;
   // Links that would draw on the same path draw once; with an item selected, the one highest on its chain wins,
   // then one whose ends are both on screen. A link to an item hidden in a collapsed row draws to that row, untagged.
   // A link nudged differently draws on its own, nudged off the same automatic route (rts[k0]).
   const vis=l.id in ri&&m.id in ri,k0=ra+'.'+C.step[l.id]+'.'+rb+'.'+C.step[m.id]+'.'+l.type,k=k0+'|'+Core.nzSig(l.nudge),r=SC?rank(l,m):0;if(off(l,m,r))continue;if(k in seen){const o=seen[k];if(r>o.r||(r===o.r&&vis&&!o.vis))Object.assign(o,{l,n,m,r,vis});continue}
   const t=rts[k0]??={a:port(l.id,l.type[0],ra,false),b:port(m.id,l.type[1],rb,true),ln:{}};
   ls.push(seen[k]={l,n,m,r,vis,t});
  }
 }
 // Every automatic route once, hidden chain links included so selecting doesn't move lines (with Dependency lines on): spread the ends on each
 // edge, then give parallel pieces their own lanes, within the free space between steps (x: gap(), plus how much
 // wider it is than the usual 2P) or the gap between rows (y) they run in.
 {const RT=Object.values(rts);Links.fanOut(RT,zf,D);
  Links.laneOut(RT,t=>{t.R=Links.route(t.a,t.b,t.ln,RH,{},RH)},Math.max(3,5*zf),x=>{let b=null,bd=Infinity;for(let j=0;j<=NC;j++){const [l,h]=gap(j),d=x<l?l-x:x>h?x-h:0;if(d<bd){bd=d;b=[l+3,h-3,h-l-2*P]}}return b},y=>{const g=Math.round(y/RH)*RH,m=7*zf-2;return [g-m,g+m]})}
 // draw(nudge) routes the line with nudges given at 100% zoom; nudging redraws with it as the pointer moves.
 for(const o of ls){const {a,b,ln}=o.t;o.draw=nz=>{const z={};for(const q in nz||{})z[q]=nz[q]*zf;const R=Links.route(a,b,ln,RH,z,RH);return [R,...Links.poly(R.p)]};[o.R,o.pa,o.pts]=o.draw(o.l.nudge)}
 // Chain links draw after the rest, direct ones last, so they sit on top. Critical path underlays (U) go under every link.
 // Each line that shows gets hit bands (NH) over the pieces that can be nudged, in a layer above the lines and below the bars.
 // Tags keep clear of the tags already placed (tgs: x, y, width, line) and of where lines meet items (tips: x, y,
 // and 1 for an arrowhead, worse to cover, 0 for a start) where their lines allow; hidden lines don't count.
 // With Link tags off (#66), or Dependency lines off, only chain links (r>0) get tags; every other line keeps its tag in th, which tgShow()
 // adds while the pointer is on the line, placed then against the tags already showing.
 let U='',NH='';const lines=[],tgs=[],TH=16*zf+5,tips=ls.filter(o=>!lhid(o.l,o.m,o.r)).flatMap(o=>[[...o.pts[0],0],[...o.pts[o.pts.length-1],1]]);
 for(const {l,n,m,r,vis,draw,R,pa,pts} of SC?ls.sort((x,y)=>x.r-y.r):ls){
  const bk=l.st==='blocked'||(!C.sat(l)&&C.eff[l.id]==='blocked'),sat=!bk&&C.sat(l),ov=!bk&&!sat&&!!C.df[l.id]?.od,hd=lhid(l,m,r);
  const dim=hd?' hid':!SC&&F&&!(inF(l.id)&&inF(m.id))?' dim':'',cls=`${l.type}${bk?' bk':''}${sat?' sat':''}${ov?' ovd':''}${dim}${r>0?' cl':''}${r>1?' cl1':''}`;
  const tip=`${C.lbl[l.id]} → ${C.lbl[n.id]}: ${Core.TYPES[l.type]}${l.lag?`, lag ${Core.lagTxt(l)}`:''}, ${Core.linkState(l)}${ov?`, ${C.lbl[l.id]} is overdue`:''}`,li=lines.length;
  if(Core.critOn&&(m.type==='feat'?Core.tasksUnder(m).some(t=>C.critE.has(l.id+'>'+t.id)):C.critE.has(l.id+'>'+m.id)))U+=`<path class="e u${dim}" data-li="${li}" d="${pa}"/>`;
  E+=`<path class="e ${cls}" data-li="${li}" d="${pa}" marker-end="url(#m${bk?'bk':sat?'ok':ov?'ovd':l.type}${r>0?'c':''})"><title>${esc(tip)}</title></path>`;
  let tg=null,th=null;
  if(vis){const tx=l.st==='blocked'?Core.tag(l):l.type+Core.lagTxt(l),w=(tx.length*8+10)*zf;
   // How much a tag at x,y would cover: the overlap with each other tag, more for an arrowhead, less for a line's start.
   const ov=(dx,dy,hw,hh)=>Math.max(0,hw-Math.abs(dx))*Math.max(0,hh-Math.abs(dy))/100;
   const hit=(x,y)=>{let v=0;for(const t of tgs)if(t[3]!==li)v+=ov(t[0]-x,t[1]-y,(t[2]+w)/2+3,TH);for(const [px,py,a] of tips)v+=(a?6:1)*ov(px-x,py-y,w/2+(a?9:3),TH/2+(a?5:0));return v};
   /** @returns {[number,number]} */
   tg=p=>{const [x0,y]=Links.tagAt(p,w,RH,kinds,free,hit);return [Math.max(w/2+3-X0,x0),y]};
   const span=([x,y],hv)=>`<span class="tp lk ${cls}${hv?' tgh':''}" data-li="${li}" data-lk="${esc(n.id)}" data-from="${esc(l.id)}"${hv?'':` role="button" tabindex="0" aria-label="Edit link: ${esc(tip)}"`} title="${esc(tip)}" style="left:${x}px;top:${y}px">${esc(tx)}</span>`;
   if(Core.tagsOn&&Core.linesOn||r>0){const p=tg(pts);if(!dim.includes('hid'))tgs.push([...p,w,li]);T+=span(p)}else th=()=>span(tg(pts),true)}
  lines.push({l,n,draw,R,tg,th,i:li});
  if(hd)continue;
  NH+=R.ks.map((k,j)=>{const L=R.lim[k];if(!k||L[2]-L[1]<1)return '';const [x1,y1]=R.p[j],[x2,y2]=R.p[j+1],v='xab'.includes(k),adj=!!l.nudge?.[k];
   return `<line class="lnh ${v?'v':'h'}" data-li="${li}" data-k="${k}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><title>${esc(tip)}. Drag ${v?'left or right':'up or down'} to nudge this line${adj?'; double-click to put it back':''}</title></line>`}).join('');
 }
 // Step headers, then a resize handle on each one's right edge (stHtml), in .hst, the header's first row; the timeline and the Releases row follow.
 // Each step's own width means the column lines (CL, down the chart and the Releases row) are drawn one by one.
 const CL=ex.map(x=>`<i class="colln" style="left:${x}px"></i>`).join('');
 const cols=vs.map((k,ci)=>{const gp=ci>0&&vs[ci-1]!==k-1;if(gp)BG+=`<div class="gapl" style="left:${ex[ci]-1}px;height:${H}px"></div>`;return `<div class="ch${gp?' gap':''}" style="width:${cws[ci]}px"${gp?` title="${k-vs[ci-1]-1===1?'Step '+(k-1)+' is':'Steps '+(vs[ci-1]+1)+' to '+(k-1)+' are'} hidden by the filter"`:''}><b>Step ${k}</b><span>${per[k]} ${per[k]===1?'task':'tasks'}${lateS[k]?` · <span class="ltc">${lateS[k]} late</span>`:''}</span></div>`}).join('')+Sizes.stHtml(LW+X0,ex,vs,w0);
 // The map is wider than its steps when a marker or release label sits on the last gate, so the label has room.
 const last=vs[vs.length-1],gw=LW+X0+ex[NC]+Math.max([...C.mss,...C.exts].some(n=>C.step[n.id]>=last)?120:28,RL.some(x=>x.at>=last)?160:28)*zf;
 // Releases row: a section-style label (sticky, toggles rcol), then each gate's triangles side by side, centred on the
 // gate, and their labels after them: name over date or state for a lone release, one line each for several, cut short
 // before the next gate's group. Collapsed, only the triangles show. Each release's gate line (.rgl) runs from under its
 // triangle down the map, faint until the release is selected (on) or hovered (hov, relHov()).
 let RR='';
 if(RL.length){
  const x0=LW+X0,TW=18*zf,TG=3*zf,gs=[...rgs].sort((a,b)=>a[0]-b[0]).map(([k,xs])=>{const w=xs.length*TW+(xs.length-1)*TG;return {xs,gx:x0+k,l:x0+k-w/2,w}});
  const nm=x=>x.r.name||'Untitled release',st=x=>x.r.status==='released'?'Released':x.od?`Overdue ${x.od}d`:x.rk?'At risk':x.due!==null?'Due '+Core.fd(x.due):Core.RST[x.r.status];
  const why=x=>[x.after.length?`${x.after.map(t=>C.lbl[t.id]).join(', ')} due after the release date`:'',x.xlate.length?`waits on ${x.xlate.map(d=>C.lbl[d]).join(', ')}, expected after it`:''].filter(Boolean).join('; ');
  const tip=x=>esc(`${nm(x)}: ${Core.RST[x.r.status]}${x.due!==null?`, due ${Core.fd(x.due)}`:''}${x.od?`. Overdue by ${Core.days(x.od)}`:''}${x.rk?`. At risk: ${why(x)}`:''}. ${x.done} of ${x.ts.length} tasks done. ${Views.relLeft(x).map(p=>p.t).join(', ')||'Nothing left to do'}. Last task lands in step ${x.land}${x.at>x.land?`; pinned to ${Actions.gateTxt(x.at)}`:''}. Click to show what it still needs on the map, drag to move it`);
  const dimR=x=>selRel?x.r.id!==selRel:!!F&&![...x.ids].some(id=>F.has(id));
  // Each release's gate line runs from under its triangle to the bottom of the map: one piece here, one down the chart.
  const rgc=x=>`rgl ${x.r.status}${x.od?' late':''}${selRel===x.r.id?' on':''}${dimR(x)?' dim':''}`;
  const ty=rcol?(RRH-1-15*zf)/2:5*zf;let M='';
  gs.forEach((g,j)=>{
   g.xs.forEach((x,i)=>{M+=`<i class="${rgc(x)}" data-rg="${esc(x.r.id)}" style="left:${g.gx-zf}px;top:${ty+15*zf}px;height:${RRH-1-ty-15*zf}px"></i><button class="rmk ${x.r.status}${x.od?' late':x.rk?' risk':''}${selRel===x.r.id?' on':''}${dimR(x)?' dim':''}" data-rmk="${esc(x.r.id)}" ${Core.tipA(`${tip(x)}`)} style="left:${g.l+i*(TW+TG)}px;top:${ty}px"></button>`});
   if(rcol)return;
   const lx=g.l+g.w+5*zf,mx=(gs[j+1]?gs[j+1].l-8*zf:gw-4*zf)-lx,one=g.xs.length===1;
   M+=`<div class="rml" aria-hidden="true" style="left:${lx}px;top:${4*zf}px;max-width:${Math.max(0,mx)}px">${g.xs.map(x=>`<span class="rmn${one?' r2':''}${dimR(x)?' dim':''}" data-rmk="${esc(x.r.id)}" title="${tip(x)}"><b>${esc(nm(x))}</b> <span>${x.od||x.rk?`<span class="ltc">${st(x)}</span>`:st(x)}${x.r.status==='released'?'':' · '+Views.relLeftShort(x)}</span></span>`).join('')}</div>`;
  });
  RL.forEach(x=>{if(x.at)BG+=`<div class="${rgc(x)}" data-rg="${esc(x.r.id)}" style="left:${bx(x.at)-zf}px;height:${H}px"></div>`});
  const nd=RL.filter(x=>!x.land),rd=RL.filter(x=>x.r.status==='released').length;
  RR=`<div class="hrl" style="height:${RRH}px"><div class="rlg" style="left:${x0}px;width:${ex[NC]+1}px">${CL}</div>${M}${secRow('__rel','rlh',!rcol,'Releases',`${rd} of ${RL.length} released`,`width:${LW}px;padding-left:${rowPad(0,W,zf)}px`,Sizes.lbHtml(LW0,W,false),` title="${esc(nd.length?nd.map(x=>`${nm(x)} has no tasks yet, so it isn't on the map`).join('. '):`${rcol?'Show':'Hide'} release names and dates`)}"`)}</div>`;
 }
 Core.grid.style.width=gw+'px';Core.grid.style.setProperty('--z',zf);Core.grid.classList.toggle('lbn',LW0<Sizes.LBNARROW);Core.grid.classList.toggle('sfo',!!SC||!!(rx&&F));
 const otl=Core.grid.querySelector('.tl .tlb'),tsl=otl?otl.scrollLeft:null,tst=otl?otl.scrollTop:0;
 // The sticky header (.hdr): the step row, the timeline (#52), then the Releases row. Its height (HH) is measured once
 // drawn, as the timeline's own header wraps in a narrow window; estimated where there's no layout.
 Core.grid.innerHTML=`<div class="hdr"><div class="hst" style="height:${SH-2}px"><div class="corner" style="width:${LW}px">Work breakdown${Sizes.lbHtml(LW0,W,true)}</div><div style="flex:none;width:${X0}px"></div>${cols}</div>${TL.html}${RR}</div><div class="labels" style="width:${LW}px;min-height:${H}px">${L||(FV?'<p class="empty">Nothing matches the filter. <button class="lnk2" data-fp="all">Show all</button></p>':'<p class="empty">Add an objective to start.</p>')}${Sizes.lbHtml(LW0,W,false)}</div><div class="chart" style="left:${LW+X0}px;width:${ex[NC]+1}px;height:${H}px">${CL}${BG}<svg class="edges" width="${ex[NC]}" height="${H}" aria-hidden="true">${Core.DEFS}${G}${U}${E}</svg><svg class="edges lnhs" width="${ex[NC]}" height="${H}" aria-hidden="true">${NH}</svg>${B}${T}</div>`;
 const HH=Core.grid.querySelector('.hdr').offsetHeight||SH+TL.h+RRH;Core.grid.querySelector('.chart').style.top=HH+'px';Core.board.style.setProperty('--hh',HH+'px');
 // ex has one more gate after the last step, a default width on, for dragging a bar or marker into a new step.
 Core.geo={LW,LW0,X0,CW,CW0,w0,ex:[...ex,ex[NC]+CW],cu,cx,H,N,HH,vs,RH,pt,lines,TB:TL.tb,TBH:TL.bh};
 const ntl=Core.grid.querySelector('.tl .tlb');if(ntl){if(tsl!==null&&!Core.tlReset)ntl.scrollLeft=tsl;else ntl.scrollLeft=Math.max(0,TL.tx-LW-(W-LW)/2);ntl.scrollTop=tst;Core.tlReset=false;if(ntl.offsetHeight)Core.grid.querySelector('.tlrz').setAttribute('aria-valuenow',ntl.offsetHeight)}
 Scroll.hsFit('map');
}

// One quiet meta per Work breakdown row (the release shows as triangles, the team in the editor and Grid): a date flag if
// there is one, else the owner, a milestone's note or an external's state.
const lrMeta=(it,ef)=>{const lp=it.type==='ext'&&!C.df[it.id]?.od&&C.df[it.id]?.their?'':latePill(it.id);if(lp&&it.type!=='obj'&&it.type!=='feat')return lp;const t=it.type==='ext'?Core.LBL[ef]:it.type==='ms'?it.target:it.owner;return t?`<span class="ow">${esc(t)}</span>`:''};
const latePill=id=>{const f=C.df[id];if(!f)return '';return f.od?`<i class="chip late" title="Overdue by ${Core.days(f.od)}">Overdue ${f.od}d</i>`:f.ls?`<i class="chip late" title="Its step started ${Core.days(f.ls)} ago and it has not">Late start ${f.ls}d</i>`:f.rk?`<i class="chip late rk" title="${f.their?'The external team says this is at risk':esc(Core.rkTxt(f).replace(/<[^>]+>/g,''))}">At risk</i>`:''};
const dateTip=id=>{const f=C.df[id]||{};return (f.od?`. Overdue ${Core.days(f.od)}`:'')+(f.ls?`. Late start ${Core.days(f.ls)}`:'')+(f.rk&&!f.their?`. At risk: ${Core.rkTxt(f)}`:'')};
// Date flags under an item's dates: overdue, late start, at risk, and a start or finish later than planned.
function dateSay(it){
 const f=C.df[it.id]||{},l=[];
 if(f.od)l.push(`<b class="ltc">Overdue by ${Core.days(f.od)}</b>${it.type==='task'?`: due ${Core.fd(f.due)}`:''}.`);
 if(f.ls)l.push(`<b class="ltc">Late start:</b> should have started by ${Core.fd(f.sb)}, ${Core.days(f.ls)} ago.`);
 if(f.rk)l.push(`<b class="ltc">At risk:</b> ${Core.rkTxt(f)}.`);
 if(f.sl)l.push(`Started ${Core.days(f.sl)} after its start-by date.`);
 if(f.fl)l.push(`Finished ${Core.days(f.fl)} after its due date.`);
 return l.length?`<p class="dsay">${l.join('<br>')}</p>`:'';
}
const ns={
 dateSay,fcs,featDone,featLate,featRisk,featsOf,kindGlyph,okc,PAL,palNow,renderBoard,renderStats,renderTimeline,rowPad,
 // State: other files read and set these through the namespace.
 get smryOpen(){return smryOpen},set smryOpen(v){smryOpen=v}
};
return /** @type {Closed<typeof ns>} */(ns);
})();
