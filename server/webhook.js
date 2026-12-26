'use strict';
const {levels}=require('../src/review.js');
function webhook(url,minimum='High',request=fetch){
  if(!url)return null;
  const dest=new URL(url);
  if(dest.protocol!=='https:'||dest.username||dest.password||dest.hash)throw Error('Configure a valid HTTPS notification URL');
  if(!levels.includes(minimum))throw Error('Invalid alert severity threshold');
  return {threshold:minimum,async send(row){
    // No resource identifiers or untrusted event titles are included.
    const {id,provider,level,source,received}=row;
    const body={id,provider,level,source,received:new Date(received).toISOString(),
      text:'Strata '+level+' alert #'+id+' · '+provider.toUpperCase()+' · '+source+'. Review the alert in Strata.'};
    const res=await request(dest,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':'strata-'+id+'-'+received},
      body:JSON.stringify(body),signal:AbortSignal.timeout(7000),redirect:'error'});
    await res.body?.cancel();
    return res.ok;
  }};
}
module.exports={webhook};
