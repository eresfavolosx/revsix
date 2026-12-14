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
    this.altAnchor=null
    this.grade=null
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
    if(point&&Number.isFinite(c.altitude)&&(!Number.isFinite(c.altitudeAccuracy)||c.altitudeAccuracy<=25)){
      if(!this.altAnchor||t-this.altAnchor.t>15000){
        this.altAnchor={point,alt:c.altitude,t}
      }else{
        const altSpan=displacement(this.altAnchor.point,point).distance
        if(altSpan>=29.5){
          const slope=(c.altitude-this.altAnchor.alt)/altSpan
          if(Math.abs(slope)<=.25){
            this.grade=this.grade===null?slope:this.grade+(slope-this.grade)*.45
          }
          this.altAnchor={point,alt:c.altitude,t}
        }
      }
    }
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
    this.gps={x,y:longitudinal,t,turn,grade:this.grade}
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
    this.fusedSpeed=0
    this.fusedAccel=0
    this.jerk=0
    this.yawRate=0
    this.pitchRate=0
    this.grade=0
    this.fusedReady=false
    this.vMs=0
    this.bias=0
    this.prevLongG=0
    this.fwdAxis=null
    this.alignSum=[0,0,0]
    this.alignCount=0
    this.stillMs=0
    this.lastGpsTime=0
    this.lastGpsSpeed=0
    this.lastGpsAccelMs2=0
    this.lastGpsTurn=0
    this.pitchZero=null
    this.orientation=null
  }
  feedOrientation(alpha,beta,gamma){
    if(!Number.isFinite(beta)||!Number.isFinite(gamma))return
    this.orientation={alpha:Number.isFinite(alpha)?alpha:0,beta,gamma}
    if(this.pitchZero===null&&this.vMs<.5){
      this.pitchZero=beta
      return
    }
    if(this.pitchZero!==null){
      const pitchRad=((beta-this.pitchZero)*Math.PI)/180
      const slope=Math.max(-.25,Math.min(.25,Math.tan(pitchRad)))
      this.grade+=(slope-this.grade)*.15
    }
  }
  feedGps(speedKmh,accuracy,ts,turnRate=0){
    if(!Number.isFinite(speedKmh)||!Number.isFinite(ts))return
    const vGps=Math.max(0,speedKmh)/3.6
    const dtGps=this.lastGpsTime?(ts-this.lastGpsTime)/1000:0
    if(dtGps>=.2&&dtGps<=4){
      this.lastGpsAccelMs2=(vGps-this.lastGpsSpeed)/dtGps
    }else this.lastGpsAccelMs2=0
    this.lastGpsTurn=Number.isFinite(turnRate)?turnRate:0
    if(!this.fusedReady||!this.lastGpsTime||ts-this.lastGpsTime>5000){
      this.vMs=vGps
    }else{
      const ev=vGps-this.vMs
      const acc=Number.isFinite(accuracy)?accuracy:25
      const kv=acc<=10?.65:acc<=25?.48:.32
      this.vMs=Math.max(0,this.vMs+kv*ev)
      const step=Math.max(.2,Math.min(3,dtGps))
      this.bias=Math.max(-3,Math.min(3,this.bias-(ev/4)*Math.min(1,step)))
    }
    this.fusedSpeed=this.vMs*3.6
    this.lastGpsTime=ts
    this.lastGpsSpeed=vGps
    this.fusedReady=!!this.zero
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
      if(this.lastGpsTime)this.fusedReady=true
    }
    const targetX=(x-this.zero[0])/gravity,targetY=(y-this.zero[1])/gravity
    if(Math.hypot(targetX,targetY)>2)return
    const dtMs=Math.min(150,Math.max(0,time-(this.time??time)))
    const dt=dtMs/1000
    const k=1-Math.exp(-dtMs/95)
    this.x+=(targetX-this.x)*k
    this.y+=(targetY-this.y)*k
    const rot=event.rotationRate
    if(rot&&[rot.alpha,rot.beta,rot.gamma].every(Number.isFinite)){
      const rk=dt>0?1-Math.exp(-dt/.035):1
      const rawYaw=this.flat?rot.alpha:rot.gamma
      this.yawRate+=(rawYaw-this.yawRate)*rk
      this.pitchRate+=(rot.beta-this.pitchRate)*rk
    }
    // Auto-align 3D forward unit vector during straight GPS acceleration.
    if(linear&&!this.fwdAxis&&this.lastGpsAccelMs2>1.5&&Math.abs(this.lastGpsTurn)<5){
      const mag=Math.hypot(raw.x,raw.y,raw.z)
      if(mag>.8&&mag<15){
        this.alignSum[0]+=raw.x
        this.alignSum[1]+=raw.y
        this.alignSum[2]+=raw.z
        this.alignCount++
        if(this.alignCount>=20){
          const norm=Math.hypot(...this.alignSum)
          if(norm>1)this.fwdAxis=this.alignSum.map(v=>v/norm)
        }
      }
    }
    const longMs2=linear&&this.fwdAxis
      ? raw.x*this.fwdAxis[0]+raw.y*this.fwdAxis[1]+raw.z*this.fwdAxis[2]
      : y-this.zero[1]
    const corrMs2=longMs2-this.bias
    const longG=corrMs2/gravity
    if(dt>.004){
      const rawJerk=(longG-this.prevLongG)/dt
      this.jerk+=(rawJerk-this.jerk)*(1-Math.exp(-dt/.03))
    }
    this.prevLongG=longG
    const targetAccel=corrMs2*3.6
    const tau=targetAccel<this.fusedAccel?.035:.06
    const ak=dt>0?1-Math.exp(-dt/tau):1
    this.fusedAccel+=(targetAccel-this.fusedAccel)*ak
    if(dt>0){
      this.vMs=Math.max(0,this.vMs+corrMs2*dt)
      // ZUPT: clamp speed and re-zero bias when stationary.
      if(this.lastGpsSpeed<.7&&Math.abs(corrMs2)<.35){
        this.stillMs+=dtMs
        if(this.stillMs>500){
          this.vMs=0
          this.bias+=(longMs2-this.bias)*.1
        }
      }else this.stillMs=0
      this.fusedSpeed=this.vMs*3.6
    }
    this.time=time
  }
}
class TelemetryHub {
  constructor(){
    this.socket=null
    this.provider=null
    this.status='disconnected'
    this.latest=null
    this.onStatus=null
  }
  setStatus(next){
    this.status=next
    if(typeof this.onStatus==='function')this.onStatus(next)
  }
  normalize(raw,now=Date.now()){
    if(!raw||typeof raw!=='object')return null
    const num=v=>Number.isFinite(Number(v))?Number(v):null
    const gear=typeof raw.gear==='string'&&['P','R','N','D'].includes(raw.gear.toUpperCase())?raw.gear.toUpperCase():null
    const pedalRaw=num(raw.pedal)
    const pedal=pedalRaw===null?null:(pedalRaw>1?Math.max(0,Math.min(1,pedalRaw/100)):Math.max(0,Math.min(1,pedalRaw)))
    const brake=typeof raw.brake==='boolean'?raw.brake:(num(raw.brake)!==null?num(raw.brake)>0:null)
    return {
      speed:num(raw.speed),
      pedal,
      brake,
      gear,
      latG:num(raw.latG),
      longG:num(raw.longG),
      steering:num(raw.steering),
      grade:num(raw.grade),
      ts:num(raw.ts)??now
    }
  }
  push(raw,now=Date.now()){
    const sample=this.normalize(raw,now)
    if(sample)this.latest=sample
    return sample
  }
  setProvider(fn){
    this.provider=typeof fn==='function'?fn:null
    this.setStatus(this.provider?'connected':'disconnected')
  }
  connectWebSocket(url){
    this.disconnect()
    if(typeof url!=='string'||!/^(wss:\/\/|ws:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$))/i.test(url.trim())){
      this.setStatus('error')
      return false
    }
    if(typeof WebSocket==='undefined'){this.setStatus('error');return false}
    try{
      this.setStatus('connecting')
      const ws=new WebSocket(url.trim())
      this.socket=ws
      ws.onopen=()=>{if(this.socket===ws)this.setStatus('connected')}
      ws.onmessage=e=>{
        if(this.socket!==ws)return
        try{this.push(JSON.parse(e.data),Date.now())}catch{}
      }
      ws.onerror=()=>{if(this.socket===ws)this.setStatus('error')}
      ws.onclose=()=>{if(this.socket===ws){this.socket=null;this.setStatus('disconnected')}}
      return true
    }catch{
      this.setStatus('error')
      return false
    }
  }
  disconnect(){
    if(this.socket){
      const ws=this.socket
      this.socket=null
      try{ws.close()}catch{}
    }
    this.provider=null
    this.latest=null
    this.setStatus('disconnected')
  }
  read(now=Date.now(),maxAge=2000){
    if(this.provider){
      try{
        const s=this.normalize(this.provider(now),now)
        if(s)this.latest=s
      }catch{}
    }
    if(!this.latest||now-this.latest.ts>maxAge)return null
    return this.latest
  }
}
if(typeof module!=='undefined')module.exports={TrackSession,MotionMeter,TelemetryHub,TelemetrySource:TelemetryHub}
