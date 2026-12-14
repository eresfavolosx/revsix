"""Build the licensed audio bank. Supply thirteen files in SOUND.md order."""
from orders import track
import sys,subprocess,json,base64,tempfile
from pathlib import Path
import numpy as np

from scipy.signal import stft, istft, correlate, find_peaks, butter, sosfiltfilt
from scipy.ndimage import uniform_filter1d, median_filter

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
 ],[
  # LFA auto-show reflections and clipped attacks are excluded from power.
  # Goodwood starts at a virtual 20 seconds in the source timeline.
  (.015,.305,[128,128],.5),
  (11.65,.36,[125,132,133],1),
  (21.72,.32,[273,307,364],1),
  (21.95,.46,[327,411,466],1),
  (23.22,.67,[333,369,402],1),
  (23.90,.60,[403,446,471],1),
  (5.85,1.45,[495,474,451,440],1),
  (7.35,1.06,[438,433,424],1),
  (22.77,.40,[406,369,332],1)
 ],[
  (58.15,.57,[92,92],1),
  (.82,.39,[119,128,135],1),
  (1.28,1.47,[255,296,342],.5),
  (2.82,1.53,[692,772,872],.25),
  (5.11,1.28,[482,500,530],.5),
  (7.1,2.4,[554,596,642],.5),
  (10.3,2.6,[670,714,759],.5),
  (13.12,2.34,[764,796,826],.5),
  (35.26,1.63,[1516,1470,1423],.25),
  (39.45,2.47,[266,256,242],1.2),
  (20.65,2.25,[1237,1310,1384],.25)
 ],[
  (106.80,1.80,[110,111,110,110],0.5),
  (127.60,1.60,[157,157,160,173],1.0),
  (152.50,2.00,[187,172,158,156],1.0),
  (154.30,2.60,[158,180,210,245,277],1.0),
  (81.50,2.80,[221,225,229,234,239],1.0),
  (84.80,2.00,[224,240,256,274],1.0),
  (157.20,1.80,[223,238,252,266,278],1.0),
  (147.40,0.90,[277,296,318],1.0),
  (139.20,3.40,[242,236,228,220,206],1.0),
  (159.60,1.50,[236,242,232,222],1.0)
 ],[
  (3.20,3.20,[125,125,124,125],2/3),
  (12.80,0.90,[278,220,175,140],1.0),
  (56.50,3.40,[499,455,405,350],1.0),
  (53.40,2.00,[508,492,475,450],1.0),
  (46.20,2.80,[557,530,500,473],1.0),
  (42.90,2.50,[845,860,875,888,900],2/3),
  (37.40,2.50,[538,564,588,614,630],1.0),
  (39.80,2.35,[624,642,658,672,684],1.0)
 ],[
  (114.80,2.10,[231,231,230,229],0.2),
  (94.40,1.40,[244,215,185,165],0.5),
  (117.70,1.30,[110,145,185,228],1.0),
  (53.60,1.60,[182,210,242,275],1.0),
  (118.20,1.50,[159,206,262,322],1.0),
  (79.40,2.90,[296,290,282,265],1.0),
  (63.40,1.70,[281,303,325,346],1.0),
  (75.90,2.00,[297,312,327,340],1.0),
  (55.20,1.90,[289,325,360,395,426],1.0)
 ]]
