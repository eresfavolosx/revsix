"""Build the licensed audio bank. Supply four files in SOUND.md order."""
import sys,subprocess,json,base64,tempfile
from pathlib import Path
import numpy as np

from scipy.signal import correlate, find_peaks
from scipy.ndimage import uniform_filter1d

# Natural preview start and length, then loop start, length, relative RPM,
# and end/start pitch ratio estimated from each spectrogram.
cuts=[
 ((29.65,6.8),[(35.5,2.27,.15,.97),(53.1,.87,.31,1.7),(39.64,.62,.56,1.01),(44.3,2.8,.78,1.28),(47.83,4.39,.84,1.22)]),
 ((6.45,6.6),[(4.55,2.28,.16,.97),(2.55,1.56,.32,.96),(8.22,.87,.5,.8),(10.24,1.57,.76,.73)]),
 ((12.55,9.25),[(8.25,4.53,.14,1),(20.05,1.19,.26,.54),(19.67,1.01,.47,.6),(18.92,1.16,.78,.58)]),
 ((18.68,8.02),[(16.89,2.38,.14,.98),(34.8,.96,.33,1.38),(35.42,.65,.53,1.45),(35.09,1.15,.78,1.65)]),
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
# Match each tail to several phase-compatible starts. Restrict the search
# to the first quarter so a short take still plays most of its material.
def joins(y):
    n=min(int(rate*.105),len(y)//6)
    search=y[:n+len(y)//4]
    tail=y[-n:]
    energy=np.r_[0,np.cumsum(search**2)]
    score=correlate(search,tail,mode='valid',method='fft')/np.sqrt(
        (energy[n:]-energy[:-n])*np.dot(tail,tail)+1e-12)
    peaks=find_peaks(score,distance=max(1,len(y)//36))[0]
    best=sorted(peaks,key=score.__getitem__,reverse=True)
    if not best:best=[int(score.argmax())]
    choices=[[k/rate,round(float(np.clip(score[k],0,1)),4)] for k in best[:5]]
    return [n/rate,choices]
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
    return [rpm,start+pad/rate,k/rate,*joins(loop)]
# Spectral anchors in fractions of the nominal firing rate at redline.
# Separate them from the throttle bands so the pitch follows RPM through a blend.
anchors=[[75/375,103/375,250/375,292/375,281/375],
         [78/360,145/360,159/360,152/360],
         [98/400,134/400,180/400,258/400],
         [64/417,129/417,172/417,165/417]]
assert len(sys.argv)==5
cars=[]
for i,((preview,windows),path) in enumerate(zip(cuts,sys.argv[1:])):
    x=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',path,'-ac','1','-ar',str(rate),'-af','highpass=f=28','-f','f32le','-']),'<f')
    raw=normalize(clip(*preview))
    raw[:960]*=np.linspace(0,1,960)
    raw[-4800:]*=np.linspace(1,0,4800)
    start,duration=append(raw)
    car=dict(preview=[start,duration],layers=[layer(*w) for w in windows])
    for band,anchor in zip(car['layers'],anchors[i]):
        band.append(anchor)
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
