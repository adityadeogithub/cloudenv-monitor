// Cloud console. The standalone configuration reviewer has a separate entry point.
const sections={
  overview:['Overview','layout-dashboard'],alerts:['Alerts','inbox'],ai:['AI security','bot'],
  coverage:['Coverage','scan-line'],history:['Check history','history'],rules:['Rule library','book-open']
};
const titles={overview:'Security overview',ai:'AI security',coverage:'Monitoring coverage',history:'Check history',rules:'Cloud rule library'};
const policyFeeds=['assignments','roles','storage','vaults','ai','ml'];
const aiFeeds=['ai','ml'];
const initialFilter={page:1,priority:'',q:'',subscription:'',mode:'risk'};
const filters={...initialFilter};
let view='overview',posture=null,pageSize=10,noticeTimer,syncTimer,displayed=[];
const fmt=n=>n.toLocaleString();
const subLabel=id=>azureState?.subscriptions?.find(s=>s.id===id)?.name||id;
const aiMode=()=>view==='ai';
const relevant=feed=>!aiMode()||aiFeeds.includes(feed);
const inScope=id=>!filters.subscription||filters.subscription===id;
function schedulePosture(){
  if(syncTimer)return;
  syncTimer=setTimeout(()=>{
    syncTimer=null;
    if(session&&!byId('az-save'))refreshAzure();
  },1500);
}
function streamIndicator(){
  return `<span class="stream-state ${liveStatus==='Connected'?'on':''}" title="Connection to the Strata alert stream"><i></i>${liveStatus==='Connected'?'Stream connected':liveStatus}</span>`;
}
function render(){
  document.title='Strata · '+(titles[view]||'Cloud alerts');
  header.innerHTML=`<div class="rail">
    <button class="wordmark" data-action="navigate" data-val="overview" aria-label="Strata home">${mark}Strata</button>
    <nav aria-label="Main navigation">${Object.entries(sections).map(([id,[label,ic]])=>
      `${id==='overview'?'<span class="nav-label">Monitoring</span>':id==='coverage'?'<span class="nav-label">Assurance</span>':''}
       <button class="nav-item ${id===view?'current':''}" ${id===view?'aria-current="page"':''} data-action="navigate" data-val="${id}">${icon(ic,18)}${label}</button>`).join('')}</nav>
    <div class="tools">${alertTools()}${signOutTool()}</div>
  </div>`;
  main.className='container';
  main.innerHTML=view==='alerts'?alertPage():monitorPage();
  updateBadge();
}
function navigate(target){
  view=target;
  Object.assign(filters,initialFilter);
  render();
  window.scrollTo(0,0);
  if(view!=='alerts'&&(!posture||Date.now()-posture.at>15000))refreshAzure();
}
function paintMonitor(){
  if(view==='alerts')return;
  const current=document.activeElement;
  const focused=current?.id==='risk-search';
  const caret=focused?[current.selectionStart,current.selectionEnd]:null;
  if(main.contains(current)&&current.tagName==='SELECT')return;
  main.innerHTML=monitorPage();
  if(caret&&byId('risk-search')){
    byId('risk-search').focus({preventScroll:true});
    byId('risk-search').setSelectionRange(...caret);
  }
}
function connectButton(){
  const linked=azureState?.connected;
  const retry=azureState?.error&&!linked;
  return `<button class="btn primary" data-az="${linked?'manage':retry?'retry':'connect'}">${icon(linked?'settings-2':retry?'refresh-cw':'plug',16)}${linked?'Manage Azure':retry?'Retry connection':'Connect Azure'}</button>`;
}
function selectFilter(key,label,options){
  return `<select data-monitor="${key}" aria-label="${label}"><option value="">${label}</option>
    ${options.map(([k,v])=>`<option value="${esc(k)}" ${filters[key]===k?'selected':''}>${esc(v)}</option>`).join('')}</select>`;
}
function subscriptionSelect(){
  const subs=azureState.subscriptions||[];
  return subs.length>1?selectFilter('subscription','All subscriptions',subs.map(s=>[s.id,s.name?s.name+' · '+s.id.slice(0,8):s.id])):'';
}
function dataForScope(){
  const batches=posture.batches.filter(b=>b.current&&relevant(b.feed)&&inScope(b.subscription));
  const refs=new Map(batches.map(b=>[b.run,b]));
  const rows=posture.issues.filter(r=>refs.has(r.run)).map(r=>({...r,...refs.get(r.run),policy:rules[r.rule]}));
  const sum=k=>batches.reduce((n,b)=>n+b[k],0);
  const passed=sum('passed'),failed=sum('failed'),unknown=sum('unknown'),urgent=sum('urgent'),evaluated=passed+failed;
  const subs=azureState.subscriptions.filter(s=>inScope(s.id));
  const inventory=subs.filter(s=>s.checks.inventory.status==='ok'&&!s.checks.inventory.stale);
  const resources=inventory.reduce((n,s)=>n+s.checks.inventory.total,0);
  const expected=subs.length*(aiMode()?aiFeeds:policyFeeds).length;
  const errors=subs.flatMap(s=>Object.entries(s.checks)).filter(([k,c])=>relevant(k)&&(c.stale||c.status==='failed')).length;
  return {batches,rows,passed,failed,unknown,urgent,evaluated,subs,resources,inventory,expected,errors,
    rate:evaluated?100*passed/evaluated:null,records:sum('records')};
}
function emptyMonitor(title,note,symbol='cloud'){
  return `<section class="card empty monitor-empty">${icon(symbol,32)}<h3>${esc(title)}</h3><p>${esc(note)}</p></section>`;
}
function signalStrip(){
  return `<section class="signal-strip card" aria-label="Open cloud alerts">
    ${['azure','aws','gcp'].map(id=>{
      const item=posture.signals.find(s=>s.provider===id);
      const feed=liveData?.feeds.filter(f=>f.provider===id).sort((a,b)=>b.received-a.received)[0];
      const description=id==='azure'&&azureState.connected?'Direct monitoring':feed?'Last delivery · '+moment(feed.received):'Awaiting forwarded data';
      return `<button data-monitor-source="${id}">${logo(sources[id])}<span><b>${sources[id]}</b><small>${description}</small></span>
        <strong>${item?fmt(item.open):'0'} open</strong>${icon('chevron-right',15)}</button>`;
    }).join('')}</section>`;
}
function monitorPage(){
  const subtitle=`${streamIndicator()}<span>·</span><span>${posture?'Updated '+moment(posture.at):'Checking sources'}</span>`;
  const actions=`${posture&&view!=='rules'?`<button class="btn" data-monitor-click="report">${icon('download',16)}Export report</button>`:''}${connectButton()}`;
  const top=heading(titles[view],subtitle,actions);
  if(!posture)return top+emptyMonitor(azureState?.error?'Monitoring status unavailable':'Loading monitoring data',azureState?.error||'Retrieving the latest completed checks.','refresh-cw');
  if(filters.subscription&&!azureState.subscriptions.some(s=>s.id===filters.subscription))Object.assign(filters,initialFilter);
  if(view==='rules')return top+rulePage();
  if(view==='history')return top+historyPage();
  if(view==='coverage')return top+coveragePage();
  const signals=aiMode()?'':signalStrip();
  if(!azureState.connected){
    return top+`<section class="card monitor-intro"><div class="intro-art">${icon('shield-check',68)}</div>
      <div><h2>${azureState.error?'Azure monitoring unavailable':'Connect Azure to start automatic checks'}</h2>
      <p>${esc(azureState.error||'Use a read-only Azure application to monitor access, storage, key vaults, Azure AI and machine learning. Scores appear after Strata receives evidence.')}</p>
      <button class="text-button" data-live="setup">View provider setup ${icon('arrow-right',15)}</button></div></section>`+
      signals+`<p class="feed-note">AWS and Google Cloud use forwarded alerts and configuration snapshots. View these in Alerts.</p>`;
  }
  const d=dataForScope();
  const note=azureState.error|| (d.errors?azIssueCount(d.errors)+'. Results exclude failed or stale collections.':
    d.batches.length<d.expected?'Checks in progress. Only completed collections count towards results.':'');
  return top+`<section class="scope-line">${logo('Azure')}<b>${aiMode()?'Azure AI & Machine Learning':'Microsoft Azure'}</b>
    <span>${azQuantity(d.subs.length,'subscription')}${!aiMode()&&d.inventory.length?' · '+azQuantity(d.resources,'resource')+' in inventory':''}</span>
    ${subscriptionSelect()}</section>`+
    (note?`<button class="coverage monitoring-gap" data-action="navigate" data-val="coverage">${icon('triangle-alert',16)}<span>${esc(note)}</span>View coverage ${icon('chevron-right',15)}</button>`:'')+
    metrics(d)+signals+findingsPanel(d);
}
function metrics(d){
  const has=d.evaluated>0;
  const label=!has?'—':d.failed&&d.rate>99?'&gt;99%':d.passed&&d.rate<1?'&lt;1%':Math.round(d.rate)+'%';
  const summary=has?fmt(d.passed)+' of '+azQuantity(d.evaluated,'check')+' passed':'No evaluated checks';
  return `<section class="monitor-summary">
    <div class="card pass-card">
      <div class="rate-ring" style="--rate:${d.rate||0}%"><b>${label}</b></div>
      <div><h2>Check pass rate</h2><span>${summary}</span><small>Missing evidence excluded</small></div>
    </div>
    <button class="card monitor-stat" data-monitor-click="risk">
      <span>${icon('shield-alert',18)}Findings</span><b>${has?fmt(d.failed):'—'}</b><small>${has?fmt(d.urgent)+' high or critical':'Awaiting evidence'}</small>
    </button>
    <button class="card monitor-stat" data-monitor-click="gap">
      <span>${icon('circle-help',18)}Missing evidence</span><b>${d.batches.length?fmt(d.unknown):'—'}</b><small>Unverified settings</small>
    </button>
    <button class="card monitor-stat" data-action="navigate" data-val="coverage">
      <span>${icon('scan-line',18)}Collection status</span><b>${d.expected?d.batches.length+'<em> / '+d.expected+'</em>':'—'}</b><small>Current policy feeds</small>
    </button>
  </section>`;
}
function tablePanel(title,columns,list,row,options='',empty='No matching records',noun='records'){
  const pages=Math.max(1,Math.ceil(list.length/pageSize));
  filters.page=Math.min(filters.page,pages);
  const start=(filters.page-1)*pageSize;
  displayed=list.slice(start,start+pageSize);
  return `<section class="card panel monitor-table" id="results">
    <div class="table-top"><h2>${title} <span class="count" id="count">${list.length}</span></h2>${options}</div>
    ${list.length?`<div class="scroll"><table><thead><tr>${columns.map(c=>`<th>${c}</th>`).join('')}</tr></thead>
    <tbody>${displayed.map(row).join('')}</tbody></table></div>
    ${pagination(start,list.length,pages,noun)}`:`<div class="empty">${icon('inbox',28)}<p>${esc(empty)}</p>
      ${filters.q||filters.priority?'<button class="btn" data-monitor-click="reset">Clear filters</button>':''}</div>`}
  </section>`;
}
function finder(priority=true){
  return `<div class="toolbar"><label class="search">${icon('search',16)}<input id="risk-search" type="search" maxlength="128" aria-label="Search checks" placeholder="Search checks" value="${esc(filters.q)}"></label>
    ${priority?selectFilter('priority','All priorities',levels.map(p=>[p,p])):''}</div>`;
}
function matchesCheck(r,text){
  return (!filters.priority||r?.severity===filters.priority)&&[r?.id,r?.title,r?.scope,r?.provider,text].join(' ').toLowerCase().includes(filters.q.toLowerCase().trim());
}
function findingsPanel(d){
  const gaps=filters.mode==='gap';
  const records=d.rows.filter(r=>(r.priority===4)===gaps&&matchesCheck(r.policy,[r.resource,r.target,r.subscription,subLabel(r.subscription),r.rule].join(' ')));
  const empty=filters.priority||filters.q?'No checks match these filters.':!d.batches.length?'Waiting for successful collections.':
    !d.records?'No matching resources returned for these policy checks.':gaps?'No missing evidence reported for these checks.':
    !d.evaluated?'No checks could be evaluated. Review missing evidence.':'No findings in the evaluated settings.';
  return `<div class="results-info">
    <div class="live-filters">${[['risk','Findings'],['gap','Missing evidence']].map(([k,v])=>`<button data-monitor-click="${k}" aria-pressed="${filters.mode===k}">${v}</button>`).join('')}</div>
    <span>${azQuantity(d.records,'configuration record')} checked · Inventory includes other resource types</span></div>`+
    (posture.truncated?`<p class="coverage">Only the first ${fmt(posture.cap)} issues by priority across all subscriptions are listed and exported. Counts include every current check.</p>`:'')+
    tablePanel(gaps?'Evidence gaps':'Configuration findings',['Priority','Check & resource','Subscription','Checked',''],records,(r,i)=>
      `<tr data-action="inspect" data-val="${i}"><td>${gaps?'<span class="gap-label">Unknown</span>':pill(levels[r.priority])}</td>
      <td><button class="row-name">${gaps?'Unverified rule · ':''}${esc(r.policy?.title||'Incomplete configuration')}</button><small>${esc(r.rule)} · ${esc(r.target||r.resource)}</small></td>
      <td title="${esc(r.subscription)}"><span class="crop">${esc(subLabel(r.subscription))}</span></td>
      <td>${moment(r.at)}</td><td>${icon('chevron-right',16)}</td></tr>`,finder(!gaps),empty,gaps?'gaps':'findings');
}
function coverageRows(){
  return azureState.subscriptions.flatMap(s=>Object.entries(s.checks).map(([feed,c])=>{
    const status=azureState.error?'Unverified':c.stale?'Stale':c.status==='failed'?'Failed':c.status==='pending'?'Pending':'Current';
    return {...c,feed,subscription:s.id,label:status};
  })).sort((a,b)=>Number(a.label==='Current')-Number(b.label==='Current'));
}
function coveragePage(){
  const rows=coverageRows().filter(r=>inScope(r.subscription)&&(filters.mode!=='problems'||r.label!=='Current'));
  const options=`<div class="toolbar">${subscriptionSelect()}<button class="btn filter" aria-pressed="${filters.mode==='problems'}" data-monitor-click="problems">${filters.mode==='problems'?'Show all feeds':'Needs attention'}</button></div>`;
  return signalStrip()+`<p class="monitor-note">${esc(azureState.error||'Check read access and collection times by subscription. Inventory counts visible resources. Only supported settings contribute to the pass rate. AWS and Google Cloud show delivery history only.')}</p>`+
    tablePanel('Azure feeds',['Status','Source','Subscription','Last attempt',''],rows,(r,i)=>
      `<tr data-action="inspect" data-val="${i}"><td><span class="health ${r.label==='Current'?'good':''}">${r.label}</span></td>
      <td><button class="row-name">${esc(azureFeeds[r.feed])}</button><small>${esc(r.error|| (r.read!=null?fmt(r.read)+' records read':'Awaiting collection'))}</small></td>
      <td><span class="crop">${esc(subLabel(r.subscription))}</span></td><td>${r.at?moment(r.at):'—'}</td><td>${icon('chevron-right',16)}</td></tr>`,options,
      azureState.connected?'No matching feeds.':'Connect Azure to see subscription coverage.','feeds');
}
function historyPage(){
  const rows=posture.history.filter(r=>inScope(r.subscription));
  return `<p class="monitor-note">Showing up to 200 recent Azure policy collections within the alert retention period. Each row covers a single feed and subscription. Failed attempts appear in Coverage.</p>`+
    tablePanel('Completed checks',['Collected','Source','Subscription','Results',''],rows,(r,i)=>
      `<tr data-action="inspect" data-val="${i}"><td>${moment(r.at)}</td><td><button class="row-name">${esc(azureFeeds[r.feed])}</button><small>${fmt(r.records)} records</small></td>
      <td><span class="crop">${esc(subLabel(r.subscription))}</span></td><td>${fmt(r.failed)} flagged<small>${fmt(r.passed)} passed · ${fmt(r.unknown)} unknown</small></td><td>${icon('chevron-right',16)}</td></tr>`,
      subscriptionSelect(),'Completed checks will appear here automatically.','collections');
}
function rulePage(){
  const list=Object.values(rules).filter(r=>matchesCheck(r,r.group));
  return `<p class="monitor-note">These rules describe supported cloud configuration checks. Azure uses selected read-only feeds. AWS and Google Cloud rules require forwarded configurations. A listed rule does not prove it ran.</p>`+
    tablePanel('Cloud controls',['Priority','Rule','Provider','Applies to',''],list,(r,i)=>
      `<tr data-action="inspect" data-val="${i}"><td>${pill(r.severity)}</td><td><button class="row-name">${esc(r.title)}</button><small>${esc(r.id)}</small></td>
      <td>${environment(r.provider)}</td><td>${esc(r.scope)}</td><td>${icon('chevron-right',16)}</td></tr>`,finder(),'No rules match these filters.','rules');
}
function inspect(r){
  if(!r)return;
  const facts=rows=>`<div class="facts">${rows.map(([k,v])=>`<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>`;
  if(view==='coverage'||view==='history'){
    const coverage=view==='coverage';
    const advice=r.error==='Azure HTTP 403'?'Check that the enterprise application has the required read access for this subscription.':
      r.label==='Stale'||r.label==='Failed'?'Review worker health, credentials, service availability and read permissions.':
      'Use Manage Azure to review the selected subscription and inventory.';
    return modal(coverage?'Feed details':'Collection details',
      `<h3 class="detail-title">${esc(azureFeeds[r.feed])}</h3>`+
      facts([['Subscription',subLabel(r.subscription)],['Subscription ID',r.subscription],['Time',r.at?timeLabel(r.at):'Pending'],
        ...(coverage?[['State',r.label],['Source records',r.read??'—'],['Source error',r.error||'None reported']]:
          [['Configuration records',r.records],['Passed',r.passed],['Flagged',r.failed],['High or critical',r.urgent],['Unverified',r.unknown]])])+
      (coverage?`<div class="advice"><p>${advice}</p></div>`:''),doneButton,'drawer');
  }
  const policy=view==='rules'?r:r.policy;
  const gap=r.priority===4;
  modal(view==='rules'?'Rule details':gap?'Missing evidence':'Finding details',`
    <div class="detail-tags">${gap?'<span class="gap-label">Unknown</span>':pill(policy.severity)}<span class="rule-ref">${esc(policy?.id||r.rule)}</span></div>
    <h3 class="detail-title">${esc(policy?.title||'Incomplete configuration')}</h3>
    ${view==='rules'?facts([['Provider',policy.provider],['Applies to',policy.scope]]):
      facts([['Subscription',subLabel(r.subscription)],['Subscription ID',r.subscription],['Configuration',r.resource],['Target',r.target],['Last checked',timeLabel(r.at)],['Evidence',r.evidence]])}
    <p class="intro">${gap?'This control could not be verified. The condition described by the rule may or may not apply.':esc(policy.explanation)}</p>
    <div class="advice"><h3>${icon('shield-check',16)}Recommended action</h3>
      <p>${gap?'Check the source configuration and read permissions. Verify the setting in Azure before drawing a conclusion.':esc(policy.fix)}</p></div>
    <p class="hint">Strata reads configuration. Review changes with the resource owner. The next successful collection will update this result.</p>`,doneButton,'drawer');
}
function exportReport(){
  const data=posture;
  if(!data)return;
  const d=dataForScope();
  const report={generatedAt:new Date(data.at).toISOString(),scope:aiMode()?'Azure AI and ML':'Azure configuration',
    subscription:filters.subscription||'All visible subscriptions',passRate:d.rate,passed:d.passed,failed:d.failed,unknown:d.unknown,
    currentFeeds:d.batches.length,expectedFeeds:d.expected,sourceError:azureState.error||null,truncated:data.truncated,
    limitations:'Only current completed checks count. Inventory is not assessment coverage. Alerts are historical signals. Review coverage before using this report.',
    collections:d.batches,issues:d.rows.map(r=>({rule:r.rule,status:r.priority===4?'Unknown':'Flagged',priority:levels[r.priority]||null,
      check:r.policy?.title,subscription:r.subscription,resource:r.resource,target:r.target,evidence:r.evidence,
      action:r.priority===4?'Verify the missing setting with the resource owner.':r.policy?.fix,checkedAt:new Date(r.at).toISOString()})),
    coverage:coverageRows().filter(r=>inScope(r.subscription)&&relevant(r.feed)),
    recentCollections:data.history.filter(r=>inScope(r.subscription)&&relevant(r.feed)),openAlertsByProviderAllScopes:data.signals};
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;a.download='strata-cloud-'+new Date().toISOString().slice(0,10)+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function updateTable(page=1,scroll=false){
  filters.page=page;
  paintMonitor();
  const result=byId('results');
  if(scroll&&result&&result.getBoundingClientRect().top<0)result.scrollIntoView({block:'start'});
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-action],[data-monitor-click],[data-monitor-source]');
  if(!b)return;
  const {action,val,monitorClick:cmd,monitorSource:source}=b.dataset;
  if(action==='navigate')return navigate(val);
  if(action==='page')return updateTable(Number(val),true);
  if(action==='close')return dialog.close();
  if(action==='inspect')return inspect(displayed[Number(val)]);
  if(source){
    navigate('alerts');
    changeInbox({...defaultInbox,provider:source});
    return;
  }
  if(cmd==='report')return exportReport();
  if(cmd==='problems')filters.mode=filters.mode==='problems'?'risk':'problems';
  if(cmd==='gap'||cmd==='risk')filters.mode=cmd;
  filters.priority='';filters.q='';
  updateTable();
  if(b.classList.contains('monitor-stat'))byId('results')?.scrollIntoView({block:'start'});
});
document.addEventListener('input',e=>{
  if(e.target.id==='risk-search'){filters.q=e.target.value;updateTable()}
});
document.addEventListener('change',e=>{
  const {monitor,size}=e.target.dataset;
  if(size==='scan'||monitor){
    if(size==='scan')pageSize=Number(e.target.value);
    else filters[monitor]=e.target.value;
    e.target.blur();
    updateTable(1,size==='scan');
  }
});
dialog.addEventListener('click',e=>{
  if(e.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
});
dialog.addEventListener('close',()=>{if(!dialog.open)dialog.innerHTML=''});
