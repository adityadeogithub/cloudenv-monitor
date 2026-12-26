// The default output is fully offline. The container uses the same-origin live variant.
const live=process.argv.includes('--live');
const fs = require('node:fs');
const crypto = require('node:crypto');
const read = file => fs.readFileSync('src/' + file,'utf8').replaceAll('\r\n','\n');
const mark = read('assets/mark.svg').trim();
const font = fs.readFileSync('src/assets/inter.woff2').toString('base64');
const style = read('style.css').replace('__FONT__',font)+(live?read('alerts.css')+read('azure.css'):'');
const script = [
  '"use strict";',
  'const liveMode='+live+';',
  'const mark=' + JSON.stringify(mark) + ';',
  'const paths=' + read('assets/icons.json') + ';',
  ...['controls.js','review.js','data.js','app.js','assurance.js'].map(read),
  live?read('alerts.js')+'\n'+read('azure.js'):'',
  'render();'
].join('\n');
const digest = crypto.createHash('sha256').update(script).digest('base64');
const licenses = ['assets/lucide-LICENSE.txt','assets/inter-LICENSE.txt'].map(read).join('\n').replaceAll(/-{2,}/g,'—');
const files = {STYLE:style,SCRIPT:script,MARK:Buffer.from(mark).toString('base64'),DIGEST:digest,LICENSES:licenses};
let template=read('template.html');
if(live)template=template.replace("connect-src 'none'", "connect-src 'self'");
fs.writeFileSync(live?'dashboard.html':'index.html', template.replace(/__([A-Z]+)__/g, (_,k)=>files[k]));
