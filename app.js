'use strict'
const $=id=>document.getElementById(id)
const models=[...document.querySelectorAll('.models button')]
const fmt=n=>Math.round(n).toLocaleString('en-US')
const save=(key,v)=>{try{localStorage.setItem('otd-'+key,v)}catch{}}
const del=key=>{try{localStorage.removeItem('otd-'+key)}catch{}}
const get=key=>{try{return localStorage.getItem('otd-'+key)}catch{return null}}
const pedals=['gas','brake','rev']
const points=new Map(), keys=new Set()
const active=id=>keys.has(id)||[...points.values()].includes(id)
const order=profiles.map((_,i)=>i)
let index=get('exhaustCar')!==null&&!!profiles[Number(get('exhaustCar'))]?Number(get('exhaustCar')):0
let mph=get('unit')!=='km', road=false, running=false, starting=false
let drive=new Drive(index), sensor=new SpeedSensor(), watch=null, state='', wake, gpsError=''
let ctx,node,master,previous=0,frame,restore=35,workletURL='motor.js?v=24'
const customIndex=profiles.length
let voice,customBuffer
let decoded,preview,previewGain,requestId=0

// Theme management (Day / Night / System)
const lightQuery=window.matchMedia?window.matchMedia('(prefers-color-scheme: light)'):{matches:false}
const reducedMotionQuery=window.matchMedia?window.matchMedia('(prefers-reduced-motion: reduce)'):{matches:false}
const colorMeta=document.querySelector('meta[name="color-scheme"]')
const themeColorMetas=[...document.querySelectorAll('meta[name="theme-color"]')]
function effectiveTheme(){
  const stored=get('theme')
  if(stored==='light'||stored==='dark')return stored
  return lightQuery.matches?'light':'dark'
}
function applyTheme(){
  const stored=get('theme')
  const activeTheme=effectiveTheme()
  if(stored==='light'||stored==='dark'){
    document.documentElement.dataset.theme=stored
    if(colorMeta)colorMeta.content=stored
    for(const m of themeColorMetas)m.content=activeTheme==='light'?'#ffffff':'#0a0b0d'
  }else{
    delete document.documentElement.dataset.theme
    if(colorMeta)colorMeta.content='light dark'
    if(themeColorMetas.length>=2){
      themeColorMetas[0].content='#ffffff'
      themeColorMetas[1].content='#0a0b0d'
    }else if(themeColorMetas[0]){
      themeColorMetas[0].content=activeTheme==='light'?'#ffffff':'#0a0b0d'
    }
  }
  const btn=$('themeToggle')
  if(btn){
    const next=activeTheme==='light'?'dark':'light'
    btn.querySelector('use').setAttribute('href',activeTheme==='light'?'#moon':'#sun')
    btn.setAttribute('aria-label','Switch to '+next+' theme')
    btn.setAttribute('aria-pressed',stored==='light'||stored==='dark')
  }
}
if($('themeToggle')){
  $('themeToggle').onclick=()=>{
    const target=effectiveTheme()==='light'?'dark':'light'
    const sys=lightQuery.matches?'light':'dark'
    if(target===sys)del('theme')
    else save('theme',target)
    applyTheme()
  }
}
lightQuery.addEventListener?.('change',applyTheme)
window.addEventListener('storage',e=>{if(e.key==='otd-theme')applyTheme()})
applyTheme()

// Volume & mute warning
const volume=$('volume')
volume.value=get('volume')??35
function updateMuteWarn(){
  const warn=$('muteWarn')
  if(warn)warn.hidden=!(running&&Number(volume.value)===0)
}
function loudness(){
  const level=Number(volume.value)
  if(level) restore=level
  volume.style.setProperty('--vol',level+'%')
  volume.setAttribute('aria-valuetext',level+'%')
  $('mute').querySelector('use').setAttribute('href',level?'#speaker':'#silent')
  $('mute').setAttribute('aria-label',level?'Mute sound':'Unmute sound')
  $('mute').setAttribute('aria-pressed',!level)
  if(previewGain)previewGain.gain.setTargetAtTime(level/100,ctx.currentTime,.02)
  if(master) master.gain.setTargetAtTime(running?level/100:0,ctx.currentTime,.022)
  save('volume',level)
  updateMuteWarn()
}
volume.oninput=loudness
$('mute').onclick=()=>{volume.value=+volume.value?0:restore;loudness()}
if($('muteWarn'))$('muteWarn').onclick=()=>{volume.value=restore||35;loudness()}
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
    const activeRoute=enabled&&route!=='Stereo only'
    function set(gain,value){
      if(initial)gain.value=value
      else gain.setTargetAtTime(value,context.currentTime,.015)
    }
    set(direct.gain,activeRoute?0:1)
    set(rear.gain,activeRoute?1:0)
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

