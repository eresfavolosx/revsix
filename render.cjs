// node render.cjs OUTPUT_DIR [CHECKOUT] — deterministic, full-level 48 kHz stereo.
const path=require('node:path')
const fs=require('node:fs')
const {execFileSync}=require('node:child_process')
const [out,root=__dirname]=process.argv.slice(2)
fs.mkdirSync(out,{recursive:true})
const {Drive,profiles}=require(path.resolve(root,'drive.js'))
const Synth=require(path.resolve(root,'motor.js'))
const bank=require(path.resolve(root,'sounds.js'))
const rate=48000
const decode=(file)=>{
  const data=execFileSync('ffmpeg',['-loglevel','error','-i',path.resolve(root,file),'-ar',String(rate),'-f','f32le','-'],{maxBuffer:64000000})
  return new Float32Array(data.buffer,data.byteOffset,data.length/4)
}
const sharedPcm=decode(bank.shared.file)
for(const c of bank.cars)c.pcm=decode(c.file)
for(const [id,name] of ['gts','turbo','r32','gt500','lfa','ff','svj','m5','gt3rs'].slice(0,profiles.length).entries()){
  let seed=20261212
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const motor=new Synth(rate),drive=new Drive(id)
  drive.flareTime=bank.cars[id].startup?.[2]
  if(process.env.CRACKLE)drive.crackle=Number(process.env.CRACKLE)
  motor.set({sharedPcm,cars:bank.cars,limits:profiles.map(p=>p.limit)})
  const l=new Float32Array(800),r=new Float32Array(800),blocks=[],log=[]
  function play(seconds,gas=false,brake=false,gps=null){
    for(let i=0;i<seconds*60;i++){
      const frame=drive.step(1/60,gas,brake,false,gps)
      log.push([blocks.length/60,drive.speed,drive.gear+1,...frame.slice(0,2)])
      frame[10]=process.env.MIX==='cabin'
      // Output remains at unity for peak analysis. Match the in-app tone.
      frame[11]=Number(process.env.VOLUME??35)/100
      frame[12]=blocks.length===0
      motor.set(frame)
      motor.fill(l,r)
      const block=new Float32Array(1600)
      for(let j=0;j<800;j++){block[2*j]=l[j];block[2*j+1]=r[j]}
      blocks.push(Buffer.from(block.buffer))
    }
  }
  play(2)
  play(5,true)
  play(1)
  play(6,false,false,95)
  play(2,false,true)
  play(3,false,true)
  drive.manual=true
  play(4,true)
  drive.shiftBy(1)
  play(1,true)
  play(1)
  play(4,false,true)
  // Separate closed-throttle 3→2→1 trial at the same road speeds for
  // every car. Keep it after the 29-second main drive for easy A/B edits.
  drive.shiftBy(1)
  play(3,false,false,85)
  play(.5)
  drive.shiftBy(-1)
  play(1)
  play(.70,false,true)
  drive.shiftBy(-1)
  play(1.5)
  play(2,false,true)
  const file=path.join(out,name)
  fs.writeFileSync(file+'.csv','time,kmh,gear,rpm,load\n'+log.map(row=>row.join(',')).join('\n'))
  execFileSync('ffmpeg',['-y','-loglevel','error','-f','f32le','-ar',String(rate),'-ac','2','-i','-','-c:a','pcm_s24le',file+'.wav'],{input:Buffer.concat(blocks)})
}
