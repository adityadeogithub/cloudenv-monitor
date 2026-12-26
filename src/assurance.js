let aiTab='findings';
const aiRules=Object.values(rules).filter(f=>f.group==='AI security');
const aiFindings=()=>active.findings.filter(f=>f.group==='AI security');
const decisions=['Pending','Verified','Gap','Not applicable'];
const manualState = id=>active.manual?.[id] || {status:'Pending',owner:'',reference:'',reviewedAt:null};
function coverageRows(scan){
  return Object.values(rules).map(({id,title,provider,group,scope})=>({
    id,title,provider,group,scope,...(scan.coverage[id]||{passed:0,failed:0,unknown:0})
  }));
}
function ruleStatus(id){
  const c=active.coverage[id];
  return c?`${c.passed} passed · ${c.failed} flagged · ${c.unknown} unknown`:'Not assessed';
}
function coverageList(list){
  return list.map(f=>`<button class="review-row" data-action="rule" data-val="${f.id}">
     ${logo(f.provider)}<span class="review-copy"><b>${esc(f.title)}</b><small>${f.id} · ${esc(f.scope)}</small></span>
     <span class="coverage-state ${active.coverage[f.id]?.failed?'flagged':active.coverage[f.id]?.unknown?'missing':''}">${ruleStatus(f.id)}</span>${icon('chevron-right',15)}
    </button>`).join('');
}
function coverageDialog(){
  modal('Rule coverage',`<p class="intro">Ruleset ${active.version} · ${Object.keys(active.coverage).length} of ${Object.keys(rules).length} rules encountered matching data. Each rule can run on several entries. Unknown results have incomplete evidence.</p>
    ${coverageList(Object.values(rules))}`,doneButton,'wide-dialog');
}
function inputNotes(){
  const missing=active.unknowns;
  modal('Input notes',active.warnings.map(w=>`<p class="intro">${esc(w)}</p>`).join('')+
    (missing.length?`<p class="intro">${missing.length} checks lack required evidence. They contribute neither a pass nor a finding. Include the listed fields in the next export.</p>
      ${missing.slice(0,100).map(u=>`<div class="evidence"><b>${u.id} · ${esc(u.resource)}</b><small>${esc(u.source)} ${esc(u.context)}</small>${esc(u.evidence)}</div>`).join('')}
      ${missing.length>100?'<p>Showing the first 100. The JSON export includes every missing field.</p>':''}`:''),doneButton);
}

