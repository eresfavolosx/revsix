// Only these static files are eligible for publication.
const fs=require('node:fs')
const path=require('node:path')
const dir=path.join(__dirname,'staged-hosting')
fs.mkdirSync(dir,{recursive:true})
const files=['index.html','app.js','custom.js','telemetry.js','drive.js','motor.js','sounds.js','style.css','icon.svg','garage.webp','japan.webp','legends.webp','ff.webp']
if(fs.readdirSync(dir).some(f=>!files.includes(f))) throw Error('Unexpected files in staged-hosting')
for(const f of files)fs.copyFileSync(path.join(__dirname,f),path.join(dir,f))
