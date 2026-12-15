import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {writeFileSync as write,mkdirSync,realpathSync} from 'node:fs'
import {entries as previousEntries,tools} from './scope.mjs'

export const here=fileURLToPath(new URL('.',import.meta.url))
export const root=realpathSync(process.argv[2])
const base=resolve(process.env.SERVER_HOME||join(here,'servers'))
const git=join(root,'repo'), files=join(root,'data'),mem=join(root,'memory.jsonl'),db=join(root,'ledger.db')
const run=(cmd,args,opts={})=>execFileSync(cmd,args,{encoding:'utf8',...opts}).trim()
export function seed(entries=previousEntries){
  const repo=(...a)=>run('git',a,{cwd:git,env:{PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',HOME:root}})
  mkdirSync(git)
  mkdirSync(files)
  const graph=[],rows=[]
  for(const {ref,text,meta} of entries){
    if(meta.server==='vault') write(join(files,ref),text)
    if(meta.server==='archive') write(join(git,ref),text)
    if(meta.server==='graph'){
      const parts=text.match(/[\s\S]{1,83}/gu)
      graph.push(JSON.stringify({type:'entity',name:ref,entityType:'export',
        observations:parts.map((s,i)=>(i+1)+'/'+parts.length+':'+s).reverse()}))
    }
    if(meta.server==='store'){
      Buffer.from(text).toString('base64').match(/.{1,101}/g).forEach((chunk,pos)=>rows.unshift([ref,pos,chunk]))
    }
  }
  write(mem,graph.join('\n')+'\n')
  run(join(base,'db/bin/python'),['-c',`
import sqlite3, json, sys
with sqlite3.connect(sys.argv[1]) as con:
    con.execute("CREATE TABLE chunks(ref TEXT, pos INTEGER, chunk TEXT)")
    con.executemany("INSERT INTO chunks VALUES (?,?,?)",json.load(sys.stdin))
`,db],{input:JSON.stringify(rows)})
  repo('init','-q')
  function commit(){
    repo('add','.')
    repo('-c','user.email=trial@example.invalid','-c','user.name=Fixture','commit','-qm','revision')
  }
  commit()
  const commitId=repo('rev-parse','HEAD')
  for(const {ref,meta} of entries)if(meta.server==='archive') write(join(git,ref),'{}')
  commit()
  const index=entries.map(({meta,ref})=>({...meta,locator:{
    vault:{path:join(files,ref)},graph:{name:ref},store:{ref},archive:{repo:git,path:ref,commit:commitId}
  }[meta.server]}))
  write(join(root,'index.json'),JSON.stringify(index))
}

// Start each vendor's own entrypoint with its own runtime. Load Python
// packages before the frozen 10s handshake timer. No saved RPC responses.
export async function start(arm){
  const log=join(root,arm+'.ndjson')
  write(log,'',{flag:'wx'})
  const servers={}, release=[]
  const node=process.env.SERVER_NODE||process.execPath
  const bin=name=>join(base,'node_modules/.bin/mcp-server-'+name)
  const python=(v,name,...args)=>[join(base,v,'bin/python'),'-c',
    'from mcp_server_'+name+' import main\nimport os\nos.write(3,b"1")\nmain()',...args]
  const configs={
    vault:[node,bin('filesystem'),files],graph:[node,bin('memory')],
    store:python('db','sqlite','--db-path',db),archive:python('py','git','--repository',git)
  }
  await Promise.all(Object.entries(configs).map(async ([id,[cmd,...args]])=>{
    const socket=join(root,arm+'-'+id+'.sock')
    const child=spawn(cmd,args,{cwd:root,env:{PATH:process.env.PATH,HOME:root,LANG:'en_US.UTF-8',
      MEMORY_FILE_PATH:mem,GIT_CONFIG_NOSYSTEM:'1'},stdio:['pipe','pipe','inherit','pipe']})
    child.stdin.on('error',()=>{})
    const exit=once(child,'exit')
    release.push(()=>child.kill())
    if(id==='archive'||id==='store')await Promise.race([once(child.stdio[3],'data'),exit.then(()=>{throw Error(id+' exited before load')})])
    const listener=createServer(conn=>{
      listener.close()
      conn.on('error',()=>{})
      conn.pipe(child.stdin)
      child.stdout.pipe(conn)
      conn.on('close',()=>child.stdin.end())
    }).listen(socket)
    release.push(()=>listener.close())
    await once(listener,'listening')
    servers[id]={command:process.execPath,args:[join(here,'tap.mjs'),socket,id,log],allow:[tools[id]]}
  }))
  return {servers,close:()=>release.forEach(f=>f())}
}
