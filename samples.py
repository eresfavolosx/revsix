"""Build the licensed audio bank. Supply four files in SOUND.md order."""
import sys,subprocess,json,base64,tempfile
from pathlib import Path
import numpy as np

from scipy.ndimage import uniform_filter1d

# Natural preview start and length, then loop start, length, relative RPM,
# and end/start pitch ratio estimated from each spectrogram.
cuts=[
 ((29.65,6.8),[(35.5,2.27,.15,.97),(53.1,.87,.31,1.7),(39.64,.62,.56,1.01),(44.3,2.8,.78,1.28),(47.83,4.39,.84,1.22)]),
 ((6.45,6.6),[(4.55,2.28,.16,.97),(2.55,1.56,.32,.96),(8.22,.87,.5,.8),(9.34,.64,.69,1.05)]),
 ((12.55,9.25),[(8.25,4.53,.14,1),(20.05,1.19,.26,.54),(19.02,.86,.47,.7),(18.28,.43,.78,1.52)]),
 ((18.68,8.02),[(16.89,2.38,.14,.98),(34.8,.96,.33,1.38),(35.42,.65,.53,1.45),(47.08,.83,.78,1.25)]),
]
blips={0:(.23,1.51),1:(.43,1.95),2:(4.66,4.44),3:(.61,2.45)}
# Use short attacks from each vehicle only. These are effects, not verified backfires.
attacks=[(21.94,31.92,33.54),(7.10,9.23,11.99),(14.03,14.81,15.48),(19.55,22.46,26.87)]
rate=44100
parts=[]
def append(y):
    duration=len(y)/rate
    start=sum(map(len,parts))/rate
    parts.extend([y,np.zeros(4410)])
    return [start,duration]
def clip(t,d):
    y=x[round(t*rate):round((t+d)*rate)].copy()
    assert len(y)>=d*rate-2
    y-=y.mean()
    return y
def normalize(y):
    return y*min(.88/np.max(abs(y)),.205/np.std(y))
def layer(t,d,rpm,ratio):
    y=clip(t,d)
    # Time-align an accelerating run before looping. Retain small pitch changes.
    clock=np.cumsum(np.linspace(1,ratio,len(y)))
    y=np.interp(np.linspace(clock[0],clock[-1],len(y)),clock,y)
    env=np.sqrt(np.maximum(1e-9,uniform_filter1d(y*y,6400)))
    y/=np.maximum(env,env.mean()*.5)
    n=min(5500,len(y)//4)
    offset=len(y)-n
    # Correlate the tail with the attack to find a continuous splice.
    k=offset-1600+np.argmax(np.correlate(y[offset-1600:],y[:n],'valid'))
    w=np.sin(np.linspace(0,np.pi/2,n))**2
    y[:n]=y[:n]*w+y[k:k+n]*(1-w)
    # Include real audio on either side of the seam for the MP3 encoder.
    loop=normalize(y[:k])
    pad=1800
    start,_=append(np.r_[loop[-pad:],loop,loop[:pad]])
    return [rpm,start+pad/rate,k/rate]
assert len(sys.argv)==5
cars=[]
for i,((preview,windows),path) in enumerate(zip(cuts,sys.argv[1:])):
    x=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',path,'-ac','1','-ar',str(rate),'-af','highpass=f=28','-f','f32le','-']),'<f')
    raw=normalize(clip(*preview))
    raw[:960]*=np.linspace(0,1,960)
    raw[-4800:]*=np.linspace(1,0,4800)
    start,duration=append(raw)
    car=dict(preview=[start,duration],layers=[layer(*w) for w in windows])
    if i in blips:
        offset,length=blips[i]
        assert offset+length<=duration
        car['rev']=[start+offset,length]
    cars.append(car)
    car["hits"]=[]
    for t in attacks[i]:
        y=normalize(clip(t-.009,.19))
        y[:225]*=np.linspace(0,1,225)
        y*=np.exp(-np.arange(len(y))/3300)*np.linspace(1,0,len(y))
        car["hits"].append(append(y))
with tempfile.TemporaryDirectory() as tmp:
    audio=Path(tmp)/'sounds.mp3'
    subprocess.run(['ffmpeg','-loglevel','error','-f','f32le','-ac','1','-ar',str(rate),'-i','-','-b:a','160k',str(audio)],input=np.concatenate(parts).astype('<f').tobytes(),check=True)
    encoded=base64.b64encode(audio.read_bytes()).decode()
Path('sounds.js').write_text('// Edited audio excerpts. See SOUND.md for credits. CC BY 3.0.\nconst audioBank='+json.dumps(dict(cars=cars,mp3=encoded))+'\nif(typeof module!=="undefined")module.exports=audioBank\n')
