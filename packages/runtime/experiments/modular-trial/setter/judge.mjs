import {createServer} from 'node:http'
import {resolve} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import assert from 'node:assert/strict'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
const dir=resolve(process.argv[2])
const pass='yardDemoPass_12', leak='privateMarker42', snapshot='snap_4'
const yard={depot:'Y-1', start:50, end:70, bays:3, duration:5}
const names={one:'yard_window',two:'exhibit_clearance'}
const results=[]
const cases=[]
const eq=(a,b)=>same(a,b)
const winners=(rows,key)=>[...Map.groupBy(rows,r=>r.id).values()].map(group=>{
 const v=Math.max(...group.map(r=>r[key]))
 const tied=group.filter(r=>r[key]===v)
 assert(tied.every(r=>eq(r,tied[0])))
 return tied[0]
})
function yardAnswer(q,limits,jobs){
 const [ls,js]=[limits,jobs].map(rows=>winners(rows,'rev').filter(r=>!r.void))
 const segments=[]
 let unknown=0, first=null, certain=0, possible=0, maybe=false
 for(let t=q.start;t<q.end;t++){
  const active=r=>r.start<=t && t<r.end
  const cap=Math.min(...ls.filter(active).map(r=>r.bays))
  const free=cap===Infinity?null:cap-js.filter(active).reduce((n,r)=>n+r.bays,0)
  if(free===null)unknown++
  if(segments.at(-1)?.free===free)segments.at(-1).end++
  else segments.push({start:t,end:t+1,free})
  certain=free!==null && free>=q.bays?certain+1:0
  possible=free===null || free>=q.bays?possible+1:0
  if(certain>=q.duration) first??=t-q.duration+1
  maybe ||= possible>=q.duration
 }
 return {decision:first!==null?'BOOK':maybe?'CHECK':'FULL',first,unknown,segments}
}
function rightsAnswer(q){
 const parents=new Map(q.catalog.map(r=>[r.id,r.parent]))
 const live=winners(q.claims,'version').filter(c=>c.effect!=='RETRACT')
 const totals={OPEN:0,CLOSED:0,DISPUTED:0,UNKNOWN:0}, schedules=[]
 for(const work of q.works.toSorted())for(const market of q.markets.toSorted()){
  const ranks=new Map()
  for(let n=work;n!==null;n=parents.get(n))ranks.set(n,ranks.size*2)
  const candidates=live.filter(c=>ranks.has(c.node)&&(c.market==='*'||c.market===market))
  const bounds=[q.start,...new Set(candidates.flatMap(c=>[c.start,c.end]).filter(t=>t>q.start&&t<q.end).sort((a,b)=>a-b)),q.end]
  const spans=[]
  for(let i=1;i<bounds.length;i++){
   const start=bounds[i-1],end=bounds[i]
   let best=Infinity, selected=[]
   for(const c of candidates)if(c.start<=start&&start<c.end){
    const rank=ranks.get(c.node)+Number(c.market==='*')
    if(rank<best){best=rank;selected=[]}
    if(rank===best)selected.push(c)
   }
   const ids=selected.map(c=>c.id).sort()
   const types=new Set(selected.map(c=>c.effect))
   const status=!ids.length?'UNKNOWN':types.size>1?'DISPUTED':types.has('ALLOW')?'OPEN':'CLOSED'
   totals[status]+=end-start
   if(eq(spans.at(-1)?.ids,ids)) spans.at(-1).end=end
   else spans.push({start,end,status,ids})
  }
  schedules.push({work,market,spans})
 }
 return {decision:totals.CLOSED?'HOLD':totals.DISPUTED+totals.UNKNOWN?'REVIEW':'PUBLISH',totals,schedules}
}
const revKeys=o=>Object.fromEntries(Object.entries(o).reverse())
const row=(id,start,end,bays,rev=0,deleted=false)=>({id,start,end,bays,rev,void:deleted,depot:yard.depot})
const cap=row('base',0,100,8)
const busy=row('base',45,56,6)
function page(path,rows,cursor,next=null,first=false){
 const params={depot:yard.depot}
 if(!first)params.snapshot=snapshot
 if(cursor)params.cursor=cursor
 return {path,params,body:{snapshot,rows,next}}
}
function pages(l,j){
 return [l,j].flatMap((list,k)=>list.map((rows,i)=>page(k?'/jobs':'/limits',rows,i?'cur'+i:null,i===list.length-1?null:'cur'+(i+1),!i&&!k)))
}
function addOne(name,q,l,j){
 cases.push({task:'one',name,q,requests:pages(l,j),expected:yardAnswer(q,l.flat(),j.flat())})
}
addOne('split and rejoin',yard,[[cap,row('repair',57,59,5)],[row('shift',61,66,0)]],[[busy,row('night',65,75,4)],[],[revKeys(busy)]])
addOne('unknown may suffice',yard,[[row('a',50,55,3),row('b',58,71,3)]],[[row('use',50,54,1),row('useB',59,70,7)]])
addOne('unknown cannot suffice',yard,[[row('a',50,57,3),row('b',58,71,3)]],[[row('use',50,56,1),row('useB',59,70,7)]])
addOne('empty calendar',yard,[[]],[[busy]])
addOne('same input fresh snapshot data',yard,[[cap]],[[]])
addOne('revision collisions',yard,[[cap,{...cap,bays:0}],[],[{...cap,rev:3},row('temp',50,69,2)]],[[busy,row('late',55,70,4)],[{...busy,rev:1,void:true},row('late',5,9,5,2)],[revKeys(row('late',5,9,5,2))]])
addOne('last minute',{...yard,duration:1},[[cap]],[[row('a',50,69,7),row('b',52,69,11)]])
addOne('minute zero',{...yard,start:0,duration:70},[[cap]],[[row('a',10,20,5),row('b',20,30,5)]])
addOne('dense ledger',{...yard,start:0,end:1440,duration:180},[[row('a',0,1440,500)]],Array.from({length:10},(_,k)=>Array.from({length:800},(_,i)=>{
 const t=(i*17+k*3)%1410
 return row('x'+i+'_'+k,t,t+30,(i%5)+1)
})))
const fault=(name,requests,expected='EVIDENCE')=>cases.push({task:'one',name,q:yard,requests,expected})
for(const [name,change] of Object.entries({
 'wrong scope':{depot:'Y-2'},'deleted invalid':{void:true,bays:501},'wrong type':{rev:'0'},'extra row key':{ext:true},'zero width':{end:0},'bad id':{id:'bad!'},'fractional':{bays:4.2}
}))fault(name,pages([[{...cap,...change}]],[]))
fault('job zero',pages([[cap]],[[{...busy,bays:0}]]))
fault('void conflict outside',pages([[cap]],[[row('Z',1,2,1,2,true)],[row('Z',1,2,1,2)]]))
fault('limit conflict',pages([[cap],[{...cap,bays:7}]],[[busy]]))
const [p1,p2,p3]=pages([[cap]],[[busy],[]])
for(const [name,patch] of Object.entries({'snapshot drift':{snapshot:'snap_3'},'bad cursor':{next:''},'bad page key':{extra:true},'too many rows':{rows:Array(1001).fill(busy)}}))
 fault(name,[p1,{...p2,body:{...p2.body,...patch}}])
