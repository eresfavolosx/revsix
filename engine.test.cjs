const test=require('node:test')
const assert=require('node:assert/strict')
const {Drive,profiles,SpeedSensor}=require('./drive.js')
const EngineSynth=require('./motor.js')
const bank=require('./sounds.js')
function decodeFile(relPath,rate=48000){
 const cp=require('node:child_process'),path=require('node:path')
 const wav=cp.execFileSync('ffmpeg',['-loglevel','error','-i',path.join(__dirname,relPath),'-ar',String(rate),'-f','f32le','-'],{maxBuffer:48000000})
 return new Float32Array(wav.buffer,wav.byteOffset,wav.length/4)
}
const pcm=decodeFile(bank.shared.file)
for(const c of bank.cars)c.pcm=decodeFile(c.file)
test('every car has a recorded preview and three or more distinct layers',()=>{
 assert.equal(bank.cars.length,profiles.length)
 for(const c of bank.cars){
   const src=c.pcm||pcm
   assert.ok(c.layers.length>=3 && c.preview[1]>4)
   for(const [t,d] of [c.preview,...c.layers.map(l=>l.slice(1))]){
     const clip=src.subarray(Math.round(t*48000),Math.round((t+d)*48000))
     assert.ok(clip.length>10000 && clip.some(x=>Math.abs(x)>.05))
   }
 }
})
for(const [id,profile] of profiles.entries()){
 test(profile.name+' idle, rev, shift, coast, stop and cabin stereo rendering',()=>{
  let sim=new Drive(id), motor=new EngineSynth(48000)
  motor.set({pcm,cars:bank.cars,limits:profiles.map(c=>c.limit)})
  let l=new Float32Array(800),r=new Float32Array(800), power=0,difference=0
  function run(frames,gas=false,brake=false,rev=false){
   for(let i=0;i<frames;i++){
    motor.set([...sim.step(1/60,gas,brake,rev),true])
    motor.fill(l,r)
    assert.ok(sim.rpm<=profile.limit)
    for(let j=0;j<l.length;j++){
     assert.ok(Math.abs(l[j])<1 && Math.abs(r[j])<1)
     power+=l[j]**2
     difference+=Math.abs(l[j]-r[j])
    }
   }
  }
  run(90)
  assert.ok(Math.abs(sim.rpm-profile.idle)<25)
  run(75,false,false,true)
  assert.ok(sim.rpm>profile.limit*.94 && sim.speed===0)
  run(600,true)
  assert.ok(sim.gear>=Math.min(3,profile.gears.length-1))
  const prev=sim.speed
  run(40)
  assert.ok(sim.speed<prev && sim.pop>0)
  run(480,false,true)
  assert.equal(sim.speed,0)
  assert.ok(power>500 && difference>500)
 })
}
test('GPS accuracy, stale readings, jitter, fallback and velocity',()=>{
 const gps=new SpeedSensor()
 const point=(timestamp,speed,latitude=0,accuracy=4)=>({timestamp,coords:{speed,latitude,longitude:0,accuracy}})
 assert.equal(gps.read(12000),null)
 assert.equal(gps.accept(point(13000,22,1,120)),false)
 assert.equal(gps.accept(point(14000,20)),true)
 assert.equal(gps.read(14001),72)
 assert.equal(gps.read(20000),null)
 assert.equal(gps.accept(point(21000,0.2)),true)
 assert.equal(gps.read(21001),0)
 assert.equal(gps.accept(point(22000,null,.0001)),true)
 assert.ok(Math.abs(gps.read(22001)-40)<1)
})
test('manual holds gear at redline, refuses over-rev and out-of-range shifts',()=>{
  const d=new Drive(3)
  d.manual=true
  assert.equal(d.shiftBy(-1),false)
  for(let i=0;i<320;i++) d.step(1/60,true,false,false)
  assert.equal(d.gear,0)
  assert.equal(d.speed,81)
  assert.equal(d.shiftBy(1),true)
  for(let i=0;i<90;i++) d.step(1/60,true,false,false)
  assert.equal(d.shiftBy(-1),false)
  assert.equal(d.gear,1)
  d.speed=45
  assert.equal(d.shiftBy(-1),true)
})
test('crackle off silences the burst, sport and race respond to lift and shift',()=>{
 for(const level of [0,1,2]){
  const m=new EngineSynth(44100)
  m.set([5100,1,3,0,0,level])
  m.rpm=5100
  m.set([5100,0,3,0,1,level])
  assert.equal(m.burst>0,level>0)
  m.burst=0
  m.set([3900,1,3,1,1,level])
  assert.equal(m.burst>0,level>0)
 }
})
test('zero speed with changing coordinates drives RPM, then settles and expires',()=>{
  const g=new SpeedSensor(), d=new Drive()
  const fix=(t,m,speed=0)=>g.accept({coords:{latitude:18+m/111195,longitude:-66,accuracy:5,speed},timestamp:t})
  fix(1000,0)
  fix(2000,1)
  assert.equal(g.speed,0)
  fix(3000,20)
  assert.equal(g.source,'estimated')
  assert.ok(Math.abs(g.speed-36)<.1)
  for(let i=0;i<120;i++)d.step(1/60,false,false,false,g.speed)
  assert.ok(d.rpm>3000)
  fix(4000,21);fix(5000,20)
  assert.equal(g.speed,0)
  assert.equal(g.source,'waiting')
  assert.equal(fix(4900,50),false)
  assert.equal(g.read(11000),null)
  fix(12000,150)
  assert.equal(g.speed,0)
  fix(13000,160,12)
  assert.equal(g.source,'reported')
  assert.ok(Math.abs(g.speed-43.2)<.1)
})
test('fast zero-speed fixes accumulate movement without trusting jumps',()=>{
  const g=new SpeedSensor()
  for(let i=0;i<=10;i++)g.accept({coords:{latitude:i/111195,longitude:0,accuracy:10,speed:0},timestamp:1000+100*i})
  assert.equal(g.source,'estimated')
  assert.ok(Math.abs(g.speed-36)<.1)
  assert.equal(g.accept({coords:{latitude:55,longitude:0,accuracy:10,speed:0},timestamp:3000}),false)
})
test('coarse reported speed needs confirmation and expires',()=>{
 const g=new SpeedSensor()
 const fix=t=>g.accept({timestamp:t,coords:{speed:15,accuracy:900}})
 assert.equal(fix(1000),false)
 assert.equal(fix(2000),true)
 assert.equal(g.read(2200),54)
 assert.equal(g.read(8000),null)
})
test('sparse and coarse position updates require consistent motion',()=>{
 for(const accuracy of [5,120]){
  const g=new SpeedSensor()
  const fix=(timestamp,m)=>g.accept({timestamp,coords:{latitude:m/111195,longitude:0,accuracy,speed:0}})
  fix(1000,0);fix(8000,70);fix(15000,0)
  assert.equal(g.speed,0)
  fix(22000,-70)
  assert.ok(Math.abs(g.speed-36)<.01)
  assert.equal(g.read(28000),null)
 }
})
test('clock units, old fixes and frozen positions',()=>{
 const g=new SpeedSensor(), t=1800000000000
 const coords={accuracy:85,latitude:0,longitude:0,speed:0}
 assert.equal(g.accept({coords,timestamp:t-12000},t),false)
 assert.equal(g.accept({coords,timestamp:t/1000},t),true)
 for(let i=1;i<21;i++)g.accept({coords,timestamp:i},t+i*1000)
 assert.equal(g.peak,0)
 assert.equal(g.changes,0)
})

