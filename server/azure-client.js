'use strict';
const ARM = 'https://management.azure.com';
const MIN = 60000, HOUR = MIN*60;
const iso = ms => new Date(ms).toISOString();
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const pick = (p,keys) => Object.fromEntries(keys.split(' ').filter(k=>p[k]!==undefined).map(k=>[k,p[k]]));
class SafeError extends Error {}
const feeds = {
  inventory: ['resources','2021-04-01',15*MIN],
  activity: ['Microsoft.Insights/eventtypes/management/values','2015-04-01',MIN],
  monitor: ['Microsoft.AlertsManagement/alerts','2019-03-01',MIN],
  defender: ['Microsoft.Security/alerts','2022-01-01',5*MIN],
  assignments: ['Microsoft.Authorization/roleAssignments','2022-04-01',6*HOUR],
  roles: ['Microsoft.Authorization/roleDefinitions','2022-04-01',6*HOUR],
  storage: ['Microsoft.Storage/storageAccounts','2024-01-01',6*HOUR],
  vaults: ['Microsoft.KeyVault/vaults','2024-11-01',6*HOUR],
  ai: ['Microsoft.CognitiveServices/accounts','2024-10-01',6*HOUR],
  ml: ['Microsoft.MachineLearningServices/workspaces','2025-06-01',6*HOUR]
};
const operations = /\/(?:diagnosticsettings\/delete|activitylogalerts\/delete|roleassignments\/write|roledefinitions\/write|securityrules\/write|networksecuritygroups\/write|vaults\/accesspolicies\/write)$/i;
const broadRoles = new Set(['8e3af657-a8ff-443c-a75c-2fe8c4bcb635','b24988ac-6180-42a0-ab88-20f7382dd24c',
  '18d7d88d-d35e-4fb5-a5c3-7773c20a72d9','f58310d9-a9f6-439a-9e8d-f62e7b41a168']);
