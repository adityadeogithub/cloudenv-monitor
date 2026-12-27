"""Local integration test. Use a disposable Compose project with notifications disabled."""
import json, os, shutil, subprocess, sys, time, uuid
from pathlib import Path
from playwright.sync_api import sync_playwright
from urllib.request import Request, ProxyHandler, build_opener

def key(role):
    return subprocess.check_output(['docker','compose','exec','-T','strata','node','server/keys.js',role],text=True).strip()

base='http://127.0.0.1:'+os.getenv('STRATA_PORT','8787')
client=build_opener(ProxyHandler({}))
def call(path,role,payload):
    headers={'Authorization':'Bearer '+keys[role],'Content-Type':'application/json'}
    req=Request(base+'/api/'+path,data=json.dumps(payload).encode() if payload else None,headers=headers)
    return json.load(client.open(req,timeout=10))
if not os.getenv('COMPOSE_PROJECT_NAME','').startswith('strataauth'):
    raise RuntimeError('Use a fresh, isolated strataauth test project with notifications disabled')
keys={r:key(r) for r in ['viewer','aws','azure','gcp']}
run=uuid.uuid4().hex[:10]
def screenshot(name):
    if '--screens' in sys.argv:
        Path('scratch').mkdir(exist_ok=True)
        page.screenshot(path='scratch/'+name+'.png',full_page=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport={'width':1320,'height':860})
    page.set_default_timeout(9000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.goto(base)
    get=page.locator
    page.evaluate('document.fonts.ready')
    screenshot('gate')
    get('#setup-key').fill(keys['viewer'])
    get('#username').fill('test.'+run)
    get('#password').fill(uuid.uuid4().hex)
    get('#submit').click()
    get('.stream-state.on').wait_for()
    get('nav [data-val=alerts]').click()
    get('.feed').first.wait_for()
    assert get('.feed').count()==3
    assert page.request.get(base+'/api/alerts').json()['threshold'] is None
    print('Authenticated and connected to stream')
    for role,field in [('aws','detail'),('azure','data'),('gcp','finding')]:
        data=json.loads(Path('examples/events/'+role+'.json').read_text())
        if role=='aws':
            data[field]['id']+=run
            data[field]['title']+=' '+run
        elif role=='azure':
            data[field]['essentials']['alertId']+=run
            data[field]['essentials']['alertRule']+=' '+run
        else:
            data[field]['name']+=run
            data[field]['category']+=' '+run
        started=time.monotonic()
        assert call('events/'+role,role,data)['created']==1
        page.locator('.live-row').first.filter(has_text=run).wait_for()
        page.wait_for_function('(n)=>[...document.querySelectorAll(".live-row")].filter(e=>e.innerText.includes(n[0])).length===n[1]',arg=[run,1+['aws','azure','gcp'].index(role)])
        print(role,'local send to visible alert in',round(time.monotonic()-started,2),'s')
        assert call('events/'+role,role,data)['duplicates']==1
    document=json.loads(Path('examples/events/azure-configuration.json').read_text())
    document['id']+=run
    document['resource']+=run
    assert call('config/azure','azure',document)['created']==1
    get('.live-row').first.filter(has_text='demo-vault'+run).wait_for()
    page.wait_for_timeout(150)
    screenshot('live')
    get('.live-row').first.click()
    get('[data-live=ack]').click()
    get('[data-live=queue][data-id=acknowledged]').click()
    get('.live-row').first.filter(has_text='demo-vault'+run).wait_for()
    get('[data-live=test]').click()
    get('.live-row').first.filter(has_text='Test alert').wait_for()
    for w in [1440,1024,840,780,610,390,320]:
        page.set_viewport_size({'width':w,'height':820})
        assert page.evaluate('document.body.scrollWidth<=innerWidth'),w
    page.set_viewport_size({'width':390,'height':820})
    screenshot('mobile-live')
    get('nav [data-val=overview]').click()
    get('.monitor-intro').wait_for()
    assert 'Demo scan' not in get('body').inner_text()
    get('nav [data-val=alerts]').click()
    get('[data-live=logout]').click()
    get('#username').wait_for()
    assert not errors,errors
    assert page.evaluate('!localStorage.length && !sessionStorage.length')
    print('Deduplication, configuration, test event, acknowledgement, filters and responsive UI passed')
    browser.close()
