"""Check usable card and image widths across browser and phone sizes."""
from playwright.sync_api import sync_playwright
import sys,os
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'))
    p=b.new_page()
    p.goto(sys.argv[1])
    p.click('#browse')
    for width,height in [(1366,820),(1024,600),(860,630),(768,500),(600,740),(390,844),(320,660)]:
        p.set_viewport_size(dict(width=width,height=height))
        p.wait_for_timeout(120)
        boxes=p.evaluate("""()=>Array.from(document.querySelectorAll('#grid button'),b=>[
           b.offsetWidth,b.scrollWidth,b.firstElementChild.offsetWidth,b.clientWidth,
           b.parentElement.clientWidth,document.querySelector('#catalog').scrollWidth,
           document.querySelector('#catalog').clientWidth])""")
        print(width,boxes[0],flush=True)
        assert len(boxes)==6
        for card,content,car,inside,grid,scroll,dialog in boxes:
            assert card>=grid/(2 if width<=520 else 3)-12
            assert car>=card*.75 and content<=inside+1 and scroll<=dialog+1
        if len(sys.argv)>2:p.screenshot(path=sys.argv[2]+str(width)+'.png')
    p.get_by_role('button',name='Ferrari FF').click()
    assert p.inner_text('h1')=='FF'
    b.close()