// Silent audio anchor + Media Session for steering-wheel scroll-wheel shifting
let silentAudio=null
function ensureMediaSession(){
  if(!('mediaSession' in navigator))return
  try{
    if(!silentAudio&&typeof URL!=='undefined'&&URL.createObjectURL){
      const wav=new Uint8Array(44+8000)
      const view=new DataView(wav.buffer)
      const str=(off,s)=>{for(let i=0;i<s.length;i++)wav[off+i]=s.charCodeAt(i)}
      str(0,'RIFF');view.setUint32(4,36+8000,true);str(8,'WAVE');str(12,'fmt ')
      view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true)
      view.setUint32(24,8000,true);view.setUint32(28,8000,true);view.setUint16(32,1,true);view.setUint16(34,8,true)
      str(36,'data');view.setUint32(40,8000,true);wav.fill(128,44)
      silentAudio=new Audio(URL.createObjectURL(new Blob([wav],{type:'audio/wav'})))
      silentAudio.loop=true
      silentAudio.volume=0.001
    }
    silentAudio?.play?.().catch(()=>{})
    updateMediaMetadata()
    navigator.mediaSession.setActionHandler('nexttrack',()=>{
      if(!running)return
      if(!drive.manual){drive.manual=true;tuning()}
      drive.shiftBy(1)
    })
    navigator.mediaSession.setActionHandler('previoustrack',()=>{
      if(!running)return
      if(!drive.manual){drive.manual=true;tuning()}
      drive.shiftBy(-1)
    })
  }catch{}
}
function updateMediaMetadata(){
  if(!('mediaSession' in navigator)||typeof MediaMetadata==='undefined')return
  try{
    const car=profiles[index]
    navigator.mediaSession.metadata=new MediaMetadata({
      title:car.make+' '+car.name,
      artist:'Gasify',
      album:car.spec
    })
  }catch{}
}
function stopMediaSession(){
  try{silentAudio?.pause?.()}catch{}
}

function stopPreview(){
  requestId++
  if(preview){preview.onended=null;preview.stop();preview=null}
  $('listen').textContent='▶ Play recording'
}
const packBuffers=new Map(),packPromises=new Map()
async function ensureAudioContext(){
  if(!ctx)ctx=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'})
  await ctx.resume()
  if(!output){
    output=exhaustOutput(ctx)
    setPlacement(true)
  }
}
async function loadPack(file){
  await ensureAudioContext()
  if(packBuffers.has(file))return packBuffers.get(file)
  if(!packPromises.has(file)){
    const p=(async()=>{
      let bytes
      if(window.PACK_DATA?.[file]){
        bytes=Uint8Array.from(atob(window.PACK_DATA[file]),c=>c.charCodeAt(0)).buffer
      }else{
        const res=await fetch(file+'?v=24')
        if(!res.ok)throw Error('Failed to load '+file)
        bytes=await res.arrayBuffer()
      }
      const buf=await ctx.decodeAudioData(bytes)
      packBuffers.set(file,buf)
      return buf
    })().catch(e=>{packPromises.delete(file);throw e})
    packPromises.set(file,p)
  }
  return packPromises.get(file)
}
async function loadShared(){
  return loadPack(audioBank.shared.file)
}
async function loadCarAudio(i){
  const car=audioBank.cars[i]
  if(!car)return loadShared()
  const [,buf]=await Promise.all([loadShared(),loadPack(car.file)])
  if(node){
    node.send({hydrateCar:{index:i,car,pcm:buf.getChannelData(0)}})
  }
  return buf
}
async function loadBank(i=index===customIndex?0:index){
  await loadShared()
  return loadCarAudio(i)
}
$('listen').onclick=async()=>{
  if(preview){stopPreview();return}
  if(running||starting)return
  const token=++requestId
  $('listen').textContent='Loading…'
  try{
    const buffer=index===customIndex?customBuffer:await loadCarAudio(index)
    if(token!==requestId)return
    const [start,length]=(index===customIndex?voice:audioBank.cars[index]).preview
    if(!previewGain){previewGain=ctx.createGain();previewGain.connect(output.input)}
    previewGain.gain.value=volume.value/100
    preview=ctx.createBufferSource()
    preview.buffer=buffer
    preview.connect(previewGain)
    preview.onended=()=>{if(token===requestId){preview=null;stopPreview()}}
    preview.start(0,start,length)
    $('listen').textContent='■ Stop recording'
  }catch{stopPreview();$('hint').textContent='Recording unavailable. Reload and try again.'}
}
async function prepareAudio(){
  await loadShared()
  await loadCarAudio(index===customIndex?0:index)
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
  sendBank()
  node.connect(master)
}

