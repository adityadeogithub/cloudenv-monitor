// Small, synthetic documents exercise the same path as imported files.
const samples = {
  AWS: {
    label:'AppPolicy',
    text: JSON.stringify({Version:'2012-10-17',Statement:[{Effect:'Allow',Action:'s3:*',Resource:'*'}]},null,2)
  },
  Azure: {
    label:'Azure assignment',
    text: JSON.stringify({principalName:'Data team',roleDefinitionName:'Owner',scope:'/subscriptions/example'},null,2)
  },
  'Google Cloud': {
    label:'sample-project',
    text: JSON.stringify({bindings:[{role:'roles/editor',members:['group:team@example.com']}]},null,2)
  },
  Website: {
    label:'portal.example.com',
    text:'HTTP/2 200\nContent-Type: text/html\nX-Content-Type-Options: nosniff\nReferrer-Policy: strict-origin'
  }
};

const aiExamples = {
  AWS: [
    {name:'SupportGuardrail',guardrailId:'sample01',contentPolicy:{filters:[
      {type:'PROMPT_ATTACK',inputEnabled:true,inputStrength:'HIGH',inputAction:'NONE'}
    ]},sensitiveInformationPolicy:{piiEntities:[
      {type:'EMAIL',action:'ANONYMIZE',outputEnabled:true}
    ]}},
    {NotebookInstanceName:'forecast-lab',DirectInternetAccess:'Enabled',RootAccess:'Disabled'},
    {ModelName:'fraud-classifier',EnableNetworkIsolation:false}
  ],
  Azure: [
    {type:'Microsoft.CognitiveServices/accounts',name:'customer-assist',kind:'OpenAI',properties:{
      publicNetworkAccess:'Enabled',networkAcls:{defaultAction:'Allow'},disableLocalAuth:true,restrictOutboundNetworkAccess:true}},
    {type:'Microsoft.CognitiveServices/accounts/raiPolicies',name:'support-filters',properties:{
      contentFilters:[{name:'Hate',source:'Prompt',enabled:true,blocking:false}]}},
    {type:'Microsoft.MachineLearningServices/workspaces',name:'ml-production',properties:{
      publicNetworkAccess:'Disabled',managedNetwork:{isolationMode:'AllowOnlyApprovedOutbound'}}}
  ],
  'Google Cloud': [
    {name:'projects/sample/locations/us-central1/endpoints/123',displayName:'assistant-v2',
      predictRequestResponseLoggingConfig:{enabled:true,samplingRate:0.1},deployedModels:[{enableAccessLogging:false}]},
    {name:'projects/sample/locations/us-central1-a/instances/ml-lab',gceSetup:{
      disablePublicIp:true,enableIpForwarding:false,shieldedInstanceConfig:{enableSecureBoot:false,enableIntegrityMonitoring:true,enableVtpm:true}}}
  ]
};
function demoInputs() {
  const inputs = [];
  function add(label,data) {inputs.push({label,text:typeof data==='string'?data:JSON.stringify(data)})}
  function policy(PolicyName,Action,Resource='*',legacy=false) {
    return {PolicyName,PolicyDocument:{Version:legacy?'2008-10-17':'2012-10-17',
      Statement:[{Effect:'Allow',...(Action?{Action}:{NotAction:'iam:*'}),Resource}]}};
  }
  const assignment = (principalName,roleDefinitionName,group='')=>({principalName,roleDefinitionName,scope:'/subscriptions/production'+group});
  const binding = (projectId,role,member='group:developers@example.com')=>({projectId,bindings:[{role:'roles/'+role,members:[member]}]});
  const block = Bucket=>({Bucket,PublicAccessBlockConfiguration:{
    BlockPublicAcls:false,IgnorePublicAcls:true,BlockPublicPolicy:true,RestrictPublicBuckets:true}});
  add('policies.json', [policy('AdminAccessPolicy','*')]);
  for (const [provider,records] of Object.entries(aiExamples)) add(provider+'-AI.json',records);
  add('roles.json', [{roleName:'PlatformAdmin',roleType:'CustomRole',permissions:[{actions:['*'],dataActions:['*/read']}]},
    assignment('prod-ops-team','Owner'),assignment('release-bot','Contributor')]);
  add('project-iam.json',[binding('analytics-prod','storage.admin','allUsers'),binding('core-infra','owner'),
    binding('billing-prod','viewer'),binding('events-dev','editor'),binding('metrics-prod','monitoring.viewer'),
    binding('test-images','storage.objectViewer'),binding('artifacts','artifactregistry.reader')]);
  add('iam-export.json',[
    policy('S3FullAccess','s3:*'),
    policy('DeployServiceRole','iam:PassRole'),
    {RoleName:'ci-runner',AttachedManagedPolicies:[{PolicyArn:'arn:aws:iam::aws:policy/AdministratorAccess'},{PolicyArn:'arn:aws:iam::aws:policy/ReadOnlyAccess'}]},
    policy('WorkloadPolicy',null),
    policy('ReadQueue','sqs:ReceiveMessage','arn:aws:sqs:us-west-2:111122223333:events',true),
    policy('ViewerLogs','logs:GetLogEvents','arn:aws:logs:us-west-2:111122223333:log-group:app:*',true),
    ...['images','logs','uploads','exports'].map(k=>policy(k+'Reader','s3:GetObject','arn:aws:s3:::'+k+'/*')),
    block('prod-static-assets'),block('backup-eu')
  ]);
  add('storage.json',[
    {name:'stprodlogs',allowSharedKeyAccess:true,allowBlobPublicAccess:true,minimumTlsVersion:'TLS1_0',enableHttpsTrafficOnly:false},
    {name:'stappdata',allowSharedKeyAccess:false,allowBlobPublicAccess:false,minimumTlsVersion:'TLS1_2',enableHttpsTrafficOnly:true}
  ]);
  add('groups.json',['data','platform','product','sandbox','sales','design','dev'].map(k=>assignment(k,'Reader','/resourceGroups/'+k)));
  add('portal.example.com','HTTP/2 200\nContent-Type: text/html\nX-Frame-Options: DENY');
  return inputs;
}
if (typeof module !== 'undefined' && module.exports) module.exports = {samples, demoInputs, aiExamples};
