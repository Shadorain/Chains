// Quick find (Ctrl/Cmd+K or /) and the Keyboard shortcuts panel (?). Both are modal dialogs built on first use.
// While one is open, a capture-phase keydown handler takes every key, so the map's Esc, T, Space and Ctrl+Z don't
// act on the page underneath.
// Classic script, no modules. Private to this file except the Find namespace it returns; other files use
// Find.name. Load-time code may use only earlier files' namespaces (AGENTS.md, Globals).
var Find=(()=>{
const QF_MAX=50;
let qfEl=null,qfKeys=null,qfHits=[],qfAt=0;
const qfTyping=()=>{const a=document.activeElement;return !!a&&(/INPUT|TEXTAREA|SELECT/.test(a.tagName)||a.isContentEditable)};
const qfOpenDlg=()=>qfEl&&!qfEl.hidden?qfEl:qfKeys&&!qfKeys.hidden?qfKeys:null;

function qfMake(id,label,inner){
 const w=document.createElement('div');w.className='ov top';w.hidden=true;
 w.innerHTML=`<div class="dlg flush qf-dlg" id="${id}" role="dialog" aria-modal="true" aria-label="${label}">${inner}</div>`;
 w.addEventListener('mousedown',e=>{if(e.target===w)qfClose()});
 document.body.appendChild(w);return w;
}
function qfClose(){const w=qfOpenDlg();if(w)Core.dlgClose(w)}

// ----------------------------------------------------------------------- quick find
function qfOpen(){
 if(qfKeys&&!qfKeys.hidden)Core.dlgClose(qfKeys);
 if(!qfEl){
  qfEl=qfMake('qf','Quick find',`<input id="qf-q" class="qf-q" type="text" role="combobox" aria-expanded="true" aria-controls="qf-list" aria-autocomplete="list" aria-label="Find an item or release by name, ID, ticket key or owner" autocomplete="off" spellcheck="false" placeholder="Name, ID, ticket key or owner">
<ul id="qf-list" class="qf-list" role="listbox" aria-label="Matches"></ul><p class="qf-foot"><span class="qf-fk"><kbd>↑</kbd><kbd>↓</kbd> choose · </span><kbd>Enter</kbd> open · <kbd>Esc</kbd> close · <kbd>?</kbd> all shortcuts</p>`);
  const q=$('#qf-q');q.addEventListener('input',qfRun);
  const ls=$('#qf-list');
  ls.addEventListener('mousedown',e=>e.preventDefault());
  ls.addEventListener('click',e=>{const li=e.target.closest('[data-qi]');if(li)qfPick(+li.dataset.qi)});
  ls.addEventListener('mousemove',e=>{const li=e.target.closest('[data-qi]');if(li&&+li.dataset.qi!==qfAt){qfAt=+li.dataset.qi;qfMark()}});
 }
 const q=$('#qf-q');q.value='';Core.dlgOpen(qfEl,q);qfRun();
}
// Everything findable in the open plan: items in outline order, then releases.
function qfPool(){
 if(!C||!S)return [];
 const out=[],ord={};let i=0;
 const walk=p=>(kids[p]||[]).forEach(n=>{ord[n.id]=i++;walk(n.id)});walk('root');
 for(const n of [...S.items].sort((a,b)=>(ord[a.id]??1e9)-(ord[b.id]??1e9))){
  const code=C.code[n.id]||'',lbl=C.lbl[n.id]||code,ts=n.type==='obj'||n.type==='feat'?Core.tasksUnder(n):null;
  const st=ts?`${ts.filter(t=>t.status==='done').length}/${ts.length} done`:Core.LBL[C.eff[n.id]]||'';
  out.push({kind:'item',id:n.id,type:n.type,code:lbl,name:n.name||'',owner:n.owner||'',st,
   hay:[n.name,lbl,code,Core.tkKey(n),n.owner,n.team,Core.KIND[n.type]].join('\n').toLowerCase()});
 }
 for(const r of S.releases)out.push({kind:'rel',id:r.id,code:'',name:r.name||'Untitled release',owner:'',st:Core.RST[r.status]||'',
  hay:[r.name,'release',r.target,Core.RST[r.status]].join('\n').toLowerCase()});
 return out;
}
// Every word must appear somewhere (case-insensitive); name and ID hits rank first.
function qfRun(){
 const v=$('#qf-q').value.trim().toLowerCase(),ws=v?v.split(/\s+/):[],pool=qfPool();
 let hits=pool.filter(h=>ws.every(w=>h.hay.includes(w)));
 if(ws.length){const sc=h=>{const nm=h.name.toLowerCase(),cd=h.code.toLowerCase();return ws.some(w=>cd===w)?0:nm.startsWith(ws[0])?1:ws.every(w=>nm.includes(w))?2:3};
  hits=hits.map((h,i)=>/** @type {const} */([sc(h),i,h])).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(x=>x[2])}
 qfHits=hits.slice(0,QF_MAX);qfAt=0;
 const ls=$('#qf-list');
 ls.innerHTML=qfHits.length?qfHits.map((h,i)=>`<li id="qf-o${i}" class="qf-o" role="option" data-qi="${i}" aria-selected="false">${qfIcon(h)}<span class="qf-cd">${esc(h.code)}</span><span class="qf-nm">${qfHi(h.name,ws)}</span><span class="qf-ow">${qfHi(h.owner,ws)}</span><span class="qf-st">${esc(h.st)}</span></li>`).join('')
  :`<li class="qf-none" role="presentation">${C?'Nothing matches.':'Open a plan first.'}</li>`;
 if(hits.length>QF_MAX)ls.insertAdjacentHTML('beforeend',`<li class="qf-none" role="presentation">Showing the first ${QF_MAX} of ${hits.length}. Type more to narrow it down.</li>`);
 qfMark();
}
function qfIcon(h){
 if(h.kind==='rel')return `<span class="qf-ic">${icn('flag')}</span>`;
 return `<span class="qf-ic">${MapV.kindGlyph(h)||icn(h.type==='obj'?'tree':'gantt')}</span>`;
}
// Escaped text with each matched word wrapped in <mark>.
function qfHi(s,ws){
 s=String(s??'');if(!ws.length||!s)return esc(s);
 const lo=s.toLowerCase(),on=new Uint8Array(s.length);
 for(const w of ws)for(let i=lo.indexOf(w);i>=0;i=lo.indexOf(w,i+1))on.fill(1,i,i+w.length);
 let o='',i=0;while(i<s.length){let j=i;while(j<s.length&&on[j]===on[i])j++;o+=on[i]?`<mark>${esc(s.slice(i,j))}</mark>`:esc(s.slice(i,j));i=j}
 return o;
}
function qfMark(){
 const q=$('#qf-q');
 document.querySelectorAll('#qf-list [data-qi]').forEach(li=>{const on=+li.dataset.qi===qfAt;li.setAttribute('aria-selected',on);li.classList.toggle('on',on);if(on&&li.scrollIntoView)li.scrollIntoView({block:'nearest'})});
 if(qfHits.length)q.setAttribute('aria-activedescendant','qf-o'+qfAt);else q.removeAttribute('aria-activedescendant');
}
function qfPick(i){
 const h=qfHits[i];if(!h)return;
 Core.dlgClose(qfEl,false);
 if(h.kind==='rel'){Views.openRel(h.id);selRel=h.id;render();return}
 // Releases page shows no items: go back to the map, as the tab does.
 if(view==='rel'){view='map';Core.tlReset=true;Store.gsel=null}
 Actions.go(h.id);
 $('#f-name')?.focus();
}

// ----------------------------------------------------------------------- shortcuts panel
const QF_KEYS=[
 ['Ctrl/⌘ + K, or /','Quick find: jump to any item or release'],
 ['?','This list of keyboard shortcuts'],
 ['↑ ↓, Enter','Choose and open a match in Quick find'],
 ['Esc','Close a dialog, menu or the editor; cancel a drag; leave full screen'],
 ['Ctrl/⌘ + Z','Undo the last change (outside text fields)'],
 ['L','Show or hide dependency lines on the map'],
 ['T','Show or hide link tags on the map'],
 ['Hold Space + drag','Pan the map'],
 ['Ctrl/⌘ + wheel, or pinch','Zoom the map'],
 ['Enter or Space on a row','Open that row in the editor (map and Gantt); Esc puts you back on it'],
 ['Enter on a link tag','Open that link in the editor'],
 ['← → on the view tabs','Switch between Map, Grid, Gantt and Releases'],
 ['← → on a column or panel edge','Resize it (Shift for bigger steps)'],
 ['↑ ↓ on the timeline edge','Resize the timeline (Shift for bigger steps)'],
 ['↑ ↓ on the Add button','Open the Add menu'],
];
function qfShortcuts(){
 if(qfEl&&!qfEl.hidden)Core.dlgClose(qfEl);
 if(!qfKeys){
  qfKeys=qfMake('qf-keys','Keyboard shortcuts',`${Core.panelHd('Keyboard shortcuts','data-qfx','Close')}
<dl class="qf-kl">${QF_KEYS.map(([k,d])=>`<dt>${k.split(/(, or |, | \+ )/).map((p,i)=>i%2?esc(p):`<kbd>${esc(p)}</kbd>`).join('')}</dt><dd>${esc(d)}</dd>`).join('')}</dl>`);
  qfKeys.querySelector('[data-qfx]').addEventListener('click',qfClose);
 }
 Core.dlgOpen(qfKeys,qfKeys.querySelector('[data-qfx]'));
}

document.addEventListener('keydown',e=>{
 const open=qfOpenDlg();
 if(open){
  e.stopPropagation();
  if(e.key==='Escape'){e.preventDefault();qfClose();return}
  if(open===qfEl){
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();return}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(qfHits.length){qfAt=(qfAt+(e.key==='ArrowDown'?1:-1)+qfHits.length)%qfHits.length;qfMark()}return}
   if(e.key==='Enter'){e.preventDefault();qfPick(qfAt);return}
   if(e.key==='Tab')e.preventDefault();
   return;
  }
  if(e.key==='Tab')e.preventDefault();
  if(e.key==='?'){e.preventDefault();qfClose()}
  return;
 }
 if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='k'){e.preventDefault();e.stopPropagation();qfOpen();return}
 if(e.ctrlKey||e.metaKey||e.altKey||qfTyping())return;
 if(e.key==='/'){e.preventDefault();e.stopPropagation();qfOpen();return}
 if(e.key==='?'){e.preventDefault();e.stopPropagation();qfShortcuts()}
},true);
const ns={
 qfOpen
};
return /** @type {Closed<typeof ns>} */(ns);
})();
