"""Build the recorded layer. Pass the nine paths in measure.py order. See SOUND.md for credits."""
from measure import observations
import numpy as np,sys,subprocess,base64,json,pathlib
def pcm(x):
    return base64.b64encode((np.clip(x,-1,1)*32767).astype('<i2')).decode()
bank=[]
for i,path in enumerate(sys.argv[1:]):
    x=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',path,'-ac','1','-ar','16000','-af','highpass=f=42,lowpass=f=6300','-f','f32le','-']),'<f')
    if i==2:
        hits=[]
        for t in (87.29,87.64,87.80,5.94):
            a=int((t-.009)*16000)
            y=x[a:a+2400].copy()
            y[:90]*=np.linspace(0,1,90)
            y*=np.exp(-np.arange(len(y))/840)*np.linspace(1,0,len(y))
            hits.append(pcm(y/max(abs(y))))
    pair=[]
    for t,hz in sorted([observations[i][0],observations[i][-1]],key=lambda p:p[1]):
        a=int(t*16000)
        y=x[a:a+6500].copy()
        n=max(range(4600,5400),key=lambda k:np.dot(y[:960],y[k:k+960])/(np.linalg.norm(y[k:k+960])+1e-8))
        w=np.linspace(0,1,960)
        y[:960]=y[:960]*w+y[n:n+960]*(1-w)
        y=y[:n]-y[:n].mean()
        pair.append([hz,pcm(np.tanh(.34*y/(np.std(y)+1e-7)))])
    bank.append(pair)
assert len(bank)==9
p=pathlib.Path('motor.js')
p.write_text('// Adapted recordings and licenses in SOUND.md (LFA CC BY-SA 4.0, others CC BY 3.0)\nconst recorded='+json.dumps(bank)+'\nconst transients='+json.dumps(hits)+'\n'+p.read_text().split('// Per-profile')[-1].join(['// Per-profile','']))
