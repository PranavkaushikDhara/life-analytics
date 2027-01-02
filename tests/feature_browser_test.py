"""Browser regression with isolated in-memory dashboard API, no real credentials."""
import json, subprocess, os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
state=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {demoState,dateKey} from './src/core.js';let s=demoState(dateKey());s.demo=false;console.log(JSON.stringify(s))"],cwd=ROOT))
revision=0
# Retain real user data in the mocked cloud record, not browser storage.
state['transactions'] += [{'id':'reg-'+str(i),'date':__import__('datetime').date.today().isoformat(),'type':'expense','category':cat,'amount':amt,'note':'Mock record'} for i,(cat,amt) in enumerate([('Travel',722.9),('Dining',515.5),('Car',144.39),('Rent + Utilities',34.5),('Luxury',30.8),('Other',5.68)])]
orig=json.loads(json.dumps(state['transactions']))
with sync_playwright() as p:
    b=p.chromium.launch(headless=True,args=['--no-sandbox'],**({'executable_path':os.environ['CHROMIUM_EXECUTABLE']} if os.environ.get('CHROMIUM_EXECUTABLE') else {}))
    page=b.new_page(viewport={'width':1440,'height':950})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def route(r):
        global state,revision
        path=r.request.url.split('http://life.test',1)[1].split('?')[0]
        if path=='/api/dashboard':
            if r.request.method=='PUT':
                body=r.request.post_data_json
                assert body['revision']==revision
                state=body['state'];revision+=1
                r.fulfill(json={'state':state,'revision':revision,'updatedAt':'2027-01-01T12:00:00Z'})
            else:
                r.fulfill(json={'state':state,'revision':revision,'updatedAt':'2027-01-01T12:00:00Z','account':{'name':'QA','email':'qa@example.test'}})
        elif path=='/api/bank':r.fulfill(json={'configured':False,'connections':[],'transactions':[]})
        else:
            file=ROOT/'dist'/('index.html' if path=='/' else path.lstrip('/'))
            if file.is_file():r.fulfill(path=file)
            else:r.fulfill(status=404)
    page.route('http://life.test/**',route)
    page.goto('http://life.test/')
    def nav(name):
        if page.viewport_size['width']<=680:page.locator('.topbar-left [data-action="toggle-nav"]').click()
        page.locator('nav [data-page="'+name+'"]').click()
    expect(page.locator('.metric-steps')).to_be_visible()
    nav('reports')
    for width in [2048,1440,1024,768,390]:
        page.set_viewport_size({'width':width,'height':950})
        page.wait_for_timeout(80)
        expect(page.locator('.report-breakdown .legend-row').first).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+2'),width
        assert page.locator('.report-breakdown .legend-row').evaluate_all('''rows=>rows.every(row=>{const el=row.querySelector('span');return el.scrollWidth<=el.clientWidth+2&&row.scrollWidth<=row.clientWidth+2&&el.clientWidth>=30})'''),width
        assert page.locator('[aria-label="Report period"]').count()==1
        if width in [1440,390]:page.screenshot(path='/tmp/life-report-'+str(width)+'.png',full_page=True)
    page.set_viewport_size({'width':1440,'height':950})
    nav('settings')
    page.get_by_role('switch',name='Finances').uncheck()
    expect(page.locator('nav [data-page="finance"]')).to_have_count(0)
    assert state['profile']['features']['finance'] is False
    assert state['transactions']==orig
    for screen in ['dashboard','calendar','goals','reports']:
        nav(screen)
        for text in ['Expense breakdown','Expenses by month','Finance records','Salary & cash flow','Add expense','Add income']:
            assert not page.get_by_text(text,exact=True).count(),(screen,text)
    page.reload()
    expect(page.locator('nav [data-page="finance"]')).to_have_count(0)
    nav('settings');page.get_by_role('switch',name='Finances').check()
    expect(page.locator('nav [data-page="finance"]')).to_be_visible()
    nav('reports');expect(page.locator('.report-breakdown')).to_be_visible()
    assert state['transactions']==orig
    nav('settings');page.get_by_role('switch',name='Health & fitness').uncheck()
    expect(page.locator('nav [data-page="health"]')).to_have_count(0)
    nav('reports');expect(page.locator('.report-breakdown')).to_be_visible()
    expect(page.locator('.health-report')).to_have_count(0)
    nav('settings');page.get_by_role('switch',name='Finances').uncheck()
    expect(page.locator('nav [data-page="finance"]')).to_have_count(0)
    nav('dashboard');expect(page.get_by_text('Choose what to track')).to_be_visible()
    assert not errors,errors
    b.close()
print('Feature and reports browser regression passed at 2048, 1440, 1024, 768 and 390 pixels.')
