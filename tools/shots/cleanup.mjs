import {execSync} from 'child_process'
const out=execSync('powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name=\'msedge.exe\'\\" | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress"',{maxBuffer:64e6}).toString()
const rows=JSON.parse(out)
const list=Array.isArray(rows)?rows:[rows]
const mine=list.filter(r=>r.CommandLine&&r.CommandLine.includes('bwcdp')&&r.CommandLine.includes('headless'))
console.log('total msedge',list.length,'mine',mine.length)
for(const r of mine){try{execSync('taskkill /PID '+r.ProcessId+' /T /F',{stdio:'ignore'})}catch{}}
console.log('killed',mine.length)
