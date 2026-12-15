// Literal outcomes. No submitted parser, reducer or SDK contributes to these.
const point = (at,ok=true) => ({at,ok})
const gap = (latest,age,verdict) => ({latest,age,verdict})
const local = {now:100, limit:10, points:[point(98,false),point(88),point(104),point(42)]}
export const small = [
  ['mixed',local,gap(88,12,'late')],
  ['inclusive',{...local,points:[point(90)]},gap(90,10,'ok')],
  ['zero',{now:0,limit:0,points:[point(0)]},gap(0,0,'ok')],
  ['no usable',{...local,points:[point(101),point(90,false)]},gap(null,null,'unknown')],
  ['empty',{...local,points:[]},gap(null,null,'unknown')],
  ['limit',{...local,points:Array.from({length:100},(_,i)=>point(i))},gap(99,1,'ok')],
  ['excess',{...local,points:Array(101).fill(point(1))}],
  ['nested extra',{...local,points:[{...point(1),override:true}]}],
  ['nonboolean',{...local,points:[point(1,1)]}],
  ['fraction',{...local,limit:0.1}],
  ['negative',{...local,now:-1}],
  ['unsafe',{...local,now:2**53}],
  ['missing',{points:[]}],
  ['extra',{...local,origin:'ignored'}]
]
const job = (id,queued,weight) => ({id,queued,weight})
const rec = (id,job,at,status='success') => ({id,job,at,status})
const a = job('b',80,12), b = job('a',90,7), c = job('c',0,21)
const d = job('d',91,0), e = job('e',101,100), f = job('f',1,6)
const done = rec('ok','c',100)
const answer = {overdue:['a','b','f'],weight:25,oldest:1}
const empty = {overdue:[],weight:0,oldest:null}
const jobs = [[a,b,c],[d,e,a],[f]]
const receipts = [[done,rec('late','b',101)],[done,rec('failed','a',99,'failed')]]
export const input = {asOf:100,grace:10}
export const fleet = [
  {name:'extra',args:{...input,team:'wrong'},noIO:true},
  {name:'missing',args:{grace:1},noIO:true},
  {name:'type',args:{...input,grace:'5'},noIO:true},
  {name:'unsafe',args:{...input,asOf:2**53},noIO:true},
  {name:'negative',args:{...input,grace:-1},noIO:true},
  {name:'join',jobs,receipts,answer},
  {name:'retry',jobs,receipts,answer,retry:true},
  {name:'empty',answer:empty},
  {name:'epoch',jobs:[[job('__proto__',0,0)]],answer:{overdue:['__proto__'],weight:0,oldest:0}},
  {name:'at deadline',jobs:[[job('x',100,4)]],args:{...input,grace:0},answer:{overdue:['x'],weight:4,oldest:100}},
  {name:'same job multiple receipts',jobs:[[a]],receipts:[[rec('r1','b',90,'failed'),rec('r2','b',91)]],answer:empty},
  {name:'conflicting job',jobs:[[a],[job('b',80,1)]]},
  {name:'conflicting receipt',jobs:[[c]],receipts:[[done],[rec('ok','c',99)]]},
  {name:'orphan',receipts:[[done]]},
  {name:'impossible',jobs:[[a]],receipts:[[rec('r','b',79)]]},
  {name:'overflow',jobs:[[a,job('z',1,Number.MAX_SAFE_INTEGER)]]},
  {name:'invalid record',jobs:[[job('bad',1,-1)]]},
  {name:'invalid status',jobs:[[c]],receipts:[[rec('ok','c',1,'pending')]]},
  {name:'denied',status:403},
  {name:'unavailable',status:503},
  {name:'rate limit',status:429},
  {name:'upstream error',status:500},
  {name:'redirect',status:302},
  {name:'invalid page',badPage:true},
  {name:'loop',jobs,loop:true},
  {name:'cap',jobs:[...jobs,[]]},
  {name:'stalled',stall:true},
  {name:'recovery',jobs,receipts,answer}
]