function aiPage(){
  const results=aiFindings();
  const covered=aiRules.map(r=>active.coverage[r.id]).filter(Boolean);
  const sum=key=>covered.reduce((n,c)=>n+c[key],0);
  const manual=Enterprise.manual.map(m=>manualState(m.id));
  const completed=manual.filter(m=>m.status!=='Pending').length;
  const gaps=manual.filter(m=>m.status==='Gap').length;
  const urgent=results.filter(f=>['Critical','High'].includes(f.severity)).length;
  const panel=aiTab==='manual'?`
    <div class="panel-note"><h2>Human review</h2><p>Use the OWASP Top 10 for LLM Applications 2025 as a review guide. Each decision is recorded for this scan only. Export the review before leaving this tab.</p></div>
    ${Enterprise.manual.map(({id,title})=>{
      const r=manualState(id);
      return `<button class="review-row" data-action="manual" data-val="${id}"><span class="review-id">${id}</span>
        <span class="review-copy"><b>${esc(title)}</b>${r.owner?`<small>${esc(r.owner)} · ${esc(r.reference)}</small>`:''}</span>
        <span class="decision d${decisions.indexOf(r.status)}">${r.status}</span>${icon('chevron-right',16)}</button>`;
    }).join('')}`:
    aiTab==='coverage'?`
      <div class="panel-note"><h2>AI rule coverage</h2><p>Unknown means a matching resource lacked a required field. Not assessed means no matching input was supplied for that rule.</p></div>
      ${coverageList(aiRules)}`:
    !covered.length?`<div class="empty">${icon('file-up',32)}<h3>No AI service configurations in this scan</h3><p>Import a supported AWS, Azure or Google Cloud export to evaluate these checks.</p><button class="btn" data-action="ai-guide">View examples</button></div>`:
    `<div class="table-top"><h2>AI findings <span class="count" id="count"></span></h2>
       <button class="mobile-status" data-action="menu" data-val="status">${filters.status||'All statuses'}${icon('chevron-down',14)}</button>${toolbar()}</div><div id="rows"></div>`;
  return heading('AI security',`${icon('layers',16)}<span class="crop">${esc(active.name)} · ${timeLabel(active.time,true)}</span>`,
    `<button class="btn" data-action="export">${icon('download',17)}Export report</button>${actions}`)+
    `<div class="ai-cards">
      <button class="card ai-stat" data-action="ai-tab" data-val="findings">
        <span class="tile violet">${icon('shield-alert',22)}</span>
        <span><b>${results.length}</b> AI findings<small>${urgent} high or critical · ${sum('passed')} checks passed</small></span>
      </button>
      <button class="card ai-stat" data-action="ai-tab" data-val="coverage">
        <span class="tile blue">${icon('scan-line',22)}</span>
        <span><b>${covered.length}<em>/${aiRules.length}</em></b> AI rules<small>${sum('unknown')} unknown results · ${aiRules.length-covered.length} rules not assessed</small></span>
      </button>
      <button class="card ai-stat" data-action="ai-tab" data-val="manual">
        <span class="tile teal">${icon('clipboard-check',22)}</span>
        <span><b>${completed}<em>/10</em></b> reviewed<small>${gaps} gaps recorded · ${10-completed} pending</small></span>
      </button>
    </div>
    ${active.warnings.length||active.unknowns.length?`<button data-action="warnings" class="coverage">${icon('triangle-alert',16)}Partial coverage · View input notes ${icon('chevron-right',16)}</button>`:''}
    <section class="card panel" id="results">
      <div class="ai-tabs">${[['findings','Findings'],['manual','Human review'],['coverage','Coverage']].map(([id,title])=>
        `<button data-action="ai-tab" data-val="${id}" aria-pressed="${aiTab===id}">${title}</button>`).join('')}
        <button class="text-button" aria-label="AI input guide" data-action="ai-guide">${icon('circle-question-mark',16)}<span>AI input guide</span></button>
      </div>${panel}
    </section>`;
}
function aiGuide(){
  modal('AI input guide',`<p class="intro">Review sanitized configuration JSON. No training records, chat histories, model files or API credentials are needed.</p>
    <div class="guide-list">${Object.entries(aiExamples).map(([p,items])=>`<details><summary>${environment(p)}${icon('chevron-down',16)}</summary>
       <p>${guides[p]}</p><pre>${esc(JSON.stringify(items,null,2))}</pre>
       <button class="text-button" data-action="ai-example" data-val="${p}">Try AI example ${icon('arrow-right',15)}</button>
    </details>`).join('')}</div>
    <p class="hint">A configuration describes one layer of protection. Confirm what is deployed, how data is used and how permissions are enforced in your application.</p>`,doneButton);
}
function manualDialog(id){
  const review=manualState(id),topic=Enterprise.manual.find(m=>m.id===id);
  modal('Human review',`
    <div class="rule-ref">OWASP ${id} · 2025</div>
    <h3 class="detail-title">${topic.title}</h3><p>${topic.question}</p>
    <div class="advice"><h3>${icon('clipboard-check',17)}Suggested evidence</h3><p>${topic.evidence}</p></div>
    <label class="field">Review decision<select id="manual-status">${decisions.map(v=>`<option ${review.status===v?'selected':''}>${v}</option>`).join('')}</select></label>
    <label class="field">Responsible team or owner<input id="owner" maxlength="100" placeholder="e.g. Platform security" value="${esc(review.owner)}" autocomplete="off"></label>
    <label class="field">Evidence reference or reason<textarea id="reference" maxlength="400" autocomplete="off" placeholder="Use a ticket ID or a short explanation.">${esc(review.reference)}</textarea></label>
    <p class="hint">Use a reference only. Keep secrets and personal data out of notes. Strata records your decision without validating the evidence or changing the pass rate.</p>
    <div id="validation" role="alert" hidden></div>`,
    cancelButton+`<button class="btn primary" data-action="manual-save" data-val="${id}">Save review</button>`,'drawer');
}
function saveManual(id){
  const status=byId('manual-status').value;
  const owner=byId('owner').value.trim(),reference=byId('reference').value.trim();
  if(status!=='Pending' && (!owner||!reference))return validation('Enter a responsible owner and a reference or reason for this decision.');
  (active.manual ||= {})[id]={status,owner,reference,reviewedAt:new Date().toISOString()};
  dialog.close();
  render();
  toast('Human review saved in this tab');
}

