'use strict';
const {createHash,randomUUID}=require('node:crypto');
const {evaluate}=require('./detect');
const {levels}=require('../src/review');
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const feeds=['assignments','roles','storage','vaults','ai','ml'];
const clip=(s,n=240)=>String(s||'').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,n);
const digest=s=>createHash('sha256').update(s).digest('hex');
const fields='run,subscription,feed,at,records,passed,failed,unknown,urgent';
const cap=5000;

function postureStore(db,put){
  db.exec(`
    CREATE TABLE IF NOT EXISTS coverage_watch (
      scope TEXT PRIMARY KEY,problem TEXT,since INTEGER,notified INTEGER);
    CREATE TABLE IF NOT EXISTS staged_checks (
      run TEXT,subscription TEXT,feed TEXT,resource TEXT,at INTEGER,passed INTEGER,issues TEXT,
      PRIMARY KEY(run,resource));
    CREATE TABLE IF NOT EXISTS collections (
      run TEXT PRIMARY KEY,subscription TEXT,feed TEXT,at INTEGER,records INTEGER,passed INTEGER,
      failed INTEGER,unknown INTEGER,urgent INTEGER,latest INTEGER);
    CREATE UNIQUE INDEX IF NOT EXISTS heads ON collections(subscription,feed) WHERE latest=1;
    CREATE INDEX IF NOT EXISTS collection_time ON collections(at);
    CREATE TABLE IF NOT EXISTS issues (
      run TEXT,identity TEXT,rule TEXT,priority INTEGER,resource TEXT,target TEXT,evidence TEXT,
      PRIMARY KEY(run,identity));
  `);
  const insert=db.prepare('INSERT INTO staged_checks VALUES(?,?,?,?,?,?,?)');
  const save=db.prepare('INSERT INTO issues VALUES(?,?,?,?,?,?,?)');
  const stageRows=db.prepare('SELECT resource,passed,issues FROM staged_checks WHERE run=? AND subscription=? AND feed=?');
  const previous=db.prepare('SELECT run FROM collections WHERE subscription=? AND feed=? AND latest=1');
  const bad={status:422,body:{error:'Invalid assessment record'}};
  const accepted=created=>({status:200,body:{accepted:true,created}});
  function receive(route,data){
    const {run,subscription,feed,payload,count}=data||{};
    if(!uuid.test(run)||!uuid.test(subscription)||!feeds.includes(feed))return bad;
    const now=Date.now();
    if(route==='/assessment'){
      if(typeof payload?.resource!=='string'||!payload.resource||payload.resource.length>2048)return bad;
      let report,events;
      try{({report,events}=evaluate('azure',payload))}catch{return bad}
      // No raw configuration, prompts, tenant credentials or returned access tokens are stored.
      const issues=report.findings.map((f,i)=>({
        rule:f.id,priority:levels.indexOf(f.severity),target:clip(f.resource),
        evidence:clip([f.evidence,f.context].filter(Boolean).join(' · '),500),event:events[i]
      }));
      for(const f of report.unknowns)issues.push({rule:f.id,priority:4,target:clip(f.resource),evidence:clip(f.evidence)});
      if(report.warnings.length)issues.push({rule:'COVERAGE',priority:4,target:'Incomplete input',evidence:clip(report.warnings.join(' '))});
      // Storage only evaluates fields that were explicitly returned by ARM.
      if(feed==='storage')for(const id of ['AZ-05','AZ-06','AZ-07','AZ-09']){
        if(!report.coverage[id])issues.push({rule:id,priority:4,target:clip(payload.configuration.name),evidence:'The required storage setting was missing or unsupported.'});
      }
      insert.run(run,subscription,feed,clip(payload.resource,2048),now,report.total-report.findings.length,JSON.stringify(issues));
      return accepted(0);
    }
    if(route!=='/complete'||!Number.isSafeInteger(count)||count<0)return bad;
    const records=stageRows.all(run,subscription,feed);
    if(records.length!==count)return bad;
    const prev=previous.get(subscription,feed);
    const prior=new Set(prev?db.prepare('SELECT identity FROM issues WHERE run=? AND priority<4').all(prev.run).map(r=>r.identity):[]);
    const rows=[],events=[];
    let passed=0,failed=0,unknown=0,urgent=0;
    for(const item of records){
      passed+=item.passed;
      const occurrences=new Map();
      for(const issue of JSON.parse(item.issues)){
        const {rule,target,evidence,priority,event}=issue;
        const key=rule+'|'+target;
        const index=occurrences.get(key)||0;
        occurrences.set(key,index+1);
        const identity=digest(JSON.stringify([item.resource.toLowerCase(),key,index]));
        rows.push([run,identity,rule,priority,item.resource,target,evidence]);
        if(priority===4){unknown++;continue}
        failed++;
        if(priority<2)urgent++;
        if(!prior.has(identity)){
          // Keep legacy fingerprints on first upgrade. A recurrence after a clean run alerts again.
          if(prev)event.fingerprint=digest(run+identity);
          events.push(event);
        }
      }
    }
    const ids=put('azure','config',events,()=>{
      if(prev){
        db.prepare('UPDATE collections SET latest=0 WHERE run=?').run(prev.run);
        db.prepare('DELETE FROM issues WHERE run=?').run(prev.run);
      }
      db.prepare('INSERT INTO collections VALUES(?,?,?,?,?,?,?,?,?,1)').run(run,subscription,feed,now,count,passed,failed,unknown,urgent);
      for(const row of rows)save.run(...row);
      db.prepare('DELETE FROM staged_checks WHERE run=?').run(run);
    });
    const result=accepted(ids.length);
    result.id=ids.at(-1);
    return result;
  }
  // This runs even with no browser session. Only confirmed interruptions enter the outbox.
  function watch(azure,now=Date.now()){
    const known=new Map(db.prepare('SELECT * FROM coverage_watch').all().map(s=>[s.scope,s]));
    if(azure&&!azure.connected){
      if(known.size)db.exec('DELETE FROM coverage_watch');
      return [];
    }
    if(!azure&&!known.size&&!previouslyConnected())return [];
    const updates=[],events=[];
    function check(scope,problem){
      const old=known.get(scope);
      if(old&&old.problem===problem&&(!problem||old.notified))return;
      const since=old?.problem===problem?old.since:now;
      const notify=!!problem&&now-since>=60000;
      updates.push([scope,problem,since,Number(notify)]);
      if(notify){
        const id=randomUUID();
        events.push({fingerprint:id,eventId:id,provider:'azure',level:'High',source:'Monitoring coverage',
          observed:new Date(since).toISOString(),resource:scope==='tenant'?'Azure connection':scope,
          title:problem,action:'Check the Azure worker, app credential expiry, subscription visibility and Reader access. Review logs for the interval with missing telemetry.'});
      }
    }
    check('tenant',!azure?'Azure monitoring worker unreachable':azure.error?'Azure subscription discovery interrupted':'');
    if(azure?.discovered&&!azure.error){
      const visible=new Set(azure.subscriptions.map(s=>s.id));
      for(const scope of known.keys())if(scope!=='tenant'&&!visible.has(scope))check(scope,'Previously monitored subscription no longer visible');
      for(const s of azure.subscriptions){
        const failed=Object.entries(s.checks).filter(([,c])=>c.stale||c.status==='failed').map(([k])=>k);
        const pending=Object.values(s.checks).some(c=>c.status==='pending');
        if(pending&&!failed.length&&known.has(s.id))continue;
        check(s.id,failed.length?'Azure collection interrupted · '+failed.join(', '):'');
      }
    }
    if(!updates.length)return [];
    return put('azure','health',events,()=>{
      const saveWatch=db.prepare('INSERT OR REPLACE INTO coverage_watch VALUES(?,?,?,?)');
      for(const row of updates)saveWatch.run(...row);
    });
  }
  function previouslyConnected(){return !!db.prepare('SELECT 1 FROM collections LIMIT 1').get()}
  function snapshot(azure){
    const subscriptions=new Map(azure.subscriptions.map(s=>[s.id,s]));
    const batches=db.prepare('SELECT '+fields+' FROM collections WHERE latest=1 ORDER BY at DESC').all();
    for(const b of batches){
      const check=subscriptions.get(b.subscription)?.checks[b.feed];
      b.current=!!(azure.connected&&!azure.error&&check?.run===b.run&&check.status==='ok'&&!check.stale);
    }
    const current=batches.filter(b=>b.current);
    const ids=JSON.stringify(current.map(b=>b.run));
    const issues=db.prepare(`SELECT run,rule,priority,resource,target,evidence FROM issues
      WHERE run IN (SELECT value FROM json_each(?))
      ORDER BY priority,rule,resource,identity LIMIT ?`).all(ids,cap);
    const history=db.prepare('SELECT '+fields+' FROM collections ORDER BY at DESC,rowid DESC LIMIT 200').all();
    const signals=db.prepare(`SELECT provider,count(*) AS open,
      count(*) FILTER (WHERE level IN ('Critical','High')) AS urgent,
      count(*) FILTER (WHERE source LIKE 'Configuration%') AS configuration
      FROM alerts WHERE acknowledged IS NULL AND provider!='test' GROUP BY provider`).all();
    return {azure,batches,issues,history,signals,cap,at:Date.now(),
      truncated:current.reduce((n,b)=>n+b.failed+b.unknown,0)>issues.length};
  }
  function expire(cutoff){
    db.prepare('DELETE FROM staged_checks WHERE at<?').run(Date.now()-86400000);
    db.prepare('DELETE FROM issues WHERE run IN (SELECT run FROM collections WHERE at<?)').run(cutoff);
    db.prepare('DELETE FROM collections WHERE at<?').run(cutoff);
  }
  return {receive,snapshot,expire,watch};
}
module.exports={postureStore};
