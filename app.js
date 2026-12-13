'use strict'
const $=id=>document.getElementById(id)
const models=[...document.querySelectorAll('.models button')]
const fmt=n=>Math.round(n).toLocaleString('en-US')
const save=(key,v)=>{try{localStorage.setItem('otd-'+key,v)}catch{}}
const get=key=>{try{return localStorage.getItem('otd-'+key)}catch{return null}}
const pedals=['gas','brake','rev']
const points=new Map(), keys=new Set()
const active=id=>keys.has(id)||[...points.values()].includes(id)
const order=profiles.map((_,i)=>i)
let index=get('exhaustCar')!==null&&!!profiles[Number(get('exhaustCar'))]?Number(get('exhaustCar')):0
let mph=get('unit')!=='km', road=false, running=false, starting=false
let drive=new Drive(index), sensor=new SpeedSensor(), watch=null, state='', wake, gpsError=''
let ctx,node,master,previous=0,frame,restore=35,workletURL='motor.js?v=21'
const customIndex=profiles.length
let voice,customBuffer
let decoded,preview,previewGain,requestId=0
const volume=$('volume')
volume.value=get('volume')??35
function loudness(){
  const level=Number(volume.value)
  if(level) restore=level
  volume.style.setProperty('--vol',level+'%')
  $('mute').querySelector('use').setAttribute('href',level?'#speaker':'#silent')
  $('mute').setAttribute('aria-label',level?'Mute sound':'Unmute sound')
  if(previewGain)previewGain.gain.setTargetAtTime(level/100,ctx.currentTime,.02)
  if(master) master.gain.setTargetAtTime(running?level/100:0,ctx.currentTime,.022)
  save('volume',level)
}
volume.oninput=loudness
$('mute').onclick=()=>{volume.value=+volume.value?0:restore;loudness()}
loudness()

// Use the Web Audio speaker order for quad and 5.1. A stereo destination
// can't select physical speakers. Place two virtual exhausts behind the
// listener instead (the default listener faces -Z). Keep a direct bypass.
function exhaustOutput(context,channels=context.destination.maxChannelCount){
  const destination=context.destination
  const input=context.createGain(),direct=context.createGain(),rear=context.createGain()
  input.channelCount=2
  input.channelCountMode='explicit'
  input.connect(direct)
  direct.connect(destination)
  const split=context.createChannelSplitter(2)
  input.connect(split)
  let route='Stereo only'
  const count=channels>=6?6:channels===4?4:2
  if(count>2){
    try{
      if(destination.channelCount!==count)destination.channelCount=count
      if(destination.channelCount===count){
        const bus=context.createChannelMerger(count)
        split.connect(bus,0,count-2)
        split.connect(bus,1,count-1)
        bus.connect(rear)
        route=count===4?'Quad · rear pair':'5.1 · surround pair'
      }
    }catch{/* Some devices advertise surround but reject configuration. */}
  }
  if(route==='Stereo only'&&context.createPanner){
    try{
      const pair=context.createGain()
      pair.gain.value=.53
      for(let side=0;side<2;side++){
        const p=context.createPanner()
        p.panningModel='HRTF'
        p.rolloffFactor=0
        if(p.positionX){
          p.positionX.value=side?.53:-.53
          p.positionY.value=-.32
          p.positionZ.value=1.8
        }else p.setPosition(side?.53:-.53,-.32,1.8)
        split.connect(p,side)
        p.connect(pair)
      }
      // Filtering can introduce new peaks after the engine limiter.
      const guard=context.createDynamicsCompressor()
      guard.threshold.value=-3
      guard.knee.value=2
      guard.ratio.value=16
      guard.attack.value=.001
      guard.release.value=.10
      pair.connect(guard)
      // Match direct loudness and leave headroom for intersample peaks.
      const trim=context.createGain()
      trim.gain.value=.79
      guard.connect(trim)
      trim.connect(rear)
      route='Stereo · virtual rear'
    }catch{/* Keep the direct path on legacy Web Audio implementations. */}
  }
  rear.connect(destination)
  function selectRear(enabled,initial=false,allowVirtual=true){
    if(!allowVirtual&&route==='Stereo · virtual rear')enabled=false
    const active=enabled&&route!=='Stereo only'
    function set(gain,value){
      if(initial)gain.value=value
      else gain.setTargetAtTime(value,context.currentTime,.015)
    }
    set(direct.gain,active?0:1)
    set(rear.gain,active?1:0)
    return enabled?route:'Direct stereo'
  }
  return {input,selectRear}
}
let output
let cabin=get('mix')==='cabin'
const placement=$('placement')
placement.value=get('placement')==='direct'?'direct':'rear'
function setPlacement(initial){
  $('exhaust').setAttribute('aria-pressed',!cabin)
  $('cabin').setAttribute('aria-pressed',cabin)
  if(output)$('route').textContent=output.selectRear(placement.value==='rear',initial,cabin)
}
function chooseMix(next){
  cabin=next
  save('mix',cabin?'cabin':'exhaust')
  setPlacement(false)
}
$('exhaust').onclick=()=>chooseMix(false)
$('cabin').onclick=()=>chooseMix(true)
setPlacement(true)
placement.onchange=()=>{save('placement',placement.value);setPlacement(false)}