function project(name,row,now,hash) {
  if (!row || typeof row!=='object') throw new SafeError('Malformed Azure record');
  const p = row.properties || {};
  if (name==='activity') {
    const op = row.operationName?.value || row.operationName;
    const status = row.status?.value || row.status;
    if (!operations.test(op) || !/^(succeeded|success)$/i.test(status)) return;
    return ['events',{operationName:op,status,...pick(row,'resourceId eventTimestamp eventDataId correlationId')}];
  }
  if (name==='monitor') {
    const e = p.essentials;
    if (!e?.monitorCondition) throw new SafeError('Missing Azure alert essentials');
    if (e.monitorCondition!=='Fired' || e.alertState==='Closed') return;
    return ['events',{schemaId:'azureMonitorCommonAlertSchema',data:{essentials:{
      alertId:row.id, alertRule:e.alertRule?.split('/').filter(Boolean).at(-1) || row.name || e.signalType,
      severity:e.severity,monitorCondition:e.monitorCondition,firedDateTime:e.startDateTime,
      alertTargetIDs:[e.targetResource],signalType:e.signalType
    }}}];
  }
  if (name==='defender') {
    if (!p.status) throw new SafeError('Missing Defender status');
    if (!/^active$/i.test(p.status)) return;
    if (Date.parse(p.timeGeneratedUtc || p.startTimeUtc)<now-24*HOUR) return;
    return ['events',{id:row.id,properties:pick(p,'systemAlertId alertType alertDisplayName timeGeneratedUtc startTimeUtc severity compromisedEntity status')}];
  }
  let props;
  if (name==='assignments') {
    if (!broadRoles.has(p.roleDefinitionId?.split('/').pop().toLowerCase())) return;
    if (!/^(?:\/|\/subscriptions\/[^/]+\/?|\/providers\/microsoft.management\/managementgroups\/[^/]+\/?)$/i.test(p.scope)) return;
    props = pick(p,'principalId scope roleDefinitionId');
    if (p.condition) props.condition='present';
  } else if (name==='roles') {
    if (p.roleType!=='CustomRole' && p.type!=='CustomRole') return;
    if (!Array.isArray(p.permissions)) throw new SafeError('Missing custom role permissions');
    const permissions = p.permissions.map(v=>pick(v,'actions notActions dataActions notDataActions'));
    if (!permissions.some(v=>v.actions?.length || v.dataActions?.length)) return;
    props={roleName:p.roleName,roleType:'CustomRole',permissions};
  } else if (name==='storage') {
    props=pick(p,'allowBlobPublicAccess supportsHttpsTrafficOnly minimumTlsVersion allowSharedKeyAccess');
  } else if (name==='vaults' || name==='ai') {
    props=pick(p,name==='vaults'?'publicNetworkAccess enablePurgeProtection':
      'publicNetworkAccess disableLocalAuth restrictOutboundNetworkAccess');
    if (p.networkAcls) props.networkAcls=pick(p.networkAcls,'defaultAction');
  } else if (name==='ml') {
    props=pick(p,'publicNetworkAccess');
    if (p.managedNetwork) props.managedNetwork=pick(p.managedNetwork,'isolationMode');
  } else throw new SafeError('Unknown feed');
  if (!row.id || !Object.keys(props).length) throw new SafeError('Incomplete configuration record');
  const configuration={type:feeds[name][0],name:row.name,properties:props};
  return ['config',{id:hash([row.id,configuration]),resource:row.id,time:iso(now),configuration}];
}
function connector({subscription,submit,credential,request,hash,timeout,assessment}) {
  if (!uuid.test(subscription))
    throw new SafeError('Invalid subscription ID');
  const sent=new Map();
  let inventory=new Map(), inventoryLoaded=false;
  async function poll(name,now=Date.now()) {
    if (!Object.hasOwn(feeds,name)) throw new SafeError('Invalid source');
    const [path,version]=feeds[name];
    const base=ARM+'/subscriptions/'+subscription+(name==='inventory'?'/':'/providers/')+path+'?';
    const catalog=new Map();
    let link=base+'api-version='+version;
    if (name==='activity') {
      const window="eventTimestamp ge '"+iso(now-HOUR)+"' and eventTimestamp le '"+iso(now)+"'";
      link+='&$filter='+encodeURIComponent(window)+'&$select=eventDataId,operationName,status,resourceId,eventTimestamp,correlationId';
    }
    if (name==='monitor') link+='&timeRange=1h&monitorCondition=Fired&pageCount=100';
    const counts={read:0,sent:0,created:0};
    const batch=assessment?.(name);
    const seen=new Set();
    let rejected=0;
    for (const [id,expiry] of sent) if (expiry<=now) sent.delete(id);
    for (let page=0;link;page++) {
      if (page>=500) throw new SafeError('Page limit exceeded');
      // Only accept a continuation on this exact ARM collection and subscription.
      if (typeof link!=='string' || !link.toLowerCase().startsWith(base.toLowerCase()))
        throw new SafeError('Unexpected Azure pagination URL');
      const token=await credential.getToken(ARM+'/.default');
      if (!token?.token) throw new SafeError('Azure token unavailable');
      const response=await request(link,{method:'GET',redirect:'error',signal:timeout(30000),
        headers:{Authorization:'Bearer '+token.token,Accept:'application/json'}});
      if (!response.ok) {
        const err=new SafeError('Azure HTTP '+response.status);
        if (response.status===429) err.wait=Number(response.headers.get('Retry-After'))*1000 || 2*MIN;
        throw err;
      }
      const result=await response.json();
      if (!Array.isArray(result?.value)) throw new SafeError('Invalid Azure page');
      link=result.nextLink;
      for (const row of result.value) {
        counts.read++;
        if (name==='inventory') {
          if (typeof row?.id!=='string' || typeof row.type!=='string' ||
              !row.id.toLowerCase().startsWith('/subscriptions/'+subscription.toLowerCase()+'/')) {
            rejected++; continue;
          }
          catalog.set(row.id.toLowerCase(),{id:row.id,type:row.type});
          continue;
        }
        let item;
        try {item=project(name,row,now,hash)} catch {rejected++; continue}
        if (!item) continue;
        const [kind,body]=item;
        const id=kind==='config'?body.id:hash(body);
        if (batch?seen.has(id):sent.has(id)) continue;
        const {status,body:reply}=batch?await batch.stage(body):await submit(kind,body);
        if (status===422 || status===413) {rejected++; continue}
        if (status!==200) throw new SafeError('Strata HTTP '+status);
        if (reply.accepted!==true || !Number.isInteger(reply.created)) throw new SafeError('Unexpected Strata response');
        counts.sent++;
        counts.created+=reply.created;
        if(batch){seen.add(id);continue}
        if (sent.size>=20000) sent.delete(sent.keys().next().value);
        sent.set(id,now+HOUR);
      }
    }
    if (rejected) throw new SafeError(rejected+' incomplete or rejected records. Check the source and payload size.');
    if(batch)Object.assign(counts,await batch.complete(counts.sent));
    if (name==='inventory') {
      const summary=Object.create(null);
      for (const r of catalog.values()) {
        summary[r.type]=(summary[r.type]||0)+1;
      }
      if (inventoryLoaded) {
        counts.added=[...catalog.keys()].filter(id=>!inventory.has(id)).length;
        counts.removed=[...inventory.keys()].filter(id=>!catalog.has(id)).length;
      }
      inventory=catalog;
      inventoryLoaded=true;
      counts.byType=summary;
      counts.total=catalog.size;
    }
    return counts;
  }
  return {poll,resources:()=>[...inventory.values()]};
}