const polar=(angle,r)=>[220+r*Math.sin(angle*Math.PI/180),218-r*Math.cos(angle*Math.PI/180)]
const arc=(r,end)=>'M'+polar(-126,r)+' A'+r+' '+r+' 0 '+(end>54?1:0)+' 1 '+polar(end,r)
const liveArcLen=2*Math.PI*188*(252/360)
let maximum=8000
function scale(){
  const limit=profiles[index].limit
  maximum=Math.floor(limit/1000)*1000+1000
  $('bezel').setAttribute('d',arc(207,126))
  $('live').setAttribute('d',arc(188,126))
  $('live').setAttribute('stroke-dasharray',liveArcLen.toFixed(2))
  $('live').setAttribute('stroke-dashoffset',liveArcLen.toFixed(2))
  let html='<path d="'+arc(188,126)+'" stroke="var(--track)" stroke-width="8" fill="none"/>'
  for(let i=0;i<=maximum/100;i++){
    const angle=-126+i*25200/maximum
    const major=i%10===0, medium=i%5===0
    const color=i*100>=limit?'var(--accent)':major?'var(--ink)':medium?'var(--ink-muted)':'var(--quiet)'
    const [x,y]=polar(angle,135)
    html+='<path stroke="'+color+'" stroke-width="'+(major?3:medium?2:1.25)+'" d="M'+polar(angle,180)+' L'+polar(angle,major?153:medium?162:171)+'"/>'
    if(major) html+='<text fill="'+color+'" x="'+x+'" y="'+y+'">'+i/10+'</text>'
  }
  const from=252*limit/maximum-126
  $('scale').innerHTML=html+'<path d="M'+polar(from,188)+' A188 188 0 0 1 '+polar(126,188)+'" stroke="var(--accent)" stroke-width="8" fill="none"/>'
}

// Dirty-checked 60fps cluster renderer
const uiCache={rpm:'',speed:'',units:'',gear:'',up:null,down:null,rev:null,unitAria:'',loadState:'',loadScale:-1,shiftCount:0,gasScale:-1}
let shiftPulseTimer=0
function render(){
  const frac=Math.max(0,Math.min(1,drive.rpm/maximum))
  const a=-126+252*frac
  $('live').style.strokeDashoffset=(liveArcLen*(1-frac)).toFixed(2)
  $('needle').style.transform='rotate('+a.toFixed(2)+'deg)'

  const rpmText=fmt(Math.round(drive.rpm/10)*10)
  if(uiCache.rpm!==rpmText){$('rpm').textContent=uiCache.rpm=rpmText}
  const speedText=String(Math.round(drive.speed*(mph?.621371:1)))
  if(uiCache.speed!==speedText){$('speed').textContent=uiCache.speed=speedText}
  const unitsText=mph?'MPH':'KM/H'
  if(uiCache.units!==unitsText){$('units').textContent=uiCache.units=unitsText}
  const unitAria=speedText+' '+unitsText+', switch speed units'
  if(uiCache.unitAria!==unitAria){$('unit').setAttribute('aria-label',uiCache.unitAria=unitAria)}

  const gearText=(!running || (drive.speed<1&&!drive.manual))?'N':String(drive.gear+1)
  if(uiCache.gear!==gearText){$('gear').textContent=uiCache.gear=gearText}
  if(drive.shift!==uiCache.shiftCount){
    uiCache.shiftCount=drive.shift
    const box=$('gearBox')
    if(box&&running&&!reducedMotionQuery.matches){
      box.classList.add('shifted')
      clearTimeout(shiftPulseTimer)
      shiftPulseTimer=setTimeout(()=>box.classList.remove('shifted'),150)
    }
  }

  const upDis=!running||drive.gear>=profiles[index].gears.length-1
  if(uiCache.up!==upDis){$('up').disabled=uiCache.up=upDis}
  const downDis=!running||drive.gear===0||drive.speed>profiles[index].gears[drive.gear-1]
  if(uiCache.down!==downDis){$('down').disabled=uiCache.down=downDis}
  const moving=drive.speed>=1
  const revDis=!running||moving
  if(uiCache.rev!==revDis){$('rev').disabled=uiCache.rev=revDis}
  if(moving) release('rev')

  // Load / Coast / Limiter indicator
  const loadEl=$('loadMeter')
  if(loadEl){
    const car=profiles[index]
    const atLimit=running&&drive.rpm>=car.limit*.96
    const coasting=running&&moving&&(drive.coasting||(drive.load<.16&&!active('gas')))
    const lState=!running?'off':atLimit?'limit':coasting?'coast':drive.load>.18?'pull':'idle'
    const lLabel=!running?'OFF':atLimit?'LIMIT':coasting?'COAST':drive.load>.18?Math.round(drive.load*100)+'%':'IDLE'
    const lScale=running?Math.max(0,Math.min(1,atLimit?1:drive.load)):0
    if(uiCache.loadState!==lState+lLabel){
      uiCache.loadState=lState+lLabel
      loadEl.dataset.state=lState
      $('loadState').textContent=lLabel
    }
    const qScale=Math.round(lScale*100)/100
    if(uiCache.loadScale!==qScale){
      uiCache.loadScale=qScale
      $('loadFill').style.transform='scaleX('+qScale+')'
    }
  }

  const stat=starting?'Starting…':!running?'Engine off':moving?'In drive':active('rev')?'Revving':'Idling'
  if(state!==stat){
    $('status').textContent=state=stat
    if(!road&&!starting) $('hint').textContent=!running?'Start the engine, then hold Gas to accelerate.':moving?'Release Gas to coast or hold Brake to slow down.':'Hold Rev for a throttle blip or Gas to accelerate.'
  }
}

