export const id = 'rackshift/failover@1'
export const roles = ['requests','routes','pools']
export const keys = [['tenant','job','at'],['tenant','region','pool','at'],['region','pool','at']].map(k=>[['event'],k,['receipt']])
export const profiles = [
  [['rq-ledger','rq-active'],['rt-policy','rt-ping'],['cp-headroom','cp-size']],
  [['work-journal','work-pods'],['edge-audit','edge-site'],['fleet-changes','fleet-live']]
]
export function encode(edition,roleIndex,r,invalid=false){
  const {event:e,receipt:s,at:t,tenant:a,job:j,home:h,tier:b,state:u,need:n,limit:l,region:g,pool:p,delay:d,extra:x,spare:f}=r
  if(edition===0){
    const ts=t*1000
    if(roleIndex===0)return {id:e,ack:s,ts,owner:[a,j],from:h,priority:b==='P1'?1:2,paused:u==='HOLD',cpu:invalid?'0.64':n+'m',rtt:l}
    if(roleIndex===1)return {commit:[e,s,ts],account:a,to:{site:g,name:p},access:u==='ALLOW'?'yes':'no',micros:d*1000+Number(invalid),tax:x}
    return {node:[g,p],change:{ref:e,ticket:s,ts},mode:invalid?true:Number(u==='OPEN'),free:[Math.floor(f/1000),f%1000]}
  }
  if(roleIndex===0)return {key:{account:a,service:j},revision:[e,t,s],source:h,class:b==='P1'?'urgent':'normal',intent:u==='RUN'?'move':'stop',microcores:n*1000+Number(invalid),maxMs:l}
  if(roleIndex===1)return {row:e,posting:s,valid:t,path:[a,g,p],denied:u==='BLOCK',metrics:[d,invalid?'1.2%':Math.floor(x/100)+'.'+String(x%100).padStart(2,'0')+'%']}
  return {record:[s,e],when:t,location:{region:g,rack:p},status:invalid?'draining':u==='OPEN'?'ready':'evacuating',milli:f}
}

const q=(event,tenant,job,tier,need,limit=10,home='H',at=10,state='RUN')=>({event,receipt:'v'+event,tenant,job,tier:'P'+tier,need,limit,home,at,state})
const r=(event,tenant,region,pool,delay,extra=0,at=10,state='ALLOW')=>({event,receipt:'v'+event,tenant,region,pool,delay,extra,at,state})
const p=(event,region,pool,spare,at=10,state='OPEN')=>({event,receipt:'v'+event,region,pool,spare,at,state})
function dossier(at,requests,routes,pools,expected){
  const decisions=expected.map(([tenant,job,request,status,region=null,pool=null,route=null,capacity=null,charged=0])=>({tenant,job,request,status,region,pool,route,capacity,charged}))
  return {input:{at,targets:decisions.map(({tenant,job})=>({tenant,job}))},sources:{requests,routes,pools},answer:{decisions}}
}

