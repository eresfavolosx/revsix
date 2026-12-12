"""Create an offline A/B player and matched WAVs from two render.cjs runs."""
import base64
import json
import re
import subprocess
import sys
from pathlib import Path

before,after,out=map(Path,sys.argv[1:4])
versions=[('before',before),('exhaust',after)]
if len(sys.argv)>4:
    versions.append(('cabin',Path(sys.argv[4])))
out.mkdir(exist_ok=True,parents=True)
root=Path(__file__).parent
credits=(root/'SOUND.md').read_text()
sources=re.findall(r'\[([^\]]+)\]\((https://commons.*?\.(?:opus|ogg))\)',credits)
bank=json.loads((root/'sounds.js').read_text().split('const audioBank=')[1].splitlines()[0])
names=['911 Carrera GTS','911 Turbo S','Skyline GT-R R32','Shelby GT500','Lexus LFA','Ferrari FF']
entries=[]
def encode(path,options,**kwargs):
    return subprocess.run(['ffmpeg','-loglevel','error','-y','-i',str(path),*options],
                          check=True,stdout=subprocess.PIPE,**kwargs).stdout
def mp3(path,options,**kwargs):
    data=encode(path,[*options,'-b:a','224k','-f','mp3','-'],**kwargs)
    return 'data:audio/mpeg;base64,'+base64.b64encode(data).decode()

for i,name in enumerate(['gts','turbo','r32','gt500','lfa','ff']):
    entry=dict(title=names[i],credit=sources[i])
    for version,folder in versions:
        audio=folder/(name+'.wav')
        if version=="before" and i>=4 and not audio.exists():continue
        result=subprocess.run(['ffmpeg','-hide_banner','-i',str(audio),'-af','loudnorm=print_format=json','-f','null','-'],
                              check=True,stderr=subprocess.PIPE).stderr.decode()
        levels=json.loads(result[result.rfind('{'):result.rfind('}')+1])
        gain=-17-float(levels['input_i'])
        dest=out/f'{name}-{version}.wav'
        encode(audio,['-af',f'volume={gain:.2f}dB','-c:a','pcm_s24le',str(dest)])
        entry[version]=mp3(dest,[])
    start,duration=bank['cars'][i]['preview']
    entry['ref']=mp3('pipe:0',['-ss',str(start),'-t',str(duration),'-af','volume=-4dB'],
                     input=base64.b64decode(bank['mp3']))
    entries.append(entry)
html=(root/'compare.html').read_text().replace('/*RECORDINGS*/[]',json.dumps(entries))
(out/'Tesla Gas - Listen.html').write_text(html)
