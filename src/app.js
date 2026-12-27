const {levels, providers, rules} = Review;
const colors = ['#eb435a','#f57c32','#eaae1a','#3283ef'];
const pageInfo = {
  ...(liveMode?{alerts:['Alerts','inbox']}:{}),
  overview:['Overview','layout-dashboard'],
  ai:['AI security','bot'],
  history:['Scan history','history'],
  rules:['Rule library','book-open']
};
const logos = {
  AWS:'<svg viewBox="0 0 38 25" fill="none"><text x="2.2" y="15.8" fill="#242E3E" font-family="Inter, sans-serif" font-weight="525" font-size="18.5" letter-spacing="-.95">aws</text><path d="M2 17.5Q16 28 32.4 18.3" stroke="#ff9700" stroke-linecap="round" stroke-width="2.4"/><path d="M28 17q5-2.4 8-.4.1 3-3.3 6.4l.5-5Z" fill="#ff9700"/></svg>',
  Azure:'<svg viewBox="0 0 32 29"><path fill="#0874C5" d="M10 1Q9 1 8.6 2.3L.3 26q-.4 1.6 1.2 1.6h8.1q1.1 0 1.5-1.1L19 1Z"/><path fill="#114B96" d="M15.8 10.5 10 27.6q1-.15 1.4-1.3l1.9-5.1 9 6.4 4.7-2Z"/><path fill="#157EDE" d="M10.6 17.1q-.8 0-.6 1l12.1 9q.8.5 1.8.5h6L26 17.1Z"/><path fill="#3FB8F6" d="M10 1q1 0 1.5 1.5l8.3 23.8q.4 1.3-1 1.3h11.7q1.6 0 1.2-1.6L23.3 2.1Q23 1 21.5 1Z"/></svg>',
  'Google Cloud':'<svg viewBox="0 0 36 30"><path fill="#EA4335" d="M18 1A12.8 12.8 0 0 0 5.4 11.7L11 13a7.3 7.3 0 0 1 12.05-4.3l4.1-4.15A13.2 13.2 0 0 0 18 1Z"/><path fill="#4285F4" d="M27.15 4.55a12 12 0 0 1 3.7 7A9.55 9.55 0 0 1 26.1 29H18v-5.8h8.1a3.8 3.8 0 1 0 0-7.6H25v-2a7.2 7.2 0 0 0-1.95-4.9Z"/><path fill="#34A853" d="M18 29H10a9.7 9.7 0 0 1-5.8-1.9l4.1-4.2a4 4 0 0 0 1.7.35h8Z"/><path fill="#FBBC04" d="M4.2 27.1a9.6 9.6 0 1 1 12.6-14.5l-4.1 4.1a3.8 3.8 0 1 0-4.4 6.2Z"/></svg>'
};
function icon(name,size=18,extra=''){
  return `<svg class="icon ${extra}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}
const logo = p=>`<span class="provider-logo" aria-hidden="true">${logos[p]||icon('globe',21)}</span>`;
const escapeHTML = text=>String(text??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const esc = escapeHTML;
const byId = id=>document.getElementById(id);
const main = byId('main'), header = byId('header'), dialog = byId('modal'), popup = byId('popup');
const pill = s=>`<span class="severity s${levels.indexOf(s)}"><i></i>${s}</span>`;
const stateIcon = {'Open':'circle-dashed','Reviewed':'circle-check','Accepted':'archive'};
const statusTag = s=>`<span class="status ${s.toLowerCase()}">${icon(stateIcon[s],16)}${s}</span>`;
const environment = p=>`<span class="provider">${logo(p)}${p}</span>`;
const actions = `<button class="btn primary" data-action="new">${icon('plus',19)}New scan</button>`;
const timeLabel = (ms,short=false)=>{
  const d=new Date(ms);
  const date = (short && d.toDateString()===new Date().toDateString()) ? 'Today' : d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
  return date + ' at ' + d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
};
const demo = {id:0,name:'Demo workspace',demo:true,time:Date.now(),...Review.scan(demoInputs())};
let active=demo, scans=[demo], nextId=1, view=liveMode?'alerts':'overview', popupName='', noticeTimer;
let filters, draft=null, alertTarget;
let pageSize=10;
function resetFilters() {
  filters={q:'',provider:'',severity:'',status:'',page:1,sort:'severity',direction:1};
}
resetFilters();
function toast(message) {
  clearTimeout(noticeTimer);
  byId('toast').textContent=message;
  byId('toast').classList.add('show');
  noticeTimer=setTimeout(()=>byId('toast').classList.remove('show'),3500);
}
function render() {
  closePopup();
  document.title='Strata · '+(view==='overview'?'Security overview':pageInfo[view][0]);
  header.innerHTML=`<div class="rail">
    <button class="wordmark" data-action="navigate" data-val="${liveMode?'alerts':'overview'}" aria-label="Strata home">${mark}Strata</button>
    <nav aria-label="Main navigation">${Object.entries(pageInfo).map(([id,[label,ic]])=>
      `${id==='overview'?'<span class="nav-label">Configuration scans</span>':id==='alerts'?'<span class="nav-label">Monitoring</span>':''}
       <button class="nav-item ${id===view?'current':''}" ${id===view?'aria-current="page"':''} data-action="navigate" data-val="${id}">${icon(ic,18)}${label}</button>`).join('')}</nav>
    <div class="tools">
      ${view==='alerts'?alertTools():`<button class="workspace" title="Switch scans" data-action="menu" data-val="workspace" aria-haspopup="true" aria-expanded="false">
        <span class="profile">${icon(active.demo?'layers':'shield-check',17)}</span><span class="crop">${esc(active.name)}</span>${icon('chevron-down',15)}
      </button><button class="rail-link" data-action="guide" aria-label="Input guide" title="Input guide">${icon('circle-question-mark',18)}<span>Input guide</span></button>`}
      ${liveMode?signOutTool():''}
    </div>
  </div>`;
  main.className='container';
  main.innerHTML=view==='alerts'?alertPage():view==='overview'?overview():view==='history'?historyPage():view==='ai'?aiPage():rulePage();
  if(liveMode) updateBadge();
  if (byId('rows')) drawRows();
}
function navigate(target) {
  view=target;
  aiTab='findings';
  resetFilters();
  render();
  window.scrollTo(0,0);
}
function heading(title,subtitle,btns=actions) {
  return `<div class="page-heading"><div class="heading-copy"><h1>${title}</h1><div class="subtitle">${subtitle}</div></div><div class="heading-actions">${btns}</div></div>`;
}
function gauge() {
  const point = (fraction,radius) => {
    const a = (174+192*fraction)*Math.PI/180;
    return [118+radius*Math.cos(a),113+radius*Math.sin(a)].map(n=>n.toFixed(2)).join(' ');
  };
  function arc(fraction){return 'M'+point(0,98)+' A98 98 0 '+(fraction*192>180?1:0)+' 1 '+point(fraction,98)}
  const rate=(active.score??0)/100;
  const end=point(rate,98).split(' ');
  return `<div class="gauge">
    <svg viewBox="0 0 236 144" aria-label="Pass rate ${active.score===null?"unknown":active.score+" percent"}" role="img">
      <defs><linearGradient id="score-gradient" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#55c7fd"/><stop offset=".48" stop-color="#3983f8"/><stop offset="1" stop-color="#2458dc"/></linearGradient></defs>
      <g stroke-linecap="round" fill="none" stroke-width="17">
        <path d="${arc(1)}" stroke="#E9ECF5"/>
        ${rate? `<path d="${arc(rate)}" stroke="url(#score-gradient)"/>`:''}
      </g>
      ${Array.from({length:41},(_,i)=>`<path d="M${point(i/40,i%5===0?74:78)} L${point(i/40,83)}" stroke="${i<=rate*40?'#aab8fc':'#d7dceb'}" stroke-width="${i%5===0?'1.75':'1.25'}"/>`).join('')}
      <circle cx="${end[0]}" cy="${end[1]}" r="8.5" fill="white" class="needle"/>
      <circle cx="${end[0]}" cy="${end[1]}" r="5.4" fill="#2458dc"/>
    </svg>
    <div class="score">${active.score===null?'—':active.score+'<span>%</span>'}</div>
  </div>`;
}
function donut() {
  const counts = levels.map(level=>active.findings.filter(f=>f.severity===level).length);
  const n = active.findings.length;
  const gap=counts.filter(Boolean).length>1?0.85:0;
  let pos=0;
  const rings = counts.map((c,i)=>{
    if (!c) return '';
    const share = c*100/n;
    const padding = Math.min(share*.2,gap);
    const segment=`<circle cx="80" cy="80" r="68" pathLength="100" stroke="${colors[i]}" stroke-dasharray="${share-padding} ${100-share+padding}" stroke-dashoffset="${-pos-padding/2}"/>`;
    pos+=share;
    return segment;
  }).join('');
  return `<div class="donut-body">
    <div class="donut">
      <svg viewBox="0 0 160 160" fill="none" stroke-width="20" aria-hidden="true"><g transform="rotate(-90 80 80)">${rings||'<circle cx="80" cy="80" r="68" stroke="#edf0f7"/>'}</g></svg>
      <div><strong>${n}</strong><span>Total</span></div>
    </div>
    <div class="legend">${levels.map((level,i)=>`<button class="chart-link" data-action="chart-level" data-val="${level}" title="Filter by ${level.toLowerCase()} severity"><i style="background:${colors[i]}"></i>${level}<b>${counts[i]}</b></button>`).join('')}</div>
  </div>`;
}
function environmentsChart() {
  const counts=providers.filter(p=>p in active.counts).map(p=>[p,active.findings.filter(f=>f.provider===p).length]);
  const max=Math.max(1,...counts.map(c=>c[1]));
  return `<div class="bars">${counts.map(([p,n])=>`<button class="chart-link" data-action="chart-env" data-val="${p}" title="Filter by ${p}">${environment(p)}<span class="track"><span style="width:${100*n/max}%"></span></span><b>${n}</b></button>`).join('')}</div>`;
}
function overview() {
  return heading('Security overview',`${icon('circle-check',16,'complete')} <span>${active.demo||active.example?'Demo scan':'Scanned'}<span class="optional"> ·</span> ${timeLabel(active.time,true)}</span>`,
    `<button class="btn" data-action="export">${icon('download',17)}Export report</button>${actions}`)+
    (active.warnings.length||active.unknowns.length?`<button data-action="warnings" class="coverage">${icon('triangle-alert')}Partial coverage · ${active.unknowns.length?active.unknowns.length+" unknown · ":""}View input notes ${icon('chevron-right',16)}</button>`:'')+
    `<section class="summary" aria-label="Scan summary">
      <article class="card gauge-card">
        <div class="card-heading"><h2>Check pass rate</h2><button class="tiny" data-action="info" aria-label="How the pass rate is calculated">${icon('info',16)}</button></div>
        <div class="score-body">${gauge()}<p>${active.total?'<b>'+(active.total-active.findings.length)+'</b> of <b>'+active.total+'</b> checks passed':'Insufficient evidence'}</p></div>
      </article>
      <article class="card severity-card"><div class="card-heading"><h2>Severity breakdown</h2></div>${donut()}</article>
      <article class="card env-card"><div class="card-heading"><h2>Findings by environment</h2></div>${environmentsChart()}</article>
    </section>
    <section class="panel card" id="results" aria-label="Findings">
      <div class="table-top"><h2>Findings <span class="count" id="count"></span></h2>
        <button class="mobile-status" data-action="menu" data-val="status" aria-haspopup="true" aria-expanded="false">${filters.status||'All statuses'}${icon('chevron-down',14)}</button>
        ${toolbar()}</div>
      <div id="rows"></div>
    </section>`;
}
function toolbar() {
  return `<div class="toolbar">
    <div class="search">${icon('search',17)}<input aria-label="Search ${view==='rules'?'rules':'findings'}" placeholder="Search ${view==='rules'?'rules':'findings'}..." id="search" type="search" value="${esc(filters.q)}"></div>
    ${['severity','provider'].map(name=>`<button class="btn filter ${filters[name]?'applied':''}" data-action="menu" data-val="${name}" aria-expanded="false" aria-haspopup="true">
       ${filters[name]||(name==='severity'?'All severities':'All environments')}${icon('chevron-down',15)}
     </button>`).join('')}</div>`;
}
function rulePage(){
  return heading('Rule library','Review the checks used for each environment.')+
    `<section class="panel card" id="results"><div class="table-top"><h2>Rules <span class="count" id="count"></span></h2>${toolbar()}</div><div id="rows"></div></section>`;
}
function historyPage(){
  const pages=Math.ceil(scans.length/pageSize);
  filters.page=Math.min(filters.page,pages);
  const start=(filters.page-1)*pageSize;
  return heading('Scan history','Scans stay in this tab until you reload or close it.')+
  `<section class="card panel" id="results"><div class="table-top"><h2>Scans <span class="count">${scans.length}</span></h2></div>
    <div class="scroll"><table class="history"><thead><tr><th>Scan name</th><th>Created</th><th>Environments</th><th>Pass rate</th><th>Findings</th><th></th></tr></thead><tbody>
      ${scans.slice(start,start+pageSize).map(s=>`<tr data-action="switch" data-val="${s.id}"><td class="finding"><button class="row-name">${esc(s.name)}</button></td>
        <td>${timeLabel(s.time)}</td>
        <td><span class="icons">${providers.filter(p=>p in s.counts).map(p=>`<span title="${p}">${logo(p)}</span>`).join('')}</span></td>
        <td>${s.score===null?'Unknown':s.score+'%'}</td><td>${s.findings.length}</td>
        <td class="history-controls">${!s.demo?`<button class="icon-btn" data-action="remove" data-val="${s.id}" aria-label="Delete ${esc(s.name)}">${icon('trash-2',17)}</button>`:''}${icon('chevron-right',17)}</td></tr>`).join('')}
    </tbody></table></div>
    ${pagination(start,scans.length,pages,'scans')}
  </section>`;
}
function matches() {
  const list=view==='rules'?Object.values(rules):view==='ai'?aiFindings():active.findings;
  const query=filters.q.toLowerCase().trim();
  return list.filter(f=>(!filters.provider||f.provider===filters.provider) &&
    (!filters.severity||f.severity===filters.severity) && (!filters.status||f.status===filters.status) &&
    [f.title,f.id,f.provider,f.resource,f.scope,f.severity,f.status,f.source,f.group].some(v=>v && v.toLowerCase().includes(query)))
    .sort((a,b)=>filters.direction*(filters.sort==='severity'?levels.indexOf(a.severity)-levels.indexOf(b.severity):
       a[filters.sort].localeCompare(b[filters.sort])));
}
function drawRows() {
  const isRule=view==='rules';
  const results=matches();
  const n=results.length;
  byId('count').textContent=n;
  const pages=Math.ceil(n/pageSize);
  filters.page=Math.max(1,Math.min(filters.page,pages));
  const start=(filters.page-1)*pageSize;
  const rows=results.slice(start,start+pageSize);
  const columns=[['severity','Severity'],['title',isRule?'Rule':'Finding'],['provider','Environment'],isRule?['scope','Applies to']:['resource','Resource'],isRule?['id','Rule ID']:['status','Status']];
  const empty= !isRule && !(view==='ai'?aiFindings():active.findings).length;
  byId('rows').innerHTML=`<div class="scroll"><table class="records">
    <thead><tr>${columns.map(([k,t])=>`<th ${filters.sort===k?'aria-sort="'+(filters.direction===1?'ascending':'descending')+'"':''}>
     <button data-action="${k==='status'?'menu':'sort'}" data-val="${k}" class="${k==='status'&&filters.status?'colored':''}">${k==='status'&&filters.status?filters.status:t}${k==='status'?icon('chevron-down',14):filters.sort===k?icon(filters.direction===1?'arrow-down':'arrow-up',14):icon('arrow-up-down',13,'on-hover')}</button>
    </th>`).join('')}<th aria-label="Details"></th></tr></thead>
    <tbody>${rows.map(f=>`<tr data-action="${isRule?'rule':'detail'}" data-val="${isRule?f.id:f.number}">
       <td>${pill(f.severity)}</td><td class="finding"><button class="row-name">${esc(f.title)}</button></td>
       <td>${environment(f.provider)}</td>
       <td>${isRule?f.scope:`<span class="resource crop" title="${esc(f.resource)}">${esc(f.resource)}</span>`}</td>
       <td>${isRule?f.id:statusTag(f.status)}</td>
       <td>${icon('chevron-right',17)}</td>
    </tr>`).join('')}</tbody>
  </table></div>
  ${n?pagination(start,n,pages,isRule?'rules':'findings'):`<div class="empty">${icon(empty?'shield-check':'search',30)}<h3>${empty?(active.total?'No findings in the checked settings':'Insufficient evidence'):'No matching results'}</h3><p>${empty?(active.unknowns.length?'Review input notes for missing evidence.':'Review the rule library to see what this scan covers.'):'Try a different search or clear the filters.'}</p>
  <button class="btn" data-action="${empty?'navigate':'reset'}" data-val="rules">${empty?'Rule library':'Clear filters'}</button></div>`}`;
}
function pagination(start,n,pages,noun) {
  const live=view==='alerts';
  const size=live?liveData.limit:pageSize;
  const current=live?liveData.page:filters.page;
  const pageButton=(number,label,content,disabled=false)=>`<button aria-label="${label}"
    ${live?'data-live="page" data-id':'data-action="page" data-val'}="${number}"
    ${disabled?'disabled':number===current?'aria-current="page"':''}>${content}</button>`;
  const center=Math.max(3,Math.min(current,pages-2));
  const visible=pages<=5?Array.from({length:pages},(_,i)=>i+1):[1,center-1,center,center+1,pages];
  return `<div class="pagination">
    <div class="page-info">
      <label>Rows per page<select aria-label="Rows per page" data-size="${live?'alerts':'scan'}">
        ${[10,20,50].map(v=>`<option ${size===v?'selected':''}>${v}</option>`).join('')}
      </select></label>
      <span role="status"><b>${n?start+1:0}–${Math.min(start+size,n)}</b> of <b>${n}</b> ${noun}</span>
    </div>
    <div class="page-list" role="group" aria-label="Page navigation">
      ${pageButton(current-1,'Previous page',icon('chevron-left',16),current===1)}
      ${visible.map((i,k)=>(i-visible[k-1]>1?'<span>…</span>':'')+pageButton(i,'Page '+i,i)).join('')}
      ${pageButton(current+1,'Next page',icon('chevron-right',16),current>=pages)}
    </div></div>`;
}
function closePopup() {
  popup.hidden=true;
  popup.innerHTML='';
  document.querySelectorAll('[aria-expanded="true"]').forEach(el=>el.setAttribute('aria-expanded','false'));
  popupName='';
}
function openPopup(target,name) {
  if (popupName===name) return closePopup();
  closePopup();
  popupName=name;
  let options='';
  if (name==='workspace') {
    options='<div class="menu-title">Scans in this tab</div>'+scans.map(s=>`
      <button data-action="switch" data-val="${s.id}" class="${active===s?'chosen':''}">
        ${icon(s.demo?'layers':'shield-check',17)}<span class="crop">${esc(s.name)}</span>${active===s?icon('check',16):''}
      </button>`).join('')+`<hr><button data-action="new">${icon('plus',17)} New scan</button>`;
  } else {
    const names={severity:['All severities',...levels],provider:['All environments',...providers],status:['All statuses',...Object.keys(stateIcon)]};
    options=names[name].map((option,i)=>{
      const value=i?option:'',checked=filters[name]===value;
      const text=!i?option:name==='provider'?environment(value):name==='severity'?pill(value):statusTag(value);
      return `<button class="${checked?'chosen':''}" data-action="filter" data-key="${name}" data-val="${value}">${text}${checked?icon('check',16):''}</button>`;
    }).join('');
  }
  popup.innerHTML=options;
  popup.hidden=false;
  popup.className=name==='workspace'?'wide-menu':'';
  target.setAttribute('aria-expanded','true');
  alertTarget=target;
  const box=target.getBoundingClientRect();
  const w=popup.offsetWidth,h=popup.offsetHeight;
  popup.style.left=Math.max(8,Math.min(window.innerWidth-w-8,box.right-w))+'px';
  popup.style.top=(box.bottom+7+h<window.innerHeight || box.top<h+7?Math.min(box.bottom+7,Math.max(6,window.innerHeight-h-8)):box.top-h-7)+'px';
  popup.querySelector('.chosen,button')?.focus({preventScroll:true});
}
function modal(title,body,footer='',classes='') {
  closePopup();
  dialog.className=classes;
  dialog.innerHTML=`<div class="modal-top"><h2 id="dialog-title">${title}</h2><button class="icon-btn" data-action="close" aria-label="Close">${icon('x',20)}</button></div>
    <div class="modal-body">${body}</div>${footer?`<div class="modal-footer">${footer}</div>`:''}`;
  if (!dialog.open) dialog.showModal();
}
const cancelButton='<button data-action="close" class="btn">Cancel</button>';
const doneButton='<button data-action="close" class="btn primary">Done</button>';
function detail(f) {
  const finding=!!f.status;
  modal(finding?'Finding details':'Rule details',`
    <div class="detail-tags">${pill(f.severity)}<span class="rule-ref">${f.id}</span></div>
    <h3 class="detail-title">${esc(f.title)}</h3>
    <div class="facts">
      <div><span>Environment</span>${environment(f.provider)}</div>
      <div><span>Applies to</span><b>${esc(f.scope)}</b></div>
      <div><span>Scan results</span><b>${esc(ruleStatus(f.id))}</b></div>
      ${finding?`<div><span>Resource</span><code>${esc(f.resource)}</code></div>
        <div><span>Input</span><b>${esc(f.source)}</b></div>`:''}
    </div>
    <div class="reason"><h3>Why it matters</h3><p>${esc(f.explanation)}</p></div>
    ${finding?`<div class="reason"><h3>Evidence</h3><div class="evidence">${esc(f.evidence)}${f.context?`<small>${esc(f.context)}</small>`:''}</div></div>`:''}
    <div class="advice"><h3>${icon('shield-check',18)}Recommended fix</h3><p>${esc(f.fix)}</p></div>
    ${finding?`<label class="field">Review status<select id="review-status">${Object.keys(stateIcon).map(v=>`<option ${v===f.status?'selected':''}>${v}</option>`).join('')}</select></label><p class="hint">Updating status records your review in this tab. It leaves the configuration and pass rate unchanged.</p>`:''}`,
    finding?`${cancelButton}<button class="btn primary" data-action="save-review" data-val="${f.number}">Save status</button>`:doneButton,'drawer');
}
function exportDialog(){
  const n=matches().length;
  modal('Export report',`
    <p class="intro">Save the results for <b>${esc(active.name)}</b>. Reports include resource names and evidence. Store them securely.</p>
    <label class="field">Include<select id="export-scope"><option value="all">All findings (${active.findings.length})</option>
      ${view==='ai'?`<option value="filtered" selected>AI findings in view (${n})</option>`:''}
      ${view!=='ai'&&n!==active.findings.length? `<option value="filtered">Filtered findings (${n})</option>`:''}</select></label>
    <label class="mask-choice"><input id="mask" type="checkbox"> Hide identifiers, evidence and review notes</label>
    <p class="hint">HTML and JSON include full scan coverage and human reviews. CSV contains findings only.</p>
    <div class="file-formats">${[
      ['html','file-chart-column','HTML report','Readable summary with evidence and fixes'],
      ['csv','file-spreadsheet','CSV spreadsheet','One row per finding'],
      ['json','file-json','JSON data','Structured results and scan metadata']
    ].map(([ext,ic,name,desc],i)=>`<label><span class="tile">${icon(ic,21)}</span><span><b>${name}</b><small>${desc}</small></span>
      <input type="radio" name="format" value="${ext}" ${!i?'checked':''}></label>`).join('')}</div>`,
    cancelButton+`<button class="btn primary" data-action="download">${icon('download',17)}Download report</button>`);
}
function reportHTML(data) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <title>Strata · ${esc(data.name)}</title><style>
    body{font:15px/1.55 system-ui,sans-serif;color:#1b2946;margin:5% auto;padding:0 5%;max-width:860px;overflow-wrap:anywhere}
    header{border-bottom:2px solid #5458e9;padding-bottom:19px}h1,h2,p{margin:8px 0}h1{line-height:1.2}h2{font-size:19px}small{color:#516078;font-size:13px}article{border-bottom:1px solid #dae0f0;padding:20px 0;break-inside:avoid}code{color:#303694}footer{margin:24px 0}strong{color:#4348cf}</style></head>
    <body><header><strong>Strata · Security review${data.demo?' · Demo data':''} · v${data.version}</strong><h1>${esc(data.name)}</h1>
    <p>${esc(timeLabel(Date.parse(data.timestamp)))} · ${esc(Object.keys(data.checksByEnvironment).join(', '))}</p>
    <p>Full scan pass rate <b>${data.score===null?"Unknown":data.score+"%"}</b> · ${data.checks-data.totalFindings} of ${data.checks} checks passed</p>
    <p>${data.filtered?'Filtered report':'Full report'} · ${data.findings.length} of ${data.totalFindings} findings included</p>
    <div style="display:flex;flex-wrap:wrap;gap:12px;margin:20px 0">${levels.map((level,i)=>`<div style="flex:1 0 92px;border-left:4px solid ${colors[i]};background:#f6f8fc;padding:10px 14px"><b style="font-size:22px;display:block">${data.findings.filter(f=>f.severity===level).length}</b>${level}</div>`).join('')}</div>
    <p>${data.findings.filter(f=>f.group==='AI security').length} AI configuration findings included · ${data.manualReview.filter(m=>m.status==='Pending').length} of 10 application reviews pending</p>
    <small>${esc(data.coverage)}${data.redacted?' Identifiers, user-entered notes and evidence are hidden.':''}</small>${data.warnings.map(w=>`<p>${esc(w)}</p>`).join('')}</header>
    ${data.findings.map(f=>`<article><strong>${f.severity} · ${f.provider} · ${f.id} · ${f.status}</strong>
      <h2>${esc(f.title)}</h2>${data.redacted?`<small>${esc(f.scope)}</small>`:`<code>${esc(f.resource)}</code> · ${esc(f.source)}`}
      <p>${esc(f.explanation)}</p>${data.redacted?'':`<p><b>Evidence</b> · ${esc(f.evidence)} ${esc(f.context)}</p>`}
      <p><b>Recommended fix</b> · ${esc(f.fix)}</p></article>`).join('')}
    ${assuranceReport(data)}
    <footer><small>Review changes with the resource owner and repeat the checks after updating your configuration.</small></footer></body></html>`;
}
function download() {
  const filtered=byId('export-scope').value==='filtered';
  const data=prepareReport({name:active.name, demo:active.demo, timestamp:new Date(active.time).toISOString(),
    score:active.score,checks:active.total,checksByEnvironment:active.counts,totalFindings:active.findings.length,filtered,
    coverage:'The pass rate covers supported fields only. Unknowns and manual reviews are excluded. This is a configuration review, not a compliance certification. Review effective access, conditions and compensating controls separately. No live resources were tested.',
    warnings:active.warnings, findings:filtered?matches():active.findings},byId('mask').checked);
  const ext=dialog.querySelector('input[name="format"]:checked').value;
  const mime={csv:'text/csv',json:'application/json',html:'text/html'}[ext];
  let text;
  if(ext==='json') text=JSON.stringify(data,null,2);
  if(ext==='html') text=reportHTML(data);
  if(ext==='csv'){
    const keys=['scan','demo','timestamp','version','group','id','severity','title','provider','scope','resource','source','evidence','context','explanation','fix','status','notes'];
    const quote = value=>{
      let s=String(value??'').replace(/[\r\n\t]/g,' ');
      if (/^\s*[=+\-@＝＋－＠]/u.test(s)) s="'"+s;
      return '"'+s.replaceAll('"','""')+'"';
    };
    const records=data.findings.map(f=>({...f,scan:data.name,demo:data.demo,timestamp:data.timestamp,version:data.version,notes:data.warnings.join(' ')}));
    text='\ufeff'+[keys.join(','),...records.map(row=>keys.map(k=>quote(row[k])).join(','))].join('\r\n');
  }
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([text],{type:mime+';charset=utf-8'}));
  link.download='strata-'+(active.demo?'demo-':'')+'report-'+data.timestamp.replace(/[^0-9]/g,'').slice(0,14)+'.'+ext;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  dialog.close();
}
const guides = {
  AWS:'Supported AI and audit exports include Bedrock guardrails, SageMaker notebook and model details, IAM SummaryMap and CloudTrail trailList. Use an IAM policy with Statement, a role with AssumeRolePolicyDocument, inline policies, account authorization details, or an S3 PublicAccessBlockConfiguration. Attachments are checked for AdministratorAccess only. Include policy documents to review their contents.',
  Azure:'Include resource type and properties for AI accounts, safety policies, ML workspaces and Key Vault. Use Azure role assignments with scope and roleDefinitionName or a supported built-in role ID, custom role definitions with permissions, or storage account properties. Assignments exported with a principal name or ID are easier to trace.',
  'Google Cloud':'Include Vertex AI endpoint details or Workbench v2 gceSetup. Use a project or resource IAM policy with bindings, a custom role with includedPermissions, or bucket metadata with iamConfiguration. Give the file a useful project name if the export omits it.',
  Website:'Copy one complete set of response headers for an HTTPS HTML page you manage. In your browser’s Network panel, select the page document and find Response Headers. Omit Set-Cookie, secrets, request headers and the page body. URLs alone cannot be reviewed.'
};
function guide(){
  modal('Input guide',`<p class="intro">Strata checks local copies of configurations and response headers. ${liveMode?'Files selected here stay in this tab. The Alerts page uses the Strata server.':'It has no account connections and makes no network requests.'}</p>
    <div class="guide-list">${providers.map(p=>`<details><summary>${environment(p)}${icon('chevron-down',16)}</summary>
       <p>${guides[p]}</p><pre>${esc(samples[p].text)}</pre>
       <button class="text-button" data-action="example" data-val="${p}">Try example ${icon('arrow-right',15)}</button>
    </details>`).join('')}</div>
    <div class="reason"><h3>Preparing your files</h3><p>Use JSON objects or arrays for cloud settings. Use plain text for headers. You can combine files in one scan. Remove credentials, private keys, cookies and tokens first.</p></div>
    <div class="reason"><h3>Understanding the results</h3><p>Findings highlight settings worth reviewing. The checks cover recognized fields only. Conditions, inherited permissions, explicit denies and interactions between controls can change effective access. Compare the findings with your actual requirements.</p></div>
    <p class="hint">This tab holds the current session in memory. Export a report before closing or refreshing the page.</p>`, doneButton);
}
function newScan(example) {
  draft={mode:example?'paste':'files',name:'',provider:example||'AWS',label:example?samples[example].label:'',text:example?samples[example].text:'',files:[],sample:!!example,backup:null};
  modal('New scan',`
    <p class="intro">Review cloud configuration files or website response headers locally.</p>
    <label class="field">Scan name <span class="muted">(optional)</span><input id="scan-name" maxlength="80" placeholder="e.g. Production review" autocomplete="off"></label>
    <div class="segment"><button data-action="mode" data-val="files">${icon('upload',16)}Import files</button><button data-action="mode" data-val="paste">${icon('code-xml',17)}Paste data</button></div>
    <div id="editor"></div><div id="validation" role="alert" hidden></div>
    <p class="private">${icon('lock-keyhole',15)}<span>Processed in this tab only. Remove credentials, cookies and secrets before scanning.</span></p>`,
    cancelButton+`<button class="btn primary" id="start" data-action="start">${icon('scan-line',18)}Run scan</button>`,'import-modal');
  updateEditor();
}
function updateEditor(){
  const d=draft;
  byId('validation').hidden=true;
  dialog.querySelectorAll('[data-action="mode"]').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.val===d.mode));
  if(d.mode==='files'){
    byId('editor').innerHTML=`
      <button class="dropzone" data-action="browse" id="drop">
        <span class="tile">${icon('file-up',23)}</span><b>Drop files here or <span>browse files</span></b>
        <small>JSON or TXT · Up to 30 files · 5 MB per file</small>
      </button>
      <input type="file" id="file-picker" accept=".json,.txt,.headers,application/json,text/plain" hidden multiple>
      <div class="upload-list">${d.files.map((f,i)=>`<div>${icon('file-text',16)}<span class="crop">${esc(f.name)}</span>
       <button class="icon-btn" data-action="discard" data-val="${i}" aria-label="Remove file ${i+1}">${icon('x',15)}</button></div>`).join('')}</div>
      <div class="accept">${providers.map(environment).join('')}</div>
      <details class="file-hint"><summary>Supported file formats ${icon('chevron-down',14)}</summary>
       ${providers.map(p=>`<p><b>${p}</b> · ${guides[p]}</p>`).join('')}</details>`;
    const zone=byId('drop');
    zone.ondragover=e=>{e.preventDefault();zone.classList.add('dragging')};
    zone.ondragleave=()=>zone.classList.remove('dragging');
    zone.ondrop=e=>{e.preventDefault();zone.classList.remove('dragging');addFiles(e.dataTransfer.files)};
    byId('file-picker').onchange=e=>addFiles(e.target.files);
  } else {
    const web=d.provider==='Website';
    byId('editor').innerHTML=`
      <div class="provider-grid">${providers.map(p=>`<button data-action="select-provider" data-val="${p}" aria-pressed="${d.provider===p}">${logo(p)}${p}</button>`).join('')}</div>
      <label class="field">${web?'Site label':'Resource label'} <span class="muted">(optional)</span><input autocomplete="off" maxlength="120" id="resource-name" value="${esc(d.label)}" placeholder="${web?'e.g. app.example.com':'e.g. Production access'}"></label>
      <div class="label-row"><label for="data">${web?'HTTPS response headers':'Configuration JSON'}</label>
      <button class="text-button" data-action="use-example">${d.backup?'Restore my data':'Use example'}</button></div>
      <textarea id="data" maxlength="5000000" spellcheck="false" autocorrect="off" autocomplete="off" placeholder="${web?'Paste headers for one HTTPS HTML page':'Paste '+d.provider+' JSON here'}">${esc(d.text)}</textarea>
      <details class="file-hint"><summary>Input guide ${icon('chevron-down',14)}</summary><p>${guides[d.provider]}</p></details>`;
  }
  updateStart();
}
function updateStart() {
  byId('start').disabled=draft.mode==='files' ? draft.files.length===0:!draft.text.trim();
}
function validation(message) {
  const error=byId('validation');
  error.hidden=false;
  error.textContent=message;
  error.scrollIntoView({block:'nearest'});
}
function addFiles(files) {
  const all=[...draft.files,...files];
  if (all.length>30) return validation('Choose up to 30 files per scan.');
  if (all.some(f=>f.size>5000000)||all.reduce((acc,f)=>acc+f.size,0)>20000000) return validation('Files can be up to 5 MB each and 20 MB in total.');
  if (all.some(f=>!/\.(json|txt|headers)$/i.test(f.name))) return validation('Choose .json, .txt or .headers files.');
  draft.files=all;
  updateEditor();
}
async function runScan(){
  const d=draft;
  byId('start').disabled=true;
  try {
    const inputs=d.mode==='files'?await Promise.all(d.files.map(async f=>({label:f.name,text:await f.text()}))):
      [{provider:d.provider,label:d.label.trim()||d.provider+' input',text:d.text}];
    if (!dialog.open||draft!==d) return;
    const report=Review.scan(inputs);
    const example = d.mode==='paste' && (d.text.trim()===samples[d.provider].text || d.text.trim()===JSON.stringify(aiExamples[d.provider],null,2));
    const name=d.name.trim()||(d.mode==='paste'?d.provider+(example?' example':' review'):d.files.length===1?d.files[0].name:'Configuration review '+nextId);
    active={id:nextId++,demo:false,example,name: name.slice(0,100),time:Date.now(),...report};
    scans.unshift(active);
    dialog.close();
    navigate('overview');
    toast(`Scan complete · ${report.findings.length} finding${report.findings.length===1?'':'s'}`);
  } catch(e) {
    if (!dialog.open||draft!==d) return;
    validation(e.message);
    updateStart();
  }
}
function applyFilter(key,value) {
  filters[key]=value;
  filters.page=1;
  render();
}
function selectPage(value) {
  filters.page=Number(value);
  if(view==='history')render();
  else drawRows();
  const results=byId('results');
  if(results.getBoundingClientRect().top<0) results.scrollIntoView({block:'start'});
}
document.addEventListener('change',e=>{
  if(e.target.dataset.size==='scan'){
    pageSize=Number(e.target.value);
    selectPage(1);
  }
});
document.addEventListener('click',e=>{
  const btn=e.target.closest('[data-action]');
  if (!btn) {
    if (!popup.contains(e.target)) closePopup();
    return;
  }
  const {action,val,key}=btn.dataset;
  if (action!=='menu') closePopup();
  switch(action) {
    case 'navigate':navigate(val);break;
    case 'new':newScan();break;
    case 'switch':active=scans.find(s=>s.id===Number(val));navigate('overview');break;
    case 'remove':modal('Delete scan?',`<p class="intro">Remove <b>${esc(scans.find(s=>s.id===Number(val)).name)}</b> and its review statuses from this tab? Previously downloaded reports will remain on your device.</p>`,cancelButton+`<button class="btn danger" data-action="confirm-remove" data-val="${val}">Delete scan</button>`);break;
    case 'confirm-remove':scans=scans.filter(s=>s.id!==Number(val));if(active.id===Number(val))active=scans[0];dialog.close();render();toast('Scan deleted');break;
    case 'menu':openPopup(btn,val);break;
    case 'filter':applyFilter(key,val);break;
    case 'chart-level':case 'chart-env':{
      const k=action==='chart-level'?'severity':'provider';
      const selected=filters[k]===val;
      resetFilters();
      applyFilter(k,selected?'':val);
      if(window.innerWidth<840) byId('results').scrollIntoView({block:'start'});
      break;
    }
    case 'sort':
      filters.direction=filters.sort===val?-filters.direction:1;
      filters.sort=val;filters.page=1;drawRows();break;
    case 'reset':resetFilters();render();break;
    case 'page':selectPage(val);break;
    case 'rule':detail(rules[val]);break;
    case 'detail':detail(active.findings.find(f=>f.number===Number(val)));break;
    case 'save-review':
      active.findings.find(f=>f.number===Number(val)).status=byId('review-status').value;
      dialog.close();drawRows();toast('Review status saved');break;
    case 'ai-tab':aiTab=val;resetFilters();render();break;
    case 'manual':manualDialog(val);break;
    case 'manual-save':saveManual(val);break;
    case 'ai-example':newScan(val);draft.text=JSON.stringify(aiExamples[val],null,2);draft.sample=false;draft.label=val+' AI example';updateEditor();break;
    case 'ai-guide':aiGuide();break;
    case 'coverage':coverageDialog();break;
    case 'info':modal('Check pass rate',`<p class="intro">The pass rate is rounded to a whole percentage. Unknown results and human reviews are excluded. Each applicable check has equal weight, including repeated checks on different entries.</p>
      <div class="facts"><div><span>Checks run</span><b>${active.total}</b></div><div><span>Checks passed</span><b>${active.total-active.findings.length}</b></div><div><span>Findings</span><b>${active.findings.length}</b></div></div>
      <p class="intro">A high pass rate can still include critical issues. Check severity first. Only recognized settings are checked. Effective access depends on other controls.</p>`,'<button class="btn" data-action="coverage">View coverage</button>'+doneButton);break;
    case 'warnings':inputNotes();break;
    case 'export':exportDialog();break;
    case 'download':download();break;
    case 'guide':guide();break;
    case 'example':newScan(val);break;
    case 'mode':draft.mode=val;updateEditor();break;
    case 'browse':byId('file-picker').click();break;
    case 'discard':draft.files.splice(Number(val),1);updateEditor();break;
    case 'select-provider':
      draft.provider=val;
      if(draft.sample) Object.assign(draft,samples[val]);
      updateEditor();break;
    case 'use-example':
      if(draft.backup) {
        Object.assign(draft,draft.backup);
        draft.backup=null;
        draft.sample=false;
      } else {
        if (!draft.sample && (draft.text || draft.label))
          draft.backup={text:draft.text,label:draft.label,provider:draft.provider};
        Object.assign(draft,samples[draft.provider]);
        draft.sample=true;
      }
      updateEditor();
      break;
    case 'start':runScan();break;
    case 'close':dialog.close();break;
  }
});
document.addEventListener('input',e=>{
  const {id,value}=e.target;
  if (id==='search'){filters.q=value;filters.page=1;drawRows()}
  if(id==='scan-name') draft.name=value;
  if(id==='resource-name') draft.label=value;
  if(id==='data'){draft.text=value;draft.sample=false;byId('validation').hidden=true;updateStart()}
});
document.addEventListener('keydown',e=>{
  if (!popupName) return;
  const items=[...popup.querySelectorAll('button')];
  if(e.key==='Escape'){closePopup();alertTarget?.focus()}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();
    items[(items.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();
  }
});
document.addEventListener('focusin',e=>{if(popupName && !popup.contains(e.target) && e.target!==alertTarget)closePopup()});
window.addEventListener('resize',closePopup);
window.addEventListener('scroll',closePopup);
document.addEventListener('scroll',e=>{if (e.target.classList?.contains('scroll'))closePopup()},true);
document.addEventListener('drop',e=>e.preventDefault());
document.addEventListener('dragover',e=>e.preventDefault());
dialog.addEventListener('click',e=>{
  if(e.target!==dialog) return;
  const rect=dialog.getBoundingClientRect();
  if (e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) dialog.close();
});
dialog.addEventListener('close',()=>{if(!dialog.open){dialog.innerHTML='';draft=null}});
