"""Browser QA using test-only OAuth identity provider and embedded Postgres.
Install Python playwright + Chromium. Run python tests/browser_test.py.
Never uses a real Google account, cloud database, or real personal records.
"""
from pathlib import Path
import os, subprocess, socket, time, urllib.request
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'test-results'
OUT.mkdir(exist_ok=True)
with socket.socket() as s:
    s.bind(('127.0.0.1',0)); port=s.getsockname()[1]
url=f'http://127.0.0.1:{port}/'
subprocess.run(['npm','run','build'],cwd=ROOT,check=True,shell=os.name=='nt')
proc=subprocess.Popen(['node','tests/qa-server.mjs'],cwd=ROOT,env={**os.environ,'PORT':str(port)})
try:
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(180):
        try:
            with opener.open(url,timeout=.5) as r: assert r.status==200
            break
        except OSError: time.sleep(.1)
    else: raise RuntimeError('QA server did not start')
    with sync_playwright() as p:
        launch={'headless':True}
        if os.environ.get('CHROMIUM_EXECUTABLE'): launch['executable_path']=os.environ['CHROMIUM_EXECUTABLE']
        browser=p.chromium.launch(**launch)
        c1=browser.new_context(viewport={'width':1440,'height':1000},accept_downloads=True)
        a=c1.new_page(); errors=[]
        a.on('pageerror',lambda e:errors.append(str(e)))
        def login(page,name='One'):
            page.goto(url)
            expect(page.get_by_role('link',name='Continue with Google')).to_be_visible()
            page.get_by_role('link',name='Continue with Google').click()
            page.get_by_role('link',name='Test account '+name).click()
            expect(page.locator('.metric-steps')).to_be_visible()
        def nav(page,name):
            if page.viewport_size['width']<=680: page.locator('.topbar-left [data-action="toggle-nav"]').click()
            page.locator(f'nav [data-page="{name}"]').click()
        def save_daily(page,steps):
            page.locator('.heading-actions [data-action="daily"]').click()
            page.locator('#dialog [name="steps"]').fill(str(steps))
            page.locator('#dialog [name="weight"]').fill('76.5')
            page.locator('#dialog [name="sleep"]').fill('7.5')
            page.locator('#dialog [name="water"]').fill('2.75')
            page.locator('#dialog [name="notes"]').fill('QA test only')
            page.locator('#dialog button[type="submit"]').click()
        def check_layout(page,name):
            dims=page.evaluate('({scroll:document.documentElement.scrollWidth,width:innerWidth})')
            assert dims['scroll']<=dims['width']+2, (name,dims)
            clipped=page.locator('.glance-list strong').evaluate_all('''nodes => nodes.filter(n => {const r=n.getBoundingClientRect(), p=n.closest('.panel').getBoundingClientRect(); return r.width>0&&(r.right>p.right+1 || r.left<p.left-1 || n.scrollWidth>n.clientWidth+2)}).map(n=>n.innerText)''')
            assert not clipped, (name,'clipped glance values',clipped)
        a.goto(url);expect(a.get_by_role('link',name='Continue with Google')).to_be_visible()
        a.screenshot(path=OUT/'login-desktop.png')
        a.set_viewport_size({'width':390,'height':844});check_layout(a,'login mobile');a.screenshot(path=OUT/'login-mobile.png')
        a.set_viewport_size({'width':1440,'height':1000});login(a)
        assert a.locator('.profile-mini').inner_text().find('one@example.test')>=0
        # Real browser data entry, repeated login on another device, and isolated account.
        save_daily(a,12345);expect(a.locator('#dialog')).not_to_be_visible()
        expect(a.locator('.metric-steps')).to_contain_text('12,345')
        a.reload();expect(a.locator('.metric-steps')).to_contain_text('12,345')
        c2=browser.new_context(viewport={'width':1440,'height':1000})
        b=c2.new_page();b.on('pageerror',lambda e:errors.append(str(e)));login(b);expect(b.locator('.metric-steps')).to_contain_text('12,345')
        # A new cloud revision from first device must cause a conflict on stale second device.
        save_daily(a,13000);expect(a.locator('.metric-steps')).to_contain_text('13,000')
        save_daily(b,14000);expect(b.locator('#dialog #form-error')).to_contain_text('Another device changed')
        b.locator('#dialog').get_by_role('button',name='Cancel',exact=True).click()
        b.get_by_role('button',name='Reload cloud records').first.click();expect(b.locator('.metric-steps')).to_contain_text('13,000')
        c3=browser.new_context(viewport={'width':1440,'height':1000})
        other=c3.new_page();login(other,'Two');expect(other.locator('.metric-steps')).to_contain_text('Not logged')
        # Exercise the dashboard styles and pages on two screen sizes.
        for viewport in [{'width':1440,'height':1000},{'width':390,'height':844}]:
            a.set_viewport_size(viewport)
            for theme in ['minimal','midnight','bento','glass','analyst','calendar']:
                a.locator('#theme-select').select_option(theme);expect(a.locator('html')).to_have_attribute('data-theme',theme)
                for section in ['dashboard','health','finance','calendar','goals','reports','settings']:
                    nav(a,section);check_layout(a,f'{theme}/{section}/{viewport["width"]}')
                    if section=='dashboard': a.screenshot(path=OUT/f'{theme}-{viewport["width"]}.png',full_page=True)
        a.set_viewport_size({'width':1440,'height':1000})
        nav(a,'settings')
        with a.expect_download() as event: a.get_by_role('button',name='Export JSON backup').click()
        assert event.value.suggested_filename.endswith('.json')
        a.get_by_role('button',name='Sign out',exact=True).last.click()
        expect(a.get_by_role('link',name='Continue with Google')).to_be_visible()
        a.reload();expect(a.get_by_role('link',name='Continue with Google')).to_be_visible()
        assert not errors,errors
        browser.close()
        print('PASS: real Chromium; mock OAuth, cloud persistence, account isolation, conflict handling, 6 themes, 7 pages, desktop/mobile and sign-out.')
finally:
    proc.terminate()
    try: proc.wait(timeout=6)
    except subprocess.TimeoutExpired:proc.kill()
