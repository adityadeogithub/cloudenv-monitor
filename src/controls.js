// Static comparisons against a conservative enterprise baseline. Never infer a
// provider default from an omitted field. "unknown" is outside the pass rate.
const Enterprise = (() => {
  const version = '2.0.0';
  const catalog = {};
  const providerNames = {AWS:'AWS', AZ:'Azure', GCP:'Google Cloud'};
  function add(id, severity, scope, title, explanation, fix) {
    const provider = providerNames[id.split('-')[0]];
    const group = id.includes('-AI-') ? 'AI security' : 'Cloud controls';
    catalog[id] = {id, provider, severity, scope, title, explanation, fix, group};
  }

  add('AWS-AI-01','High','Bedrock Guardrails','Prompt attack filter is not blocking',
    'The exported guardrail does not show an active blocking filter for prompt attacks. A guardrail definition alone cannot prove how the application calls its model.',
    'Enable the prompt attack filter on input with blocking and an appropriate strength. Confirm the deployed version is applied to untrusted content and enforce authorization outside the model.');
  add('AWS-AI-02','High','Bedrock Guardrails','Sensitive output filtering needs review',
    'The configured personal data policy has no active output protection for one or more listed entities. Other data protection layers may apply.',
    'Review the personal data types required by your policy. Configure blocking or anonymization on output, minimize data sent to the model and verify the result with synthetic data.');
  add('AWS-AI-03','Medium','SageMaker notebooks','Notebook has direct internet access',
    'The managed notebook permits direct internet access. This can bypass an approved path for external traffic.',
    'Confirm package and service dependencies. Use approved private endpoints or controlled egress and disable direct internet access where practicable.');
  add('AWS-AI-04','High','SageMaker notebooks','Notebook users have root access',
    'Users can make privileged changes inside this notebook instance. This does not indicate AWS account root access.',
    'Disable notebook user root access unless justified. Manage required packages through reviewed images or lifecycle configurations.');
  add('AWS-AI-05','High','SageMaker models','Model network isolation is off',
    'Model containers are not isolated by this control. Other network policies may restrict their connections.',
    'Enable network isolation for compatible models. For necessary connections, limit access to approved destinations and document the exception.');

  add('AZ-AI-01','High','Azure AI accounts','AI endpoint allows public networks by default',
    'Public network access is enabled and the default network rule allows connections. Authentication can still restrict use.',
    'Use a private endpoint where practical or deny by default and allow only approved networks. Verify application connectivity before removing existing paths.');
  add('AZ-AI-02','High','Azure AI accounts','AI account permits local keys',
    'Local key authentication allows a shared secret to be used for service access. Attribution and revocation can be harder than with managed identities.',
    'Move clients to Microsoft Entra identities with tightly scoped roles. Verify compatibility and disable local authentication.');
  add('AZ-AI-03','Medium','Azure AI accounts','AI outbound restriction is off',
    'The service-level outbound network restriction is disabled. Actual connectivity also depends on deployment and network controls.',
    'Inventory external data sources and enable supported outbound restrictions. Restrict destinations to approved resources and review private connections.');
  add('AZ-AI-04','Medium','Azure AI safety policies','Content filter is disabled or does not block',
    'At least one listed content filter is disabled or configured without blocking. Monitoring alone permits content to continue through that filter.',
    'Review the affected prompt and completion filters against the intended use. Enable blocking where required and confirm which policy is assigned to each deployment.');
  add('AZ-AI-05','Medium','Azure ML workspaces','ML workspace permits public network access',
    'The workspace allows requests over a public network. This setting alone does not establish unauthenticated access.',
    'Plan private access for users, compute, storage and build agents. Disable public network access where the workload supports it.');
  add('AZ-AI-06','High','Azure ML workspaces','ML outbound access needs restriction',
    'The managed network is disabled or allows general internet outbound connections. A customer-managed network can provide equivalent isolation.',
    'Review independent network controls. For a managed network, use approved outbound destinations only and document required external dependencies.');

  add('GCP-AI-01','Medium','Vertex AI Workbench','Workbench permits an external IP',
    'The instance configuration does not prohibit an external IP address. The actual address and reachability depend on network and organization policy.',
    'Disable public IP allocation unless required. Provide a managed private connection for authorized users and enforce egress controls.');
  add('GCP-AI-02','Medium','Vertex AI Workbench','Secure Boot is disabled',
    'The Workbench VM does not enforce Secure Boot. Boot software may run without the additional signature checks this setting provides.',
    'Check image and driver compatibility before enabling Secure Boot. Record an exception for incompatible, approved accelerators.');
  add('GCP-AI-03','Medium','Vertex AI Workbench','Boot integrity monitoring is off',
    'The VM is not configured to monitor changes against its trusted boot baseline.',
    'Enable the virtual TPM and integrity monitoring on supported images. Route integrity failures to the security team.');
  add('GCP-AI-04','Medium','Vertex AI Workbench','Notebook IP forwarding is enabled',
    'This VM is allowed to forward IP traffic, which is generally unnecessary for interactive model development.',
    'Turn off forwarding unless the instance has an approved routing function. Confirm that firewall and route changes are reviewed separately.');
  add('GCP-AI-05','High','Vertex AI endpoints','Prediction payloads are logged',
    'Sampled prediction requests and responses can be written to BigQuery. The data may contain personal, proprietary or regulated information.',
    'Confirm a documented purpose for payload collection. Minimize sensitive fields and sampling, restrict dataset access and enforce short retention. Disable payload logging when unnecessary.');
  add('GCP-AI-06','Medium','Vertex AI deployments','Prediction access logging is off',
    'The deployed model does not emit prediction access metadata through this setting. This is separate from recording request and response content.',
    'Enable access logs or verify equivalent telemetry. Review retention and alerts for unusual usage without collecting prompt content by default.');
  add('GCP-AI-07','Medium','Vertex AI Workbench','Virtual TPM is off',
    'The Workbench VM has disabled the virtual trusted platform module used for measured boot and integrity monitoring.',
    'Review image support and enable the virtual TPM on compatible instances. Confirm that boot integrity reports are collected after the change.');

  add('AWS-10','Critical','AWS account summary','Root password lacks MFA',
    'The summary reports an account root password and no root multi-factor authentication. Review how root access is managed for this account.',
    'Use central root management where appropriate. Otherwise enroll phishing-resistant MFA, protect recovery channels and monitor root activity.');
  add('AWS-11','Critical','AWS account summary','Root access keys are present',
    'The summary reports long-lived access keys for the AWS root user.',
    'Move approved workloads to short-lived role credentials. Verify dependencies before removing root keys and review root usage.');
  add('AWS-12','Medium','CloudTrail','Trail covers only one region',
    'This trail has regional scope. Other regional or organization trails may provide equivalent coverage.',
    'Verify that required events across all enabled regions are captured by a central trail and that delivery is working.');
  add('AWS-13','Medium','CloudTrail','Log file validation is off',
    'CloudTrail log file integrity validation is disabled for this trail.',
    'Enable log file validation, restrict access to the log destination and include integrity checks in incident procedures.');
  add('AZ-10','High','Azure Key Vault','Vault purge protection is off',
    'Protection against early permanent deletion is explicitly disabled. Deleted secrets or keys could be irrecoverable after a purge.',
    'Review retention and recovery requirements before enabling purge protection. Confirm restore procedures and note that enabling this setting is irreversible.');
  add('AZ-11','High','Azure Key Vault','Vault permits public networks by default',
    'Both public network access and a default allow rule are configured. Identity controls still apply.',
    'Prefer a private endpoint or a default deny network rule with a minimal set of approved network exceptions.');
  add('GCP-08','High','Google Cloud project IAM','Project-wide token creation role',
    'A project-level Service Account Token Creator binding can permit impersonation across multiple service accounts, subject to conditions and other controls.',
    'Confirm the project scope. Replace broad grants with bindings on the intended service accounts and review short-lived credential use.');
  add('GCP-09','Medium','Google Cloud project IAM','Project-wide service account use',
    'A project-level Service Account User binding can permit attaching a broad set of identities to workloads. Other permissions are also required.',
    'Grant service account use on specific identities only. Review which workloads can be created and which roles each identity holds.');

  const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const includes = (value, choices) => choices.includes(value);
  const bool = v => typeof v === 'boolean';
  const present = v => typeof v === 'string' && v.trim().length > 0;
  const text = (...values) => values.find(present)?.trim().replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,180);
  const incomplete = 'Required field is missing or has an unsupported value.';
  // emit receives true for a finding, false for a pass and null for missing evidence.
  function assess(doc,provider,base,emit) {
    const use = p => provider==='Auto'||provider===p;
    function evaluate(id,res,state,evidence,context='') {
      emit(id,state,res,state===null ? incomplete+' '+evidence:evidence,context);
    }
    function field(id,res,path,value,bad,good) {
      const state = includes(value,bad)?true:includes(value,good)?false:null;
      evaluate(id,res,state,state===null?path:path+' = '+value);
    }
    function flag(id,res,path,value,bad) {field(id,res,path,value,[bad],[!bad])}
    function publicNetwork(id,res,p) {
      const net=p.publicNetworkAccess,acl=p.networkAcls?.defaultAction;
      if (net==='Disabled') return evaluate(id,res,false,'publicNetworkAccess = Disabled');
      if (net==='Enabled' && includes(acl,['Allow','Deny']))
        return evaluate(id,res,acl==='Allow','publicNetworkAccess = Enabled · networkAcls.defaultAction = '+acl);
      evaluate(id,res,null,'publicNetworkAccess and networkAcls.defaultAction');
    }
    if (use('AWS')) {
      if (present(doc.guardrailId) || present(doc.guardrailArn)) {
        const res=text(doc.name,doc.guardrailId,base);
        const filters=doc.contentPolicy?.filters;
        const f=Array.isArray(filters) && filters.find(x=>x?.type==='PROMPT_ATTACK');
        const path='contentPolicy.filters · PROMPT_ATTACK';
        if (!Array.isArray(filters)||filters.some(x=>!present(x?.type))) evaluate('AWS-AI-01',res,null,path);
        else if (!f) evaluate('AWS-AI-01',res,true,path+' absent from the supplied filter list');
        else if (f.inputEnabled===false || f.inputAction==='NONE' || f.inputStrength==='NONE')
          evaluate('AWS-AI-01',res,true,path+' · '+(f.inputEnabled===false?'inputEnabled = false':f.inputAction==='NONE'?'inputAction = NONE':'inputStrength = NONE'));
        else evaluate('AWS-AI-01',res,f.inputEnabled===true && f.inputAction==='BLOCK' && includes(f.inputStrength,['LOW','MEDIUM','HIGH'])?false:null,path+' · inputEnabled, inputAction, inputStrength');
        const entities=doc.sensitiveInformationPolicy?.piiEntities;
        const name='sensitiveInformationPolicy.piiEntities';
        const off=x=>x?.outputEnabled===false || x?.outputAction==='NONE' || (x?.outputAction===undefined && x?.action==='NONE');
        const on=x=>x?.outputEnabled===true && present(x?.type) && includes(x.outputAction ?? x.action,['BLOCK','ANONYMIZE']);
        if (!Array.isArray(entities)) evaluate('AWS-AI-02',res,null,name);
        else if (!entities.length) evaluate('AWS-AI-02',res,true,name+' is empty');
        else if (entities.some(off)) evaluate('AWS-AI-02',res,true,name+' · output protection off for entry '+(entities.findIndex(off)+1));
        else evaluate('AWS-AI-02',res,entities.every(on)?false:null,name+' · type, outputEnabled and outputAction or action');
      }
      if (present(doc.NotebookInstanceName)||present(doc.NotebookInstanceArn)) {
        const res=text(doc.NotebookInstanceName,base);
        field('AWS-AI-03',res,'DirectInternetAccess',doc.DirectInternetAccess,['Enabled'],['Disabled']);
        field('AWS-AI-04',res,'RootAccess',doc.RootAccess,['Enabled'],['Disabled']);
      }
      if (present(doc.ModelArn) && doc.ModelArn.includes(':sagemaker:') || present(doc.ModelName) && 'EnableNetworkIsolation' in doc)
        flag('AWS-AI-05',text(doc.ModelName,base),'EnableNetworkIsolation',doc.EnableNetworkIsolation,false);
      const summary=doc.SummaryMap;
      if (object(summary)) {
        const {AccountMFAEnabled:mfa,AccountPasswordPresent:password}=summary;
        if(password!==0) evaluate('AWS-10',base,mfa===1?false:password===1 && mfa===0?true:null,
          password===1 && mfa===0?'AccountPasswordPresent = 1 · AccountMFAEnabled = 0':'AccountPasswordPresent and AccountMFAEnabled');
        field('AWS-11',base,'AccountAccessKeysPresent',summary.AccountAccessKeysPresent,[1],[0]);
      }
      const trails=Array.isArray(doc.trailList)?doc.trailList:object(doc.Trail)?[doc.Trail]:[doc];
      for(const trail of trails) {
        if (!present(trail?.TrailARN) && !(present(trail?.Name) && ('IsMultiRegionTrail' in trail || 'LogFileValidationEnabled' in trail))) continue;
        const res=text(trail.Name,base);
        flag('AWS-12',res,'IsMultiRegionTrail',trail.IsMultiRegionTrail,false);
        flag('AWS-13',res,'LogFileValidationEnabled',trail.LogFileValidationEnabled,false);
      }
    }
    if (use('Azure')) {
      const p=object(doc.properties)?doc.properties:doc;
      const type=typeof doc.type==='string'?doc.type.toLowerCase():'';
      const res=text(doc.name,base);
      if (type==='microsoft.cognitiveservices/accounts' || (!type && ['OpenAI','AIServices','CognitiveServices'].includes(doc.kind))) {
        publicNetwork('AZ-AI-01',res,p);
        flag('AZ-AI-02',res,'disableLocalAuth',p.disableLocalAuth,false);
        flag('AZ-AI-03',res,'restrictOutboundNetworkAccess',p.restrictOutboundNetworkAccess,false);
      }
      if(type==='microsoft.cognitiveservices/accounts/raipolicies') {
        const f=p.contentFilters;
        const valid=Array.isArray(f) && f.length;
        const off=x=>x?.enabled===false || x?.blocking===false;
        const on=x=>x?.enabled===true && x?.blocking===true;
        if(valid && f.some(off)){
          const i=f.findIndex(off);
          evaluate('AZ-AI-04',res,true,'contentFilters['+i+'].'+(f[i].enabled===false?'enabled':'blocking')+' = false');
        } else evaluate('AZ-AI-04',res,valid && f.every(on)?false:null,'properties.contentFilters · enabled and blocking');
      }
      if(type==='microsoft.machinelearningservices/workspaces') {
        field('AZ-AI-05',res,'publicNetworkAccess',p.publicNetworkAccess,['Enabled'],['Disabled']);
        field('AZ-AI-06',res,'managedNetwork.isolationMode',p.managedNetwork?.isolationMode,['Disabled','AllowInternetOutbound'],['AllowOnlyApprovedOutbound']);
      }
      if(type==='microsoft.keyvault/vaults') {
        flag('AZ-10',res,'enablePurgeProtection',p.enablePurgeProtection,false);
        publicNetwork('AZ-11',res,p);
      }
    }
    if (use('Google Cloud')) {
      const res=text(doc.displayName,doc.name,doc.projectId,base);
      if (object(doc.gceSetup)) {
        const s=doc.gceSetup;
        flag('GCP-AI-01',res,'gceSetup.disablePublicIp',s.disablePublicIp,false);
        flag('GCP-AI-02',res,'shieldedInstanceConfig.enableSecureBoot',s.shieldedInstanceConfig?.enableSecureBoot,false);
        flag('GCP-AI-03',res,'shieldedInstanceConfig.enableIntegrityMonitoring',s.shieldedInstanceConfig?.enableIntegrityMonitoring,false);
        flag('GCP-AI-04',res,'gceSetup.enableIpForwarding',s.enableIpForwarding,true);
        flag('GCP-AI-07',res,'shieldedInstanceConfig.enableVtpm',s.shieldedInstanceConfig?.enableVtpm,false);
      }
      if (Array.isArray(doc.deployedModels)||object(doc.predictRequestResponseLoggingConfig)||
        (present(doc.name) && /^projects\/[^/]+\/locations\/[^/]+\/endpoints\/[^/]+$/.test(doc.name))) {
        flag('GCP-AI-05',res,'predictRequestResponseLoggingConfig.enabled',doc.predictRequestResponseLoggingConfig?.enabled,true);
        if (Array.isArray(doc.deployedModels)) doc.deployedModels.forEach((m,i)=>{
          const enabled=m?.enableAccessLogging;
          evaluate('GCP-AI-06',res,bool(enabled)?!enabled:null,
            'deployedModels['+i+'].enableAccessLogging'+(bool(enabled)?' = '+enabled:''),'Deployment '+(i+1));
        });
      }
      const project=present(doc.resource) ? /^projects\/[^/]+$/.test(doc.resource) :
        present(doc.projectId) && !present(doc.name) && !object(doc.iamConfiguration);
      const bindings=doc.bindings ?? doc.iamPolicy?.bindings;
      if (project && Array.isArray(bindings)) bindings.forEach((binding,i)=>{
        const id={'roles/iam.serviceAccountTokenCreator':'GCP-08','roles/iam.serviceAccountUser':'GCP-09'};
        if (typeof binding?.role!=='string' || !Object.hasOwn(id,binding.role)) return;
        const state=Array.isArray(binding.members) && binding.members.some(present)?true:null;
        evaluate(id[binding.role],text(doc.resource,doc.projectId,base),state,'Project binding · '+binding.role,
          'Binding '+(i+1)+(binding.condition?' · Conditional grant. Review its restrictions.':''));
      });
    }
  }

  // Human reviews are declarations recorded by the operator. They are never
  // inferred from a cloud setting or mixed into the automated pass rate.
  const manual = [
    ['Prompt injection','Keep user input, retrieved documents and tool results separate from trusted instructions. Check that external content cannot grant permissions.','Document the trust boundaries and a safety evaluation on synthetic data.'],
    ['Sensitive information disclosure','Minimize personal and confidential data sent to models, logs and evaluation systems. Check residency, provider retention and training agreements.','Reference the data flow review, retention settings and approved processing regions.'],
    ['Supply chain','Approve model, dataset, dependency and tool sources. Track versions, provenance and the ability to roll back.','Reference the approved inventory, release review and rollback record.'],
    ['Data and model poisoning','Limit who can contribute training and retrieval data. Require provenance, quality review and a recovery path.','Reference ingestion approvals, data quality checks and recovery tests.'],
    ['Improper output handling','Treat generated content as untrusted. Validate structured outputs and encode them for the destination before use.','Reference schema validation tests and the application output handling review.'],
    ['Excessive agency','Restrict each agent and tool to the authenticated user’s permissions. Require human approval for sensitive changes and enforce limits outside the model.','Reference the tool permission matrix and approval workflow tests.'],
    ['System prompt leakage','Keep credentials and authorization logic out of instructions. Store secrets in a managed secret store with independently enforced access.','Reference the prompt review and the service identity design. Do not paste secrets.'],
    ['Vector and embedding isolation','Enforce tenant and document access rules during indexing, retrieval and caching. Propagate deletions to indexes and backups.','Reference tenant isolation tests and a deletion verification record.'],
    ['Misinformation','Check cited sources and factual accuracy on representative examples. Require human review before consequential decisions.','Reference evaluation results, acceptance thresholds and escalation criteria.'],
    ['Unbounded consumption','Set per-tenant request, token, cost and tool execution limits. Monitor usage and provide an emergency stop.','Reference budget alerts, rate limits and the incident response exercise.']
  ].map(([title,question,evidence],i)=>({id:'LLM'+String(i+1).padStart(2,'0'),title,question,evidence}));
  return {catalog, assess, version, manual};
})();
if (typeof module!=='undefined' && module.exports) module.exports=Enterprise;