function parseConfig(input) {
  const {tenant,client,secret}=input||{};
  if (typeof tenant!=='string' || !uuid.test(tenant) || typeof client!=='string' || !uuid.test(client)
    || typeof secret!=='string' || !secret.trim() || secret.length>4096 || /[\r\n\0]/.test(secret))
    throw new SafeError('Check Tenant ID, Client ID and client secret value.');
  return {tenant:tenant.toLowerCase(),client:client.toLowerCase(),secret};
}
function identity(config,request,timeout,clock=Date.now) {
  let cached,expires=0,pending;
  async function acquire() {
    const data={client_id:config.client,client_secret:config.secret,
      scope:ARM+'/.default',grant_type:'client_credentials'};
    const body=Object.entries(data).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
    const response=await request('https://login.microsoftonline.com/'+config.tenant+'/oauth2/v2.0/token',{
      method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body,redirect:'error',signal:timeout(20000)});
    if (!response.ok) throw new SafeError('Entra HTTP '+response.status+'. Verify tenant, app ID and secret value or expiry.');
    const result=await response.json();
    if (!result.access_token || result.token_type?.toLowerCase()!=='bearer')
      throw new SafeError('No Azure access token');
    cached={token:result.access_token};
    expires=clock()+Math.max(0,Math.min(3600,Number(result.expires_in)||0)-180)*1000;
    return cached;
  }
  return {async getToken(scope) {
    if (scope!==ARM+'/.default') throw new SafeError('Unexpected token scope');
    if (cached && clock()<expires) return cached;
    if (!pending) pending=acquire().finally(()=>{pending=null});
    return pending;
  }};
}
async function discover(config,credential,request,timeout,names) {
  const base=ARM+'/subscriptions?';
  let link=base+'api-version=2022-12-01';
  const ids=new Set();
  for (let page=0;link;page++) {
    if (page>=100 || typeof link!=='string' || !link.toLowerCase().startsWith(base.toLowerCase()))
      throw new SafeError('Unexpected subscription pagination');
    const {token}=await credential.getToken(ARM+'/.default');
    const res=await request(link,{method:'GET',redirect:'error',signal:timeout(30000),
      headers:{Authorization:'Bearer '+token,Accept:'application/json'}});
    if (!res.ok) throw new SafeError('Subscription discovery HTTP '+res.status+'. Check the app role assignment.');
    const data=await res.json();
    if (!Array.isArray(data?.value)) throw new SafeError('Invalid subscription list');
    for (const row of data.value) {
      if (row.state!=='Enabled' || !uuid.test(row.subscriptionId||'')) continue;
      if (row.tenantId && row.tenantId.toLowerCase()!==config.tenant) continue;
      ids.add(row.subscriptionId.toLowerCase());
      if(typeof row.displayName==='string')names?.set(row.subscriptionId.toLowerCase(),row.displayName.slice(0,128));
    }
    link=data.nextLink;
  }
  return [...ids];
}
function checkTenant(existing,config) {
  if (existing && existing.tenant!==config.tenant)
    throw new SafeError('This instance belongs to another tenant. Use an isolated Strata deployment.');
}

module.exports={ARM,MIN,HOUR,iso,feeds,project,connector,parseConfig,identity,discover,checkTenant,SafeError};
