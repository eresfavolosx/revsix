// Recorded samples only. The main thread decodes the bank once at the output rate.
class EngineSynth {
  constructor(rate){
    this.rate=rate
    this.drive=[0,0,0,0,0,0]
    this.rpm=this.load=this.cut=this.burst=this.next=this.head=0
    this.delay=new Float32Array(Math.round(rate*.011))
    this.positions=new Float64Array(5)
    this.hit=null
    this.model=-1
  }
  set(v){
    if(v.pcm){
      const slice=([start,length])=>v.pcm.subarray(Math.round(start*this.rate),Math.round((start+length)*this.rate))
      this.cars=v.cars.map(c=>c.layers.map(([rpm,start,len])=>({rpm,data:slice([start,len])})))
      this.limits=v.limits
      this.hits=v.cars.map(c=>c.hits.map(slice))
      this.revs=v.cars.map(c=>c.rev?slice(c.rev):null)
      return
    }
    const [rpm,,model,shift,pop,level]=v
    if(model!==this.model){
      this.blip=null
      this.tone=0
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
    if(changed)this.cut=.105
    if(!level||!rpm){this.burst=0;this.hit=null}
    else if((changed||(model===this.drive[2]&&pop!==this.drive[4]))&&this.rpm>2450){
      this.burst=changed?.1:level===2?.46:.23
      this.next=.025+Math.random()*.04
    }
    this.drive=v
  }
  read(layer,i,fraction){
    const data=layer.data
    const p=this.positions[i]%data.length, j=p|0
    this.positions[i]=p+Math.max(.54,Math.min(1.56,fraction/layer.rpm))
    return data[j]+(data[(j+1)%data.length]-data[j])*(p-j)
  }
  fill(left,right){
    const [rpm,load,model,,,level,limiter]=this.drive
    if(!this.cars||!rpm){left.fill(0);right.fill(0);return}
    const layers=this.cars[model],dt=1/this.rate
    for(let i=0;i<left.length;i++){
      this.rpm+=(rpm-this.rpm)*dt*32
      this.load+=(load-this.load)*dt*18
      const f=this.rpm/this.limits[model]
      let j=0
      while(j<layers.length-2 && f>layers[j+1].rpm)j++
      const a=layers[j],b=layers[j+1]
      const u=Math.max(0,Math.min(1,(f-a.rpm)/(b.rpm-a.rpm)))
      const fade=u*u*(3-2*u)
      const engine=this.read(a,j,f)*Math.sqrt(1-fade)+this.read(b,j+1,f)*Math.sqrt(fade)
      this.cut-=dt
      this.burst-=dt
      this.next-=dt
      if(this.burst>0&&this.next<=0){
        const attacks=this.hits[model]
        this.hit=attacks[Math.floor(Math.random()*attacks.length)]
        this.cursor=0
        this.pitch=.95+Math.random()*.09
        this.strength=(level===2?.69:.34)*(.6+.4*Math.random())
        this.next=.125+Math.random()*.14
      }
      let pop=0
      if(this.hit){
        pop=this.hit[this.cursor|0]*this.strength
        this.cursor+=this.pitch
        if(this.cursor>=this.hit.length)this.hit=null
      }
      const target=(.69+.42*f+.56*this.load)*(this.cut>0?.32:limiter?.83:1)
      this.gain+=(target-this.gain)*dt*72
      // Throttle lift softens the bright upper exhaust harmonics while the
      // fundamental continues to follow road speed through the selected gear.
      this.tone+=(engine-this.tone)*Math.min(1,(5600+f*9000+this.load*16800)*dt)
      let dry=(this.tone+(engine-this.tone)*(.21+.72*this.load))*this.gain+pop
      if(this.blip){
        const leftInClip=(this.blip.length-this.blipPos)*dt
        const weight=this.drive[7]?Math.min(1,leftInClip/.13):0
        this.blend+=(weight-this.blend)*dt*60
        const mix=Math.min(this.blend,leftInClip/.025)
        dry+=(this.blip[this.blipPos++]*1.22-dry)*mix
        if(this.blipPos>=this.blip.length||(!this.drive[7]&&this.blend<.001))this.blip=null
      }
      const echo=this.delay[this.head]
      this.delay[this.head]=dry
      this.head=(this.head+1)%this.delay.length
      left[i]=.96*Math.tanh(dry+.12*echo)
      right[i]=.96*Math.tanh(.89*dry+.24*echo)
    }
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
