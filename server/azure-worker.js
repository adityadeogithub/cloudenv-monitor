'use strict';
const {createHash}=require('node:crypto');
const {setTimeout:sleep}=require('node:timers/promises');
const {MIN,feeds,connector,parseConfig,identity,discover,checkTenant,SafeError}=require('./azure-client');
const {openVault}=require('./azure-vault');
const {call,listen}=require('./azure-ipc');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const safe=err=>err instanceof SafeError?err.message:'Request failed. Check Azure connectivity and the Strata services.';

function createWorker({vault,dir,request=fetch}) {
  let saved=vault.load(), current=null, busy=false;
  function snapshot(){
    const subscriptions=[];
    if (!current) return {connected:false,tenant:saved?.tenant||null,subscriptions};
    for (const [id,account] of current.accounts) {
      const checks={};
      for (const [name,source] of Object.entries(feeds)){
        const last=account.status[name];
        checks[name]=last?{...last,stale:Date.now()-last.at>source[2]+3*MIN}:{status:'pending'};
      }
      subscriptions.push({id,checks});
    }
    return {connected:true,tenant:saved.tenant,client:saved.client,subscriptions,
      error:current.error,discovered:current.discovered};
  }
  function session(config){
    const controller=new AbortController();
    const {signal}=controller;
    const timeout=ms=>AbortSignal.any([signal,AbortSignal.timeout(ms)]);
    const credential=identity(config,request,timeout);
    const accounts=new Map();
    const state={controller,accounts,error:null,discovered:null};
    const submit=(kind,body)=>call(dir,'ingest','POST','/'+kind,body,timeout(15000));
    async function refresh(){
      const ids=await discover(config,credential,request,timeout);
      signal.throwIfAborted();
      const allowed=new Set(ids);
      for(const id of accounts.keys()) if(!allowed.has(id)) accounts.delete(id);
      for(const subscription of ids) if(!accounts.has(subscription)){
        const client=connector({subscription,credential,request,hash,timeout,submit});
        accounts.set(subscription,{client,status:{},due:{}});
      }
      state.discovered=Date.now();
      state.error=ids.length?null:'No enabled subscriptions visible in this tenant. Check the Reader role assignment.';
    }
    async function run(){
      while (!signal.aborted) {
        if (!state.discovered || Date.now()-state.discovered>=10*MIN || state.error) {
          try {await refresh()} catch(err) {state.error=safe(err)}
          if (state.error) {await sleep(MIN,null,{signal});continue}
        }
        const jobs=[];
        for (const name of Object.keys(feeds)) for (const account of accounts.values()) {
          if (account.due[name]>Date.now()) continue;
          jobs.push(async()=>{
            let delay=feeds[name][2];
            try {
              const counts=await account.client.poll(name);
              account.status[name]={status:'ok',at:Date.now(),...counts};
            } catch(err){
              account.status[name]={status:'failed',at:Date.now(),error:safe(err)};
              delay=Math.max(err.wait||0,Math.min(delay,5*MIN));
            }
            account.due[name]=Date.now()+delay;
          });
        }
        let next=0;
        await Promise.all(Array.from({length:Math.min(6,jobs.length)},async()=>{
          while(!signal.aborted && next<jobs.length) await jobs[next++]();
        }));
        await sleep(5000,null,{signal});
      }
    }
    return Object.assign(state,{refresh,run});
  }
  function activate(next) {
    current?.controller.abort();
    current=next;
    if (next) next.run().catch(()=>{
      if (!next.controller.signal.aborted) next.error='Polling stopped. Restart the Azure worker.';
    });
  }
  if (saved?.secret) activate(session(parseConfig(saved)));

  async function handle(method,route,body) {
    if (route!=='/connection') return {status:404,body:{}};
    if (method==='GET') return {status:200,body:snapshot()};
    if (!['POST','DELETE'].includes(method)) return {status:405,body:{}};
    if (busy) return {status:409,body:{error:'A connection update is in progress.'}};
    busy=true;
    let candidate,timer;
    try {
      if (method==='DELETE') {
        // Keep the tenant binding so a new customer cannot inherit an existing inbox.
        if (saved) {
          vault.save({tenant:saved.tenant});
          saved={tenant:saved.tenant};
        }
        activate(null);
      } else {
        const config=parseConfig(body);
        checkTenant(saved,config);
        candidate=session(config);
        timer=setTimeout(()=>candidate.controller.abort(),55000);
        await candidate.refresh();
        if (candidate.error) throw new SafeError(candidate.error);
        // Failed rotations leave the existing worker and saved credentials intact.
        vault.save(config);
        saved=config;
        activate(candidate);
      }
      return {status:200,body:snapshot()};
    } catch(err){
      if (candidate && current!==candidate) candidate.controller.abort();
      return {status:err instanceof SafeError?422:503,body:{error:safe(err)}};
    } finally {clearTimeout(timer);busy=false}
  }
  return {handle,stop:()=>activate(null)};
}
async function start() {
  process.umask(0o077);
  const dir=process.env.STRATA_AZURE_IPC;
  if (process.argv[2]==='--health') {
    const res=await call(dir,'worker','GET','/connection');
    if (res.status!==200) process.exitCode=1;
    return;
  }
  const vault=openVault('/azure-data','/azure-keys',process.env.STRATA_AZURE_MASTER_KEY_FILE);
  const worker=createWorker({vault,dir});
  const close=await listen(dir,'worker',worker.handle);
  const stop=()=>{worker.stop();close().then(()=>process.exit(0))};
  process.once('SIGTERM',stop);
  process.once('SIGINT',stop);
  console.log('Azure worker ready.');
}
if (require.main===module) start().catch(()=>{
  console.error('Azure worker startup failed. Check the socket volume, connection storage and encryption key.');
  process.exitCode=1;
});
module.exports={createWorker};
