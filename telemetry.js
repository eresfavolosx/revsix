'use strict'
// Positions and elapsed times stay in memory. All speeds here are m/s.
const gravity=9.80665
function displacement(a,b){
  const east=((b.lon-a.lon+540)%360-180)*111195*Math.cos((a.lat+b.lat)*Math.PI/360)
  const north=(b.lat-a.lat)*111195
  return {east,north,distance:Math.hypot(east,north)}
}
class TrackSession {
  constructor(laps=false){
    this.laps=laps
    this.distance=this.top=this.count=0
    this.peak={accel:null,brake:null,side:null}
    this.history=[]
  }
  sample(x,y,source){
    if(!Number.isFinite(x)||Math.abs(x)>2)x=null
    if(!Number.isFinite(y)||Math.abs(y)>2)y=null
    if(x!==null)this.peak.side=Math.max(this.peak.side,Math.abs(x))
    if(y!==null){
      this.peak.accel=Math.max(this.peak.accel,y)
      this.peak.brake=Math.max(this.peak.brake,-y)
    }
    if(this.current?.source!==source)this.history=[]
    this.current={x,y,source}
    if(x===null&&y===null)this.history=[]
    else{
      this.history.push([x??0,y??0])
      if(this.history.length>17)this.history.shift()
    }
  }
  simulate(speed,dt){
    const v=speed/3.6
    this.distance+=v*dt
    this.top=Math.max(this.top,v)
    this.sample(null,(v-(this.lastV??0))/dt/gravity,'Simulated')
    this.lastV=v
  }
  fix(sensor,c){
    const t=sensor.time,v=sensor.speed/3.6
    const prev=this.prev,dt=(t-prev?.t)/1000
    if(prev&&dt<.45)return
    const good=sensor.accuracy!==null&&sensor.accuracy<=25
    const point=good&&sensor.last?.now===t?sensor.last:null
    const reported=sensor.source==='reported'
    const next={v,t,point,reported,good}
    this.prev=next
    this.top=Math.max(this.top,v)
    this.gps=null
    const delta=prev?.point&&point?displacement(prev.point,point):null
    if(v>=5&&good){
      if(reported&&Number.isFinite(c.heading)&&c.heading>=0&&c.heading<360){
        next.heading=c.heading*Math.PI/180
        next.kind='heading'
      }else if(delta&&dt<=2.5&&delta.distance>Math.max(8,2*point.accuracy,2*prev.point.accuracy)&&delta.distance<dt*110){
        next.heading=Math.atan2(delta.east,delta.north)
        next.kind='course'
      }
    }
    if(!prev||dt>3||!good||!prev.good){
      this.interruptLap()
      return
    }
    const mean=(v+prev.v)/2
    const y=(v-prev.v)/dt/gravity
    if(Math.abs(y)>1.6||delta&&delta.distance>dt*110+point.accuracy+prev.point.accuracy){
      this.interruptLap()
      return
    }
    this.distance+=mean*dt
    let x=null,turn=null
    if(next.kind&&prev.kind===next.kind){
      const change=next.heading-prev.heading
      const angle=Math.atan2(Math.sin(change),Math.cos(change))
      if(Math.abs(angle)<Math.PI/2&&Math.abs(mean*angle/dt/gravity)<=2){
        x=mean*angle/dt/gravity
        turn=angle*180/Math.PI/dt
      }
    }
    // Avoid a false braking spike when position estimates drop out.
    const longitudinal=reported===prev.reported&&v>0&&prev.v>0?y:null
    this.gps={x,y:longitudinal,t,turn}
    if(this.laps)this.crossing(prev,next)
  }
  interruptLap(){
    this.start=null
    this.away=false
  }
  crossing(prev,next){
    const {point,t,v,heading}=next
    if(!point||!prev.point||point.accuracy>12||prev.point.accuracy>12||t-prev.t>2200){
      this.interruptLap()
      return
    }
    if(!this.gate){
      if(v<5||!Number.isFinite(heading))return
      this.gate={point,s:Math.sin(heading),c:Math.cos(heading)}
      this.start=t
      return
    }
    const {point:origin,s,c}=this.gate
    const a=displacement(origin,prev.point),b=displacement(origin,point)
    if(b.distance>75)this.away=true
    const before=a.east*s+a.north*c,after=b.east*s+b.north*c
    if(!this.away||before>=0||after<0||v<3||after-before<2)return
    const f=-before/(after-before)
    const offset=(a.east+(b.east-a.east)*f)*c-(a.north+(b.north-a.north)*f)*s
    if(Math.abs(offset)>20)return
    const time=prev.t+f*(t-prev.t)
    if(this.start!=null){
      if(time-this.start<15000)return
      this.lastLap=time-this.start
      this.best=Math.min(this.best??Infinity,this.lastLap)
      this.count++
    }
    this.start=time
    this.away=false
  }
}
class MotionMeter {
  constructor(flat){
    this.flat=flat
    this.values=[]
  }
  read(event,time){
    const a=event.acceleration
    const linear=[a?.x,a?.y,a?.z].every(Number.isFinite)
    const raw=linear?a:event.accelerationIncludingGravity
    if(![raw?.x,raw?.y,raw?.z].every(Number.isFinite))return
    const x=raw.x,y=this.flat?raw.y:-raw.z
    if(this.linear!==undefined&&linear!==this.linear)return
    this.linear=linear
    if(!this.zero){
      this.values.push([x,y,time])
      if(this.values.length<8||time-this.values[0][2]<800)return
      const average=i=>this.values.reduce((sum,v)=>sum+v[i],0)/this.values.length
      const base=[average(0),average(1)]
      if(this.values.some(v=>Math.hypot(v[0]-base[0],v[1]-base[1])>.55)){
        this.values=[]
        return
      }
      this.zero=base
      this.x=this.y=0
    }
    const targetX=(x-this.zero[0])/gravity,targetY=(y-this.zero[1])/gravity
    if(Math.hypot(targetX,targetY)>2)return
    const k=1-Math.exp(-Math.min(150,time-(this.time??time))/95)
    this.x+=(targetX-this.x)*k
    this.y+=(targetY-this.y)*k
    this.time=time
  }
}
if(typeof module!=='undefined')module.exports={TrackSession,MotionMeter}
