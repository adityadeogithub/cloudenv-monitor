'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {normalize,configuration}=require('../server/detect.js');
const {loadKeys}=require('../server/keys.js');
const {webhook}=require('../server/webhook.js');
const {openStore}=require('../server/store.js');
const {createServer}=require('../server/server.js');
const fixture=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/events/'+name+'.json')));
function tmp(t){
  const dir=fs.mkdtempSync(path.join(__dirname,'test-data-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('supported incident formats, severity and inactive suppression',()=>{
  for(const p of ['aws','azure','gcp']){
    const payload=fixture(p);
    const [a]=normalize(p,payload);
    assert.equal(a.level,'High');
    assert.deepEqual(a,normalize(p,payload)[0]);
    assert.throws(()=>normalize(p,{}));
  }
  const a=fixture('aws');a.detail.service.archived=true;
  const b=fixture('azure');b.data.essentials.monitorCondition='Resolved';
  const c=fixture('gcp');c.finding.state='INACTIVE';
  assert.deepEqual(normalize('aws',a),[]);
  assert.deepEqual(normalize('azure',b),[]);
  assert.deepEqual(normalize('gcp',c),[]);
  assert.equal(normalize('azure',{properties:{systemAlertId:'demo',severity:'High',alertDisplayName:'New incident'}})[0].level,'High');
  const finding={Id:'id1',Title:'Security alert',Severity:{Label:'CRITICAL'}};
  assert.equal(normalize('aws',{detail:{findings:[finding]}})[0].level,'Critical');
  assert.deepEqual(normalize('aws',{Findings:[{...finding,Workflow:{Status:'SUPPRESSED'}}]}),[]);
  const g=Buffer.from(JSON.stringify(fixture('gcp'))).toString('base64');
  assert.equal(normalize('gcp',{message:{data:g}})[0].level,'High');
});
test('flag sensitive successful changes and ignore failed operations',()=>{
  const base={eventSource:'cloudtrail.amazonaws.com',eventName:'StopLogging',eventID:'id1'};
  assert.equal(normalize('aws',base)[0].level,'Critical');
  assert.deepEqual(normalize('aws',{...base,errorCode:'Denied'}),[]);
  assert.deepEqual(normalize('aws',{...base,eventName:'ListTrails'}),[]);
  assert.equal(normalize('aws',{...base,eventName:'ConsoleLogin',responseElements:{ConsoleLogin:'Success'},userIdentity:{type:'Root'}})[0].level,'Critical');
  const azure={operationName:{value:'Microsoft.Authorization/roleAssignments/write'},status:{value:'Succeeded'}};
  assert.equal(normalize('azure',azure)[0].level,'High');
  assert.deepEqual(normalize('azure',{...azure,status:'Failed'}),[]);
  const gcp={protoPayload:{methodName:'google.iam.admin.v1.CreateServiceAccountKey'}};
  assert.equal(normalize('gcp',gcp)[0].level,'High');
  assert.deepEqual(normalize('gcp',{protoPayload:{...gcp.protoPayload,status:{code:7}}}),[]);
  const policy={methodName:'SetIamPolicy',request:{policy:{bindings:[{members:['allUsers']}]}}};
  assert.equal(normalize('gcp',{protoPayload:policy})[0].level,'Critical');
});
test('configuration alerts use review rules and incomplete coverage warnings',()=>{
  const a=fixture('azure-configuration');
  assert.equal(configuration('azure',a)[0].source,'Configuration · AZ-10');
  a.configuration.properties.enablePurgeProtection=true;
  assert.deepEqual(configuration('azure',a),[]);
  delete a.configuration.properties.publicNetworkAccess;
  assert.equal(configuration('azure',a)[0].source,'Configuration · COVERAGE');
  assert.throws(()=>configuration('aws',a));
  assert.throws(()=>configuration('azure',{}));
});
test('persisted keys, role isolation and safe JSON handling',async t=>{
  const dir=tmp(t),keys=loadKeys(dir);
  assert.equal(new Set(Object.values(keys)).size,4);
  assert.deepEqual(loadKeys(dir),keys);
  const app=createServer({dir,html:'test',keys});
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  t.after(()=>app.close());
  const base='http://127.0.0.1:'+app.server.address().port;
  const cookie=await require('./auth-helper').setup(base,keys.viewer);
  const send=(path,role,body,contentType='application/json')=>fetch(base+'/api/'+path,{
    method:body!==undefined?'POST':'GET',
    headers:{...(role==='viewer'?{Cookie:cookie,Origin:base}:role==='aws'?{'X-Strata-Key':keys.aws}:{Authorization:'Bearer '+(keys[role]||'')}),'Content-Type':contentType},body});
  const payload=JSON.stringify({...fixture('aws'),irrelevant:'should-not-persist'});
  assert.equal((await send('events/aws','viewer',payload)).status,401);
  assert.equal((await send('events/aws','gcp',payload)).status,401);
  assert.equal((await send('alerts','aws')).status,401);
  assert.equal((await send('stream',null)).status,401);
  assert.equal((await send('events/aws','aws','{')).status,400);
  assert.equal((await send('events/aws','aws','{}')).status,422);
  assert.equal((await send('events/aws','aws','{}','text/plain')).status,415);
  assert.equal((await send('events/aws','aws','a'.repeat(1048577))).status,413);
  assert.equal((await (await send('events/aws','aws',payload)).json()).created,1);
  assert.equal((await (await send('events/aws','aws',payload)).json()).duplicates,1);
  const result=await (await send('alerts','viewer')).json();
  assert.equal(result.totals.open,1);
  assert.ok(!JSON.stringify(result).includes('should-not-persist'));
  assert.equal((await send('alerts/1/ack','aws','')).status,401);
  assert.equal((await send('alerts/1/ack','viewer','')).status,200);
  assert.equal((await (await send('alerts?state=open','viewer')).json()).alerts.length,0);
  assert.equal((await send('test','viewer','')).status,200);
  assert.equal((await (await send('alerts','viewer')).json()).totals.total,2);
});
test('durable outbox, retries, retention, acknowledgement and paging',t=>{
  const file=path.join(tmp(t),'alerts.db');
  let db=openStore(file,'High');
  const data=fixture('aws');
  for(let i=0;i<53;i++){
    data.detail.id='finding-'+i;
    db.put('aws','events',normalize('aws',data));
  }
  const before=db.list('open','aws',0,{limit:50});
  assert.equal(before.more,true);
  assert.equal(db.list('open','aws',before.alerts.at(-1).id).alerts.length,3);
  const {id}=db.next();
  db.ack(id);
  db.finish(id,false,0);
  db.close();
  db=openStore(file,'High');
  assert.equal(db.list('open').totals.open,52);
  assert.equal(db.list('acknowledged').alerts[0].attempts,1);
  db.finish(id,false,5);
  assert.equal(db.list('all').totals.failed,1);
  assert.equal(db.retry(id),1);
  db.finish(id,true,0);
  assert.equal(db.list('acknowledged').alerts[0].delivery,'delivered');
  assert.equal(db.expire(Date.now()+1000),53);
  db.close();
});
test('webhook limits data, requires TLS and does not follow redirects',async()=>{
  assert.throws(()=>webhook('http://example.invalid'));
  assert.equal(webhook(''),null);
  const stub=webhook('https://example.invalid','High',async (url,options)=>{
    assert.equal(options.redirect,'error');
    assert.ok(options.headers['Idempotency-Key']);
    assert.ok(!options.body.includes('PRIVATE'));
    return {ok:true};
  });
  assert.equal(await stub.send({id:1,provider:'aws',level:'High',source:'GuardDuty',title:'PRIVATE',received:Date.now()}),true);
});
test('server delivers new high alerts once through a stub, skips simulations',async t=>{
  const dir=tmp(t),keys=loadKeys(dir),rows=[];
  const app=createServer({dir,keys,html:'test',hook:{threshold:'High',async send(row){rows.push(row);return true}}});
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  t.after(()=>app.close());
  const base='http://127.0.0.1:'+app.server.address().port+'/api/';
  const origin=new URL(base).origin;
  const cookie=await require('./auth-helper').setup(origin,keys.viewer);
  const post=(route,role,payload)=>fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json',...(role==='viewer'?{Cookie:cookie,Origin:origin}:{Authorization:'Bearer '+keys[role]})},body:JSON.stringify(payload)});
  const event=fixture('aws');
  assert.equal((await post('test','viewer',{})).status,200);
  await post('events/aws','aws',event);
  await post('events/aws','aws',event);
  event.detail.id='different';
  event.detail.severity=1;
  await post('events/aws','aws',event);
  assert.equal(rows.length,1);
  assert.equal(rows[0].level,'High');
});
test('Entra ID flags successful risky sign-ins without retaining personal data',()=>{
  const r={id:'example',riskLevelDuringSignIn:'high',status:{errorCode:0},userId:'employee-id',userPrincipalName:'sensitive@example.com'};
  assert.equal(normalize('azure',r)[0].level,'High');
  assert.ok(!JSON.stringify(normalize('azure',r)).includes('sensitive'));
  assert.equal(normalize('azure',{records:[{category:'SignInLogs',properties:r}]})[0].resource,'employee-id');
  assert.deepEqual(normalize('azure',{...r,status:{errorCode:1}}),[]);
  assert.deepEqual(normalize('azure',{...r,riskState:'remediated'}),[]);
});

test('inbox filters before paging, uses exact counts and validates sort, priority and limits',async t=>{
  const dir=tmp(t),keys=loadKeys(dir);
  const store=openStore(path.join(dir,'alerts.sqlite'));
  const seed=Array.from({length:256},(_,i)=>({
    fingerprint:'inbox-'+i,provider:i%3?'aws':'azure',source:'Fixture',title:'Review '+i,
    resource:'Inventory '+(i%8),eventId:String(i),action:'Review',observed:null,
    level:['Critical','High','Medium','Low'][i%4]
  }));
  const ids=store.put('aws','events',seed);
  store.ack(ids[0]);
  const app=createServer({dir,html:'test',keys});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await app.close();store.close()});
  const base='http://127.0.0.1:'+app.server.address().port;
  const cookie=await require('./auth-helper').setup(base,keys.viewer);
  async function page(params,expected=200){
    const res=await fetch(base+'/api/alerts?'+new URLSearchParams({state:'open',...params}),{headers:{cookie}});
    assert.equal(res.status,expected);
    return res.json();
  }
  const first=await page({});
  assert.deepEqual([first.page,first.pages,first.matched,first.alerts.length],[1,26,255,10]);
  assert.equal(first.priorities.Critical.count,63);
  assert.equal(first.priorities.Critical.daily.reduce((a,b)=>a+b,0),63);
  assert.deepEqual((await page({page:999})).alerts.map(a=>a.id),[6,5,4,3,2]);
  for(const limit of [10,20,50]){
    const filtered=await page({priority:'Medium',limit});
    assert.equal(filtered.matched,64);
    assert.equal(filtered.alerts.length,limit);
    assert.ok(filtered.alerts.every(a=>a.level==='Medium'));
  }
  const combined=await page({priority:'Low',provider:'azure',q:'inventory 3',sort:'oldest'});
  assert.equal(combined.matched,seed.filter(a=>a.provider==='azure'&&a.resource==='Inventory 3').length);
  assert.equal(combined.alerts[0].id,4);
  assert.equal((await page({priority:'Critical',state:'acknowledged'})).matched,1);
  assert.equal((await page({sort:'highest'})).alerts[0].level,'Critical');
  assert.equal((await page({sort:'lowest'})).alerts[0].level,'Low');
  assert.equal((await page({q:'%'})).matched,0);
  for(const invalid of [{page:0},{page:1.5},{limit:51},{limit:-1},{until:-2},{priority:'Urgent'},{sort:'random'},{q:'a'.repeat(129)}])
    await page(invalid,400);
  store.put('aws','events',[{...seed[0],fingerprint:'new-inbox'}]);
  const next=await page({page:2,until:first.totals.latest});
  assert.equal(next.alerts[0].id,first.alerts.at(-1).id-1);
  assert.equal(next.matched,255);
  assert.equal(next.totals.open,256);
  for(const id of ids.slice(1,6))store.ack(id);
  const last=await page({page:26,until:first.totals.latest});
  assert.deepEqual([last.page,last.pages,last.alerts.length],[25,25,10]);
});
