'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {setTimeout:sleep}=require('node:timers/promises');
const {fixture,client,tenant}=require('./azure-fixture');
const {openVault}=require('../server/azure-vault');

test('Azure API, encrypted credentials, alert delivery, restart, rotation and isolation',async t=>{
  const f=await fixture();
  t.after(f.close);
  const cookie=await require('./auth-helper').setup(f.base,f.keys.viewer);
  const config={tenant,client,secret:'test-only-azure-secret+&='};
  async function api(method='GET',body,role='viewer',origin=f.base,status=200){
    const r=await fetch(f.base+'/api/azure',{method,body:body?JSON.stringify(body):undefined,
      headers:{Origin:origin,...(role==='viewer'?{Cookie:cookie}:{Authorization:'Bearer '+f.keys[role]}),'Content-Type':'application/json'}});
    const text=await r.text();
    assert.equal(r.status,status);
    assert.ok(!text.includes(config.secret)&&!text.includes('fake-token'));
    return JSON.parse(text);
  }
  const alerts=async()=> (await (await fetch(f.base+'/api/alerts',{headers:{Cookie:cookie}})).json()).alerts;
  assert.equal((await api()).connected,false);
  await api('GET',null,'azure',f.base,401);
  await api('POST',config,'viewer','http://untrusted.invalid',403);
  await api('POST',{tenant},'viewer',f.base,422);
  await api('POST',{...config,secret:'empty'},'viewer',f.base,422);
  assert.equal((await api()).connected,false);
  assert.equal((await api('POST',config)).connected,true);
  const ciphertext=()=>fs.readFileSync(f.dir+'/connection.enc');
  assert.equal(ciphertext().includes(config.secret),false);
  const original=ciphertext();
  async function check(){
    for(let i=0;i<80;i++){
      const report=(await api()).subscriptions[0];
      if(report&&Object.values(report.checks).every(c=>c.status!=='pending')){
        assert.equal(report.checks.ml.error,'Azure HTTP 403');
        assert.equal(report.checks.inventory.total,1);
        assert.equal(report.checks.storage.status,'ok');
        assert.deepEqual((await alerts()).map(r=>r.source).sort(),['Azure Activity','Configuration · AZ-06']);
        return;
      }
      await sleep(25);
    }
    assert.fail('Worker did not finish');
  }
  await check();
  await api('POST',{...config,secret:'wrong'},'viewer',f.base,422);
  assert.deepEqual(original,ciphertext());
  await f.restart();
  await check();
  await api('POST',{...config,secret:'rotated'});
  assert.notDeepEqual(original,ciphertext());
  await check();
  assert.equal((await api('DELETE')).connected,false);
  await f.restart();
  assert.equal((await api()).connected,false);
  const vault=openVault(f.dir,f.dir);
  assert.deepEqual(vault.load(),{tenant});
  await api('POST',{...config,tenant:client},'viewer',f.base,422);
  const data=ciphertext();data[29]^=1;
  fs.writeFileSync(f.dir+'/connection.enc',data);
  assert.throws(()=>vault.load());
});