# Fraction of redline : take index. Cruise, acceleration, engine braking.
lanes=[
 [[(0.11,0),(.21,1),(.42,3),(.62,4),(.73,6),(.88,5)],[(.11,0),(.26,2),(.44,3),(.68,6),(.84,5)],[(.11,0),(.23,7),(.52,8),(.85,9)]],
 [[(.11,0),(.29,1),(.46,2),(.73,3)],[(.11,0),(.29,5),(.46,2),(.68,3),(.89,4)],[(.11,0),(.28,6),(.43,7),(.54,8),(.8,4)]],
 [[(.11,0),(.22,1),(.34,2),(.60,3),(.85,9)],[(.11,0),(.2,1),(.37,2),(.57,7),(.74,5),(.93,6)],[(.11,0),(.28,8),(.52,3),(.84,4)]],
 [[(.13,0),(.29,1),(.5,5),(.81,6)],[(.13,0),(.31,1),(.46,2),(.83,3)],[(.13,0),(.28,7),(.43,4),(.60,5),(.85,3)]],
 [[(.09,0),(.18,1),(.38,2),(.56,7),(.83,5)],[(.09,0),(.19,1),(.36,2),(.51,3),(.65,4),(.85,5)],[(.09,0),(.18,1),(.43,8),(.65,6),(.86,7)]],
 [[(.12,0),(.3,1),(.49,3),(.65,4),(.81,10),(.96,6)],[(.12,0),(.29,1),(.4,2),(.51,3),(.62,4),(.74,5),(.86,6),(.98,7)],[(.12,0),(.29,1),(.52,3),(.73,9),(.9,8)]],
 [[(0.10,0),(0.38,1),(0.54,4),(0.60,6),(0.75,7)],[(0.10,0),(0.38,1),(0.50,3),(0.59,5),(0.72,7)],[(0.10,0),(0.38,2),(0.54,8),(0.62,9),(0.75,7)]],
 [[(0.12,0),(0.30,1),(0.61,2),(0.75,4),(0.85,5)],[(0.12,0),(0.30,1),(0.65,2),(0.85,6),(0.95,7)],[(0.12,0),(0.30,1),(0.61,2),(0.70,3),(0.75,4)]],
 [[(0.10,0),(0.21,1),(0.37,2),(0.51,3),(0.71,7)],[(0.10,0),(0.37,2),(0.53,4),(0.70,6),(0.80,8)],[(0.10,0),(0.21,1),(0.37,2),(0.63,5),(0.78,8)]]
]
slugs=['gts','turbo','r32','gt500','lfa','ff','svj','m5','gt3rs']
previews=[(29.65,6.8),(6.45,6.6),(12.55,9.25),(18.68,8.02),(3.49,7.54),(14.1,8.55),(153.80,7.60),(37.20,8.60),(53.40,7.60)]
redline=[375,360,400,6250/15,750,412.5,425.0,687.5,450.0]
blips={0:(.23,1.51),1:(.43,1.95),2:(4.66,4.44),3:(.61,2.45),4:(.95,1.64)}
# R32 and Turbo S use free-rev throttle returns as shift cues.
upshifts=[
 [(40.41,.27),(42.43,.26),(43.97,.26)],
 [(7.59,.34),(9.97,.34),(12.76,.34)],
 [(16.90,.21),(17.54,.21),(18.31,.23)],
 [(36.09,.32),(37.30,.28),(38.25,.26)],
 [(22.43,.34),(24.44,.34),(22.51,.31)],
 [(16.58,.34),(19.69,.32),(26.91,.31)],
 [(136.35,.28),(147.15,.26),(157.00,.28)],
 [(33.05,.28),(35.55,.28),(42.30,.30)],
 [(57.20,.26),(65.15,.26),(72.75,.26)]]
downshifts=[
 [(30.24,.26),(31.77,.28),(33.42,.25)],
 [(7.05,.24),(9.22,.25),(11.95,.26)],
 [(16.82,.25),(17.48,.27),(18.26,.28)],
 [(19.42,.29),(22.22,.31),(26.70,.3)],
 [(1.23,.29),(4.55,.30),(9.14,.32)],
 [(42.44,.32),(48.52,.32),(54.02,.28)],
 [(138.30,.30),(148.45,.30),(159.25,.30)],
 [(49.55,.32),(52.60,.32),(55.90,.32)],
 [(98.15,.26),(103.90,.28),(111.90,.28)]]
