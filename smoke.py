"""Run against the local dev server with Playwright and Chromium."""
import os, shutil, sys
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox'])
    url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8847'
    for width,height in [(1366,820),(390,844),(1024,600)]:
        page=browser.new_page(viewport=dict(width=width,height=height))
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("""window.watchTest=null;window.cleared=false;
          navigator.geolocation.watchPosition=(ok,err)=>{window.watchTest={ok,err};return 8};
          navigator.geolocation.clearWatch=id=>{window.cleared=(id===8)};""")
        page.goto(url)
        assert page.title().startswith('Tesla Gas')
        assert page.locator('.brand').text_content().strip() == 'Tesla Gas'
        assert page.locator('#guide h2').text_content() == 'Tesla Gas'
        page.wait_for_timeout(180)
        page.screenshot(path=f'/tmp/otd{width}.png',full_page=True)
        print(width,page.evaluate('[document.body.scrollWidth,document.body.scrollHeight]'))
        assert page.evaluate('document.body.scrollWidth')<=width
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
        page.click('.models button:nth-child(2)')
        assert page.inner_text('h1')=='911 Turbo S'
        page.click('#browse')
        page.get_by_text('Supra Mk IV',exact=False).click()
        assert page.inner_text('h1')=='Supra Mk IV'
        page.click('#manual')
        page.click('#up')
        page.wait_for_timeout(120)
        assert page.inner_text('#gear')=='2'
        page.keyboard.press('ArrowLeft')
        page.wait_for_timeout(120)
        assert page.inner_text('#gear')=='1'
        page.click('#pops')
        assert 'Race' in page.inner_text('#pops')
        page.click('#mute')
        assert page.input_value('#volume')=='0'
        page.click('#mute')
        page.click('#unit')
        page.click('#road')
        assert page.inner_text('#start')=='Start engine'
        page.click('#start')
        page.wait_for_function("window.watchTest!==null")
        page.evaluate("watchTest.ok({coords:{speed:20,accuracy:4},timestamp:Date.now()})")
        page.wait_for_timeout(1300)
        assert 65<=int(page.inner_text('#speed'))<=73
        page.evaluate("watchTest.err({code:1})")
        page.wait_for_timeout(140)
        assert 'denied' in page.inner_text('#hint')
        page.click('#start')
        assert page.evaluate('window.cleared')
        page.reload()
        assert page.inner_text('h1')=='Supra Mk IV'
        assert not errors,errors
        page.close()
    browser.close()
