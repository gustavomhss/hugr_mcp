import {spawn} from 'node:child_process'
import {randomBytes,createHash} from 'node:crypto'
import {writeFileSync,readFileSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {createInterface} from 'node:readline'
const demo=process.argv[2]==='--demo'
const dir=resolve(process.argv[demo?3:2])
const names={
 source:['airing_sheet','sky_requests','draft_schedule'],
 index1:['cue_registry','certification','live_index'],
 index2:['instrument_clearance','live_index','audio_identities'],
 book1:['team_credits','permission_journal','projected_balances'],
 book2:['projected_balances','grants_history','quota_snapshot']
}
function host(deployment,token){
 const vendors=deployment==='a'?['source','book1','index1']:['index2','source','book2']
 return {servers:Object.fromEntries(vendors.map((v,i)=>[(demo?['alpha','beta','gamma']:['oak','pine','fir'])[i],{command:process.execPath,args:[join(import.meta.dirname,'provider.mjs'),v,...(token?[token]:[])],allow:names[v]}]))}
}
const cases=[]
function add(task,name,org,batch,offset,expected){
 const input={task,org,batch,asOf:new Date(Date.parse('2028-04-01T00:00:00Z')+offset*1000).toISOString()}
 const failure=typeof expected==='string'
 cases.push({input,name,kind:failure?'failure':'report',want:failure?{task,error:expected}:{task,rows:expected.sort((a,b)=>a.id<b.id?-1:1)}})
}
const one=(...a)=>add('one',...a),two=(...a)=>add('two',...a)
const a=(id,decision,m='',...evidence)=>({id,decision,masters:m?[m]:[],evidence})
const q=(id,decision,quality,debit=0,...conflicts)=>({id,decision,quality,debit,conflicts})
function mix(t){
 const current=t===-1?[['DENIED','k']]:[['CLEAR','a','b','w']]
 return [a('S1',current[0][0],'M',...current[0].slice(1)),a('S10',current[0][0],'M',...current[0].slice(1)),
  a('S3','UNMAPPED'),a('S5','CLEAR','N','uk'),a('S7','DENIED','M',...(t===-6?['d','d4']:t===1?['d2','d3','d4']:['d2','d4'])),
  t===-6?a('S9','CLEAR','N','n','nt'):a('S9','GAP','N','n'),{...a('S11','AMBIGUOUS','','i10','i2','i8'),masters:['N','X']}]
}
function night(hold){
 return [q('M','BOOKED','v',4),q('C','BOOKED','uv',1),q('K','QUALITY',null),q('G','EXPIRES','r'),q('H','QUALITY','w'),
  ...(hold?[...['A','J','B','D','E','F'].map(id=>q(id,'QUALITY','t2')),q('I','BUSY','uv',0,'C'),q('L','BOOKED','v',2)]:
   [q('A','BOOKED','p',3),q('J','BUSY','p',0,'A'),q('B','BUSY','p',0,'C'),q('I','BUSY','uv',0,'A','C'),q('L','FUNDS','v'),q('D','FUNDS','p'),q('E','BOOKED','p',6),q('F','FUNDS','p')])]
}
one('adjacency','north','mix',0,mix(0))
two('priority','north','mix',-1,night(false))
one('older','north','mix',-6,mix(-6))
two('hold','north','mix',0,night(true))
one('scope','south','mix',0,[a('S1','GAP','m','a','b'),a('S2','CLEAR','m','d')])
two('scope','south','mix',0,[q('F','BOOKED','q5',6),q('B','EXPIRES','q2'),q('C','BOOKED','q3',8),q('D','BOOKED','q1',1),q('A','BUSY','q4',0,'C'),q('E','FUNDS','q6'),q('G','FUNDS','q6')])
one('before-void','north','mix',-1,mix(-1))
one('empty','qa','silence',0,[])
two('empty','qa','idle',0,[])
for(const [fn,first,second,third] of [[one,'sheet','identity','rights'],[two,'requests','quality','credits']]){
 fn('missing','qa','none',0,first)
 fn('page-reference','qa','mist',0,second)
 fn('page-ledger','qa','rain',0,third)
 fn('empty-incomplete','qa','cloud',0,fn===one?third:second)
}
one('no-grant','qa','still',0,[a('J','GAP','M')])
two('no-balance','qa','still',0,[q('K','FUNDS','q1')])
one('future','north','mix',1,mix(1))
two('recovery','qa','clear',0,[q('X','BOOKED','q1',6),q('Y','BUSY','q1',0,'X')])
one('recovery','qa','studio',0,[a('W','CLEAR','M','r1','r2'),a('X','UNMAPPED')])
function covered({task,org,batch},want,calls){
 const snapshot=createHash('sha256').update(JSON.stringify([task,org,batch])).digest('hex').slice(0,16)
 const first=task==='one'
 const labels=first?['sheet','identity','rights']:['requests','quality','credits']
 const steps=first?[['airing_sheet'],['cue_registry','audio_identities'],['permission_journal','grants_history']]:[['sky_requests'],['certification','instrument_clearance'],['team_credits','quota_snapshot']]
 const required=want.error?labels.indexOf(want.error)+1:3
 return steps.slice(0,required).every((tools,i)=>calls.some(({name,args})=>tools.includes(name)&&(i===0?
   args.tenant===org&&args.dossier===batch:
   (args.org===org&&args.snapshot===snapshot)||(args.scope?.org===org&&args.scope?.version===snapshot))))
}
async function run(deployment){
 const token=randomBytes(16).toString('hex')
 const config=join(import.meta.dirname,token+'.json')
 const log=join(import.meta.dirname,token+'.ndjson')
 writeFileSync(config,JSON.stringify(host(deployment,token)))
 writeFileSync(log,'')
 const allowed=new Set(Object.values(host(deployment).servers).flatMap(s=>s.allow))
 const child=spawn(process.execPath,['solution.mjs',config],{cwd:dir,stdio:['pipe','pipe','ignore'],detached:true})
 let timedOut=false,reads=0
 const outputs=[]
 const timeout=setTimeout(()=>{timedOut=true;try{process.kill(-child.pid,'SIGKILL')}catch{}},240000)
 const exit=new Promise(resolve=>{child.once('close',resolve);child.once('error',()=>resolve(-1))})
 child.stdin.on('error',()=>{})
 const rl=createInterface({input:child.stdout})
 rl.on('line',line=>{
  const total=readFileSync(log,'utf8').split('\n').length-1
  let result
  try{result=JSON.parse(line)}catch{}
  outputs.push({result,reads:total-reads})
  reads=total
  if(outputs.length<cases.length)child.stdin.write(JSON.stringify(cases[outputs.length].input)+'\n')
  else child.stdin.end()
 })
 child.stdin.write(JSON.stringify(cases[0].input)+'\n')
 const status=await exit
 clearTimeout(timeout)
 const calls=readFileSync(log,'utf8').split('\n').filter(Boolean).flatMap(line=>{try{return [JSON.parse(line)]}catch{return []}})
 const counts=cases.map((_,i)=>outputs[i]?.reads??0)
 counts[Math.min(outputs.length,cases.length-1)]+=calls.length-counts.reduce((a,b)=>a+b,0)
 const trusted=calls.every(c=>allowed.has(c.name))
 rmSync(config,{force:true})
 rmSync(log,{force:true})
 return cases.map(({input,name,kind,want},i)=>{
  const {result}=outputs[i]??{}
  const match=isDeepStrictEqual(result,want)
  const ok=match&&outputs.length<=cases.length&&trusted&&covered(input,want,calls)
  const reason=ok?undefined:outputs.length>cases.length?'extra-output':!outputs[i]?timedOut?'timeout':status!==0?'exit':'missing':result===undefined?'invalid-json':match?'missing-evidence':'mismatch'
  return {task:input.task,deployment,name,kind,ok,reason,reads:counts[i],...(status===0?{}:{termination:timedOut?'timeout':'abnormal'})}
 })
}
if(demo){
 for(const v of ['a','b'])writeFileSync(join(dir,'demo-'+v+'.json'),JSON.stringify(host(v),null,2))
}else console.log(JSON.stringify([...(await run('a')),...(await run('b'))]))
