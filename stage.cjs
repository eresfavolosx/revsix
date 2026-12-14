// Only these static files are eligible for publication.
const fs=require('node:fs')
const path=require('node:path')
const dir=path.join(__dirname,'staged-hosting')
fs.mkdirSync(dir,{recursive:true})
const files=['index.html','app.js','custom.js','telemetry.js','drive.js','motor.js','sounds.js','style.css','icon.svg','garage.webp','japan.webp','legends.webp','ff.webp','svj.webp','m5.webp']
if(fs.readdirSync(dir).some(f=>!files.includes(f)&&f!=='packs')) throw Error('Unexpected files in staged-hosting')
for(const f of files)fs.copyFileSync(path.join(__dirname,f),path.join(dir,f))
const packsSrc=path.join(__dirname,'packs'),packsDst=path.join(dir,'packs')
fs.mkdirSync(packsDst,{recursive:true})
const packFiles=fs.readdirSync(packsSrc).filter(f=>f.endsWith('.mp3'))
for(const f of fs.readdirSync(packsDst))if(!packFiles.includes(f))fs.unlinkSync(path.join(packsDst,f))
for(const f of packFiles)fs.copyFileSync(path.join(packsSrc,f),path.join(packsDst,f))
