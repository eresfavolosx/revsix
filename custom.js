// Offline, guided order tracking for a four-stroke engine in a single gear.
// Estimate small deviations from an RPM ramp using two harmonic bands.
// This is deliberately constrained to avoid jumping to another engine order.
function validateVoiceParams(cylinders, low, high, idle, limit){
  if(!(idle>=500&&idle<=1800&&low>=idle&&high-low>=800&&high<=limit&&limit<=12000))
    return 'Start at or above idle and end at least 800 RPM higher, within redline.'
  if(![3,4,5,6,8,10,12].includes(cylinders))
    return 'Select a cylinder count.'
  return ''
}
function buildVoice(rate, clips, cylinders, low, high, idle, limit){
  const paramError=validateVoiceParams(cylinders, low, high, idle, limit)
  if(paramError)throw Error(paramError)
  const chunks=[],layers=[],runs=[]
  let size=0
  function pack(x){
    const pos=[size/rate,x.length/rate]
    size+=x.length
    chunks.push(x)
    return pos
  }
  function clean(x,min){
    if(x.length<min*rate||x.length>rate*20)throw Error('Use 2–20 seconds per sweep and 1–20 seconds for idle.')
    let last=0,dc=0,peak=0,power=0
    const y=x.map(v=>{
      dc=.997*dc+v-last
      last=v
      peak=Math.max(peak,Math.abs(dc))
      power+=dc*dc
      return dc
    })
    const rms=Math.sqrt(power/x.length)
    if(!(rms>.0002&&Number.isFinite(peak)))throw Error('The recording is silent or too quiet.')
    const gain=Math.min(.85/peak,.18/rms)
    return y.map(v=>v*gain)
  }
  function loop(x,rpm){
    // Smooth the level before correlating candidate crossfade paths.
    const energy=new Float64Array(x.length+1)
    for(let i=0;i<x.length;i++)energy[i+1]=energy[i]+x[i]*x[i]
    const radius=Math.round(rate*.05)
    const y=x.map((v,i)=>{
      const a=Math.max(0,i-radius),b=Math.min(x.length,i+radius)
      const rms=Math.sqrt((energy[b]-energy[a])/(b-a))
      return v*Math.min(5,.19/(rms+.001))
    })
    if(energy[x.length]/x.length<1e-6)throw Error('Remove long pauses or quiet sections from the clip.')
    const n=Math.min(Math.floor(y.length/5),Math.round(rate*.09))
    const choices=[]
    for(let j=0;j<y.length/4;j+=3){
      let dot=0,p=0,q=0
      for(let k=0;k<n;k+=5){
        const a=y[j+k],b=y[y.length-n+k]
        dot+=a*b;p+=a*a;q+=b*b
      }
      choices.push([j/rate,Math.max(0,Math.min(1,dot/Math.sqrt(p*q+1e-14)))])
    }
    choices.sort((a,b)=>b[1]-a[1])
    const paths=[]
    for(const c of choices){
      if(paths.every(p=>Math.abs(c[0]-p[0])>.008))paths.push(c)
      if(paths.length===5)break
    }
    const f=rpm/limit
    return [f,layers.push([f,...pack(y),n/rate,paths,f])-1]
  }
  function sweep(x,reverse){
    const steps=Math.ceil(x.length/rate*20)
    const trace=[]
    let offset=0
    for(let i=0;i<=steps;i++){
      const u=reverse?1-i/steps:i/steps
      const hz=(low+(high-low)*u)*cylinders/120
      const center=Math.round(i*x.length/steps)
      const radius=Math.round(rate*.055)
      let best=-Infinity,delta=0
      for(let j=-10;j<=10;j++){
        const d=j*.012,f=hz*(1+d)
        let a=0,b=0,c=0,e=0
        for(let k=-radius;k<radius;k+=8){
          const v=(x[center+k]||0)*(1-(k/radius)**2)
          const phase=2*Math.PI*k*f/rate
          const s=Math.sin(phase),t=Math.cos(phase)
          a+=s*v;b+=t*v;c+=2*s*t*v;e+=(t*t-s*s)*v
        }
        const score=(a*a+b*b+.42*(c*c+e*e))/(1+80*d*d+160*(offset-d)**2)
        if(score>best){best=score;delta=d}
      }
      offset=.45*offset+.55*delta
      trace.push(hz*(1+offset)*120/cylinders)
    }
    // Follow an uninterrupted recording while the virtual RPM stays close.
    // Keep the phase-normalized layers for held notes and changes of pace.
    runs.push([reverse?pack(x):preview,trace.map(rpm=>rpm/limit)])
    // Integrate measured shaft speed, then resample on a uniform angle grid.
    const phase=new Float64Array(x.length)
    for(let i=1;i<x.length;i++){
      const t=i*steps/x.length,k=Math.floor(t)
      phase[i]=phase[i-1]+trace[k]+(t-k)*(trace[k+1]-trace[k])
    }
    const lane=[]
    for(let i=0;i<6;i++){
      const width=Math.round(Math.min(rate*1.1,x.length*.29))
      const a=Math.round((x.length-width)*(reverse?5-i:i)/5),b=a+width-1
      const rpm=(phase[b]-phase[a])/(width-1)
      const y=new Float32Array(width)
      let pos=a
      for(let k=0;k<width;k++){
        const target=phase[a]+k*rpm
        while(pos<b-1&&phase[pos+1]<target)pos++
        const t=(target-phase[pos])/(phase[pos+1]-phase[pos])
        y[k]=x[pos]+t*(x[pos+1]-x[pos])
      }
      if(!lane.length||rpm/limit>lane.at(-1)[0]+.01)lane.push(loop(y,rpm))
    }
    if(lane.length<2)throw Error('Choose a sweep with a wider RPM range.')
    return lane
  }
  const pull=clean(clips.pull,2)
  const preview=pack(pull)
  const base=clips.idle?loop(clean(clips.idle,1).subarray(0,rate*2),idle):null
  const power=sweep(pull,false)
  const coast=clips.coast?sweep(clean(clips.coast,2),true):power
  for(const lane of new Set([power,coast]))if(base&&base[0]<lane[0][0])lane.unshift(base)
  const pcm=new Float32Array(size)
  let p=0
  for(const chunk of chunks){pcm.set(chunk,p);p+=chunk.length}
  return {pcm,preview,layers,lanes:[power,power,coast],runs,up:[],down:[],hits:[],pull:[]}
}
if(typeof module!=='undefined')module.exports=buildVoice
