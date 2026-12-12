// Recorded samples only. The main thread decodes the bank once at the output rate.
class EngineSynth {
  constructor(rate){
    this.rate=rate
    this.drive=[0,0,0,0,0,0]
    this.rpm=this.load=this.cut=this.burst=this.next=this.head=0
    this.delay=new Float32Array(Math.round(rate*.018))
    this.taps=[.0031,.0047,.0084,.0127,.0163].map(t=>Math.round(rate*t))
    this.weights=new Float64Array(16)
    this.positions=new Float64Array(16)
    this.drift=this.driftTarget=this.driftTimer=0
    this.lastHit=-1
    this.duck=0
    this.hit=null
    this.model=-1
  }
  set(v){
    if(v.pcm){
      const slice=([start,length])=>v.pcm.subarray(Math.round(start*this.rate),Math.round((start+length)*this.rate))
      const makeLayer=([rpm,start,len,overlap,paths,anchor])=>({
        rpm,anchor,data:slice([start,len]),overlap:Math.round(overlap*this.rate),
        paths:paths.map(([offset,correlation])=>[Math.round(offset*this.rate),correlation]),path:0
      })
      this.cars=v.cars.map(c=>c.layers.map(makeLayer))
      this.spools=v.cars.map(c=>c.spool?makeLayer(c.spool):null)
      this.limits=v.limits
      this.lanes=v.cars.map(c=>c.lanes)
      this.air=v.cars.map(c=>c.releases?.map(slice))
      this.hits=v.cars.map(c=>c.hits.map(slice))
      this.revs=v.cars.map(c=>c.rev?slice(c.rev):null)
      return
    }
    const [rpm,,model,shift,pop,level]=v
    if(model!==this.model){
      this.blip=null
      this.tone=this.duck=this.wall=this.envelope=this.rpm=this.load=0
      this.boost=this.limitPhase=this.match=this.impulse=0
      this.release=null
      this.lastHit=-1
      this.model=model
      this.positions.fill(0)
      this.delay.fill(0)
      this.hit=null
      this.burst=this.cut=this.gain=0
    }
    // A stationary rev begins with the actual exhaust attack, at its original speed.
    if(!rpm)this.blip=null
    if(v[7]&&!this.drive[7]&&this.revs?.[model]){
      this.blip=this.revs[model]
      this.blipPos=0
      this.blend=0
    }
    const changed=shift!==this.drive[3]&&model===this.drive[2]
    const down=changed&&v[8]<this.drive[8]
    const lifted=model===this.drive[2]&&pop!==this.drive[4]
    const hard=this.drive[1]>.48
    if(changed){
      this.cut=down?0:model<2?.078:.135
      this.match=down?.18:0
    }
    // Use the recorded pressure release only on a loaded Turbo S lift.
    const air=this.air?.[model]
    if(air&&this.boost>.36&&(lifted||(changed&&!down&&hard))&&!this.drive[7]){
      this.release=air[Math.floor(Math.random()*air.length)]
      this.airPos=0
      this.airGain=this.boost*(lifted?.28:.115)
      this.boost*=.28
    }
    if(!rpm){
      this.release=null
      this.tone=this.wall=this.envelope=this.duck=0
      this.rpm=this.boost=this.gain=this.match=this.cut=this.load=0
      this.delay.fill(0)
    }
    if(!level||!rpm){this.burst=0;this.hit=null}
    else if((lifted||down||(changed&&(hard||v[1]>.48)))&&
            (down?Math.max(this.rpm,v[9]||0)>this.limits[model]*.335:this.rpm>2450)){
      // Blip first, then a strong attack followed by smaller afterfires.
      // Leave time for the transient to decay before the next ignition.
      this.remaining=down?(level===2?4:2):changed?1:level
      this.burst=down?.71:changed?.14:.42
      this.next=down?.123+Math.random()*.033:.023+Math.random()*.032
      const energy=down?Math.min(1,(v[9]||this.rpm)/this.limits[model]):0
      this.impulse=(down?.55+1.16*energy:changed?.76:1)*[1,.88,1,.92][model]
    }
    this.drive=v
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
    const [rpm,load,model,,,level,limiter]=this.drive
    if(!this.cars||!rpm){left.fill(0);right.fill(0);return}
    const layers=this.cars[model],dt=1/this.rate
    for(let i=0;i<left.length;i++){
      this.rpm+=(rpm-this.rpm)*dt*32
      this.load+=(load-this.load)*dt*18
      // Slightly vary timing at steady throttle without moving the gauge.
      if((this.driftTimer-=dt)<=0){
        this.driftTarget=(Math.random()-.5)*.009
        this.driftTimer=.12+Math.random()*.23
      }
      this.drift+=(this.driftTarget-this.drift)*dt*12
      const f=this.rpm/this.limits[model]*(1+this.drift)
      this.match-=dt
      const blip=this.match>0?Math.sin(Math.PI*this.match/.18):0
      const throttle=Math.max(this.load,blip*.61)
      const power=Math.max(0,Math.min(1,(throttle-.2)/.65))
      const coast=Math.max(0,1-throttle/.18)*Math.max(0,Math.min(1,(f-.15)*6))
      const lanes=this.lanes[model]
      this.weights.fill(0,0,layers.length)
      this.weight(lanes[0],f,1-power-coast)
      this.weight(lanes[1],f,power)
      this.weight(lanes[2],f,coast)
      let engine=0
      for(let j=0;j<layers.length;j++){
        if(this.weights[j]>0)engine+=Math.sqrt(this.weights[j])*this.read(layers[j],j,f)
      }
      this.boost+=(throttle*Math.min(1,f*1.6)-this.boost)*dt*4
      this.cut-=dt
      this.burst-=dt
      this.next-=dt
      if(this.burst>0&&this.next<=0){
        const attacks=this.hits[model]
        const previous=this.lastHit
        this.lastHit=previous<0?Math.floor(Math.random()*attacks.length):
          (previous+1+Math.floor(Math.random()*(attacks.length-1)))%attacks.length
        this.hit=attacks[this.lastHit]
        this.cursor=0
        this.pitch=.76+Math.random()*.24
        this.strength=(level===2?1.58:.92)*this.impulse*(.86+.14*Math.random())
        this.impulse*=.69+.13*Math.random()
        this.next=.123+Math.random()*.059
        if(--this.remaining===0)this.burst=0
      }
      let pop=0
      if(this.hit){
        pop=this.interpolate(this.hit,this.cursor)*this.strength*Math.min(1,Math.max(0,(.093-this.cursor*dt)/.028))
        this.cursor+=this.pitch
        if(this.cursor>=this.hit.length)this.hit=null
      }
      // Pulse the cut at the limiter. Avoid a fixed tone or a hard gate.
      this.limitPhase=limiter?(this.limitPhase+dt*(model<2?12:9))%1:0
      const target=(.55+.33*f+.64*throttle-.075*coast)*
        (this.cut>0?.36:limiter&&this.limitPhase<.33?.48:1)
      this.gain+=(target-this.gain)*dt*94
      const bright=.045+.53*throttle
      this.tone+=(engine-this.tone)*Math.min(1,(5000+f*7000+throttle*12100)*dt)
      let dry=(this.tone+(engine-this.tone)*bright)*this.gain
      if(this.spools[model]&&this.boost>.12){
        dry+=this.read(this.spools[model],layers.length,.76+.41*this.boost)*.078*(this.boost-.12)
      }
      if(this.release){
        dry+=this.release[this.airPos++]*this.airGain
        if(this.airPos>=this.release.length)this.release=null
      }
      if(this.blip){
        const leftInClip=(this.blip.length-this.blipPos)*dt
        const weight=this.drive[7]?Math.min(1,leftInClip/.13):0
        this.blend+=(weight-this.blend)*dt*60
        const mix=Math.min(this.blend,leftInClip/.025)
        dry+=(this.blip[this.blipPos++]*1.22-dry)*mix
        if(this.blipPos>=this.blip.length||(!this.drive[7]&&this.blend<.001))this.blip=null
      }
      // Give each attack room without changing the master volume.
      const reduction=Math.min(.34,Math.abs(pop)*1.15)
      this.duck+=(reduction-this.duck)*Math.min(1,dt*(reduction>this.duck?1800:32))
      dry=dry*(1-this.duck)+pop
      // Damped, asymmetric early reflections. Keep direct sound centred
      // and use short decorrelated taps rather than one wide delayed copy.
      this.wall+=(dry-this.wall)*Math.min(.95,dt*11900)
      const ring=this.delay,n=ring.length,h=this.head+n,t=this.taps
      ring[this.head]=this.wall
      this.head=(this.head+1)%n
      const centre=dry+.085*ring[(h-t[2])%n]
      const l=centre+.14*ring[(h-t[0])%n]-.065*ring[(h-t[4])%n]
      const r=centre+.13*ring[(h-t[1])%n]-.055*ring[(h-t[3])%n]
      // Linked peak detector, fast attack, slow recovery, bounded soft knee.
      const peak=Math.max(Math.abs(l),Math.abs(r))
      this.envelope+=(peak-this.envelope)*dt*(peak>this.envelope?780:10)
      const gain=1/Math.sqrt(1+1.25*Math.max(0,this.envelope-.53))
      left[i]=this.limit(l*gain)
      right[i]=this.limit(r*gain)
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