const short=['GTS Fi','Turbo S','R32 HKS','GT500','LFA','FF','SVJ V12','M5 V10','GT3 RS']
function picture(i){if(i===customIndex)return 'car waveform';if(i===5)return 'car ff';if(i===6)return 'car svj';if(i===7)return 'car m5';if(i===8)return 'car three';i=[1,0,4,7,8][i];return 'car '+['','japan','legends'][Math.floor(i/3)]+' '+['','two','three'][i%3]}
models.forEach((b,pos)=>{
  const j=order[pos]
  b.innerHTML='<span class="'+picture(j)+'"></span>'+short[j]
  b.onclick=()=>select(j)
})
order.forEach(i=>{
  const profile=profiles[i]
  const btn=document.createElement('button')
  btn.type='button'
  btn.innerHTML='<span class="'+picture(i)+'"></span><small>'+profile.make+'</small>'+profile.name
  btn.onclick=()=>{select(i);$('catalog').close()}
  $('grid').appendChild(btn)
})

function updatePopsLabel(){
  const mode=index===customIndex?'Off':['Off','Sport','Race'][drive.crackle]
  $('pops').querySelector('span').textContent=mode
  $('pops').title=index===customIndex?'Crackle is unavailable for custom sounds':'Cycle exhaust crackle level'
  $('pops').setAttribute('aria-label',index===customIndex?'Crackle: Off (unavailable for custom sound)':'Crackle: '+mode+'. Tap to cycle')
}

function select(i){
  stopPreview()
  const car=profiles[i]
  index=i
  if(i!==customIndex)save('exhaustCar',i)
  $('myCar').setAttribute('aria-pressed',i===customIndex)
  $('pops').disabled=i===customIndex
  updatePopsLabel()
  drive.model=i
  drive.gear=Math.min(drive.gear,car.gears.length-1)
  $('make').textContent=car.make
  $('count').textContent=i===customIndex?'Custom':'0'+(order.indexOf(i)+1)+' / 0'+order.length
  models.forEach((b,pos)=>b.setAttribute('aria-pressed',i===order[pos]))
  Array.from($('grid').children).forEach((b,j)=>b.setAttribute('aria-pressed',i===order[j]))
  $('model').textContent=car.name
  $('model').classList.toggle('long',car.name.length>12)
  $('spec').textContent=car.spec
  $('trans').textContent=car.trans||(car.gears.length+'-speed'+(i<2||i===8?' PDK':''))
  $('limit').textContent=fmt(car.limit)+' rpm'
  $('car').className=picture(i)
  $('car').setAttribute('aria-label',car.make+' '+car.name)
  if($('meterCar'))$('meterCar').textContent=car.make+' '+car.name
  updateMediaMetadata()
  scale()
  render()
  if(ctx&&i!==customIndex)loadCarAudio(i).catch(()=>{})
}

$('browse').onclick=()=>{releaseAll();$('create').disabled=running||starting
  $('park').hidden=!$('create').disabled
  $('catalog').showModal()}
function tuning(){
  $('manual').setAttribute('aria-pressed',drive.manual)
  $('auto').setAttribute('aria-pressed',!drive.manual)
  $('up').hidden=$('down').hidden=!drive.manual
  updatePopsLabel()
  save('overrun',drive.crackle)
  render()
}
$('manual').onclick=()=>{drive.manual=true;tuning()}
$('auto').onclick=()=>{drive.manual=false;tuning()}
$('pops').onclick=()=>{drive.crackle=(drive.crackle+1)%3;tuning()}
$('up').onclick=()=>{if(running)drive.shiftBy(1)}
$('down').onclick=()=>{if(running)drive.shiftBy(-1)}
$('unit').onclick=()=>{mph=!mph;save('unit',mph?'mi':'km');render()}

