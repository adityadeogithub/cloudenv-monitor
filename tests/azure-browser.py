"""Run after node build.js --live. All Azure calls are simulated inside the fixture."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import subprocess, shutil, json, sys, uuid

server = subprocess.Popen(['node','tests/azure-fixture.js'],stdout=subprocess.PIPE,text=True)
try:
    app=json.loads(server.stdout.readline())
    key=Path(app['dir'],'viewer.key').read_text().strip()
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'))
        page=browser.new_page(viewport={'width':1270,'height':860})
        page.set_default_timeout(10000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(app['base'])
        get=page.locator
        def screen(name):
            if '--screens' in sys.argv:
                Path('scratch').mkdir(exist_ok=True)
                page.screenshot(path='scratch/azure-'+name+'.png')
        password=uuid.uuid4().hex
        screen('setup')
        get('#setup-key').fill(key)
        get('#username').fill('strata.admin')
        get('#password').fill(password)
        get('#submit').click()
        get('.stream-state.on').wait_for()
        get('[data-live=logout]').click()
        get('#username').wait_for()
        assert not get('#setup-key').count()
        screen('login')
        page.set_viewport_size({'width':390,'height':844})
        screen('login-mobile')
        get('#username').fill('strata.admin')
        get('#password').fill('wrong credential')
        get('#submit').click()
        get('#error').filter(has_text='Unable to sign in').wait_for()
        get('#password').fill(password)
        get('#remember').check()
        get('#submit').click()
        get('.stream-state.on').wait_for()
        page.reload()
        get('.stream-state.on').wait_for()
        page.set_viewport_size({'width':1270,'height':860})
        screen('start')
        get('[data-az=connect]').click()
        screen('form')
        get('#az-tenant').fill('11111111-1111-1111-1111-111111111111')
        get('#az-client').fill('22222222-2222-2222-2222-222222222222')
        get('#az-secret').fill('wrong')
        get('#az-save').click()
        get('#az-error').filter(has_text='401').wait_for()
        assert get('#az-secret').input_value()==''
        get('#az-secret').fill('synthetic-credential')
        get('#az-save').click()
        get('[data-az=manage]').wait_for()
        get('.monitor-table .row-name').first.wait_for()
        assert get('#count').inner_text()=='1'
        assert 'Demo' not in get('body').inner_text()
        screen('evidence')
        get('[data-action=inspect]').first.click()
        assert 'HTTPS-only' in get('.modal-body').inner_text()
        get('button[aria-label="Close"]').click()
        get('nav [data-val=alerts]').click()
        get('.live-row').nth(1).wait_for()
        get('[data-az=manage]').click()
        get('#az-report').filter(has_text='403').wait_for()
        screen('report')
        for width in [1100,810,680,390,320]:
            page.set_viewport_size({'width':width,'height':800})
            assert page.evaluate('document.body.scrollWidth<=innerWidth && document.querySelector(".modal-body").scrollWidth<=document.querySelector(".modal-body").clientWidth'),width
        get('#modal [data-az=connect]').click()
        assert get('#az-secret').input_value()==''
        page.set_viewport_size({'width':390,'height':840})
        screen('mobile')
        get('#az-secret').fill('new-value')
        get('#az-save').click()
        get('#modal').wait_for(state='hidden')
        get('[data-az=manage]').click()
        get('[data-az=remove]').click()
        get('[data-az=confirm]').click()
        get('#modal').wait_for(state='hidden')
        get('[data-az=connect]').wait_for()
        assert page.evaluate('!localStorage.length && !sessionStorage.length')
        assert not errors, errors
        browser.close()
        print('Dashboard connection, rejection, inventory, partial coverage, alerts, credential update and disconnect passed')
finally:
    server.terminate()
    server.wait(timeout=10)