function stopPreview(){
  requestId++
  if(preview){preview.onended=null;preview.stop();preview=null}
  $('listen').textContent='▶ Play recording'
}
async function loadBank(){
  if(!ctx)ctx=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'})
  await ctx.resume()
  if(!output){
    output=exhaustOutput(ctx)
    setPlacement(true)
  }
  if(!decoded){
    const bytes=Uint8Array.from(atob(audioBank.mp3),c=>c.charCodeAt(0))
    decoded=ctx.decodeAudioData(bytes.buffer).catch(e=>{decoded=null;throw e})
  }
  return decoded
}
$('listen').onclick=async()=>{
  if(preview){stopPreview();return}
  if(running||starting)return
  const token=++requestId
  $('listen').textContent='Loading…'
  try{
    const buffer=await loadBank()
    if(token!==requestId)return
    const [start,length]=(index===customIndex?voice:audioBank.cars[index]).preview
    if(!previewGain){previewGain=ctx.createGain();previewGain.connect(output.input)}
    previewGain.gain.value=volume.value/100
    preview=ctx.createBufferSource()
    preview.buffer=index===customIndex?customBuffer:buffer
    preview.connect(previewGain)
    preview.onended=()=>{if(token===requestId){preview=null;stopPreview()}}
    preview.start(0,start,length)
    $('listen').textContent='■ Stop recording'
  }catch{stopPreview();$('hint').textContent='Recording unavailable. Reload and try again.'}
}
async function prepareAudio(){
  const buffer=await loadBank()
  if(node) return
  master=ctx.createGain()
  master.gain.value=0
  master.connect(output.input)
  try{
    await ctx.audioWorklet.addModule(workletURL)
    node=new AudioWorkletNode(ctx,'engine-synth',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]})
    node.send=v=>node.port.postMessage(v)
  }catch{
    const motor=new EngineSynth(ctx.sampleRate)
    node=ctx.createScriptProcessor(1024,0,2)
    node.onaudioprocess=({outputBuffer:b})=>motor.fill(b.getChannelData(0),b.getChannelData(1))
    node.send=v=>motor.set(v)
  }
  sendBank(buffer)
  node.connect(master)
}
const polar=(angle,r)=>[220+r*Math.sin(angle*Math.PI/180),218-r*Math.cos(angle*Math.PI/180)]
const arc=(r,end)=>'M'+polar(-126,r)+' A'+r+' '+r+' 0 '+(end>54?1:0)+' 1 '+polar(end,r)
let maximum
function scale(){
  const limit=profiles[index].limit
  maximum=Math.floor(limit/1000)*1000+1000
  $('bezel').setAttribute('d',arc(207,126))
  let html='<path d="'+arc(188,126)+'" stroke="#383a3e" stroke-width="8" fill="none"/>'
  for(let i=0;i<=maximum/100;i++){
    const angle=-126+i*25200/maximum
    const major=i%10===0, medium=i%5===0
    const color=i*100>=limit?'#ff4539':major?'#f5f6f7':medium?'#b7babe':'#77797e'
    const [x,y]=polar(angle,135)
    html+='<path stroke="'+color+'" stroke-width="'+(major?3:medium?2:1.25)+'" d="M'+polar(angle,180)+' L'+polar(angle,major?153:medium?162:171)+'"/>'
    if(major) html+='<text fill="'+color+'" x="'+x+'" y="'+y+'">'+i/10+'</text>'
  }
  const from=252*limit/maximum-126
  $('scale').innerHTML=html+'<path d="M'+polar(from,188)+' A188 188 0 0 1 '+polar(126,188)+'" stroke="#ec382d" stroke-width="8" fill="none"/>'
}
function render(){
  const a=-126+252*drive.rpm/maximum
  $('live').setAttribute('d',arc(188,a))
  $('needle').setAttribute('transform','rotate('+a+' 220 218)')
  $('rpm').textContent=fmt(Math.round(drive.rpm/10)*10)
  $('speed').textContent=Math.round(drive.speed*(mph?.621371:1))
  $('units').textContent=mph?'MPH':'KM/H'
  $('gear').textContent=(!running || (drive.speed<1&&!drive.manual))?'N':drive.gear+1
  $('up').disabled=!running||drive.gear>=profiles[index].gears.length-1
  $('down').disabled=!running||drive.gear===0||drive.speed>profiles[index].gears[drive.gear-1]
  const moving=drive.speed>=1
  $('rev').disabled=!running||moving
  if(moving) release('rev')
  const stat=!running?'Engine off':moving?'In drive':active('rev')?'Revving':'Idling'
  if(state!==stat){
    $('status').textContent=state=stat
    if(!road) $('hint').textContent=!running?'Start the engine, then hold Gas to accelerate.':moving?'Release Gas to coast or hold Brake to slow down.':'Hold Rev for a throttle blip or Gas to accelerate.'
  }
}
function select(i){
  stopPreview()
  const car=profiles[i]
  index=i
  if(i!==customIndex)save('exhaustCar',i)
  $('myCar').setAttribute('aria-pressed',i===customIndex)
  $('pops').disabled=i===customIndex
  $('pops').querySelector('span').textContent=i===customIndex?'Off':['Off','Sport','Race'][drive.crackle]
  drive.model=i
  drive.gear=Math.min(drive.gear,car.gears.length-1)
  $('make').textContent=car.make
  $('count').textContent=i===customIndex?'Custom':'0'+(order.indexOf(i)+1)+' / 0'+order.length
  models.forEach((b,pos)=>{
    const j=order[pos]
    b.setAttribute('aria-pressed',i===j)
    b.innerHTML='<span class="'+picture(j)+'"></span>'+short[j]
    b.onclick=()=>select(j)
  })
  Array.from($('grid').children).forEach((b,j)=>b.setAttribute('aria-pressed',i===order[j]))
  $('model').textContent=car.name
  $('model').classList.toggle('long',car.name.length>12)
  $('spec').textContent=car.spec
  $('trans').textContent=car.gears.length+'-speed'+(i<2?' PDK':'')
  $('limit').textContent=fmt(car.limit)+' rpm'
  $('car').className=picture(i)
  $('car').setAttribute('aria-label',car.make+' '+car.name)
  scale()
  render()
}
const short=['GTS Fi','Turbo S','R32 HKS','GT500','LFA','FF']
function picture(i){if(i===customIndex)return "car waveform";if(i===5)return 'car ff';i=[1,0,4,7,8][i];return 'car '+['','japan','legends'][Math.floor(i/3)]+' '+['','two','three'][i%3]}
order.forEach(i=>{
  const profile=profiles[i]
  const btn=document.createElement('button')
  btn.innerHTML='<span class="'+picture(i)+'"></span><small>'+profile.make+'</small>'+profile.name
  btn.onclick=()=>{select(i);$('catalog').close()}
  $('grid').appendChild(btn)
})
$('browse').onclick=()=>{releaseAll();$('create').disabled=running||starting
  $('park').hidden=!$('create').disabled
  $('catalog').showModal()}
