"""Exercise the actual monitoring UI with a disposable worker and two simulated subscriptions."""
import json, shutil, subprocess, sys, uuid
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

server=subprocess.Popen(['node','tests/azure-fixture.js','--multi'],stdout=subprocess.PIPE,text=True)
try:
    app=json.loads(server.stdout.readline())
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'))
        page=browser.new_page(viewport={'width':1440,'height':1000},locale='en-US',reduced_motion='reduce')
        page.set_default_timeout(25000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        get=page.locator
        def shot(name):
            if '--screens' in sys.argv:
                Path('scratch').mkdir(exist_ok=True)
                page.screenshot(path='scratch/cloud-'+name+'.png')
        def switch(name):
            get('nav [data-val='+name+']').click()
        page.goto(app['base'])
        get('#setup-key').fill(Path(app['dir'],'viewer.key').read_text().strip())
        get('#username').fill('operator')
        get('#password').fill(uuid.uuid4().hex)
        get('#submit').click()
        get('.monitor-intro').wait_for()
        assert 'Demo workspace' not in page.content()
        assert 'demoInputs' not in page.content()
        assert get('.rate-ring').count()==0
        get('[data-az=connect]').click()
        get('#az-tenant').fill('11111111-1111-1111-1111-111111111111')
        get('#az-client').fill('22222222-2222-2222-2222-222222222222')
        get('#az-secret').fill('test-only-value')
        get('#az-save').click()
        get('.monitor-stat').filter(has_text='11 / 12').wait_for()
        get('#toast.show').wait_for(state='hidden')
        assert get('#count').inner_text()=='10',get('body').inner_text()[:700]
        shot('overview')
        get('[data-action=inspect]').first.click()
        assert 'Platform operations' in get('.modal-body').inner_text()
        shot('detail')
        page.keyboard.press('Escape')
        with page.expect_download() as download:
            get('[data-monitor-click=report]').click()
        report=json.loads(download.value.path().read_text())
        assert report['failed']==10 and report['unknown']>=2 and 'test-only-value' not in str(report)
        get('[data-monitor=priority]').select_option('Critical')
        expect(get('#count')).to_have_text('1')
        get('[data-monitor-click=gap]').first.click()
        assert get('td .gap-label').count()>=2
        switch('ai')
        expect(get('#count')).to_have_text('2')
        shot('ai')
        get('[data-monitor=subscription]').select_option(label='Engineering · 44444444')
        expect(get('#count')).to_have_text('0')
        switch('coverage')
        get('[data-monitor-click=problems]').click()
        assert get('#count').inner_text()=='1'
        assert '403' in get('#results').inner_text()
        shot('coverage')
        switch('history')
        expect(get('#count')).to_have_text('11')
        switch('overview')
        for w in (1280,1100,1024,760,680,390,360,320):
            page.set_viewport_size({'width':w,'height':880})
            if w==390:shot('mobile')
            assert page.evaluate('document.body.scrollWidth<=innerWidth && Array.from(document.querySelectorAll(".monitor-summary .card,.panel")).every(e=>e.scrollWidth<=e.clientWidth+1)'),w
        get('[data-az=manage]').click()
        get('[data-az=recheck]').click()
        get('#modal').wait_for(state='hidden')
        assert not errors,errors
        browser.close()
        print('Multi-subscription monitoring, evidence gaps, live AI checks, export, recheck and mobile widths passed')
finally:
    server.terminate()
    server.wait(timeout=20)