// Progressive Gas pedal (vertical drag modulation + smooth ramp on hold)
let gasLevel=0, gasDragPointer=null, gasStartY=0, gasDragging=false
function paintGasMeter(){
  const m=$('gasMeter')
  if(!m)return
  const s=active('gas')?Math.round(gasLevel*100)/100:0
  if(uiCache.gasScale!==s){
    uiCache.gasScale=s
    m.style.transform='scaleY('+s+')'
  }
}
function input(){
  for(const id of pedals) $(id).classList.toggle('pressed',active(id))
  if(!active('gas')){gasLevel=0;gasDragPointer=null;gasDragging=false}
  paintGasMeter()
}
function release(id){
  for(const [pointer,name] of points) if(name===id) points.delete(pointer)
  keys.delete(id)
  if($(id).classList.contains('pressed')) input()
}
function releaseAll(){points.clear();keys.clear();gasLevel=0;gasDragPointer=null;gasDragging=false;input()}
for(const id of pedals){
  const btn=$(id)
  btn.oncontextmenu=e=>e.preventDefault()
  btn.onpointerdown=e=>{
    if(btn.disabled||e.button!==0)return
    btn.setPointerCapture(e.pointerId)
    points.set(e.pointerId,id)
    if(id==='gas'){
      gasDragPointer=e.pointerId
      gasStartY=e.clientY
      gasDragging=false
      gasLevel=.25
    }
    input()
  }
  if(id==='gas'){
    btn.onpointermove=e=>{
      if(e.pointerId!==gasDragPointer||!points.has(e.pointerId))return
      if(!gasDragging&&Math.abs(e.clientY-gasStartY)>6)gasDragging=true
      if(gasDragging){
        const rect=btn.getBoundingClientRect()
        const ratio=(rect.bottom-e.clientY)/Math.max(1,rect.height)
        gasLevel=Math.max(.15,Math.min(1,ratio))
        paintGasMeter()
      }
    }
  }
  btn.onpointerup=btn.onpointercancel=btn.onlostpointercapture=e=>{
    if(e.pointerId===gasDragPointer){gasDragPointer=null;gasDragging=false}
    points.delete(e.pointerId)
    input()
  }
  btn.onkeydown=e=>{
    if(e.key==='Enter'&&!btn.disabled&&!btn.hidden){
      e.preventDefault()
      if(!e.repeat){
        if(id==='gas')gasLevel=1
        keys.add(id);input()
      }
    }
  }
  btn.onkeyup=e=>{
    if(e.key==='Enter'){keys.delete(id);input()}
  }
}

const keyboard={ArrowUp:'gas',ArrowDown:'brake',Space:'rev'}
window.onkeydown=e=>{
  if($('trackOptions').open||$('studio').open||$('guide').open||$('catalog').open||e.target===volume||e.altKey||e.metaKey||e.ctrlKey)return
  if(drive.manual && running && ['ArrowLeft','ArrowRight'].includes(e.code)){
    e.preventDefault()
    if(!e.repeat)drive.shiftBy(e.code==='ArrowRight'?1:-1)
    return
  }
  if(e.code==='Space'&&e.target&&e.target.closest&&e.target.closest('button,a,select,input,summary,textarea'))return
  const id=keyboard[e.code]
  if(!id || $(id).disabled || $(id).hidden)return
  e.preventDefault()
  if(!e.repeat){
    if(id==='gas')gasLevel=1
    keys.add(id);input()
  }
}
window.onkeyup=e=>{
  const id=keyboard[e.code]
  if(id){keys.delete(id);input()}
}
window.onblur=releaseAll

let retryTimer
function stopGPS(){
  clearInterval(retryTimer)
  if(watch!==null) navigator.geolocation.clearWatch(watch)
  watch=null;sensor=new SpeedSensor();gpsError=''
}
function gpsText(text,noticeState,metaText){
  const el=$('gpsNotice')
  const label=el.querySelector('.gpsLabel')
  if(label&&label.textContent!==text)label.textContent=text
  if(noticeState&&el.dataset.state!==noticeState)el.dataset.state=noticeState
  const meta=$('gpsMeta')
  if(meta&&metaText!==undefined&&meta.textContent!==metaText)meta.textContent=metaText
}
function startGPS(){
  const current=sensor
  gpsText('Waiting for GPS','stale','')
  $('hint').textContent='Allow precise location. Speed is processed on this device.'
  if(!navigator.geolocation||!window.isSecureContext){gpsError='GPS needs HTTPS. Switch to Test drive.';return}
  let denied=false, pending=0
  function receive(pos){
    if(current!==sensor||denied)return
    const now=Date.now()
    if(sensor.accept(pos,now)){
      gpsError=''
      session.fix(sensor,pos.coords)
      motion?.feedGps?.(sensor.speed,sensor.accuracy,now,session.gps?.turn??0)
    }else if(pos.coords.accuracy>65&&sensor.read(now)===null)gpsError='Low GPS accuracy. Checking movement.'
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
    if(now-Math.max(started,sensor.seen)>6000){started=now;subscribe()}
    if(denied||(pending&&now-pending<6000)||now-sensor.time<1500||!geo.getCurrentPosition)return
    pending=now
    const useLowAcc=now-sensor.time>4000?(alternate=!alternate):false
    try{
      geo.getCurrentPosition(pos=>{if(pending===now){pending=0;receive(pos)}},e=>{if(pending===now){pending=0;failed(e)}},
        {...options,enableHighAccuracy:!useLowAcc,timeout:3500})
    }catch{pending=0;failed({code:2})}
  },1000)
}

