const {test}=require('node:test');
const assert=require('node:assert/strict');
const {scan,rules,levels,providers}=require('../src/review.js');
const {samples,demoInputs}=require('../src/data.js');

const analyze=(obj,provider='Auto')=>scan([{label:'record',text:typeof obj==='string'?obj:JSON.stringify(obj),provider}]);
const ids=(obj,provider)=>analyze(obj,provider).findings.map(f=>f.id);
const allow=(Action,Resource='*',extra={})=>({Statement:{Effect:'Allow',Action,Resource,...extra}});
const assignment=(roleDefinitionName,scope='/subscriptions/team')=>({roleDefinitionName,scope});
const binding=(name,member='user:worker@example.com')=>({bindings:[{role:'roles/'+name,members:[member]}]});
const headers=[
  "Content-Security-Policy: default-src 'self'; frame-ancestors 'none'",
  'Strict-Transport-Security: max-age=31536000; includeSubDomains',
  'X-Content-Type-Options: nosniff',
  'Referrer-Policy: strict-origin-when-cross-origin'
].join('\r\n');
test('examples and dashboard totals are computed from the same analyzer',()=>{
  const d=scan(demoInputs());
  assert.equal(d.total,127);
  assert.equal(d.score,75);
  assert.deepEqual(d.warnings,[]);
  assert.deepEqual(levels.map(l=>d.findings.filter(f=>f.severity===l).length),[3,10,13,6]);
  assert.deepEqual(providers.map(p=>d.findings.filter(f=>f.provider===p).length),[12,9,7,4]);
  for(const [provider,sample] of Object.entries(samples)) assert.ok(scan([{...sample,provider}]).findings.length);
});
const positive={
  ...require("./enterprise-fixtures.js"),
  'AWS-01':allow(['*']),
  'AWS-02':{Role:{RoleName:'trusted',AssumeRolePolicyDocument:{Statement:[{Effect:'Allow',Principal:{AWS:['*']},Action:'sts:AssumeRole'}]}}},
  'AWS-03':{Policy:JSON.stringify(allow('s3:GetObject','arn:aws:s3:::example/*',{Principal:'*'}))},
  'AWS-04':{PolicyVersion:{Document:allow('s3:*')}},
  'AWS-05':{RoleDetailList:[{RoleName:'App',RolePolicyList:[{PolicyName:'Task',PolicyDocument:allow('iam:PassRole')}]}]},
  'AWS-06':{PublicAccessBlockConfiguration:{BlockPublicAcls:true,IgnorePublicAcls:false,BlockPublicPolicy:true,RestrictPublicBuckets:true}},
  'AWS-07':{Statement:{Effect:'Allow',Resource:'*',NotAction:'iam:*'}},
  'AWS-08':{...allow('s3:GetObject'),Version:'2008-10-17'},
  'AWS-09':{AttachedPolicies:[{PolicyArn:'arn:aws:iam::aws:policy/AdministratorAccess'}]},
  'AZ-01':{properties:{roleName:'Custom',permissions:[{actions:['*'],notActions:[]}] }},
  'AZ-02':{value:[{properties:{roleDefinitionId:'/subscriptions/ex/providers/Microsoft.Authorization/roleDefinitions/8e3af657-a8ff-443c-a75c-2fe8c4bcb635',scope:'/subscriptions/team'}}]},
  'AZ-03':{RoleDefinitionName:'Contributor',Scope:'/subscriptions/example'},
  'AZ-04':assignment('User Access Administrator','/providers/Microsoft.Management/managementGroups/top'),
  'AZ-05':{properties:{allowBlobPublicAccess:true}},
  'AZ-06':{enableHttpsTrafficOnly:false},
  'AZ-07':{minimumTlsVersion:'TLS1_1'},
  'AZ-08':{Name:'Data role',IsCustom:true,DataActions:['*']},
  'AZ-09':{allowSharedKeyAccess:true},
  'GCP-01':binding('owner','allAuthenticatedUsers'),
  'GCP-02':binding('storage.objectViewer','allUsers'),
  'GCP-03':binding('owner'),
  'GCP-04':binding('editor'),
  'GCP-05':binding('viewer'),
  'GCP-06':{iamConfiguration:{uniformBucketLevelAccess:{enabled:false}}},
  'GCP-07':{includedPermissions:['resourcemanager.projects.setIamPolicy']},
  'WEB-01':headers.replace(/^Content-Security-Policy:.*\r/,'X-Frame-Options: SAMEORIGIN\r'),
  'WEB-02':headers.replace('31536000','0'),
  'WEB-03':headers.replace("'none'",'*')+'\r\nX-Frame-Options: DENY',
  'WEB-04':headers.replace('nosniff','invalid'),
  'WEB-05':headers.replace('strict-origin-when-cross-origin','unsafe-url')
};
for(const [id,rule] of Object.entries(rules)){
  test(id+' – '+rule.title,()=>{
    const input=positive[id];
    assert.ok(input);
    assert.deepEqual(ids(input,rule.provider),[id]);
    const result=analyze(input);
    assert.equal(result.findings.length,1);
    assert.ok(result.findings[0].evidence && result.findings[0].fix);
    assert.equal(result.findings[0].id,id);
  });
}
test('limited scope, deny, conditions and inactive versions',()=>{
  const good=[
    allow('iam:PassRole','arn:aws:iam::111122223333:role/example'),
    allow('*','*',{Effect:'Deny'}),
    {PolicyVersionList:[{IsDefaultVersion:false,Document:allow('*')},{IsDefaultVersion:true,Document:allow('s3:GetObject')}]},
    {Statement:{Effect:'Allow',Action:'sts:AssumeRole',Principal:{AWS:'*'},Condition:{StringEquals:{'aws:PrincipalOrgID':'o-example'}}}}
  ];
  for (const doc of good) assert.deepEqual(ids(doc),[]);
  assert.match(analyze(good[3]).warnings.join(''),/conditional/);
  assert.deepEqual(ids({AssumeRolePolicyDocument:encodeURIComponent(JSON.stringify(positive['AWS-02'].Role.AssumeRolePolicyDocument))}),['AWS-02']);
  assert.deepEqual(ids(allow('*','*',{Condition:{Bool:{test:true}}})),['AWS-01']);
});
test('resource-group scopes, exclusions and data action restrictions',()=>{
  const input=[
    assignment('Owner','/subscriptions/sub/resourceGroups/project'),
    {permissions:[{actions:['*'],notActions:['Example/action'],dataActions:['*/read']}]},
    {Actions:['*'],NotActions:['Write']},
    {allowBlobPublicAccess:false,minimumTlsVersion:'TLS1_2',allowSharedKeyAccess:false,supportsHttpsTrafficOnly:true}
  ];
  for(const entry of input) assert.deepEqual(ids(entry),[]);
  assert.deepEqual(ids({scope:'/',roleDefinitionName:'Role Based Access Control Administrator'}),['AZ-04']);
});
test('scoped Google IAM grants and conditional bindings',()=>{
  assert.deepEqual(ids(binding('logging.viewer')),[]);
  const doc=binding('editor');
  doc.bindings[0].condition={title:'Time limit'};
  assert.match(analyze(doc).warnings.join(''),/conditional/);
  assert.deepEqual(ids({iamConfiguration:{uniformBucketLevelAccess:{enabled:true}}}),[]);
});
test('HTTP header names are case-insensitive, report-only does not enforce, cookies excluded',()=>{
  assert.equal(analyze(headers.toUpperCase()).score,100);
  assert.deepEqual(ids(headers.replace('Content-Security-Policy','Content-Security-Policy-Report-Only')),['WEB-01','WEB-03']);
  const data=analyze('HTTP/2 200\nContent-Type: text/html\nSet-Cookie: value=private-sample');
  assert.equal(data.score,0);
  assert.equal(JSON.stringify(data).includes('private-sample'),false);
});
test('empty or unsupported input fails explicitly, incomplete arrays are labeled',()=>{
  for (const input of [{},[],{foo:'bar'},' ','url.invalid','https://example.com','{','Content-Type: application/json','HTTP/2 200\n\n<body>',{bindings:[{role:'roles/owner'}]}])
    assert.throws(()=>analyze(input));
  assert.throws(()=>analyze(binding('owner'),'AWS'));
  assert.throws(()=>scan([]));
  assert.throws(()=>scan([...demoInputs(),{text:'{}'}]));
  assert.equal(analyze([{},allow('s3:*')]).warnings.length,1);
});
test('all AI cases exercise explicit safe values without invented passes',()=>{
  const azure=(kind,properties)=>({type:'Microsoft.'+kind,properties});
  const good=analyze([
    {guardrailId:'sample',contentPolicy:{filters:[{type:'PROMPT_ATTACK',inputEnabled:true,inputStrength:'HIGH',inputAction:'BLOCK'}]},
      sensitiveInformationPolicy:{piiEntities:[{type:'EMAIL',action:'BLOCK',outputEnabled:true}]}},
    {NotebookInstanceName:'sample',RootAccess:'Disabled',DirectInternetAccess:'Disabled'},
    {ModelName:'sample',EnableNetworkIsolation:true},
    azure('CognitiveServices/accounts',{publicNetworkAccess:'Disabled',disableLocalAuth:true,restrictOutboundNetworkAccess:true}),
    azure('CognitiveServices/accounts/raiPolicies',{contentFilters:[{enabled:true,blocking:true}]}),
    azure('MachineLearningServices/workspaces',{managedNetwork:{isolationMode:'AllowOnlyApprovedOutbound'},publicNetworkAccess:'Disabled'}),
    {gceSetup:{disablePublicIp:true,enableIpForwarding:false,shieldedInstanceConfig:{enableSecureBoot:true,enableIntegrityMonitoring:true,enableVtpm:true}}},
    {deployedModels:[{enableAccessLogging:true}],predictRequestResponseLoggingConfig:{enabled:false}}
  ]);
  assert.equal(good.total,18);
  assert.equal(good.score,100);
  assert.deepEqual(good.unknowns,[]);
  assert.equal(Object.keys(good.coverage).length,18);
});
test('unknown values are excluded and cannot produce a perfect score without evidence',()=>{
  const sparse=analyze({kind:'OpenAI',properties:{publicNetworkAccess:'Enabled',disableLocalAuth:'false'}});
  assert.equal(sparse.score,null);
  assert.equal(sparse.total,0);
  assert.equal(sparse.unknowns.length,3);
  assert.equal(sparse.coverage['AZ-AI-02'].unknown,1);
  const partial=analyze({guardrailId:'sample',contentPolicy:{filters:[]}});
  assert.equal(partial.total,1);
  assert.equal(partial.score,0);
  assert.equal(partial.unknowns.length,1);
  assert.equal(partial.warnings.length,0);
});
test('account policy scope and firewall exceptions avoid broad conclusions',()=>{
  assert.deepEqual(ids({SummaryMap:{AccountPasswordPresent:0,AccountMFAEnabled:0,AccountAccessKeysPresent:0}}),[]);
  assert.deepEqual(ids({kind:'OpenAI',publicNetworkAccess:'Enabled',networkAcls:{defaultAction:'Deny'}}),[]);
  const narrow={...positive['GCP-08'],resource:'projects/example/serviceAccounts/worker@example.com'};
  assert.deepEqual(ids(narrow),[]);
  assert.deepEqual(ids({kind:'OpenAI',publicNetworkAccess:'Disabled',networkAcls:{defaultAction:'Allow'}}),[]);
});
test('AI records honor provider selection and do not preserve sensitive payloads',()=>{
  const ai=positive['GCP-AI-05'];
  assert.throws(()=>analyze(ai,'AWS'));
  const result=analyze({...ai,examples:['PRIVATE CONTENT'],apiKey:'PRIVATE CONTENT'});
  assert.ok(!JSON.stringify(result).includes('PRIVATE CONTENT'));
});
test('coverage reconciles with findings and run totals for every bundled document',()=>{
  const fs=require('node:fs');
  const path=require('node:path');
  const dir=path.join(__dirname,'../examples/enterprise');
  const all=scan(fs.readdirSync(dir).map(label=>({label,text:fs.readFileSync(path.join(dir,label),'utf8')})));
  assert.equal(all.findings.length,13);
  const values=Object.values(all.coverage);
  assert.equal(values.reduce((sum,r)=>sum+r.failed+r.passed,0),all.total);
  assert.equal(values.reduce((sum,r)=>sum+r.failed,0),all.findings.length);
  assert.equal(all.unknowns.length,0);
  assert.deepEqual(all.warnings,[]);
});
