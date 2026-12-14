// Ratios and shift thresholds are tuned for audible changes at everyday speeds.
const driveClamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
const driveSmoothstep=(e0,e1,x)=>{const t=driveClamp((x-e0)/(e1-e0),0,1);return t*t*(3-2*t)}
const profiles = [
  {make:'Porsche',name:'911 Carrera GTS',spec:'3.0 L · Fi Exhaust',trans:'8-speed PDK',limit:7500,idle:830,gears:[62,103,148,187,222,258,290,310],response:1.05,shiftBias:.02,lope:8},
  {make:'Porsche',name:'911 Turbo S', spec:'3.8 L · Fi Exhaust', trans:'8-speed PDK',limit:7200, idle:810, gears:[59,98,144,182,224,269,300,330],response:.95,shiftBias:-.02,lope:8},
  {make:'Nissan',name:'GT-R R32',spec:'RB26 · HKS Super Drager',trans:'5-speed',limit:8000,idle:900,gears:[70,115,171,225,274],response:.92,shiftBias:.01,lope:11},
  {make:'Ford',name:'Shelby GT500',spec:'5.4 L supercharged V8',trans:'6-speed',limit:6250,idle:770,gears:[81,125,173,229,267,299],response:.9,shiftBias:-.04,lope:14},
  {make:'Lexus',name:'LFA',spec:'4.8 L · V10',trans:'6-speed',limit:9000,idle:900,gears:[83,127,176,226,277,325],response:1.15,shiftBias:.05,lope:7},
  {make:'Ferrari',name:'FF',spec:'6.3 L · V12 · Fi Exhaust',trans:'7-speed',limit:8250,idle:925,gears:[76,119,164,212,258,305,335],response:1.12,shiftBias:.04,lope:9},
  {make:'Lamborghini',name:'Aventador SVJ',spec:'6.5 L · V12 · Novitec',trans:'7-speed ISR',limit:8500,idle:850,gears:[85,129,176,225,274,319,350],response:1.18,shiftBias:.05,lope:8},
  {make:'BMW',name:'M5 E60',spec:'5.0 L · S85 V10',trans:'7-speed SMG',limit:8250,idle:850,gears:[66,105,152,202,250,295,320],response:1.10,shiftBias:.03,lope:8},
  {make:'Porsche',name:'911 GT3 RS',spec:'4.0 L · NA Flat-6 · Armytrix',trans:'7-speed PDK',limit:9000,idle:920,gears:[68,110,154,198,242,286,312],response:1.20,shiftBias:.05,lope:7}
]
class Drive {
  constructor(model=0) {
    this.twist=this.velocity=this.torque=this.match=0
    this.matchDuration=.24
    this.matchPeak=0
    this.previousGear=this.engage=this.shiftDip=0
    this.intent=this.steady=this.kick=0
    this.manual=false
    this.crackle=1
    this.model=model
    this.speed=this.gear=this.rpm=this.load=this.shift=this.pop=this.age=this.lock=0
    this.heat=this.liftRate=this.prevDemand=0
    this.coasting=this.cornerHold=false
    this.coldStart=true
    this.gpsHoldTime=0
    this.lastGps=null
  }
  setColdStart(flag){
    this.coldStart=!!flag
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
    const w=2*Math.PI*([6.4,6.9,4.7,4.1,5.4,6.7,6.6,5.8,7.1,5.6][this.model]??5.6)
    const damping=[.61,.64,.49,.46,.54,.62,.60,.55,.65,.56][this.model]??.56
    const decay=w*damping, wd=w*Math.sqrt(1-damping*damping)
    const c=Math.cos(wd*dt), s=Math.sin(wd*dt)/wd, e=Math.exp(-decay*dt)
    const x=this.twist
    const v=this.velocity+w*((torque-this.torque)*118+shift*72)
    this.torque=torque
    this.twist=e*(x*c+(v+decay*x)*s)
    this.velocity=e*(v*c-(decay*v+w*w*x)*s)
    return this.twist
  }
  step(dt,gas,brake,rev,gps=null,measuredAccel=null,opts={}) {
    const car=profiles[this.model], before=this.speed
    const gasLevel=typeof gas==='number'?driveClamp(gas,0,1):(gas?1:0)
    const {latG=0,turnRate=0,grade=0,jerk=0,pedal=null,gearHint=null}=opts||{}
    this.age+=dt
    this.lock-=dt
    const drag=3.4+3.7*Math.min(1,this.rpm/car.limit)
    const gasForce=gasLevel>0?(this.model===1?35:29)*Math.pow(gasLevel,1.25):0
    const change=gasForce - (brake?42:0) - (gasLevel>0?0:drag) - .00031*before*before
    if(gps===null){
      this.gpsHoldTime=0
      this.lastGps=null
      this.speed=driveClamp(before+change*dt,0,car.gears.at(-1))
    }else{
      if(gps!==this.lastGps){this.gpsHoldTime=0;this.lastGps=gps}
      else this.gpsHoldTime+=dt
      const extrap=measuredAccel!==null&&this.gpsHoldTime<.85&&gps>0
        ? driveClamp(gps+driveClamp(measuredAccel,-20,20)*Math.min(this.gpsHoldTime,.35),0,car.gears.at(-1))
        : gps
      const speedRate=extrap<before?10:7
      this.speed=driveClamp(before+(extrap-before)*(1-Math.exp(-dt*speedRate)),0,car.gears.at(-1))
    }
    if(this.speed<.35 && gasLevel<=0 && !gps) this.speed=0
    if(this.manual && gps===null && gasLevel>0) this.speed=Math.min(this.speed,car.gears[this.gear])
    const speed=this.speed
    // A one-km/h GPS correction arrives in one frame. Attenuate small
    // residuals for throttle and gear decisions only, never for the gauge.
    const confidence=gps===null?1:Math.min(1,Math.abs(gps-before)/4)
    const fallbackAccel=gps===null?(speed-before)/dt:(gps-before)*3.6*confidence*confidence
    const accel=measuredAccel??fallbackAccel
    const gradeLoad=speed>2?driveClamp(grade*2.5,-.18,.28):0
    let power
    if(pedal!==null&&Number.isFinite(pedal)){
      power=driveClamp(pedal,0,1)
    }else if(gps===null){
      power=gasLevel
    }else{
      // Smooth speed floor that drops out on coast/decel so lift-off pops never mask.
      const cruiseFloor=accel>-.5?.14*driveSmoothstep(1.5,10,speed):0
      const accelPower=accel>0?Math.pow(driveClamp(accel/14,0,1),1.08):0
      power=driveClamp(accelPower+cruiseFloor+gradeLoad,0,1)
      if(jerk<-1.5)power=Math.min(power,.08)
    }
    const blip=rev && speed<1 && gasLevel<=0 && !brake
    const demand=blip?1:power
    const rawLiftRate=(demand-this.prevDemand)/Math.max(dt,.001)
    this.liftRate=rawLiftRate<0?Math.min(rawLiftRate,this.liftRate*Math.exp(-dt*12)):rawLiftRate
    this.prevDemand=demand
    const fRpm=this.rpm/car.limit
    if(demand>.5&&fRpm>.3)this.heat=Math.min(1,this.heat+dt*(.45+.55*demand))
    else this.heat=Math.max(0,this.heat*Math.exp(-dt/3))
    if(demand>.56)this.armed=true
    if(this.armed && demand<.2){
      const rapidLift=rawLiftRate<-2.2||jerk<-1.5
      if((rapidLift&&(this.heat>.18||fRpm>.35))||jerk<-1.5)this.pop++
      this.armed=false
    }
    this.coasting=speed>2&&demand<.16&&!blip
    const loadRate=demand<this.load?18:11*(car.response??1)
    this.load+=(demand-this.load)*(1-Math.exp(-dt*loadRate))
    this.shiftDip=Math.max(0,this.shiftDip-dt)
    // Remember acceleration between GPS fixes. Give braking its own
    // shift schedule instead of upshifting each time the throttle closes.
    this.cornerHold=Math.abs(latG)>.25||Math.abs(turnRate)>12
    const slowing=brake||accel<-2.5||jerk<-1.5
    this.steady=Math.abs(accel)<1.4&&!this.cornerHold?this.steady+dt:0
    this.intent+=(power-this.intent)*(1-Math.exp(-dt*(power>this.intent?9:.95)))
    this.kick=power>.72?this.kick+dt:0
    const old=this.gear
    if(!this.manual){
      const fraction=speed/car.gears[old]
      const lower=old>0?speed/car.gears[old-1]:Infinity
      const cruise=this.steady>.9&&this.intent<.32
      const up=cruise?.385:driveClamp(.445+(car.shiftBias??0)+.435*this.intent,.36,.92)
      const down=slowing?(brake||accel<-12?.63:.51):(grade>.04?.36:.29)
      if(speed<1||(gearHint==='P'||gearHint==='N')&&speed<3)this.gear=0
      else if(this.lock<=0||fraction>.98){
        if(fraction>.97||(!slowing&&!this.cornerHold&&fraction>up)){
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
    // changes smooth, and rev-match asymmetrically on the way down.
    if(direction){
      if(direction<0&&speed>10){
        const deltaRPM=Math.max(0,speed/car.gears[this.gear]*car.limit-this.rpm)
        this.matchDuration=.24
        this.match=this.matchDuration
        const intensity=this.manual||brake||accel<-8?1:.65
        this.matchPeak=Math.min(650,Math.max(220,deltaRPM*.45))*intensity
      }else this.match=0
      this.engage=direction>0&&this.load>.48?(this.model<2||this.model===8?.115:.165):0
      this.shiftDip=direction>0&&this.load<=.48?.11:0
    }
    this.engage=Math.max(0,this.engage-dt)
    this.match=Math.max(0,this.match-dt)
    const matched=speed/car.gears[this.gear]*car.limit
    const matchElapsed=this.matchDuration-this.match
    const blipRPM=this.match>0?this.matchPeak*(matchElapsed<.06?matchElapsed/.06:Math.exp(-(matchElapsed-.06)/.09)):0
    const complianceTorque=(power-(speed>2?.15:0))*(.35+.45*power)
    const rebound=this.compliance(dt,complianceTorque,direction)
    const flareAmp=this.coldStart?1150:480
    const flareWidth=this.coldStart?.2:.14
    const flare=flareAmp*Math.exp(-(((this.age-(this.flareTime??.29))/flareWidth)**2))
    const lopeAmp=car.lope??9
    const idleLope=lopeAmp*(.55*Math.sin(7.3*this.age)+.3*Math.sin(11.9*this.age+1.1)+.15*Math.sin(19.7*this.age+2.4))
    const launchSlip=Math.pow(power,1.45)*Math.max(0,1150-speed*38)
    const target=blip?car.limit*.985:Math.max(car.idle+flare+idleLope,matched+blipRPM+launchSlip)
    const rpmRate=blip?3.8:this.engage>0?(this.model<2||this.model===8?35:23):this.lock>.05?18:target<this.rpm?10:8.5
    this.rpm+=(Math.min(car.limit,target+rebound)-this.rpm)*(1-Math.exp(-dt*rpmRate))
    this.rpm=Math.min(car.limit,this.rpm)
    const effectiveLoad=this.shiftDip>0?this.load*.68:this.load
    return [this.rpm,effectiveLoad,this.model,this.shift,this.pop,this.crackle,this.rpm>=car.limit*.985 && power>.7,blip,this.gear,matched]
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
          if(dt<900&&this.source==='estimated')return false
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
    // Estimate load from successive fixes. Commit falling/negative deltas
    // immediately with zero deadband and keep positive hold tight so lift-off
    // responds promptly instead of hanging on stale acceleration.
    const elapsed=now-this.loadTime
    if(!this.loadTime||elapsed>=200){
      const delta=kmh-this.loadSpeed
      const nextAccel=this.loadTime&&elapsed<=3000?delta*1000/elapsed:0
      const falling=nextAccel<this.accel-.1||delta<=0
      this.accel=this.loadTime&&elapsed<=3000&&(falling||delta>.8)?nextAccel:0
      this.hold=falling?Math.min(900,elapsed):Math.min(1100,elapsed*1.05)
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
    const age=now-this.time
    if(age<=this.hold)return this.accel
    return this.accel*Math.max(0,Math.min(1,1-(age-this.hold)/200))
  }
  read(now){return this.time && now>=this.time-2000&&now-this.time<this.expiry?this.speed:null}
}
if(typeof module!=='undefined') module.exports={Drive,profiles,SpeedSensor}
