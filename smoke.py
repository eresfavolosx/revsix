"""Run against the local dev server with Playwright and Chromium."""
import os, sys, time
from playwright.sync_api import sync_playwright
def wait_for(page, expression, timeout=10000):
    # Playwright wait_for_function evaluates strings inside the site's CSP.
    # Poll from the test runner so Hosting can keep its strict policy.
    until=time.monotonic()+timeout/1000
    while time.monotonic()<until:
        if page.evaluate(expression):
            return
        page.wait_for_timeout(60)
    raise AssertionError(expression)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox'])
    url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8847'
    for width,height in [(1366,820),(390,844),(1024,600)]:
        page=browser.new_page(viewport=dict(width=width,height=height))
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("""window.watchTest=null;window.cleared=false;
          if(!localStorage.getItem('otd-overrun'))localStorage.setItem('otd-crackle','2')
          navigator.geolocation.watchPosition=(ok,err)=>{window.watchTest={ok,err};return 8};
          navigator.geolocation.getCurrentPosition=ok=>{window.retryGPS=ok};
          navigator.geolocation.clearWatch=id=>{window.cleared=(id===8)};""")
        page.goto(url)
        assert page.title().startswith('Tesla Gas')
        assert page.locator('.brand').text_content().strip() == 'Tesla Gas'
        assert page.locator('#guide h2').text_content() == 'Tesla Gas'
        page.wait_for_timeout(180)
        page.screenshot(path=f'/tmp/otd{width}.png',full_page=True)
        print(width,page.evaluate('[document.body.scrollWidth,document.body.scrollHeight]'))
        assert page.evaluate('document.body.scrollWidth')<=width
        assert page.get_attribute('#exhaust','aria-pressed')=='true'
        assert 'Sport' in page.inner_text('#pops')
        if width==390:
            # Verify mobile touch targets meet >= 44px minimum and Day/Night theme toggle works cleanly.
            targets=page.evaluate("""()=>['#start','#rev','#brake','#gas','#themeToggle','#trackButton','#browse','#auto','#manual','#pops','#exhaust','#cabin','#listen'].map(sel=>{
              const r=document.querySelector(sel).getBoundingClientRect()
              return [sel,Math.round(r.width),Math.round(r.height)]
            })""")
            for sel,tw,th in targets:
                assert tw>=44 and th>=44,f'Touch target too small: {sel} ({tw}x{th})'
            page.click('#themeToggle')
            assert page.evaluate("document.documentElement.dataset.theme") in ('light','dark')
            assert page.get_attribute('#themeToggle','aria-pressed') in ('true','false')
            page.click('#themeToggle')
            assert page.evaluate("localStorage.getItem('otd-theme')") is None
        page.click('#listen')
        wait_for(page, "document.querySelector('#listen').textContent.includes('Stop recording')")
        page.click('#listen')
        page.click('#start')
        page.wait_for_selector('.on')
        page.wait_for_timeout(520)
        print(page.inner_text('#rpm'),page.evaluate('node.constructor.name'))
        assert page.inner_text('#rpm')!='0'
        page.keyboard.down('Space')
        page.wait_for_timeout(680)
        assert int(page.inner_text('#rpm').replace(',',''))>4100
        page.keyboard.up('Space')
        page.locator('#gas').hover()
        page.mouse.down()
        page.wait_for_timeout(1250)
        page.mouse.up()
        assert int(page.inner_text('#speed'))>5
        page.keyboard.down('ArrowDown')
        page.wait_for_timeout(1200)
        page.keyboard.up('ArrowDown')
        assert page.inner_text('#speed')=='0'
        for n,name in enumerate(['911 Carrera GTS','911 Turbo S','GT-R R32','Shelby GT500','LFA','FF'],1):
            page.click(f'.models button:nth-child({n})')
            assert page.inner_text('h1')==name
        page.click('.models button:nth-child(2)')
        assert page.inner_text('h1')=='911 Turbo S'
        assert page.locator('.models button:visible').count()==6
        page.click('.models button:nth-child(3)')
        assert 'GT-R' in page.inner_text('h1')
        page.click('#browse')
        page.get_by_role('button',name='Ford Shelby GT500').click()
        assert page.inner_text('h1')=='Shelby GT500'
        page.click('#manual')
        page.click('#up')
        page.wait_for_timeout(120)
        assert page.inner_text('#gear')=='2'
        page.keyboard.press('ArrowLeft')
        page.wait_for_timeout(120)
        assert page.inner_text('#gear')=='1'
        page.click('#cabin')
        assert page.get_attribute('#cabin','aria-pressed')=='true'
        assert page.evaluate('running')
        page.click('#pops')
        assert 'Race' in page.inner_text('#pops')
        page.click('#mute')
        assert page.input_value('#volume')=='0'
        page.click('#mute')
        page.click('#unit')
        page.click('#road')
        assert page.inner_text('#start')=='Stop engine'
        wait_for(page, "window.watchTest!==null")
        page.evaluate("""() => {
          const now=Date.now()
          for(let i=0;i<3;i++)watchTest.ok({coords:{speed:0,accuracy:5,latitude:18+i*.0001,longitude:-66},timestamp:now-2000+i*1000})
        }""")
        page.wait_for_timeout(1200)
        assert 37<=int(page.inner_text('#speed'))<=41
        assert 'Estimated' in page.inner_text('#gpsNotice')
        assert page.get_attribute('#gpsNotice','data-state')=='estimated'
        page.evaluate("watchTest.ok({coords:{speed:20,accuracy:4},timestamp:Date.now()})")
        page.wait_for_timeout(1300)
        assert 65<=int(page.inner_text('#speed'))<=73
        assert page.get_attribute('#gpsNotice','data-state')=='live'
        assert '±' in page.inner_text('#gpsMeta')
        if width==1366:
            wait_for(page, "!!window.retryGPS",timeout=8000)
            wait_for(page, "document.querySelector('#gpsNotice').innerText.includes('Retrying')",timeout=8000)
            page.evaluate("retryGPS({coords:{speed:10,accuracy:5},timestamp:Date.now()})")
            page.wait_for_timeout(500)
            assert "Live" in page.inner_text("#gpsNotice")
        page.evaluate("watchTest.err({code:1})")
        page.wait_for_timeout(140)
        assert 'denied' in page.inner_text('#hint')
        page.click('#start')
        assert page.evaluate('window.cleared')
        assert 'position changes' in page.inner_text('#hint') and 'peak' in page.inner_text('#hint')
        if width==1366:
            # Replay a coarse provider with no velocity, a seven-second
            # cadence and relative timestamps, without waiting 35 seconds.
            page.click('#start')
            page.wait_for_selector('.on')
            page.evaluate("""() => {
              const start=Date.now()
              for(let i=0;i<5;i++){
                Date.now=()=>start+7000*i
                watchTest.ok({coords:{speed:null,accuracy:95,latitude:18+70*i/111195,longitude:-66},timestamp:100+7000*i})
              }
              Date.now=()=>start+34500
            }""")
            wait_for(page, "document.querySelector('#gpsNotice').innerText.includes('Last speed')")
            page.wait_for_timeout(1200)
            assert 34<=int(page.inner_text('#speed'))<=37
            page.click('#start')
            assert '5 fixes' in page.inner_text('#hint') and '4 position changes' in page.inner_text('#hint')
        page.reload()
        assert page.get_attribute('#cabin','aria-pressed')=='true'
        assert 'Race' in page.inner_text('#pops')
        page.click('#exhaust')
        page.click('#pops')
        page.reload()
        assert page.get_attribute('#exhaust','aria-pressed')=='true'
        assert 'Off' in page.inner_text('#pops')
        assert page.inner_text('h1')=='Shelby GT500'
        assert not errors,errors
        page.close()
    browser.close()
