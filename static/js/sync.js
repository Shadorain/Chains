// Relyk Chains: integrations (Settings > Integrations) and a plan's live sync (Plan settings > Live sync).
// Classic script, no modules. Top-level names are shared globals across static/js/*.js;
// load order is set in index.html.

// ================================================================ integrations
// The server makes every outside call, and only when started with --integrations; the page never talks to Jira itself.
// INTG is GET api/integrations: {enabled, admin, admin_ok, items:[provider settings, never the token]}, or null before it loads.
let INTG=null,intMsg={};
// The admin token (--integrations-admin-token) is asked for once per browser tab and kept only for this session.
const intTok=()=>{try{return sessionStorage.getItem('planner.intadmin')||''}catch(e){return ''}};
const intApi=(m,u,b)=>Store.api(m,u,b,intTok()?{'X-Admin-Token':intTok()}:undefined);
async function intLoad(){
 if(Store.mode!=='server'){INTG=null;return null}
 try{INTG=await intApi('GET','api/integrations')}catch(e){INTG=null}
 return INTG;
}
const INTIV=[[0,'Off: only when you press Sync now'],[5,'Every 5 minutes'],[15,'Every 15 minutes'],[30,'Every 30 minutes'],[60,'Every hour'],[240,'Every 4 hours'],[1440,'Once a day']];
// A module's state as one chip: Off, Read only or Can write.
const intChip=p=>!p.enabled?'<span class="chip">Off</span>':p.can_write?`<span class="chip late">${icn('alert')}Can write</span>`:`<span class="chip ok">${icn('check')}Read only</span>`;
function intCard(p,locked){
 const d=locked?' disabled':'',v=k=>esc(p[k]??''),t=p.tested,m=intMsg[p.kind];
 const tf=(k,l,ph,ty='text')=>`<label class="field">${l}<input data-ik="${k}" type="${ty}" value="${v(k)}" placeholder="${esc(ph)}" autocomplete="off"${d}></label>`;
 return `<div class="icard" data-int="${esc(p.kind)}">
 <div class="icard-hd"><h4>${esc(p.label)}</h4>${intChip(p)}</div>
 ${checkRow('ckf',`data-ik="enabled"${p.enabled?' checked':''}${d}`,`<span>Turn on ${esc(p.label)}<span class="hint">Lets plans follow ${esc(p.label)} issues from <i>Plan settings</i> &gt; <i>Live sync</i>.</span></span>`)}
 ${tf('base_url','Base URL','https://jira.example.mil','url')}<p class="hint">Your ${esc(p.label)}'s own https:// address: Data Center, or Cloud if you type its cloud address. There is no default. Moving it to another host forgets the saved token.</p>
 <div class="two">${tf('email','Email (Jira Cloud only)','name@example.mil','email')}<label class="field">REST API<select data-ik="api_version"${d}><option value="2"${p.api_version==='3'?'':' selected'}>v2 (Data Center)</option><option value="3"${p.api_version==='3'?' selected':''}>v3 (Cloud)</option></select></label></div>
 <label class="field">Token<input data-ik="token" type="password" value="" placeholder="${p.has_token?'Saved. Type a new one to replace it':'Paste a token'}" autocomplete="new-password"${d}></label><p class="hint">${p.has_token?`${icn('check')}A token is saved on the server. `:''}Kept on the server, never shown again. With an email it is a Jira Cloud API token; without, a Data Center personal access token.</p>
 <label class="field">Check for changes<select data-ik="interval"${d}>${INTIV.map(([n,l])=>`<option value="${n}"${p.interval===n?' selected':''}>${l}</option>`).join('')}</select></label><p class="hint">The server checks; open plans pick up what changed within a minute.</p>
 ${tf('allow','Projects plans may follow','PLAT, OPS')}<p class="hint">Project keys, separated by commas. Plans only see and change issues in these projects, whatever they type in <i>Live sync</i>. Empty: nothing syncs.</p>
 <details class="more"><summary>${icn('chev-right','cv')}Fields, new issues and certificates</summary>
  <div class="two">${tf('start_field','Start date field','customfield_10015')}${tf('epic_field','Epic link field (Data Center)','customfield_10014')}</div><p class="hint">Jira keeps start dates and old-style epic links in custom fields; leave blank to skip.</p>
  <div class="two">${tf('project','Project key for new issues','PLAT')}${tf('issue_type','Issue type for new issues','Task')}</div>
  ${tf('ca_file','CA bundle on the server','/etc/pki/tls/certs/agency-ca.pem')}<p class="hint">A PEM file on the server's disk, for an in-house certificate authority.</p>
  ${checkRow('ckf',`data-ik="insecure"${p.insecure?' checked':''}${d}`,'<span>Allow self-signed certificates<span class="hint">Skips certificate checks for this server. Only for test setups.</span></span>')}
  ${checkRow('ckf',`data-ik="allow_http"${p.allow_http?' checked':''}${d}`,'<span>Allow plain http:// addresses<span class="hint">Sends the token unencrypted. Only for test setups.</span></span>')}
 </details>
 <h5>Permissions</h5>
 ${checkRow('ckf',`data-ik="can_write"${p.can_write?' checked':''}${d}`,`<span>Allow writing back to ${esc(p.label)}<span class="hint">Off: plans only read. On: <i>Send changes</i> updates status, assignee, due date and Blocks links of issues that have a key. Each send is in History with who sent it.</span></span>`)}
 ${checkRow('ckf',`data-ik="can_create"${p.can_create?' checked':''}${d||(p.can_write?'':' disabled')}`,`<span>Also create issues for new tasks<span class="hint">Tasks without a ticket key become new issues in the project above.</span></span>`)}
 <div class="btns"><button class="btn pri" data-ia="save"${d}>Save</button><button class="btn" data-ia="test"${p.base_url?'':' disabled'}>Test connection</button></div>
 <p class="hint" role="status">${m?esc(m):t?`${t.ok?icn('check'):icn('alert')}${esc(t.message)} (${esc(ago(t.ts))})`:''}</p>
</div>`;
}
function intRender(){
 const b=$('#ap-intb');if(!b)return;
 if(Store.mode!=='server'){b.innerHTML='<p class="hint">Integrations need the Relyk Chains server: this page is open from disk or without it, so nothing here can reach Jira. Run <code>server.py --integrations</code> and open the page from it.</p>';return}
 if(!INTG){b.innerHTML='<p class="hint">Loading…</p>';return}
 if(!INTG.enabled){b.innerHTML='<p class="hint">Integrations are off on this server, so it makes no calls to any other system. An administrator can turn them on by starting the server with <code>--integrations</code> (or <code>PLANNER_INTEGRATIONS=1</code>), ideally with <code>--integrations-admin-token</code> too. Then Jira can be set up here.</p>';return}
 const locked=INTG.admin&&!INTG.admin_ok;
 b.innerHTML=`${locked?`<div class="info"><label class="field" style="margin-top:0">Admin token<input id="ap-adm" type="password" autocomplete="off"></label><p class="hint">This server asks for its admin token before integration settings change. It is kept in this browser tab until you close it.</p><div class="btns"><button class="btn" id="ap-admgo">Unlock</button><span class="muted" id="ap-admmsg" role="status"></span></div></div>`:''}
 <p class="hint">Plans can follow issues in your trackers. The server makes every call and keeps the tokens. Everything starts read only.</p>${INTG.items.map(p=>intCard(p,locked)).join('')}`;
}
async function intOpen(){intRender();await intLoad();intRender()}
$('#ap-intb').addEventListener('click',async e=>{
 if(e.target.id==='ap-admgo'){const v=$('#ap-adm').value.trim();try{sessionStorage.setItem('planner.intadmin',v)}catch(x){}await intLoad();
  if(INTG&&INTG.admin_ok)intRender();else $('#ap-admmsg').textContent='That token is not right.';return}
 const a=e.target.closest('[data-ia]');if(!a)return;const c=a.closest('[data-int]'),kind=c.dataset.int;
 if(a.dataset.ia==='save'){
  const b={};for(const f of c.querySelectorAll('[data-ik]')){const k=f.dataset.ik;b[k]=f.type==='checkbox'?f.checked:k==='interval'?+f.value:f.value.trim()}
  if(!b.token)delete b.token;
  try{const p=await intApi('PUT','api/integrations/'+encodeURIComponent(kind),b);INTG.items=INTG.items.map(x=>x.kind===kind?p:x);intMsg[kind]='Saved.';intRender();if(calOpen)renderDrawer()}
  // A refused save keeps what was typed and says why under the buttons; only a lost admin unlock redraws.
  catch(err){if(err.body&&err.body.admin){await intLoad();intMsg[kind]=err.message;intRender()}else{const s=c.querySelector('[role=status]');s.textContent=err.message;s.classList.add('ferr')}}
  delete intMsg[kind];return}
 if(a.dataset.ia==='test'){
  intMsg[kind]='Testing…';intRender();
  try{const r=await intApi('POST',`api/integrations/${encodeURIComponent(kind)}/test`,{});delete intMsg[kind];await intLoad();intRender()}
  catch(err){intMsg[kind]=err.message;intRender();delete intMsg[kind]}
 }
});
// Turning writing off also turns creating off; creating needs writing.
$('#ap-intb').addEventListener('change',e=>{if(e.target.dataset.ik!=='can_write')return;const c=e.target.closest('[data-int]').querySelector('[data-ik=can_create]');c.disabled=!e.target.checked;if(!e.target.checked)c.checked=false});