// Guard mode switching while actively moving (speed >= 1)
let modeConfirmTarget=null, modeConfirmUntil=0
function switchMode(next){
  if(next===road || starting)return
  if(running && drive.speed>=1){
    const now=Date.now()
    if(modeConfirmTarget!==next || now>modeConfirmUntil){
      modeConfirmTarget=next
      modeConfirmUntil=now+2500
      $('hint').textContent='Tap '+(next?'GPS drive':'Test drive')+' again to switch modes.'
      return
    }
  }
  modeConfirmTarget=null;modeConfirmUntil=0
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
    gpsText('GPS off','off','')
    $('hint').textContent='While parked, start the engine and allow location access.'
  }
  render()
}
$('test').onclick=()=>switchMode(false)
$('road').onclick=()=>switchMode(true)

// Optional external telemetry bridge (wss://)
let telemetryHub=null
function updateBridgeUI(msg,connected){
  if($('bridgeMsg'))$('bridgeMsg').textContent=msg
  if($('bridgeToggle'))$('bridgeToggle').textContent=connected?'Disconnect':'Connect'
}
if($('bridgeUrl'))$('bridgeUrl').value=get('bridgeUrl')||''
if($('bridgeToggle')){
  $('bridgeToggle').onclick=()=>{
    if(telemetryHub){
      telemetryHub.disconnect?.()
      telemetryHub=null
      updateBridgeUI('Disconnected.',false)
      return
    }
    const url=($('bridgeUrl')?.value||'').trim()
    if(!/^wss?:\/\//i.test(url)){
      updateBridgeUI('Enter a valid wss:// (or local ws://) URL.',false)
      return
    }
    if(typeof TelemetryHub==='undefined'){
      updateBridgeUI('Telemetry bridge module unavailable.',false)
      return
    }
    save('bridgeUrl',url)
    try{
      telemetryHub=new TelemetryHub()
      telemetryHub.onStatus=(s)=>updateBridgeUI(s,telemetryHub?.status==='connected'||telemetryHub?.status==='connecting')
      telemetryHub.connectWebSocket(url)
      updateBridgeUI('Connecting to bridge…',true)
    }catch(e){
      telemetryHub=null
      updateBridgeUI(e?.message||'Could not connect to bridge.',false)
    }
  }
}

