'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const roles=['viewer','aws','azure','gcp'];
function secret(name){
  const file=process.env[name+'_FILE'];
  return (file?fs.readFileSync(file,'utf8'):process.env[name]||'').trim();
}
function loadKeys(dir){
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const keys={};
  for (const role of roles) {
    const name='STRATA_'+role.toUpperCase()+'_KEY';
    let token=secret(name);
    if (!token){
      if(process.env[name+'_FILE']||process.env[name]!==undefined) throw Error('Empty '+name);
      const file=path.join(dir,role+'.key');
      if(!fs.existsSync(file))
        fs.writeFileSync(file,randomBytes(32).toString('hex')+'\n',{mode:0o600,flag:'wx'});
      token=fs.readFileSync(file,'utf8').trim();
    }
    if(!/^[A-Za-z0-9_-]{40,128}$/.test(token)||Object.values(keys).includes(token))throw Error('Each key must be distinct and 40–128 URL-safe characters');
    keys[role]=token;
  }
  return keys;
}
if(require.main===module){
  const role=process.argv[2];
  if(!roles.includes(role))throw Error('Use node server/keys.js viewer|aws|azure|gcp');
  console.log(loadKeys(process.env.STRATA_DATA||'./data')[role]);
}
module.exports={loadKeys,secret};
