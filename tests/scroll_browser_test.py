"""Long-history regression for bank categorization viewport, paging, filtering and focus."""
from pathlib import Path
import os, re, subprocess, socket, time, urllib.request
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
with socket.socket() as s:
    s.bind(('127.0.0.1',0)); port=s.getsockname()[1]
url=f'http://127.0.0.1:{port}/'
subprocess.run(['npm','run','build'],cwd=ROOT,check=True,shell=os.name=='nt')
proc=subprocess.Popen(['node','tests/qa-server.mjs'],cwd=ROOT,env={**os.environ,'PORT':str(port),'QA_SCROLL_FIXTURES':'1'})
try:
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(600):
        try:
            with opener.open(url,timeout=.5) as r: assert r.status==200
            break
        except OSError: time.sleep(.1)
    else: raise RuntimeError('QA server did not start')
    with sync_playwright() as p:
        launch={'headless':True}
        if os.environ.get('CHROMIUM_EXECUTABLE'): launch['executable_path']=os.environ['CHROMIUM_EXECUTABLE']
        browser=p.chromium.launch(**launch)
        page=browser.new_page(viewport={'width':1440,'height':1000}); errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('https://cdn.plaid.com/link/v2/stable/link-initialize.js',lambda r:r.fulfill(status=200,content_type='application/javascript',body="window.Plaid={create(opts){return {open(){setTimeout(()=>opts.onSuccess('qa-public-token'),5)},destroy(){}}}};"))
        page.goto(url)
        page.get_by_role('link',name='Continue with Google').click()
        page.get_by_role('link',name='Test account One').click()
        page.locator('nav [data-page="finance"]').click()
        page.get_by_role('button',name='Connect bank',exact=True).click()
        bank=page.locator('.bank-panel').filter(has_text='Imported bank transactions')
        expect(bank.locator('.bank-pager')).to_contain_text('95 records · Page 1 of 3')
        bank.get_by_role('button',name='Next',exact=True).click()
        expect(bank.locator('.bank-pager')).to_contain_text('Page 2 of 3')
        editor=page.locator('#dialog')
        def row(n): return bank.locator('tr').filter(has_text=f'QA Scroll {n:03}')
        def position(r):
            return r.evaluate('''r=>({y:scrollY,top:r.getBoundingClientRect().top,table:r.closest('[data-finance-table]').scrollTop})''')
        def prepare(r,action='Categorize'):
            r.get_by_role('button',name=action,exact=True).evaluate("el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})")
            page.wait_for_timeout(100)
            pos=position(r)
            assert pos['y']>250,pos
            assert 0<=pos['top']<page.viewport_size['height'],pos
            return pos
        def same(r,before,action='Categorize',page_no='Page 2 of 3'):
            expect(editor).not_to_be_visible()
            expect(bank.locator('.bank-pager')).to_contain_text(page_no)
            expect(r.get_by_role('button',name=action,exact=True)).to_be_focused()
            page.wait_for_timeout(180)
            after=position(r)
            assert abs(after['top']-before['top'])<=4,(before,after)
            assert after['y']>250,(before,after)
            print(f'PASS viewport: {page.viewport_size["width"]}px {action}, before {before}, after {after}',flush=True)
            return after
        # Later page + independently scrolled desktop table.
        r=row(60); before=prepare(r)
        assert before['table']>100,before
        r.get_by_role('button',name='Categorize',exact=True).click()
        editor.locator('[name="classification"]').select_option('expense:Groceries')
        editor.locator('button[type="submit"]').click()
        expect(r).to_contain_text('Groceries')
        after=same(r,before)
        assert abs(after['table']-before['table'])<=4,(before,after)
        # Cancel must preserve scroll and focus as well.
        before=prepare(r);r.get_by_role('button',name='Categorize',exact=True).click()
        editor.get_by_role('button',name='Cancel',exact=True).click()
        same(r,before)
        # Excluding is a normal category edit when staying on the All tab.
        before=prepare(r);r.get_by_role('button',name='Categorize',exact=True).click()
        editor.locator('[name="classification"]').select_option('exclude')
        editor.locator('button[type="submit"]').click()
        expect(r).to_contain_text('Excluded')
        same(r,before)
        # Credit exclusions preserve the same later-page row exactly as debits.
        r=row(62);before=prepare(r)
        r.get_by_role('button',name='Categorize',exact=True).click()
        editor.locator('[name="classification"]').select_option('exclude')
        editor.locator('button[type="submit"]').click()
        expect(r).to_contain_text('Excluded')
        same(r,before)
        # A failed save leaves the editor open; cancelling returns to the same row.
        r=row(61);before=prepare(r)
        def reject_edit(route):
            if route.request.method=='POST' and route.request.post_data_json.get('action')=='edit':
                route.fulfill(status=409,content_type='application/json',body='{"message":"QA rejected edit"}')
            else: route.continue_()
        page.route('**/api/bank',reject_edit)
        r.get_by_role('button',name='Categorize',exact=True).click()
        editor.locator('[name="classification"]').select_option('expense:Groceries')
        editor.locator('button[type="submit"]').click()
        expect(editor.locator('#form-error')).to_have_text('QA rejected edit')
        page.unroute('**/api/bank',reject_edit)
        editor.get_by_role('button',name='Cancel',exact=True).click()
        same(r,before)
        expect(r).to_contain_text('Luxury')
        # Mobile table has no independent vertical scrollbar: preserve the row on the page.
        page.set_viewport_size({'width':390,'height':844})
        r=row(64);before=prepare(r,'Split')
        r.get_by_role('button',name='Split',exact=True).click()
        editor.get_by_label('Allocation 1 amount').fill('6')
        editor.get_by_label('Allocation 2 amount').fill('4')
        editor.locator('button[type="submit"]').click()
        expect(r).to_contain_text('Home & household')
        same(r,before,'Edit split')
        # When a row leaves the active Review filter, keep its nearest surviving neighbor.
        page.set_viewport_size({'width':1440,'height':1000})
        bank.locator('[data-filter="review"]').click()
        bank.get_by_role('button',name='Next',exact=True).click()
        r=row(66);neighbor=row(67);before=prepare(r)
        r.get_by_role('button',name='Categorize',exact=True).click()
        editor.locator('[name="classification"]').select_option('expense:Groceries')
        editor.locator('button[type="submit"]').click()
        expect(r).to_have_count(0)
        expect(bank.locator('[data-filter="review"]')).to_have_class(re.compile(r'\bprimary\b'))
        same(neighbor,before)
        assert not errors,errors
        browser.close()
        print('PASS: later-page recategorization, exclusion, cancel, mobile split and filtered-row fallback.')
finally:
    proc.terminate()
    try: proc.wait(timeout=6)
    except subprocess.TimeoutExpired: proc.kill()