function loop(now,ignite=false){
  if(!running)return
  const dt=Math.min(.1,Math.max(.001,(now-previous)/1000))
  previous=now
  const nowMs=Date.now()
  let speed=null, measuredAccel=null, bridge=null
  try{bridge=telemetryHub?.read?.()||null}catch{}

  if(road){
    const value=sensor.read(nowMs)
    const imuActive=Boolean(motion?.fusedReady&&performance.now()-(motion.time||0)<500)
    if(bridge&&bridge.speed!=null){
      speed=bridge.speed
      measuredAccel=bridge.longG!=null?bridge.longG*35.3:null
    }else if(imuActive&&motion.fusedSpeed!=null){
      speed=motion.fusedSpeed
      measuredAccel=motion.fusedAccel??sensor.acceleration(nowMs)
    }else{
      speed=value??0
      measuredAccel=sensor.acceleration(nowMs)
    }
    const held=value>0&&nowMs-sensor.time>=5500
    const weak=sensor.accuracy>65&&sensor.source==='waiting'
    let msg, noticeState
    if(bridge&&bridge.speed!=null){msg='Bridge · Live';noticeState='live'}
    else if(held){msg='GPS · Last speed';noticeState='stale'}
    else if(weak&&value!==null){msg='Weak GPS';noticeState='weak'}
    else if(value!==null){
      if(sensor.source==='estimated'){msg='GPS · Estimated';noticeState='estimated'}
      else if(sensor.source==='reported'){msg='GPS · Live';noticeState='live'}
      else{msg='GPS · Stationary';noticeState='live'}
    }else if(gpsError.startsWith('Location denied')){msg='GPS denied';noticeState='error'}
    else if(gpsError.startsWith('Low GPS')){msg='Weak GPS';noticeState='weak'}
    else if(gpsError||sensor.time){msg='GPS · Retrying';noticeState='stale'}
    else{msg='Waiting for GPS';noticeState='stale'}

    const accStr=sensor.accuracy===null?'':'±'+Math.round(sensor.accuracy)+'m'
    const ageStr=sensor.seen?Math.max(0,Math.floor((nowMs-sensor.seen)/1000))+'s':''
    const meta=[accStr,ageStr].filter(Boolean).join(' · ')
    gpsText(msg,noticeState,meta)
    if($('imuBadge'))$('imuBadge').hidden=!(imuActive||(bridge&&bridge.speed!=null))

    const info=sensor.fixes+' fixes · '+(sensor.accuracy===null?'unknown accuracy':'±'+Math.round(sensor.accuracy)+' m')+' · '+(sensor.seen?Math.max(0,Math.floor((nowMs-sensor.seen)/1000))+'s ago':'no fresh data')
    const hint=gpsError.startsWith('Location denied')||gpsError.startsWith('GPS needs')?gpsError:info+' · '+(value===null?'Retrying location':held?'Waiting for next fix':sensor.source==='waiting'?sensor.changes?'Checking motion':'No movement yet':sensor.source==='estimated'?'From positions':'From GPS speed')
    if($('hint').textContent!==hint)$('hint').textContent=hint
  }

  // Smooth progressive ramp on sustained Gas hold (unless user is dragging)
  if(!road&&active('gas')&&!gasDragging&&gasLevel<1){
    gasLevel=Math.min(1,gasLevel+dt*4.5)
    paintGasMeter()
  }
  const brake=!road&&active('brake')
  const gasArg=!road&&!brake&&active('gas')?gasLevel:0
  const latG=bridge?.latG??(motion?.zero&&performance.now()-motion.time<400?motion.x:session.gps?.x)??0
  const turnRate=bridge?.turnRate??motion?.yawRate??session.gps?.turn??0
  const grade=bridge?.grade??motion?.grade??session.gps?.grade??0
  const jerk=motion?.jerk??0
  const stepOpts={latG,turnRate,grade,jerk,pedal:bridge?.pedal??null,gearHint:bridge?.gear??null}

  const audioFrame=drive.step(dt,gasArg,brake,active('rev')&&!speed,speed,measuredAccel,stepOpts)
  if(index===customIndex)audioFrame[5]=0
  audioFrame[10]=cabin
  audioFrame[11]=Number(volume.value)/100
  audioFrame[12]=ignite
  audioFrame[13]=drive.heat??0
  audioFrame[14]=drive.liftRate??0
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
  save('lastStop',String(Date.now()))
  finishMeters()
  stopMediaSession()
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
  $('start').disabled=false
  $('start').querySelector('span').textContent='Start engine'
  $('gas').disabled=$('brake').disabled=true
  if(road){
    gpsText('GPS off','off','')
    if($('imuBadge'))$('imuBadge').hidden=true
    $('hint').textContent=trip.fixes+' fixes · '+trip.stale+' stale · '+trip.changes+' position changes · peak '+Math.round(trip.peak*(mph?.621371:1))+(mph?' mph':' km/h')
  }
  updateMuteWarn()
  render()
}
$('start').onclick=async()=>{
  if(starting)return
  if(running){stop();return}
  stopPreview()
  starting=true
  $('start').disabled=true
  $('start').querySelector('span').textContent='Starting…'
  render()
  try{
    await prepareAudio()
    if(document.hidden){stop();return}
    const lastStop=Number(get('lastStop')||0)
    const isCold=!lastStop||(Date.now()-lastStop>10*60*1000)
    drive.setColdStart?.(isCold)
    running=true
    beginMeters()
    ensureMediaSession()
    loudness();lockScreen()
    document.body.classList.add('on')
    $('start').disabled=false
    $('start').querySelector('span').textContent='Stop engine'
    $('gas').disabled=$('brake').disabled=road
    if(road)startGPS()
    previous=performance.now()
    drive.flareTime=(audioBank.cars[index]?.startup??audioBank.customStart)[2]
    loop(previous,true)
  }catch{
    stop()
    $('hint').textContent='Audio could not start. Try a browser with Web Audio enabled.'
  }finally{
    starting=false
    $('start').disabled=false
  }
}
document.onvisibilitychange=()=>{
  if(document.hidden){
    stopPreview()
    if(running){
      stop()
      $('hint').textContent='Engine stopped while tab was in background.'
    }
  }
}
window.onpagehide=()=>{if(running)stop()}
$('help').onclick=()=>{releaseAll();$('guide').showModal()}
if(!document.fullscreenEnabled)$('expand').hidden=true
function syncFullscreen(){
  const fs=Boolean(document.fullscreenElement)
  $('expand').setAttribute('aria-pressed',fs)
  $('expand').setAttribute('aria-label',fs?'Exit fullscreen':'Enter fullscreen')
}
document.addEventListener('fullscreenchange',syncFullscreen)
$('expand').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{$('expand').hidden=true}
}

// Default to Sport. Keep an explicit choice, including Off, across visits.
const overrun=get('overrun')
if(['0','1','2'].includes(overrun))drive.crackle=Number(overrun)
select(index)
tuning()