# Continuous rising and falling orders. Values are measured in Hz at
# equal time intervals and preserve the changing timbre of the source.
runs=[
 [(53.60,.15,[105,117,130,146,163,178,192,194,221,244,276,288,321,340,356]),
  (42.80,.15,[258,278,288,297,307,319,327,335]),
  (44.30,.15,[242,252,257,263,267,272,276,280,285,291,294,298,304,307,312,314,319,323,325,330])],
 [], # Turbo S has only isolated blips, with no reliable loaded run.
 [(18.24,.08,[282,305,333,362,394]),
  (18.70,.15,[373,350,326,301,281,263,248,230,214,198,182,169,155,145,136])],
 [(35.00,.15,[122,120,136,149,157,170,187,201,232]),
  (37.40,.15,[295,300,320,330,342,364,381,408,423])],
 [(21.80,.1,[293,315,350,382,414,439,469]),
  (23.25,.15,[332,355,370,382,401,414,435,448,465])],
 [(1.45,.30,[133,141,149,158,167,176,188,195,201]),
  (7.45,.60,[280,293,305,317,327,338,348,359,369,378,387,395,403,411]),
  (34.85,.4,[386,379,374,368,363,357,351])],
 [(154.30,0.30,[158,172,185,204,226,248,268,278]),
  (145.60,0.25,[207,232,260,290,320,342])],
 [(37.40,0.40,[538,554,572,588,604,618,632,646,660,672,683]),
  (46.20,0.40,[557,540,524,508,494,480,468])],
 [(53.60,0.35,[182,205,232,262,294,326,358,388,415,430]),
  (79.40,0.40,[296,293,290,287,282,275,267,256])]
]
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
    if i>=4:trace=track(y,rate,trace)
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
    # The Turbo S free revs include a loud broadband air release. Keep
    # the full sound in the original and shift takes, tame it in loops
    # so the pressure release does not repeat throughout acceleration.
    if i==1 and t>=7:
        # Retain recorded harmonics of the tracked exhaust order while
        # attenuating broadband noise between them. No generated tones.
        bins=np.fft.rfftfreq(len(y),1/rate)
        order=anchor*redline[i]
        distance=np.abs(bins-np.rint(bins/order)*order)
        mask=np.exp(-.5*(distance/(10+bins*.008))**2)
        y=np.fft.irfft(np.fft.rfft(y)*(.42+.58*mask)/(1+(bins/1120)**1.35),n=len(y))
    if i==3 and t>=37:
        # The last pull carries strong moving resonances on either side of
        # firing order. Reduce those bands while retaining the recorded
        # fundamental, half-order rumble and high exhaust rasp.
        freq=np.fft.rfftfreq(len(y),1/rate)/(anchor*redline[i])
        sidebands=np.exp(-.5*((freq-.79)/.065)**2)+np.exp(-.5*((freq-1.29)/.103)**2)
        y=np.fft.irfft(np.fft.rfft(y)*(1-.64*sidebands),n=len(y))
    if i==6:
        # Smooth broad spectral envelopes on the SVJ V12 high-RPM loops.
        pass
    if i>=4 or (i==3 and t>=34) or (i==1 and t>=7) or (i==2 and t>=16) or (i==0 and t>=39):
        # Avoid replaying a short brightness sweep on every lap. Smooth
        # broad spectral envelopes offline while preserving recorded phase.
        _,_,spec=stft(y,nperseg=2048,noverlap=1792)
        power=uniform_filter1d(abs(spec)**2,9,axis=0)
        power=uniform_filter1d(power,7,axis=1)
        floor=power.max()*1e-6
        ratio=(power.mean(axis=1,keepdims=True)+floor)/(power+floor)
        spec*=np.clip(ratio**.36,.42,2.3)
        y=istft(spec,nperseg=2048,noverlap=1792)[1][:len(y)]
    # Keep the recorded second order audible above the GTS fundamental.
    # Follow the take's anchor so the band moves with the playback rate.
    if i==0 and anchor>.38:
        hz=np.fft.rfftfreq(len(y),1/rate)
        order=hz/(anchor*redline[i])
        secondary=np.exp(-.5*((order-2)/.32)**2)
        edge=np.clip((hz-2300)/1800,0,1)
        y=np.fft.irfft(np.fft.rfft(y)*(1+.91*secondary+1.25*edge),n=len(y))
    # Band-limit for the worklet's maximum upward playback rate.
    y=sosfiltfilt(butter(5,8700,fs=rate,output='sos'),y)
    env=np.sqrt(np.maximum(1e-9,uniform_filter1d(y*y,min(4900,len(y)//4))))
    y/=np.maximum(env,env.mean()*.55)**.88
    if i==1 and t>=7:
        short=np.sqrt(np.maximum(1e-9,uniform_filter1d(y*y,1600)))
        y/=np.maximum(short,short.mean()*.65)**.65
    loop=normalize(y)
    pad=1800
    start,_=append(np.r_[loop[-pad:],loop,loop[:pad]])
    return [anchor,start+pad/rate,len(loop)/rate,*joins(loop),anchor]
assert len(sys.argv)==18
packs_dir=Path('packs')
packs_dir.mkdir(exist_ok=True)
cars=[]
src_paths=sys.argv[1:7]+sys.argv[14:18]
# Map car index -> source argv index (1-based) for startup/rev helpers:
# 0:gts(1), 1:turbo(2), 2:r32(3), 3:gt500(4), 4:lfa(5), 5:ff(6), 6:svj(14), 7:m5(16), 8:gt3rs(17)
car_argv=[1,2,3,4,5,6,14,16,17]
for i,(preview,windows) in enumerate(zip(previews,takes)):
    parts=[]
    path=sys.argv[car_argv[i]]
    x=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',path,'-ac','1','-ar',str(rate),'-af','highpass=f=28','-f','f32le','-']),'<f')
    if i==4:
        launch=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',sys.argv[7],'-ac','1','-ar',str(rate),'-af','highpass=f=28','-f','f32le','-']),'<f')
        x=np.r_[x,np.zeros(20*rate-len(x),dtype='<f'),launch]
    raw=normalize(clip(*preview))
    raw[:960]*=np.linspace(0,1,960)
    raw[-4800:]*=np.linspace(1,0,4800)
    start,duration=append(raw)
    car=dict(slug=slugs[i],file=f'packs/{slugs[i]}.mp3',preview=[start,duration],layers=[layer(*w) for w in windows])
    car['lanes']=lanes[i]
    car['runs']=[]
    for t,step,hz in runs[i]:
        # One continuous cut with fixed gain. No pitch flattening or
        # looping here. The worklet follows the pitch trace in real time.
        sweep=clip(t,step*(len(hz)-1))
        if i in (2,4):
            # Reduce the Goodwood pass-by level change before the loop handoff.
            envelope=np.sqrt(np.maximum(1e-9,uniform_filter1d(sweep**2,3000)))
            sweep*=np.clip((np.mean(envelope)/envelope)**.84,.45,2.2)
        pos=append(normalize(sweep))
        car['runs'].append([pos,[f/redline[i] for f in hz]])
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
    if i==5:
        car['rev']=append(normalize(clip(53.78,1.15)))
    if i==6:
        sv_raw=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-ss','19.75','-t','1.25','-i',sys.argv[15],'-ac','1','-ar',str(rate),'-af','highpass=f=28','-f','f32le','-']),'<f').astype(float)
        sv_raw-=sv_raw.mean()
        car['rev']=append(normalize(sv_raw))
    if i==7:
        car['rev']=append(normalize(clip(10.30,1.85)))
    if i==8:
        car['rev']=append(normalize(clip(97.95,1.25)))
    def excerpts(windows,fade=.024):
        res=[]
        for t,d in windows:
            y=normalize(clip(t,d))
            # Preserve the original pulse sequence and relative amplitudes.
            n=round(fade*rate)
            y[:n]*=np.sin(np.linspace(0,np.pi/2,n))**2
            y[-3*n:]*=np.cos(np.linspace(0,np.pi/2,3*n))**2
            res.append(append(y))
        return res
    car['up']=excerpts(upshifts[i])
    car['down']=excerpts(downshifts[i])
    # Extract the rough, non-tonal part of each car's actual release.
    # Attenuate sustained notes that would otherwise replay at a second RPM.
    releases=[
        [(30.74,.50),(32.30,.49),(33.93,.55)],
        [(7.52,.38),(9.84,.43),(12.63,.43)],
        [(17.79,.32),(18.57,.41),(19.00,.36)],
        [(20.19,.61),(22.77,.68),(27.33,.64)],
        [(22.47,.35),(24.46,.38),(10.07,.38)],
        [(16.62,.35),(19.75,.33),(26.96,.36)],
        [(138.60,.45),(148.55,.45),(159.40,.45)],
        [(45.80,.55),(49.90,.45),(56.20,.50)],
        [(79.20,.50),(98.50,.45),(104.25,.45)]
    ][i]
    def texture(t,d):
        y=clip(t,d).astype(float)
        y=sosfiltfilt(butter(2,[105,5300],fs=rate,btype='bandpass',output='sos'),y)
        _,_,z=stft(y,nperseg=1024,noverlap=896)
        bins=abs(z)
        transient=median_filter(bins,size=(9,1))
        tone=median_filter(bins,size=(1,21))
        z*=transient**2/(transient**2+tone**2+1e-12)
        y=istft(z,nperseg=1024,noverlap=896)[1][:len(y)]
        edge=min(int(.016*rate),len(y)//5)
        y[:edge]*=np.sin(np.linspace(0,np.pi/2,edge))**2
        y[-3*edge:]*=np.cos(np.linspace(0,np.pi/2,3*edge))**2
        return append(y*min(.78/np.max(abs(y)),.145/np.std(y)))
    car['hits']=[texture(t,d) for t,d in releases]
    car['pull']=[texture(t+.045,.098) for t,d in releases]
    # Build startup inside each car's own pack before encoding.
    def ignition_car(source, t, d, flare):
        raw_s=subprocess.check_output(['ffmpeg','-loglevel','error','-ss',str(t),'-t',str(d),
            '-i',sys.argv[source],'-ac','1','-ar',str(rate),'-af','highpass=f=36','-f','f32le','-'])
        y=np.frombuffer(raw_s,'<f').astype(float)
        assert abs(len(y)/rate-d)<.01 and np.std(y)>.001
        y*=min(.91/np.max(abs(y)),.20/np.std(y))
        if source in (2,3):
            y*=np.interp(np.arange(len(y))/rate,[0,flare-.27,flare-.08],[.37,.56,1])
        y[:441]*=np.sin(np.linspace(0,np.pi/2,441))**2
        return [*append(y),flare]
    def continuous_car(source, t, duration, flare, settle, anchor, filters):
        raw_s=subprocess.check_output(['ffmpeg','-loglevel','error','-ss',str(t),'-t',str(duration),
            '-i',sys.argv[source],'-ac','1','-ar',str(rate),'-af',filters,'-f','f32le','-'])
        y=np.frombuffer(raw_s,'<f').astype(float)
        assert abs(len(y)/rate-duration)<.01
        if source==12:
            end=round(2.36*rate)
            n=round(.18*rate)
            a=y[end-n:end]
            b=y[round(13.1*rate):]
            search=b[:n+round(.42*rate)]
            energy=np.r_[0,np.cumsum(search**2)]
            rho=correlate(search,a,mode='valid',method='fft')/np.sqrt(
                (energy[n:]-energy[:-n])*np.dot(a,a)+1e-12)
            j=int(rho.argmax())
            w=np.sin(np.linspace(0,np.pi/2,n))**2
            mix=(a*(1-w)+b[j:j+n]*w)/np.sqrt(1-2*(1-rho[j])*w*(1-w))
            y=np.r_[y[:end-n],mix,b[j+n:]][:round(4.55*rate)]
            tail=y[end-n:]
            freq,_,spec=stft(tail,fs=rate,nperseg=2048,noverlap=1792)
            rms=np.sqrt(uniform_filter1d(abs(spec)**2,11,axis=1)+1e-12)
            cap=1.48*np.median(rms,axis=1,keepdims=True)
            amount=np.clip((freq[:,None]-280)/380,0,1)
            spec*=1-amount*np.clip(1-cap/rms,0,.88)
            clean=istft(spec,fs=rate,nperseg=2048,noverlap=1792)[1][:len(tail)]
            tail[:n]+=w*(clean[:n]-tail[:n])
            tail[n:]=clean[n:]
        k=round(settle*rate)
        y*=.20/np.std(y[k:])
        env=np.sqrt(np.maximum(1e-9,uniform_filter1d(y*y,rate//4)))
        y/=np.maximum(1,env/.29)**.78
        y=normalize(y)
        y[:441]*=np.sin(np.linspace(0,np.pi/2,441))**2
        st,ln=append(y)
        loop=y[k:]
        car['layers'][0]=[anchor,st+settle,ln-settle,*joins(loop),anchor]
        car['continuousIdle']=True
        return [st,settle+.24,flare]
    if i==0:
        car['startup']=continuous_car(12,6.55,16.85,.96,2.48,830/7500,'highpass=f=38,equalizer=f=76:t=q:w=1.2:g=-4,treble=g=4:f=900')
    elif i==1:
        car['startup']=ignition_car(2,.86,2.35,.82)
    elif i==2:
        car['startup']=ignition_car(3,2.22,2.15,.71)
    elif i==3:
        car['startup']=ignition_car(4,6.02,2.47,.92)
    elif i==4:
        car['startup']=continuous_car(13,238.78,6.8,.58,2.42,900/9000,'highpass=f=42,equalizer=f=270:t=q:w=2:g=-3')
    elif i==5:
        car['startup']=ignition_car(10,.64,1.51,.18)
    elif i==6:
        car['startup']=continuous_car(15,2.68,7.80,.42,2.30,850/8500,'highpass=f=36')
    elif i==7:
        car['startup']=ignition_car(13,238.78,2.42,.58)
    elif i==8:
        car['startup']=ignition_car(12,6.55,2.48,.96)
    out_mp3=packs_dir/f'{slugs[i]}.mp3'
    subprocess.run(['ffmpeg','-y','-loglevel','error','-f','f32le','-ac','1','-ar',str(rate),'-i','-','-b:a','160k',str(out_mp3)],input=np.concatenate(parts).astype('<f').tobytes(),check=True)
    cars.append(car)
# Shared clips (shiftPops, raceCuts, customStart) -> packs/shared.mp3
parts=[]
x=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',sys.argv[8],
    '-ac','1','-ar',str(rate),'-af','highpass=f=88,lowpass=f=6800','-f','f32le','-']),'<f')
shift_pops=[]
for t,d in [(17.405,.47),(19.74,.46),(22.34,.43),(24.785,.405),(26.95,.47)]:
    y=clip(t,d)
    y[:441]*=np.linspace(0,1,441)
    y[-3500:]*=np.cos(np.linspace(0,np.pi/2,3500))**2
    shift_pops.append(append(y*(.9/np.max(abs(y)))))
for car in cars:car['shiftPops']=shift_pops
x=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',sys.argv[9],
    '-ac','1','-ar',str(rate),'-af','highpass=f=65,lowpass=f=9600','-f','f32le','-']),'<f')
flashes=[]
for t,d in [(21.269,.132),(22.719,.144),(24.34,.135),(26.26,.151),(28.409,.126)]:
    y=clip(t,d)
    y[:176]*=np.sin(np.linspace(0,np.pi/2,176))**2
    y[-2500:]*=np.cos(np.linspace(0,np.pi/2,2500))**2
    flashes.append(append(y*(.94/np.max(abs(y)))))
for car in cars:car['raceCuts']=flashes
def ignition_shared(source, t, d, flare):
    raw_s=subprocess.check_output(['ffmpeg','-loglevel','error','-ss',str(t),'-t',str(d),
        '-i',sys.argv[source],'-ac','1','-ar',str(rate),'-af','highpass=f=36','-f','f32le','-'])
    y=np.frombuffer(raw_s,'<f').astype(float)
    assert abs(len(y)/rate-d)<.01 and np.std(y)>.001
    y*=min(.91/np.max(abs(y)),.20/np.std(y))
    y[:441]*=np.sin(np.linspace(0,np.pi/2,441))**2
    return [*append(y),flare]

gallardo=ignition_shared(11,2.91,1.72,.25)
subprocess.run(['ffmpeg','-y','-loglevel','error','-f','f32le','-ac','1','-ar',str(rate),'-i','-','-b:a','160k',str(packs_dir/'shared.mp3')],input=np.concatenate(parts).astype('<f').tobytes(),check=True)
Path('sounds.js').write_text('// Edited audio excerpts. See SOUND.md for CC BY and BY-SA 3.0 recording credits.\nconst audioBank='+json.dumps(dict(shared=dict(file='packs/shared.mp3',shiftPops=shift_pops,raceCuts=flashes,customStart=gallardo),cars=cars,customStart=gallardo))+'\nif(typeof module!=="undefined")module.exports=audioBank\n')
