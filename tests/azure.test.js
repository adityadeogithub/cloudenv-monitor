'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {ARM,HOUR,iso,feeds,project,connector,parseConfig,identity,discover,checkTenant}=require('../server/azure-client.js');
const {normalize,configuration}=require('../server/detect.js');

test('Azure read filters, projections, inventory, OAuth and pagination limits',async ()=>{

  const check=assert.ok;
  async function fails(fn,match){
    try {await fn()} catch(err){check(err.message.includes(match));return}
    throw Error('Expected failure '+match);
  }
  const subscription='00000000-1111-2222-3333-444444444444';
  const key='x'.repeat(64);
  const now=Date.parse('2026-06-10T10:00:00Z');
  const target='/subscriptions/'+subscription;
  const results=[];
  let queue=[];
  const hash=v=>JSON.stringify(v);
  const args={subscription,hash,timeout:()=>undefined,
    credential:{getToken:async scope=>{check(scope===ARM+'/.default');return {token:'fake'}}},
    request:async (url,opt)=>{
      check(opt.redirect==='error');
      if (opt.method==='GET') {
        check(url.startsWith(ARM+target+'/providers/') || url.startsWith(ARM+target+'/resources?'));
        check(opt.headers.Authorization==='Bearer fake' && !opt.headers['X-Strata-Key']);
        const page=queue.shift();
        if (page?.error) return {ok:false,status:page.error};
        return {ok:true,json:async()=>page};
      }
      throw Error('Azure reads must use GET');
    },
    submit:async(kind,body)=>{
      check(['events','config'].includes(kind));
      assert.equal((kind==='events'?normalize:configuration)('azure',body).length>=1,true);
      results.push(body);
      return {status:200,body:{accepted:true,created:1}};
    }};
  const {poll}=connector(args);
  const e={monitorCondition:'Fired',severity:'Sev1',alertRule:'/rules/Test',targetResource:target,
    startDateTime:iso(now),description:'PRIVATE'};
  const alert={id:'sample',properties:{essentials:e}};
  queue=[{value:[alert],nextLink:ARM+target+'/providers/microsoft.alertsmanagement/alerts?skip=2'},
    {value:[alert,{properties:{essentials:{...e,monitorCondition:'Resolved'}}}]}];
  const m=await poll('monitor',now);
  check(m.read===3 && m.sent===1 && m.created===1);
  check(results[0].data.essentials.alertRule==='Test' && results[0].data.essentials.alertTargetIDs[0]===target);
  check(!JSON.stringify(results).includes('PRIVATE'));
  const change={operationName:{value:'Microsoft.Authorization/roleAssignments/write'},status:{value:'Succeeded'}};
  queue=[{value:[change,{...change,status:'Failed'},{...change,operationName:'Microsoft.Storage/storageAccounts/read'}]}];
  check((await poll('activity',now)).sent===1);
  const d={status:'Active',systemAlertId:'a',alertDisplayName:'Example',timeGeneratedUtc:iso(now)};
  queue=[{value:[{properties:d},{properties:{...d,status:'Dismissed'}},{properties:{...d,timeGeneratedUtc:iso(now-25*HOUR)}}]}];
  check((await poll('defender',now)).sent===1);
  const owner={scope:target,principalId:'principal',roleDefinitionId:'/roles/8e3af657-a8ff-443c-a75c-2fe8c4bcb635'};
  const configs={assignments:owner,roles:{roleType:'CustomRole',permissions:[{actions:['*']}]},
    storage:{supportsHttpsTrafficOnly:false},vaults:{enablePurgeProtection:false},
    ai:{disableLocalAuth:false},ml:{managedNetwork:{isolationMode:'Disabled'}}};
  for (const [name,props] of Object.entries(configs)) {
    const item={id:target+'/'+name,properties:{...props,secret:'PRIVATE'}};
    queue=[{value:[item,item]}];
    check((await poll(name,now)).sent===1);
    check(!JSON.stringify(results.at(-1)).includes('PRIVATE'));
    check(results.at(-1).configuration.type===feeds[name][0]);
  }
  check(!project('assignments',{id:'a',properties:{...owner,scope:target+'/resourceGroups/example'}},now,hash));
  queue=[{value:[],nextLink:'https://example.invalid/other'}];
  await fails(()=>poll('monitor',now),'pagination');
  queue=[{value:[],nextLink:ARM+target+'/providers/Microsoft.Security/alerts?skip=3'}];
  await fails(()=>poll('monitor',now),'pagination');
  queue=[{error:403}];
  await fails(()=>poll('monitor',now),'Azure HTTP 403');
  queue=[{value:[{},alert]}];
  await fails(()=>poll('monitor',now),'rejected');
  await fails(()=>connector({...args,subscription:'bad'}),'Invalid subscription');
  check(Object.keys(feeds).length===10);
  const cfg=parseConfig({tenant:subscription,client:subscription,secret:'fake+&= test'});
  await fails(()=>parseConfig('bad\nbad\nbad\nbad'),'Check Tenant');
  await fails(()=>checkTenant(cfg,{tenant:'new'}),'another tenant');
  checkTenant(cfg,cfg);
  const second='00000000-1111-2222-3333-555555555555';
  let calls=0,tick=now,reads=0;
  const timeout=()=>undefined;
  const login=identity(cfg,async (url,opt)=>{
    check(url==='https://login.microsoftonline.com/'+subscription+'/oauth2/v2.0/token');
    check(opt.method==='POST' && opt.redirect==='error' && !opt.headers.Authorization);
    check(opt.body.includes('client_secret=fake%2B%26%3D%20test') && !opt.body.includes(key));
    calls++;
    return {ok:true,json:async()=>({token_type:'Bearer',access_token:'mock',expires_in:3600})};
  },timeout,()=>tick);
  const subRequest=async (url,opt)=>{
    check(url.startsWith(ARM+'/subscriptions?') && opt.headers.Authorization==='Bearer mock');
    check(opt.method==='GET' && !opt.body && opt.redirect==='error');
    reads++;
    const row={tenantId:subscription,subscriptionId:subscription,state:'Enabled'};
    const value=reads===1?[row,row,{...row,tenantId:second,subscriptionId:second},
      {...row,subscriptionId:second,state:'Disabled'}]:[{...row,subscriptionId:second}];
    return {ok:true,json:async()=>({value,nextLink:reads===1?ARM+'/subscriptions?skip=1':null})};
  };
  const ids=await discover(cfg,login,subRequest,timeout);
  check(ids.length===2 && ids[0]===subscription && ids[1]===second && calls===1);
  await fails(()=>login.getToken('other'),'scope');
  tick+=HOUR;
  await Promise.all([login.getToken(ARM+'/.default'),login.getToken(ARM+'/.default')]);
  check(calls===2);
  await fails(()=>discover(cfg,login,async()=>({ok:true,json:async()=>({value:[],nextLink:'https://example.invalid/'})}),timeout),'pagination');
  await fails(()=>discover(cfg,login,async()=>({ok:false,status:403}),timeout),'403');
  const denied=identity(cfg,async()=>({ok:false,status:401}),timeout);
  await fails(()=>denied.getToken(ARM+'/.default'),'401');
  check((await discover(cfg,login,async()=>({ok:true,json:async()=>({value:[]})}),timeout)).length===0);
  const resource={id:target+'/resourceGroups/a/providers/Microsoft.Compute/virtualMachines/vm1',type:'Microsoft.Compute/virtualMachines',tags:{private:'drop'}};
  const collection=connector(args);
  queue=[{value:[resource,resource]}];
  const inv=await collection.poll('inventory',now);
  check(inv.byType[resource.type]===1 && inv.sent===0 && collection.resources().length===1);
  check(!JSON.stringify(collection.resources()).includes('drop'));
  queue=[{value:[{...resource,id:resource.id+'2'}]}];
  const next=await collection.poll('inventory',now+HOUR);
  check(next.added===1 && next.removed===1);
  queue=[{value:[{...resource,id:'/subscriptions/'+second+'/other'}]}];
  await fails(()=>collection.poll('inventory',now),'rejected');
  assert.equal(results.length,9);
});