test('parked exhaust clips run at original speed, fade on release and reset on stop',()=>{
 for(const id of [0,1,2,3]){
  const m=new EngineSynth(48000)
  m.set({pcm,cars:bank.cars,limits:profiles.map(c=>c.limit)})
  const block=()=>m.fill(new Float32Array(4800),new Float32Array(4800))
  m.set([4200,1,id,0,0,0,false,true])
  block()
  assert.equal(m.blipPos,4800)
  assert.ok(m.blend>.99)
  m.set([2100,0,id,0,0,0,false,false])
  block();block()
  assert.equal(m.blip,null)
  m.set([0,0,id,0,0,0])
  block()
  assert.equal(m.hit,null)
 }
})

test('each profile has distinct backfire choices and arms once per lift',()=>{
 for(const [id,car] of bank.cars.entries()){
  const starts=new Set()
  assert.ok(car.hits.length>=3)
  for(const [t,d] of car.hits){
    assert.ok(!starts.has(t)&&d>0)
    starts.add(t)
  }
  const drive=new Drive(id)
  for(let n=0;n<120;n++)drive.step(1/60,true,false,false)
  for(let n=0;n<60;n++)drive.step(1/60,false,false,false)
  assert.equal(drive.pop,1)
 }
})
test('all loop splices crossfade into a different valid start',()=>{
 const m=new EngineSynth(48000)
 m.set({pcm,cars:bank.cars,limits:profiles.map(c=>c.limit)})
 for(const car of m.cars)for(const layer of car){
  assert.equal(layer.paths.length,5)
  for(let k=0;k<layer.paths.length;k++){
   layer.path=k
   const [offset,rho]=layer.paths[k]
   assert.ok(offset>=0&&offset+layer.overlap<layer.data.length&&rho>=0&&rho<=1)
   m.positions[0]=layer.data.length-1
   const last=m.read(layer,0,layer.anchor)
   assert.ok(Math.abs(last-layer.data[offset+layer.overlap-1])<.0001)
   assert.equal(m.positions[0],offset+layer.overlap)
   assert.notEqual(layer.path,k)
  }
 }
})
test('Race is louder than Sport without changing idle gain or clipping',()=>{
 const random=Math.random
 try{
  for(let id=0;id<profiles.length;id++){
   const render=level=>{
    Math.random=()=>.42
    const m=new EngineSynth(48000)
    m.set({pcm,cars:bank.cars,limits:profiles.map(c=>c.limit)})
    m.set([4500,0,id,0,0,level])
    const left=new Float32Array(7200),right=new Float32Array(7200)
    m.fill(left,right)
    const idle=left.slice()
    m.set([4500,0,id,0,1,level])
    m.fill(left,right)
    assert.ok(left.every(x=>Math.abs(x)<1)&&right.every(x=>Math.abs(x)<1))
    return {idle,left}
   }
   const off=render(0),sport=render(1),race=render(2)
   assert.deepEqual(off.idle,race.idle)
   const energy=x=>x.left.reduce((sum,y,i)=>sum+(y-off.left[i])**2,0)
   assert.ok(energy(sport)>1&&energy(race)>energy(sport)*1.8)
  }
 }finally{Math.random=random}
})

