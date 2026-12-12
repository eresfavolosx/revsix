"""Build the licensed audio bank. Supply four files in SOUND.md order."""
import sys,subprocess,json,base64,tempfile
from pathlib import Path
import numpy as np

from scipy.signal import fftconvolve, correlate, find_peaks, butter, sosfiltfilt
from scipy.ndimage import uniform_filter1d

# Each entry gives the start time, duration, and a trace of a strong exhaust
# order in Hz at equal time intervals. The last number maps it to estimated
# firing frequency. These are listening/spectral estimates, not ECU data.
# A lane selects the cuts used at idle, part throttle, power and overrun.
takes=[
 [
  (9.65,1.92,[40,40,40.5,40],1),
  (27.32,2.6,[151,152,149,149,151],.5),
  (53.06,.64,[104,100,98,100,101,105,112],1),
  (53.73,.94,[115,126,140,152,165,177,187,194,195],1),
  (39.64,.74,[247,249,250,249,247],1),
  (44.32,2.78,[246,261,276,293,306,318,329],1),
  (47.65,3.88,[249,256,263,270,278,285,292,299],1),
  (34.8,1.77,[174,166,158,155,152,151,152],.5),
  (41.06,.57,[240,243,243,239],1),
  (42.82,.99,[265,283,301,318,334],1),
 ],[
  (4.85,2.05,[117,117,116,116],1/3),
  (2.58,1.31,[151,147,145,142,137],2/3),
  (7.34,.30,[147,163,168,165],1),
  (9.56,.41,[225,238,234,236,241],1),
  (12.68,.22,[310,298,306,307],1),
  (10.57,1.14,[176,158,146,138,138],2/3),
  (13.37,1.33,[174,153,144,138,136],2/3),
  (8.30,.79,[184,165,151,146],1),
  (12.18,.42,[162,180,173,171],1),
 ],[
  (9.16,3.56,[98,98,98,97,97],.5),
  (4.65,3.49,[70,76,79,84,89],1),
  (21.74,2.53,[128,126,124,122,117,113],1),
  (19.62,.95,[240,214,194,172,153,140],1),
  (18.84,.84,[350,313,283,253,230],1),
  (17.49,.26,[237,257,280,306,331],1),
  (18.24,.32,[282,305,333,362,394],1),
  (16.86,.225,[225,239,253,271,274],1),
  (19.99,1.05,[196,172,149,125,98],1),
  (17.84,.35,[320,312,300,285,277],1),
 ],[
  (17.05,2.17,[66,65,64,64,63],1),
  (34.85,.57,[111,121,120,132,147],1),
  (35.39,.78,[145,158,176,195,225],1),
  (37.39,1.01,[291,301,322,344,375,420],1),
  (35.2,.72,[127,143,156,170,188],1),
  (35.58,.62,[157,174,193,226],1),
  (37.45,.71,[293,305,333,350,370],1),
  (34.85,.46,[111,121,120,131,137],1)
 ]]
