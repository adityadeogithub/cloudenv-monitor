'use strict';
const {createHash} = require('node:crypto');
const Review = require('../src/review.js');
const names = {aws:'AWS',azure:'Azure',gcp:'Google Cloud'};
const clean = (value,n=200) => typeof value==='string' ?
  value.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,n):'';
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const obj = v=>v && typeof v==='object' && !Array.isArray(v);
const invalid = ()=>{throw new Error('Unsupported event')};
const triage='Open the original incident in the cloud console. Verify the affected identity and resource, preserve audit records and follow your incident response plan if the activity is unauthorized.';
const change='Compare this operation with approved changes. Verify the responsible identity, effective permissions and current configuration. Escalate any unexpected change.';
const audit='Check whether independent log collection is still working. Preserve prior records and restore approved monitoring if this change was not authorized.';
const severity=v=>{
  const label=clean(v).toUpperCase();
  const levels={CRITICAL:'Critical',HIGH:'High',MEDIUM:'Medium',MODERATE:'Medium',LOW:'Low',INFORMATIONAL:'Low',INFORMATION:'Low',SEV0:'Critical',SEV1:'High',SEV2:'Medium',SEV3:'Low',SEV4:'Low'};
  return Object.hasOwn(levels,label)?levels[label]:'Medium';
};
const date=value=>{
  const time=Date.parse(clean(value,50));
  return Number.isFinite(time)?new Date(time).toISOString():null;
};
const inactive=s=>/^(archived|suppressed|resolved|inactive|dismissed|closed|mitigated|falsepositive)$/i.test(clean(s));
function normalize(provider,body) {
  if(!Object.hasOwn(names,provider)||!obj(body)) invalid();
  const alerts=[];
  function add(source,id,when,level,title,resource,action=triage) {
    if(!clean(title)) invalid();
    const observed=date(when);
    const eventId=clean(id,500);
    const target=clean(resource,300)||'See the provider record';
    // Collapse repeated deliveries, while preserving updates to an existing incident.
    const fingerprint=hash([provider,source,eventId||hash(body),observed,level,clean(title),target]);
    alerts.push({fingerprint,provider,source,observed,level,title:clean(title),resource:target,action,eventId:clean(eventId)});
  }
  if(provider==='aws') {
    const d=body.detail||body;
    if(body.source==='aws.guardduty'||(d.service && d.type && d.severity!=null)) {
      if(!obj(d)||!clean(d.type)||!Number.isFinite(d.severity)||d.severity<0||d.severity>10) invalid();
      if(d.service?.archived===true)return [];
      const level=d.severity>=9?'Critical':d.severity>=7?'High':d.severity>=4?'Medium':'Low';
      add('GuardDuty',d.id||body.id,d.updatedAt||d.createdAt||body.time,level,d.title||d.type,
        d.resource?.instanceDetails?.instanceId||d.resource?.accessKeyDetails?.principalId||d.resource?.s3BucketDetails?.[0]?.arn||d.arn);
    } else if(Array.isArray(d.findings)||Array.isArray(d.Findings)){
      const findings=d.findings||d.Findings;
      if(!findings.length||findings.length>100)invalid();
      for(const f of findings) {
        if(!obj(f)||!(f.Id&&f.Title)) invalid();
        if(inactive(f.RecordState)||inactive(f.Workflow?.Status)) continue;
        add('Security Hub',f.Id,f.UpdatedAt||f.CreatedAt||body.time,severity(f.Severity?.Label),f.Title,f.Resources?.[0]?.Id);
      }
    } else if(d.eventName && d.eventSource) {
      if(d.errorCode||d.errorMessage)return [];
      const operation=d.eventName;
      const target=d.requestParameters?.roleName||d.requestParameters?.userName||d.requestParameters?.bucketName||d.requestParameters?.name||d.userIdentity?.arn;
      const flag=(level,title,fix=change)=>add('CloudTrail',d.eventID||body.id,d.eventTime||body.time,level,title,target,fix);
      if(['StopLogging','DeleteTrail','DeleteDetector','DisableSecurityHub','StopConfigurationRecorder'].includes(operation))
        flag('Critical','Monitoring change · '+operation,audit);
      if(operation==='ConsoleLogin' && d.responseElements?.ConsoleLogin==='Success'){
        if(d.userIdentity?.type==='Root')flag('Critical','AWS root console sign-in',triage);
        else if(d.additionalEventData?.MFAUsed==='No' && d.userIdentity?.type==='IAMUser')flag('High','IAM console sign-in without MFA',triage);
      }
      if(['CreateAccessKey','UpdateAssumeRolePolicy','PutRolePolicy','PutUserPolicy','PutGroupPolicy','CreatePolicyVersion','SetDefaultPolicyVersion','DeletePublicAccessBlock','DeleteAccountPublicAccessBlock','PutBucketPolicy','AuthorizeSecurityGroupIngress','AttachUserPolicy','AttachRolePolicy','AttachGroupPolicy'].includes(operation)){
        const admin=clean(d.requestParameters?.policyArn).endsWith(':policy/AdministratorAccess');
        flag(admin?'Critical':['CreateAccessKey','UpdateAssumeRolePolicy','DeletePublicAccessBlock','DeleteAccountPublicAccessBlock'].includes(operation)?'High':'Medium',
          admin?'AdministratorAccess attached':'Review AWS change · '+operation);
      }
    } else invalid();
  }
  if(provider==='azure') {
    const common=body.data?.essentials;
    const d=body.properties||body;
    if(obj(common)) {
      if(inactive(common.monitorCondition))return [];
      add('Azure Monitor',common.alertId,common.firedDateTime,severity(common.severity),
        common.alertRule||common.signalType,common.alertTargetIDs?.[0]);
    } else if((d.SystemAlertId||d.systemAlertId||d.alertType||d.AlertType) && (d.AlertDisplayName||d.alertDisplayName||d.AlertName)){
      if(inactive(d.Status||d.status))return [];
      add('Defender for Cloud',d.SystemAlertId||d.systemAlertId||body.id,d.TimeGeneratedUtc||d.timeGeneratedUtc||d.startTimeUtc,
        severity(d.Severity||d.severity),d.AlertDisplayName||d.alertDisplayName||d.AlertName,d.CompromisedEntity||d.compromisedEntity||body.id);
    } else if(body.operationName || Array.isArray(body.records)||body.riskLevelDuringSignIn||body.riskLevelAggregated){
      const records=body.records||[body];
      if(!records.length||records.length>100)invalid();
      for(const r of records){
        const signIn=r?.category==='SignInLogs'?r.properties:r;
        if(signIn?.riskLevelDuringSignIn||signIn?.riskLevelAggregated||r?.category==='SignInLogs'){
          if(!obj(signIn))invalid();
          const result=signIn.status?.errorCode??r.resultType;
          if(![0,'0'].includes(result)||['dismissed','remediated','confirmedSafe'].includes(signIn.riskState))continue;
          const risk=[signIn.riskLevelDuringSignIn,signIn.riskLevelAggregated];
          const level=signIn.riskState==='confirmedCompromised'?'Critical':risk.includes('high')?'High':risk.includes('medium')?'Medium':null;
          if(level)add('Entra ID',signIn.id||r.correlationId,signIn.createdDateTime||r.time,level,
            'Risky successful sign-in',signIn.userId||signIn.appId,triage);
          continue;
        }
        const op=clean(r?.operationName?.value||r?.operationName).toLowerCase();
        if(!op)invalid();
        if(!/^(success|succeeded)$/i.test(clean(r.status?.value||r.status||r.resultType))) continue;
        const flag=(level,title,fix=change)=>add('Azure Activity',r.eventDataId||r.correlationId,r.eventTimestamp||r.time,
          level,title,r.resourceId,fix);
        if(op.endsWith('/diagnosticsettings/delete')||op.endsWith('/activitylogalerts/delete'))flag('Critical','Azure monitoring configuration deleted',audit);
        else if(op.endsWith('/roleassignments/write'))flag('High','Azure role assignment created or updated');
        else if(op.endsWith('/roledefinitions/write'))flag('High','Azure role definition changed');
        else if(op.endsWith('/securityrules/write')||op.endsWith('/networksecuritygroups/write'))flag('Medium','Network security rule changed');
        else if(op.endsWith('/vaults/accesspolicies/write'))flag('High','Key Vault access policy changed');
      }
    } else invalid();
  }
  if(provider==='gcp'){
    let d=body;
    if(typeof body.message?.data==='string') d=JSON.parse(Buffer.from(body.message.data,'base64').toString('utf8'));
    if(!obj(d))invalid();
    const f=d.finding;
    if(obj(f)){
      if(inactive(f.state)||f.mute==='MUTED')return [];
      add('Security Command Center',f.name||body.message?.messageId,f.eventTime||f.createTime,severity(f.severity),
        f.category,f.resourceName||d.resource?.name);
    } else if(obj(d.protoPayload)&&clean(d.protoPayload.methodName)){
      const p=d.protoPayload;
      if(p.status?.code && Number(p.status.code)!==0)return [];
      const op=p.methodName.split('.').pop().toLowerCase();
      const flag=(level,title,fix=change)=>add('Cloud Audit Logs',d.insertId||body.message?.messageId,d.timestamp,level,title,p.resourceName,fix);
      if(['deletesink','deleteexclusion','createexclusion','updatesink','deletealertpolicy'].includes(op)) flag('High','Google Cloud logging or alert policy changed',audit);
      else if(op==='setiampolicy'){
        const bindings=p.request?.policy?.bindings;
        const publicGrant=Array.isArray(bindings)&&bindings.some(b=>Array.isArray(b.members)&&b.members.some(m=>m==='allUsers'||m==='allAuthenticatedUsers'));
        flag(publicGrant?'Critical':'High',publicGrant?'IAM policy change includes public access':'Google Cloud IAM policy changed');
      } else if(['createserviceaccountkey','uploadserviceaccountkey'].includes(op))flag('High','Service account key added');
      else if(/\.firewalls\.(insert|update|patch)$/i.test(p.methodName)) flag('Medium','Google Cloud firewall rule changed');
    } else invalid();
  }
  return alerts;
}

