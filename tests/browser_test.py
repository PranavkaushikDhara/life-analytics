"""Real Chromium E2E/visual check. Requires Python playwright and installed Chromium.
Run from project root: python tests/browser_test.py
No external services or credentials are needed. Uses a fresh test browser profile.
"""
from pathlib import Path
import json, os, socket, subprocess, time, urllib.request
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'test-results'
OUT.mkdir(exist_ok=True)
THEMES = ['minimal','midnight','bento','glass','analyst','calendar']
PAGES = ['dashboard','health','finance','calendar','goals','reports','settings']
KEY = 'life-analytics-2027-v1'
DAY = '2027-01-15'
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port = sock.getsockname()[1]
url = f'http://127.0.0.1:{port}/'
subprocess.run(['npm','run','build'],cwd=ROOT,check=True,shell=os.name=='nt')
proc = subprocess.Popen(['node','server.mjs','--dist'],cwd=ROOT,env={**os.environ,'PORT':str(port)})
try:
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(80):
        try:
            with opener.open(url,timeout=.5) as response:
                assert response.status == 200
            break
        except OSError:
            time.sleep(.1)
    else:
        raise RuntimeError('Local production server did not start')
    with sync_playwright() as p:
        launch = {'headless':True}
        if os.environ.get('CHROMIUM_EXECUTABLE'):
            launch['executable_path'] = os.environ['CHROMIUM_EXECUTABLE']
        browser = p.chromium.launch(**launch)
        page = browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True)
        page.set_default_timeout(7000)
        errors = []
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
        page.goto(url)
        expect(page.locator('.demo-banner')).to_be_visible()
        def state():
            return page.evaluate('(key)=>JSON.parse(localStorage.getItem(key))',KEY)
        def nav(name):
            if page.viewport_size['width']<=680:
                page.locator('.topbar-left [data-action="toggle-nav"]').click()
            page.locator(f'nav [data-page="{name}"]').click()
            expect(page.locator('main h1')).to_be_visible()
        def dialog():
            return page.locator('#dialog')
        def fill(name,value):
            dialog().locator(f'[name="{name}"]').fill(str(value))
        def save():
            dialog().locator('button[type="submit"]').click()
            expect(dialog()).not_to_be_visible()
        def select_day():
            page.locator('#selected-date').fill(DAY)
            expect(page.locator('#selected-date')).to_have_value(DAY)
        def check_layout(name):
            sizes = page.evaluate('({width:document.documentElement.scrollWidth, viewport:innerWidth})')
            assert sizes['width'] <= sizes['viewport']+2, f'Horizontal overflow: {name}: {sizes}'
            assert page.locator('main h1').is_visible()
        # All themes, seven pages, desktop and mobile.
        for viewport in [{'width':1440,'height':1000},{'width':390,'height':844}]:
            page.set_viewport_size(viewport)
            for theme in THEMES:
                page.locator('#theme-select').select_option(theme)
                expect(page.locator('html')).to_have_attribute('data-theme',theme)
                for name in PAGES:
                    nav(name)
                    check_layout(f'{theme}/{name}/{viewport["width"]}')
                    if name=='dashboard':
                        page.screenshot(path=OUT/f'{theme}-{viewport["width"]}.png',full_page=True)
        page.set_viewport_size({'width':1440,'height':1000})
        page.locator('#theme-select').select_option('minimal')
        nav('dashboard')
        page.get_by_role('button',name='Start tracking',exact=True).click()
        save()
        assert not state()['demo']
        select_day()
        # Daily record; note escaping; persistence.
        page.locator('.heading-actions [data-action="daily"]').click()
        fill('steps',9876);fill('weight',76.5);fill('sleep',7.5);fill('water',2.75);fill('notes','Sample <script> note')
        save()
        expect(page.locator('.metric-steps')).to_contain_text('9,876')
        assert state()['days'][DAY]['notes']=='Sample <script> note'
        page.reload();select_day()
        expect(page.locator('.metric-steps')).to_contain_text('9,876')
        # Native input validation and modal Escape.
        page.locator('.heading-actions [data-action="daily"]').click()
        fill('steps',-1)
        assert not dialog().locator('[name="steps"]').evaluate('(el)=>el.checkValidity()')
        page.keyboard.press('Escape')
        expect(dialog()).not_to_be_visible()
        # Workouts add, edit, delete and cancel.
        page.locator('.metric-workout').click()
        dialog().locator('[name="type"]').select_option('Chest')
        fill('minutes',45);fill('calories',250);fill('notes','Bench press')
        save()
        nav('health')
        assert len(state()['workouts'])==1
        page.get_by_role('button',name='Edit workout',exact=True).click()
        fill('minutes',60);save()
        expect(page.locator('.table-scroll')).to_contain_text('60 min')
        page.get_by_role('button',name='Delete workout',exact=True).click()
        dialog().get_by_role('button',name='Cancel',exact=True).click()
        assert len(state()['workouts'])==1
        page.get_by_role('button',name='Delete workout',exact=True).click();save()
        assert not state()['workouts']
        # Finance: income, expense, edit and delete.
        nav('finance')
        page.locator('.full-panel [data-kind="income"]').click()
        fill('amount',5000);save()
        page.locator('.full-panel [data-kind="expense"]').click()
        dialog().locator('[name="category"]').select_option('Rent')
        fill('amount',1000.25);save()
        expect(page.locator('.summary-grid')).to_contain_text('$3,999.75')
        expense = page.locator('tr').filter(has_text='Rent')
        expense.get_by_role('button',name='Edit transaction').click()
        fill('amount',950);save()
        expect(page.locator('.summary-grid')).to_contain_text('$4,050')
        page.locator('tr').filter(has_text='Rent').get_by_role('button',name='Delete transaction').click();save()
        assert len(state()['transactions'])==1
        # Calendar and goals.
        nav('calendar');expect(page.locator('.calendar-toolbar')).to_contain_text('January 2027')
        page.locator('.calendar-day[data-date="'+DAY+'"]').click()
        expect(page.locator('.day-detail')).to_contain_text('9,876')
        expect(page.locator('.notes-box')).to_contain_text('Sample <script> note')
        nav('goals')
        page.get_by_role('button',name='Edit targets',exact=True).click()
        fill('steps',12000);fill('budget',2500);save()
        assert state()['goals']['steps']==12000
        # Period and chart selectors.
        nav('reports')
        page.locator('.report-range [data-period="30D"]').click()
        expect(page.locator('.report-range')).to_contain_text('30 days')
        page.locator('[data-metric="water"]').click()
        expect(page.locator('.trend-panel')).to_contain_text('2.75 L')
        # Export / restore, incorrect backup and exact preferences.
        nav('settings')
        page.locator('#profile-form [name="name"]').fill('Local QA User')
        page.locator('#profile-form [name="currency"]').select_option('INR')
        page.locator('#profile-form button[type="submit"]').click()
        assert state()['profile']['currency']=='INR'
        with page.expect_download() as event:
            page.get_by_role('button',name='Export JSON backup').click()
        download = event.value
        target = OUT/'qa-backup.json'
        download.save_as(target)
        backup=json.loads(target.read_text())
        assert backup['days'][DAY]['steps']==9876
        for name in ['Export daily metrics CSV','Export all finance CSV','Export all workouts CSV']:
            with page.expect_download() as event:
                page.get_by_role('button',name=name,exact=True).click()
            assert event.value.suggested_filename.endswith('.csv')
        page.locator('#import-file').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'{"version":999}'})
        expect(page.locator('#toast')).to_contain_text('Import failed')
        backup['profile']['name']='Restored QA'
        page.locator('#import-file').set_input_files({'name':'backup.json','mimeType':'application/json','buffer':json.dumps(backup).encode()})
        save()
        assert state()['profile']['name']=='Restored QA'
        # Reset removes records without losing settings.
        page.get_by_role('button',name='Clear all records').click();save()
        assert not state()['transactions'] and not state()['days']
        assert state()['profile']['name']=='Restored QA'
        assert not errors, errors
        browser.close()
        print('PASS: Real Chromium tests completed. Inspect all 12 screenshots in test-results/.')
finally:
    proc.terminate()
    try: proc.wait(timeout=5)
    except subprocess.TimeoutExpired: proc.kill()
