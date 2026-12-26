#!/usr/bin/env node
// Offline configuration checks for explicit files. Report catalog metadata only
// so a routine CI log does not print user-supplied evidence or file names.
'use strict';
const fs = require('node:fs');
const {scan,levels,rules} = require('./src/review.js');
const {version} = require('./src/controls.js');

function assessFiles(args) {
  const inputs=[], required=new Set();
  let threshold='High',bytes=0;
  function invalid(error) {return {version,exitCode:2,decision:'invalid',error}}
  for(let i=0;i<args.length;i++) {
    const arg=args[i];
    if (arg==='--fail-on') {
      const level=(args[++i]||'').toLowerCase();
      threshold=levels.find(l=>l.toLowerCase()===level);
      if (!threshold) return invalid('Use Critical, High, Medium or Low with --fail-on.');
    } else if (arg==='--require') {
      for(const id of (args[++i]||'').split(',')) {
        if (!Object.hasOwn(rules,id)) return invalid('Specify known rule IDs with --require.');
        required.add(id);
      }
    } else {
      const label='Input '+(inputs.length+1);
      if (arg.startsWith('-') || !/\.(json|txt|headers)$/i.test(arg)) return invalid('Expected a JSON or header file. Use --help for syntax.');
      if (inputs.length===30) return invalid('Use up to 30 files per run.');
      try {
        const stat=fs.statSync(arg);
        if (!stat.isFile()) return invalid(label+' must be a regular file.');
        bytes+=stat.size;
        if(stat.size>5000000||bytes>20000000) return invalid('Files may be up to 5 MB each and 20 MB combined.');
        inputs.push({label,text:fs.readFileSync(arg,'utf8')});
      } catch {
        return invalid(label+' could not be read.');
      }
    }
  }
  if(!inputs.length) return invalid('Supply at least one local file. Use --help for syntax.');
  let report;
  try { report=scan(inputs) }
  catch(error) {
    const label=error.message.match(/^Input \d+/)?.[0]||'Input';
    return invalid(label+' was unsupported, too large or invalid. Review it locally in Strata.');
  }
  const missingRules=Array.from(required).filter(id=>{
    const entry=report.coverage[id];
    return !entry || entry.passed+entry.failed===0;
  });
  const thresholdFindings=report.findings.filter(f=>levels.indexOf(f.severity)<=levels.indexOf(threshold)).length;
  const incomplete=report.unknowns.length>0 || report.warnings.length>0 || missingRules.length>0 || !report.total;
  const exitCode=incomplete?2:thresholdFindings?1:0;
  return {
    version,exitCode,decision:['threshold_met','findings','incomplete'][exitCode],
    threshold,thresholdFindings,missingRules,checks:report.total,passRate:report.score,
    findings:report.findings.length,unknown:report.unknowns.length,warningCount:report.warnings.length,
    coverage:Object.entries(report.coverage).map(([id,result])=>({id,title:rules[id].title,severity:rules[id].severity,...result}))
  };
}

if (require.main===module) {
  const args=process.argv.slice(2);
  if (args.length===1 && args[0]==='--help') {
    console.log('node strata.js [--fail-on High] [--require AWS-AI-01,AZ-AI-02] FILE...\n'+
      'Exit 0 meets the configured threshold. Exit 1 indicates findings at or above the threshold.\n'+
      'Exit 2 indicates invalid or incomplete input. Review missing evidence before relying on the result.');
  } else {
    const result=assessFiles(args);
    console.log(JSON.stringify(result,null,2));
    process.exitCode=result.exitCode;
  }
}
module.exports={assessFiles};
