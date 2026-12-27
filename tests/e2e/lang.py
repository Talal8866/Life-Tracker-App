"""Language check: Arabic default, English round trip without reload, themes. python3 tests/e2e/lang.py [dir]"""
import sys,json,os,re
sys.path.insert(0,os.path.dirname(__file__))
import shot, fixture
from playwright.sync_api import sync_playwright
out=sys.argv[1] if len(sys.argv)>1 else "/tmp/lang"; os.makedirs(out,exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch()
    pg=b.new_context(viewport={"width":390,"height":844}).new_page()
    pg.route("**/*",lambda r:r.continue_() if r.request.url.startswith(shot.BASE[:21]) else r.abort())
    errs=[]; pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.clock.set_fixed_time("2026-12-09T10:00:00+03:00")
    pg.goto(shot.BASE)
    for th in ["zaytun","rumman","fayrouz","lazuward"]:
        s=fixture.state(th); del s["ui"]["lang"]
        pg.evaluate("s=>localStorage.setItem('tracker-v1',JSON.stringify(s))",s)
        for r in ["now","log","week","more-money","more-set","more-set-look"]:
            pg.goto(shot.BASE+"#"+r); pg.reload(); pg.wait_for_timeout(400)
            assert pg.evaluate("document.documentElement.dir")=="rtl"
            w=pg.evaluate("document.documentElement.scrollWidth")
            if w>390: print("OVERFLOW",th,r,w)
            pg.screenshot(path="%s/%s-%s.png"%(out,th,r))
    before=pg.inner_text("#view")
    pg.click('[data-a="lang"][data-i="en"]'); pg.wait_for_timeout(300)
    assert pg.evaluate("document.documentElement.dir")=="ltr" and "Calm sounds" in pg.inner_text("#view")
    pg.click('[data-a="lang"][data-i="ar"]'); pg.wait_for_timeout(300)
    assert pg.inner_text("#view")==before, "round trip differs"
    print("toggle ok, errors:",errs); b.close()
