'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {createServer}=require('../server/server');
const {loadKeys}=require('../server/keys');
const {openAccount}=require('../server/account');
const hour=3600000;
const credentials=()=>({username:'operator.test',password:randomUUID()});
const cookieOnly=value=>value.split(';')[0];
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'strata-sign-in-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {dir,keys:loadKeys(dir)};
}

test('private dashboard requires enrollment and a session, logout closes the live stream',async t=>{
  const {dir,keys}=fixture(t),user=credentials();
  const app=createServer({dir,keys,html:'private dashboard',loginHtml:'account __ACCOUNT_MODE__'});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  t.after(()=>app.close());
  const base='http://127.0.0.1:'+app.server.address().port;
  const get=(route,cookie='')=>fetch(base+route,{headers:{cookie},signal:AbortSignal.timeout(10000)});
  const post=(route,data={},cookie='',origin=base)=>fetch(base+'/api/'+route,{method:'POST',
    headers:{cookie,origin,'Content-Type':'application/json'},body:JSON.stringify(data)});
  assert.equal(await (await get('/')).text(),'account setup');
  for(const route of ['/api/alerts','/api/azure','/api/stream']){
    assert.equal((await get(route)).status,401);
    assert.equal((await fetch(base+route,{headers:{Authorization:'Bearer '+keys.viewer}})).status,401);
  }
  const input={...user,setupKey:keys.viewer};
  assert.equal((await post('auth/setup',input,'','https://other.example')).status,403);
  assert.equal((await post('auth/setup',{...user,setupKey:keys.aws})).status,401);
  assert.equal((await post('auth/setup',{...input,password:'short'})).status,400);
  assert.equal((await post('auth/setup',{...input,username:'a b'})).status,400);
  const first=await post('auth/setup',input);
  assert.equal(first.status,200);
  const header=first.headers.get('set-cookie');
  assert.match(header,/HttpOnly; SameSite=Strict/);
  assert.doesNotMatch(header,/Max-Age/);
  const cookie=cookieOnly(header);
  assert.equal((await post('auth/setup',input)).status,409);
  assert.equal((await post('auth/login',{...user,password:randomUUID()})).status,401);
  assert.equal(await (await get('/index.html')).text(),'account login');
  assert.equal(await (await get('/',cookie)).text(),'private dashboard');
  assert.equal((await fetch(base+'/api/alerts',{headers:{'X-Strata-Key':keys.viewer}})).status,401);
  assert.equal((await get('/api/alerts',cookie)).status,200);
  assert.equal((await post('test',{},cookie,'null')).status,403);
  assert.equal((await post('events/aws',{},cookie)).status,401);
  const stream=await get('/api/stream',cookie);
  assert.equal(stream.status,200);
  assert.equal((await post('auth/logout',{},cookie,'https://other.example')).status,403);
  const logout=await post('auth/logout',{},cookie);
  assert.equal(logout.status,200);
  assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
  assert.match(await stream.text(),/"ready"/);
  assert.equal((await get('/api/alerts',cookie)).status,401);
  assert.equal(await (await get('/',cookie)).text(),'account login');
});

test('secure cookies, restart persistence, host binding, expiry and reset from a second process',async t=>{
  const {dir,keys}=fixture(t),user=credentials(),host='dashboard.example';
  let now=Date.now();
  const open=()=>openAccount(dir,keys.viewer,()=>now);
  let account=open();
  t.after(()=>account.close());
  const first=await account.authenticate('setup',{...user,setupKey:keys.viewer},host,true);
  const headers=(login,domain=host)=>({headers:{host:domain,cookie:cookieOnly(login.cookie)}});
  assert.match(first.cookie,/^__Host-strata=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Secure$/);
  assert.equal(account.identify(headers(first,'other.example')),null);
  const remembered=await account.authenticate('login',{...user,remember:true},host,true);
  assert.match(remembered.cookie,/Max-Age=2592000/);
  account.close();
  const file=fs.readFileSync(path.join(dir,'account.sqlite'));
  for(const value of [user.password,keys.viewer,cookieOnly(remembered.cookie).split('=')[1]])assert.ok(!file.includes(value));
  account=open();
  assert.equal(account.setupRequired(),false);
  assert.ok(account.identify(headers(first)));
  now+=12*hour;
  assert.equal(account.identify(headers(first)),null);
  assert.ok(account.identify(headers(remembered)));
  now+=(30*24-12)*hour;
  assert.equal(account.identify(headers(remembered)),null);
  const current=await account.authenticate('login',user,host,true);
  assert.ok(account.identify(headers(current)));
  const setupKey=execFileSync(process.execPath,[require.resolve('../server/account'),'reset'],
    {encoding:'utf8',env:{...process.env,STRATA_DATA:dir}}).trim().split('\n').at(-1);
  assert.equal(account.identify(headers(current)),null);
  assert.equal(account.setupRequired(),true);
  assert.equal((await account.authenticate('setup',{...user,setupKey:keys.viewer},host,true)).status,401);
  const changed={...credentials(),setupKey};
  assert.equal((await account.authenticate('setup',changed,host,true)).status,200);
  assert.equal((await account.authenticate('setup',changed,host,true)).status,409);
  assert.equal((await account.authenticate('login',user,host,true)).status,401);
  assert.equal((await account.authenticate('login',changed,host,true)).status,200);
});

test('failed attempts are throttled across restarts and expire after 30 seconds',async t=>{
  const {dir,keys}=fixture(t),user=credentials();
  let now=Date.now();
  const open=()=>openAccount(dir,keys.viewer,()=>now);
  let account=open();
  t.after(()=>account.close());
  for(let i=0;i<5;i++)assert.equal((await account.authenticate('setup',user,'localhost',false)).status,401);
  account.close();
  account=open();
  const enroll=()=>account.authenticate('setup',{...user,setupKey:keys.viewer},'localhost',false);
  assert.equal((await enroll()).status,429);
  now+=30000;
  assert.equal((await enroll()).status,200);
});
