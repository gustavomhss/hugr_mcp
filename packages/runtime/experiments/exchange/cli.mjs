import {readFileSync,writeFileSync,linkSync,unlinkSync,existsSync,mkdirSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {registry,digest,requireThat} from './registry.mjs'
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const add=(file,value)=>{
  const tmp=file+'.'+randomUUID()+'.tmp'
  writeFileSync(tmp,JSON.stringify(value,null,2)+'\n',{flag:'wx'})
  try{linkSync(tmp,file)}finally{unlinkSync(tmp)}
}
function main([command,...args]){
  const file=process.env.HUGR_INDEX||'catalog.json'
  const dir=file+'.d'
  const files=()=>existsSync(dir)?readdirSync(dir).filter(f=>f.endsWith('.json')).sort():[]
  const load=()=>registry([...read(file),...files().flatMap(f=>read(join(dir,f)))])
  if(command==='publish'){
    mkdirSync(dir,{recursive:true})
    const mutex=join(dir,'.publishing')
    writeFileSync(mutex,'',{flag:'wx'})
    try{
      const docs=read(args[0])
      requireThat(Array.isArray(docs)&&docs.length>0,'expected an array')
      const updated=registry([...load().entries(),...docs])
      add(join(dir,digest(docs)+'.json'),docs)
      return docs.map(d=>({id:d.id,qualified:updated.inspect(d.id).qualified}))
    }finally{unlinkSync(mutex)}
  }
  const index=load()
  if(command==='search')return index.search(args.join(' '))
  if(command==='show')return args.map(k=>index.inspect(k))
  if(command==='check')return registry([...index.entries(),...read(args[0])]).entries().length
  if(command==='subscribe'){
    const lock=index.subscribe(read(args[0]))
    add(args[1]||'subscription.json',lock)
    return lock
  }
  if(command==='export'){
    const docs=index.entries()
    add(args[0],docs)
    return {entries:docs.length,sha256:digest(docs)}
  }
  throw Error('search [terms] | show ID... | check batch.json | publish batch.json | subscribe roles.json [lock.json] | export new.json')
}
try{console.log(JSON.stringify(main(process.argv.slice(2))))}
catch(e){console.error(e.message);process.exitCode=1}