function prepareReport(data,masked){
  const review=Enterprise.manual.map(m=>({id:m.id,title:m.title,...manualState(m.id)}));
  const info={...data,version:active.version,redacted:masked,exportedAt:new Date().toISOString(),
    demo:data.demo||!!active.example,ruleCoverage:coverageRows(active),unknowns:active.unknowns,
    manualReview:review,reviewBasis:'Operator declarations using the OWASP Top 10 for LLM Applications 2025. Strata has not validated the evidence.'};
  if(!masked) return info;
  // Export only fixed catalog text, enumerated states and counters in masked mode.
  return {...info,name:'Configuration review',
    warnings:info.warnings.length?['The source scan contains input warnings. Review them locally.']:[],
    findings:info.findings.map(f=>({...rules[f.id],number:f.number,status:f.status,resource:'Hidden',source:'Hidden',context:'',evidence:'Hidden'})),
    unknowns:info.unknowns.map(({id,provider})=>({id,provider})),
    manualReview:review.map(({id,title,status,reviewedAt})=>({id,title,status,reviewedAt}))};
}
function assuranceReport(data){
  const used=data.ruleCoverage.filter(r=>r.passed+r.failed+r.unknown);
  const table=(head,rows)=>`<table style="width:100%;border-collapse:collapse;text-align:left;font-size:13px"><thead><tr>${head.map(h=>`<th style="padding:6px;background:#edf0ff">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(cols=>`<tr>${cols.map(c=>`<td style="padding:6px;border-bottom:1px solid #e2e6ef">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return `<section><h2>Full scan coverage</h2><p>Ruleset ${data.version} · ${used.length} of ${data.ruleCoverage.length} rules matched inputs · ${data.unknowns.length} unknown results</p>
    ${data.redacted?'<p>Identifiers, free text and evidence have been removed.</p>':''}
    ${table(['Rule','Control','Passed','Flagged','Unknown'],used.map(r=>[r.id,r.title,r.passed,r.failed,r.unknown]))}
    <p><b>Not assessed</b> · ${data.ruleCoverage.filter(r=>!(r.passed+r.failed+r.unknown)).map(r=>r.id).join(', ')||'None'}</p>
    ${data.unknowns.length&&!data.redacted?table(['Rule','Resource','Required evidence'],data.unknowns.map(u=>[u.id,u.resource,u.evidence])):''}
    <h2>AI application review</h2><p>${esc(data.reviewBasis)}</p>
    ${table(data.redacted?['Topic','Decision']:['Topic','Decision','Owner','Reference or reason'],data.manualReview.map(m=>[m.id+' · '+m.title,m.status,...(data.redacted?[]:[m.owner||'—',m.reference||'—'])]))}
    <p><small>Generated ${data.exportedAt}</small></p></section>`;
}
