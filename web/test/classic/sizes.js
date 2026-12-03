// Relyk Chains: map zoom, resizable columns, steps, timeline and side panels, full screen.
// Classic script, no modules. Private to this file except the Sizes namespace it returns; other files use
// Sizes.name. Load-time code may use only earlier files' namespaces (AGENTS.md, Globals).
var Sizes=(()=>{
// Map zoom and full screen are view-only, so they skip mut(). The zoom level is a per-viewer
// preference (localStorage 'planner.mapzoom', loaded in wiring.js). renderBoard() redraws the
// map at mapZ, so it stays sharp and drag hit areas match what's drawn.
const ZMIN=.5,ZMAX=2,ZSTEPS=[.5,.67,.75,.8,.9,1,1.1,1.25,1.5,1.75,2];
let mapZ=1,zPend=null,zRaf=0,gz=null,fsOn=false;
const zClamp=v=>Number.isFinite(v)?Math.min(ZMAX,Math.max(ZMIN,v)):1;
// Zoom to z keeping the map point under (cx,cy) where it is; default is the middle of the map's visible part.
// Requests are batched to one redraw per frame.
function zoomTo(z,cx,cy){
 if(view!=='map'||Core.drag||Core.td||Drag.ld||lb||stD||Drag.pan?.on||Drag.lnd?.on)return;
 const r=Core.board.getBoundingClientRect();
 zPend={z:zClamp(z),cx:cx??r.left+r.width/2,cy:cy??(Math.max(r.top,0)+Math.min(r.bottom,innerHeight))/2};
 if(!zRaf)zRaf=requestAnimationFrame(zoomApply);
}
function zoomApply(){
 zRaf=0;const p=zPend;zPend=null;
 if(!p||view!=='map'||!C||Math.abs(p.z-mapZ)<1e-4)return;
 // The labels column and the step header stay put, so a point under them anchors at the chart's visible edge.
 // Sideways that's the map's own offset; up and down it's the page's scroll.
 const r=Core.board.getBoundingClientRect(),ax=p.cx-r.left-Core.board.clientLeft,k=p.z/mapZ,top=()=>Core.grid.querySelector('.hdr').getBoundingClientRect().bottom,c0=Core.grid.querySelector('.chart');
 const ay=Math.max(p.cy,top()),x=Scroll.hsGet('map')+Math.max(ax,Core.geo.LW)-(c0?c0.offsetLeft:0),y=ay-(c0?c0.getBoundingClientRect().top:0);
 mapZ=p.z;Store.LS.set('planner.mapzoom',String(mapZ));MapV.renderBoard();zoomUi();
 const c1=Core.grid.querySelector('.chart');
 Scroll.hsSet('map',(c1?c1.offsetLeft:0)+x*k-Math.max(ax,Core.geo.LW));if(c1)scrollBy(0,c1.getBoundingClientRect().top+y*k-Math.max(ay,top()));
}
// Zoom is the map's own, so off the map it's hidden like the Rows switch rather than shown disabled.
function zoomUi(){const off=view!=='map',b=$('#zm-0');$('.zm>.seg').hidden=$('.zm>.tsep').hidden=off;$('#zm-out').disabled=mapZ<=ZMIN+1e-3;$('#zm-in').disabled=mapZ>=ZMAX-1e-3;b.textContent=Math.round(mapZ*100)+'%'}
$('#zm-in').onclick=()=>zoomTo(ZSTEPS.find(s=>s>mapZ+.005)??ZMAX);
$('#zm-out').onclick=()=>zoomTo([...ZSTEPS].reverse().find(s=>s<mapZ-.005)??ZMIN);
$('#zm-0').onclick=()=>zoomTo(1);
// Ctrl/Cmd + wheel, and trackpad pinch (Chrome, Edge and Firefox send it as Ctrl + wheel; Safari as gesture events).
Core.board.addEventListener('wheel',e=>{
 if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();
 const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?400:1);
 zoomTo((zPend?zPend.z:mapZ)*2**(-Math.max(-25,Math.min(25,dy))/100),e.clientX,e.clientY);
},{passive:false});
Core.board.addEventListener('gesturestart',e=>{e.preventDefault();gz=mapZ});
Core.board.addEventListener('gesturechange',e=>{e.preventDefault();if(gz!==null)zoomTo(gz*e.scale,e.clientX,e.clientY)});
Core.board.addEventListener('gestureend',e=>{e.preventDefault();gz=null});
// The Work breakdown column's width is a per-viewer preference too (localStorage 'planner.lbw', the
// width at 100% zoom, loaded in wiring.js; null is the default for the window size). It scales with
// the zoom. Drag its right edge or focus the edge and press Left/Right; double-click resets it.
// Below LBNARROW the owner and release pill hide (class lbn on #grid) so names keep the room.
const LBMIN=120,LBNARROW=240;
let lbW=null,lb=null,lbRaf=0,lbTap=null;
const lbMax=W=>Math.max(LBMIN,Math.floor(W*.6/mapZ));
const lbClamp=(v,W)=>Math.min(lbMax(W),Math.max(LBMIN,Math.round(v)));
const lbWidth=W=>lbW===null?(W<600?170:W<900?250:330):lbClamp(lbW,W);
const lbHtml=(w,W,kb)=>Core.sepHandle('lbw','v','Drag to resize the Work breakdown column. Double-click to reset it',kb&&{label:'Work breakdown column width',min:LBMIN,max:Math.max(w,lbMax(W)),now:w});
// Redraw at width w (null: the default), keeping the first visible step where it was.
function lbSet(w){
 const sl=Scroll.hsGet('map'),u=Core.geo.cu(sl-Core.geo.X0);
 lbW=w===null?null:lbClamp(w,Core.board.clientWidth||960);MapV.renderBoard();
 if(sl>0)Scroll.hsSet('map',Core.geo.X0+Core.geo.cx(u));
 Store.LS.set('planner.lbw',lbW===null?'':String(lbW));
}
// Handled on #grid and stopped there, so a press on the edge never reaches the board's other drags.
// A second press within 500ms is the double-click that resets the width (counted here because
// preventing the press's default stops some browsers from sending dblclick, and touch never does).
Core.grid.addEventListener('pointerdown',e=>{
 if(!e.target.closest('.lbw'))return;e.stopPropagation();
 if(e.button!==0||Core.drag||Core.td||Drag.ld)return;e.preventDefault();
 const t=lbTap,dbl=t&&e.timeStamp-t.ts<500&&Math.abs(e.clientX-t.x)<6;lbTap=dbl?null:{ts:e.timeStamp,x:e.clientX};
 if(dbl)lbSet(null);
 lb={x0:e.clientX,w0:Core.geo.LW0,w:Core.geo.LW0,prev:lbW,on:false};
});
function lbMove(e){
 if(!lb)return;
 if(!lb.on){if(Math.abs(e.clientX-lb.x0)<3)return;lb.on=true;document.documentElement.classList.add('lbdrag')}
 e.preventDefault();lb.w=lb.w0+(e.clientX-lb.x0)/mapZ;
 if(!lbRaf)lbRaf=requestAnimationFrame(()=>{lbRaf=0;if(lb)lbSet(lb.w)});
}
function lbEnd(cancel){
 if(!lb)return;const l=lb;lb=null;cancelAnimationFrame(lbRaf);lbRaf=0;
 Core.noClick=true;setTimeout(()=>{Core.noClick=false},0);
 if(!l.on)return;lbTap=null;document.documentElement.classList.remove('lbdrag');
 lbSet(cancel?l.prev:l.w);
}
window.addEventListener('pointermove',lbMove,{passive:false});
window.addEventListener('pointerup',()=>lbEnd(false));
window.addEventListener('pointercancel',()=>lbEnd(true));
Core.grid.addEventListener('keydown',e=>{
 if(!e.target.matches('.lbw')||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight'))return;e.preventDefault();
 lbSet(Core.geo.LW0+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?50:10));
 Core.grid.querySelector('.lbw[tabindex]')?.focus({preventScroll:true});
});
// The Grid's Name column width (#91), a per-viewer preference too (localStorage 'planner.gnw', loaded in wiring.js;
// null is the default, GNDEF). gnWidth() keeps it between GNMIN and 70% of the Grid's visible width. Drag the Name
// header's right edge (.gnw, rendered by renderGrid) or focus it and press Left/Right; double-click resets it. Only
// the CSS variable --gnw on #gridv changes, so the table isn't rebuilt while the edge is dragged.
const GNMIN=160,GNDEF=320;
let gnW=null,gn=null,gnRaf=0,gnTap=null;
const gnMax=()=>Math.max(GNMIN,Math.floor(($('#gridv').clientWidth||960)*.7));
const gnWidth=()=>Math.min(gnMax(),Math.max(GNMIN,Math.round(gnW??GNDEF)));
const gnHtml=()=>Core.sepHandle('gnw','v','Drag to resize the Name column. Double-click to reset it',{label:'Name column width',min:GNMIN,max:gnMax(),now:gnWidth()});
// Applies the width to the Grid on screen: after each renderGrid() and each change.
function gnApply(){
 const b=$('#gridv'),h=b.querySelector('.gnw'),w=gnWidth();b.style.setProperty('--gnw',w+'px');
 if(h){h.setAttribute('aria-valuenow',String(w));h.setAttribute('aria-valuemax',String(gnMax()))}
}
// Set the width to w (null: the default), within the limits unless exact (a cancelled drag restores as it was).
function gnSet(w,exact){
 gnW=w===null||exact?w:Math.min(gnMax(),Math.max(GNMIN,Math.round(w)));gnApply();Scroll.hsFit('grid');
 Store.LS.set('planner.gnw',gnW===null?'':String(gnW));
}
// Stopped at the edge, so a press there never selects or edits a cell; noClick at the end keeps it from counting as a
// click outside the editor. A second press within 500ms is the double-click, as for the Work breakdown edge.
$('#gridv').addEventListener('pointerdown',e=>{
 if(!e.target.closest('.gnw'))return;e.stopPropagation();
 if(e.button!==0)return;e.preventDefault();
 const t=gnTap,dbl=t&&e.timeStamp-t.ts<500&&Math.abs(e.clientX-t.x)<6;gnTap=dbl?null:{ts:e.timeStamp,x:e.clientX};
 if(dbl)gnSet(null);
 gn={x0:e.clientX,w0:gnWidth(),w:gnWidth(),prev:gnW,on:false};
});
function gnMove(e){
 if(!gn)return;
 if(!gn.on){if(Math.abs(e.clientX-gn.x0)<3)return;gn.on=true;document.documentElement.classList.add('gndrag')}
 e.preventDefault();gn.w=gn.w0+e.clientX-gn.x0;
 if(!gnRaf)gnRaf=requestAnimationFrame(()=>{gnRaf=0;if(gn)gnSet(gn.w)});
}
function gnEnd(cancel){
 if(!gn)return;const g=gn;gn=null;cancelAnimationFrame(gnRaf);gnRaf=0;
 Core.noClick=true;setTimeout(()=>{Core.noClick=false},0);
 if(!g.on)return;gnTap=null;document.documentElement.classList.remove('gndrag');
 if(cancel)gnSet(g.prev,true);else gnSet(g.w);
}
window.addEventListener('pointermove',gnMove,{passive:false});
window.addEventListener('pointerup',()=>gnEnd(false));
window.addEventListener('pointercancel',()=>gnEnd(true));
$('#gridv').addEventListener('keydown',e=>{
 if(!e.target.matches('.gnw')||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight'))return;e.preventDefault();
 gnSet(gnWidth()+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?50:10));
});
// Step widths (#53). Each step can have its own width, saved with the plan (S.stepW: pixels at 100% zoom by step
// number) so everyone sees the same layout and line nudges land in the same place. Steps without one use the default
// width: a per-viewer preference (stDef; localStorage 'planner.stepw', loaded in wiring.js; null fits the steps to
// the window). There is no maximum; a step is never narrower than stMin(), which keeps fixed-width task boxes
// (S.taskW) inside it. Zoom scales everything on top.
// Drag a step header's right edge (.stw) to resize that step, live (stLive), saved with one mut() on release.
// Shift+drag changes the default width, so every step without its own width. Left/Right on a focused edge
// resize its step, Shift+Left/Right the default. A double-click resets the step (Shift: the default).
const STMIN=60;
let stDef=null,stD=null,stRaf=0,stTap=null,stLive=null;
const stClamp=v=>Math.max(STMIN,Math.round(v));
const stMin=()=>S.taskW?S.taskW+28:STMIN;
// Step k's own width at 100% zoom (0 when it uses the default), the one being dragged while it is.
const stOwn=k=>stLive&&stLive.k===k?stLive.w:Math.max(0,+S.stepW?.[k]||0);
// A handle on each visible step's right edge: x0 is the chart's left edge, ex the steps' edges, w0 their widths at 100% zoom.
const stHtml=(x0,ex,vs,w0)=>vs.map((k,i)=>Core.sepHandle('stw','v',`Drag to resize step ${k}${stOwn(k)?' (its own width)':''}. Shift+drag resizes every step without its own width. Double-click to reset it`,{label:`Step ${k} width`,min:stMin(),now:w0[i]},` data-ci="${i}" style="left:${x0+ex[i+1]-6}px"`)).join('');
// Redraw at default width w (null: automatic). With u set, the point u steps into the chart stays at x=a in the board.
function stSet(w,u,a){
 stDef=w===null?null:stClamp(w);MapV.renderBoard();
 if(u!==null)Scroll.hsSet('map',Core.geo.LW+Core.geo.X0+Core.geo.cx(u)-a);
 Store.LS.set('planner.stepw',stDef===null?'':String(stDef));
}
// Step k's own width set to w (null: back to the default), as one undo step.
function stPut(k,w){
 const o={...S.stepW};if(w===null){if(!(k in o))return;delete o[k]}else o[k]=w;
 mut(()=>{S.stepW=o});
}
// As with the Work breakdown edge: handled on #grid and stopped there, and a second press within 500ms resets.
// mb counts the steps before the dragged one that use the default width, and own says whether it has its own.
Core.grid.addEventListener('pointerdown',e=>{
 const h=e.target.closest('.stw');if(!h)return;e.stopPropagation();
 if(e.button!==0||Core.drag||Core.td||Drag.ld)return;e.preventDefault();
 const ci=+h.dataset.ci,k=Core.geo.vs[ci],all=e.shiftKey,at=()=>Core.geo.LW+Core.geo.X0+Core.geo.ex[ci]-Scroll.hsGet('map');
 const t=stTap,dbl=t&&e.timeStamp-t.ts<500&&Math.abs(e.clientX-t.x)<6;stTap=dbl?null:{ts:e.timeStamp,x:e.clientX};
 if(dbl){if(all)stSet(null,ci,at());else stPut(String(k),null)}
 const own=!!stOwn(k);
 stD={x0:e.clientX,ci,k,all,own,mb:Core.geo.vs.slice(0,ci).filter(s=>!stOwn(s)).length,a:at(),sl:Scroll.hsGet('map'),cw:all?Core.geo.CW:Core.geo.ex[ci+1]-Core.geo.ex[ci],w0:Core.geo.w0[ci],gw:parseFloat(Core.grid.style.width),prev:stDef,w:null,on:false};
});
// The dragged edge follows the pointer. On its own, the step's left edge stays put. With Shift, the dragged step's
// left edge stays put (a), or the map's start does when that would scroll past it; when the dragged step has its own
// width, the default-width steps before it share the move. The map keeps at least its starting width meanwhile, so
// the scroll is never clamped.
function stMove(e){
 if(!stD)return;const s=stD,dx=e.clientX-s.x0;
 if(!s.on){if(Math.abs(dx)<3)return;s.on=true;document.documentElement.classList.add('stdrag');Core.grid.style.minWidth=s.gw+'px'}
 e.preventDefault();
 if(!s.all)s.w=Math.max(stMin(),Math.round((s.cw+dx)/mapZ));
 else{const n=s.mb+1;s.w=(s.own?s.cw+dx/Math.max(1,s.mb):s.sl+s.mb*dx<0?(n*s.cw-s.sl+dx)/n:s.cw+dx)/mapZ}
 if(!stRaf)stRaf=requestAnimationFrame(()=>{stRaf=0;if(stD)stShow(stD)});
}
function stShow(s){if(s.all)stSet(s.w,s.own?0:s.ci,s.own?Core.geo.LW+Core.geo.X0-s.sl:s.a);else{stLive={k:s.k,w:s.w};MapV.renderBoard()}}
function stEnd(cancel){
 if(!stD)return;const s=stD;stD=null;cancelAnimationFrame(stRaf);stRaf=0;
 Core.noClick=true;setTimeout(()=>{Core.noClick=false},0);
 if(!s.on)return;stTap=null;document.documentElement.classList.remove('stdrag');Core.grid.style.minWidth='';
 if(s.all){stShow(cancel?{...s,w:s.prev}:s);return}
 stLive=null;
 if(cancel||s.w===null||s.w===s.w0)MapV.renderBoard();else stPut(String(s.k),s.w);
}
window.addEventListener('pointermove',stMove,{passive:false});
window.addEventListener('pointerup',()=>stEnd(false));
window.addEventListener('pointercancel',()=>stEnd(true));
// Shift+keys keep the step at the visible chart's left edge in place, as lbSet does; focus stays on the edge.
Core.grid.addEventListener('keydown',e=>{
 if(!e.target.matches('.stw')||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight'))return;e.preventDefault();
 const ci=+e.target.dataset.ci,dw=e.key==='ArrowLeft'?-10:10,sl=Scroll.hsGet('map');
 if(e.shiftKey)stSet(Core.geo.CW0+dw,sl>0?Core.geo.cu(sl-Core.geo.X0):null,Core.geo.LW);else stPut(String(Core.geo.vs[ci]),Math.max(stMin(),Core.geo.w0[ci]+dw));
 Core.grid.querySelector(`.stw[data-ci="${ci}"]`)?.focus({preventScroll:true});
});
// The map timeline's height is a per-viewer preference too (localStorage 'planner.tlh', loaded in wiring.js): the
// height of its dated rows' box (.tlb) in pixels, which the map zoom leaves alone like the rest of the timeline; null
// is automatic, as tall as its rows up to TLAUTO. The timeline is pinned in the header, so the box stays between
// TLMIN (its date row and two rows) and tlMax(), which keeps the whole timeline within 70% of the window under the
// toolbar. Drag the open timeline's bottom edge (.tlrz) or focus it and press Up/Down; double-click resets it.
const TLMIN=103,TLAUTO=380;
let tlH=null,tz=null,tzRaf=0,tzTap=null;
const tlMax=()=>Math.max(TLMIN,Math.floor((innerHeight-(parseFloat(document.documentElement.style.getPropertyValue('--stk'))||0))*.7)-50);
const tlClamp=v=>Math.min(tlMax(),Math.max(TLMIN,Math.round(v)));
// The box's height when chosen, or the automatic one's cap.
const tlBody=()=>tlH===null?Math.min(TLAUTO,tlMax()):tlClamp(tlH);
// The box's height as drawn, for drags and keys to start from.
const tlNow=()=>Core.grid.querySelector('.tl .tlb')?.offsetHeight||Core.geo.TBH;
function tlSet(h){
 tlH=h===null?null:tlClamp(h);MapV.renderBoard();
 Store.LS.set('planner.tlh',tlH===null?'':String(tlH));
}
// As with the Work breakdown edge: handled on #grid and stopped there, and a second press within 500ms resets.
Core.grid.addEventListener('pointerdown',e=>{
 if(!e.target.closest('.tlrz'))return;e.stopPropagation();
 if(e.button!==0||Core.drag||Core.td||Drag.ld)return;e.preventDefault();
 const t=tzTap,dbl=t&&e.timeStamp-t.ts<500&&Math.abs(e.clientY-t.y)<6;tzTap=dbl?null:{ts:e.timeStamp,y:e.clientY};
 if(dbl)tlSet(null);
 const h=tlNow();tz={y0:e.clientY,h0:h,h,prev:tlH,on:false};
});
function tzMove(e){
 if(!tz)return;
 if(!tz.on){if(Math.abs(e.clientY-tz.y0)<3)return;tz.on=true;document.documentElement.classList.add('tzdrag')}
 e.preventDefault();tz.h=tz.h0+e.clientY-tz.y0;
 if(!tzRaf)tzRaf=requestAnimationFrame(()=>{tzRaf=0;if(tz)tlSet(tz.h)});
}
function tzEnd(cancel){
 if(!tz)return;const z=tz;tz=null;cancelAnimationFrame(tzRaf);tzRaf=0;
 Core.noClick=true;setTimeout(()=>{Core.noClick=false},0);
 if(!z.on)return;tzTap=null;document.documentElement.classList.remove('tzdrag');
 tlSet(cancel?z.prev:z.h);
}
window.addEventListener('pointermove',tzMove,{passive:false});
window.addEventListener('pointerup',()=>tzEnd(false));
window.addEventListener('pointercancel',()=>tzEnd(true));
Core.grid.addEventListener('keydown',e=>{
 if(!e.target.matches('.tlrz')||(e.key!=='ArrowUp'&&e.key!=='ArrowDown'))return;e.preventDefault();
 tlSet(tlNow()+(e.key==='ArrowUp'?-1:1)*(e.shiftKey?50:10));
 Core.grid.querySelector('.tlrz')?.focus({preventScroll:true});
});
// The limit follows the window's height: redraw when it changes the box's height.
addEventListener('resize',()=>{if(C&&view==='map'&&Core.grid.querySelector('.tlrz')&&tlBody()!==Core.geo.TB)MapV.renderBoard()});
// Side panel width is a per-viewer preference too (localStorage 'planner.drw' for the editor, which Plan
// settings and Release share, and 'planner.hpw' for History; loaded in wiring.js;
// null is the default). Drag a panel's left edge (.drh, a sibling of the panel, so re-renders keep it) or
// focus it and press Left/Right; double-click resets it. app.css keeps the width between DRMIN and 70% of
// the window as the window changes; drMax/drNow work out the same numbers here.
const DRMIN=440,pnW={drw:null,hpw:null};
let drD=null,drRaf=0,drTap=null;
const drMax=()=>Math.max(DRMIN,Math.floor(innerWidth*.7));
const drNow=k=>Math.round(Math.min(innerWidth,Math.max(DRMIN,Math.min(pnW[k]??DRMIN,innerWidth*.7))));
function drAria(){for(const h of document.querySelectorAll('.drh')){h.setAttribute('aria-valuemin',DRMIN);h.setAttribute('aria-valuemax',drMax());h.setAttribute('aria-valuenow',drNow(h.dataset.pw))}}
function drApply(k){const r=document.documentElement.style;if(pnW[k]===null)r.removeProperty('--'+k);else r.setProperty('--'+k,pnW[k]+'px');drAria()}
// Set panel width k to w (null: the default), within the limits unless exact (a cancelled drag restores as it was).
function drSet(k,w,exact){
 pnW[k]=w===null||exact?w:Math.min(drMax(),Math.max(DRMIN,Math.round(w)));drApply(k);
 Store.LS.set('planner.'+k,pnW[k]===null?'':String(pnW[k]));
}
// The press is stopped at the edge, and the click-outside check in wiring.js counts the edge as inside its
// panel, so neither the map nor click-outside sees it. A second press within 500ms is the double-click.
for(const h of document.querySelectorAll('.drh')){
 h.addEventListener('pointerdown',e=>{
  e.stopPropagation();if(e.button!==0)return;e.preventDefault();
  const k=h.dataset.pw,t=drTap,dbl=t&&t.k===k&&e.timeStamp-t.ts<500&&Math.abs(e.clientX-t.x)<6;drTap=dbl?null:{k,ts:e.timeStamp,x:e.clientX};
  if(dbl)drSet(k,null);
  drD={k,x0:e.clientX,w0:drNow(k),w:drNow(k),prev:pnW[k],on:false};
 });
 h.addEventListener('keydown',e=>{
  if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;e.preventDefault();
  const k=h.dataset.pw;drSet(k,drNow(k)+(e.key==='ArrowLeft'?1:-1)*(e.shiftKey?50:10));
 });
}
// The edge follows the pointer: dragging left widens the panel. Redrawn once per frame; only the width changes.
function drMove(e){
 if(!drD)return;
 if(!drD.on){if(Math.abs(e.clientX-drD.x0)<3)return;drD.on=true;document.documentElement.classList.add('drdrag')}
 e.preventDefault();drD.w=drD.w0-(e.clientX-drD.x0);
 if(!drRaf)drRaf=requestAnimationFrame(()=>{drRaf=0;if(drD)drSet(drD.k,drD.w)});
}
function drEnd(cancel){
 if(!drD)return;const d=drD;drD=null;cancelAnimationFrame(drRaf);drRaf=0;
 Core.noClick=true;setTimeout(()=>{Core.noClick=false},0);
 if(!d.on)return;drTap=null;document.documentElement.classList.remove('drdrag');
 if(cancel)drSet(d.k,d.prev,true);else drSet(d.k,d.w);
}
window.addEventListener('pointermove',drMove,{passive:false});
window.addEventListener('pointerup',()=>drEnd(false));
window.addEventListener('pointercancel',()=>drEnd(true));
window.addEventListener('resize',drAria);
// Full screen hides the sidebar, header and tallies (the Legend button still works), and asks the browser for real full screen
// when it can. Without the Fullscreen API (or if the browser refuses) the page still fills the window.
function fullScreen(on){
 fsOn=on;$('#app').classList.toggle('fullmap',on);
 const b=$('#fs-btn');b.setAttribute('aria-pressed',String(on));const l=on?'Exit full screen':'Full screen';b.setAttribute('aria-label',l);b.title=l+(on?'. Esc also exits.':': hide the sidebar and header. Esc exits.');
 const de=document.documentElement;
 try{if(on&&!document.fullscreenElement&&de.requestFullscreen)Promise.resolve(de.requestFullscreen()).catch(()=>{});
  else if(!on&&document.fullscreenElement)Promise.resolve(document.exitFullscreen()).catch(()=>{})}catch(_){}
 if(C)Views.renderView();
}
$('#fs-btn').onclick=()=>fullScreen(!fsOn);
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&fsOn)fullScreen(false)});
const exportText=()=>JSON.stringify({title:S.title,tl:S.tl,msCollapsed:S.msCollapsed,extCollapsed:S.extCollapsed,relCollapsed:S.relCollapsed,itemIds:S.itemIds,ticketUrl:S.ticketUrl,stepW:S.stepW,taskW:S.taskW,taskLabel:S.taskLabel,cal:S.cal,releases:S.releases,prio:S.prio,items:S.items},null,1);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&Drag.ld){Drag.lkEnd(true);return}
 if(e.key==='Escape'&&Drag.lnd){Drag.lnEnd(true);return}
 if(e.key==='Escape'&&Core.drag){Drag.dragEnd(true,true);return}
 if(e.key==='Escape'&&Drag.rowMv?.on){Drag.rowMvEnd(true,true);return}
 if(e.key==='Escape'&&Core.td){Drag.tdEnd(true);return}
 if(e.key==='Escape'&&lb){lbEnd(true);return}
 if(e.key==='Escape'&&stD){stEnd(true);return}
 if(e.key==='Escape'&&drD){drEnd(true);return}
 if(e.key==='Escape'&&gn){gnEnd(true);return}
 // Esc closes the topmost thing first: a dialog (not the conflict one, which needs an answer), a menu, a side panel, then full screen.
 if(e.key==='Escape'){const o=document.querySelector('.ov:not([hidden]):not(#cfd)');if(o){if(o.id==='apd')Wiring.apClose();else Core.dlgClose(o);return}if(Wiring.menuOn){Wiring.menuClose(true);return}if(Store.histOpen&&!sel&&!selRel&&!Core.calOpen){Store.histOpen=false;HistV.renderHist();$('#hist-btn').focus();return}if(sel||selRel||Core.calOpen)Editor.closeEditor();else if(fsOn)fullScreen(false)}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!e.shiftKey&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'')){e.preventDefault();Core.undo()}
});
const ns={
 drApply,DRMIN,exportText,gnApply,gnHtml,GNMIN,lbHtml,LBMIN,LBNARROW,lbWidth,pnW,stClamp,stHtml,stMin,stOwn,tlBody,tlMax,TLMIN,zClamp,zoomUi,
 // State: other files read and set these through the namespace.
 get gn(){return gn},set gn(v){gn=v},get gnW(){return gnW},set gnW(v){gnW=v},
 get lb(){return lb},set lb(v){lb=v},get lbW(){return lbW},set lbW(v){lbW=v},
 get mapZ(){return mapZ},set mapZ(v){mapZ=v},get stD(){return stD},set stD(v){stD=v},
 get stDef(){return stDef},set stDef(v){stDef=v},get tlH(){return tlH},set tlH(v){tlH=v}
};
return /** @type {Closed<typeof ns>} */(ns);
})();
