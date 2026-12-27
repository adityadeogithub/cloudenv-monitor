'use strict';
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID,timingSafeEqual}=require('node:crypto');
const {openAccount}=require('./account.js');
const {levels}=require('../src/review.js');
const {loadKeys,secret}=require('./keys.js');
const {normalize,configuration}=require('./detect.js');
const {openStore}=require('./store.js');
const {webhook}=require('./webhook.js');

function same(value,expected){
  const a=Buffer.from(value),b=Buffer.from(expected);
  return a.length===b.length && timingSafeEqual(a,b);
}
function json(res,status,value){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(value));
}
function read(req,max=1024*1024){
  return new Promise((resolve,reject)=>{
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return reject(415);
    if(req.headers['content-encoding']||Number(req.headers['content-length'])>max)return reject(413);
    let size=0;
    const chunks=[];
    req.on('data',buf=>{
      size+=buf.length;
      if(size>max)reject(413);
      else chunks.push(buf);
    });
    req.on('error',()=>reject(400));
    req.on('end',()=>{
      if(size>max)return;
      try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))}
      catch{reject(400)}
    });
  });
}
const ipc=require('./azure-ipc');
function trustedOrigin(req) {
  try {
    const origin=new URL(req.headers.origin);
    return origin.host===req.headers.host &&
      (origin.protocol==='https:' || (origin.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(origin.hostname)));
  }catch{return false}
}
function createServer({dir,html,loginHtml='Sign in',keys=loadKeys(dir),hook=null,days=30,azureDir=null,clock=Date.now}){
  if(!Number.isInteger(days)||days<1||days>3650)throw Error('Invalid alert retention');
  const store=openStore(path.join(dir,'alerts.sqlite'),hook?.threshold);
  const account=openAccount(dir,keys.viewer,clock);
  const clients=new Map();
  function closeStreams(digest){
    for(const [res,s] of clients) if(s.digest===digest){clients.delete(res);res.end()}
  }
  function broadcast(kind='refresh',id=0){
    const msg='data: '+JSON.stringify({kind,id})+'\n\n';
    for(const [res,s] of clients){
      if(!account.valid(s.digest,s.host)){clients.delete(res);res.end();continue}
      if(!res.write(msg))res.destroy();
    }
  }
  let stopping=false,working=null;
  function deliver(){
    if(!hook||working||stopping)return;
    working=(async()=>{
      // Bound each worker pass to avoid monopolizing the request loop.
      for(let i=0;i<20&&!stopping;i++){
        const row=store.next();
        if(!row)break;
        let delivered=false;
        try{delivered=await hook.send(row)}catch{/* Do not log URL or payload. */}
        store.finish(row.id,delivered,row.attempts);
        broadcast();
      }
    })().catch(()=>console.error('Notification queue error')).finally(()=>{working=null});
  }
  function ingestPayload(role,kind,payload){
    let events;
    try{events=kind==='config'?configuration(role,payload):normalize(role,payload)}
    catch{return {status:422,body:{error:'Unsupported payload. Check the provider, required fields and batch size.'}}}
    const ids=store.put(role,kind,events);
    broadcast(ids.length?'alert':'refresh',ids.at(-1));
    if(ids.length)deliver();
    return {status:200,body:{accepted:true,created:ids.length,duplicates:events.length-ids.length}};
  }
  const ready=azureDir?ipc.listen(azureDir,'ingest',(method,route,data)=>{
    if(method!=='POST')return {status:404,body:{}};
    if(route==='/assessment'||route==='/complete'){
      const result=store.posture.receive(route,data);
      if(route==='/complete'&&result.body.accepted){
        broadcast(result.id?'alert':'refresh',result.id);
        if(result.id)deliver();
      }
      return result;
    }
    if(!['/config','/events'].includes(route))return {status:404,body:{}};
    return ingestPayload('azure',route.slice(1),data);
  }):Promise.resolve(null);
  function expire(){
    const cutoff=Date.now()-days*86400000;
    store.posture.expire(cutoff);
    if(store.expire(cutoff))broadcast();
  }
  expire();
  async function workerStatus(){
    if(azureDir)try{
      const result=await ipc.call(azureDir,'worker','GET','/connection',null,AbortSignal.timeout(5000));
      if(result.status===200)return result.body;
    }catch{/* The server will flag persistent interruptions separately. */}
    return null;
  }
  async function checkCoverage(){
    const state=await workerStatus();
    if(stopping)return;
    try{
      const ids=store.posture.watch(state);
      if(ids.length){broadcast('alert',ids.at(-1));deliver()}
    }catch{console.error('Unable to save monitoring status. Check storage.')}
  }
  const timers=[setInterval(()=>broadcast('heartbeat'),15000),setInterval(expire,3600000),setInterval(deliver,1000)];
  if(azureDir)timers.push(setInterval(checkCoverage,60000));
  const server=http.createServer({requestTimeout:15000,headersTimeout:10000,maxHeaderSize:16384},async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const fail=(code,error)=>json(res,code,{error});
    try{
      const {pathname:p,searchParams:q}=new URL(req.url,'http://localhost');
      if(req.method==='GET' && (p==='/'||p==='/index.html')){
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
        res.end(account.identify(req)?html:loginHtml.replace('__ACCOUNT_MODE__',account.setupRequired()?'setup':'login'));return;
      }
      if(req.method==='GET'&&p==='/healthz'){store.health();return json(res,200,{ok:true})}
      if(!p.startsWith('/api/'))return fail(404,'Not found');
      const ingest=p.match(/^\/api\/(events|config)\/(aws|azure|gcp)$/);
      if(p==='/api/auth/login'||p==='/api/auth/setup'){
        if(req.method!=='POST')return fail(405,'POST required');
        if(!trustedOrigin(req))return fail(403,'Use HTTPS or localhost to sign in.');
        const data=await read(req,4096);
        const result=await account.authenticate(p.split('/').pop(),data,req.headers.host,req.headers.origin.startsWith('https:'));
        if(result.cookie)res.setHeader('Set-Cookie',result.cookie);
        if(result.status===429)res.setHeader('Retry-After','30');
        return json(res,result.status,result.body);
      }
      const role=ingest?.[2];
      const digest=ingest?null:account.identify(req);
      if(ingest){
        const token=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]+)$/i)?.[1]||req.headers['x-strata-key']||'';
        if(!same(token,keys[role]))return fail(401,'Invalid access key');
      }else{
        if(!digest)return fail(401,'Sign in to continue.');
        if(req.method!=='GET' && !trustedOrigin(req))return fail(403,'Use the same HTTPS or localhost dashboard to make changes.');
      }
      if(p==='/api/auth/logout' && req.method==='POST'){
        res.setHeader('Set-Cookie',account.logout(digest,req.headers.host,req.headers.origin.startsWith('https:')));
        closeStreams(digest);
        return json(res,200,{ok:true});
      }
      if(p==='/api/posture'&&req.method==='GET'){
        const azure=await workerStatus()||{connected:false,subscriptions:[],error:'Azure worker unavailable. Check Docker Compose.'};
        return json(res,200,store.posture.snapshot(azure));
      }
      if(p==='/api/azure/recheck'&&req.method==='POST'){
        if(!azureDir)return fail(503,'Start the Azure worker.');
        try{
          const result=await ipc.call(azureDir,'worker','POST','/recheck',null,AbortSignal.timeout(5000));
          return json(res,result.status,result.body);
        }catch{return fail(503,'Azure worker unavailable.')}
      }
      if(p==='/api/azure'){
        if(!azureDir)return fail(503,'Start the Azure worker using the included Compose file.');
        if(!['GET','POST','DELETE'].includes(req.method))return fail(405,'Unsupported request');
        const data=req.method==='POST'?await read(req,16384):null;
        try {
          const result=await ipc.call(azureDir,'worker',req.method,'/connection',data,
            AbortSignal.timeout(req.method==='POST'?60000:5000));
          return json(res,result.status,result.body);
        } catch{return fail(503,'Cannot reach the Azure worker. Check its Compose status.')}
      }
      if(ingest && req.method==='POST'){
        const result=ingestPayload(role,ingest[1],await read(req));
        return json(res,result.status,result.body);
      }
      if(ingest)return fail(405,'POST required');
      if(req.method==='GET' && p==='/api/stream'){
        if(clients.size>=100)return fail(503,'Connection limit');
        res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'});
        res.write('data: {"kind":"ready"}\n\n');
        clients.set(res,{digest,host:req.headers.host});
        res.on('close',()=>clients.delete(res));return;
      }
      if(req.method==='GET' && p==='/api/alerts'){
        const state=q.get('state')||'all',source=q.get('provider')||'',before=Number(q.get('before')||0);
        const priority=q.get('priority')||'',sort=q.get('sort')||'newest',search=(q.get('q')||'').trim();
        const limit=Number(q.get('limit')??10),page=Number(q.get('page')??1),until=Number(q.get('until')??0);
        if(!['open','acknowledged','all'].includes(state)||!['','aws','azure','gcp','test'].includes(source)||
          !['',...levels].includes(priority)||!['newest','oldest','highest','lowest'].includes(sort)||
          ![10,20,50].includes(limit)||!Number.isSafeInteger(page)||page<1||search.length>128||
          ![before,until].every(n=>Number.isSafeInteger(n)&&n>=0))return fail(400,'Invalid filters');
        return json(res,200,{...store.list(state,source,before,{priority,sort,search,page,limit,until}),days});
      }
      const command=p.match(/^\/api\/alerts\/([1-9]\d{0,14})\/(ack|retry)$/);
      if(req.method==='POST' && command){
        if(command[2]==='retry'&&!hook)return fail(409,'Webhook disabled');
        const updated=store[command[2]](Number(command[1]));
        if(!updated)return fail(404,'Alert unavailable for this action');
        broadcast();deliver();
        return json(res,200,{ok:true});
      }
      if(req.method==='POST' && p==='/api/test'){
        const id=randomUUID();
        const ids=store.put('test','test',[{fingerprint:id,provider:'test',source:'Local simulation',level:'Low',title:'Test alert received',eventId:id,
          observed:new Date().toISOString(),resource:'Strata dashboard',action:'This simulation verifies the dashboard and storage only. No cloud event or external notification was sent.'}]);
        broadcast('alert',ids[0]);
        return json(res,200,{ok:true,id:ids[0]});
      }
      return fail(404,'Unknown route');
    }catch(error){
      if(res.headersSent){res.destroy();return}
      if([400,413,415].includes(error)){res.setHeader('Connection','close');return fail(error,'Expected uncompressed application/json up to 1 MiB')}
      console.error('Request failed. Check service health and storage.');
      return fail(500,'Service error');
    }
  });
  return {server,ready,async close(){
    stopping=true;
    timers.forEach(clearInterval);
    const stopIpc=await ready;
    if(stopIpc)await stopIpc();
    for(const client of clients.keys()) client.end();
    await new Promise(resolve=>server.close(resolve));
    await working;
    account.close();
    store.close();
  }};
}

if(require.main===module){
  process.umask(0o077);
  const dir=process.env.STRATA_DATA||'./data';
  const html=fs.readFileSync(path.join(__dirname,'../dashboard.html'));
  const loginHtml=fs.readFileSync(path.join(__dirname,'../login.html'),'utf8');
  let hook;
  try{hook=webhook(secret('STRATA_WEBHOOK_URL'),process.env.STRATA_MIN_SEVERITY||'High')}
  catch{throw Error('Check notification URL and severity configuration')}
  const service=createServer({dir,html,loginHtml,hook,azureDir:process.env.STRATA_AZURE_IPC,days:Number(process.env.STRATA_RETENTION_DAYS||30)});
  service.ready.then(()=>service.server.listen(8787,process.env.STRATA_BIND||'127.0.0.1',()=>console.log('Strata ready on port 8787. HTTPS notifications '+(hook?'enabled':'disabled')+'.')));
  const shutdown=()=>service.close().then(()=>process.exit(0));
  process.once('SIGTERM',shutdown);
  process.once('SIGINT',shutdown);
}
module.exports={createServer};
