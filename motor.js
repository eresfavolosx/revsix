// Recorded samples only. The main thread decodes the bank once at the output rate.
const motorSmoothstep=(a,b,x)=>{
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
class EngineSynth {
  constructor(rate){
    this.rate=rate
    this.lowPole=1-Math.exp(-2*Math.PI*760/rate)
    this.highPole=1-Math.exp(-2*Math.PI*4400/rate)
    this.drive=[0,0,0,0,0,0]
    this.rpm=this.load=this.cut=this.softShift=this.burst=this.next=this.head=0
    this.heat=this.peakLoad=this.matchStrength=0
    this.runEnergy=.205**2
    this.delay=new Float32Array(Math.round(rate*.018))
    this.taps=[.0031,.0047,.0084,.0127,.0163].map(t=>Math.round(rate*t))
    this.weights=new Float64Array(16)
    this.positions=new Float64Array(16)
    this.drift=this.driftTarget=this.driftTimer=0
    this.lastHit=-1
    this.cabin=0
    this.shiftClip=null
    this.shiftIndex=-1
    this.hit=null
    this.model=-1
  }
  set(v){
    if(v.hydrateCar){
      const {index,car,pcm}=v.hydrateCar
      const slice=(c,clip)=>(c.pcm||pcm).subarray(Math.round(clip[0]*this.rate),Math.round((clip[0]+clip[1])*this.rate))
      const makeLayer=(c,[rpm,start,len,overlap,paths,anchor])=>({
        rpm,anchor,data:slice(c,[start,len]),overlap:Math.round(overlap*this.rate),
        paths:paths.map(([offset,correlation])=>[Math.round(offset*this.rate),correlation]),path:0
      })
      if(!this.cars)this.cars=[]
      if(!this.spools)this.spools=[]
      if(!this.lanes)this.lanes=[]
      if(!this.air)this.air=[]
      if(!this.ups)this.ups=[]
      if(!this.downs)this.downs=[]
      if(!this.hits)this.hits=[]
      if(!this.pulls)this.pulls=[]
      if(!this.shiftPops)this.shiftPops=[]
      if(!this.raceCuts)this.raceCuts=[]
      if(!this.runs)this.runs=[]
      if(!this.starts)this.starts=[]
      if(!this.idleOffsets)this.idleOffsets=[]
      if(!this.revs)this.revs=[]
      this.cars[index]=car.layers.map(layer=>makeLayer(car,layer))
      this.spools[index]=car.spool?makeLayer(car,car.spool):null
      this.lanes[index]=car.lanes
      this.air[index]=car.releases?.map(clip=>slice(car,clip))
      this.ups[index]=car.up?.map(clip=>slice(car,clip))
      this.downs[index]=car.down?.map(clip=>slice(car,clip))
      this.hits[index]=car.hits?.map(clip=>slice(car,clip))
      this.pulls[index]=car.pull?.map(clip=>slice(car,clip))
      if(this.sharedPcm){
        const sharedSlice=clip=>this.sharedPcm.subarray(Math.round(clip[0]*this.rate),Math.round((clip[0]+clip[1])*this.rate))
        this.shiftPops[index]=car.shiftPops?.map(sharedSlice)
        this.raceCuts[index]=car.raceCuts?.map(sharedSlice)
      }else{
        this.shiftPops[index]=car.shiftPops?.map(clip=>slice(car,clip))
        this.raceCuts[index]=car.raceCuts?.map(clip=>slice(car,clip))
      }
      this.runs[index]=(car.runs||[]).map(([clip,trace])=>({
        data:slice(car,clip),trace,rising:trace.at(-1)>trace[0]
      }))
      this.starts[index]=car.startup?slice(car,car.startup):null
      this.idleOffsets[index]=car.continuousIdle?
        (this.cars[index][0].data.byteOffset-this.starts[index].byteOffset)/Float32Array.BYTES_PER_ELEMENT:-1
      this.revs[index]=car.rev?slice(car,car.rev):null
      if(this.model===index){
        this.positions.fill(0)
        this.startup=null
        this.blip=null
        this.run=null
      }
      return
    }
    if(v.pcm||v.sharedPcm){
      this.model=-1
      this.sharedPcm=v.sharedPcm||v.pcm
      const cars=v.custom?[...v.cars,v.custom]:v.cars
      const slice=(car,[start,length])=>(car.pcm||v.pcm).subarray(Math.round(start*this.rate),Math.round((start+length)*this.rate))
      const sharedSlice=([start,length])=>this.sharedPcm.subarray(Math.round(start*this.rate),Math.round((start+length)*this.rate))
      const makeLayer=(car,[rpm,start,len,overlap,paths,anchor])=>({
        rpm,anchor,data:slice(car,[start,len]),overlap:Math.round(overlap*this.rate),
        paths:paths.map(([offset,correlation])=>[Math.round(offset*this.rate),correlation]),path:0
      })
      this.cars=cars.map(c=>(c.pcm||v.pcm)?c.layers.map(layer=>makeLayer(c,layer)):null)
      this.spools=cars.map(c=>(c.pcm||v.pcm)&&c.spool?makeLayer(c,c.spool):null)
      this.limits=v.limits
      this.lanes=cars.map(c=>c.lanes)
      const clips=key=>cars.map(c=>(c.pcm||v.pcm)?c[key]?.map(clip=>slice(c,clip)):null)
      const sharedClips=key=>cars.map(c=>c[key]?.map(clip=>sharedSlice(clip)))
      this.air=clips('releases')
      this.ups=clips('up')
      this.downs=clips('down')
      this.hits=clips('hits')
      this.pulls=clips('pull')
      this.shiftPops=sharedClips('shiftPops')
      this.raceCuts=sharedClips('raceCuts')
      this.runs=cars.map(c=>(c.pcm||v.pcm)?(c.runs||[]).map(([clip,trace])=>({
        data:slice(c,clip),trace,rising:trace.at(-1)>trace[0]
      })):[])
      this.starts=cars.map(c=>(c.pcm||v.pcm)&&c.startup?slice(c,c.startup):null)
      if(v.custom&&v.customStart)this.starts[v.cars.length]=sharedSlice(v.customStart)
      this.idleOffsets=cars.map((c,i)=>c.continuousIdle&&this.cars[i]&&this.starts[i]?
        (this.cars[i][0].data.byteOffset-this.starts[i].byteOffset)/Float32Array.BYTES_PER_ELEMENT:-1)
      this.revs=cars.map(c=>(c.pcm||v.pcm)&&c.rev?slice(c,c.rev):null)
      return
    }
    const [rpm,,model,shift,pop]=v
    const level=this.hits?.[model]?.length===0?0:v[5]
    if(model!==this.model){
      this.run=null
      this.usedRuns=0
      this.startup=null
      this.runMix=0
      this.runEnergy=.205**2
      this.blip=null
      this.tone=this.wall=this.rpm=this.load=0
      this.heat=this.peakLoad=this.softShift=this.matchStrength=0
      this.energy=this.average=.205**2
      this.trim=1
      this.cabin=+!!v[10]
      this.presence=this.bass=this.upper=0
      // The short Turbo S revs have more air noise, the R32 much less.
      this.edge=[.71,.26,1.08,.61,.54,.32,.42,.58,.68,.38][model]??.5
      this.shiftClip=null
      this.boost=this.limitPhase=this.match=0
      this.release=null
      this.lastHit=-1
      this.raceCut=null
      this.popIndex=-1
      this.shiftPop=null
      this.pullReady=true
      this.overrun=0
      // Delay and spacing are tuned separately for the flat sixes, RB26
      // and V8. Preserve the original playback rate of each pressure pulse.
      this.shiftLength=[.085,.079,.147,.158,.155,.091,.105,.125,.082,.12][model]??.12
      this.interval=[.32,.39,.25,.44,.36,.32,.28,.33,.30,.35][model]??.35
      this.accent=[1,.76,.87,1.05,.68,.85,.92,.88,.95,0][model]??0
      this.model=model
      this.positions.fill(0)
      this.delay.fill(0)
      this.hit=null
      this.burst=this.cut=this.gain=0
    }
    // Only an explicit engine start can trigger ignition. A moving car
    // changing profiles or recovering GPS must not play the starter.
    if(!rpm)this.startup=null
    else if(v[12]&&!this.drive[0]){
      this.startup=this.starts?.[model]
      this.idleOffset=this.idleOffsets?.[model]??-1
      this.startPos=0
      this.startWeight=1
      this.startExit=false
    }
    if(this.startup&&(v[7]||v[1]>.05||v[9]>300||shift!==this.drive[3]))this.startExit=true
    // A stationary rev begins with the actual exhaust attack, at its original speed.
    if(!rpm)this.blip=null
    if(v[7]&&!this.drive[7]&&this.revs?.[model]){
      // Only borrow the initial attack. The demonstrations include
      // throttle lifts and even a second rev while the pedal stays down.
      this.blip=this.revs[model]
      this.attackEnd=[.46,.52,.37,.48,.52,.42,.48,.48,.46,.42][model]??.45
      this.blipPos=0
      this.blend=0
    }
    const changed=shift!==this.drive[3]&&model===this.drive[2]
    const down=changed&&v[8]<this.drive[8]
    const lifted=model===this.drive[2]&&pop!==this.drive[4]
    if(v[13]!==undefined)this.heat=Math.max(0,Math.min(1,v[13]))
    const fastLift=v[14]!==undefined?v[14]<-1.8&&this.heat>.18:true
    if(v[1]>this.peakLoad)this.peakLoad=v[1]
    const hard=Math.max(this.drive[1],v[1])>.48
    if(changed){
      const fraction=(v[9]||this.rpm)/(this.limits?.[model]||7500)
      const force=down?Math.min(1,Math.max(0,(fraction-.25)*3)):Math.max(v[1],this.drive[1])
      this.cut=!down&&hard?this.shiftLength:0
      this.softShift=!down&&!hard&&this.rpm>1400?.13:0
      this.match=down&&fraction>.22?.24:0
      this.matchStrength=down?Math.min(1,.35+Math.max(0,fraction-.22)*1.15):0
      // Use a single take from this car at natural speed. Bring it in as
      // torque returns on upshifts, or with the throttle blip on downshifts.
      const clips=(down?this.downs:this.ups)?.[model]
      if(clips?.length&&force>.4&&this.rpm>1750&&!this.shiftClip){
        this.shiftIndex=this.shiftIndex<0?Math.floor(Math.random()*clips.length):
          (this.shiftIndex+1+Math.floor(Math.random()*(clips.length-1)))%clips.length
        this.shiftClip=clips[this.shiftIndex]
        this.shiftPos=down?0:-Math.round(this.rate*this.shiftLength*.48)
        this.shiftGain=force*(down?.43:model===1?.2:model===0?.22:.35)
      }
    }
    // Use the recorded pressure release only on a loaded Turbo S lift.
    const air=this.air?.[model]
    if(air&&this.boost>.36&&lifted&&fastLift&&!changed&&!this.drive[7]){
      this.release=air[Math.floor(Math.random()*air.length)]
      this.airPos=0
      this.airGain=this.boost*.15
      this.boost*=.28
    }
    if(!rpm){
      this.release=null
      this.tone=this.wall=this.presence=this.upper=this.bass=0
      this.heat=this.peakLoad=this.softShift=this.matchStrength=0
      this.shiftClip=null
      this.energy=this.average=.205**2
      this.trim=1
      this.rpm=this.boost=this.gain=this.match=this.cut=this.load=0
      this.delay.fill(0)
    }
    // One brief accent per sustained pull, leaving space for the shift.
    // Require a rising RPM crossing. GPS jitter and free revs must not fire it.
    if(!rpm||v[1]<.32)this.pullReady=true
    const threshold=this.limits?.[model]*(level===2?.57:.62)
    const pulling=this.pullReady&&v[1]>.72&&this.drive[1]>.65&&!v[7]&&
      !changed&&this.drive[0]<threshold&&rpm>=threshold&&this.match<=0
    // A manual shift can follow a pedal lift. Prioritize the shift even
    // if an earlier pop is still sounding or the load has already fallen.
    const highShift=changed&&Math.max(this.rpm,this.drive[0],down?v[9]||0:0)>
      (this.limits?.[model]||7500)*.68
    // Use the approaching ratio on a downshift. A modest loaded change
    // can occur well before the high-RPM gate, especially with GPS input.
    const shiftRPM=Math.max(this.rpm,this.drive[0],down?v[9]||0:0)
    const fraction=shiftRPM/(this.limits?.[model]||7500)
    const shiftFire=changed&&(highShift||(down?fraction>.29:
      fraction>.31&&Math.max(this.drive[1],v[1],this.peakLoad)>.48))
    if(!rpm||!level||changed)this.shiftPop=null
    if(!rpm||level!==2||changed)this.raceCut=null
    const releases=this.shiftPops?.[model]
    if(rpm&&level&&shiftFire&&releases?.length){
      this.popIndex=this.popIndex<0?Math.floor(Math.random()*releases.length):
        (this.popIndex+1+Math.floor(Math.random()*(releases.length-1)))%releases.length
      this.shiftPop=releases[this.popIndex]
      this.popPos=-Math.round(this.rate*(down?.104:this.shiftLength*.15))
      this.popRate=[1,.98,1.055,.89,1.09,1.025,1.04,1.06,1.02,1][model]??1
      // In Race the ignition cut lands before the longer GTS afterfire.
      // Downshifts give the rev-match room to speak first.
      const cuts=this.raceCuts?.[model]
      if(level===2&&cuts?.length){
        this.raceCut=cuts[this.popIndex%cuts.length]
        this.racePos=-Math.round(this.rate*(down?.118:.012))
        const energy=Math.min(1,fraction*1.22)
        this.raceGain=(down?(model>=4?1.27:1.13):1.42)*(.52+.48*energy)
        this.popPos=-Math.round(this.rate*(down?.179:.067))
      }
      this.popEnd=Math.min(this.shiftPop.length,this.rate*(down?(level===2?.455*Math.min(1,this.popRate):.365):(level===2?.342:.225)))
      this.popGain=(level===2?(down?1.18:1.08):.71)*(.61+.39*Math.min(1,fraction))*([1,.97,.91,.98,1.29,1.28,1.18,1.15,1.05,1][model]??1)
    }
    // A new gear or throttle application cancels the remaining coast
    // events. Only a real lift arms them, never a downshift by itself.
    if(!level||!rpm||changed||v[1]>.37&&!lifted)this.overrun=0
    if(level&&rpm&&lifted&&fastLift&&!changed&&this.rpm>this.limits?.[model]*.49){
      this.overrun=level===2?1.36:.81
      this.waitPop=this.interval*(1.35+.47*Math.random())
    }
    if(!level||!rpm){this.burst=0;this.hit=null}
    else if(pulling&&!this.hit&&this.burst<=0){
      this.pullReady=false
      this.pull=true
      this.burst=.10
      this.next=.008
      this.strength=level===2?.59:.40
    }
    else if(shiftFire||(!changed&&lifted&&fastLift&&this.rpm>2450)){
      // Keep the actual decay. Never stamp a fixed number of percussion
      // hits over the downshift, or cut the engine level to make room.
      if(shiftFire||(!this.hit&&this.burst<=0)){
        this.pull=changed&&!down
        this.burst=.35
        this.next=down?.16:changed?this.shiftLength*.38:.065
        const intensity=Math.min(1,Math.max(this.rpm,v[9]||0)/(this.limits?.[model]||7500))
        this.strength=(level===2?.88:.57)*(.62+.42*intensity)*this.accent*(changed?.54:.93)
      }
    }
    if(!rpm){
      this.run=null
      this.runMix=this.usedRuns=0
    }else if(this.runs?.[model]?.length){
      const f=rpm/this.limits[model]
      const rising=v[1]>.62&&!lifted
      const coasting=v[1]<.15
      if(changed||lifted||this.drive[1]<.35&&v[1]>=.35)this.usedRuns=0
      if(this.run){
        if(changed||v[7]||v[6]||(this.run.rising?v[1]<.35:v[1]>.25))this.runExit=true
      }else if(!changed&&!v[7]&&!v[6]&&this.match<=0&&this.cut<=0&&this.drive[0]&&
               (rising&&rpm>this.drive[0]||coasting&&rpm<this.drive[0])){
        this.startRun(f,rising,v[8]||0)
      }
    }
    this.drive=v
  }
  startRun(f,rising,gear){
    const runs=this.runs[this.model]
    let best=0
    for(let i=0;i<runs.length;i++){
      const run=runs[i],trace=run.trace
      // The launch, short second-gear sweep and longer upper-gear
      // sweep in the GTS recording climb at different rates.
      if(this.model===0&&i!==Math.min(gear,2))continue
      if(rising!==run.rising||(this.usedRuns&(1<<i)))continue
      const dir=rising?1:-1
      if((f-trace[0])*dir<0||(trace.at(-1)-f)*dir<.06)continue
      let k=0
      while(k<trace.length-2&&(f-trace[k+1])*dir>0)k++
      // Near onset, keep the first cycles even if the recorded rev dips briefly.
      const offset=Math.abs(f-trace[0])<.01?0:(k+(f-trace[k])/(trace[k+1]-trace[k]))/(trace.length-1)
      const remaining=(1-offset)*run.data.length
      if(remaining<best||remaining<this.rate*.18)continue
      best=remaining
      this.run=run
      this.runPos=offset*(run.data.length-1)
      this.runExit=false
      this.runMix=0
      this.runEnergy=.205**2
      this.runIndex=i
    }
    if(best)this.usedRuns|=1<<this.runIndex
  }
  followRun(engine,f,dt){
    const {data,trace}=this.run
    const index=this.runPos*(trace.length-1)/(data.length-1)
    const k=Math.min(trace.length-2,Math.floor(index))
    const pitch=trace[k]+(trace[k+1]-trace[k])*(index-k)
    const ratio=f/pitch
    if(ratio<.72||ratio>1.35)this.runExit=true
    // Crossfade out before the end or when road speed departs from
    // the recorded sweep. Never replay the same attack in a gear.
    const tail=(data.length-this.runPos)*dt/1.35
    const target=this.runExit?0:Math.min(.94,tail/.145)
    const reverseExit=this.runExit&&((!this.run.rising&&this.drive[1]>.22)||(this.run.rising&&this.drive[1]<.22))
    const exitRate=reverseExit?14:7
    this.runMix+=Math.max(-dt*exitRate,Math.min(dt*4.5,target-this.runMix))
    const mix=Math.max(0,Math.min(this.runMix,tail/.035))
    let x=this.interpolate(data,this.runPos)
    this.runEnergy+=(x*x-this.runEnergy)*dt*60
    x*=Math.max(.65,Math.min(1.65,.205/Math.sqrt(.0001+this.runEnergy)))
    this.runPos+=Math.max(.72,Math.min(1.35,ratio))
    if(this.runPos>=data.length-1||this.runExit&&mix<=0)this.run=null
    const angle=mix*Math.PI*.5
    return engine*Math.cos(angle)+x*Math.sin(angle)
  }
  // Blend two RPM neighbours per lane, combining shared cuts before reading.
  weight(lane,f,amount){
    if(amount<=0)return
    let j=0
    while(j<lane.length-2&&f>lane[j+1][0])j++
    const a=lane[j],b=lane[j+1]
    const u=Math.max(0,Math.min(1,(f-a[0])/(b[0]-a[0])))
    const w=u*u*(3-2*u)
    this.weights[a[1]]+=amount*(1-w)
    this.weights[b[1]]+=amount*w
  }
  interpolate(x,p){
    const j=p|0,t=p-j
    const a=x[j>0?j-1:0],b=x[j],c=x[Math.min(j+1,x.length-1)],d=x[Math.min(j+2,x.length-1)]
    return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
  }
  read(layer,i,fraction){
    const {data,overlap,paths}=layer
    const p=this.positions[i],start=data.length-overlap
    let sample=this.interpolate(data,p)
    const step=Math.max(.43,Math.min(2.35,fraction/layer.anchor))
    let next=p+step
    if(p>=start){
      const offset=paths[layer.path][0],rho=paths[layer.path][1]
      const u=(p-start)/overlap,w=u*u*(3-2*u)
      const incoming=this.interpolate(data,offset+p-start)
      // Preserve energy without boosting strongly correlated waveforms.
      sample=(sample+(incoming-sample)*w)/Math.sqrt(1-2*(1-rho)*w*(1-w))
    }
    if(next>=data.length){
      next=paths[layer.path][0]+next-start
      if(paths.length>1)layer.path=(layer.path+1+Math.floor(Math.random()*(paths.length-1)))%paths.length
    }
    this.positions[i]=next
    return sample
  }
  fill(left,right){
    const [rpm,load,model,,,,limiter,,,,cabin=false,volume=.35]=this.drive
    const focus=this.edge*(.70+.72*volume)
    if(!this.cars?.[model]||!rpm){left.fill(0);right.fill(0);return}
    const layers=this.cars[model],dt=1/this.rate
    for(let i=0;i<left.length;i++){
      this.rpm+=(rpm-this.rpm)*dt*(this.cut>0?64:32)
      this.load+=(load-this.load)*dt*(load>this.load?14:11)
      this.peakLoad+=(load-this.peakLoad)*dt*(load>this.peakLoad?30:2.8)
      // Slightly vary timing at steady throttle without moving the gauge.
      if((this.driftTimer-=dt)<=0){
        this.driftTarget=(Math.random()-.5)*.009
        this.driftTimer=.12+Math.random()*.23
      }
      this.drift+=(this.driftTarget-this.drift)*dt*12
      const f=this.rpm/this.limits[model]*(1+this.drift)
      this.match-=dt
      this.softShift=Math.max(0,this.softShift-dt)
      let blip=0
      if(this.match>0){
        const elapsed=.24-this.match
        blip=elapsed<.06?Math.sin(Math.PI*.5*elapsed/.06):Math.pow(Math.max(0,this.match/.18),1.6)
      }
      const softDip=this.softShift>0?Math.sin(Math.PI*this.softShift/.13):0
      const throttle=Math.max(this.load*(1-.32*softDip),blip*.82*this.matchStrength)
      if(this.drive[13]===undefined){
        if(throttle>.52&&f>.32)this.heat=Math.min(1,this.heat+dt*(.45+.55*throttle)*.85)
        else this.heat=Math.max(0,this.heat-dt*.32)
      }
      this.cabin+=(+cabin-this.cabin)*dt*37
      const power=motorSmoothstep(.17,.84,throttle)
      const coast=motorSmoothstep(.16,0,throttle)*motorSmoothstep(.14,.30,f)
      const lanes=this.lanes[model]
      // Read the exact same PCM through both paths while the idle gain
      // settles. Let the normal pitch tracking take over after the overlap.
      const linked=this.startup&&this.idleOffset>=0
      if(linked&&!this.startExit&&this.startPos===this.idleOffset)this.positions[0]=0
      const sync=linked&&this.startPos>=this.idleOffset&&this.positions[0]===this.startPos-this.idleOffset
      this.weights.fill(0,0,layers.length)
      this.weight(lanes[0],f,1-power-coast)
      this.weight(lanes[1],f,power)
      this.weight(lanes[2],f,coast)
      let engine=0
      for(let j=0;j<layers.length;j++){
        const w=this.weights[j]
        if(w>0)engine+=Math.sqrt(w)*this.read(layers[j],j,sync&&j===0?layers[j].anchor:f)
      }
      if(this.run)engine=this.followRun(engine,f,dt)
      // Neighbouring takes can reinforce or cancel at the same firing
      // order. Track the bed alone, before torque, accents or volume.
      // Two short integrators reject individual cylinder pulses.
      this.energy+=(engine*engine-this.energy)*dt*80
      this.average+=(this.energy-this.average)*dt*80
      const correction=Math.max(.68,Math.min(2.05,.205/Math.sqrt(.0001+this.average)))
      this.trim+=(correction-this.trim)*dt*90
      engine*=this.trim
      this.boost+=(throttle*Math.min(1,f*1.6)-this.boost)*dt*4
      this.cut-=dt
      this.burst-=dt
      this.next-=dt
      if(this.overrun>0){
        this.overrun-=dt
        this.waitPop-=dt
        if(f<.31)this.overrun=0
        if(this.waitPop<=0&&this.overrun>0&&!this.hit&&this.burst<=0){
          this.pull=true
          this.next=0
          this.burst=.04
          this.strength=this.accent*(this.drive[5]===2?.43:.27)*(.45+.55*f)*
            (.56+.44*Math.min(1,this.overrun))
          this.waitPop=this.interval*(.82+.89*Math.random())/Math.max(.55,f)
        }
      }
      if(this.burst>0&&this.next<=0){
        const attacks=(this.pull?this.pulls:this.hits)[model]
        const previous=this.lastHit
        this.lastHit=previous<0?Math.floor(Math.random()*attacks.length):
          (previous+1+Math.floor(Math.random()*(attacks.length-1)))%attacks.length
        this.hit=attacks[this.lastHit]
        this.hitGain=this.strength
        this.cursor=0
        this.burst=0
      }
      let pop=0,flare=0
      if(this.hit){
        // Blend in a brief surge of the exhaust already playing, so
        // the accent shares its RPM and follows the car's timbre.
        const t=this.cursor*dt
        flare=this.hitGain*Math.min(1,t/.012)*Math.max(0,1-t/.078)
        pop=this.hit[this.cursor++]*this.hitGain*(this.burst>0?Math.min(1,this.next/.012):1)
        if(this.cursor>=this.hit.length)this.hit=null
      }
      // The pitch drop and recorded torque return carry the shift. No
      // hard gate on shifts or redline, and no sidechain gain reduction.
      this.limitPhase=limiter?(this.limitPhase+dt*(model<2||model===8?12:9))%1:0
      const gap=this.cut>0?Math.sin(Math.PI*this.cut/this.shiftLength):0
      const loadCurve=Math.pow(throttle,1.25)
      const target=(.72+.08*f+.38*loadCurve)*(1-.13*gap-.05*softDip-.09*Math.sin(Math.PI*this.limitPhase)**2)
      const gainRate=this.gain<.55?80:this.cut>0?40:target>this.gain?11:9
      this.gain+=(target-this.gain)*dt*gainRate
      this.tone+=(engine-this.tone)*Math.min(1,(4800+f*6500+throttle*11500)*dt)
      const cabinDark=(this.tone-engine)*(.92-.48*throttle)
      const exhaustDark=(this.tone-engine)*.22*(1-Math.min(1,throttle*1.45))*(1-.4*f)
      // A brief torque interruption follows the shift, independently of
      // the accent gain. Never let the level of a pop drive the engine.
      let dry=(engine+exhaustDark*(1-this.cabin)+cabinDark*this.cabin)*this.gain*(1-.105*gap*gap)
      if(this.shiftClip){
        if(this.shiftPos>=0)dry+=this.shiftClip[this.shiftPos]*this.shiftGain
        if(++this.shiftPos>=this.shiftClip.length)this.shiftClip=null
      }
      if(this.cabin>.001&&this.spools[model]&&this.boost>.12){
        dry+=this.read(this.spools[model],layers.length,.76+.41*this.boost)*.078*(this.boost-.12)*this.cabin
      }
      if(this.release){
        dry+=this.release[this.airPos++]*this.airGain
        if(this.airPos>=this.release.length)this.release=null
      }
      if(this.blip){
        const time=this.blipPos*dt
        const fade=Math.max(0,Math.min(1,(this.attackEnd-time)/(this.attackEnd-.1)))
        const weight=this.drive[7]?fade*fade*(3-2*fade):0
        this.blend+=(weight-this.blend)*dt*60
        // Preserve power during the handoff between unrelated waveforms.
        const mix=this.blend
        dry=(dry*(1-mix)+this.blip[this.blipPos++]*1.06*mix)/Math.sqrt(1-2*mix*(1-mix))
        if(this.blipPos>=this.blip.length||(!weight&&mix<.001))this.blip=null
      }
      // Blend before tone shaping and limiting, preserving both output
      // perspectives. An early pedal input latches a short exit ramp.
      if(this.startup){
        const remaining=(this.startup.length-this.startPos)*dt
        const u=linked?Math.min(1,remaining*this.rate/(this.startup.length-this.idleOffset)):Math.min(1,remaining/.62)
        this.startWeight=Math.min(this.startWeight,u*u*(3-2*u))
        if(this.startExit)this.startWeight=Math.max(0,this.startWeight-dt/.085)
        const w=this.startWeight
        dry=(dry*(1-w)+this.startup[this.startPos++]*w)/(sync?1:Math.sqrt(1-2*w*(1-w)))
        if(!w||this.startPos===this.startup.length)this.startup=null
      }
      // Lift the recording's upper midrange under load. The control follows
      // throttle and the volume slider, never instantaneous signal peaks.
      // Keep low frequencies in check and leave the source preview alone.
      this.bass+=(dry-this.bass)*this.lowPole
      this.upper+=(dry-this.upper)*this.highPole
      // A continuous take already contains the natural change in brightness.
      const aim=focus*(this.run?1-.72*this.runMix:1)*(.10+.90*Math.pow(throttle,1.35))*(.48+.52*f)*(1-this.cabin)
      this.presence+=(aim-this.presence)*dt*11
      dry+=this.presence*(this.upper-this.bass-.08*this.bass)
      if(this.raceCut){
        const p=this.racePos
        if(p>=0){
          const elapsed=p*dt
          // Trim only the engine at the leading edge of the cut. No
          // compressor recovery or level change on the following gear.
          const notch=Math.min(1,elapsed/.008)*Math.max(0,1-elapsed/.075)
          dry=dry*(1-.32*notch)+this.interpolate(this.raceCut,p)*this.raceGain
        }
        this.racePos+=p<0?1:this.popRate
        if(this.racePos>=this.raceCut.length)this.raceCut=null
      }
      if(this.shiftPop){
        const p=this.popPos
        if(p>=0){
          const fade=Math.min(1,(this.popEnd-p)/(this.rate*.035))
          dry+=this.interpolate(this.shiftPop,p)*this.popGain*fade
        }
        this.popPos+=p<0?1:this.popRate
        if(this.popPos>=this.popEnd)this.shiftPop=null
      }
      // Preserve the recorded crackle without boosting its sharp leading edge.
      dry+=pop+flare*(.18*dry+.52*(this.upper-this.bass))
      // Exhaust is a centred, dry recording. The only output protection
      // here is a memoryless soft knee that cannot pump between hits.
      if(this.cabin<.0001){
        left[i]=right[i]=this.limit(dry)
        continue
      }
      // Damped, asymmetric early reflections. Keep direct sound centred
      // and use short decorrelated taps rather than one wide delayed copy.
      this.wall+=(dry-this.wall)*Math.min(.95,dt*11900)
      const ring=this.delay,n=ring.length,h=this.head+n,t=this.taps
      ring[this.head]=this.wall
      this.head=(this.head+1)%n
      const centre=dry+.085*ring[(h-t[2])%n]
      const l=centre+.14*ring[(h-t[0])%n]-.065*ring[(h-t[4])%n]
      const r=centre+.13*ring[(h-t[1])%n]-.055*ring[(h-t[3])%n]
      left[i]=this.limit(dry+(l-dry)*this.cabin)
      right[i]=this.limit(dry+(r-dry)*this.cabin)
    }
  }
  limit(x){
    const a=Math.abs(x)
    return a<.62?x:Math.sign(x)*(.62+.255*Math.tanh((a-.62)/.255))
  }
}
if (typeof AudioWorkletProcessor !== 'undefined') {
  registerProcessor('engine-synth',class extends AudioWorkletProcessor {
    constructor(){
      super()
      this.motor = new EngineSynth(sampleRate)
      this.port.onmessage = e=>this.motor.set(e.data)
    }
    process(_,outputs){
      this.motor.fill(outputs[0][0],outputs[0][1])
      return true
    }
  })
}
if (typeof module!=='undefined') module.exports=EngineSynth
