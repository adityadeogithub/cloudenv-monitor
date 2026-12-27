// The default output is fully offline. The container uses the same-origin live variant.
const live=process.argv.includes('--live');
const fs = require('node:fs');
const crypto = require('node:crypto');
const read = file => fs.readFileSync(__dirname+'/src/' + file,'utf8').replaceAll('\r\n','\n');
const mark = read('assets/mark.svg').trim();
const font = fs.readFileSync(__dirname+'/src/assets/inter.woff2').toString('base64');
// Use the same locally drawn contour lines on the navigation rail and the sign-in screen.
const contours=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 430 320">
  <g fill="none" stroke="#5299ff" stroke-width="1.2">
  ${Array.from({length:35},(_,i)=>`<path opacity="${0.25+i/100}" d="M-10 ${98+i*5} C138 ${-80+i*6} 262 ${290+i*5} 450 ${8+i*6}"/>`).join('')}
  </g></svg>`).toString('base64');
const css=file=>read(file).replace('__FONT__',font).replace('__CONTOURS__',contours);
const style = css('style.css')+(live?read('alerts.css')+read('azure.css')+read('monitor.css'):'');
const {levels,rules}=require('./src/review');
const cloudRules=Object.fromEntries(Object.entries(rules).filter(([,r])=>r.provider!=='Website'));
const script = [
  '"use strict";',
  'const liveMode='+live+';',
  'const mark=' + JSON.stringify(mark) + ';',
  'const paths=' + read('assets/icons.json') + ';',
  read('ui.js'),
  live?'const levels='+JSON.stringify(levels)+',rules='+JSON.stringify(cloudRules)+';':'',
  ...(live?['alerts.js','azure.js','monitor.js']:['controls.js','review.js','data.js','app.js','assurance.js']).map(read),
  live?'render();connectLive();':'render();'
].join('\n');
const digest = crypto.createHash('sha256').update(script).digest('base64');
const licenses = ['assets/lucide-LICENSE.txt','assets/inter-LICENSE.txt'].map(read).join('\n').replaceAll(/-{2,}/g,'—');
const files = {STYLE:style,SCRIPT:script,MARK:Buffer.from(mark).toString('base64'),DIGEST:digest,LICENSES:licenses};
let template=read('template.html');
if(live)template=template.replace("connect-src 'none'", "connect-src 'self'");
fs.writeFileSync(live?'dashboard.html':'index.html', template.replace(/__([A-Z]+)__/g, (_,k)=>files[k]));

if(live){
  const code=read('login.js');
  const icons=JSON.parse(read('assets/icons.json'));
  const icon=k=>`<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[k]}</svg>`;
  const login={
    USER:icon('user'),LOCK:icon('lock-keyhole'),KEY:icon('key-round'),EYE:icon('eye'),ARROW:icon('arrow-right'),
    CLOUD:icon('cloud'),SERVER:icon('server'),DB:icon('database'),
    STYLE:css('login.css'),
    SCRIPT:code,MARK:files.MARK,LICENSES:licenses,
    DIGEST:crypto.createHash('sha256').update(code).digest('base64')
  };
  fs.writeFileSync('login.html',read('login.html').replace(/__([A-Z]+)__/g,(_,k)=>login[k]));
}
