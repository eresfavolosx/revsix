"""Exercise the production output graph in Chromium using isolated speaker buses."""
import os
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'))
    page=browser.new_page(viewport={'width':390,'height':844})
    page.goto(sys.argv[1])
    page.click('#listen')
    page.locator('#listen',has_text='Stop recording').wait_for()
    page.click('#help')
    dry=page.inner_text('#route')
    assert dry in ['Direct stereo','Quad · rear pair','5.1 · surround pair','Stereo only']
    page.click('#guide form button')
    page.click('#cabin')
    page.click('#help')
    route=page.inner_text('#route')
    print('Active route',route)
    assert route in ['Stereo · virtual rear','Quad · rear pair','5.1 · surround pair']
    assert page.evaluate("document.getElementById('guide').scrollWidth<=document.getElementById('guide').clientWidth")
    page.select_option('#placement','direct')
    assert page.inner_text('#route')=='Direct stereo'
    page.click('#guide form button')
    page.reload()
    assert page.input_value('#placement')=='direct'
    page.click('#help')
    page.select_option('#placement','rear')
    page.click('#guide form button')
    page.click('#start')
    page.wait_for_selector('.on')
    assert page.inner_text('#route')==route
    page.click('#start')
    for count in [2,4,6]:
        for rear in [False,True]:
            levels=page.evaluate("""async ([count,rear])=>{
              const c=new OfflineAudioContext(count,48000,48000)
              const graph=exhaustOutput(c,count)
              graph.selectRear(rear,true)
              const source=c.createBufferSource()
              source.buffer=c.createBuffer(2,48000,48000)
              // Independent recorded channels with a known 2:1 amplitude ratio.
              const data=(await loadBank()).getChannelData(0).subarray(0,48000)
              source.buffer.getChannelData(0).set(data)
              source.buffer.getChannelData(1).set(data.map(x=>.5*x))
              source.connect(graph.input)
              source.start()
              const rendered=await c.startRendering()
              return Array.from({length:count},(_,i)=>Math.sqrt(
                rendered.getChannelData(i).reduce((s,x)=>s+x*x,0)/48000))
            }""",[count,rear])
            print(count,'rear' if rear else 'direct',levels)
            start=count-2 if rear else 0
            assert all((v>.001 if start<=i<start+2 else v==0) for i,v in enumerate(levels))
            if count>2 or not rear:
                assert abs(levels[start]/levels[start+1]-2)<.001
    # Optional stereo demonstration for headphones. No physical surround
    # speakers are needed. Use a local checkout to render these comparisons.
    if len(sys.argv)==4:
        import base64
        import subprocess
        from pathlib import Path
        from urllib.parse import urlsplit

        assert urlsplit(page.url).hostname in ('localhost','127.0.0.1')
        folder=Path(sys.argv[3])
        folder.mkdir(exist_ok=True)
        for name in ('gts','turbo','r32','gt500','lfa','ff'):
            data=(Path(sys.argv[2])/(name+'.wav')).read_bytes()
            result=page.evaluate("""async bytes=>{
              const c=new OfflineAudioContext(2,48000*38,48000)
              const graph=exhaustOutput(c,2)
              graph.selectRear(true,true)
              const source=c.createBufferSource()
              source.buffer=await c.decodeAudioData(Uint8Array.from(atob(bytes),v=>v.charCodeAt(0)).buffer)
              source.connect(graph.input)
              source.start()
              const audio=await c.startRendering()
              const l=audio.getChannelData(0),r=audio.getChannelData(1)
              const pcm=new Float32Array(source.buffer.length*2)
              for(let i=0;i<source.buffer.length;i++){
                if(Math.abs(l[i])>=1||Math.abs(r[i])>=1)throw Error('Overload')
                pcm[i*2]=l[i];pcm[i*2+1]=r[i]
              }
              const raw=new Uint8Array(pcm.buffer)
              let binary=''
              for(let i=0;i<raw.length;i+=16384)
                binary+=String.fromCharCode(...raw.subarray(i,i+16384))
              return btoa(binary)
            }""",base64.b64encode(data).decode())
            subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ac','2','-ar','48000',
                            '-i','-','-c:a','pcm_s24le',str(folder/(name+'.wav'))],
                           check=True,input=base64.b64decode(result))
            print('Rendered',name)
    browser.close()
