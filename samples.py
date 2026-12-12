"""Build the licensed audio bank. Supply nine files in SOUND.md order."""
import sys,subprocess,json,base64,tempfile
from pathlib import Path
import numpy as np

from scipy.ndimage import uniform_filter1d

# Natural preview start and length, then loop start, length, relative RPM,
# and end/start pitch ratio estimated from each spectrogram.
cuts=[
 ((13.35,5.9),[(13.51,1.15,.28,1.65),(16.1,1.24,.53,1.23),(2.1,2.25,.77,1.16),(26.3,1.12,.88,1.16)]),
 ((6.45,6.6),[(4.55,2.28,.16,.97),(2.55,1.56,.32,.96),(8.22,.87,.5,.8),(9.34,.64,.69,1.05)]),
 ((114.6,6.3),[(122.35,2.59,.38,1.02),(112.96,1.73,.67,1.04),(108.3,3.7,.92,1.18)]),
 ((98.2,7.3),[(9,4,.14,1),(29.56,2.68,.32,1.19),(39.55,2.29,.46,1.11),(104.35,1.05,.72,1.47)]),
 ((165.2,7.48),[(148.32,1.26,.35,1.11),(151.1,1.83,.5,1.4),(168.87,2.43,.73,1.32),(171.97,1.97,.92,1.17)]),
 ((.18,5.35),[(.01,.43,.17,1),(5.73,1.89,.43,.96),(2.59,1.49,.71,1.13),(6.14,1.42,.86,.94)]),
 ((29.65,6.8),[(35.5,2.27,.15,.97),(53.1,.87,.31,1.7),(44.3,2.8,.78,1.28),(47.83,4.39,.84,1.22)]),
 ((12.55,9.25),[(8.25,4.53,.14,1),(20.05,1.19,.26,.54),(19.02,.86,.47,.7),(18.28,.43,.78,1.52)]),
 ((18.68,8.02),[(16.89,2.38,.14,.98),(34.8,.96,.33,1.38),(35.42,.65,.53,1.45),(47.08,.83,.78,1.25)])
]
# Offset in the original-speed preview and length of a stationary throttle blip.
blips={1:(.43,1.95),6:(.23,1.51),7:(4.66,4.44),8:(.61,2.45)}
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
assert len(sys.argv)==10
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
    if i==2:
        hits=[]
        for t in (87.29,87.64,87.80,5.94):
            y=normalize(clip(t-.009,.19))
            y[:225]*=np.linspace(0,1,225)
            y*=np.exp(-np.arange(len(y))/3300)*np.linspace(1,0,len(y))
            hits.append(append(y))
with tempfile.TemporaryDirectory() as tmp:
    audio=Path(tmp)/'sounds.mp3'
    subprocess.run(['ffmpeg','-loglevel','error','-f','f32le','-ac','1','-ar',str(rate),'-i','-','-b:a','160k',str(audio)],input=np.concatenate(parts).astype('<f').tobytes(),check=True)
    encoded=base64.b64encode(audio.read_bytes()).decode()
Path('sounds.js').write_text('// Edited audio excerpts. See SOUND.md for credits. CC BY 3.0 except LFA CC BY-SA 4.0.\nconst audioBank='+json.dumps(dict(cars=cars,hits=hits,mp3=encoded))+'\nif(typeof module!=="undefined")module.exports=audioBank\n')
