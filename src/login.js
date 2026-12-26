'use strict';
const mode=document.documentElement.dataset.mode;
const setup=mode==='setup';
const byId=id=>document.getElementById(id);
const password=byId('password');
const secret=byId('setup-key');
const fields=document.querySelector('fieldset');
const reveal=byId('reveal');
const error=byId('error');
document.querySelectorAll(setup?'.login':'.setup').forEach(node=>node.remove());
if(setup){
  document.title='Create your account · Strata';
  password.autocomplete='new-password';
  password.minLength=12;
  password.placeholder='Create a password';
  secret.required=true;
  byId('username').placeholder='Choose a username';
}
if(location.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(location.hostname)){
  fields.disabled=false;
}else{
  fields.hidden=true;
  byId('blocked').hidden=false;
}
reveal.onclick=()=>{
  const show=password.type==='password';
  password.type=show?'text':'password';
  reveal.setAttribute('aria-label',show?'Hide password':'Show password');
  reveal.setAttribute('aria-pressed',String(show));
};
byId('account').onsubmit=async e=>{
  e.preventDefault();
  if(fields.disabled)return;
  fields.disabled=true;
  error.textContent='';
  const submit=byId('submit').querySelector('span');
  const title=submit.textContent;
  submit.textContent=setup?'Creating account…':'Signing in…';
  try{
    const data={username:byId('username').value.trim(),password:password.value,remember:byId('remember').checked};
    if(setup)data.setupKey=secret.value.trim();
    const response=await fetch('/api/auth/'+mode,{method:'POST',headers:{'Content-Type':'application/json'},
      credentials:'same-origin',redirect:'error',cache:'no-store',body:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
    const result=await response.json();
    if(response.ok&&result.ok){location.replace('/');return}
    error.textContent=result.error||'Sign-in failed. Please try again.';
  }catch{error.textContent='Could not reach Strata. Check your connection and try again.'}
  fields.disabled=false;
  submit.textContent=title;
  if(!setup)password.value='';
  password.focus();
};
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