export const cases=[
dossier(10,[
  q('j1','a:b','c',1,600),
  q('j2','a','b:c',1,500),
  q('j3','a:b','tap',2,1,10,'x:y'),
  q('j4','a','spill',2,101),
  q('j5','a:b','c',2,10,10,'H',8),
  q('j6','a','b:c',2,20,10,'H',11)
],[
  r('r1','a:b','x:y','z',1), r('r2','a:b','x','y:z',10,1),
  r('r3','a','x:y','z',8), r('r4','a','x','y:z',9,0,11),
  r('r5','a:b','x','y:z',9,0,7,'BLOCK')
],[
  p('p1','x:y','z',600),p('p2','x','y:z',603),p('p3','x','y:z',999,9)
],[
  ['a','spill','j4','DEFERRED'],
  ['a:b','tap','j3','PLACED','x','y:z','r2','p2',2],
  ['a','b:c','j2','PLACED','x:y','z','r3','p1',500],
  ['a:b','c','j1','PLACED','x','y:z','r2','p2',601]
]),
dossier(23,[
  q('a1','F','old',1,20,10,'H',23,'HOLD'),
  q('a2','F','old',1,20), q('a3','F','new',1,20,10,'H',24),
  q('a4','F','live',1,60), q('a5','F','tight',1,60,9),
  q('a6','F','large',1,61),q('a7','F','cheap',2,1),
  q('a8','F','live',1,60,10,'H',29,'HOLD')
],[
  r('b1','F','A','0',3,0,20,'BLOCK'),r('b2','F','A','0',3),
  r('b3','F','B','0',0),r('b4','F','H','1',2),
  r('b5','F','C','0',10,0,23),r('b6','F','C','0',9,0,24),
  r('b7','F','D','0',2),r('b8','F','C','0',9,0,11,'BLOCK')
],[
  p('c1','A','0',1000),p('c2','B','0',1000,23,'DRAIN'),p('c3','B','0',1000),
  p('c4','H','1',1000),p('c5','C','0',60,23),p('c6','C','0',0,24,'DRAIN'),
  p('c7','D','1',500)
],[
  ['F','new',null,'MISSING'],['F','old','a1','HELD'],['F','large','a6','OVERSIZE'],
  ['F','tight','a5','UNREACHABLE'],['F','cheap','a7','DEFERRED'],
  ['F','live','a4','PLACED','C','0','b5','c5',60]
]),
dossier(50,[
  q('d1','K','batch',1,900),q('d2','K','A',1,450),q('d3','K','B',1,450),
  q('d4','S','save',1,300),q('d5','S','one',2,100),q('d6','S','two',2,100),
  q('d7','S','three',2,100),q('d8','K','skip',1,1),q('d9','K','tiny',2,50)
],[
  r('e1','K','west','1',5),r('e2','K','east','1',0,10000),
  r('e3','S','east','1',1),r('e4','S','west','1',8,0,49,'BLOCK'),
  r('e5','S','west','1',3)
],[
  p('f1','east','1',300),p('f2','west','1',950,44),p('f3','west','1',951,12)
],[
  ['K','batch','d1','DEFERRED'],['S','one','d5','DEFERRED'],['K','B','d3','PLACED','west','1','e1','f2',450],
  ['S','save','d4','PLACED','east','1','e3','f1',300],['S','two','d6','DEFERRED'],
  ['S','three','d7','DEFERRED'],['K','A','d2','PLACED','west','1','e1','f2',450],
  ['K','tiny','d9','PLACED','west','1','e1','f2',50]
]),
dossier(100,[
  q('g1','u','first',2,10001),q('g2','v','second',2,10000),
  q('g3','v','extra',2,10002),q('g4','w','last',1,333),
  q('g5','W','min',2,1)
],[
  r('h1','u','N','a',1,1),r('h2','v','N','a',2,1),
  r('h3','u','S','a',10),r('h4','v','S','a',1),
  r('h5','w','N','b',7,3333),r('h6','w','S','b',9,3333),
  r('h7','w','S','b',1,0,101),r('h8','W','N','b',8,3333),r('h9','W','S','b',3,3333)
],[
  p('i1','N','a',10003),p('i2','S','a',10002),p('i3','N','b',444),
  p('i4','S','b',445),p('i5','N','b',442,9)
],[
  ['v','extra','g3','DEFERRED'],['W','min','g5','PLACED','S','b','h9','i4',2],
  ['u','first','g1','PLACED','S','a','h3','i2',10001],
  ['w','last','g4','PLACED','N','b','h5','i3',444],
  ['v','second','g2','PLACED','N','a','h2','i1',10001]
]),
dossier(11,[
  q('l1','T','m',1,2),q('l2','t','B',1,2),q('l3','t','A',1,2),
  q('l4','T','Z',1,2),q('l5','t','z',1,2),q('l6','T','m',1,9,10,'H',12)
],[
  r('m1','T','Z','2',3),r('m2','T','Z','10',3),r('m3','T','a','0',1),
  r('m4','t','Z','2',3),r('m5','t','Z','10',3),r('m6','t','a','0',1),
  r('m7','t','A','0',9),r('m8','T','A','0',9)
],[
  p('n1','a','0',2),p('n2','Z','2',2),p('n3','Z','10',2),
  p('n4','A','0',2,11),p('n5','A','0',0,8)
],[
  ['T','Z','l4','PLACED','A','0','m8','n4',2],['t','A','l3','PLACED','Z','10','m5','n3',2],
  ['t','z','l5','PLACED','Z','2','m4','n2',2],['t','B','l2','PLACED','a','0','m6','n1',2],
  ['T','m','l1','DEFERRED']
]),
dossier(4000000000,[
  q('v1','A','replay',1,1000000,100000,'F'),q('v2','B','copy',1,999999,100000),
  q('v3','C','map',2,500000,0),q('v4','A','index',2,1,100000,'C'),
  q('v5','B','final',2,1,99999),q('v6','D','only',1,1,0,'F',0)
],[
  r('w1','A','D','1',0),r('w2','A','C','1',100000,10000,4000000000),
  r('w3','B','D','1',99999,0),r('w4','B','F','2',100000,1),
  r('w5','C','F','2',0,10000),r('w6','D','C','1',0,0,0),
  r('w7','A','C','1',100000,0,3999999999),r('w8','D','D','1',1)
],[
  p('z1','D','1',1000001),p('z2','C','1',2000001,4000000000),
  p('z3','F','2',1000099),p('z4','C','1',9000000,3999999998)
],[
  ['A','replay','v1','PLACED','C','1','w2','z2',2000000],
  ['B','copy','v2','PLACED','D','1','w3','z1',999999],
  ['A','index','v4','PLACED','D','1','w1','z1',1],
  ['B','final','v5','PLACED','D','1','w3','z1',1],
  ['D','only','v6','PLACED','C','1','w6','z2',1],
  ['C','map','v3','PLACED','F','2','w5','z3',1000000]
])
]
export function collision(roleIndex,keyIndex){
  const first=cases[0].sources[roles[roleIndex]][0]
  const row={...first,event:'mirror',receipt:'statement',at:6}
  for(const field of keys[roleIndex][keyIndex])row[field]=first[field]
  return row
}
