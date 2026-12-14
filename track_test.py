"""Browser integration with injected GPS and motion. No real sensor access."""
from playwright.sync_api import sync_playwright
import os,sys
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    for width,height in [(1024,600),(390,844)]:
        page=browser.new_page(viewport=dict(width=width,height=height))
        page.set_default_timeout(8000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("""navigator.geolocation.watchPosition=(ok,err)=>{window.feed=ok;return 7}
          navigator.geolocation.clearWatch=()=>{}
          navigator.geolocation.getCurrentPosition=()=>{}
          window.DeviceMotionEvent=class{static requestPermission(){return Promise.resolve(window.allow?'granted':'denied')}}
          window.inject=(x,z)=>window.dispatchEvent(Object.assign(new Event('devicemotion'),{acceleration:{x,y:0,z}}))
        """)
        page.goto(sys.argv[1])
        click=page.click
        click('#trackButton')
        if width==390:
            click('#manual')
            overlap=page.evaluate("""()=>{
              const rect=sel=>document.querySelector(sel).getBoundingClientRect()
              const overlaps=(a,b)=>!(a.right<=b.left+1||a.left>=b.right-1||a.bottom<=b.top+1||a.top>=b.bottom-1)
              const up=rect('#up'),down=rect('#down'),unit=rect('#unit'),gear=rect('#gearBox'),meters=rect('#meters')
              return {
                upMin:Math.min(up.width,up.height),
                downMin:Math.min(down.width,down.height),
                upHit:overlaps(up,unit)||overlaps(up,gear)||overlaps(up,meters),
                downHit:overlaps(down,unit)||overlaps(down,gear)||overlaps(down,meters),
              }
            }""")
            assert overlap['upMin']>=44 and overlap['downMin']>=44,overlap
            assert not overlap['upHit'] and not overlap['downHit'],overlap
            click('#auto')
        click('#start')
        page.wait_for_selector('.on')
        page.keyboard.down('ArrowUp')
        page.wait_for_timeout(1300)
        assert page.locator('#lamps .lit').count()>0
        assert page.inner_text('#gNow').startswith('0.8')
        assert page.evaluate('document.body.scrollWidth<=innerWidth && document.body.scrollHeight<=innerHeight+2')
        page.keyboard.up('ArrowUp')
        click('#start')
        click('#road')
        click('#configure')
        click('#timing')
        click('#motionOn')
        assert 'denied' in page.inner_text('#motionMsg')
        page.evaluate('window.allow=true')
        click('#motionOn')
        for _ in range(12):
            page.evaluate('inject(0,0)')
            page.wait_for_timeout(90)
        assert 'Calibrated' in page.inner_text('#motionMsg')
        click('#trackOptions form button')
        click('#start')
        page.wait_for_selector('.on')
        for _ in range(6):
            page.evaluate('inject(-2,-4)')
            page.wait_for_timeout(80)
        assert 'Device motion' in page.inner_text('#meterSource')
        assert '0.40 / -0.20' in page.inner_text('#gNow') or '0.41 / -0.20' in page.inner_text('#gNow')
        page.evaluate("""()=>{
          const t=Date.now()
          for(let i=0;i<2;i++)feed({timestamp:t-1000+i*1000,coords:{accuracy:4,speed:18+4*i,latitude:18+.00018*i,longitude:-66,heading:i?2:358}})
        }""")
        page.wait_for_timeout(700)
        assert 'GPS estimate' in page.inner_text('#meterSource')
        assert page.is_visible('#gpsNotice') and page.get_attribute('#gpsNotice','data-state') in ('live','estimated')
        assert not page.is_hidden('#imuBadge')
        assert '0.41 / 0.14' in page.inner_text('#gNow')
        assert '4°/s' in page.inner_text('#gSide')
        assert page.text_content('#lapLabel')=='Lap 1',page.text_content('#lapLabel')
        page.wait_for_timeout(2000)
        assert page.inner_text('#gNow')=='— / —'
        click('#start')
        assert '2 fixes' in page.inner_text('#hint')
        assert page.inner_text('#gPeaks')!='— / —'
        click('#garageBack')
        assert page.is_visible('#browse') and not errors,errors
        print(width,'passed')
        page.close()
    browser.close()
