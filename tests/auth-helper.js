'use strict';
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
async function setup(base,setupKey) {
  const res=await fetch(base+'/api/auth/setup',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
    body:JSON.stringify({setupKey,username:'operator',password:randomUUID()})});
  assert.equal(res.status,200);
  return res.headers.get('set-cookie').split(';')[0];
}
module.exports={setup};
