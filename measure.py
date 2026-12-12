"""Regenerate the engine-order gains in motor.js. Requires NumPy and FFmpeg.
Supply nine audio files in profile order as documented in SOUND.md.
"""
from pathlib import Path
import sys,subprocess,json
import numpy as np
# Time in seconds, estimated firing frequency in Hz, from peaks in 200 ms windows.
observations=[
 [(357.6,125),(439.2,225),(371.6,331)],
 [(3,49),(4.4,165),(9.6,237)],
 [(123.1,174),(117.4,321),(118.9,374)],
 [(0.5,105),(1.4,131)],
 [(18,91),(54.6,220),(272.8,421)],
 [(17,58),(259.9,146),(115.2,236)],
 [(7,147),(16.1,147),(32.8,330)],
 [(57.4,128),(167.1,218),(172.9,368)],
 [(2.9,315),(16.1,320),(12.1,289)]
]
def measure(file,windows,order):
    samples=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',file,'-ac','1','-ar','12000','-f','f32le','-']),'<f')
    def profile(t,hz):
        start=round(t*12000)
        spectrum=abs(np.fft.rfft(np.hanning(2400)*samples[start:start+2400],12000))
        out=[]
        for i in range(1,order*5+1):
            f=round(hz*i/order)
            width=max(4,round(f*.016))
            peak=np.max(spectrum[max(1,f-width):f+width+1])
            floor=np.median(spectrum[max(1,f-45):f+46])
            out.append(max(0,peak-floor)**.79)
        return np.array(out)/np.linalg.norm(out)
    return [np.round(profile(*w),4).tolist() for w in (windows[0],windows[-1])]
if __name__=='__main__':
    assert len(sys.argv)==10,'Pass 9 paths in profile order'
    gains=[measure(f,w,order) for f,w,order in zip(sys.argv[1:],observations,[6,6,6,6,6,4,6,8,10])]
    p=Path(__file__).parent/'motor.js'
    src=p.read_text()
    a,b=src.index('// BEGIN GAINS'),src.index('// END GAINS')
    p.write_text(src[:a]+'// BEGIN GAINS\nconst gains=[\n'+',\n'.join(json.dumps(row) for row in gains)+'\n]\n'+src[b:])