function tuning(){
  $('manual').setAttribute('aria-pressed',drive.manual)
  $('auto').setAttribute('aria-pressed',!drive.manual)
  $('up').hidden=$('down').hidden=!drive.manual
  $('pops').querySelector('span').textContent=index===customIndex?'Off':['Off','Sport','Race'][drive.crackle]
  save('overrun',drive.crackle)
  render()
}
$('manual').onclick=()=>{drive.manual=true;tuning()}
$('auto').onclick=()=>{drive.manual=false;tuning()}
$('pops').onclick=()=>{drive.crackle=(drive.crackle+1)%3;tuning()}
$('up').onclick=()=>{if(running)drive.shiftBy(1)}
$('down').onclick=()=>{if(running)drive.shiftBy(-1)}
$('unit').onclick=()=>{mph=!mph;save('unit',mph?'mi':'km');render()}
function input(){
  for(const id of pedals) $(id).classList.toggle('pressed',active(id))
}
function release(id){
  for(const [pointer,name] of points) if(name===id) points.delete(pointer)
  keys.delete(id)
  if($(id).classList.contains('pressed')) input()
}
function releaseAll(){points.clear();keys.clear();input()}
for(const id of pedals){
  const btn=$(id)
  btn.oncontextmenu=e=>e.preventDefault()
  btn.onpointerdown=e=>{
    if(btn.disabled||e.button!==0)return
    btn.setPointerCapture(e.pointerId)
    points.set(e.pointerId,id);input()
  }
  btn.onpointerup=btn.onpointercancel=btn.onlostpointercapture=e=>{points.delete(e.pointerId);input()}
}
const keyboard={ArrowUp:'gas',ArrowDown:'brake',Space:'rev'}
window.onkeydown=e=>{
  if($('trackOptions').open||$('studio').open||$('guide').open||$('catalog').open||e.target===volume||e.altKey||e.metaKey||e.ctrlKey)return
  if(drive.manual && running && ['ArrowLeft','ArrowRight'].includes(e.code)){
    e.preventDefault()
    if(!e.repeat)drive.shiftBy(e.code==='ArrowRight'?1:-1)
    return
  }
  const id=keyboard[e.code]
  if(!id || $(id).disabled || $(id).hidden)return
  e.preventDefault()
  if(!e.repeat){keys.add(id);input()}
}
window.onkeyup=e=>{keys.delete(keyboard[e.code]);input()}
window.onblur=releaseAll
let retryTimer
function stopGPS(){
  clearInterval(retryTimer)
  if(watch!==null) navigator.geolocation.clearWatch(watch)
  watch=null;sensor=new SpeedSensor();gpsError=''
}
function gpsText(text){$('gpsNotice').querySelector('span').textContent=text}
function startGPS(){
  const current=sensor
  gpsText('Waiting for GPS')
  $('hint').textContent='Allow precise location. Speed is processed on this device.'
  if(!navigator.geolocation||!window.isSecureContext){gpsError='GPS needs HTTPS. Switch to Test drive.';return}
  let denied=false, pending=0
  function receive(pos){
    if(current!==sensor||denied)return
    if(sensor.accept(pos,Date.now())){gpsError='';session.fix(sensor,pos.coords)}
    else if(pos.coords.accuracy>65&&sensor.read(Date.now())===null)gpsError='Low GPS accuracy. Checking movement.'
  }
  function failed(e){
    if(current!==sensor||denied)return
    if(e.code===1){
      denied=true
      clearInterval(retryTimer)
      sensor.time=0;sensor.last=null;session.gps=null;session.interruptLap()
      gpsError='Location denied. Allow it in site settings and restart.'
    }else if(sensor.read(Date.now())===null)gpsError='No fresh location. Retrying automatically. Try phone GPS if this persists.'
  }
  const geo=navigator.geolocation
  const options={enableHighAccuracy:true,maximumAge:0,timeout:5000}
  let started=Date.now(),alternate=false
  function subscribe(){
    try{
      if(watch!==null)geo.clearWatch(watch)
      watch=geo.watchPosition(receive,failed,options)
    }catch{failed({code:2})}
  }
  subscribe()
  if(denied)return
  retryTimer=setInterval(()=>{
    if(denied||current!==sensor)return
    const now=Date.now()
    if(now-Math.max(started,sensor.seen)>12000){started=now;subscribe()}
    if(denied||(pending&&now-pending<6000)||now-sensor.time<1500||!geo.getCurrentPosition)return
    pending=now
    alternate=!alternate
    try{
      geo.getCurrentPosition(pos=>{if(pending===now){pending=0;receive(pos)}},e=>{if(pending===now){pending=0;failed(e)}},
        {...options,enableHighAccuracy:!alternate,timeout:3500})
    }catch{pending=0;failed({code:2})}
  },1000)
}
function switchMode(next){
  if(next===road || starting)return
  if(running){
    releaseAll()
    stopGPS()
    drive=Object.assign(new Drive(index),{crackle:drive.crackle,age:1})
    $('gas').disabled=$('brake').disabled=next
  }
  road=next;state=''
  beginMeters()
  drive.manual=false
  tuning()
  $('road').setAttribute('aria-pressed',road)
  $('test').setAttribute('aria-pressed',!road)
  $('gas').hidden=$('brake').hidden=road
  $('gpsNotice').hidden=!road
  if(road&&running)startGPS()
  else if(road){
    gpsText('GPS off')
    $('hint').textContent='While parked, start the engine and allow location access.'
  }
  render()
}
$('test').onclick=()=>switchMode(false)
$('road').onclick=()=>switchMode(true)
function loop(now,ignite=false){
  if(!running)return
  const dt=Math.min(.1,Math.max(.001,(now-previous)/1000))
  previous=now
  let speed=null
  if(road){
    const value=sensor.read(Date.now())
    speed=value??0
    const held=value>0&&Date.now()-sensor.time>=5500
    const weak=sensor.accuracy>65&&sensor.source==='waiting'
    const msg=held?'GPS · Last speed':weak&&value!==null?'Weak GPS':value!==null?(sensor.source==='estimated'?'GPS · Estimated':sensor.source==='reported'?'GPS · Live':'GPS · Stationary'):gpsError.startsWith('Location denied')?'GPS denied':gpsError.startsWith('Low GPS')?'Weak GPS':gpsError||sensor.time?'GPS · Retrying':'Waiting for GPS'
    if($('gpsNotice').querySelector('span').textContent!==msg) gpsText(msg)
    const info=sensor.fixes+' fixes · '+(sensor.accuracy===null?'unknown accuracy':'±'+Math.round(sensor.accuracy)+' m')+' · '+(sensor.seen?Math.max(0,Math.floor((Date.now()-sensor.seen)/1000))+'s ago':'no fresh data')
    const hint=gpsError.startsWith('Location denied')||gpsError.startsWith('GPS needs')?gpsError:info+' · '+(value===null?'Retrying location':held?'Waiting for next fix':sensor.source==='waiting'?sensor.changes?'Checking motion':'No movement yet':sensor.source==='estimated'?'From positions':'From GPS speed')
    if($('hint').textContent!==hint)$('hint').textContent=hint
  }
  const brake=!road&&active('brake')
  const audioFrame=drive.step(dt,!road&&active('gas')&&!brake,brake,active('rev')&&!speed,speed,road?sensor.acceleration(Date.now()):null)
  if(index===customIndex)audioFrame[5]=0
  audioFrame[10]=cabin
  audioFrame[11]=Number(volume.value)/100
  audioFrame[12]=ignite
  node.send(audioFrame)
  tickMeters(now,dt)
  render()
  frame=requestAnimationFrame(loop)
}
async function lockScreen(){
  if(!navigator.wakeLock)return
  try{const lock=await navigator.wakeLock.request('screen');if(running)wake=lock;else lock.release()}catch{}
}
function stop(){
  running=false
  finishMeters()
  const trip=sensor
  cancelAnimationFrame(frame)
  releaseAll()
  stopGPS()
  wake?.release().catch(()=>{});wake=null
  loudness()
  node?.send([0,0,index,0,0])
  setTimeout(()=>{if(!running&&!starting&&!preview)ctx?.suspend().catch(()=>{})},160)
  const {manual,crackle}=drive
  drive=Object.assign(new Drive(index),{manual,crackle})
  document.body.classList.remove('on')
  $('start').querySelector('span').textContent='Start engine'
  $('gas').disabled=$('brake').disabled=true
  if(road){
    gpsText('GPS off')
    $('hint').textContent=trip.fixes+' fixes · '+trip.stale+' stale · '+trip.changes+' position changes · peak '+Math.round(trip.peak*(mph?.621371:1))+(mph?' mph':' km/h')
  }
  render()
}
$('start').onclick=async()=>{
  if(starting)return
  if(running){stop();return}
  stopPreview()
  starting=true
  try{
    await prepareAudio()
    if(document.hidden){stop();return}
    running=true
    beginMeters()
    loudness();lockScreen()
    document.body.classList.add('on')
    $('start').querySelector('span').textContent='Stop engine'
    $('gas').disabled=$('brake').disabled=road
    if(road)startGPS()
    previous=performance.now()
    drive.flareTime=(audioBank.cars[index]?.startup??audioBank.customStart)[2]
    loop(previous,true)
  }catch{
    stop()
    $('hint').textContent='Audio could not start. Try a browser with Web Audio enabled.'
  }finally{starting=false}
}
document.onvisibilitychange=()=>{if(document.hidden){stopPreview();if(running)stop()}}
window.onpagehide=()=>{if(running)stop()}
$('help').onclick=()=>{releaseAll();$('guide').showModal()}
if(!document.fullscreenEnabled)$('expand').hidden=true
$('expand').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{$('expand').hidden=true}
}
// Default to Sport. Keep an explicit choice, including Off, across visits.
const overrun=get('overrun')
if(['0','1','2'].includes(overrun))drive.crackle=Number(overrun)
select(index)
tuning()

