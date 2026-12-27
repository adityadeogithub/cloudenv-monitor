'use strict';
const {DatabaseSync}=require('node:sqlite');
const {levels}=require('../src/review.js');
const publicColumns='id, provider, source, observed, level, title, resource, action, eventId, received, acknowledged, delivery, attempts';
function openStore(file,threshold){
  const db=new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=4000;');
  db.exec([
    'CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, fingerprint TEXT UNIQUE NOT NULL, provider TEXT NOT NULL, source TEXT NOT NULL, observed TEXT, level TEXT NOT NULL, title TEXT NOT NULL, resource TEXT NOT NULL, action TEXT NOT NULL, eventId TEXT NOT NULL, received INTEGER NOT NULL, acknowledged INTEGER, delivery TEXT NOT NULL, attempts INTEGER DEFAULT 0, due INTEGER)',
    'CREATE INDEX IF NOT EXISTS deliveries ON alerts(delivery,due)',
    'CREATE INDEX IF NOT EXISTS expiry ON alerts(received)',
    'CREATE INDEX IF NOT EXISTS open_alerts ON alerts(acknowledged,provider,id)',
    'CREATE INDEX IF NOT EXISTS priority_alerts ON alerts(level,id)',
    'CREATE TABLE IF NOT EXISTS feeds (provider TEXT NOT NULL, kind TEXT NOT NULL, received INTEGER NOT NULL, events INTEGER NOT NULL, PRIMARY KEY(provider,kind))'
  ].join(';'));
  const insert=db.prepare('INSERT INTO alerts(fingerprint,provider,source,observed,level,title,resource,action,eventId,received,delivery,due) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(fingerprint) DO NOTHING');
  const touched=db.prepare('INSERT INTO feeds(provider,kind,received,events) VALUES(?,?,?,1) ON CONFLICT(provider,kind) DO UPDATE SET received=excluded.received,events=events+1');
  function put(provider,kind,list,commit){
    const now=Date.now();
    const ids=[];
    db.exec('BEGIN IMMEDIATE');
    try{
      for(const a of list){
        const delivery=kind==='test'?'test':!threshold?'off':levels.indexOf(a.level)<=levels.indexOf(threshold)?'queued':'below threshold';
        const result=insert.run(a.fingerprint,a.provider,a.source,a.observed,a.level,a.title,a.resource,a.action,a.eventId,now,delivery,now);
        if(result.changes)ids.push(result.lastInsertRowid);
      }
      if(kind!=='test'&&kind!=='health')touched.run(provider,kind,now);
      if(commit)commit();
      db.exec('COMMIT');
      return ids;
    }catch(error){db.exec('ROLLBACK');throw error}
  }
  function list(state,provider,before,{priority='',page=1,limit=10,sort='newest',search='',until=0}={}) {
    const clauses=[],params=[];
    if(state==='open')clauses.push('acknowledged IS NULL');
    if(state==='acknowledged')clauses.push('acknowledged IS NOT NULL');
    if(provider){clauses.push('provider=?');params.push(provider)}
    if(priority){clauses.push('level=?');params.push(priority)}
    if(search){
      clauses.push("instr(lower(title||' '||resource||' '||source||' #'||id),lower(?))>0");
      params.push(search);
    }
    // While browsing older pages, keep newer arrivals from shifting the rows.
    if(until){clauses.push('id<=?');params.push(until)}
    if(before){clauses.push('id<?');params.push(before)}
    const where=clauses.length?' WHERE '+clauses.join(' AND '):'';
    const matched=db.prepare('SELECT COUNT(*) AS n FROM alerts'+where).get(...params).n;
    const pages=Math.max(1,Math.ceil(matched/limit));
    page=Math.min(page,pages);
    const rank="CASE level WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END";
    const order=sort==='highest'?rank+' ASC,id DESC':sort==='lowest'?rank+' DESC,id DESC':sort==='oldest'?'id ASC':'id DESC';
    const alerts=db.prepare('SELECT '+publicColumns+' FROM alerts'+where+' ORDER BY '+order+' LIMIT ? OFFSET ?')
      .all(...params,limit,(page-1)*limit);
    const totals=db.prepare("SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE acknowledged IS NULL) AS open, COUNT(*) FILTER (WHERE acknowledged IS NULL AND level IN ('High','Critical')) AS urgent, COUNT(*) FILTER (WHERE delivery='failed') AS failed, COUNT(*) FILTER (WHERE delivery='queued') AS queued, COALESCE(MAX(id),0) AS latest FROM alerts").get();
    // Group open alerts by receipt date in UTC. Older records only contribute to the totals.
    const today=Math.floor(Date.now()/86400000);
    const priorities=Object.fromEntries(levels.map(level=>[level,{count:0,daily:Array(14).fill(0)}]));
    const groups=db.prepare('SELECT level,MAX(-1,received/86400000-?) AS bucket,COUNT(*) AS n FROM alerts WHERE acknowledged IS NULL GROUP BY level,bucket').all(today-13);
    for(const {level,bucket,n} of groups){
      priorities[level].count+=n;
      if(bucket>=0&&bucket<14)priorities[level].daily[bucket]=n;
    }
    return {alerts,matched,page,pages,limit,more:page<pages,totals,priorities,threshold:threshold||null,feeds:db.prepare('SELECT * FROM feeds').all()};
  }
  return {
    put,list,posture:require('./posture').postureStore(db,put),
    ack:id=>db.prepare('UPDATE alerts SET acknowledged=COALESCE(acknowledged,?) WHERE id=?').run(Date.now(),id).changes,
    next:()=>db.prepare("SELECT id,level,provider,source,received,attempts FROM alerts WHERE delivery='queued' AND due<=? ORDER BY due,id LIMIT 1").get(Date.now()),
    finish(id,ok,prior){
      const attempt=prior+1;
      const next=Date.now()+[5000,30000,120000,600000,3600000,0][prior];
      db.prepare('UPDATE alerts SET delivery=?, attempts=?, due=? WHERE id=?').run(ok?'delivered':attempt>=6?'failed':'queued',attempt,next,id);
    },
    retry:id=>db.prepare("UPDATE alerts SET delivery='queued',due=?,attempts=0 WHERE id=? AND delivery='failed'").run(Date.now(),id).changes,
    expire:cutoff=>db.prepare('DELETE FROM alerts WHERE received<?').run(cutoff).changes,
    health:()=>db.prepare('SELECT id FROM alerts LIMIT 1').get(),
    close:()=>db.close()
  };
}
module.exports={openStore};
