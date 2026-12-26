'use strict';
// Two sockets in a private Docker volume. No worker HTTP port or shared API key.
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');

async function listen(dir,name,handle) {
  const socket=path.join(dir,name+'.sock');
  if (fs.lstatSync(socket,{throwIfNoEntry:false})?.isSocket()) fs.unlinkSync(socket);
  const server=http.createServer({requestTimeout:20000},async(req,res)=>{
    const reply=(status,body)=>{
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify(body));
    };
    try {
      const raw=[];
      let count=0;
      for await (const chunk of req) {
        count+=chunk.length;
        if (count>1048576) return reply(413,{error:'Payload too large'});
        raw.push(chunk);
      }
      const result=await handle(req.method,req.url,count?JSON.parse(Buffer.concat(raw)):null);
      reply(result.status,result.body);
    } catch {reply(500,{error:'Internal communication failed.'})}
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(socket,resolve));
  fs.chmodSync(socket,0o600);
  return ()=>new Promise(resolve=>server.close(resolve));
}

function call(dir,name,method,route,data,signal=AbortSignal.timeout(15000)){
  return new Promise((resolve,reject)=>{
    const req=http.request({socketPath:path.join(dir,name+'.sock'),method,path:route,signal,
      agent:false,headers:{'Content-Type':'application/json'}},res=>{
      const chunks=[];
      res.on('data',part=>chunks.push(part));
      res.on('error',reject);
      res.on('end',()=>{
        try {resolve({status:res.statusCode,body:JSON.parse(Buffer.concat(chunks))})}
        catch {reject(Error('Invalid worker response'))}
      });
    });
    req.on('error',reject);
    req.end(data?JSON.stringify(data):undefined);
  });
}
module.exports={call,listen};