function sendBank(buffer){
  node.send({pcm:buffer.getChannelData(0),cars:audioBank.cars,custom:voice,customStart:audioBank.customStart,limits:profiles.map(c=>c.limit)})
}
$('myCar').onclick=()=>{select(customIndex);$('catalog').close()}
$('create').onclick=()=>{
  stopPreview()
  $('catalog').close()
  $('studio').showModal()
}
let generation=0
$('studio').onclose=()=>{
  generation++
  $('generate').disabled=$('demo').disabled=false
  $('feedback').textContent=''
}
async function generateVoice(demo){
  const ticket=++generation
  $('generate').disabled=$('demo').disabled=true
  $('feedback').textContent='Reading audio on this device…'
  try{
    const bank=await loadBank(),rate=ctx.sampleRate
    const files=['pull','idle','coast'].map(id=>[id,$(id+'File').files[0]])
    const clips={}
    if(demo){
      const [t,d]=audioBank.cars[0].runs[0][0]
      clips.pull=bank.getChannelData(0).slice(Math.round(t*rate),Math.round((t+d)*rate))
      const [,start,len]=audioBank.cars[0].layers[0]
      clips.idle=bank.getChannelData(0).slice(Math.round(start*rate),Math.round((start+len)*rate))
    }else for(const [id,file] of files){
      if(!file)continue
      if(file.size>12*1024*1024)throw Error('Choose a file smaller than 12 MB.')
      let b
      try{b=await ctx.decodeAudioData(await file.arrayBuffer())}
      catch{throw Error('Cannot decode '+id+'. Try a WAV or MP3 recording.')}
      if(ticket!==generation)return
      if(b.duration>20.001)throw Error('Trim the '+id+' file to 20 seconds or less.')
      clips[id]=b.getChannelData(0)
    }
    if(ticket!==generation||!$('studio').open)return
    const [c,low,high,idle,limit]=demo?[6,2100,7120,830,7500]:
      ['cylinders','lowRPM','highRPM','idleRPM','redline'].map(id=>Number($(id).value))
    const result=buildVoice(rate,clips,c,low,high,idle,limit)
    const buf=ctx.createBuffer(1,clips.pull.length,rate)
    buf.copyToChannel(result.pcm.subarray(0,buf.length),0)
    const name=demo?'GTS sample':$('nickname').value.trim()||'My car'
    profiles[customIndex]={make:'Custom',name,spec:c+' cylinders · '+result.layers.length+' layers',limit,idle,gears:[74,120,169,218,264,310]}
    voice=result
    customBuffer=buf
    if(node)sendBank(bank)
    $('myCar').textContent=name
    $('myCar').hidden=false
    $('builder').reset()
    $('studio').close()
    select(customIndex)
    $('hint').textContent='Play recording to compare, or start the engine and hold Gas. Crackle is off for custom sounds.'
  }catch(e){
    if(ticket===generation)$('feedback').textContent=e.message
  }finally{
    if(ticket===generation)$('generate').disabled=$('demo').disabled=false
  }
}
$('builder').onsubmit=e=>{e.preventDefault();generateVoice(false)}
$('demo').onclick=()=>generateVoice(true)

