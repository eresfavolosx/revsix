"""Fit the engine order of an isolated sweep from sparse frequency guides."""
import numpy as np

def track(audio, rate, guide, step=.04):
    """Return equally spaced Hz samples, assuming a four-stroke firing order.

    Guide points describe the audible order (possibly a harmonic). A local
    spectral likelihood and a smooth path penalty limit octave mistakes.
    """
    if len(guide)<2 or min(guide)<=0 or step<=0 or len(audio)<.1*rate:
        raise ValueError('Supply a longer cut and positive frequency guides')
    count=round(len(audio)/rate/step)+1
    centers=np.linspace(0,len(audio)-1,count).astype(int)
    prior=np.interp(centers,np.linspace(0,len(audio)-1,len(guide)),guide)
    offsets=np.arange(-36,37)
    width=round(rate*.055)
    window=np.hanning(2*width)
    padded=np.pad(audio,width)
    nfft=2**int(np.ceil(np.log2(rate/2)))
    bins=np.fft.rfftfreq(nfft,1/rate)
    scores=np.zeros(len(offsets))
    cost=.028*(offsets[:,None]-offsets)**2
    path=[]
    for center,hz in zip(centers,prior):
        spectrum=np.abs(np.fft.rfft(padded[center:center+2*width]*window,nfft))
        f=hz+offsets
        weight=np.interp(f,bins,spectrum)+.38*np.interp(2*f,bins,spectrum)
        transitions=scores[:,None]-cost
        path.append(transitions.argmax(axis=0))
        scores=transitions.max(axis=0)+np.log(weight/(spectrum.max()+1e-9)+.025)
        scores-=(offsets/min(24,hz*.09))**2
        scores[f<=0]=-np.inf
    k=scores.argmax()
    result=[]
    for hz,previous in zip(prior[::-1],path[::-1]):
        result.append(round(float(hz+offsets[k]),2))
        k=previous[k]
    return result[::-1]

if __name__=='__main__':
    import argparse,subprocess,json
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('file')
    p.add_argument('start',type=float)
    p.add_argument('duration',type=float)
    p.add_argument('cylinders',type=int,choices=range(1,25))
    p.add_argument('guide',type=float,nargs='+',help='estimated firing Hz, equally spaced')
    args=p.parse_args()
    data=subprocess.check_output(['ffmpeg','-loglevel','error','-ss',str(args.start),'-t',str(args.duration),'-i',args.file,'-ar','44100','-ac','1','-f','f32le','-'])
    x=np.frombuffer(data,'<f')
    hz=track(x,44100,args.guide)
    print(json.dumps(dict(step=len(x)/44100/(len(hz)-1),hz=hz,rpm=[round(f*120/args.cylinders) for f in hz])))