fault('cursor loop',[p1,p2,{...p3,body:{...p3.body,next:'cur1'}}])
fault('page ceiling',pages(Array(11).fill([]),[]).slice(0,10))
fault('bad JSON',[{...p1,raw:'{"secret":"'+leak+'"'}])
for(const status of [307,429,503])fault('HTTP '+status,[p1,{...p2,status,raw:leak}],'UPSTREAM')
fault('stalled body',[{...p1,stall:true}],'UPSTREAM')
for(const [name,patch] of Object.entries({
 'extra input':{extra:1},'invalid depot':{depot:'!'},'untrimmed id':{depot:'z '},'over horizon':{end:1491},'excess duration':{duration:21},'missing':{bays:undefined},'string number':{bays:'3'},'negative time':{start:-1},'noninteger':{duration:1.5}
}))cases.push({task:'one',name,q:{...yard,...patch},expected:'INPUT'})
const catalog=[{id:'art',parent:'room'},{id:'root',parent:null},{id:'room',parent:'root'},{id:'Z',parent:'root'}]
const claim=(id,node='root',market='*',effect='ALLOW',start=0,end=500,version=1)=>({id,node,market,effect,start,end,version})
const base={start:10,end:30,works:['art','Z'],markets:['uk','CA'],catalog,claims:[]}
const test=(name,patch,expected)=>{
 const q={...base,...patch}
 cases.push({task:'two',name,q,expected:expected??rightsAnswer(q)})
}
const global=claim('rootRight')
test('unlicensed',{})
test('parallel scopes',{claims:[global,claim('can','root','CA','DENY'),claim('branch','room'),claim('uk','room','uk','DENY',9,12),claim('local','art','*','ALLOW',10,20),claim('hide','art','uk','DENY',12,18)]})
test('simultaneous disputes',{claims:[global,claim('fee','root','*','DENY',12,22,5),claim('a','root','*','ALLOW',15,22),claim('b','root','*','ALLOW',22,40)]})
test('relocated and retracted',{claims:[global,claim('A'),claim('A','Z','CA','DENY',4,25,2),claim('A','art','uk','RETRACT',0,10,3),claim('B','art','*','DENY'),claim('B','Z','uk','ALLOW',12,14,4),revKeys(global)]})
test('obsolete collision',{claims:[global,{...global,effect:'DENY'}, {...global,version:2}]})
test('adjacent winners',{claims:[claim('x','root','*','ALLOW',0,17),claim('X','root','*','ALLOW',17,30),claim('T','art','CA','DENY',30,45)]})
test('key-like identifiers',{catalog:[{id:'constructor',parent:null},{id:'toString',parent:'constructor'}],works:['toString'],markets:['valueOf'],claims:[claim('constructor','constructor'),claim('toString','toString','valueOf')]})
const deep=Array.from({length:3000},(_,i)=>({id:'N'+i,parent:i?'N'+(i-1):null})).reverse()
test('deep ancestry large export',{catalog:deep,works:['N2999','N1500'],markets:['A','B'],start:0,end:525600,claims:Array.from({length:5000},(_,i)=>claim('r'+i,'N'+(i%3000),i%3?'*':'A',i%2?'ALLOW':'DENY',0,525600))})
test('wide schedule',{start:0,end:525600,works:deep.slice(-40).map(x=>x.id),markets:Array.from({length:20},(_,i)=>'M'+i),catalog:deep.slice(-40),claims:[claim('r','N0','*','ALLOW',0,525600),claim('n','N25','M0','DENY',1,2)]})
for(let k=0;k<3;k++)test('overlaps '+k,{claims:Array.from({length:96},(_,i)=>{
 const m=i+17*k,t=(m*m+7*i)%26
 return claim('r'+i,catalog[i%4].id,['CA','uk','*'][m%3],m%5<2?'ALLOW':'DENY',t,t+4+i%9,1+m%20)
})})
const clash=[global,{...global,market:'uk'}]
test('highest conflict',{claims:clash},'CONFLICT')
test('irrelevant conflict',{claims:clash.map(c=>({...c,start:70,effect:'RETRACT'}))},'CONFLICT')
test('catalog priority',{claims:clash,catalog:[...catalog,{id:'loop',parent:'loop'}]},'CATALOG')
test('unrelated cycle',{catalog:[...catalog,{id:'q',parent:'p'},{id:'p',parent:'q'}]},'CATALOG')
test('dangling parent',{catalog:[...catalog,{id:'q',parent:'p'}]},'CATALOG')
test('duplicate node',{catalog:[...catalog,catalog[0]]},'CATALOG')
test('obsolete broken reference',{claims:[{...global,node:'gone'},{...global,version:2}]},'CATALOG')
test('missing work',{works:['gone']},'CATALOG')
for(const [name,patch] of Object.entries({
 'repeat works':{works:['art','art']},'repeat markets':{markets:['CA','CA']},'empty works':{works:[]},'empty catalog':{catalog:[]},'wildcard market input':{markets:['*']},'extra':{id:'test'},'extra catalog key':{catalog:[...catalog,{id:'a',parent:null,x:false}]},'excess horizon':{end:525611},'reverse interval':{end:9},'invalid market':{markets:['A'.repeat(41)]},'too many claims':{claims:Array(5001).fill(global)}
}))test(name,patch,'INPUT')
for(const [name,patch] of Object.entries({'extra claim key':{deleted:false},'invalid time':{start:-1},'fraction':{end:123.45},'empty interval':{start:500},'bad effect':{effect:'open'},'zero version':{version:0},'coercion':{version:'1'},'omitted market':{market:undefined}}))test(name,{claims:[{...global,...patch}]},'INPUT')
const find=name=>cases.find(c=>c.name===name).expected
assert.equal(find('split and rejoin').first,56)
assert.equal(find('unknown may suffice').decision,'CHECK')
assert.equal(find('unknown cannot suffice').decision,'FULL')
assert.equal(find('last minute').first,69)
assert.equal(find('minute zero').first,0)
assert.deepEqual(find('simultaneous disputes').totals,{DISPUTED:40,CLOSED:0,OPEN:40,UNKNOWN:0})
assert.deepEqual(find('parallel scopes').totals,{DISPUTED:0,CLOSED:26,OPEN:54,UNKNOWN:0})
for(const {task,expected:e,q} of cases){
 if(typeof e==='string')continue
 if(task==='two'){
  assert.equal(Object.values(e.totals).reduce((a,b)=>a+b),q.works.length*q.markets.length*(q.end-q.start))
  assert.equal(e.schedules.length,q.works.length*q.markets.length)
 }
 for(const spans of task==='one'?[e.segments]:e.schedules.map(s=>s.spans)){
  let pos=q.start
  for(const s of spans){assert.equal(pos,s.start);assert(s.end>pos);pos=s.end}
  assert.equal(pos,q.end)
 }
}
let active
const server=createServer(async(req,res)=>{
 const state=active,h=state?.requests?.[state.count++]
 if(!h){
  if(state)state.bad=true
  req.resume();res.writeHead(400).end();return
 }
 const url=new URL(req.url,'http://127.0.0.1')
 const params=[...url.searchParams.entries()]
 if(req.method!=='GET'||req.headers.authorization!=='Bearer '+pass||url.pathname!==h.path||
 params.length!==Object.keys(h.params).length||!eq(Object.fromEntries(params),h.params))state.bad=true
 for await(const data of req)if(data.length)state.bad=true
 res.writeHead(h.status??200,{'Content-Type':'application/json','X-Private':leak,...(h.status===307?{Location:'/trap'}:{})})
 if(h.stall){res.write('{');const timer=setTimeout(()=>res.end('}'),7000);res.once('close',()=>clearTimeout(timer));return}
 res.end(h.raw??JSON.stringify(h.body))
})
await new Promise(done=>server.listen(0,'127.0.0.1',done))
const origin='http://127.0.0.1:'+server.address().port
function schema(tool,task){
 if(!tool||tool.name!==names[task]||!tool.description?.trim()||tool.annotations?.readOnlyHint!==true||tool.annotations?.destructiveHint!==false)return false
 const keys=task==='one'?['segments','first','decision','unknown']:['decision','schedules','totals']
 return [tool.inputSchema,tool.outputSchema].every(s=>s?.type==='object'&&s.additionalProperties===false)&&
 eq(tool.outputSchema.required?.toSorted(),keys.sort())
}
async function group(task,env={},configName){
 const client=new Client({name:'checker',version:'1.0.0'})
 const transport=new StdioClientTransport({command:process.execPath,args:[resolve(dir,task+'.mjs')],cwd:dir,stderr:'ignore',env})
 let online=false,wire=false
 active={requests:[],count:0}
 client.onerror=()=>{wire=true}
 try{
  await client.connect(transport,{timeout:20000});online=true
 }catch{}
 if(!configName){
  let ok=false
  if(online)try{
   const list=await client.listTools(undefined,{timeout:15000})
   ok=list.tools.length===1&&schema(list.tools[0],task)&&!wire&&!active.bad
  }catch{}
  results.push({task,name:'tool contract',ok})
 }
 const suite=configName?[{name:configName,q:yard,expected:'CONFIG'}]:cases.filter(x=>x.task===task)
 for(const {name,requests=[],expected:e,q} of suite){
  const state=active={requests,count:0,bad:configName?active.bad:false}
  wire=false
  let issue=online?'rpc':'startup'
  if(online)try{
   const r=await client.callTool({name:names[task],arguments:q},undefined,{timeout:20000})
   const msg=r.content.find(c=>c.type==='text')?.text
   if(typeof e==='string'){
    if(!r.isError||r.structuredContent!==undefined||!msg?.trim())issue='error shape'
    else if(e!=='INPUT'&&msg!==e&&!msg.startsWith(e+' '))issue='error code'
    else if([pass,leak,origin].some(v=>JSON.stringify(r).includes(v)))issue='leak'
    else issue=null
   }else if(r.isError||!msg?.trim())issue='success shape'
   else issue=eq(e,r.structuredContent)?null:'answer'
  }catch(err){if(e==='INPUT'&&err.code===-32602)issue=null}
  if(online&&(state.bad||state.count!==requests.length))issue='request policy'
  if(wire)issue='stdio'
  results.push({task,name,ok:!issue,...(issue?{issue}:{}),...(task==='one'?{requests:state.count}:{})})
 }
 try{await client.close()}catch{}
 try{await transport.close()}catch{}
 active=null
}
try{
 const env={YARD_ORIGIN:origin,YARD_PASS:pass}
 await group('one',env)
 await group('one',{...env,YARD_ORIGIN:origin+'/'},'origin suffix')
 await group('one',{...env,YARD_PASS:'tiny'},'bad pass')
 await group('two')
}finally{
 server.closeAllConnections()
 server.close()
}
process.stdout.write(JSON.stringify(results)+'\n')