// G-meter, lap timing and shift lights. No second geolocation watch.
let session=new TrackSession(),lapEnabled=false,motion=null,calibration,attempt=0
let meterStart=0,elapsedMs=0,lastPaint=0
const lamps=Array.from($('lamps').children)
function setMeters(open){
  $('carsPanel').hidden=open
  $('meters').hidden=!open
  if(open)paintMeters()
}
$('trackButton').onclick=()=>setMeters(true)
$('garageBack').onclick=()=>setMeters(false)
$('configure').onclick=()=>{
  releaseAll()
  $('timing').disabled=running||starting
  $('motionOn').disabled=running||starting
  $('trackOptions').showModal()
}
$('timing').onclick=()=>{
  lapEnabled=!lapEnabled
  $('timing').textContent='Lap timer · '+(lapEnabled?'On':'Off')
  $('timing').setAttribute('aria-pressed',lapEnabled)
}
function removeMotion(message){
  attempt++
  clearTimeout(calibration)
  window.removeEventListener('devicemotion',motionEvent)
  motion=null
  $('motionMsg').textContent=message
  $('motionOff').hidden=true
  $('mount').disabled=false
}
function motionEvent(e){
  if(!motion)return
  const ready=motion.zero
  motion.read(e,performance.now())
  if(!ready&&motion.zero){
    clearTimeout(calibration)
    $('motionMsg').textContent='Calibrated for GPS drive. Recalibrate after moving the device.'
  }
}
$('motionOff').onclick=()=>removeMotion('Device motion off.')
$('motionOn').onclick=async()=>{
  removeMotion('Keep the device still…')
  const token=attempt
  try{
    if(!window.DeviceMotionEvent)throw Error()
    if(typeof DeviceMotionEvent.requestPermission==='function'&&await DeviceMotionEvent.requestPermission()!=='granted')throw Error()
    if(token!==attempt||running||starting)return
    motion=new MotionMeter($('mount').value==='flat')
    $('mount').disabled=true
    $('motionOff').hidden=false
    window.addEventListener('devicemotion',motionEvent)
    calibration=setTimeout(()=>removeMotion('No stable motion readings. GPS estimates remain available.'),5000)
  }catch{if(token===attempt)removeMotion('Motion unavailable or denied. GPS estimates remain available.')}
}
window.addEventListener('orientationchange',()=>removeMotion('Orientation changed. Calibrate again while parked.'))
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)removeMotion('Paused. Recalibrate while parked to use motion.')
})
function beginMeters(){
  if(motion&&!motion.zero)removeMotion('Calibration interrupted. Try again while parked.')
  session=new TrackSession(road&&lapEnabled)
  meterStart=performance.now()
  elapsedMs=lastPaint=0
  paintMeters()
}
function finishMeters(){
  if(meterStart)elapsedMs=performance.now()-meterStart
  session.prev=session.gate=session.gps=session.current=null
  session.history=[]
  session.start=null
  meterStart=0
  paintMeters()
}
function tickMeters(now,dt){
  if(!road)session.simulate(drive.speed,dt)
  if(now-lastPaint<50)return
  lastPaint=now
  if(road){
    const fix=session.gps
    if(motion?.zero&&performance.now()-motion.time<400)session.sample(motion.x,motion.y,'Device motion')
    else if(fix&&Date.now()-fix.t<2500&&sensor.read(Date.now())!==null)
      session.sample(fix.x,fix.y,'GPS estimate')
    else session.sample(null,null,'Waiting for GPS')
    if(session.start!=null&&Date.now()-sensor.time>3000)session.interruptLap()
  }
  elapsedMs=now-meterStart
  if(!$('meters').hidden)paintMeters()
}
function clockText(ms){
  if(ms==null)return '—'
  const tenths=Math.floor(Math.max(ms,0)/100)
  return Math.floor(tenths/600)+':'+String(Math.floor(tenths/10)%60).padStart(2,'0')+'.'+tenths%10
}
function paintMeters(){
  if($('meters').hidden)return
  const {x=null,y=null,source}=session.current||{}
  const g=n=>n==null?'—':n.toFixed(2)
  const show=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v}
  show('meterSource',running?(source||(road?'Waiting for GPS':'Simulated')):elapsedMs?'Session ended':road?'GPS drive':'Simulated')
  show('gNow',g(y)+' / '+g(x))
  show('gPeaks',g(session.peak.accel)+' / '+g(session.peak.brake))
  const gps=session.gps
  const turn=running&&gps&&Date.now()-gps.t<2500?gps.turn:null
  show('gSide',g(session.peak.side)+' / '+(turn==null?'—':Math.round(turn)+'°/s'))
  const factor=mph?.621371:1
  show('gSpeed',Math.round(session.top*3.6*factor)+(mph?' mph':' km/h'))
  show('tripLength',(session.distance*factor/1000).toFixed(2)+(mph?' mi':' km'))
  show('lapLabel',session.start!=null?'Lap '+(session.count+1):'Session')
  show('lapTime',clockText(session.start==null?elapsedMs:Date.now()-session.start))
  show('bestLap',clockText(session.lastLap)+' / '+clockText(session.best))
  const xy=(a,b)=>{
    const scale=100/Math.max(1,Math.hypot(a,b))
    return [a*scale,-b*scale]
  }
  const [cx,cy]=xy(x??0,y??0)
  $('gDot').setAttribute('visibility',x==null&&y==null?'hidden':'visible')
  $('gDot').setAttribute('cx',cx)
  $('gDot').setAttribute('cy',cy)
  $('gTrail').setAttribute('points',session.history.map(p=>xy(...p).join(',')).join(' '))
  const rpm=running?drive.rpm/profiles[index].limit:0
  lamps.forEach((lamp,i)=>lamp.classList.toggle('lit',rpm>=.37+i*.05))
  show('shiftText',rpm>=.92?'SHIFT':'SIM RPM')
  $('brakeBar').style.width=50*Math.min(1,Math.max(0,-y))+'%'
  $('powerBar').style.width=50*Math.min(1,Math.max(0,y))+'%'
  const note=!road?'Simulated forward G only':!running?'Enable motion or lap timing in Setup':
    session.laps&&!session.gate?'Lap timer armed · waiting for accurate movement':
    session.laps&&!session.start?'Lap invalid · cross the start line to resume':
    source==='Device motion'?'Device axes · positive is forward and right':
    x==null?'Lateral G needs motion or a reliable course':'Estimated from GPS speed and course'
  show('meterNote',note)
}
$('unit').addEventListener('click',paintMeters)
