// The browser sends the HttpOnly session cookie on same-origin requests.
let session,liveData,liveStatus='Disconnected',notifications=false;
let queueState='open',originFilter='',cursors=[0],loading=false,again=false;
const sources={aws:'AWS',azure:'Azure',gcp:'Google Cloud',test:'Test'};
const channel=label=>label==='test'?`<span class="provider">${icon('flask-conical',18)} Simulation</span>`:environment(sources[label]);
const moment=t=>new Date(t).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});
function alertTools(){
  return `<button class="text-button" data-live="setup">${icon('circle-question-mark',17)}Setup guide</button>`;
}
function signOutTool(){
  return `<span class="divider"></span><button class="text-button sign-out" title="Sign out" aria-label="Sign out" data-live="logout">${icon('circle-power',18)}<span>Sign out</span></button>`;
}
function updateBadge(){
  const btn=header.querySelector('[data-val="alerts"].nav-item');
  btn.querySelector('.alert-dot')?.remove();
  if(liveData?.totals.open)btn.insertAdjacentHTML('beforeend',`<span class="alert-dot">${liveData.totals.open>99?'99+':liveData.totals.open}</span>`);
}
function alertPage(){
  if(!liveData)return '<section class="card empty" role="status">Connecting to alerts…</section>';
  const d=liveData;
  const status=`<span class="stream-state ${liveStatus==='Connected'?'on':''}"><i></i>${liveStatus}</span>
    <span>·</span><span>${d.threshold?'Webhook from '+d.threshold.toLowerCase():'Webhook off'}</span>`;
  const actions=`<button class="btn" data-live="notify">${icon(notifications?'check':'monitor',16)}${notifications?'Notifications on':'Browser alerts'}</button>
    <button class="btn primary" data-live="test">${icon('flask-conical',17)}Test alert</button>`;
  return heading('Cloud alerts',status,actions)+azureBanner()+
    `<div class="ai-cards feed-cards">${['aws','azure','gcp'].map(id=>{
      const latest=d.feeds.filter(f=>f.provider===id).sort((a,b)=>b.received-a.received)[0];
      return `<button class="card feed ${originFilter===id?'picked':''}" data-live="source" data-id="${id}">
        <span class="feed-icon">${logo(sources[id])}</span>
        <span class="feed-copy"><b>${sources[id]}</b><small>${latest?'Last '+(latest.kind==='config'?'snapshot':'event')+' · '+moment(latest.received):'Awaiting first event'}</small></span>
        ${icon('chevron-right',16)}</button>`;
    }).join('')}</div>
    ${d.totals.failed||(!d.threshold&&d.totals.queued)?`<div class="coverage">${d.totals.failed} failed notifications · ${d.totals.queued} queued. Review delivery settings.</div>`:''}
    <section class="card panel">
      <div class="table-top"><h2>Alert inbox <span class="count">${d.totals.open} open</span></h2>
        <div class="live-filters">${[['open','Open'],['acknowledged','Acknowledged'],['all','All']].map(([k,t])=>
         `<button data-live="queue" data-id="${k}" aria-pressed="${queueState===k}">${t}</button>`).join('')}</div>
      </div>
      <div class="inbox-meta"><span>${d.totals.urgent} high or critical open · ${d.totals.total} total · ${d.totals.queued} notifications queued</span>
        ${originFilter?`<button class="text-button" data-live="source" data-id="">Clear ${sources[originFilter]} ${icon('x',14)}</button>`:''}</div>
      ${d.alerts.length?d.alerts.map(a=>`<button class="live-row" data-id="${a.id}" data-live="detail">
         ${pill(a.level)}<span class="alert-name"><b>${esc(a.title)}</b><small>#${a.id} · ${esc(a.source)} · ${esc(a.resource)}</small></span>
         ${channel(a.provider)}<span class="alert-time">${moment(a.received)}<small>${a.acknowledged?'Acknowledged':'Open'} · ${a.delivery==='test'?'Test only':'Webhook '+esc(a.delivery)}</small></span>${icon('chevron-right',17)}
       </button>`).join(''):`<div class="empty">${icon('inbox',32)}
        <h3>${d.totals.total?'No matching alerts':'No alerts received yet'}</h3>
        <p>${d.totals.total?'Change the status or provider filter to see more.':'Connect a provider or run a local test. A quiet inbox does not prove your cloud is secure.'}</p>
        <button class="btn" data-live="setup">Provider setup</button></div>`}
      <div class="pagination"><span>Alerts retained for ${d.days} days</span><div>
      <button data-live="prev" aria-label="Previous alerts" ${cursors.length<2?'disabled':''}>${icon('chevron-left',16)}</button>
      <button data-live="next" aria-label="Older alerts" ${!d.more?'disabled':''}>${icon('chevron-right',16)}</button>
      </div></div>
    </section>
    <p class="feed-note">${icon('info',15)}Connected means the dashboard is receiving updates from Strata. Verify cloud delivery separately in each provider.</p>`;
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
  if(view==='alerts')render();
  else updateBadge();
}
function leaveDashboard(){
  resetAzure();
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
    const res=await requestLive('alerts?'+new URLSearchParams({state:queueState,provider:originFilter,before:cursors.at(-1)}));
    const data=await res.json();
    if(old===session){liveData=data;paintLive()}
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
          if(info.kind!=='heartbeat'||reconnect)refreshLive();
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
      queueState='open';originFilter='';cursors=[0];
    }
    if(live==='ack'||live==='retry'){
      await requestLive('alerts/'+id+'/'+live,'POST');
      dialog.close();
      toast(live==='ack'?'Alert acknowledged':'Retry queued');
    }
    if(live==='source'){originFilter=originFilter===id?'':id;cursors=[0]}
    if(live==='queue'){queueState=id;cursors=[0]}
    if(live==='next'&&liveData.more)cursors.push(liveData.alerts.at(-1).id);
    if(live==='prev'&&cursors.length>1)cursors.pop();
    refreshLive();
  }catch(e){button.disabled=false;if(dialog.open)dialog.close();toast(e.message)}
});
