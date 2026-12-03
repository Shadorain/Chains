// Relyk Chains: scrolling for the Map, Grid and Gantt views (#51). The page does all vertical scrolling; only
// sideways scrolling is the view's own. Classic script, no modules; loads after core.js, before links.js.
//
// Each view's box (#board, #gridv, #ganttv) clips its content sideways with overflow:clip, which is not a
// scroll container, so its sticky header (.hdr, the Grid's th, the Gantt's .tla) sticks to the page under the
// toolbar. Scrolling sideways slides the content left with a transform and the pinned columns back by the same
// amount, set straight on those few elements (a CSS variable inherited by the whole map made every step
// restyle all of it). A thin native scrollbar (.hsb), sticky at the bottom of the window while the box is on
// screen, is kept in step both ways. Wheel deltaX, Shift+wheel and sideways touch swipes go through hsSet();
// so do the map's pan, zoom, edge auto-scroll and column resizes (drag.js, sizes.js).
// Classic script, no modules. Private to this file except the Scroll namespace it returns; other files use
// Scroll.name. Load-time code may use only earlier files' namespaces (AGENTS.md, Globals).
var Scroll=(()=>{
const HSV={map:{x:0},grid:{x:0},gantt:{x:0}};
const hsBox=k=>k==='map'?Core.board:$('#'+k+'v');
// The element that slides; the pinned columns that stay (they never need hsReveal()); the one whose right edge
// is where the sliding part starts to show.
const hsCnt=k=>k==='map'?Core.grid:hsBox(k).querySelector(k==='grid'?'.gt':'.tli');
const HSPIN={map:'.labels,.corner,.lr.rlh,.tl',grid:'.rn,.nmc',gantt:'.tlc,.tll'},HSEDGE={map:'.corner',grid:'th.nmc',gantt:'.tlc'};
// The scrollbar's markup; the Grid and Gantt add it after their content on every render, the map's is in index.html.
const HSB='<div class="hsb" hidden aria-hidden="true" tabindex="-1"><i></i></div>';
// The map keeps its board between renders, so its scrollbar goes in once here; Grid and Gantt add HSB on each render.
Core.board.insertAdjacentHTML('beforeend',HSB);
const hsGet=k=>HSV[k].x;
// Scrolls view k sideways to x, clamped to its content, and returns where it landed. Takes effect at once,
// so code that reads positions right after (getBoundingClientRect) sees the new place.
function hsSet(k,x){
 const b=hsBox(k),c=hsCnt(k),m=c?Math.max(0,c.offsetWidth-b.clientWidth):0;x=Math.max(0,Math.min(m,+x||0));
 HSV[k].x=x;if(c)c.style.transform=x?`translateX(${-x}px)`:'';
 for(const p of b.querySelectorAll(HSPIN[k]))p.style.transform=x?`translateX(${x}px)`:'';
 const s=b.querySelector(':scope>.hsb');if(s&&Math.abs(s.scrollLeft-x)>=1)s.scrollLeft=x;
 return x;
}
// After a render: size the scrollbar to the content, show it only when there is something to scroll, and
// keep the offset (clamped to the new width).
function hsFit(k){
 const b=hsBox(k),c=hsCnt(k),s=b.querySelector(':scope>.hsb');
 if(s){const w=c?c.offsetWidth:0;s.firstElementChild.style.width=w+'px';s.hidden=w<=b.clientWidth}
 hsSet(k,HSV[k].x);
}
// Scrolls view k sideways just enough to show el beside the pinned columns.
function hsReveal(k,el){
 const b=hsBox(k);if(!el||!b.clientWidth||el.closest(HSPIN[k]))return;
 const br=b.getBoundingClientRect(),p=b.querySelector(HSEDGE[k]),L=p?p.getBoundingClientRect().right:br.left,R=br.left+b.clientLeft+b.clientWidth,r=el.getBoundingClientRect(),x=HSV[k].x;
 if(r.left<L)hsSet(k,x-(L-r.left)-8);else if(r.right>R)hsSet(k,x+Math.min(r.right-R+8,r.left-L));
}
// Sideways touch swipes. touch-action:pan-y on the boxes leaves vertical swipes to the page; a swipe that
// starts sideways comes here and slides the view with the finger, then coasts. Presses that start a drag of
// their own (bars, link handles, lines, Gantt bars, rows being reordered) keep it.
let hsT=null,hsRaf=0;
function hsStop(){cancelAnimationFrame(hsRaf);hsRaf=0}
function hsTouchMove(e){
 const t=hsT;if(!t||e.pointerId!==t.id)return;
 const dx=e.clientX-t.x0;
 if(!t.on){if(Math.abs(dx)<6)return;if(Core.drag||Drag.ld||Drag.lnd||Core.td||Sizes.lb||Sizes.stD||Sizes.gn||Drag.pan||Drag.rowMv?.on){hsT=null;return}Drag.rowMv=null;t.on=true}
 hsSet(t.k,t.s0-dx);
 const dt=e.timeStamp-t.t;if(dt>0)t.v=.8*(t.lx-e.clientX)/dt+.2*t.v;t.t=e.timeStamp;t.lx=e.clientX;
}
function hsTouchEnd(e){
 const t=hsT;if(!t||e.pointerId!==t.id)return;hsT=null;
 if(!t.on||e.type==='pointercancel'||e.timeStamp-t.t>80)return;
 let v=t.v*16,last=performance.now();
 const step=now=>{const f=Math.min(3,(now-last)/16);last=now;v*=.95**f;const x=hsGet(t.k);if(Math.abs(v)<.5||hsSet(t.k,x+v*f)===x){hsRaf=0;return}hsRaf=requestAnimationFrame(step)};
 hsStop();hsRaf=requestAnimationFrame(step);
}
window.addEventListener('pointermove',hsTouchMove);
window.addEventListener('pointerup',hsTouchEnd);
window.addEventListener('pointercancel',hsTouchEnd);
for(const k of Object.keys(HSV)){
 const b=hsBox(k);
 // The scrollbar's own scrolling (dragging it, or its keys) moves the view. Scroll events don't bubble, so this listens in the capture phase.
 b.addEventListener('scroll',e=>{const s=e.target;if(s.parentNode===b&&s.classList.contains('hsb')&&Math.abs(s.scrollLeft-HSV[k].x)>=1)hsSet(k,s.scrollLeft)},true);
 // Trackpad sideways swipes and Shift+wheel. Ctrl/Cmd+wheel is the map's zoom (sizes.js); the map's own timeline
 // and the scrollbar scroll natively. A mostly sideways gesture is kept from the page (no back-swipe), the up and
 // down part of a diagonal one still scrolls the page.
 b.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.metaKey||e.target.closest('.hsb')||(k==='map'&&e.target.closest('.tl')))return;
  const u=e.deltaMode===1?16:e.deltaMode===2?b.clientWidth:1,dy=e.deltaY*u;let dx=e.deltaX*u;
  if(e.shiftKey&&!dx)dx=dy;if(!dx)return;
  const c=hsCnt(k);if(!c||c.offsetWidth<=b.clientWidth)return;
  hsStop();hsSet(k,HSV[k].x+dx);
  if(e.shiftKey||Math.abs(dx)>=Math.abs(dy))e.preventDefault();
 },{passive:false});
 b.addEventListener('pointerdown',e=>{hsStop();if(e.pointerType!=='touch'||!e.isPrimary||e.target.closest('.hsb')||(k==='map'&&e.target.closest('.tl')))return;
  hsT={k,id:e.pointerId,x0:e.clientX,s0:hsGet(k),t:e.timeStamp,lx:e.clientX,v:0,on:false}});
}
// Sticky stack: the app bar at the top, the toolbar under it (--ab), each view's header under both (--stk).
// Measured, so they stack without gaps at any zoom, when the toolbar's height changes and in full screen
// (the app bar is hidden there, so it measures 0).
function stickTops(){const a=$('.appbar').offsetHeight,t=$('.toolbar').offsetHeight,s=document.documentElement.style;s.setProperty('--ab',a+'px');s.setProperty('--stk',a+t+'px')}
{const o=new ResizeObserver(stickTops);o.observe($('.appbar'));o.observe($('.toolbar'));stickTops()}
const ns={
 HSB,hsFit,hsGet,hsReveal,hsSet
};
return /** @type {Closed<typeof ns>} */(ns);
})();
