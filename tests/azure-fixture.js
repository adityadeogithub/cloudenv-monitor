'use strict';
// Only used by tests. Never contacts Entra, ARM, or a real tenant.
const {createServer}=require('../server/server');
const {loadKeys}=require('../server/keys');
const {createWorker}=require('../server/azure-worker');
const {openVault}=require('../server/azure-vault');
const {listen}=require('../server/azure-ipc');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');

const tenant='11111111-1111-1111-1111-111111111111',client='22222222-2222-2222-2222-222222222222';
const sub='33333333-3333-3333-3333-333333333333';
async function simulated(url,options) {
  const {origin,pathname}=new URL(url);
  if (origin==='https://login.microsoftonline.com' && options.method==='POST'){
    const secret=new URLSearchParams(options.body).get('client_secret');
    if (secret==='wrong')return Response.json({error_description:secret},{status:401});
    return Response.json({token_type:'Bearer',access_token:secret==='empty'?'no-access':'fake-token',expires_in:3600});
  }
  if(origin!=='https://management.azure.com' || options.method!=='GET') throw Error('Unexpected URL');
  const page=(...value)=>Response.json({value});
  if(pathname==='/subscriptions') return options.headers.Authorization==='Bearer no-access'?page():
    page({tenantId:tenant,subscriptionId:sub,state:'Enabled'});
  if(pathname.endsWith('/resources'))return page({type:'Microsoft.Storage/storageAccounts',id:'/subscriptions/'+sub+'/resourceGroups/group1/providers/Microsoft.Storage/storageAccounts/example'});
  if(pathname.endsWith('/storageAccounts'))return page({id:'store1',name:'example',properties:{supportsHttpsTrafficOnly:false}});
  if(pathname.endsWith('/management/values'))return page({operationName:{value:'Microsoft.Authorization/roleAssignments/write'},
    eventDataId:'demo-change',status:{value:'Succeeded'},resourceId:'/subscriptions/'+sub});
  if(pathname.endsWith('/workspaces'))return Response.json({error:'redacted'},{status:403});
  return page();
}
async function fixture(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'strata-azure-'));
  const keys=loadKeys(dir);
  const html=fs.existsSync('dashboard.html')?fs.readFileSync('dashboard.html'):'test';
  const loginHtml=fs.existsSync('login.html')?fs.readFileSync('login.html','utf8'):'login';
  const service=createServer({keys,dir,html,loginHtml,azureDir:dir});
  await service.ready;
  await new Promise(r=>service.server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+service.server.address().port;
  let worker,closeWorker;
  async function restart(){
    if (worker) {worker.stop();await closeWorker()}
    worker=createWorker({vault:openVault(dir,dir),dir,request:simulated});
    closeWorker=await listen(dir,'worker',worker.handle);
  }
  await restart();
  return {base,dir,keys,restart,async close(){
    worker.stop();await closeWorker();await service.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }};
}
if(require.main===module) fixture().then(app=>{
  console.log(JSON.stringify({base:app.base,dir:app.dir}));
  process.on('SIGTERM',()=>app.close().then(()=>process.exit(0)));
});
module.exports={fixture,client,tenant};