test('every driving take is routed and the RPM maps are ordered',()=>{
  for(const car of bank.cars){
    const used=new Set()
    assert.equal(car.lanes.length,3)
    for(const lane of car.lanes){
      let last=0
      for(const [rpm,id] of lane){
        assert.ok(car.layers[id]?.[5]>0 && rpm>last)
        last=rpm
        used.add(id)
      }
    }
    assert.equal(used.size,car.layers.length)
  }
})
test('manual downshift rev-matches before a single recorded tail, Off stays clean',()=>{
  for(const [id,profile] of profiles.entries())for(const level of [0,1,2]){
    const m=new EngineSynth(48000),d=new Drive(id)
    m.set({pcm,cars:bank.cars,limits:profiles.map(c=>c.limit)})
    d.manual=true
    d.crackle=level
    d.speed=80
    d.gear=d.previousGear=2
    d.rpm=80/profile.gears[2]*profile.limit
    const left=new Float32Array(480),right=left.slice()
    const run=()=>{
      m.set(d.step(.01,false,false,false))
      m.fill(left,right)
      assert.ok(left.every(x=>Math.abs(x)<=.876)&&right.every(x=>Math.abs(x)<=.876))
    }
    for(let n=0;n<25;n++)run()
    assert.ok(d.shiftBy(-1))
    const events=[]
    let previous=m.lastHit
    for(let n=0;n<85;n++){
      run()
      if(n===4)assert.ok(m.match>0)
      if(previous!==m.lastHit){events.push(n);previous=m.lastHit}
    }
    assert.equal(events.length,level?1:0)
    if(level)assert.ok(events[0]>=12)
  }
})
test('Auto settles at cruise, kicks down under load and avoids hunting on noisy fixes',()=>{
  for(let id=0;id<profiles.length;id++){
    const sim=new Drive(id)
    function hold(seconds,speed){
      for(let i=0;i<60*seconds;i++)sim.step(1/60,false,false,false,speed)
    }
    for(let i=0;i<=8;i++)hold(1,10*i)
    hold(5,80)
    const gear=sim.gear, changes=sim.shift
    assert.ok(gear>=3)
    for(let i=0;i<8;i++)hold(1,80+(i%2?1:-1))
    assert.equal(sim.shift,changes)
    hold(.4,96)
    assert.ok(sim.gear<gear)
    assert.ok(sim.rpm<profiles[id].limit)
  }
})
test('spring settles identically at different display frame rates',()=>{
  for(let id=0;id<profiles.length;id++){
    const trace=hz=>{
      const d=new Drive(id)
      let peak=0
      for(let i=0;i<hz;i++){
        d.compliance(1/hz,1,0)
        peak=Math.max(peak,Math.abs(d.twist))
      }
      // At 10 Hz the first sample can fall after the rebound peak.
      if(hz===120)assert.ok(peak>45)
      assert.ok(peak<120&&Math.abs(d.twist)<.01)
      return d.twist
    }
    assert.ok(Math.abs(trace(10)-trace(120))<1e-8)
  }
})
test('sparse GPS learns a stable cadence, labels held values and times out',()=>{
  for(const speed of [0,null,10]){
    const g=new SpeedSensor()
    for(let i=0;i<5;i++)g.accept({timestamp:1000+i*7000,coords:{speed,accuracy:6,latitude:i*70/111195,longitude:0}})
    assert.ok(Math.abs(g.read(35900)-36)<.01)
    assert.equal(g.read(38000),null)
    assert.equal(g.source,speed?'reported':'estimated')
  }
})
test('mixed timestamps, missing accuracy, cached readings and conflicting providers',()=>{
  const t=1800000000000,g=new SpeedSensor()
  const send=(stamp,received,speed,accuracy)=>g.accept({timestamp:stamp,coords:{speed,accuracy,latitude:18,longitude:-66}},received)
  assert.ok(send(t*1000,t,12,4))
  assert.ok(send((t+1000)*1e6,t+1000,12,4))
  assert.ok(send(4200,t+2000,12,4))
  assert.equal(send(4200,t+3000,12,4),false)
  assert.equal(send(t-6600,t+4000,12,4),false)
  assert.equal(g.stale,2)
  assert.equal(send(undefined,t+5000,8),false)
  assert.ok(send(undefined,t+6000,8))
  assert.equal(g.read(t+6000),28.8)
  assert.equal(send(t+7000,t+7000,0,700),false)
})
test('light cruise upshifts do not trigger a bang or turbo release',()=>{
  const m=new EngineSynth(48000)
  m.set({pcm,cars:bank.cars,limits:profiles.map(c=>c.limit)})
  m.set([3850,.19,1,0,0,2,false,false,3,3850])
  m.fill(new Float32Array(9600),new Float32Array(9600))
  m.set([3450,.19,1,1,0,2,false,false,4,3450])
  assert.equal(m.release,null)
  assert.ok(m.burst<=0)
})