// ==================================================================== live sync
// A plan follows one integration and one scope (S.sync, saved in the plan for everyone). The server pulls and caches
// issues; the page turns them into import rows and runs the Jira import's matcher (buildImport, impApply), so a live
// sync and a Jira CSV import agree. It never deletes: issues gone from the pull are only reported.
let syncSt=null;
// Rows in the Jira CSV's columns, with the import's field map set directly instead of guessed.
function syncRows(st){
 const cat={todo:'To Do',doing:'In Progress',done:'Done'},m=Object.fromEntries(IFIELDS.map(([f])=>[f,-1]));
 Object.assign(m,{key:0,name:1,type:2,parent:3,status:4,cat:5,owner:6,startBy:7,due:8,doneOn:9,blocks:10,labels:11,rel:12});
 const rows=st.records.map(r=>[r.key,r.title,r.type,r.parent_key,r.status,cat[r.status_category]||'',r.assignee,r.start,r.due,r.done,(r.blocks||[]).join(','),(r.labels||[]).join(','),r.release].map(v=>String(v??'')));
 return {head:['Issue key','Summary','Issue Type','Parent','Status','Status Category','Assignee','Start date','Due date','Resolved','Outward issue link (Blocks)','Labels','Fix Version/s'],rows,m,objName:'From '+st.label};
}
// Applies a pull to plan P. Matching and new items follow the import; fields the tracker owns (st.owns) then follow it
// even when it blanked them. Plan-only things (steps, pins, link types and lag, notes, where items sit) stay as they are.
function syncApply(P,st){
 const x=impApply(P,buildImport(syncRows(st))),by=new Map(st.records.map(r=>[r.key.toLowerCase(),r])),own=new Set(st.owns||[]);
 const rec=it=>by.get(String(it.key||'').trim().toLowerCase());
 for(const [e,it] of x.upd){if(!rec(e))continue;if(own.has('owner'))e.owner=it.owner||'';if(own.has('due'))e.due=it.due||'';if(own.has('startBy'))e.startBy=it.startBy||''}
 for(const it of [...x.upd.map(u=>u[0]),...x.add]){const r=rec(it);if(r&&okUrl(r.url)&&!it.url&&tkUrl(it)!==r.url)it.url=r.url}
 return x;
}
// Items with a ticket key that the last pull didn't return: deleted, moved or outside the scope now. Reported, never removed.
function syncGone(P,st){const ks=new Set(st.records.map(r=>r.key.toLowerCase()));return P.items.filter(i=>(i.type==='task'||i.type==='feat'||i.type==='obj')&&String(i.key||'').trim()&&!ks.has(i.key.trim().toLowerCase()))}
const syncSeenKey=()=>'planner.syncseen.'+cur.id;
function syncRun(st,manual){
 syncSt=st;if(!st.records){if(calOpen)renderDrawer();return}
 const before=JSON.stringify(S),T=JSON.parse(before);syncApply(T,st);
 const gone=syncGone(T,st),gs=gone.length?` ${gone.length} ${gone.length===1?'item\'s ticket was':'items\' tickets were'} not in the pull (${gone.slice(0,4).map(i=>i.key).join(', ')}${gone.length>4?'…':''}); ${gone.length===1?'it stays':'they stay'} in the plan.`:'';
 LS.set(syncSeenKey(),String(st.ts));
 if(JSON.stringify(T)===before){if(manual)toast(`Up to date with ${st.label}.${gs}`);if(calOpen)renderDrawer();return}
 const old=new Map(S.items.map(i=>[i.id,JSON.stringify(i)]));let x;
 mut(()=>{x=syncApply(S,st)});
 const upd=S.items.filter(i=>old.has(i.id)&&old.get(i.id)!==JSON.stringify(i)).length,add=x.add.filter(i=>i.key).length;
 toast(`From ${st.label}: ${add} added, ${upd} updated. Undo puts it back.${gs}`);
}
// Background: on opening a plan and every minute, take a newer cached pull. Not while someone is typing in a field,
// since applying re-renders.
const syncOn=()=>Store.mode==='server'&&cur&&S.sync&&S.sync.int&&INTG&&INTG.enabled;
async function syncCheck(){
 if(!INTG){await intLoad();if(calOpen)renderDrawer()}
 if(!syncOn()||conflicted||!S.sync.scope)return;
 const pid=cur.id;let st;try{st=await Store.api('GET',`api/plans/${encodeURIComponent(pid)}/sync`)}catch(e){return}
 if(!cur||cur.id!==pid)return;syncSt=st;
 const busy=document.activeElement&&document.activeElement.matches('input,textarea,select')&&!document.activeElement.closest('.ov');
 if(st.ts&&String(st.ts)!==LS.get(syncSeenKey())&&!busy)syncRun(st,false);else if(calOpen&&!busy)renderDrawer();
}
function syncOpen(){syncSt=null;syncCheck()}
setInterval(()=>{if(document.visibilityState!=='hidden')syncCheck()},60000);
async function syncNow(){
 await flush();const pid=cur.id;
 try{const st=await Store.api('POST',`api/plans/${encodeURIComponent(pid)}/sync`,{});if(cur.id!==pid)return;if(st.running){syncSt=st;toast('A sync of these issues is already running. Its result shows when it ends.');if(calOpen)renderDrawer();return}syncRun(st,true)}
 catch(err){if(err.body&&err.body.int&&err.status!==429){syncSt=err.body;if(calOpen)renderDrawer()}toast(err.status===429?err.message:'Sync failed: '+err.message)}
}
// What Send changes would write: for each keyed task the pull returned, its status (not Blocked, which Jira has no
// category for), owner and due date where they differ, and Blocks links for tasks that wait on it; plus keyless tasks to create.
const SYST={todo:'Not started',doing:'In progress',done:'Done'};
function syncPending(st,canCreate){
 const by=new Map(st.records.map(r=>[r.key.toLowerCase(),r])),ch=[],make=[],say=[];
 for(const it of S.items){if(it.type!=='task')continue;const k=String(it.key||'').trim();
  if(!k){if(canCreate){make.push({item_id:it.id});say.push(`New issue: ${it.name||'Untitled'}`)}continue}
  const r=by.get(k.toLowerCase());if(!r)continue;const c={item_id:it.id,key:r.key},w=[];
  if(SYST[it.status]&&it.status!==r.status_category){c.status=it.status;w.push('status '+SYST[it.status])}
  if((it.owner||'')!==(r.assignee||'')){c.assignee=it.owner;w.push('assignee '+(it.owner||'none'))}
  if((it.due||'')!==(r.due||'')){c.due=it.due;w.push('due '+(it.due||'none'))}
  const has=new Set((r.blocks||[]).map(b=>b.toLowerCase())),bl=S.items.filter(t=>t.type==='task'&&String(t.key||'').trim()&&t.deps.some(l=>l.id===it.id)).map(t=>t.key.trim()).filter(b=>!has.has(b.toLowerCase()));
  if(bl.length){c.blocks=bl;w.push('blocks '+bl.join(', '))}
  if(w.length){ch.push(c);say.push(`${r.key}: ${w.join('; ')}`)}}
 return {changes:ch,create:make,say};
}
let syncOut=null;
function syncPushOpen(){
 const st=syncSt;if(!st||!st.records){toast('Sync first, so there is something to compare with.');return}
 // The settings may have changed since this pull was fetched, so ask the loaded integration list.
 const p=INTG&&INTG.items.find(x=>x.kind===st.int);
 if(!p||!p.can_write){toast(`${st.label} is read only. An admin can allow writing in Settings > Integrations.`);return}
 syncOut=syncPending(st,p.can_create);
 if(!syncOut.say.length){toast(`Nothing to send: ${st.label} already matches this plan.`);return}
 $('#sydh').textContent='Send changes to '+st.label;
 $('#syd-say').textContent=`${syncOut.say.length} ${syncOut.say.length===1?'change goes':'changes go'} to ${st.label}, as you. Each one is added to History.`;
 $('#syd-l').innerHTML=syncOut.say.map(s=>`<li>${esc(s)}</li>`).join('');
 dlgOpen($('#syd'),$('#syd-go'));
}
$('#syd-x').onclick=()=>dlgClose($('#syd'));
$('#syd-go').onclick=async()=>{
 dlgClose($('#syd'));await flush();const pid=cur.id,o=syncOut;
 try{const r=await Store.api('POST',`api/plans/${encodeURIComponent(pid)}/push`,{changes:o.changes,create:o.create});
  if(cur.id===pid&&r.created.length)mut(()=>{for(const c of r.created){const it=S.items.find(i=>i.id===c.item_id);if(it){it.key=c.key;if(!it.url&&okUrl(c.url)&&tkUrl(it)!==c.url)it.url=c.url}}});
  const bad=r.results.filter(x=>!x.ok);
  // Pull again so the plan compares against what Jira now holds; the send summary is the toast that stays.
  await syncNow();if(histOpen)loadHist();
  toast(`Sent ${r.sent} ${r.sent===1?'change':'changes'} to ${syncSt?syncSt.label:'the tracker'}.${bad.length?` ${bad.length} failed: ${bad.slice(0,2).map(x=>`${x.key||'new issue'} ${x.field}: ${x.error}`).join('; ')}`:''}`);
 }catch(err){toast('Could not send: '+err.message)}
};
// Plan settings > Live sync.
function syncSet(){
 const h='<h3>Live sync</h3>';
 if(Store.mode!=='server')return h+'<p class="hint">Following Jira issues needs the Relyk Chains server. This page is open from disk, so the plan stays as it is.</p>';
 if(!INTG)return h+'<p class="hint">Loading…</p>';
 if(!INTG.enabled)return h+'<p class="hint">Integrations are off on this server. <button class="lnk inl" data-appset>Settings</button> &gt; <i>Integrations</i> says how to turn them on.</p>';
 const ln=S.sync||{},on=INTG.items.filter(p=>p.enabled||p.kind===ln.int),p=INTG.items.find(x=>x.kind===ln.int),st=syncSt&&syncSt.int===ln.int&&syncSt.scope===ln.scope?syncSt:null;
 let s=h+`<label class="field">Follow issues from<select id="c-sync" data-sf="int"><option value="">Nothing: not linked</option>${on.map(p=>`<option value="${esc(p.kind)}"${p.kind===ln.int?' selected':''}>${esc(p.label)}${p.enabled?'':' (turned off)'}</option>`).join('')}</select></label>`;
 if(!on.length)return s+'<p class="hint">No integration is turned on yet. Set one up in <button class="lnk inl" data-appset>Settings</button> &gt; <i>Integrations</i>.</p>';
 if(!p)return s+'<p class="hint">Linking keeps this plan in step with the tracker: new issues are added, changed ones updated. Nothing in the plan is deleted.</p>';
 if(!p.allow)s+=`<p class="hint"><span class="ferr">No projects are allowed for ${esc(p.label)} yet, so nothing syncs.</span> An admin picks them in <button class="lnk inl" data-appset>Settings</button> &gt; <i>Integrations</i>.</p>`;
 else s+=`<p class="hint">Only issues in ${esc(p.allow)}: the server adds that limit to what you type.</p>`;
 s+=`<label class="field">Which issues<input id="c-scope" data-sf="scope" value="${esc(ln.scope)}" placeholder="${esc(p.scope_hint)}" autocomplete="off"></label>`;
 const when=st&&st.ts?`Last pulled ${esc(ago(st.ts))}, ${st.records.length} ${st.records.length===1?'issue':'issues'}.`:'Not pulled yet.';
 s+=`<p class="hint">${intChip(p)} ${when}${st&&st.error?` <span class="ferr">${esc(st.error)}</span>`:''}</p>`;
 if(st&&st.records){const g=syncGone(S,st);if(g.length)s+=`<p class="hint">${g.length} ${g.length===1?'item has a ticket':'items have tickets'} the last pull didn't return: ${esc(g.slice(0,6).map(i=>i.key).join(', '))}${g.length>6?'…':''}. They stay in the plan; delete them yourself if they are gone for good.</p>`}
 s+=`<div class="btns"><button class="btn" data-sa="now"${ln.scope?'':' disabled'}>${icn('download')}Sync now</button><button class="btn" data-sa="push"${p.can_write?'':' disabled'} title="${p.can_write?'':'Read only: an admin can allow writing in Settings'}">${icn('upload')}Send changes</button></div>
 <p class="hint">${esc(p.label)} decides names, status, assignee and dates (and adds Blocks links); the plan keeps its steps, link types and lag, notes, pins and where items sit. ${p.can_write?'<i>Send changes</i> writes this plan\'s status, assignee, due dates and Blocks links back.':'Read only: nothing is written back.'}</p>`;
 return s;
}
dr.addEventListener('change',e=>{
 const t=e.target,f=t.dataset.sf;if(!f)return;
 if(f==='int'){const v=t.value;mut(()=>{S.sync=v?{int:v,scope:S.sync&&S.sync.scope||''}:null});if(v)setTimeout(()=>$('#c-scope')?.focus());syncSt=null}
 else if(f==='scope'){const v=t.value.trim();if(S.sync&&v!==S.sync.scope){syncSt=null;mut(()=>{S.sync.scope=v})}}
 // The server reads the link from the saved plan, so save it first.
 if(syncOn())flush().then(syncCheck);
});
dr.addEventListener('click',e=>{const a=e.target.closest('[data-sa]');if(!a||a.disabled)return;if(a.dataset.sa==='now')syncNow();else syncPushOpen()});
