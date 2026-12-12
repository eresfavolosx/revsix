"""Exercise the in-browser builder using the bundled, licensed GTS recording."""
import os, sys, base64, subprocess
from playwright.sync_api import sync_playwright

def wav(mp3, start, length):
    data=subprocess.check_output(['ffmpeg','-loglevel','error','-i','pipe:0','-ss',str(start),'-t',str(length),'-ar','44100','-ac','1','-f','wav','-'],input=mp3)
    return dict(name='pull.wav',mimeType='audio/wav',buffer=data)

with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME_BIN'))
    page=b.new_page(viewport={'width':390,'height':850})
    page.set_default_timeout(6000)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto(sys.argv[1])
    mp3=base64.b64decode(page.evaluate('audioBank.mp3'))
    (t,d),_=page.evaluate('audioBank.cars[0].runs[0]')
    source=wav(mp3,t,d)
    requests=[]
    page.on('request',lambda r:requests.append(r.url))
    click=page.click
    def studio():
        click('#browse')
        click('#create')
        assert page.evaluate('document.querySelector("#studio").scrollWidth<=document.querySelector("#studio").clientWidth')
    def drive(name):
        page.wait_for_selector('#studio',state='hidden')
        assert page.inner_text('h1')==name
        assert page.is_disabled('#pops')
        click('#listen')
        page.wait_for_timeout(250)
        assert 'Stop recording' in page.inner_text('#listen')
        click('#listen')
        click('#start')
        page.wait_for_selector('.on')
        page.evaluate("""()=>{
          window.an=ctx.createAnalyser()
          master.connect(an)
          node.addEventListener('processorerror',()=>window.bad=true)
        }""")
        page.keyboard.down('ArrowUp')
        for _ in range(4):
            page.wait_for_timeout(800)
            assert page.evaluate("""()=>{const a=new Float32Array(an.fftSize);an.getFloatTimeDomainData(a)
                return !window.bad&&a.every(Number.isFinite)&&Math.max(...a)>.002}""")
        page.keyboard.up('ArrowUp')
        click('#start')
        click('.models button:first-child')
        assert page.inner_text('h1')=='911 Carrera GTS' and page.is_enabled('#pops')
    studio()
    click('#demo')
    drive('GTS sample')
    studio()
    page.fill('#nickname','My <V6>')
    page.set_input_files('#pullFile',dict(name='bad.wav',mimeType='audio/wav',buffer=b'invalid'))
    click('#generate')
    page.wait_for_selector('text=Cannot decode',state='visible')
    page.set_input_files('#pullFile',source)
    page.fill('#lowRPM','2100')
    page.fill('#highRPM','7120')
    click('summary')
    page.set_input_files('#idleFile',wav(mp3,*page.evaluate('audioBank.cars[0].layers[0].slice(1,3)')))
    page.set_input_files('#coastFile',wav(mp3,*page.evaluate('audioBank.cars[2].runs[1][0]')))
    click('#generate')
    drive('My <V6>')
    assert page.evaluate('voice.layers.length')==13
    click('#browse')
    click('#myCar')
    assert page.inner_text('h1')=='My <V6>'
    assert not errors,errors
    assert all('/motor.js?' in url for url in requests),requests
    page.reload()
    assert page.is_hidden('#myCar') and page.inner_text('h1')=='911 Carrera GTS'
    print('Demo, invalid file, 3-file import, driving audio, reselection and session cleanup passed.')
    b.close()
