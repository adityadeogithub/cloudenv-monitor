'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {openStore}=require('../server/store');
const {fixture,client,tenant}=require('./azure-fixture');
const {setup}=require('./auth-helper');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {setTimeout:sleep}=require('node:timers/promises');

function sandbox(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'strata-posture-'));
  const file=path.join(dir,'checks.sqlite');
  let db=openStore(file,'High');
  const id=randomUUID();
  const sub={id,checks:{}};
  const azure={connected:true,discovered:Date.now(),subscriptions:[sub]};
  t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true})});
  return {get db(){return db},sub,azure,read:()=>db.posture.snapshot(azure),
    restart(){db.close();db=openStore(file,'High')},
    collect(props,count=1,feed='ai'){
      const run=randomUUID(),meta={run,subscription:id,feed};
      const payload={id:'submitted-id',time:new Date().toISOString(),resource:'/subscriptions/'+id+'/accounts/test',
        configuration:{name:'service',type:'Microsoft.CognitiveServices/accounts',properties:props}};
      if(props){
        const reply=db.posture.receive('/assessment',{...meta,payload});
        assert.equal(reply.status,200);
      }
      const result=db.posture.receive('/complete',{...meta,count});
      if(result.status===200)sub.checks[feed]={run,status:'ok'};
      return result;
    }};
}
const risky={publicNetworkAccess:'Enabled',networkAcls:{defaultAction:'Allow'},disableLocalAuth:true,restrictOutboundNetworkAccess:true};
test('completed checks stay independent of alert acknowledgement, failed reads, gaps, remediation and recurrence',t=>{
  const f=sandbox(t);
  assert.equal(f.read().issues.length,0);
  const first=f.collect(risky);
  assert.equal(first.body.created,1);
  assert.deepEqual(f.read().issues.map(r=>r.rule),['AZ-AI-01']);
  assert.equal(f.read().batches[0].passed,2);
  assert.equal(f.read().batches[0].urgent,1);
  assert.equal(f.db.ack(first.id),1);
  assert.equal(f.read().issues.length,1);
  assert.equal(f.read().signals.length,0);
  assert.equal(f.collect(risky).body.created,0);
  assert.equal(f.collect({...risky,publicNetworkAccess:'Disabled'},2).status,422);
  assert.equal(f.read().issues.length,1);
  f.restart();
  assert.equal(f.read().issues.length,1);
  f.sub.checks.ai.stale=true;
  assert.equal(f.read().issues.length,0);
  assert.equal(f.read().batches[0].current,false);
  f.sub.checks.ai.stale=false;
  f.azure.error='Cannot discover';
  assert.equal(f.read().batches[0].current,false);
  delete f.azure.error;
  f.collect({...risky,publicNetworkAccess:'Disabled'});
  assert.equal(f.read().issues.length,0);
  assert.equal(f.collect(risky).body.created,1);
  assert.equal(f.db.list('all').totals.total,2);
  assert.equal(f.collect({disableLocalAuth:true}).body.created,0);
  assert.equal(f.read().batches[0].unknown,2);
  assert.ok(f.read().issues.every(r=>r.priority===4));
  f.collect(null,0);
  assert.equal(f.read().batches[0].records,0);
  assert.equal(f.read().issues.length,0);
  f.db.posture.expire(Date.now()+1);
  assert.equal(f.read().history.length,0);
});

test('coverage interruptions alert once after a minute, survive restart and recover without spoofing delivery',t=>{
  const f=sandbox(t),start=Date.now();
  const check=(state,seconds)=>f.db.posture.watch(state,start+seconds*1000);
  assert.deepEqual(check(null,0),[]);
  f.sub.checks.activity={status:'ok'};
  check(f.azure,1);
  f.sub.checks.activity.status='failed';
  assert.deepEqual(check(f.azure,2),[]);
  f.restart();
  assert.equal(check(f.azure,63).length,1);
  assert.equal(check(f.azure,124).length,0);
  assert.equal(f.db.list('open').feeds.length,0);
  assert.equal(f.db.next().source,'Monitoring coverage');
  f.sub.checks.activity.status='ok';
  check(f.azure,125);
  f.azure.subscriptions=[];
  check(f.azure,126);
  assert.equal(check(f.azure,187).length,1);
  check(null,188);
  assert.equal(check(null,249).length,1);
  check({connected:false},250);
  check(null,251);
  assert.deepEqual(check(null,312),[]);
});

test('posture and manual recheck require a session, include only verified worker collections and exclude credentials',async t=>{
  const f=await fixture();
  t.after(()=>f.close());
  const cookie=await setup(f.base,f.keys.viewer);
  const api=(route,method='GET',data,headers={cookie,Origin:f.base})=>fetch(f.base+'/api/'+route,{
    method,headers:{...headers,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});
  for(const [route,method] of [['posture','GET'],['azure/recheck','POST']]){
    assert.equal((await api(route,method,null,{'X-Strata-Key':f.keys.azure})).status,401);
  }
  assert.equal((await api('azure/recheck','POST',null,{cookie,Origin:'https://other.example'})).status,403);
  assert.equal((await api('azure/recheck','POST')).status,409);
  const secret='private-connect-fixture';
  assert.equal((await api('azure','POST',{tenant,client,secret})).status,200);
  let snapshot;
  for(let i=0;i<80;i++){
    snapshot=await (await api('posture')).json();
    if(snapshot.batches.filter(b=>b.current).length===5)break;
    await sleep(50);
  }
  assert.ok(!JSON.stringify(snapshot).includes(secret));
  const storage=snapshot.batches.find(b=>b.feed==='storage');
  assert.ok(storage.current);
  assert.equal(storage.unknown,3);
  assert.equal(storage.failed,1);
  assert.equal(snapshot.issues.find(i=>i.rule==='AZ-06').target,'example');
  assert.equal((await api('azure/recheck','POST')).status,202);
  assert.equal((await api('azure/recheck','POST')).status,429);
  assert.equal((await api('azure','DELETE')).status,200);
  const after=await (await api('posture')).json();
  assert.ok(after.history.length);
  assert.ok(!after.batches.some(b=>b.current));
  assert.deepEqual(after.issues,[]);
});
