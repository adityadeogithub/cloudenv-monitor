'use strict';
const {DatabaseSync}=require('node:sqlite');
const {createHash,randomBytes,scrypt,timingSafeEqual}=require('node:crypto');
const {promisify}=require('node:util');
const path=require('node:path');
const derive=promisify(scrypt);
const hash=value=>createHash('sha256').update(value).digest('hex');
const random=()=>randomBytes(32).toString('base64url');
const hour=3600000;
const passwordHash=(password,salt)=>derive(password,salt,64,{N:131072,r:8,p:1,maxmem:192*1024*1024});
const validUser=s=>typeof s==='string' && /^[a-zA-Z0-9][a-zA-Z0-9._@+-]{2,63}$/.test(s);
const validPassword=s=>typeof s==='string' && [...s].length>=12 && s.length<=256 && s.trim().length>0;
const error=(status,message)=>({status,body:{error:message}});
const cookieName=host=>/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)?'strata_local':'__Host-strata';
function cookie(host,token,seconds,secure) {
  const name=cookieName(host);
  return name+'='+token+'; Path=/; HttpOnly; SameSite=Strict'+
    (secure||name==='__Host-strata'?'; Secure':'')+
    (seconds==null?'':'; Max-Age='+seconds);
}

function openAccount(dir,viewerKey,clock=Date.now) {
  const db=new DatabaseSync(path.join(dir,'account.sqlite'));
  db.exec('PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;');
  db.exec('CREATE TABLE IF NOT EXISTS operator (id INTEGER PRIMARY KEY CHECK(id=1),username TEXT,salt TEXT,verifier TEXT,setup TEXT,version INTEGER NOT NULL DEFAULT 0,failures INTEGER NOT NULL DEFAULT 0,blocked INTEGER NOT NULL DEFAULT 0)');
  db.exec('INSERT OR IGNORE INTO operator (id) VALUES (1)');
  db.exec('CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, host TEXT NOT NULL, expires INTEGER NOT NULL)');
  const account=db.prepare('SELECT * FROM operator WHERE id=1');
  const active=db.prepare('SELECT host,expires FROM sessions WHERE digest=?');
  let busy=false;
  function valid(digest,host){
    const row=active.get(digest);
    return row?.host===host && row.expires>clock();
  }
  function identify(req){
    const host=req.headers.host;
    if(!host)return null;
    const name=cookieName(host)+'=';
    const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name))?.slice(name.length);
    if (!token||!/^[\w-]{43}$/.test(token))return null;
    const digest=hash(token);
    return valid(digest,host)?digest:null;
  }
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result}
    catch(e){db.exec('ROLLBACK');throw e}
  }
  function deny(state){
    // One operator per installation. Throttle across clients and persist across restarts.
    const failures=state.failures+1;
    const blocked=failures>=5?clock()+30000:0;
    db.prepare('UPDATE operator SET failures=?,blocked=? WHERE id=1 AND version=?')
      .run(blocked?0:failures,blocked,state.version);
    return error(401,'Unable to sign in. Check your credentials.');
  }
  async function authenticate(mode,input,host,secure){
    const state=account.get(),setup=mode==='setup';
    if(setup!==!state.username)return error(409,'Account settings changed. Reload this page.');
    if(busy || state.blocked>clock())return error(429,'Too many attempts. Wait 30 seconds and try again.');
    const {username,password,setupKey,remember}=input||{};
    if(setup){
      const expected=state.setup||hash(viewerKey);
      if(typeof setupKey!=='string' || !timingSafeEqual(Buffer.from(hash(setupKey)),Buffer.from(expected)))
        return deny(state);
      if(!validUser(username))return error(400,'Use 3–64 characters for the username. Start with a letter or number.');
      if(!validPassword(password))return error(400,'Choose a password with 12–256 characters.');
    }else if(!validUser(username)||!validPassword(password))return deny(state);
    busy=true;
    try{
      const salt=setup?random():state.salt;
      const proof=await passwordHash(password,salt);
      if(!setup && (!timingSafeEqual(proof,Buffer.from(state.verifier,'hex'))||state.username!==username))return deny(state);
      return transaction(()=>{
        // Guard against a second enrollment or a local reset while scrypt was running.
        if(account.get().version!==state.version)return error(409,'Account settings changed. Reload this page.');
        if(setup)db.prepare('UPDATE operator SET username=?,salt=?,verifier=?,setup=NULL,version=version+1 WHERE id=1')
          .run(username,salt,proof.toString('hex'));
        db.exec('UPDATE operator SET failures=0,blocked=0 WHERE id=1');
        const token=random(),lifetime=remember===true?30*24*hour:12*hour;
        db.prepare('DELETE FROM sessions WHERE expires<=?').run(clock());
        db.exec('DELETE FROM sessions WHERE rowid NOT IN (SELECT rowid FROM sessions ORDER BY rowid DESC LIMIT 19)');
        db.prepare('INSERT INTO sessions(digest,host,expires) VALUES(?,?,?)').run(hash(token),host,clock()+lifetime);
        return {status:200,body:{ok:true},cookie:cookie(host,token,remember===true?lifetime/1000:null,secure)};
      });
    }finally{busy=false}
  }
  return {
    identify,valid,authenticate,
    setupRequired:()=>!account.get().username,
    logout(digest,host,secure){
      db.prepare('DELETE FROM sessions WHERE digest=?').run(digest);
      return cookie(host,'',0,secure);
    },
    reset(){
      const code=random();
      transaction(()=>{
        db.prepare('UPDATE operator SET username=NULL,salt=NULL,verifier=NULL,setup=?,version=version+1,failures=0,blocked=0 WHERE id=1').run(hash(code));
        db.exec('DELETE FROM sessions');
      });
      return code;
    },
    close:()=>db.close()
  };
}
if(require.main===module){
  if(process.argv[2]!=='reset')throw Error('Usage: node server/account.js reset');
  process.umask(0o077);
  const account=openAccount(process.env.STRATA_DATA||'./data');
  console.log('Account reset. Use this one-time setup key on the dashboard:');
  console.log(account.reset());
  account.close();
}
module.exports={openAccount};
