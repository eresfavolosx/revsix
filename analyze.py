"""Compare unadjusted stereo renders. Each tone tuple contains median peak
Hz, its standard deviation in Hz, and RMS variation in dB. The repeat tuple
contains peak band-envelope correlation and the best lag in seconds.
"""
from pathlib import Path
import numpy as np, subprocess, json
import sys
def read(f,*args):
 return np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error',*args,'-i',str(f),'-ac','1','-ar','12000','-f','f32le','-']),'<f')
def tone(y):
 w=np.lib.stride_tricks.sliding_window_view(y,2400)[::300]
 s=abs(np.fft.rfft(w*np.hanning(2400),12000))[:,35:751]
 hz=s.argmax(axis=1)+35
 return round(float(np.median(hz)),1),round(float(hz.std()),2),round(float((20*np.log10(w.std(axis=1)+1e-9)).std()),2)
def loop(y):
 # Power envelope in 6 frequency bands. Pearson similarity to time-shifted
 # self. A high score suggests repeated timbre or amplitude modulation.
 w=np.lib.stride_tricks.sliding_window_view(y,600)[::120]
 s=abs(np.fft.rfft(w*np.hanning(600)))**2
 x=10*np.log10(1e-10+np.stack([s[:,a:b].sum(axis=1) for a,b in [(2,6),(6,12),(12,24),(24,48),(48,96),(96,180)]],axis=1))
 x-=x.mean(0)
 return max((round(float(np.corrcoef(x[:-i].ravel(),x[i:].ravel())[0,1]),2),i/100) for i in range(25,151))
out={}
for name in ['gts','turbo','r32','gt500','lfa','ff']:
 out[name]={}
 for v,folder in zip(['before','exhaust'],sys.argv[1:],strict=True):
  f=Path(folder,name+'.wav')
  if v=="before" and not f.exists() and name in ("lfa","ff"):continue
  y=read(f)
  # Reference, idle, steady cruise, redline. Raw levels before matching.
  raw=subprocess.run(['ffmpeg','-hide_banner','-i',str(f),'-af','loudnorm=print_format=json','-f','null','-'],stderr=subprocess.PIPE).stderr.decode()
  a=json.loads(raw[raw.rfind('{'):raw.rfind('}')+1])
  result=dict(lufs=float(a['input_i']),truePeak=float(a['input_tp']),idle=tone(y[12000:24000]),cruise=tone(y[11*12000:14*12000]),redline=tone(y[round(22.25*12000):23*12000]),repeat=loop(y[11*12000:14*12000]))
  out[name][v]=result
print(json.dumps(out,indent=2))
