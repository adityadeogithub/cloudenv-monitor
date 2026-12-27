"""Exercise a busy inbox with disposable local data. Run node build.js --live first."""
from pathlib import Path
import json, random, shutil, sqlite3, subprocess, sys, time, uuid
from playwright.sync_api import sync_playwright, expect

def populate(directory):
    items = [
        ('azure', 'High', 'Public network access enabled for Azure AI', 'AZ-AI-01', 'ml-workspace-prod'),
        ('aws', 'Critical', 'Unrestricted access to a storage bucket', 'AWS-02', 'archive-exports'),
        ('azure', 'Medium', 'Configuration review has incomplete evidence', 'COVERAGE', 'research-services'),
        ('gcp', 'Low', 'Review project viewer access', 'GCP-05', 'analytics-project'),
        ('aws', 'High', 'Administrative permissions granted', 'AWS-01', 'deployment-role'),
        ('azure', 'Medium', 'Review storage account access settings', 'AZ-04', 'reports-storage'),
        ('gcp', 'High', 'Public access enabled for a cloud resource', 'GCP-01', 'image-repository'),
        ('azure', 'Low', 'Review subscription role assignments', 'AZ-01', 'platform-services')
    ]
    rng = random.Random(132)
    now = int(time.time()*1000)
    with sqlite3.connect(Path(directory,'alerts.sqlite')) as db:
        for i in range(256):
            provider, level, title, rule, resource = rng.choice(items) if i<248 else items[255-i]
            received=now-(255-i)*63000 if i>=248 else now-rng.randrange(14*86400000)
            db.execute("""INSERT INTO alerts (fingerprint,provider,level,title,resource,source,eventId,received,delivery,acknowledged,action)
             VALUES(?,?,?,?,?,?,?,?,?,?,?)""",
             (str(i),provider,level,title,resource+'-'+str(i),'Configuration · '+rule,str(i),received,'off',now if i==0 else None,'Sample alert for a local browser test.'))
        for p in ['aws','azure','gcp']:
            db.execute('INSERT INTO feeds VALUES(?,?,?,?)',(p,'events',now,1))
    db.close()

server=subprocess.Popen(['node','tests/azure-fixture.js'],stdout=subprocess.PIPE,text=True)
try:
    app=json.loads(server.stdout.readline())
    populate(app['dir'])
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'))
        page=browser.new_page(viewport={'width':1440,'height':960},locale='en-US',reduced_motion='reduce')
        page.set_default_timeout(18000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        get=page.locator
        def screen(name,full=False):
            if '--screens' in sys.argv:
                Path('scratch').mkdir(exist_ok=True)
                page.screenshot(path='scratch/redesign-'+name+'.png',full_page=full)
        def widths():
            for w in (1520,1290,1140,1081,1080,902,821,790,701,630,520,485,390,360,320):
                page.set_viewport_size({'width':w,'height':860})
                assert page.evaluate('document.body.scrollWidth<=innerWidth'), w
                assert page.evaluate('Array.from(document.querySelectorAll(".panel,.inbox-bar,.priority-card")).every(x=>x.scrollWidth<=x.clientWidth+1)'), w
        page.goto(app['base'])
        page.evaluate('document.fonts.ready')
        screen('setup')
        get('#setup-key').fill(Path(app['dir'],'viewer.key').read_text().strip())
        get('#username').fill('operator')
        get('#password').fill(uuid.uuid4().hex)
        get('#submit').click()
        get('nav [data-val=alerts]').click()
        rows=get('.live-row')
        expect(rows).to_have_count(10,timeout=20000)
        get('.stream-state.on').wait_for()
        expect(get('.inbox .count')).to_have_text('255')
        expect(get('.page-list [aria-current]')).to_have_text('1')
        page.evaluate('document.fonts.ready')
        page.set_viewport_size({'width':1440,'height':page.evaluate('document.body.scrollHeight')})
        screen('alerts')
        page.set_viewport_size({'width':1440,'height':960})
        get('[data-live=page][aria-label="Page 2"]').click()
        expect(get('.page-list [aria-current]')).to_have_text('2')
        assert '11–20' in get('.pagination').inner_text()
        previous=rows.first.get_attribute('data-id')
        page.request.post(app['base']+'/api/test',headers={'Origin':app['base']})
        get('.new-arrivals').wait_for()
        assert previous==rows.first.get_attribute('data-id')
        get('.new-arrivals').click()
        expect(get('.page-list [aria-current]')).to_have_text('1')
        for size in (20,50,10):
            get('[data-size=alerts]').select_option(str(size))
            expect(rows).to_have_count(size)
        for level in ('Critical','High','Medium','Low'):
            get('[data-query=priority]').select_option(level)
            expect(get('.live-row .severity').first).to_have_text(level)
            assert set(get('.live-row .severity').all_inner_texts())=={level}
        get('[data-live=priority][data-id=High]').click()
        expect(get('.live-row .severity').first).to_have_text('High')
        get('[data-query=provider]').select_option('azure')
        expect(get('.live-row .provider').first).to_have_text('Azure')
        get('#alert-search').fill('ml-workspace-prod-255')
        expect(rows).to_have_count(1)
        assert 'ml-workspace-prod-255' in rows.first.inner_text()
        get('#alert-search').fill('nothing-like-this')
        get('[data-live=clear]').click()
        expect(rows).to_have_count(10)
        get('[data-query=sort]').select_option('highest')
        expect(get('.live-row .severity').first).to_have_text('Critical')
        get('[data-live=queue][data-id=acknowledged]').click()
        expect(rows).to_have_count(1)
        get('[data-live=queue][data-id=all]').click()
        expect(rows).to_have_count(10)
        widths()
        page.set_viewport_size({'width':390,'height':844})
        page.evaluate('scrollTo(0,0)')
        screen('mobile')
        rows.first.click()
        get('.modal-body').wait_for()
        page.keyboard.press('Escape')
        page.set_viewport_size({'width':1440,'height':960})
        for name in ('overview','ai','rules','history','coverage'):
            get('nav [data-val='+name+']').click()
            screen(name)
            if name=='rules':
                assert get('#results tbody tr').count()==10
                get('[data-size=scan]').select_option('20')
                assert get('#results tbody tr').count()==20
                get('[data-size=scan]').select_option('10')
            widths()
            page.set_viewport_size({'width':1440,'height':960})
        get('[data-live=logout]').click()
        get('#username').wait_for()
        page.evaluate('document.fonts.ready')
        screen('login')
        widths()
        assert not errors,errors
        browser.close()
        print('Priority filters, provider, search, sort, 10/20/50 rows, live pagination and responsive pages passed')
finally:
    server.terminate()
    server.wait(timeout=15)
