// Ratios and shift thresholds are tuned for audible changes at everyday speeds.
const profiles = [
  {make:'Porsche',name:'911 GT3', spec:'4.0 L flat-six', limit:9000, idle:940, gears:[67,107,151,194,240,282,318]},
  {make:'Porsche',name:'911 Turbo S', spec:'3.8 L twin-turbo flat-six', limit:7200, idle:810, gears:[59,98,144,182,224,269,300,330]},
  {make:'Porsche',name:'911 GT3 RS', spec:'4.0 L flat-six', limit:9000, idle:1060, gears:[60,96,135,176,214,254,296]},
  {make:'Toyota',name:'Supra Mk IV',spec:'3.0 L 2JZ twin-turbo',limit:7000,idle:850,gears:[68,112,157,205,255,290]},
  {make:'Nissan',name:'GT-R R34',spec:'2.6 L RB26 twin-turbo',limit:8000,idle:890,gears:[71,113,159,202,252,299]},
  {make:'Mazda',name:'RX-7 FD',spec:'1.3 L twin-rotor',limit:8000,idle:980,gears:[64,106,158,217,254]},
  {make:'Honda',name:'NSX',spec:'3.0 L VTEC V6',limit:8000,idle:820,gears:[75,123,171,219,270]},
  {make:'Ford',name:'Mustang GT',spec:'4.9 L crossplane V8',limit:6000,idle:740,gears:[73,124,166,210]},
  {make:'Lexus',name:'LFA',spec:'4.8 L V10',limit:9000,idle:1010,gears:[83,128,172,219,270,325]}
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
    return [this.rpm,this.load,this.model,this.shift,this.pop,this.crackle,this.rpm>=car.limit*.985 && power>.7]
  }
}
class SpeedSensor {
  constructor(){this.last=null;this.speed=0;this.time=0}
  accept({coords:c,timestamp:now}){
    if(!(c.accuracy<=65) || now<=this.time) return false
    let kmh=c.speed==null || c.speed<0 ? null : c.speed*3.6
    if(kmh===null){
      const prev=this.last
      if(!prev || now-prev.now>10000){this.last={c,now};return false}
      if(now-prev.now<800) return false
      const dx=(c.longitude-prev.c.longitude)*Math.cos(c.latitude*Math.PI/180)
      const meters=111195*Math.hypot(dx,c.latitude-prev.c.latitude)
      kmh=meters<Math.max(2,.65*Math.max(c.accuracy,prev.c.accuracy))?0:meters*3600/(now-prev.now)
      if(!kmh && now-prev.now<3000) return false
    }
    this.last={c,now}
    if(!Number.isFinite(kmh) || kmh>395) return false
    this.time=now
    this.speed=kmh<2.5?0:kmh
    return true
  }
  read(now){return this.time && now-this.time<5500?this.speed:null}
}
if(typeof module!=='undefined') module.exports={Drive,profiles,SpeedSensor}
