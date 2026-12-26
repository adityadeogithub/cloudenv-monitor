// Only the authenticated dashboard can configure or inspect this instance.
let azureState=null, azureTimer, azureRequest=0;
const azureFeeds={inventory:'Resource inventory',activity:'Activity Log',monitor:'Azure Monitor',defender:'Defender for Cloud',
  assignments:'Role assignments',roles:'Custom roles',storage:'Storage accounts',vaults:'Key Vault',ai:'Azure AI services',ml:'Machine Learning'};
function secureDashboard(){
  return location.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(location.hostname);
}
function resetAzure(){
  clearTimeout(azureTimer);
  azureState=null;
  azureRequest++;
}
function azureSummary(){
  const subs=azureState?.subscriptions||[];
  const checks=subs.flatMap(s=>Object.values(s.checks));
  const issues=checks.filter(c=>c.status==='failed'||c.stale).length;
  const scanning=checks.some(c=>c.status==='pending');
  const count=subs.reduce((n,s)=>n+(s.checks.inventory?.total||0),0);
  const label=azureState?.error?'Check connection':issues?'Partial coverage':scanning||!subs.length?'Checking access':'Monitoring';
  return {subs,issues,count,label,scanning};
}
function azQuantity(n,noun){return n.toLocaleString()+' '+noun+(n===1?'':'s')}
function azIssueCount(n){return azQuantity(n,'check')+(n===1?' needs':' need')+' attention'}
function azureBanner(){
  const {subs,issues,count,label}=azureSummary();
  const active=azureState?.connected;
  const issue=azureState?.error||issues;
  const title=active?'Microsoft Azure':azureState?.error?'Azure worker unavailable':'Monitor your Azure environment';
  const description=active?azureState.error||azQuantity(subs.length,'subscription')+' · '+azQuantity(count,'resource')+' in inventory'+(issues?' · '+azIssueCount(issues):''):
    azureState?.error||'Connect an app registration to check roles, resource settings and security alerts.';
  return `<section class="az-banner" id="azure-banner">
    <span class="az-logo">${logo('Azure')}</span>
    <div class="az-copy"><b>${title}</b>${active?`<span class="az-chip ${issue?'warn':''}">${label}</span>`:''}<small>${esc(description)}</small></div>
    <button class="btn" data-az="${active?'manage':issue?'retry':'connect'}">${icon(active?'settings-2':issue?'refresh-cw':'plug',16)}${active?'Manage Azure':issue?'Retry':'Connect Azure'}</button>
  </section>`;
}
function paintAzure(){
  const banner=byId('azure-banner');
  if(banner&&session)banner.outerHTML=azureBanner();
}
async function azureApi(method,body){
  const response=await fetch('/api/azure',{method,cache:'no-store',redirect:'error',
    signal:AbortSignal.any([session.signal,AbortSignal.timeout(65000)]),
    credentials:'same-origin',headers:{'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined});
  if(response.status===401){leaveDashboard();throw Error('Session expired')}
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Check the Azure worker and try again.');
  return data;
}
async function refreshAzure(){
  if(!session)return;
  const current=++azureRequest;
  clearTimeout(azureTimer);
  try{
    const data=await azureApi('GET');
    if(current!==azureRequest)return;
    azureState=data;
  }catch{
    if(current!==azureRequest)return;
    azureState={error:'Check the Azure worker in Docker Compose.'};
  }
  paintAzure();
  if(dialog.open && byId('az-report') && azureState.connected){
    const details=[...dialog.querySelectorAll('details[open]')].map(d=>d.dataset.sub);
    const body=dialog.querySelector('.modal-body'), scroll=body.scrollTop;
    byId('az-report').innerHTML=azureReport(details);
    body.scrollTop=scroll;
  }
  azureTimer=setTimeout(refreshAzure,azureSummary().scanning?4000:30000);
}
function azureForm(){
  if(!secureDashboard())return toast('Use HTTPS or localhost to connect Azure.');
  const rotate=azureState?.connected;
  modal(rotate?'Update Azure credentials':'Connect Azure',`
    <div class="az-info">${logo('Azure')}<p>Give the enterprise app <b>Reader</b> access to the management group or subscriptions you want to monitor. Strata discovers them automatically.</p></div>
    <form id="azure-form" autocomplete="off">
      <label class="field">Tenant ID<input id="az-tenant" required maxlength="36" spellcheck="false" placeholder="Directory (tenant) ID" value="${esc(azureState?.tenant||'')}" ${azureState?.tenant?'readonly':''}></label>
      <label class="field">Client ID<input id="az-client" required maxlength="36" spellcheck="false" placeholder="Application (client) ID" value="${esc(azureState?.client||'')}"></label>
      <label class="field">Client secret<input id="az-secret" type="password" required maxlength="4096" autocomplete="new-password" placeholder="Paste the secret value"></label>
      <p class="hint">Use the value from App registrations → Certificates &amp; secrets. The secret ID won’t work.</p>
      <div class="private">${icon('lock-keyhole',16)}<span>Encrypted on this server. This deployment is dedicated to one Azure tenant.</span></div>
      <div class="login-error" id="az-error" role="alert"></div>
    </form>`,cancelButton+`<button class="btn primary" id="az-save" form="azure-form" type="submit">${rotate?'Verify &amp; update':'Verify &amp; connect'} ${icon('arrow-right',16)}</button>`,'azure-dialog');
  byId(rotate?'az-secret':azureState?.tenant?'az-client':'az-tenant').focus();
  byId('azure-form').onsubmit=e=>{
    e.preventDefault();
    const body={tenant:byId('az-tenant').value.trim(),client:byId('az-client').value.trim(),secret:byId('az-secret').value};
    byId('az-secret').value='';
    changeAzure('POST',body);
  };
}
function azureReport(open){
  const {subs,count,issues,scanning}=azureSummary();
  const issue=azureState.error||(issues?azIssueCount(issues)+'. Review the subscription details below.':'');
  return `<div class="az-info">${logo('Azure')}<div><b>${azQuantity(subs.length,'subscription')} · ${azQuantity(count,'resource')}</b>
    <p>${scanning?'Checking read permissions and collecting the first results…':azureState.discovered?'Last discovery · '+moment(azureState.discovered):'Discovering subscriptions…'}</p></div></div>
    ${issue?`<p class="az-warning" role="alert">${esc(issue)}</p>`:''}
    <div class="facts"><div><span>Tenant ID</span><b>${esc(azureState.tenant)}</b></div><div><span>Client ID</span><b>${esc(azureState.client)}</b></div></div>
    ${subs.map(({id,checks},i)=>`<details class="az-sub" data-sub="${esc(id)}" ${(open?open.includes(id):!i)?'open':''}>
      <summary>${esc(id)}</summary>
      ${Object.entries(checks).map(([k,c])=>`<div class="az-line"><b>${esc(azureFeeds[k]||k)}</b>
        <span class="${c.stale||c.error?'az-failed':''}">${c.stale?'Stale · ':''}${c.error?esc(c.error)+(c.error==='Azure HTTP 403'?' · Check read access':''):c.status==='pending'?'Checking…':(c.total??c.read)+' read · '+moment(c.at)}</span></div>`).join('')}
      ${Object.entries(checks.inventory?.byType||{}).map(([type,n])=>`<div class="az-type"><span>${esc(type)}</span><b>${n}</b></div>`).join('')}
    </details>`).join('')}
    <p class="hint">Inventory includes visible resources. Security checks cover selected settings and enabled alert sources. See the alert inbox for findings.</p>`;
}
function azureManage(){
  modal('Azure monitoring','<div id="az-report">'+azureReport()+'</div>',
    '<button class="text-button az-remove" data-az="remove">Disconnect Azure</button><button class="btn" data-az="connect">Update credentials</button>'+doneButton,'azure-dialog az-wide');
}
async function changeAzure(method,body){
  clearTimeout(azureTimer);
  const current=++azureRequest;
  const action=byId('az-save'),error=byId('az-error');
  const original=action.innerHTML;
  action.disabled=true;
  action.textContent=body?'Verifying…':'Disconnecting…';
  error.textContent='';
  try{
    const data=await azureApi(method,body);
    if(current!==azureRequest)return;
    azureState=data;
    if(dialog.open && action.isConnected) dialog.close();
    paintAzure();
    toast(data.connected?'Azure connected · Monitoring started':'Azure disconnected');
  }catch(err){
    if(current!==azureRequest)return;
    error.textContent=err.message;
    action.disabled=false;
    action.innerHTML=original;
    if(!action.isConnected)toast('Connection update failed. Check Azure settings.');
  }finally{
    if(current===azureRequest)azureTimer=setTimeout(refreshAzure,2500);
  }
}
document.addEventListener('click',e=>{
  const action=e.target.closest('[data-az]')?.dataset.az;
  if(!session||!action)return;
  if(action==='retry')refreshAzure();
  if(action==='connect')azureForm();
  if(action==='manage'&&azureState?.connected){azureManage();refreshAzure()}
  if(action==='remove')modal('Disconnect Azure?',`<p>Strata will stop polling and erase the saved app credentials. Existing alerts and the tenant binding will remain. Revoke the secret in Entra if you no longer need it.</p><div class="login-error" id="az-error" role="alert"></div>`,
    cancelButton+'<button class="btn primary" id="az-save" data-az="confirm">Disconnect Azure</button>');
  if(action==='confirm')changeAzure('DELETE');
});
