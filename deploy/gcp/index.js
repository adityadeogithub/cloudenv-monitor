// Pub/Sub CloudEvent function. Use an authenticated event trigger and a managed secret.
'use strict';
const functions=require('@google-cloud/functions-framework');
functions.cloudEvent('sendToStrata',async event=>{
  const url=new URL(process.env.STRATA_ENDPOINT);
  const token=process.env.STRATA_GCP_KEY?.trim();
  if(url.protocol!=='https:'||url.pathname!=='/api/events/gcp'||url.username||url.password||url.search||url.hash||!token) {
    throw Error('Invalid Strata endpoint or secret');
  }
  const message=event.data?.message;
  if(!message?.data)throw Error('Expected Pub/Sub JSON');
  const response=await fetch(url,{
    method:'POST',headers:{'X-Strata-Key':token,'Content-Type':'application/json'},
    redirect:'error',signal:AbortSignal.timeout(10000),
    body:JSON.stringify({message:{messageId:message.messageId,data:message.data}})
  });
  await response.body?.cancel();
  if(!response.ok)throw Error('Strata returned HTTP '+response.status);
});
