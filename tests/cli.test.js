const test=require('node:test');
const assert=require('node:assert/strict');
const {assessFiles}=require('../strata.js');
const {spawnSync}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const fixture=path.join(__dirname,'../examples/enterprise/aws-ai.json');
test('command exits with selected severity and does not print identifiers',()=>{
  const run=spawnSync(process.execPath,[path.join(__dirname,'../strata.js'),fixture],{encoding:'utf8'});
  assert.equal(run.status,1);
  const result=JSON.parse(run.stdout);
  assert.equal(result.findings,3);
  assert.equal(result.thresholdFindings,2);
  assert.ok(!/SupportGuardrail|sample01|aws-ai.json|forecast-lab/.test(run.stdout));
  assert.equal(assessFiles(['--fail-on','critical',fixture]).exitCode,0);
});
test('required rules prevent a clean result for absent evidence',()=>{
  const result=assessFiles(['--require','AZ-10,AWS-AI-01',fixture]);
  assert.equal(result.exitCode,2);
  assert.deepEqual(result.missingRules,['AZ-10']);
  assert.equal(result.thresholdFindings,2);
});
test('invalid options, missing files and empty runs are rejected',()=>{
  for (const args of [[],['unknown.json'],['--require','UNKNOWN',fixture],['--fail-on','off',fixture]]) {
    assert.equal(assessFiles(args).exitCode,2);
  }
});
test('incomplete and invalid inputs cannot satisfy the threshold',()=>{
  const folder=fs.mkdtempSync(path.join(__dirname,'cli-'));
  const file=path.join(folder,'test.json');
  try{
    for (const text of ['{','{}','{"guardrailId":"demo"}','[{"ModelName":"demo","EnableNetworkIsolation":true},{}]']){
      fs.writeFileSync(file,text);
      assert.equal(assessFiles([file]).exitCode,2);
    }
    fs.writeFileSync(file,'{"ModelName":"demo","EnableNetworkIsolation":true}');
    assert.equal(assessFiles(['--require','AWS-AI-05',file]).exitCode,0);
  }finally{
    fs.unlinkSync(file);
    fs.rmdirSync(folder);
  }
});
