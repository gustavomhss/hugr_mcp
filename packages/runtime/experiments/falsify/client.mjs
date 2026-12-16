import {appendFileSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
const [cmd,...args]=process.argv.slice(2)
appendFileSync('log.ndjson',JSON.stringify([cmd,...args])+'\n')
const read=f=>JSON.parse(readFileSync(f))
const docs=read('catalog.json')
const save=x=>writeFileSync('selection.json',JSON.stringify(x,null,2)+'\n',{flag:'wx'})
const show=x=>console.log(JSON.stringify(x))
if(existsSync('registry.mjs')){
  const {registry}=await import('./registry.mjs')
  const idx=registry(docs)
  if(cmd==='search')show(idx.search(args.join(' ')))
  else if(cmd==='show')show(args.map(k=>idx.inspect(k).record))
  else if(cmd==='use')save(idx.subscribe(read(args[0])))
  else throw Error('command')
}else{
  const {search}=await import('./lookup.mjs')
  if(cmd==='search')show(search(read('index.json'),args.join(' ')))
  else if(cmd==='show')show(args.map(id=>docs.find(d=>d.id===id)))
  else if(cmd==='use'){
    const roles=read(args[0])
    if(!Object.values(roles).every(k=>docs.some(d=>d.kind==='contract'&&d.id===k)))throw Error('unknown table')
    save(roles)
  }else throw Error('command')
}
