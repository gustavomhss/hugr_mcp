import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {decide,discover,manifest,names,publicTools} from './gate.mjs'

const [command,source,destination,adapter]=process.argv.slice(2)
const base=fileURLToPath(new URL('.',import.meta.url))
const dir=resolve(destination)
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const save=(file,value)=>writeFileSync(join(dir,file),JSON.stringify(value,null,2)+'\n',{mode:0o600,flag:'wx'})
const text=file=>readFileSync(join(base,file),'utf8')
mkdirSync(dir,{recursive:true,mode:0o700})
// Only public descriptors and the instructions go to either model.
const request=(task,tools,draft)=>({instructions:text('semantic.md')+'\n'+text('propose.md')+
  (task==='review'?'\n'+text('review.md'):''),tools,...draft&&{proposals:draft}})
function infer(role,packet) {
  const [exe,...args]=read(adapter)[role]
  return JSON.parse(execFileSync(exe,args,{input:JSON.stringify(packet),encoding:'utf8',timeout:300000,
    maxBuffer:2**20,stdio:['pipe','pipe','ignore']}))
}
const hosts=read(source)
if(command==='discover'||command==='auto') {
  const unique=new Map(), pins=[]
  for (const host of hosts) {
    const catalog=await discover(host)
    pins.push(manifest(catalog))
    for(const tool of publicTools(catalog))unique.set(tool.id,tool)
  }
  const tools=[...unique.values()].sort((a,b)=>a.id.localeCompare(b.id))
  save('pins.json',pins)
  const packet=request('propose',tools)
  save('request.json',packet)
  if(command==='auto')save('proposals.json',infer('propose',packet))
}
if(command==='review'||command==='auto'){
  const packet=request('review',read(join(dir,'request.json')).tools,read(join(dir,'proposals.json')))
  save('review-request.json',packet)
  if(command==='auto')save('review.json',infer('review',packet))
}
if(command==='apply'||command==='auto') {
  const pins=read(join(dir,'pins.json'))
  const answers={proposals:read(join(dir,'proposals.json')),review:read(join(dir,'review.json'))}
  const decisions=[]
  for(const [i,host] of hosts.entries()){
    const catalog=await discover(host)
    if(pins[i]!==manifest(catalog))throw Error('catalog_drift')
    const result=decide(catalog,answers)
    decisions.push(result.decisions)
    save('binding-'+i+'.json',{manifest:pins[i],candidates:host.candidates,selected:result.selected})
    if(Object.hasOwn(host.fixed,'auto'))throw Error('reserved_alias')
    save('host-'+i+'.json',{servers:{...host.fixed,auto:{
      command:process.execPath,args:[join(base,'facade.mjs'),join(dir,'binding-'+i+'.json')],allow:Object.values(names)
    }}})
  }
  save('decisions.json',decisions)
}
if(!['auto','discover','review','apply'].includes(command))throw Error('invalid_mode')