function sendBank(){
  const sharedBuf=packBuffers.get(audioBank.shared.file)
  if(!sharedBuf||!node)return
  node.send({
    sharedPcm:sharedBuf.getChannelData(0),
    cars:audioBank.cars.map(c=>({...c,pcm:packBuffers.get(c.file)?.getChannelData(0)||null})),
    custom:voice,
    customStart:audioBank.customStart,
    limits:profiles.map(c=>c.limit)
  })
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

// Live validation for Custom Sound Studio
function validateStudio(){
  const files=['pull','idle','coast'].map(id=>[id,$(id+'File').files[0]])
  for(const [id,file] of files){
    if(file&&file.size>12*1024*1024){
      $('feedback').textContent='The '+id+' file exceeds 12 MB.'
      return false
    }
  }
  const [c,low,high,idle,limit]=['cylinders','lowRPM','highRPM','idleRPM','redline'].map(id=>Number($(id).value))
  const err=typeof validateVoiceParams==='function'?validateVoiceParams(c,low,high,idle,limit):''
  $('feedback').textContent=err
  return !err
}
for(const id of ['pullFile','idleFile','coastFile','cylinders','lowRPM','highRPM','idleRPM','redline']){
  const el=$(id)
  if(el)el.addEventListener(el.type==='file'?'change':'input',validateStudio)
}
if($('resetStudio')){
  $('resetStudio').onclick=()=>{
    $('builder').reset()
    $('feedback').textContent=''
  }
}

async function generateVoice(demo){
  if(!demo&&!validateStudio())return
  const ticket=++generation
  $('generate').disabled=$('demo').disabled=true
  $('feedback').textContent='Reading audio on this device…'
  try{
    const bank=await loadCarAudio(0),rate=ctx.sampleRate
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
    if(node)sendBank()
    $('myCar').textContent=name
    $('myCar').hidden=false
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
let session=new TrackSession(),lapEnabled=false,motion=null,calibration,calTick,attempt=0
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
  const hasMotion=typeof window.DeviceMotionEvent!=='undefined'
  $('motionOn').disabled=running||starting||!hasMotion
  if(!hasMotion&&!motion)$('motionMsg').textContent='Motion sensors unavailable on this browser — using GPS.'
  $('trackOptions').showModal()
}
$('timing').onclick=()=>{
  lapEnabled=!lapEnabled
  $('timing').textContent='Lap timer · '+(lapEnabled?'On':'Off')
  $('timing').setAttribute('aria-pressed',lapEnabled)
}
function orientationEvent(e){
  if(motion&&motion.feedOrientation)motion.feedOrientation(e.alpha,e.beta,e.gamma)
}
function setCalProgress(show,pct=0){
  if($('calProgress'))$('calProgress').hidden=!show
  if($('calFill'))$('calFill').style.transform='scaleX('+Math.max(0,Math.min(1,pct))+')'
}
function removeMotion(message){
  const hadMotion=Boolean(motion)
  attempt++
  clearTimeout(calibration)
  clearInterval(calTick)
  setCalProgress(false,0)
  window.removeEventListener('devicemotion',motionEvent)
  window.removeEventListener('deviceorientation',orientationEvent)
  motion=null
  $('motionMsg').textContent=message
  $('motionOff').hidden=true
  $('mount').disabled=false
  if(hadMotion&&!$('meters').hidden)$('meterNote').textContent=message
}
function motionEvent(e){
  if(!motion)return
  const ready=motion.zero
  motion.read(e,performance.now())
  if(!ready&&motion.zero){
    clearTimeout(calibration)
    clearInterval(calTick)
    setCalProgress(true,1)
    setTimeout(()=>setCalProgress(false,0),400)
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
    if(typeof DeviceOrientationEvent!=='undefined'&&typeof DeviceOrientationEvent.requestPermission==='function'){
      try{await DeviceOrientationEvent.requestPermission()}catch{}
    }
    if(token!==attempt||running||starting)return
    const mountVal=$('mount').value
    motion=new MotionMeter(mountVal==='flat',mountVal)
    $('mount').disabled=true
    $('motionOff').hidden=false
    window.addEventListener('devicemotion',motionEvent)
    window.addEventListener('deviceorientation',orientationEvent)
    const startCal=performance.now()
    setCalProgress(true,.08)
    calTick=setInterval(()=>{
      if(!motion||motion.zero)return
      setCalProgress(true,Math.min(.92,(performance.now()-startCal)/1400))
    },100)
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
    const s=100/Math.max(1,Math.hypot(a,b))
    return [a*s,-b*s]
  }
  const [cx,cy]=xy(x??0,y??0)
  $('gDot').setAttribute('visibility',x==null&&y==null?'hidden':'visible')
  $('gDot').setAttribute('cx',cx)
  $('gDot').setAttribute('cy',cy)
  $('gTrail').setAttribute('points',session.history.map(p=>xy(...p).join(',')).join(' '))
  const rpm=running?drive.rpm/profiles[index].limit:0
  lamps.forEach((lamp,i)=>lamp.classList.toggle('lit',rpm>=.37+i*.05))
  show('shiftText',rpm>=.92?'SHIFT':'SIM RPM')
  $('brakeBar').style.transform='scaleX('+Math.min(1,Math.max(0,-y)).toFixed(3)+')'
  $('powerBar').style.transform='scaleX('+Math.min(1,Math.max(0,y)).toFixed(3)+')'
  const note=!road?'Simulated forward G only':!running?'Enable motion or lap timing in Setup':
    session.laps&&!session.gate?'Lap timer armed · waiting for accurate movement':
    session.laps&&!session.start?'Lap invalid · cross the start line to resume':
    source==='Device motion'?'Device axes · positive is forward and right':
    x==null?'Lateral G needs motion or a reliable course':'Estimated from GPS speed and course'
  show('meterNote',note)
}
$('unit').addEventListener('click',paintMeters)
