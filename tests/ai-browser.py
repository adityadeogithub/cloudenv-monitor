"""Exercise AI review and ensure free-form data stays out of masked files."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import shutil
from playwright.sync_api import sync_playwright

with sync_playwright() as playwright, TemporaryDirectory(dir=".") as folder:
    browser=playwright.chromium.launch(executable_path=shutil.which("chromium"))
    page=browser.new_page(viewport={"width":1280,"height":900},accept_downloads=True)
    page.set_default_timeout(5000)
    requests, errors=[],[]
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.on('request',lambda request: requests.append(request.url))
    page.on('console',lambda msg: errors.append(msg.text) if msg.type=='error' else None)
    page.set_content(Path("index.html").read_text(),timeout=30000)
    get=page.locator
    def action(name,value=None):
        s=f'[data-action="{name}"]'
        if value:
            s+=f'[data-val="{value}"]'
        get(s+':visible').first.click()
    def download(fmt,masked):
        action('export')
        if masked:
            get('#mask').check()
        get(f'[name=format][value={fmt}]').check()
        with page.expect_download() as info:
            action('download')
        dest=Path(folder)/('report.'+fmt)
        info.value.save_as(dest)
        return dest.read_text(encoding='utf-8-sig')

    action('navigate','ai')
    assert get('#count').inner_text()=='8'
    action('ai-tab','coverage')
    assert get('.review-row').count()==18
    action('rule','AWS-AI-01')
    assert '1 flagged' in get('dialog').inner_text()
    action('close')
    action('ai-guide')
    get('.guide-list summary').first.click()
    action('ai-example','AWS')
    action('start')
    assert get('#count').inner_text()=='3'
    action('info')
    action('coverage')
    assert get('.review-row').count()==56
    action('close')
    print('AI page, examples and coverage passed')

    action('new')
    get('#scan-name').fill('CUSTOMER_MARKER')
    packet=json.dumps({"kind":"OpenAI","name":"RESOURCE_MARKER","properties":{"disableLocalAuth":False}})
    get('#file-picker').set_input_files({"name":"FILE_MARKER.json","mimeType":"application/json","buffer":packet.encode()})
    action('start')
    get('.coverage').wait_for()
    assert '2 unknown' in get('.coverage').inner_text()
    action('warnings')
    assert 'publicNetworkAccess' in get('dialog').inner_text()
    action('close')
    action('navigate','ai')
    action('ai-tab','manual')
    action('manual','LLM01')
    get('#manual-status').select_option('Gap')
    action('manual-save','LLM01')
    assert get('#validation').is_visible()
    get('#owner').fill('OWNER_MARKER')
    get('#reference').fill('REF_MARKER <script>bad</script>')
    action('manual-save','LLM01')
    assert 'Gap' in get('.review-row').first.inner_text()
    unmasked=json.loads(download('json',False))
    assert unmasked['score']==0
    assert unmasked['manualReview'][0]['owner']=='OWNER_MARKER'
    assert len(unmasked['unknowns'])==2
    assert len(unmasked['ruleCoverage'])==56
    assert len(unmasked['findings'])==1
    html=download('html',False)
    assert 'OWNER_MARKER' in html and '<script>bad</script>' not in html
    for fmt in ['json','csv','html']:
        result=download(fmt,True)
        assert '_MARKER' not in result,fmt
        assert 'AZ-AI-02' in result
        if fmt=='json':
            assert json.loads(result)['manualReview'][0]['status']=='Gap'
    print('Review validation, evidence metadata and redaction passed')

    for width in [320,375,620,820,840,981,1160,1440]:
        page.set_viewport_size({'width':width,'height':800})
        assert page.evaluate('document.body.scrollWidth<=innerWidth'),width
    page.set_viewport_size({'width':375,'height':800})
    action('ai-tab','coverage')
    action('rule','AZ-AI-01')
    assert '1 unknown' in get('dialog').inner_text()
    action('close')
    action('new')
    action('mode','paste')
    action('select-provider','Azure')
    get('#data').fill('{"kind":"OpenAI","properties":{}}')
    action('start')
    assert 'Insufficient evidence' in get('.score-body').inner_text()
    action('navigate','ai')
    action('ai-tab','manual')
    assert 'Pending' in get('.review-row').first.inner_text()
    assert not errors,errors
    assert not requests,requests
    print('Mobile AI workflow, unknown-only input, scan isolation and offline checks passed')
    browser.close()
