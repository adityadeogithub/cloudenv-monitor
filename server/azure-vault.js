'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');

function openVault(dir,keyDir,externalKey) {
  const filename=path.join(dir,'connection.enc');
  const keyFile=externalKey||path.join(keyDir,'master.key');
  if (!externalKey && !fs.existsSync(filename) && !fs.existsSync(keyFile))
    fs.writeFileSync(keyFile,randomBytes(32).toString('hex'),{mode:0o600,flag:'wx'});
  const hex=fs.readFileSync(keyFile,'utf8').trim();
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw Error('Invalid Azure encryption key');
  const key=Buffer.from(hex,'hex');
  return {
    load(){
      if (!fs.existsSync(filename)) return null;
      const buf=fs.readFileSync(filename);
      const decipher=createDecipheriv('aes-256-gcm',key,buf.subarray(0,12));
      decipher.setAuthTag(buf.subarray(12,28));
      return JSON.parse(Buffer.concat([decipher.update(buf.subarray(28)),decipher.final()]));
    },
    save(record){
      const iv=randomBytes(12);
      const cipher=createCipheriv('aes-256-gcm',key,iv);
      const body=Buffer.concat([cipher.update(JSON.stringify(record),'utf8'),cipher.final()]);
      fs.writeFileSync(filename+'.new',Buffer.concat([iv,cipher.getAuthTag(),body]),{mode:0o600,flush:true});
      fs.renameSync(filename+'.new',filename);
    }
  };
}
module.exports={openVault};