// Forward snapshots through a separate path. Unrecognized documents fail closed.
function configuration(provider,payload){
  return evaluate(provider,payload).events;
}
function evaluate(provider,payload){
  if(!Object.hasOwn(names,provider)||!obj(payload)||!clean(payload.id)||!clean(payload.resource)||!payload.configuration)invalid();
  const resource=clean(payload.resource);
  const report=Review.scan([{label:resource,provider:names[provider],text:JSON.stringify(payload.configuration)}]);
  const candidates=report.findings.map(f=>({level:f.severity,title:f.title,resource:f.resource,action:f.fix,rule:f.id}));
  if(report.warnings.length || report.unknowns.length)candidates.push({level:'Medium',title:'Configuration review has incomplete evidence',resource,
    action:'Inspect the original export in the local scanner for missing fields and unverified conditions.',rule:'COVERAGE'});
  if(candidates.length>100)invalid();
  const events=candidates.map((f,index)=>({
    fingerprint:hash([provider,clean(payload.id),resource,f.rule,f.resource,index]),
    provider,source:'Configuration · '+f.rule,observed:date(payload.time),level:f.level,title:f.title,
    resource:f.resource,action:f.action,eventId:clean(payload.id)
  }));
  return {events,report};
}
module.exports={normalize,configuration,names,evaluate};
