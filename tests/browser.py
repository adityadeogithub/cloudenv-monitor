"""Optional integration checks. Run from the project root with Playwright and Chromium."""
from pathlib import Path
import csv
import json
import shutil
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

app = Path("index.html").read_text()
with sync_playwright() as playwright, TemporaryDirectory(dir=".") as downloads:
    browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width":1280,"height":900}, accept_downloads=True)
    page.set_default_timeout(3200)
    errors = []
    requests = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on("request", lambda req: requests.append(req.url))
    page.set_content(app,timeout=30000)
    page.evaluate("document.fonts.ready")

    def get(css):
        return page.locator(css)

    def act(action, val=None):
        selector = f'[data-action="{action}"]'
        if val is not None:
            selector += f'[data-val="{val}"]'
        get(selector+":visible").first.click()

    def screenshot(name):
        if "--screens" in sys.argv:
            Path("scratch").mkdir(exist_ok=True)
            page.screenshot(path=f"scratch/{name}.png")

    def download(ext, filtered=False):
        act("export")
        if filtered:
            get("#export-scope").select_option("filtered")
        get(f'[value="{ext}"]').check()
        with page.expect_download() as result:
            act("download")
        dest = Path(downloads) / f"results.{ext}"
        result.value.save_as(dest)
        return dest.read_text(encoding="utf-8-sig")

    def count():
        return int(get("#count").inner_text())

    def file(name, data):
        return {"name":name,"mimeType":"application/json","buffer":json.dumps(data).encode()}

    assert count()==32
    act("chart-level","Critical")
    assert count()==3
    act("menu","provider")
    act("filter","Azure")
    assert count()==1
    get("#search").fill("nothing-matches")
    assert count()==0
    act("reset")
    act("page",2)
    assert "11–20" in get(".pagination").inner_text()
    act("page",1)
    act("detail")
    screenshot("detail")
    get("#review-status").select_option("Reviewed")
    act("save-review")
    act("menu","status")
    act("filter","Reviewed")
    assert count()==1
    result=json.loads(download("json",True))
    assert result["findings"][0]["status"]=="Reviewed" and result["filtered"]
    act("navigate","rules")
    assert count()==56
    act("rule")
    assert "Recommended fix" in get("dialog").inner_text()
    page.keyboard.press("Escape")
    act("new")
    screenshot("import")
    act("mode","paste")
    act("select-provider","Google Cloud")
    get("#data").fill("{")
    act("start")
    assert "Invalid JSON" in get("#validation").inner_text()
    get("#data").fill("")
    act("use-example")
    screenshot("paste")
    act("start")
    assert count()==1
    assert "Editor" in get(".records").inner_text()
    print("Passed filters, review, JSON export, rules, paste and validation")

    act("new")
    get("#scan-name").fill("=example")
    problem='<img src=x onerror=alert(1)>'
    get("#file-picker").set_input_files([
        file("policy.json",{"PolicyName":problem,"Statement":{"Effect":"Allow","Action":"*","Resource":"*"}}),
        file("roles.json",[{"principalName":"=123","roleDefinitionName":"Owner","scope":"/subscriptions/example"},{"unknown":1}]),
        file("bindings.json",{"bindings":[{"role":"roles/editor","members":["group:staff@example.com"]}]}),
        {"name":"portal.txt","mimeType":"text/plain","buffer":b"HTTP/2 200\nContent-Type: text/html\nSet-Cookie: PRIVATETEST"}
    ])
    act("start")
    get(".coverage").wait_for()
    assert count()==8
    act("warnings")
    assert "roles.json" in get("dialog").inner_text()
    act("close")
    assert get("img").count()==0
    csv_text=download("csv")
    rows=list(csv.DictReader(csv_text.splitlines()))
    assert len(rows)==8 and rows[0]["scan"]=="'=example"
    assert any(record["resource"]=="'=123" for record in rows)
    html=download("html")
    assert problem not in html and "PRIVATETEST" not in html and "&lt;img" in html
    report=browser.new_page()
    report.set_content(html)
    assert report.locator("article").count()==8
    report.close()
    act("navigate","history")
    assert get("tbody tr").count()==3
    act("remove")
    act("confirm-remove")
    assert get("tbody tr").count()==2
    act("menu","workspace")
    get("#popup [data-val='0']").click()
    assert count()==32
    print("Passed multi-file import, coverage warning, report safety, history and switching")
    act("new")
    act("mode","paste")
    get("#data").fill(json.dumps({"Statement":{"Effect":"Allow","Action":"s3:GetObject","Resource":"example-file"}}))
    act("start")
    assert count()==0
    assert "No findings" in get(".empty").inner_text()
    act("guide")
    get("details summary").last.click()
    act("example","Website")
    act("start")
    assert count()==3
    act("menu","workspace")
    get("#popup [data-val='0']").click()

    for width in [1440,1280,1151,1100,981,900,821,820,760,621,600,510,400,390,375,360,320]:
        page.set_viewport_size({"width":width,"height":800})
        assert page.evaluate("document.body.scrollWidth <= innerWidth"),width
        assert page.evaluate("Array.from(document.querySelectorAll('.summary .card')).every(x=>x.scrollWidth <= x.clientWidth+1 && x.scrollHeight<=x.clientHeight+1)"),width
    page.set_viewport_size({"width":390,"height":740})
    act("new")
    act("mode","paste")
    act("select-provider","Website")
    act("use-example")
    screenshot("mobile-import")
    act("start")
    assert count()==3
    act("detail")
    assert get(".modal-body").evaluate("e=>e.scrollWidth===e.clientWidth")
    act("close")
    assert not errors,errors
    assert not requests,requests
    print("Passed empty results, input guide, mobile workflow, layout checks and offline operation")
    browser.close()
