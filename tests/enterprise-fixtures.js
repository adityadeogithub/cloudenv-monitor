// Minimal synthetic exports, deliberately omitting some unrelated fields.
const bedrock=(props)=>({guardrailId:'demo',...props});
const notebook=(props)=>({NotebookInstanceName:'sandbox',...props});
const account=properties=>({kind:'OpenAI',properties});
const ml=properties=>({type:'Microsoft.MachineLearningServices/workspaces',properties});
const vault=properties=>({type:'Microsoft.KeyVault/vaults',properties});
const shielded=shieldedInstanceConfig=>({gceSetup:{shieldedInstanceConfig}});
const grant=role=>({resource:'projects/demo',bindings:[{role,members:['group:platform@example.com']}]});
const openNet={publicNetworkAccess:'Enabled',networkAcls:{defaultAction:'Allow'}};
module.exports={
  'AWS-AI-01':bedrock({contentPolicy:{filters:[{type:'PROMPT_ATTACK', inputAction:'NONE'}]}}),
  'AWS-AI-02':bedrock({sensitiveInformationPolicy:{piiEntities:[{type:'EMAIL',outputEnabled:false}]}}),
  'AWS-AI-03':notebook({DirectInternetAccess:'Enabled'}),
  'AWS-AI-04':notebook({RootAccess:'Enabled'}),
  'AWS-AI-05':{ModelName:'test',EnableNetworkIsolation:false},
  'AZ-AI-01':account(openNet),
  'AZ-AI-02':account({disableLocalAuth:false}),
  'AZ-AI-03':account({restrictOutboundNetworkAccess:false}),
  'AZ-AI-04':{type:'Microsoft.CognitiveServices/accounts/raiPolicies',properties:{contentFilters:[{enabled:true,blocking:false}]}},
  'AZ-AI-05':ml({publicNetworkAccess:'Enabled'}),
  'AZ-AI-06':ml({managedNetwork:{isolationMode:'AllowInternetOutbound'}}),
  'GCP-AI-01':{gceSetup:{disablePublicIp:false}},
  'GCP-AI-02':shielded({enableSecureBoot:false}),
  'GCP-AI-03':shielded({enableIntegrityMonitoring:false}),
  'GCP-AI-04':{gceSetup:{enableIpForwarding:true}},
  'GCP-AI-05':{predictRequestResponseLoggingConfig:{enabled:true}},
  'GCP-AI-06':{deployedModels:[{enableAccessLogging:false}]},
  'GCP-AI-07':shielded({enableVtpm:false}),
  'AWS-10':{SummaryMap:{AccountPasswordPresent:1,AccountMFAEnabled:0}},
  'AWS-11':{SummaryMap:{AccountAccessKeysPresent:1}},
  'AWS-12':{trailList:[{Name:'regional',IsMultiRegionTrail:false}]},
  'AWS-13':{Trail:{Name:'sample',LogFileValidationEnabled:false}},
  'AZ-10':vault({enablePurgeProtection:false}),
  'AZ-11':vault(openNet),
  'GCP-08':grant('roles/iam.serviceAccountTokenCreator'),
  'GCP-09':grant('roles/iam.serviceAccountUser')
};