test('Exhaust starts dry and does not inherit the old crackle effect',()=>{
  for(const [id,c] of bank.cars.entries()){
    assert.equal(new Drive(id).crackle,1)
    const m=new EngineSynth(48000)
    m.set({pcm,cars:bank.cars,limits:profiles.map(c=>c.limit)})
    const l=new Float32Array(24000),r=l.slice()
    m.set([4400,.85,id,0,0,0,false,false,1,4400])
    m.fill(l,r)
    assert.deepEqual(l,r)
    assert.ok(l.some(x=>Math.abs(x)>.1))
    assert.ok(c.up.length>=3 && c.down.length>=3)
    m.set([3300,.9,id,1,0,0,false,false,2,3300])
    assert.ok(m.ups[id].includes(m.shiftClip))
    const gain=m.gain
    for(let i=0;i<25;i++){
      m.fill(l.subarray(0,480),r.subarray(0,480))
      assert.ok(m.gain>gain*.83)
    }
    m.fill(l,r)
    m.set([4900,.1,id,2,1,0,false,false,1,4900])
    assert.ok(m.downs[id].includes(m.shiftClip))
    assert.equal(m.hit,null)
    assert.equal(m.burst,0)
    m.set([0,0,id,0,0,0])
    assert.equal(m.shiftClip,null)
  }
})
test('upper harmonics gain presence at higher levels without exceeding the output ceiling',()=>{
  const random=Math.random
  try{
    for(const id of [0,1,2,3]){
      const measure=volume=>{
        Math.random=()=>.41
        const m=new EngineSynth(48000)
        m.set({pcm,cars:bank.cars,limits:profiles.map(c=>c.limit)})
        m.set([profiles[id].limit*.79,1,id,0,0,0,false,false,1,0,false,volume])
        const l=new Float32Array(48000),r=l.slice()
        m.fill(l,r)
        let diff=0,power=0
        for(let i=12000;i<l.length;i++){
          assert.ok(Math.abs(l[i])<=.876)
          diff+=(l[i]-l[i-1])**2
          power+=l[i]**2
        }
        return diff/power
      }
      assert.ok(measure(1)>measure(.2))
    }
  }finally{Math.random=random}
})
test('one recorded pop on a hard pull, none with Crackle off, parked revs or light load',()=>{
  for(const [id,profile] of profiles.entries()){
    for(const [level,load,parked] of [[1,1,false],[2,1,false],[0,1,false],[2,.4,false],[2,1,true]]){
      const m=new EngineSynth(48000)
      m.set({pcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
      const l=new Float32Array(480),r=l.slice()
      let events=0,last=-1
      for(let k=0;k<220;k++){
        const fraction=.35+.47*(k%110)/110
        m.set([profile.limit*fraction,load,id,0,0,level,false,parked,1,0])
        m.fill(l,r)
        if(last!==m.lastHit){
          assert.ok(m.pulls[id].includes(m.hit))
          events++
          last=m.lastHit
        }
      }
      assert.equal(events,level&&load>.7&&!parked?1:0)
    }
  }
})
test('GPS acceleration holds load between fixes, settles on cruise and expires on silence',()=>{
  const g=new SpeedSensor(),d=new Drive()
  const fix=(t,v)=>g.accept({timestamp:t,coords:{speed:v,accuracy:5,latitude:18,longitude:-66}})
  for(let i=1;i<=5;i++){
    fix(1000*i,4*(i-1))
    for(let j=0;j<60;j++){
      const t=i*1000+1000*j/60
      d.step(1/60,false,false,false,g.read(t),g.acceleration(t))
      if(i>=3)assert.ok(d.load>.95)
    }
  }
  assert.equal(d.pop,0)
  assert.equal(g.acceleration(7000),0)
  fix(6000,16)
  assert.equal(g.acceleration(6200),0)
  fix(7000,12)
  assert.ok(g.acceleration(7600)<0)
  assert.equal(g.acceleration(14000),0)
})
test('held Rev settles onto the driving layers without replaying a recorded lift',()=>{
  const random=Math.random
  try{
    for(const [id,car] of profiles.entries()){
      let seed=42
      Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
      const m=new EngineSynth(48000),d=new Drive(id)
      m.set({pcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
      const l=new Float32Array(800),r=l.slice()
      let energy=0,prev
      for(let i=0;i<300;i++){
        m.set(d.step(1/60,false,false,true))
        m.fill(l,r)
        if(i<60)continue
        assert.equal(m.blip,null)
        assert.ok(m.rpm>car.limit*.94)
        for(const x of l)energy+=x*x
        if(i%6===5){
          if(prev)assert.ok(Math.abs(10*Math.log10(energy/prev))<2,car.name)
          prev=energy
          energy=0
        }
      }
    }
  }finally{Math.random=random}
})
test('a high-RPM upshift after lifting gets its own backfire even with the first still playing',()=>{
  for(const [id,car] of profiles.entries())for(const level of [0,1,2]){
    const m=new EngineSynth(48000)
    m.set({pcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
    const render=(load,shift,lift,ms)=>{
      m.set([car.limit*(shift?.57:.84),load,id,shift,lift,level,false,false,shift,0])
      m.fill(new Float32Array(48*ms),new Float32Array(48*ms))
    }
    render(1,0,0,250)
    render(0,0,1,95)
    const first=m.hit
    assert.equal(!!first,!!level)
    render(0,1,1,80)
    if(level){
      assert.ok(m.pulls[id].includes(m.hit))
      assert.ok(m.hit.length<=4800)
      assert.notEqual(first,m.hit)
    }else assert.equal(m.hit,null)
  }
})
test('high-speed lift spaces out recorded pulses and cancels them on renewed throttle',()=>{
  const random=Math.random
  try{
    Math.random=()=>.4
    for(const [id,car] of profiles.entries()){
      for(const resume of [false,true]){
        const m=new EngineSynth(48000)
        m.set({pcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
        const update=(load,pop,seconds)=>{
          m.set([.82*car.limit,load,id,0,pop,2,false,false,1,0])
          const l=new Float32Array(480),r=l.slice()
          const hits=[]
          for(let i=0;i<seconds*100;i++){
            const prev=m.lastHit
            m.fill(l,r)
            if(prev!==m.lastHit)hits.push(i)
          }
          return hits
        }
        update(1,0,.5)
        assert.equal(update(0,1,.25).length,1)
        const after=update(resume?1:0,1,1.5)
        if(resume)assert.equal(after.length,0)
        else assert.ok(after.length>=1&&after.length<=5)
        assert.ok(m.overrun<=0)
      }
    }
  }finally{Math.random=random}
})
test('each car has independent release recordings and stable levels through RPM crossfades',()=>{
  const random=Math.random,starts=new Set()
  try{
    for(const [id,car] of profiles.entries()){
      for(const [start] of [...bank.cars[id].hits,...bank.cars[id].pull]){
        const key=bank.cars[id].file+':'+start
        assert.ok(!starts.has(key))
        starts.add(key)
      }
      let seed=20261212
      Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
      const m=new EngineSynth(48000)
      m.set({pcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
      const l=new Float32Array(800),r=l.slice()
      for(const load of [1,.6,.35,.8]){
        const db=[]
        let power=0
        for(let i=0;i<480;i++){
          m.set([car.limit*(.17+.73*i/480),load,id,0,0,0,false,false,0,0,false,.5])
          m.fill(l,r)
          for(const x of l)power+=x*x
          if(i%6===5){
            if(i>=30)db.push(10*Math.log10(power/4800))
            power=0
          }
        }
        assert.ok(Math.max(...db)-Math.min(...db)<4,car.name+' at load '+load)
      }
    }
  }finally{Math.random=random}
})
test('continuous takes follow their recorded pitch at unity and exit at the boundary',()=>{
  for(const rate of [44100,48000]){
    const m=new EngineSynth(rate)
    // Provide the correct sample grid for both AudioContext rates.
    const resample=src=>rate===48000?src:Float32Array.from({length:Math.floor(src.length*rate/48000)},(_,i)=>src[Math.floor(i*48000/rate)])
    m.set({sharedPcm:resample(pcm),cars:bank.cars.map(c=>({...c,pcm:resample(c.pcm)})),limits:profiles.map(p=>p.limit)})
    assert.deepEqual(m.runs.map(r=>r.length),[3,0,2,2,2,3,2,2,2])
    for(const runs of m.runs)for(const run of runs){
      m.run=run
      m.runPos=m.runMix=0
      m.runExit=false
      const stride=(run.data.length-1)/(run.trace.length-1)
      for(let i=0;i<run.data.length-1;i++){
        const u=i/stride,k=Math.floor(u)
        const f=run.trace[k]+(run.trace[k+1]-run.trace[k])*(u-k)
        assert.ok(Number.isFinite(m.followRun(0,f,1/rate)))
      }
      assert.ok(Math.abs(m.runPos-run.data.length+1)<.001)
      assert.equal(m.run,null)
    }
  }
})
test('a loaded GTS pull uses the correct gear take and cancels on a lift or stop',()=>{
  const m=new EngineSynth(48000)
  m.set({pcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
  const l=new Float32Array(480),r=l.slice()
  for(const gear of [0,1,2,3]){
    const step=(rpm,load,pop=0)=>{
      m.set([rpm,load,0,gear,pop,1,false,false,gear,rpm])
      m.fill(l,r)
    }
    step(0,0)
    for(let i=0;i<25;i++)step(4900,0)
    for(let i=0;i<20;i++)step(5200+i*6,1)
    assert.equal(m.run,m.runs[0][Math.min(gear,2)])
    assert.ok(m.runMix>.7)
    for(let i=0;i<12;i++)step(5000,0,1)
    assert.equal(m.run,null)
    step(0,0)
    assert.equal(m.usedRuns,0)
  }
})

test('a local pull builds at both context rates and rejects unusable recordings',()=>{
  const build=require('./custom.js')
  for(const rate of [44100,48000]){
    const [start,duration]=bank.cars[0].runs[0][0]
    const pull=Float32Array.from({length:Math.round(rate*duration)},(_,i)=>bank.cars[0].pcm[Math.round((start+i/rate)*48000)])
    const args=[6,2100,7120,830,7500]
    assert.throws(()=>build(rate,{pull:new Float32Array(rate*2)},...args),/silent/)
    assert.throws(()=>build(rate,{pull:pull.slice(0,rate)},...args),/seconds/)
    assert.throws(()=>build(rate,{pull},6,4000,3500,850,7500),/RPM/)
    const custom=build(rate,{pull},...args)
    assert.ok(custom.layers.length>=2&&custom.pcm.every(Number.isFinite))
    assert.equal(custom.runs.length,1)
    const m=new EngineSynth(rate),id=profiles.length
    m.set({pcm,cars:bank.cars,custom,limits:[...profiles.map(p=>p.limit),7500]})
    const left=new Float32Array(512),right=left.slice()
    for(let i=0;i<360;i++){
      m.set([850+18*i,1,id,i>225?1:0,0,2,false,false,1,5400])
      m.fill(left,right)
      assert.ok(left.every(x=>Number.isFinite(x)&&Math.abs(x)<1))
      assert.ok(left.some(x=>Math.abs(x)>.001))
      assert.equal(m.hit,null)
    }
  }
})

const {TrackSession,MotionMeter}=require('./telemetry.js')
test('GPS heading wraps north, speed uses m/s and poor or sparse fixes drop G',()=>{
  const s=new TrackSession(),sensor=new SpeedSensor()
  function fix(t,speed,heading,accuracy=5){
    const coords={speed,heading,accuracy}
    assert.ok(sensor.accept({timestamp:t,coords}))
    s.fix(sensor,coords)
  }
  fix(1000,18,358)
  fix(2000,22,2)
  assert.ok(Math.abs(s.gps.turn-4)<1e-6)
  assert.ok(Math.abs(s.gps.x-.1424)<.001)
  assert.ok(Math.abs(s.gps.y-.4079)<.001)
  assert.equal(s.distance,20)
  fix(3000,19,null)
  assert.equal(s.gps.x,null)
  assert.ok(s.gps.y<0)
  fix(4000,19,60,40)
  assert.equal(s.gps,null)
  fix(9000,19,90)
  assert.equal(s.gps,null)
})
test('course derived from precise coordinates works across the dateline',()=>{
  const session=new TrackSession(),sensor=new SpeedSensor()
  for(const [i,longitude] of [179.9997,179.9999,-179.9999].entries()){
    const coords={speed:null,heading:null,accuracy:3,latitude:0,longitude}
    assert.ok(sensor.accept({timestamp:(i+1)*1000,coords}))
    session.fix(sensor,coords)
  }
  assert.ok(Math.abs(session.gps.x)<.001)
})
test('automatic timing gates reject reverse, distant and interrupted laps',()=>{
  const s=new TrackSession(true)
  const pos=(t,n,e=0)=>({t,v:17,heading:0,point:{lat:n/111195,lon:e/111195,accuracy:3}})
  s.crossing(pos(0,-10),pos(1000,0))
  s.crossing(pos(5000,70),pos(6000,90))
  s.crossing(pos(18000,5),pos(19000,-5))
  s.crossing(pos(20000,-5,50),pos(21000,5,50))
  assert.equal(s.count,0)
  s.crossing(pos(22000,-5),pos(23000,5))
  assert.equal(s.count,1)
  assert.equal(s.best,21500)
  s.crossing(pos(24000,10),pos(29000,95))
  assert.equal(s.start,null)
  assert.equal(s.best,21500)
})
test('motion rejects null axes and calibrates upright or flat while still',()=>{
  for(const flat of [true,false]){
    const m=new MotionMeter(flat)
    m.read({acceleration:{x:null,y:null,z:null}},50)
    assert.equal(m.values.length,0)
    for(let i=0;i<12;i++)m.read({accelerationIncludingGravity:{x:0,y:0,z:9.81}},i*100)
    for(let i=12;i<24;i++)m.read({accelerationIncludingGravity:{x:-2,y:flat?4:0,z:flat?9.81:5.81}},i*100)
    assert.ok(Math.abs(m.y-.408)<.001&&Math.abs(m.x+.204)<.001)
  }
})

test('loaded shifts cut through a pending lift, even below the high RPM gate',()=>{
  const random=Math.random
  try{
    for(const [id,car] of profiles.entries())for(const down of [false,true]){
      const render=level=>{
        Math.random=()=>.34
        const m=new EngineSynth(48000)
        m.set({pcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
        const play=(f,load,shift,lift,ms)=>{
          m.set([f*car.limit,load,id,shift,lift,level,false,false,down?2-shift:1+shift,f*car.limit])
          const left=new Float32Array(ms*48)
          m.fill(left,left.slice())
          assert.ok(left.every(x=>Math.abs(x)<=.876))
          return left
        }
        play(.46,.7,0,0,300)
        play(.44,0,0,1,90)
        const x=play(down?.58:.32,down?0:.42,1,1,200)
        assert.equal(!!m.shiftPop,level!==0)
        assert.equal(m.shiftPops[id].length,5)
        play(.38,0,1,1,450)
        assert.equal(m.shiftPop,null)
        return x
      }
      const off=render(0),sport=render(1),race=render(2)
      const delta=x=>x.reduce((s,v,i)=>s+(v-off[i])**2,0)
      assert.ok(delta(sport)>8&&delta(race)>delta(sport),car.name)
    }
  }finally{Math.random=random}
})

test('Race has a dedicated immediate upshift pulse and a delayed downshift pulse',()=>{
  for(const [id,car] of profiles.entries())for(const level of [0,1,2])for(const down of [true,false]){
    const m=new EngineSynth(48000)
    m.set({pcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
    const play=ms=>{
      const l=new Float32Array(ms*48)
      m.fill(l,l.slice())
      assert.ok(l.every(x=>Number.isFinite(x)&&Math.abs(x)<=.876))
    }
    m.set([car.limit*(down?.51:.85),down?0:1,id,0,0,level,false,false,down?2:1,0])
    play(250)
    m.set([car.limit*(down?.73:.57),down?0:1,id,1,0,level,false,false,down?1:2,car.limit*.73])
    assert.equal(!!m.raceCut,level===2)
    if(level===2){
      assert.equal(m.raceCuts[id].length,5)
      assert.ok(m.raceCuts[id].includes(m.raceCut))
      play(35)
      assert.equal(m.racePos<0,down)
      assert.ok(m.popPos<0)
      play(100)
      if(down)assert.ok(m.racePos>0)
    }
    play(550)
    assert.equal(m.raceCut,null)
    assert.equal(m.shiftPop,null)
  }
})

test('explicit startup plays once, exits on input and never follows profile switches',()=>{
 for(const [id,p] of profiles.entries()){
   const m=new EngineSynth(48000)
   m.set({pcm,cars:bank.cars,limits:profiles.map(c=>c.limit)})
   const idle=[p.idle,0,id,0,0,1,false,false,0,0,false,.5]
   const start=[...idle,true]
   const fill=n=>{
     const l=new Float32Array(n)
     m.fill(l,l.slice())
     assert.ok(l.every(x=>Number.isFinite(x)&&Math.abs(x)<1))
     return l
   }
   m.set(start)
   assert.ok(m.startup.length>48000)
   assert.ok(fill(24000).some(x=>Math.abs(x)>.05))
   m.set(idle)
   fill(m.startup.length)
   assert.equal(m.startup,null)
   m.set(start)
   assert.equal(m.startup,null)
   m.set([0,0,id,0,0])
   m.set(start)
   fill(1000)
   m.set([1800,.6,id,0,0,1])
   fill(4800)
   assert.equal(m.startup,null)
   m.set([0,0,id,0,0])
   m.set(start)
   fill(1000)
   m.set([850,0,(id+1)%profiles.length,0,0,1])
   assert.equal(m.startup,null)
   m.set([0,0,id,0,0])
   assert.ok(fill(512).every(x=>x===0))
 }
 assert.equal(new Set([...bank.cars.map(c=>`${c.file}:${c.startup[0]}`),`shared:${bank.customStart[0]}`]).size,profiles.length+1)
})

test('GTS and LFA enter the idle loop on the same decoded sample at both output rates',()=>{
 for(const rate of [44100,48000]){
   const carsAtRate=rate===48000?bank.cars:bank.cars.map(c=>({...c,pcm:new Float32Array(Math.ceil(((c.startup?c.startup[0]+10:60))*rate))}))
   const samples=rate===48000?pcm:new Float32Array(bank.cars[4].startup[0]*rate+rate*10)
   for(const id of [0,4,6]){
     const m=new EngineSynth(rate)
     m.set({sharedPcm:samples,cars:carsAtRate,limits:profiles.map(p=>p.limit)})
     const frame=[profiles[id].idle,0,id,0,0,1,false,false,0,0,false,.5,true]
     const advance=n=>m.fill(new Float32Array(n),new Float32Array(n))
     m.set(frame)
     const offset=m.idleOffset,overlap=m.startup.length-offset
     assert.ok(offset>rate&&Math.abs(overlap/rate-.24)<2/rate)
     assert.equal(m.startup.byteOffset+4*offset,m.cars[id][0].data.byteOffset)
     advance(offset+128)
     assert.equal(m.positions[0],128)
     advance(overlap-128)
     assert.equal(m.positions[0],overlap)
     assert.equal(m.startup,null)
     m.set([0,0,id,0,0])
     m.set(frame)
     advance(offset+128)
     m.set([1700,.8,id,0,0,1])
     advance(Math.ceil(.086*rate))
     assert.equal(m.startup,null)
   }
 }
})

test('gentle throttle progression scales Drive load, speed and EngineSynth RMS monotonically',()=>{
  const results=[]
  for(const level of [.2,.55,1]){
    const d=new Drive(0)
    for(let i=0;i<90;i++)d.step(1/60,level,false,false)
    results.push({speed:d.speed,load:d.load})
  }
  assert.ok(results[0].load<results[1].load && results[1].load<results[2].load,'load should rise monotonically with continuous gas')
  assert.ok(results[0].speed<results[1].speed && results[1].speed<results[2].speed,'speed should rise monotonically with continuous gas')
  for(const cabin of [false,true]){
    const rms=[]
    for(const load of [0,.25,1]){
      const m=new EngineSynth(48000)
      m.set({pcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
      const l=new Float32Array(2400),r=new Float32Array(2400)
      for(let i=0;i<10;i++){
        m.set([4200,load,0,0,0,0,false,false,1,0,cabin,.5])
        m.fill(l,r)
      }
      let p=0
      for(let i=0;i<l.length;i++)p+=l[i]*l[i]
      rms.push(Math.sqrt(p/l.length))
    }
    assert.ok(rms[0]<rms[1] && rms[1]<rms[2],`RMS should rise with load (cabin=${cabin}): ${rms.join(', ')}`)
  }
})

test('smooth lift-off avoids false pops while snap lift after hot pull triggers overrun',()=>{
  const gradual=new Drive(0)
  for(let i=0;i<180;i++)gradual.step(1/60,.85,false,false)
  assert.ok(gradual.heat>.18,'pull should warm exhaust heat')
  let gradualPop=0
  for(let i=0;i<90;i++){
    const g=Math.max(0,.85*(1-i/89))
    gradual.step(1/60,g,false,false)
    if(gradual.pop>0)gradualPop++
  }
  assert.equal(gradualPop,0,'gradual lift-off should not trigger false pops')
  const mSmooth=new EngineSynth(48000)
  mSmooth.set({pcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
  mSmooth.set([5200,.8,0,0,0,1,false,false,1,0,false,.5,false,.6,0])
  mSmooth.rpm=5200
  mSmooth.set([5100,.05,0,0,1,1,false,false,1,0,false,.5,false,.6,-.7])
  assert.equal(mSmooth.burst,0,'slow liftRate should suppress overrun burst')

  const snap=new Drive(0)
  for(let i=0;i<180;i++)snap.step(1/60,1,false,false)
  let snapPop=0,minLiftRate=0
  for(let i=0;i<25;i++){
    snap.step(1/60,0,false,false)
    if(snap.pop>0)snapPop++
    minLiftRate=Math.min(minLiftRate,snap.liftRate)
  }
  assert.ok(snapPop>0 && minLiftRate<-1.8,'snap lift after hot pull should trigger pop and fast negative liftRate')
  const mSnap=new EngineSynth(48000)
  mSnap.set({pcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
  mSnap.set([5200,1,0,0,0,1,false,false,1,0,false,.5,false,.6,0])
  mSnap.rpm=5200
  mSnap.set([5000,0,0,0,1,1,false,false,1,0,false,.5,false,.6,-4.5])
  assert.ok(mSnap.burst>0,'snap liftRate with hot exhaust should arm overrun burst')
})

test('fast asymmetric GPS lift-off commits deceleration immediately and drops Drive load quickly',()=>{
  const g=new SpeedSensor(),d=new Drive(0)
  const fix=(t,ms)=>g.accept({timestamp:t,coords:{speed:ms,accuracy:4,latitude:18,longitude:-66}})
  assert.ok(fix(1000,10))
  assert.ok(fix(1500,13))
  assert.ok(g.acceleration(1600)>10,'accelerating GPS fixes should report positive accel')
  for(let i=0;i<30;i++)d.step(1/60,false,false,false,g.read(1600+i*16),g.acceleration(1600+i*16))
  const pullLoad=d.load
  assert.ok(pullLoad>.6,'accelerating GPS should raise Drive load')
  assert.ok(fix(2100,12.2))
  assert.ok(g.acceleration(2150)<0,'falling GPS speed should commit negative accel immediately with zero deadband')
  for(let i=0;i<18;i++)d.step(1/60,false,false,false,g.read(2150+i*16),g.acceleration(2150+i*16))
  assert.ok(d.load<.15 && d.load<pullLoad*.25,'Drive load should drop rapidly on GPS lift-off')
})

test('MotionMeter 1D IMU+GPS fusion and Drive corner-hold gear',()=>{
  const m=new MotionMeter(false)
  for(let i=0;i<10;i++)m.read({acceleration:{x:0,y:0,z:0}},1000+i*100)
  assert.ok(m.zero,'MotionMeter should calibrate while still')
  m.feedGps(36,5,2000,0)
  assert.equal(m.fusedReady,true)
  for(let i=1;i<=30;i++)m.read({acceleration:{x:0,y:0,z:-3.5}},2000+i*16)
  assert.ok(m.fusedSpeed>36 && m.fusedAccel>5,'IMU forward accel should advance fusedSpeed and fusedAccel between GPS fixes')
  m.feedGps(40,5,2500,0)
  const peakAccel=m.fusedAccel
  let minJerk=0
  for(let i=1;i<=10;i++){
    m.read({acceleration:{x:0,y:0,z:2.5}},2500+i*16)
    minJerk=Math.min(minJerk,m.jerk)
  }
  assert.ok(m.fusedAccel<peakAccel && minJerk<-1.5,'abrupt braking/lift should drop fusedAccel and produce negative jerk')

  const d=new Drive(0)
  for(let i=0;i<130;i++)d.step(1/60,1,false,false)
  const gearInCorner=d.gear
  for(let i=0;i<60;i++)d.step(1/60,0,false,false,d.speed,0,{latG:.42,turnRate:18})
  assert.equal(d.cornerHold,true,'high lateral G / turn rate should engage cornerHold')
  assert.equal(d.gear,gearInCorner,'cornerHold should prevent mid-corner upshift on lift')
  for(let i=0;i<60;i++)d.step(1/60,0,false,false,d.speed,0,{latG:0,turnRate:0})
  assert.equal(d.cornerHold,false,'straightening out should release cornerHold')
})

test('TrackSession computes GPS altitude grade and Drive scales load on uphill vs flat/downhill',()=>{
  const s=new TrackSession(),sensor=new SpeedSensor()
  const send=(t,lat,alt,speed=15)=>{
    const coords={latitude:lat,longitude:-66,altitude:alt,altitudeAccuracy:8,speed,accuracy:4,heading:0}
    assert.ok(sensor.accept({timestamp:t,coords}))
    s.fix(sensor,coords)
  }
  send(1000,18.0000,100)
  send(3500,18.0004,104)
  assert.ok(s.grade>.05 && s.gps.grade>.05,`uphill 4m over ~44m should yield positive grade (got ${s.grade})`)

  const measureLoad=grade=>{
    const d=new Drive(0)
    for(let i=0;i<120;i++)d.step(1/60,false,false,false,60,0,{grade})
    return d.load
  }
  const uphill=measureLoad(.08),flat=measureLoad(0),downhill=measureLoad(-.06)
  assert.ok(uphill>flat && flat>=downhill,`uphill load (${uphill}) should exceed flat (${flat}) and downhill (${downhill})`)
})

test('browser classic scripts share global scope without lexical collisions and standalone inlines all assets',()=>{
  const fs=require('node:fs')
  const path=require('node:path')
  const vm=require('node:vm')
  const {execFileSync}=require('node:child_process')
  const ctx=vm.createContext({Math,Date,Number,String,Array,Object,Map,Set,Float32Array,Uint8Array,DataView,Blob,URL,Error,isNaN,isFinite,console})
  for(const name of ['sounds.js','motor.js','drive.js','custom.js','telemetry.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,name),'utf8'),ctx,{filename:name})
  }
  const expected=['audioBank','EngineSynth','Drive','profiles','SpeedSensor','buildVoice','validateVoiceParams','TrackSession','MotionMeter','TelemetryHub']
  const found=vm.runInContext(`({${expected.map(k=>`${k}: typeof ${k}`).join(',')}})`,ctx)
  for(const k of expected)assert.notEqual(found[k],'undefined',`${k} must be globally defined in classic script scope`)

  execFileSync('python3',['standalone.py'],{cwd:__dirname})
  const standaloneHtml=fs.readFileSync(path.join(__dirname,'Tesla-Gas.html'),'utf8')
  assert.equal(/\?v=\d+/.test(standaloneHtml),false,'standalone Tesla-Gas.html must not contain un-inlined ?v= references')
})

test('idle and coast to 100% accelerate transitions are smooth without spikes, holes, or clipping across all cars',()=>{
  const rand=Math.random
  let seed=20261213
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  try{
  const rate=48000,win=Math.round(rate*.08),hop=Math.round(rate*.04),dt=1/60,block=Math.round(rate*dt)
  const measure=(car,setupDrive,steps)=>{
    const m=new EngineSynth(rate),d=new Drive(car)
    m.set({pcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
    d.setColdStart(false)
    setupDrive(d,m)
    const samples=[],l=new Float32Array(block),r=new Float32Array(block)
    for(const gas of steps){
      const frame=d.step(dt,gas,false,false)
      frame[10]=false;frame[11]=.5;frame[12]=false;frame[13]=d.heat;frame[14]=d.liftRate
      m.set(frame)
      m.fill(l,r)
      for(let i=0;i<block;i++)samples.push(l[i])
    }
    let peak=0
    const dbs=[]
    for(let off=0;off+win<=samples.length;off+=hop){
      let sum=0
      for(let i=0;i<win;i++){
        const s=samples[off+i]
        peak=Math.max(peak,Math.abs(s))
        sum+=s*s
      }
      dbs.push(10*Math.log10(sum/win+1e-12))
    }
    assert.ok(peak<=1,'car '+car+' clipped: peak='+peak)
    let maxStep=0
    for(let i=2;i<dbs.length;i++)maxStep=Math.max(maxStep,Math.abs(dbs[i]-dbs[i-1]))
    assert.ok(maxStep<=3.0,'car '+car+' had abrupt '+maxStep.toFixed(2)+' dB transition step')
    const tail=dbs.slice(-4).reduce((a,b)=>a+b,0)/4
    const head=dbs.slice(1,4).reduce((a,b)=>a+b,0)/3
    assert.ok(tail>head,'car '+car+' should gain energy into 100% accel (head='+head.toFixed(2)+', tail='+tail.toFixed(2)+')')
  }

  for(let car=0;car<profiles.length;car++){
    // 1. Idle -> 100% Accelerate
    measure(car,(d,m)=>{
      for(let i=0;i<30;i++){const f=d.step(dt,0,false,false);f[10]=false;f[11]=.5;f[12]=false;m.set(f);m.fill(new Float32Array(block),new Float32Array(block))}
    },Array.from({length:120},(_,i)=>i<6?0:1))

    // 2. High-RPM Coast -> 100% Accelerate
    measure(car,(d,m)=>{
      for(let i=0;i<150;i++){const f=d.step(dt,1,false,false);f[10]=false;f[11]=.5;f[12]=false;m.set(f);m.fill(new Float32Array(block),new Float32Array(block))}
      for(let i=0;i<45;i++){const f=d.step(dt,0,false,false);f[10]=false;f[11]=.5;f[12]=false;m.set(f);m.fill(new Float32Array(block),new Float32Array(block))}
    },Array.from({length:108},(_,i)=>i<6?0:1))
  }
  }finally{Math.random=rand}
})

test('lazy pack architecture keeps sounds.js lightweight and EngineSynth supports incremental hydrateCar',()=>{
  const fs=require('node:fs'),path=require('node:path')
  const soundsSize=fs.statSync(path.join(__dirname,'sounds.js')).size
  assert.ok(soundsSize<150000,`sounds.js should be lightweight metadata (<150KB), got ${soundsSize}`)
  assert.ok(fs.existsSync(path.join(__dirname,bank.shared.file)),'packs/shared.mp3 must exist')
  for(const c of bank.cars)assert.ok(fs.existsSync(path.join(__dirname,c.file)),`${c.file} must exist`)

  const m=new EngineSynth(48000)
  m.set({sharedPcm:pcm,cars:bank.cars.map(({pcm:_,...meta})=>meta),limits:profiles.map(p=>p.limit)})
  const l=new Float32Array(800),r=new Float32Array(800)
  m.set([profiles[6].idle,0,6,0,0,1,false,false,0,0,false,.5,false])
  m.fill(l,r)
  assert.equal(l.some(v=>v!==0),false,'unhydrated car must output silence safely')
  m.set({hydrateCar:{index:6,car:bank.cars[6],pcm:bank.cars[6].pcm}})
  m.fill(l,r)
  assert.ok(l.some(v=>Math.abs(v)>.001),'hydrated car 6 (SVJ) must produce audio')
})
