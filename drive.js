// Ratios and shift thresholds are tuned for audible changes at everyday speeds.
const profiles = [
  {make:'Porsche',name:'911 Carrera GTS',spec:'3.0 L · Fi Exhaust',limit:7500,idle:830,gears:[62,103,148,187,222,258,290,310]},
  {make:'Porsche',name:'911 Turbo S', spec:'3.8 L · Fi Exhaust', limit:7200, idle:810, gears:[59,98,144,182,224,269,300,330]},
  {make:'Nissan',name:'GT-R R32',spec:'RB26 · HKS Super Drager',limit:8000,idle:900,gears:[70,115,171,225,274]},
  {make:'Ford',name:'Shelby GT500',spec:'5.4 L supercharged V8',limit:6250,idle:770,gears:[81,125,173,229,267,299]},
  {make:'Lexus',name:'LFA',spec:'4.8 L · V10',limit:9000,idle:900,gears:[83,127,176,226,277,325]},
  {make:'Ferrari',name:'FF',spec:'6.3 L · V12 · Fi Exhaust',limit:8250,idle:925,gears:[76,119,164,212,258,305,335]}
]
class Drive {
  constructor(model=0) {
    this.twist=this.velocity=this.torque=this.match=0
    this.previousGear=this.engage=0
    this.intent=this.steady=this.kick=0
    this.manual=false
    this.crackle=1
    this.model=model
    this.speed=this.gear=this.rpm=this.load=this.shift=this.pop=this.age=this.lock=0
  }
  shiftBy(direction) {
    const car=profiles[this.model], next=this.gear+direction
    if(!this.manual || next<0 || next>=car.gears.length || this.speed>car.gears[next]) return false
    this.gear=next
    this.shift++
    this.lock=.28
    return true
  }
  // Torsional compliance, in equivalent crank RPM. Solve the damped spring
  // analytically so that a slow display frame cannot inject energy.
  compliance(dt,torque,shift){
    const w=2*Math.PI*[6.4,6.9,4.7,4.1,5.4,6.7,5.6][this.model]
    const damping=[.61,.64,.49,.46,.54,.62,.56][this.model]
    const decay=w*damping, wd=w*Math.sqrt(1-damping*damping)
    const c=Math.cos(wd*dt), s=Math.sin(wd*dt)/wd, e=Math.exp(-decay*dt)
    const x=this.twist
    const v=this.velocity+w*((torque-this.torque)*118+shift*72)
    this.torque=torque
    this.twist=e*(x*c+(v+decay*x)*s)
    this.velocity=e*(v*c-(decay*v+w*w*x)*s)
    return this.twist
  }
  step(dt,gas,brake,rev,gps=null,measuredAccel=null) {
    const car=profiles[this.model], before=this.speed
    this.age+=dt
    this.lock-=dt
    const drag=3.4+3.7*Math.min(1,this.rpm/car.limit)
    const change=(gas?(this.model===1?35:29):0) - (brake?42:0) - (gas?0:drag) - .00031*before*before
    this.speed=Math.max(0,Math.min(car.gears.at(-1),gps===null?before+change*dt:before+(gps-before)*(1-Math.exp(-dt*3.6))))
    if(this.speed<.35 && !gas && !gps) this.speed=0
    if(this.manual && gps===null && gas) this.speed=Math.min(this.speed,car.gears[this.gear])
    const speed=this.speed
    // A one-km/h GPS correction arrives in one frame. Attenuate small
    // residuals for throttle and gear decisions only, never for the gauge.
    const confidence=gps===null?1:Math.min(1,Math.abs(gps-before)/4)
    const accel=measuredAccel??((speed-before)/dt*confidence*confidence)
    const power=gps===null?+gas:Math.min(1,Math.max(0,accel/14+(speed>2?.19:0)))
    const blip=rev && speed<1 && !gas && !brake
    const demand=blip?1:power
    if(demand>.56)this.armed=true
    if(this.armed && demand<.2){this.pop++;this.armed=false}
    this.load+=(demand-this.load)*(1-Math.exp(-dt*10))
    // Remember acceleration between GPS fixes. Give braking its own
    // shift schedule instead of upshifting each time the throttle closes.
    const slowing=brake||accel< -2.5
    this.steady=Math.abs(accel)<1.4?this.steady+dt:0
    this.intent+=(power-this.intent)*(1-Math.exp(-dt*(power>this.intent?9:1.4)))
    this.kick=power>.72?this.kick+dt:0
    const old=this.gear
    if(!this.manual){
      const fraction=speed/car.gears[old]
      const lower=old>0?speed/car.gears[old-1]:Infinity
      const cruise=this.steady>.9&&this.intent<.32
      const up=cruise?.385:.445+.435*this.intent
      const down=slowing?(brake||accel< -12?.63:.51):.29
      if(speed<1)this.gear=0
      else if(this.lock<=0||fraction>.98){
        if(fraction>.97||(!slowing&&fraction>up)){
          this.gear=Math.min(old+1,car.gears.length-1)
        }else if(lower<down||(this.kick>.13&&lower<.72&&fraction<.55)){
          this.gear--
        }
      }
    }
    if(old!==this.gear){
      this.shift++
      this.lock=slowing?.48:this.intent>.55?.34:.64
    }
    const direction=Math.sign(this.gear-this.previousGear)
    this.previousGear=this.gear
    // Loaded shifts snap into the next ratio. Leave light-throttle
    // changes smooth, and rev-match on the way down.
    if(direction){
      this.match=direction<0&&speed>10?.19:0
      this.engage=direction>0&&this.load>.48?(this.model<2?.115:.165):0
    }
    this.engage=Math.max(0,this.engage-dt)
    this.match=Math.max(0,this.match-dt)
    const matched=speed/car.gears[this.gear]*car.limit
    const blipRPM=Math.min(360,matched*.095)*Math.sin(Math.PI*this.match/.19)
    const rebound=this.compliance(dt,power-(speed>2?.17:0),direction)
    const flare=1150*Math.exp(-(((this.age-(this.flareTime??.29))/.2)**2))
    const target=blip?car.limit*.985:Math.max(car.idle+flare+Math.sin(17*this.age)*15,
      matched+blipRPM+power*Math.max(0,1800-speed*56))
    this.rpm+=(Math.min(car.limit,target+rebound)-this.rpm)*(1-Math.exp(-dt*(blip?3.8:this.engage>0?(this.model<2?35:23):this.lock>.05?18:7)))
    this.rpm=Math.min(car.limit,this.rpm)
    return [this.rpm,this.load,this.model,this.shift,this.pop,this.crackle,this.rpm>=car.limit*.985 && power>.7,blip,this.gear,matched]
  }
}
class SpeedSensor {
  constructor(){
    this.last=null
    this.speed=this.time=this.seen=this.fixes=this.changes=this.peak=this.stale=0
    this.expiry=5500
    this.interval=0
    this.accel=this.hold=this.loadTime=this.loadSpeed=0
    this.lastStamp=null
    this.source='waiting'
    this.accuracy=null
    this.candidate=null
  }
  accept({coords:c,timestamp:stamp},received=stamp){
    if(!Number.isFinite(received))return false
    // Some embedded providers use seconds or a relative clock.
    let now=stamp
    if(received>1e12){
      if(now>1e9&&now<1e10)now*=1000
      if(now>1e17)now/=1e6
      else if(now>1e14)now/=1000
      // Do not turn repeated cached relative timestamps into fresh speed.
      if(now>0&&now<1e9&&now===this.lastStamp){this.stale++;return false}
      if(!Number.isFinite(now)||now<1e12||now>received+2000)now=received
    }
    if(!Number.isFinite(now)||now<=this.seen||received-now>=5500){this.stale++;return false}
    this.lastStamp=stamp
    this.seen=now
    this.fixes++
    this.accuracy=Number.isFinite(c.accuracy)&&c.accuracy>=0?c.accuracy:null
    const accuracy=this.accuracy??150
    const point=Number.isFinite(c.latitude)&&Number.isFinite(c.longitude)&&Math.abs(c.latitude)<=90&&Math.abs(c.longitude)<=180
      ? {lat:c.latitude,lon:c.longitude,accuracy,now}:null
    const prev=this.last
    let kmh=Number.isFinite(c.speed)?c.speed*3.6:0
    if(kmh>395)return false
    const coarse=accuracy>65
    const prior=this.candidate
    if(kmh>=2.5){
      this.candidate=null
      // Position uncertainty is not a speed error. Confirm coarse speed twice.
      if(coarse){
        this.candidate={now,kmh}
        if(!Number.isFinite(prior?.kmh)||now-prior.now>12000||Math.abs(prior.kmh-kmh)>Math.max(18,(now-prior.now)*.024))return false
      }
      this.source='reported'
      this.last=point
    }else{
      if(!point||accuracy>300)return false
      if(!prev||now-prev.now>20000)this.candidate=null
      kmh=0
      if(prev&&now-prev.now<=20000){
        const dt=now-prev.now
        if(dt<650)return false
        const dx=((point.lon-prev.lon+540)%360-180)*Math.cos((point.lat+prev.lat)*Math.PI/360)
        const distance=111195*Math.hypot(dx,point.lat-prev.lat)
        const uncertainty=Math.max(accuracy,prev.accuracy)
        const threshold=Math.max(3,Math.min(uncertainty*.8,40))
        if(distance>=threshold){
          kmh=distance*3600/dt
          if(kmh>395)return false
          this.changes++
          this.last=point
          // Confirm sparse or coarse displacements with a second segment
          // in a consistent direction to reject location-provider jumps.
          if(uncertainty>65||dt>=5500){
            const x=dx*111195/distance,y=(point.lat-prev.lat)*111195/distance
            this.candidate={now,x,y}
            if(!prior||!(prior.x*x+prior.y*y>.55)||now-prior.now>20000)kmh=0
          }else this.candidate=null
        }else{
          if(dt<1800&&this.source==='estimated')return false
          if(dt>=15000||now-this.time>=5500)this.last=point
          if(prior?.x!==undefined&&now-prior.now<=20000)this.candidate=prior
        }
      }else this.last=point
      this.source=kmh>=2.5?'estimated':'waiting'
    }
    // Extend freshness only after consecutive positive speed measurements
    // at a reproducible sparse cadence. Never revive an already-old fix.
    const gap=now-this.time
    const stable=kmh>=2.5&&this.speed>=2.5&&gap>=4500&&gap<=12000
    this.expiry=stable&&Math.abs(gap-this.interval)<1500?Math.min(13500,gap+1500):5500
    this.interval=stable?gap:0
    // Estimate load from successive fixes. The display eases towards
    // each speed sample and its derivative falls to zero between updates.
    // Accumulate high-rate fixes before differentiating. Ignore a small
    // speed wobble and avoid extrapolating from sparse or stale fixes.
    const elapsed=now-this.loadTime
    if(!this.loadTime||elapsed>=550){
      const delta=kmh-this.loadSpeed
      this.accel=this.loadTime&&elapsed<=3000&&Math.abs(delta)>1.5?delta*1000/elapsed:0
      this.hold=Math.min(2300,elapsed*1.23)
      this.loadTime=now
      this.loadSpeed=kmh
    }
    this.time=now
    this.speed=kmh<2.5?0:kmh
    this.peak=Math.max(this.peak,this.speed)
    return true
  }
  acceleration(now){
    if(this.read(now)===null)return 0
    return this.accel*Math.max(0,Math.min(1,1-(now-this.time-this.hold)/420))
  }
  read(now){return this.time && now>=this.time-2000&&now-this.time<this.expiry?this.speed:null}
}
if(typeof module!=='undefined') module.exports={Drive,profiles,SpeedSensor}
