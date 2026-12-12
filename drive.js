// Ratios and shift thresholds are tuned for audible changes at everyday speeds.
const profiles = [
  {make:'Porsche',name:'911 GT3', spec:'4.0 L flat-six', limit:9000, idle:940, gears:[67,107,151,194,240,282,318]},
  {make:'Porsche',name:'911 Turbo', spec:'3.8 L twin-turbo flat-six', limit:7200, idle:810, gears:[59,98,144,182,224,269,300,330]},
  {make:'Porsche',name:'911 GT3 RS', spec:'4.0 L flat-six', limit:9000, idle:1060, gears:[60,96,135,176,214,254,296]},
  {make:'Nissan',name:'GT-R R34',spec:'2.6 L RB26 twin-turbo',limit:8000,idle:890,gears:[71,113,159,202,252,299]},
  {make:'Ford',name:'Mustang GT',spec:'5.0 L crossplane V8',limit:6000,idle:740,gears:[73,124,166,210]},
  {make:'Lexus',name:'LFA',spec:'4.8 L V10',limit:9000,idle:1010,gears:[83,128,172,219,270,325]},
  {make:'Porsche',name:'911 Carrera GTS',spec:'3.0 L · Fi Exhaust',limit:7500,idle:830,gears:[62,103,148,187,222,258,290,310]},
  {make:'Nissan',name:'GT-R R32',spec:'RB26 · HKS Super Drager',limit:8000,idle:900,gears:[70,115,171,225,274]},
  {make:'Ford',name:'Shelby GT500',spec:'5.4 L supercharged V8',limit:6250,idle:770,gears:[81,125,173,229,267,299]}
]
class Drive {
  constructor(model=0) {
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
  step(dt,gas,brake,rev,gps=null) {
    const car=profiles[this.model], before=this.speed
    this.age+=dt
    this.lock-=dt
    const change=(gas?(this.model===1?35:29):0) - (brake?42:0) - (gas?0:5) - .00031*before*before
    this.speed=Math.max(0,Math.min(car.gears.at(-1),gps===null?before+change*dt:before+(gps-before)*(1-Math.exp(-dt*3.6))))
    if(this.speed<.35 && !gas && !gps) this.speed=0
    if(this.manual && gps===null && gas) this.speed=Math.min(this.speed,car.gears[this.gear])
    const speed=this.speed, accel=(speed-before)/dt
    const power=gps===null?+gas:Math.min(1,Math.max(0,accel/14+(speed>2?.19:0)))
    const blip=rev && speed<1 && !gas && !brake
    const demand=blip?1:power
    if(this.load>.56 && demand<.2) this.pop++
    this.load+=(demand-this.load)*(1-Math.exp(-dt*10))
    const old=this.gear
    if(this.manual){/* Hold the selected gear. */}
    else if(speed<1) this.gear=0
    else if(this.lock<=0){
      const fraction=speed/car.gears[this.gear]
      if(fraction>.54+.42*power && this.gear<car.gears.length-1) this.gear++
      else if(this.gear>0 && speed/car.gears[this.gear-1]<.39+.1*power) this.gear--
    }
    if(old!==this.gear){this.shift++;this.lock=.32}
    const flare=1150*Math.exp(-(((this.age-.29)/.2)**2))
    const target=blip?car.limit*.985:Math.max(car.idle+flare+Math.sin(17*this.age)*15,
      speed/car.gears[this.gear]*car.limit+power*Math.max(0,1800-speed*56))
    this.rpm+=(Math.min(car.limit,target)-this.rpm)*(1-Math.exp(-dt*(blip?3.8:this.lock>.05?18:7)))
    this.rpm=Math.min(car.limit,this.rpm)
    return [this.rpm,this.load,this.model,this.shift,this.pop,this.crackle,this.rpm>=car.limit*.985 && power>.7,blip]
  }
}
class SpeedSensor {
  constructor(){
    this.last=null
    this.speed=this.time=this.seen=this.fixes=this.changes=this.peak=this.stale=0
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
      if(!Number.isFinite(now)||now<1e12||now>received+2000)now=received
    }
    if(!Number.isFinite(now)||now<=this.seen||received-now>=5500){this.stale++;return false}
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
    this.candidate=null
    if(kmh>=2.5){
      // Position uncertainty is not a speed error. Confirm coarse speed twice.
      if(coarse){
        this.candidate={now,kmh}
        if(!prior||now-prior.now>12000||Math.abs(prior.kmh-kmh)>Math.max(18,(now-prior.now)*.024))return false
      }
      this.source='reported'
      this.last=point
    }else{
      if(!point||accuracy>300)return false
      kmh=0
      if(prev&&now-prev.now<=20000){
        const dt=now-prev.now
        if(dt<650)return false
        const dx=(point.lon-prev.lon)*Math.cos(point.lat*Math.PI/180)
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
          if(uncertainty>65||now-this.time>=5500){
            const x=dx*111195/distance,y=(point.lat-prev.lat)*111195/distance
            this.candidate={now,x,y}
            if(!prior||!(prior.x*x+prior.y*y>.55)||now-prior.now>20000)kmh=0
          }
        }else{
          if(dt<1800&&this.source==='estimated')return false
          if(dt>=15000||now-this.time>=5500)this.last=point
          if(prior?.x!==undefined&&now-prior.now<=20000)this.candidate=prior
        }
      }else this.last=point
      this.source=kmh>=2.5?'estimated':'waiting'
    }
    this.time=now
    this.speed=kmh<2.5?0:kmh
    this.peak=Math.max(this.peak,this.speed)
    return true
  }
  read(now){return this.time && now-this.time<5500?this.speed:null}
}
if(typeof module!=='undefined') module.exports={Drive,profiles,SpeedSensor}