# Fraction of redline : take index. Cruise, acceleration, engine braking.
lanes=[
 [[(0.11,0),(.21,1),(.39,6),(.74,4)],[(.11,0),(.26,2),(.44,3),(.65,4),(.84,5)],[(.11,0),(.23,7),(.52,8),(.85,9)]],
 [[(.11,0),(.29,1),(.50,7),(.79,3)],[(.11,0),(.29,5),(.46,2),(.68,3),(.89,4)],[(.11,0),(.28,6),(.52,8),(.8,4)]],
 [[(.11,0),(.22,1),(.34,2),(.60,3),(.85,9)],[(.11,0),(.2,1),(.37,2),(.57,7),(.74,5),(.93,6)],[(.11,0),(.28,8),(.52,3),(.84,4)]],
 [[(.13,0),(.29,1),(.5,5),(.81,6)],[(.13,0),(.31,1),(.46,2),(.83,3)],[(.13,0),(.28,7),(.43,4),(.60,5),(.85,3)]]
]
previews=[(29.65,6.8),(6.45,6.6),(12.55,9.25),(18.68,8.02)]
redline=[375,360,400,6250/15]
blips={0:(.23,1.51),1:(.43,1.95),2:(4.66,4.44),3:(.61,2.45)}
# Use short attacks from each vehicle only. These are effects, not verified backfires.
attacks=[(15.9517,32.4037,23.2419,47.0188),(7.204,9.2979,9.6961,11.9821),
         (15.4802,18.5649,18.1978,19.0549),(20.406,22.4804,28.6962,27.2951)]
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
# Refine a measured contour using the local phase of its strongest order.
# Ignore weak or inconsistent bins, which can otherwise cause pitch jumps.
def layer(t,d,trace,mult):
    y=clip(t,d).astype(float)
    xaxis=np.linspace(0,len(trace)-1,len(y))
    hz=np.interp(xaxis,np.arange(len(trace)),trace)
    angle=np.cumsum(hz)*(2*np.pi/rate)
    mixed=y*np.exp(-1j*angle)
    width=min(round(rate*.072),len(y)//5)
    local=uniform_filter1d(mixed,width)
    residual=np.angle(local[width:]*local[:-width].conj())*rate/(2*np.pi*width)
    correction=np.interp(np.arange(len(y)),np.arange(len(residual))+width/2,residual)
    # At very low SNR trust the annotated contour over the phase detector.
    confidence=np.clip(abs(local)/(np.std(y)*.28),0,1)
    hz+=uniform_filter1d(confidence*correction,width)
    clock=np.cumsum(hz)
    anchor=hz.mean()*mult/redline[i]
    y=np.interp(np.linspace(clock[0],clock[-1],len(y)),clock,y)
    # Leave a little of the pulse envelope in the sound. Band-limit before
    # upward transposition to keep hiss and aliased energy out of the cabin.
    if i==1 and t>=7:
        # The Turbo S was recorded during short free revs. Keep the
        # sustained harmonics, separate the broadband valve noise.
        body=sosfiltfilt(butter(3,620,fs=rate,output='sos'),y)
        y=body+.15*(y-body)
    if i==3 and t>=34:
        # The Shelby pass has wind and tyre noise above the exhaust order.
        bass=sosfiltfilt(butter(3,1.63*hz.mean(),fs=rate,output='sos'),y)
        y=bass+.62*(y-bass)
    if i==2:
        y+=1.35*sosfiltfilt(butter(2,470,fs=rate,btype="high",output="sos"),y)
    y=sosfiltfilt(butter(4,[32,7200 if i!=1 else 3200],fs=rate,btype='band',output='sos'),y)
    env=np.sqrt(np.maximum(1e-9,uniform_filter1d(y*y,min(4900,len(y)//4))))
    y/=np.maximum(env,env.mean()*.48)**.88
    loop=normalize(y)
    pad=1800
    start,_=append(np.r_[loop[-pad:],loop,loop[:pad]])
    return [anchor,start+pad/rate,len(loop)/rate,*joins(loop),anchor]
assert len(sys.argv)==5
cars=[]
for i,(preview,windows,path) in enumerate(zip(previews,takes,sys.argv[1:])):
    x=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',path,'-ac','1','-ar',str(rate),'-af','highpass=f=28','-f','f32le','-']),'<f')
    raw=normalize(clip(*preview))
    raw[:960]*=np.linspace(0,1,960)
    raw[-4800:]*=np.linspace(1,0,4800)
    start,duration=append(raw)
    car=dict(preview=[start,duration],layers=[layer(*w) for w in windows])
    car['lanes']=lanes[i]
    if i==1:
        # The original hiss after three throttle releases. Isolate the air
        # band so that the recording does not impose its own RPM on the mix.
        # Narrow air band from the rising rev, independently driven by load.
        spool=sosfiltfilt(butter(3,[1050,2850],fs=rate,btype='band',output='sos'),clip(9.34,.36))
        airStart,airLength=append(normalize(spool))
        car['spool']=[0,airStart,airLength,*joins(spool),1]
        car['releases']=[]
        for t,d in [(7.79,.61),(10.12,.52),(12.91,.53)]:
            air=sosfiltfilt(butter(3,[1550,8900],fs=rate,btype='band',output='sos'),clip(t,d))
            air=normalize(air)
            air[:1750]*=np.linspace(0,1,1750)
            air[-6900:]*=np.linspace(1,0,6900)
            car['releases'].append(append(air))
    if i in blips:
        offset,length=blips[i]
        assert offset+length<=duration
        car['rev']=[start+offset,length]
    cars.append(car)
    car["hits"]=[]
    # A sparse, decaying reflection response. It only colours the recorded
    # transient, never plays by itself. Vary the delays for each exhaust.
    rng=np.random.default_rng(901+i)
    ir=np.zeros(round(.135*rate))
    taps=rng.integers(round(.009*rate),len(ir),1200)
    ir[taps]=rng.normal(size=len(taps))*np.exp(-taps/(rate*.044))
    ir*=.78/np.linalg.norm(ir)
    ir[0]=1
    for t in attacks[i]:
        source=clip(t-.004,.15)
        snap=sosfiltfilt(butter(2,[630,5400],fs=rate,btype='band',output='sos'),source)
        body=sosfiltfilt(butter(2,[95,580],fs=rate,btype='band',output='sos'),source)
        clock=np.arange(len(source))/rate
        y=normalize(snap)*np.exp(-clock/.021)+normalize(body)*np.exp(-clock/.048)
        y=fftconvolve(y,ir)[:len(y)]
        y[:95]*=np.linspace(0,1,95)
        y[-440:]*=np.linspace(1,0,440)
        y*=.91/np.max(abs(y))
        car["hits"].append(append(y))
with tempfile.TemporaryDirectory() as tmp:
    audio=Path(tmp)/'sounds.mp3'
    subprocess.run(['ffmpeg','-loglevel','error','-f','f32le','-ac','1','-ar',str(rate),'-i','-','-b:a','160k',str(audio)],input=np.concatenate(parts).astype('<f').tobytes(),check=True)
    encoded=base64.b64encode(audio.read_bytes()).decode()
Path('sounds.js').write_text('// Edited audio excerpts. See SOUND.md for credits. CC BY 3.0.\nconst audioBank='+json.dumps(dict(cars=cars,mp3=encoded))+'\nif(typeof module!=="undefined")module.exports=audioBank\n')
