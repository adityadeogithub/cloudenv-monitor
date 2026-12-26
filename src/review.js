// The analyzer is pure local code. Keep raw documents out of the returned report.
const Review = (() => {
  const controls = typeof Enterprise === 'undefined' ? require('./controls.js') : Enterprise;
  const providers = ['AWS', 'Azure', 'Google Cloud', 'Website'];
  const levels = ['Critical', 'High', 'Medium', 'Low'];
  const rules = {...controls.catalog};
  function rule(id, severity, title, scope, explanation, fix) {
    const provider = providers[['AWS', 'AZ', 'GCP', 'WEB'].indexOf(id.split('-')[0])];
    rules[id] = {id, provider, severity, title, scope, explanation, fix, group:provider==='Website'?'Website':'Cloud controls'};
  }
  rule('AWS-01', 'Critical', 'IAM policy grants full access', 'IAM policies',
    'An Allow statement covers every action on every resource. This is an administrative grant wherever the policy applies.',
    'Replace both wildcards with the actions and resource ARNs required for this workload. Review applicable conditions, boundaries and explicit denies before changing access.');
  rule('AWS-02', 'Critical', 'IAM role trusts all principals', 'IAM trust policies',
    'An Allow statement names a wildcard principal without a condition. The role trust boundary may be wider than intended.',
    'Limit trust to the specific accounts, roles or service principals that need the role. Add appropriate source, organization or identity conditions and review existing use.');
  rule('AWS-03', 'High', 'Resource policy allows a public principal', 'Resource policies',
    'An Allow statement names everyone without a restriction in its condition. Other controls may still prevent public access.',
    'Replace the wildcard principal with the intended identities. Confirm whether public access is required and review the resource’s public access controls.');
  rule('AWS-04', 'High', 'Service permissions use a wildcard', 'IAM policies',
    'The policy allows all actions for a service across all resources, including actions added in the future.',
    'List the specific actions the workload uses. Where the service supports resource-level permissions, scope them to the required resources.');
  rule('AWS-05', 'High', 'Unrestricted role passing', 'IAM policies',
    'The statement expressly allows iam:PassRole on every resource. Review which roles can be passed to services.',
    'Limit iam:PassRole to named role ARNs and restrict the receiving service with iam:PassedToService where appropriate.');
  rule('AWS-06', 'Medium', 'Public access block is incomplete', 'S3 public access settings',
    'One or more S3 Block Public Access controls are switched off. This alone does not establish that any object is public.',
    'Review intended sharing and enable all four Block Public Access settings where possible. Verify both account and bucket controls.');
  rule('AWS-07', 'Medium', 'Policy uses an action exclusion', 'IAM policies',
    'Allow with NotAction on all resources can include permissions beyond the named exceptions.',
    'Replace broad exclusions with a list of approved actions and defined resources. Check for permissions introduced by new services.');
  rule('AWS-08', 'Low', 'IAM policy uses a legacy version', 'IAM policies',
    'The policy language version is 2008-10-17. This version predates modern policy variable handling.',
    'Review the statement for variables, set Version to 2012-10-17 and validate the intended permissions.');
  rule('AWS-09', 'High', 'Administrator policy attached', 'Managed policy attachments',
    'The identity has the AWS-managed AdministratorAccess policy attached. Its effective access depends on other controls.',
    'Confirm this is a designated administrator. Replace standing administrative access with task-specific roles or time-limited elevation.');

  rule('AZ-01', 'Critical', 'Custom role grants full access', 'Azure custom roles',
    'A role permission block grants all management actions without exceptions. A definition only grants access when it is assigned.',
    'Review current assignments. Replace the wildcard with explicit operations and narrow the assignable scopes.');
  rule('AZ-02', 'High', 'Owner assigned at a broad scope', 'Azure role assignments',
    'Owner grants resource management and access delegation at subscription, management group or tenant scope.',
    'Validate the assignment with its owner. Use a smaller scope and a task-specific role, or time-limited activation through Privileged Identity Management.');
  rule('AZ-03', 'Medium', 'Subscription-wide Contributor access', 'Azure role assignments',
    'Contributor allows wide management access across this subscription or a parent scope.',
    'Identify the required resources and use a narrower role at resource group or resource scope.');
  rule('AZ-04', 'High', 'Broad access administration rights', 'Azure role assignments',
    'A role that manages access is assigned across a subscription or a higher scope.',
    'Restrict access management to the required scope and review conditions, activation and approval requirements.');
  rule('AZ-05', 'Medium', 'Anonymous blob access is enabled', 'Azure Storage',
    'The storage account allows containers to opt into anonymous read access. Actual exposure depends on each container.',
    'Review container access levels and turn off Allow Blob anonymous access on accounts that do not require public access.');
  rule('AZ-06', 'High', 'Secure transfer is disabled', 'Azure Storage',
    'The account does not require HTTPS for supported storage requests.',
    'Enable secure transfer required. Verify that clients and integrations use HTTPS.');
  rule('AZ-07', 'Medium', 'Storage allows older TLS versions', 'Azure Storage',
    'The configured minimum TLS version is below TLS 1.2.',
    'Check that all clients support TLS 1.2 or later, then raise the account’s minimum TLS version.');
  rule('AZ-08', 'High', 'Custom role allows all data actions', 'Azure custom roles',
    'The role definition contains a wildcard for data actions with no exclusions.',
    'Limit data actions to the operations required by the workload and review assignments and resource scope.');
  rule('AZ-09', 'Low', 'Shared key access is enabled', 'Azure Storage',
    'The account permits key-based authorization in addition to identity-based access.',
    'Inventory clients that require shared keys. Where supported, migrate to Microsoft Entra authorization and disable shared key access.');

  rule('GCP-01', 'Critical', 'Public principal has a privileged role', 'IAM bindings',
    'A public or globally authenticated principal is bound to a powerful role. Conditions and provider restrictions may limit its effect.',
    'Remove broad membership after validating dependencies. Grant the minimum required role to specific managed identities and check inherited bindings.');
  rule('GCP-02', 'High', 'IAM binding grants public access', 'IAM bindings',
    'The role lists allUsers or allAuthenticatedUsers. The latter includes identities outside your organization.',
    'Confirm whether the data or service is intended to be public. Otherwise replace the public member with named identities or managed groups.');
  rule('GCP-03', 'High', 'Basic Owner role assigned', 'IAM bindings',
    'The basic Owner role combines broad management permissions and access delegation.',
    'Reserve Owner for controlled administrative use. Replace ordinary assignments with predefined roles for the required services.');
  rule('GCP-04', 'Medium', 'Basic Editor role assigned', 'IAM bindings',
    'The basic Editor role includes broad write access that can exceed a workload’s needs.',
    'Use service-specific predefined roles based on actual responsibilities and review inherited permissions.');
  rule('GCP-05', 'Low', 'Basic Viewer role assigned', 'IAM bindings',
    'The basic Viewer role may allow more read access than a specific task requires.',
    'Confirm which resources the identity should see. Prefer service-specific read-only roles where practical.');
  rule('GCP-06', 'Medium', 'Uniform bucket access is disabled', 'Cloud Storage',
    'Object ACLs can grant access alongside bucket IAM policy when uniform bucket-level access is disabled.',
    'Review existing object ACLs and migrate intended grants to IAM before enabling uniform bucket-level access.');
  rule('GCP-07', 'High', 'Custom role can change IAM policies', 'Custom IAM roles',
    'The custom role includes a permission to set IAM policies. Assignments may delegate management of other identities’ access.',
    'Review who holds this role and separate access administration from routine operations. Remove unnecessary setIamPolicy permissions.');

  rule('WEB-01', 'Medium', 'Content security policy is missing', 'HTML response headers',
    'The provided headers have no enforcing Content-Security-Policy. A report-only policy does not enforce restrictions.',
    'Design a policy for your application’s scripts and resources. Test it in report-only mode, then deploy the enforcing header.');
  rule('WEB-02', 'Medium', 'Strict transport security is missing', 'HTTPS response headers',
    'The HTTPS response does not contain a valid positive HSTS max-age. Browsers may have no persistent HTTPS requirement for this host.',
    'Verify HTTPS availability and set Strict-Transport-Security with a positive max-age. Increase the duration gradually and validate subdomains before including them.');
  rule('WEB-03', 'Medium', 'Frame protection is missing', 'HTML response headers',
    'No restrictive frame-ancestors directive or supported X-Frame-Options value was found in the provided response.',
    'Set a frame-ancestors directive that lists only allowed parents, or use the value ‘none’ in single quotes if embedding is unnecessary.');
  rule('WEB-04', 'Low', 'MIME type protection is missing', 'HTML response headers',
    'The response does not specify nosniff. Browsers should be instructed to honor declared content types.',
    'Serve correct Content-Type headers and set X-Content-Type-Options to nosniff.');
  rule('WEB-05', 'Low', 'Referrer policy needs review', 'HTML response headers',
    'No explicit privacy-preserving referrer policy was detected. Browser defaults vary.',
    'Consider Referrer-Policy set to strict-origin-when-cross-origin, same-origin or no-referrer, depending on your site’s needs.');

  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const list = value => Array.isArray(value) ? value : value == null ? [] : [value];
  const strings = value => list(value).filter(v => typeof v === 'string' && v.trim().length);
  const nameOf = (...args) => args.find(a => typeof a === 'string' && a.trim())?.trim().replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').slice(0,180);
  const publicBlock = ['BlockPublicAcls', 'IgnorePublicAcls', 'BlockPublicPolicy', 'RestrictPublicBuckets'];
  const roleNames = {
    '8e3af657-a8ff-443c-a75c-2fe8c4bcb635': 'Owner',
    'b24988ac-6180-42a0-ab88-20f7382dd24c': 'Contributor',
    '18d7d88d-d35e-4fb5-a5c3-7773c20a72d9': 'User Access Administrator',
    'f58310d9-a9f6-439a-9e8d-f62e7b41a168': 'Role Based Access Control Administrator'
  };
  const headerNames = ['content-security-policy', 'strict-transport-security', 'x-frame-options',
    'x-content-type-options', 'referrer-policy', 'content-type','content-security-policy-report-only',
    'date','server','cache-control','permissions-policy','content-length','etag','vary'];
  function readHeaders(raw) {
    const headers = Object.create(null);
    const blocks = raw.trim().split(/\r?\n\s*\r?\n/);
    if (blocks.length > 1) throw Error('Use one set of response headers without a body or redirects.');
    let status = false;
    for (const [i, line] of raw.trim().split(/\r?\n/).entries()) {
      if (!i && /^HTTP\/\d(?:\.\d)?\s+\d{3}\b/i.test(line)) {status=true;continue}
      const m = line.match(/^([\w-]+):[ \t]*(.*)$/);
      if (!m) throw Error('Paste response headers as one Name: value per line.');
      const key = m[1].toLowerCase();
      if (headerNames.includes(key)) (headers[key] ||= []).push(m[2].trim());
    }
    if (!Object.keys(headers).length && !status) throw Error('Include the HTTP status line or recognized response headers.');
    return headers;
  }

  function scan(inputs) {
    const findings = [], counts = {}, warnings = [], unknowns = [], coverage = {};
    let total = 0, skipped = 0, source = '', item = '', hasConditions = false;
    function check(id, failed, resource, evidence, context='') {
      if (total+unknowns.length>=60000 || findings.length+unknowns.length>=5000) throw Error('Too many checks for one report. Split the input into smaller scans.');
      const {provider} = rules[id];
      const tally = coverage[id] ||= {passed:0,failed:0,unknown:0};
      if (failed===null) {
        tally.unknown++;
        unknowns.push({id,provider,source,resource,evidence,context:[item,context].filter(Boolean).join(' · ')});
        counts[provider] ||= 0;
        return;
      }
      tally[failed?'failed':'passed']++;
      total++;
      counts[provider] = (counts[provider] || 0) + 1;
      if (failed) findings.push({...rules[id],resource,source,evidence,context:[item,context].filter(Boolean).join(' · '),status:'Open',number:findings.length+1});
    }
    function skip(){skipped++}
    function awsPolicy(doc, resource, trust=false) {
      if (typeof doc === 'string') {
        try {doc=JSON.parse(doc.trim().startsWith('%') ? decodeURIComponent(doc) : doc)} catch {return skip()}
      }
      if (!isObject(doc) || !list(doc.Statement).length) return skip();
      const start = total;
      list(doc.Statement).forEach((s,index)=>{
        if (!isObject(s) || !['Allow','Deny'].includes(s.Effect)) return skip();
        const actions = strings(s.Action).map(x=>x.toLowerCase());
        if (!actions.length && !strings(s.NotAction).length) return skip();
        if (s.Effect === 'Deny') {
          // Deny statements do not grant access. They do not cancel other
          // statements here because the evaluator does not resolve effective IAM.
          check(trust?'AWS-02':'AWS-01',false,resource,'');
          return;
        }
        const all = strings(s.Resource).includes('*');
        const publicAccess = s.Principal === '*' || strings(s.Principal?.AWS).includes('*');
        const isTrust = trust || (s.Principal != null && s.Resource == null && actions.some(a=>a.startsWith('sts:assumerole')));
        const conditioned = isObject(s.Condition) && Object.keys(s.Condition).length > 0;
        if (conditioned) hasConditions=true;
        const context = 'Statement ' + (index+1) + (s.Sid ? ' · ' + nameOf(s.Sid,'Unnamed') : '') + (conditioned ? ' · Conditions present. Their effect was not evaluated.' : '');
        if (isTrust && s.Principal == null) return skip();
        if (s.Principal != null) {
          check(isTrust ? 'AWS-02':'AWS-03', publicAccess && !conditioned,resource, 'Effect = Allow · Principal = * · No condition', context);
        }
        if (isTrust) return;
        if (!strings(s.Resource).length) return skip();
        if (strings(s.NotAction).length) {
          check('AWS-07',all,resource,'Effect = Allow · NotAction present · Resource = *',context);
          return;
        }
        check('AWS-01',actions.includes('*') && all,resource, 'Effect = Allow · Action = * · Resource = *',context);
        const service = actions.find(a=>/^[a-z0-9-]+:\*$/.test(a));
        check('AWS-04',!!service && all,resource,'Action = '+service+' · Resource = *',context);
        check('AWS-05',actions.includes('iam:passrole') && all,resource,'Action = iam:PassRole · Resource = *',context);
      });
      if (total>start && typeof doc.Version==='string')
        check('AWS-08',doc.Version === '2008-10-17',resource,'Version = 2008-10-17');
    }
    function aws(obj, base) {
      if (!isObject(obj)) return skip();
      const resource = nameOf(obj.RoleName,obj.UserName,obj.GroupName,obj.PolicyName,obj.Bucket,obj.Name,base);
      if (obj.Statement) awsPolicy(obj,resource);
      if (obj.PolicyDocument) awsPolicy(obj.PolicyDocument,resource);
      if (obj.AssumeRolePolicyDocument) awsPolicy(obj.AssumeRolePolicyDocument,resource,true);
      if (obj.PolicyVersion?.Document) awsPolicy(obj.PolicyVersion.Document,resource);
      if (obj.Policy && (typeof obj.Policy==='string'||obj.Policy.Statement)) awsPolicy(obj.Policy,resource);
      if (isObject(obj.Role)) aws(obj.Role,resource);
      for (const key of ['Roles','RoleDetailList','UserDetailList','GroupDetailList','Policies','RolePolicyList','UserPolicyList','GroupPolicyList']) {
        for (const child of list(obj[key])) {
          if (!isObject(child)) {skip();continue}
          const prior = total;
          if (key.endsWith('PolicyList') && child.PolicyDocument) awsPolicy(child.PolicyDocument,resource+' / '+nameOf(child.PolicyName,'inline'));
          else aws(child,resource);
          if (total===prior) skip();
        }
      }
      for (const v of list(obj.PolicyVersionList)) if (v?.IsDefaultVersion === true) awsPolicy(v.Document,resource);
      for (const attachment of list(obj.AttachedManagedPolicies || obj.AttachedPolicies)) {
        if (typeof attachment?.PolicyArn!=='string') {skip();continue}
        check('AWS-09',/^arn:[^:]+:iam::aws:policy\/AdministratorAccess$/.test(attachment.PolicyArn),resource,'Attached policy = AdministratorAccess');
      }
      const block = obj.PublicAccessBlockConfiguration || obj;
      const flags = publicBlock.filter(k=>typeof block[k] === 'boolean');
      if (flags.length) {
        const off = flags.filter(k=>!block[k]);
        check('AWS-06',!!off.length,resource,off.map(k=>k+' = false').join(' · '));
        if (flags.length<4) skip();
      }
    }
    function azure(obj,base) {
      const props = isObject(obj.properties) ? obj.properties : obj;
      const res = nameOf(props.principalName,props.DisplayName,props.principalId,props.ObjectId,props.roleName,obj.name,obj.Name,base);
      const roleId = (nameOf(props.roleDefinitionId,props.RoleDefinitionId)||'').split('/').pop().toLowerCase();
      const role = nameOf(props.roleDefinitionName,props.RoleDefinitionName,Object.hasOwn(roleNames,roleId)?roleNames[roleId]:null);
      const scope = props.scope ?? props.Scope;
      if (typeof scope==='string' && scope.startsWith('/') && role) {
        const wide = /^(?:\/|\/subscriptions\/[^/]+\/?|\/providers\/microsoft.management\/managementgroups\/[^/]+\/?)$/i.test(scope);
        const note = (props.condition || props.Condition) ? 'Assignment has a condition. Review its effect separately.' : '';
        if (note) hasConditions=true;
        const data = 'Role = '+role+' · Scope = '+scope.slice(0,250);
        check('AZ-02',wide && /^Owner$/i.test(role),res,data,note);
        check('AZ-03',wide && /^Contributor$/i.test(role),res,data,note);
        check('AZ-04',wide && /^(User Access Administrator|Role Based Access Control Administrator)$/i.test(role),res,data,note);
      }
      const isBuiltIn = props.roleType==='BuiltInRole' || props.type==='BuiltInRole' || props.IsCustom===false || props.isCustom===false;
      if (!isBuiltIn) for (const perm of list(props.permissions || props.Permissions || props)) {
        if (!isObject(perm)) {skip();continue}
        for (const [key,exc,id] of [['actions','notActions','AZ-01'],['dataActions','notDataActions','AZ-08']]) {
          const values = strings(perm[key] ?? perm[key[0].toUpperCase()+key.slice(1)]);
          const excluded = strings(perm[exc] ?? perm[exc[0].toUpperCase()+exc.slice(1)]);
          if (values.length) check(id, values.includes('*') && excluded.length===0,res,key+' = ["*"] · '+exc+' is empty');
        }
      }
      if (typeof props.allowBlobPublicAccess==='boolean') check('AZ-05',props.allowBlobPublicAccess,res,'allowBlobPublicAccess = true');
      const secure = props.supportsHttpsTrafficOnly ?? props.enableHttpsTrafficOnly;
      if (typeof secure === 'boolean') check('AZ-06',!secure,res,'HTTPS-only traffic = false');
      if (typeof props.minimumTlsVersion==='string' && /^TLS1[_.][0-3]$/i.test(props.minimumTlsVersion))
        check('AZ-07',/^TLS1[_.][01]$/i.test(props.minimumTlsVersion),res,'minimumTlsVersion = '+props.minimumTlsVersion);
      if (typeof props.allowSharedKeyAccess==='boolean') check('AZ-09',props.allowSharedKeyAccess,res,'allowSharedKeyAccess = true');
    }
    function google(obj, base) {
      const res = nameOf(obj.projectId, obj.resource, obj.name, obj.title, base);
      const bindings = list(obj.bindings || obj.iamPolicy?.bindings || (obj.role && obj.members ? obj:null));
      for (const [index,binding] of bindings.entries()) {
        const role = binding?.role;
        const members = strings(binding?.members);
        if (typeof role!=='string'|| !/^(?:roles|(?:projects|organizations)\/[^/]+\/roles)\/[^/]+$/.test(role) || !members.length) {skip();continue}
        const pub = members.find(a=>['allUsers','allAuthenticatedUsers'].includes(a));
        const privileged = /^roles\/(?:owner|editor|.*[Aa]dmin|iam.serviceAccountTokenCreator)$/.test(role);
        const detail = 'Role = '+role.slice(0,120)+' · '+(pub || members.length+' named member'+(members.length===1?'':'s'));
        if (binding.condition) hasConditions=true;
        const note = 'Binding '+(index+1)+(binding.condition?' · Has a condition. Review its effect separately.':'');
        check(privileged?'GCP-01':'GCP-02',!!pub,res,detail,note);
        if (!pub) {
          for (const [k,id] of [['owner','GCP-03'],['editor','GCP-04'],['viewer','GCP-05']])
            check(id, role==='roles/'+k,res,detail,note);
        }
      }
      const uniform = obj.iamConfiguration?.uniformBucketLevelAccess?.enabled;
      if (typeof uniform === 'boolean') check('GCP-06',!uniform,res,'uniformBucketLevelAccess.enabled = false');
      if (strings(obj.includedPermissions).length) {
        const match = strings(obj.includedPermissions).find(p=>p.endsWith('.setIamPolicy'));
        check('GCP-07',!!match,res,'includedPermissions contains '+match);
      }
    }
    function website(raw,base) {
      const headers = readHeaders(raw);
      const h = key=>headers[key] || [];
      if (h('content-type').length && !h('content-type').some(t=>/^(text\/html|application\/xhtml\+xml)\b/i.test(t)))
        throw Error('Use the response headers of an HTTPS HTML page. Other content types are outside these checks.');
      const csp = h('content-security-policy').filter(Boolean);
      const ancestors = csp.flatMap(p=>p.split(';')).map(d=>d.trim().split(/\s+/)).filter(tokens=>tokens[0].toLowerCase()==='frame-ancestors');
      const frame = ancestors.length ? ancestors.some(tokens=>tokens.length>1 && !tokens.includes('*')) :
        h('x-frame-options').some(v=>/^(DENY|SAMEORIGIN)$/i.test(v));
      check('WEB-01',!csp.length,base,'No enforcing Content-Security-Policy header');
      check('WEB-02',!h('strict-transport-security').some(v=>/(?:^|;)\s*max-age\s*=\s*0*[1-9]\d*\s*(;|$)/i.test(v)),base,'Strict-Transport-Security has no positive max-age');
      check('WEB-03',!frame,base,ancestors.length?'The frame-ancestors directive is empty or includes a wildcard':'No frame-ancestors, DENY or SAMEORIGIN');
      check('WEB-04',!h('x-content-type-options').some(v=>/^nosniff$/i.test(v)),base,'X-Content-Type-Options is missing or differs from nosniff');
      check('WEB-05',!h('referrer-policy').some(v=>/^(strict-origin-when-cross-origin|no-referrer|strict-origin|same-origin)$/i.test(v.split(',').pop().trim())),base,'No recognized privacy-preserving Referrer-Policy');
    }
    if (!inputs.length || inputs.length>30) throw Error('Select between 1 and 30 inputs.');
    for (const input of inputs) {
      item = '';
      hasConditions = false;
      source = nameOf(input.label, 'Pasted input');
      const base = nameOf(source.replace(/\.(json|txt|headers)$/i,''),'Imported resource');
      const raw = input.text.trim();
      const provider = input.provider || 'Auto';
      const start = total + unknowns.length;
      const previousSkips = skipped;
      try {
        if (!raw) throw Error('This input is empty.');
        if (raw.length>5000000) throw Error('Use a file smaller than 5 MB.');
        if (provider==='Website' || (provider==='Auto' && !/^[\[{]/.test(raw))) website(raw,base);
        else {
          let parsed;
          try {parsed=JSON.parse(raw)} catch {throw Error('Invalid JSON. Check the format, quotes and commas.')}
          const items = list(parsed?.value ?? parsed);
          for (const [index,obj] of items.entries()) {
            item = items.length>1 ? 'Record '+(index+1):'';
            if (!isObject(obj)) {skip();continue}
            const was = total + unknowns.length;
            controls.assess(obj,provider,base,check);
            if (provider==='Auto' || provider==='AWS') aws(obj,base);
            if (provider==='Auto' || provider==='Azure') azure(obj,base);
            if (provider==='Auto' || provider==='Google Cloud') google(obj,base);
            if (was===total+unknowns.length) skip();
          }
        }
        if (total+unknowns.length===start) throw Error('No supported checks applied. See the input guide and include full policy or role details.');
        if (skipped>previousSkips) warnings.push(source+' contains unsupported or incomplete entries. Only recognized fields were checked.');
        if (hasConditions) warnings.push(source+' has conditional permissions. Rules check the declared grants without evaluating condition expressions. Review those conditions separately.');
      } catch(e) {
        throw Error(source+' — '+ (e instanceof RangeError ? 'Document nesting is too deep.' : e.message));
      }
    }
    findings.sort((a,b)=>levels.indexOf(a.severity)-levels.indexOf(b.severity));
    return {version:controls.version,total,counts,coverage,unknowns,findings,warnings,
      score:total?Math.round((total-findings.length)/total*100):null};
  }
  return {providers, levels, rules, scan};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Review;
