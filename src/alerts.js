// The browser sends the HttpOnly session cookie on same-origin requests.
let session,liveData,liveStatus='Disconnected',notifications=false;
const defaultInbox={state:'open',provider:'',priority:'',q:'',sort:'newest',page:1,until:0};
const inbox={...defaultInbox,limit:10};
let loading=false,again=false,searchDelay,scrollToInbox=false;
const sources={aws:'AWS',azure:'Azure',gcp:'Google Cloud',test:'Test'};
const channel=label=>label==='test'?`<span class="provider">${icon('flask-conical',18)} Simulation</span>`:environment(sources[label]);
const moment=t=>new Date(t).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});
function alertTools(){
  return `<button class="rail-link" data-live="setup" title="Setup guide" aria-label="Setup guide">${icon('circle-question-mark',18)}<span>Setup guide</span></button>`;
}
function signOutTool(){
  return `<button class="rail-link sign-out" title="Sign out" aria-label="Sign out" data-live="logout">${icon('circle-power',18)}<span>Sign out</span></button>`;
}
function updateBadge(){
  const btn=header.querySelector('[data-val="alerts"].nav-item');
  btn.querySelector('.alert-dot')?.remove();
  if(liveData?.totals.open)btn.insertAdjacentHTML('beforeend',`<span class="alert-dot">${liveData.totals.open.toLocaleString()}</span>`);
}
function trend(daily,index){
  const max=Math.max(...daily,1);
  const y=daily.map(n=>Math.round(36-31*n/max));
  let path='M4 '+y[0];
  for(let i=1;i<y.length;i++){
    const x=4+i*9;
    path+=' C'+(x-5)+' '+y[i-1]+' '+(x-4)+' '+y[i]+' '+x+' '+y[i];
  }
  return `<svg viewBox="0 0 125 45" role="img" aria-label="Open alerts received each day over the last 14 days, UTC">
    <title>Daily open alerts · past 14 days (UTC) · ${daily.join(', ')}</title>
    <defs><linearGradient id="spark${index}" x1="0" x2="0" y1="0" y2="1">
     <stop stop-color="currentColor" stop-opacity=".23"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>
    </linearGradient></defs>
    <path d="${path} V45 H4 Z" fill="url(#spark${index})"/>
    <path d="${path}" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>
    <circle cx="121" cy="${y.at(-1)}" r="3" fill="currentColor"/>
  </svg>`;
}
function priorityCards(){
  return `<div class="priority-cards" aria-label="Open alerts by priority">${levels.map((level,i)=>{
    const {count,daily}=liveData.priorities[level];
    return `<button class="card priority-card p${i}" data-live="priority" data-id="${level}"
      aria-pressed="${inbox.state==='open'&&inbox.priority===level}" aria-label="${count} open ${level} alerts">
      <span class="priority-label"><span>${icon(['shield-alert','triangle-alert','circle-alert','info'][i],18)}</span>${level}</span>
      <span class="metric"><b>${count.toLocaleString()}</b> open</span>${trend(daily,i)}
    </button>`;
  }).join('')}</div>`;
}
function latestFeed(id){
  const latest=liveData.feeds.filter(f=>f.provider===id).sort((a,b)=>b.received-a.received)[0];
  return latest?'Last '+(latest.kind==='config'?'snapshot':'event')+' · '+moment(latest.received):'Awaiting first event';
}
function providerStrip(){
  return `<section class="provider-strip card" aria-label="Cloud connections">${azureBanner()}
    ${['aws','gcp'].map(id=>`<button class="feed" data-live="source" title="${latestFeed(id)}" data-id="${id}" aria-pressed="${inbox.provider===id}">
      ${logo(sources[id])}<span class="feed-copy"><b>${sources[id]}</b><small>${latestFeed(id)}</small></span>
      ${icon('chevron-right',15)}</button>`).join('')}</section>`;
}
function inboxSelect(key,label,symbol,choices){
  return `<label class="select-control ${inbox[key]!==defaultInbox[key]?'applied':''}">
    ${icon(symbol,15)}<select data-query="${key}" aria-label="${label}">
      ${choices.map(([id,text])=>`<option value="${id}" ${inbox[key]===id?'selected':''}>${text}</option>`).join('')}
    </select>${icon('chevron-down',14)}</label>`;
}
function alertToolbar(){
  return `<div class="inbox-bar">
    <label class="search">${icon('search',16)}<input id="alert-search" type="search" aria-label="Search alerts" maxlength="128"
     placeholder="Search alerts" value="${esc(inbox.q)}"></label>
    ${inboxSelect('priority','Priority','list-filter',[['','All priorities'],...levels.map(s=>[s,s])])}
    ${inboxSelect('provider','Provider','cloud',[['','All providers'],...Object.entries(sources)])}
    ${inboxSelect('sort','Sort alerts','arrow-up-down',[['newest','Newest first'],['oldest','Oldest first'],['highest','Highest first'],['lowest','Lowest first']])}
  </div>`;
}
function alertRows(d){
  const filtered=inbox.state!=='open'||inbox.provider||inbox.priority||inbox.q;
  const empty=`<div class="empty">${icon(d.totals.total?'search':'inbox',32)}
    <h3>${d.totals.total?'No matching alerts':'No alerts received yet'}</h3>
    <p>${d.totals.total?'Try another search or change the filters.':'Connect a provider or send a test alert to check this inbox.'}</p>
    ${filtered?'<button class="btn" data-live="clear">Clear filters</button>':d.totals.total?'<button class="btn" data-live="queue" data-id="all">View all alerts</button>':'<button class="btn" data-live="setup">Provider setup</button>'}
  </div>`;
  return `<table class="inbox-table" aria-label="Cloud alerts">
    <thead><tr><th>Priority</th><th>Alert</th><th>Provider</th><th>Status</th><th>Received</th><th aria-label="Details"></th></tr></thead>
    <tbody>${d.alerts.map(a=>`<tr class="live-row" data-id="${a.id}" data-live="detail">
      <td>${pill(a.level)}</td>
      <td class="alert-name"><button title="${esc(a.title)}">${esc(a.title)}</button><small title="${esc(a.resource)}">#${a.id} · ${esc(a.source)} · ${esc(a.resource)}</small></td>
      <td>${channel(a.provider)}</td>
      <td><span title="${a.acknowledged?'Acknowledged':'Open'}" class="ack-state ${a.acknowledged?'closed':''}">${icon(a.acknowledged?'circle-check':'circle-dashed',14)}${a.acknowledged?'Acknowledged':'Open'}</span></td>
      <td class="alert-time"><time title="${esc(timeLabel(a.received))}">${moment(a.received)}</time>
      ${['failed','queued'].includes(a.delivery)?`<small class="delivery-${a.delivery}">Webhook ${a.delivery}</small>`:''}</td>
      <td>${icon('chevron-right',16)}</td>
    </tr>`).join('')}</tbody></table>
    ${d.alerts.length?'':empty}
    ${pagination((d.page-1)*d.limit,d.matched,d.pages,'alerts')}`;
}
function alertPage(){
  if(!liveData)return '<section class="card empty" role="status">Connecting to alerts…</section>';
  const d=liveData;
  const status=`<span class="stream-state ${liveStatus==='Connected'?'on':''}"><i></i>${liveStatus}</span>
    <span class="dot-sep">·</span><span>${d.threshold?'Webhook from '+d.threshold.toLowerCase():'Webhook off'}</span>`;
  const actions=`<button class="btn" data-live="notify">${icon(notifications?'check':'monitor',16)}${notifications?'Notifications on':'Browser alerts'}</button>
    <button class="btn primary" data-live="test">${icon('flask-conical',16)}Test alert</button>`;
  return `<div class="live-summary">
    ${heading('Cloud alerts',status,actions)}${priorityCards()}${providerStrip()}
    ${d.totals.failed||(!d.threshold&&d.totals.queued)?`<div class="coverage">${d.totals.failed} failed notifications · ${d.totals.queued} queued. Review delivery settings.</div>`:''}
    </div>
    <section class="card panel inbox" id="results">
      <div class="table-top"><h2>Alert inbox <span class="count">${d.matched.toLocaleString()}</span></h2>
        <div class="live-filters">${[['open','Open'],['acknowledged','Acknowledged'],['all','All']].map(([k,t])=>
         `<button data-live="queue" data-id="${k}" aria-pressed="${inbox.state===k}">${t}</button>`).join('')}</div>
      </div>
      ${alertToolbar()}
      <div class="inbox-results">${inbox.until&&inbox.until<d.totals.latest?'<button class="new-arrivals" data-live="page" data-id="1">New alerts available · Go to page 1</button>':''}
      ${alertRows(d)}</div>
    </section>
    <p class="feed-note">${icon('clock',14)}Alerts retained for ${d.days} days · ${d.totals.open} open · ${d.totals.urgent} high or critical · ${d.totals.queued} notifications queued</p>`;
}
function setupDialog(){
  modal('Connect your cloud',`<p class="intro">For Azure, use Connect Azure on the Alerts page. You can also forward events from your providers through a trusted HTTPS endpoint.</p>
    ${Object.entries({aws:'EventBridge · GuardDuty, Security Hub or CloudTrail',azure:'Azure Monitor, Defender for Cloud or Activity Log',gcp:'Security Command Center or Cloud Audit Logs'}).map(([id,title])=>
      `<div class="provider-help">${channel(id)}<p>${title}</p><code>POST /api/events/${id}</code></div>`).join('')}
    <p class="hint">Use the matching provider key in the X-Strata-Key header. Keep your operator sign-in private. See MONITORING.md for HTTPS routing, configuration snapshots and notifications.</p>
    <p class="hint">Browser alerts require an open, connected page. Configure a server webhook for unattended delivery. Sign out on shared devices.</p>`,doneButton);
}
function alertDetail(a){
  if(!a)return;
  modal('Alert #'+a.id,`<div class="detail-tags">${pill(a.level)}${channel(a.provider)}</div><h3 class="detail-title">${esc(a.title)}</h3>
    <div class="facts">${[['Source',a.source],['Resource',a.resource],['Record',a.eventId||'Unavailable'],['Event time',a.observed?moment(a.observed):'Unavailable'],['Received',moment(a.received)],['Status',a.acknowledged?'Acknowledged '+moment(a.acknowledged):'Open'],['Notification',a.delivery+(a.attempts?' · '+a.attempts+' attempts':'')]].map(([k,v])=>`<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>
    <div class="advice"><h3>${icon('shield-check',17)}Response guidance</h3><p>${esc(a.action)}</p></div>
    <p class="hint">Acknowledging records that this alert was seen. It does not change the cloud environment or close the provider’s incident.</p>`,
    `${a.delivery==='failed'&&liveData.threshold?`<button class="btn" data-live="retry" data-id="${a.id}">Retry webhook</button>`:''}
    ${a.acknowledged?doneButton:`<button class="btn primary" data-live="ack" data-id="${a.id}">${icon('check',16)}Acknowledge</button>`}`,'drawer');
}
async function requestLive(path,method='GET',signal=AbortSignal.timeout(12000)){
  const response=await fetch('/api/'+path,{method,signal,cache:'no-store',credentials:'same-origin',redirect:'error'});
  if(response.status===401) {leaveDashboard();throw Error('Session expired')}
  if(!response.ok)throw new Error('Request failed · '+response.status);
  return response;
}
function paintLive(){
  updateBadge();
  if(view!=='alerts'){
    const state=main.querySelector('.stream-state');
    if(state)state.outerHTML=streamIndicator();
    return;
  }
  // Keep the toolbar mounted during stream refreshes so typing and open menus survive.
  const bar=main.querySelector('.inbox-bar');
  if(!bar){
    main.innerHTML=alertPage();
  }else{
    const next=document.createElement('template');
    next.innerHTML=alertPage();
    for(const selector of ['.live-summary','.table-top','.inbox-results','.feed-note']){
      const current=main.querySelector(selector),replacement=next.content.querySelector(selector);
      if(!current.isEqualNode(replacement))current.replaceWith(replacement);
    }
    for(const select of bar.querySelectorAll('select')){
      if(select.value!==inbox[select.dataset.query])select.value=inbox[select.dataset.query];
      select.parentElement.classList.toggle('applied',select.value!==defaultInbox[select.dataset.query]);
    }
    if(byId('alert-search').value!==inbox.q)byId('alert-search').value=inbox.q;
  }
  if(scrollToInbox&&byId('results')){
    if(byId('results').getBoundingClientRect().top<0)byId('results').scrollIntoView({block:'start'});
    scrollToInbox=false;
  }
}
function changeInbox(patch,page=1){
  clearTimeout(searchDelay);
  const until=page>1?(inbox.until||liveData.totals.latest):0;
  Object.assign(inbox,patch,{page,until});
  refreshLive();
}
document.addEventListener('change',e=>{
  if(e.target.dataset.query)changeInbox({[e.target.dataset.query]:e.target.value});
  if(e.target.dataset.size==='alerts'){
    scrollToInbox=true;
    changeInbox({limit:Number(e.target.value)});
  }
});
document.addEventListener('input',e=>{
  if(e.target.id!=='alert-search')return;
  inbox.q=e.target.value;
  clearTimeout(searchDelay);
  searchDelay=setTimeout(()=>changeInbox({}),220);
});
function leaveDashboard(){
  resetAzure();
  clearTimeout(searchDelay);
  session?.abort();
  session=null;liveData=null;notifications=false;
  document.body.replaceChildren();
  location.replace('/');
}
async function signOut(button){
  button.disabled=true;
  try{
    await requestLive('auth/logout','POST');
    leaveDashboard();
  }catch{
    if(session){button.disabled=false;toast('Sign out failed. Check the connection and try again.')}
  }
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
async function refreshLive(){
  if(!session)return;
  if(loading){again=true;return}
  const old=session;
  loading=true;
  try{
    const query=new URLSearchParams(inbox).toString();
    const res=await requestLive('alerts?'+query);
    const data=await res.json();
    if(old===session&&query===new URLSearchParams(inbox).toString()){
      inbox.page=data.page;
      liveData=data;
      paintLive();
    }
  }catch(e){
    if(old!==session)return;
    liveStatus='Reconnecting';paintLive();
    setTimeout(()=>{if(old===session)refreshLive()},5000);
  }finally{
    loading=false;
    if(again){again=false;refreshLive()}
  }
}
async function listenLive(current){
  const {signal}=current;
  while(!signal.aborted){
    const controller=new AbortController();
    let timeout;
    const watchdog=()=>{clearTimeout(timeout);timeout=setTimeout(()=>controller.abort(),42000)};
    try{
      watchdog();
      const response=await requestLive('stream','GET',AbortSignal.any([signal,controller.signal]));
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer='';
      while(!signal.aborted){
        const {done,value}=await reader.read();
        if(done||signal.aborted)break;
        watchdog();
        buffer+=value;
        const events=buffer.split('\n\n');
        buffer=events.pop();
        for(const event of events){
          if(!event.startsWith('data: '))continue;
          const info=JSON.parse(event.slice(6));
          const reconnect=liveStatus!=='Connected';
          liveStatus='Connected';
          if(info.kind==='alert'){
            toast('New Strata alert · #'+info.id);
            if(notifications && Notification.permission==='granted'){
              try{new Notification('Strata · New alert #'+info.id,{body:'Review the cloud alert inbox.'})}catch{}
            }
          }
          if(info.kind!=='heartbeat'||reconnect){
            refreshLive();
            if(info.kind!=='ready'&&info.kind!=='heartbeat')schedulePosture();
          }
        }
      }
    }catch(e){
      if(signal.aborted)break;
    }finally{clearTimeout(timeout);controller.abort()}
    if(!signal.aborted){
      liveStatus='Reconnecting';paintLive();
      if(!liveData)refreshLive();
      await new Promise(resolve=>setTimeout(resolve,3000));
    }
  }
}
function connectLive(){
  session=new AbortController();
  liveStatus='Connecting';
  listenLive(session);
  refreshAzure();
}
document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-live]');
  if(!button)return;
  const {live,id}=button.dataset;
  if(live==='setup')return setupDialog();
  if(live==='logout')return signOut(button);
  if(!session||!liveData)return;
  try{
    if(live==='detail')return alertDetail(liveData.alerts.find(a=>a.id===Number(id)));
    if(live==='notify'){
      if(notifications)notifications=false;
      else if(!('Notification' in window)||await Notification.requestPermission()!=='granted')return toast('Browser notifications unavailable or blocked');
      else notifications=true;
      paintLive();return;
    }
    if(live==='test'){
      button.disabled=true;
      await requestLive('test','POST');
      return changeInbox(defaultInbox);
    }
    if(live==='ack'||live==='retry'){
      await requestLive('alerts/'+id+'/'+live,'POST');
      dialog.close();
      toast(live==='ack'?'Alert acknowledged':'Retry queued');
    }
    if(live==='source')return changeInbox({provider:inbox.provider===id?'':id});
    if(live==='queue')return changeInbox({state:id});
    if(live==='priority')return changeInbox({state:'open',priority:inbox.priority===id&&inbox.state==='open'?'':id});
    if(live==='clear')return changeInbox(defaultInbox);
    if(live==='page'){
      scrollToInbox=true;
      return changeInbox({},Number(id));
    }
    refreshLive();
  }catch(e){button.disabled=false;if(dialog.open)dialog.close();toast(e.message)}
});
