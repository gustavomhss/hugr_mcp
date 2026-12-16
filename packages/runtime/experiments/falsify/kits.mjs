import {mkdirSync,copyFileSync,symlinkSync,writeFileSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {domains,packet,verify} from './dialect.mjs'
import {build} from './lookup.mjs'
verify()
const [root,...tags]=process.argv.slice(2)
for(const tag of tags){
  const [m,d,b]=tag,h=m==='h',target=join(root,tag)
  mkdirSync(target)
  const cp=(file,to=file.split('/').at(-1))=>copyFileSync(file,join(target,to))
  const put=(name,obj)=>writeFileSync(join(target,name),JSON.stringify(obj))
  if(b==='u'){
    const {catalog}=await import('./index.mjs')
    const docs=await catalog(m,d,5000)
    cp('CONSUME.md','JOB.md')
    cp(d+'/TASK.md')
    cp('client.mjs')
    put('catalog.json',docs)
    if(h)cp('../exchange/registry.mjs')
    else {cp('lookup.mjs');put('index.json',build(docs))}
    continue
  }
  cp(b==='r'?'CHANGE.md':'PUBLISH.md','JOB.md')
  cp(m.toUpperCase()+'.md','FORMAT.md')
  cp('check.mjs')
  cp('WORK.md')
  if(h){
    cp('../exchange/registry.mjs')
    cp('../exchange/GUIDE.md')
  }else{
    cp('library.ts')
    symlinkSync(realpathSync('../../node_modules'),join(target,'node_modules'),'dir')
    put('package.json',{type:'module'})
  }
  if(b==='r'){
    const ext=h?'json':'ts'
    cp('authors/'+m+d+'x/publish.'+ext,'original.'+ext)
  }
  put('vendor.json',packet(d,b==='x'?'x':'y',b==='r'))
}
