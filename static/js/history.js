// Relyk Chains: History panel (change log and versions). Server mode only.
// Classic script, no modules. Private to this file except the HistV namespace it returns; other files use
// HistV.name. Load-time code may use only earlier files' namespaces (AGENTS.md, Globals).
var HistV=(()=>{
// ===================================================================== history
async function loadHist(more){
 const el=$('#hpl');if(!el)return;
 if(Store.db.mode!=='server'){el.innerHTML='<p class="muted">Versions and the change log are kept by the local server. Start it with <code>python3 server.py</code> and open the address it prints.</p>';return}
 if(!Store.cur)return;
 try{
  if(Store.histTab==='versions'){
   const vs=await Store.db.api('GET',`api/plans/${encodeURIComponent(Store.cur.id)}/versions?limit=300`);
   Core.redraw(el,vs.length?vs.map((v,i)=>`<div class="hv"><div><b>${esc(v.note||'Autosaved edits')}</b>${i===0?' <span class="chip ok">Current</span>':''}</div><div class="muted">${esc(v.user||'')} · ${esc(Store.dtFmt(v.ts))} · ${v.nchanges} ${v.nchanges===1?'change':'changes'}</div><div class="btns">${i===0?'':`<button class="btn sm" data-restore="${v.id}">Restore</button>`}<button class="btn sm" data-vdl="${v.id}">Download</button></div></div>`).join(''):'<p class="muted">No versions yet. Save version names one you can come back to.</p>');
  }else{
   const before=more?`&before=${more}`:'';
   const cs=await Store.db.api('GET',`api/plans/${encodeURIComponent(Store.cur.id)}/changes?limit=150${before}`);
   const html=cs.map(c=>`<div class="hc"><div class="hcm"><b>${esc(c.user||'')}</b> <span class="muted">${esc(Store.dtFmt(c.ts))}</span></div><div>${c.item_type&&c.item_type!=='plan'?`<span class="muted">${esc(c.item_type)}</span> `:''}${map[c.item_id]?`<button class="lnk inl" data-go="${esc(c.item_id)}">${esc(c.item_name)}</button>`:`<b>${esc(c.item_name)}</b>`}: ${esc(c.field)}${(c.old||c.new)&&!['Created','Deleted','Plan created'].includes(c.field)?` <span class="hold">${esc(c.old||'empty')}</span> ${icn('chev-right','harr')} <span class="hnew">${esc(c.new||'empty')}</span>`:''}</div></div>`).join('');
   if(more){el.querySelector('.hmore')?.remove();el.insertAdjacentHTML('beforeend',html)}else Core.redraw(el,html||'<p class="muted">No changes recorded yet.</p>');
   if(cs.length===150)el.insertAdjacentHTML('beforeend',`<button class="btn hmore" data-hmore="${cs[cs.length-1].id}">Load older changes</button>`);
  }
 }catch(e){el.innerHTML=`<p class="muted">Could not load history: ${esc(e.message)}</p>`}
}
function renderHist(){
 const hp=$('#hp');hp.classList.toggle('open',Store.histOpen);$('#hist-btn').setAttribute('aria-pressed',String(Store.histOpen));if(!Store.histOpen){hp.innerHTML='';return}
 Core.redraw(hp,`${Core.panelHd('History','data-hp="close"','Close history')}
 <p class="dsay">Every save is recorded. Autosaves from one person within two minutes are grouped into one version.</p>
 <div class="btns">${Core.segHtml('Show','ht',[['changes','Change log'],['versions','Versions']],Store.histTab)}<span class="grow"></span><button class="btn" id="ver-btn" title="Name this point so you can find it here and restore it later"${Store.db.mode==='server'?'':' disabled'}>Save version</button></div>
 <div id="hpl"><p class="muted">Loading…</p></div>`);
 loadHist();
}
$('#hp').addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.hp==='close'){Store.histOpen=false;renderHist();$('#hist-btn').focus();return}
 if(b.id==='ver-btn'){Wiring.verOpen();return}
 if(b.dataset.ht){Store.histTab=b.dataset.ht;renderHist();return}
 if(b.dataset.go){Actions.go(b.dataset.go);return}
 if(b.dataset.hmore){loadHist(b.dataset.hmore);return}
 if(b.dataset.vdl){try{const v=await Store.db.api('GET',`api/plans/${encodeURIComponent(Store.cur.id)}/versions/${b.dataset.vdl}`);Store.download(`relyk-chains-${Store.fileSafe(S.title)}-version-${v.id}.json`,JSON.stringify(v.data,null,1))}catch(err){Actions.toast(err.message)}return}
 if(b.dataset.restore){Actions.arm(b,'Click again to restore',async()=>{
  await Store.flush();
  try{const r=await Store.db.api('POST',`api/plans/${encodeURIComponent(Store.cur.id)}/restore`,{version_id:+b.dataset.restore});
   Core.histPush(JSON.stringify(S));S=Core.norm(r.data)||S;Store.cur.rev=r.rev;Store.lastSaved=JSON.stringify(S);render();loadHist();Actions.toast('Version restored. The plan before the restore is kept as a version too.')}catch(err){Actions.toast('Restore failed: '+err.message)}});return}
});
Core.dr.addEventListener('toggle',async e=>{
 const d=e.target;if(!d.matches||!d.matches('details[data-ih]')||!d.open)return;
 const el=d.querySelector('.ihl');
 if(Store.db.mode!=='server'){el.innerHTML='<p class="muted">Item history needs the local server.</p>';return}
 try{const cs=await Store.db.api('GET',`api/plans/${encodeURIComponent(Store.cur.id)}/changes?item=${encodeURIComponent(d.dataset.ih)}&limit=100`);
  el.innerHTML=cs.map(c=>`<div class="hc"><div class="hcm"><b>${esc(c.user||'')}</b> <span class="muted">${esc(Store.dtFmt(c.ts))}</span></div><div>${esc(c.field)}${(c.old||c.new)&&!['Created','Deleted','Plan created'].includes(c.field)?` <span class="hold">${esc(c.old||'empty')}</span> ${icn('chev-right','harr')} <span class="hnew">${esc(c.new||'empty')}</span>`:''}</div></div>`).join('')||'<p class="muted">No changes recorded yet.</p>'}
 catch(err){el.innerHTML=`<p class="muted">${esc(err.message)}</p>`}
},true);
const ns={
 loadHist,renderHist
};
return /** @type {Closed<typeof ns>} */(ns);
})();
