export const id='forge/press@1'
export const roles=['orders','routes','slots']
export const profiles=[
  [['loom9','loom6'],['clay2','clay7'],['pike5','pike3']],
  [['maple3','maple7'],['tide8','tide1'],['stone4','stone9']]
]
export const keys=[
  [['event'],['site','job','tick'],['ref']],
  [['event'],['site','part','model','tick'],['ref']],
  [['event'],['site','press','slot','tick'],['ref']]
]
export function encode(edition,roleIndex,row,invalid=false) {
  const {event:e,ref:r,site:s,tick:t,job:j,part:p,ready:a,due:b,tier,state,model:m,mode,seconds:d,press:h,slot:k,open:o,close:c,speed:v}=row
  switch (3*edition+roleIndex) {
    case 0: return {receipt:[r,e],ticket:{at:t,key:[s,j],sku:p},span:[a,b],urgent:tier==='rush',active:invalid?true:Number(state==='live')}
    case 1: return {change:[r,t,e],path:[s,m,p],cycle:invalid?[1,69]:[Math.floor(d/60),d%60],grade:{main:'A',alt:'B',off:'X'}[mode]}
    case 2: return {stamp:{id:e,rev:t,check:r},bay:[h,s,m],run:[k,o,c-o],factor:invalid?1255:v*10,blocked:state==='hold'}
    case 3: return {log:[e,t,r],work:[p,j,s],bounds:{from:60*a,through:invalid?2401:b*60},class:tier==='rush'?'R+':'R',released:state==='live'}
    case 4: return {row:e,trace:[r,String(t)],match:{tool:m,item:p,works:s},ms:d*1000,rank:invalid?'2':{main:1,alt:2,off:0}[mode]}
    case 5: return {key:[s,k,h],event:[r,e],rev:t,period:[c,o],config:{family:m,percent:invalid?'095':String(v),availability:state==='free'?'Y':'N'}}
    default: throw Error('unknown layout')
  }
}
const O=(event,site,job,tick,part,ready,due,tier='normal',state='live')=>({event,site,job,tick,ref:'R'+event,part,ready,due,tier,state})
const R=(event,site,part,model,tick,seconds,mode='main')=>({event,site,part,model,tick,ref:'R'+event,seconds,mode})
const S=(event,site,press,slot,tick,model,open,close,speed=100,state='free')=>({event,site,press,slot,tick,ref:'R'+event,model,open,close,speed,state})
const B=(order,route,slot,start,finish)=>({order,status:'BOOK',route,slot,start,finish})
const N=(order,status)=>({order,status,route:null,slot:null,start:null,finish:null})
function pack(asOf,allowAlt,orders,routes,slots,decisions) {
  return {input:{asOf,allowAlt},sources:{orders,routes,slots},answer:{decisions}}
}
export const cases=[
pack(8,true,[
 O('o4','A:B','C',8,'K',10,15,'rush'),
 O('o7','A:B','F',7,'L',10,14,'rush','void'),
 O('o2','A','B:C',8,'B:K',11,14),
 O('o8','A:B','G',1,'U',10,13),
 O('o3','A:B','C',2,'L',10,11),
 O('o5','A:B','D',1,'L',10,14,'rush'),
 O('o6','A:B','E',1,'M',10,16),
 O('o9','A:B','H',1,'Z',10,20),
 O('o1','A:B','F',1,'L',10,14),
 O('o0','A:B','D',9,'L',10,14,'normal','void')
],[
 R('r3','A:B','K','X',8,240),
 R('r5','A:B','L','X',2,240),
 R('r2','A','B:K','X',8,180),
 R('r6','A:B','M','Y',1,420),
 R('r7','A:B','U','X',1,181),
 R('r4','A:B','K','Y',1,301,'alt'),
 R('r1','A:B','K','X',3,10,'off'),
 R('r9','A:B','Z','X',9,10)
],[
 S('s3','A:B','P','S',8,'X',10,14),
 S('s2','A','B:P','S',8,'X',10,14),
 S('s5','A:B','Q','S',1,'Y',10,16,125),
 S('s1','A:B','P','S',1,'Y',10,16,125),
 S('s4','A:B','Q','T',1,'X',10,16,150,'hold')
],[
 B('o2','r2','s2',11,14), B('o4','r4','s5',10,15), B('o5','r5','s3',10,14),
 N('o6','BUMPED'), N('o7','VOID'), N('o8','NO_FIT'), N('o9','NO_ROUTE')
]),
pack(30,true,[
 O('a5','W','5',2,'seal',10,15),
 O('a2','W','2',2,'bush',0,5),
 O('a3','W','3',2,'bush',5,10),
 O('a1','W','1',30,'ring',0,10,'rush'),
 O('a6','W','6',1,'lug',15,20),
 O('a4','W','4',2,'tie',9,12),
 O('a0','W','1',10,'ring',0,10)
],[
 R('b3','W','seal','G',2,300),
 R('b1','W','ring','F',1,600),
 R('b4','W','tie','K',2,180),
 R('b5','W','lug','G',2,300),
 R('b2','W','bush','B',2,300),
 R('b6','W','ring','Z',1,300,'alt')
],[
 S('c3','W','M','3',2,'B',5,10),
 S('c6','W','M','6',2,'G',10,20),
 S('c2','W','M','2',2,'B',0,5),
 S('c1','W','M','1',2,'F',0,10),
 S('c4','W','M','4',2,'K',9,12),
 S('c5','W','N','1',30,'Z',0,5,100,'hold'),
 S('c0','W','N','1',3,'Z',0,5)
],[
 B('a1','b1','c1',0,10),N('a2','BUMPED'),N('a3','BUMPED'),N('a4','BUMPED'),
 B('a5','b3','c6',10,15),N('a6','BUMPED')
]),
pack(20,false,[
 O('u3','F','03',4,'coil',30,40),
 O('u2','F','02',4,'foil',30,40),
 O('u5','F','05',20,'mesh',30,40,'normal','void'),
 O('u9','F','09',21,'mesh',30,40,'rush'),
 O('u4','F','04',2,'rod',30,40),
 O('u1','F','01',6,'mesh',30,40),
 O('u6','F','06',1,'cap',30,40,'rush'),
 O('u0','F','05',1,'mesh',30,40,'rush')
],[
 R('v1','F','mesh','X',20,270,'off'),
 R('v0','F','mesh','X',1,150),
 R('v3','F','coil','X',2,186),
 R('v2','F','foil','Y',4,300,'alt'),
 R('v4','F','rod','Z',4,300),
 R('v7','F','mesh','X',21,60),
 R('v5','F','cap','X',2,240),
 R('v6','F','coil','Y',2,120,'alt')
],[
 S('w3','F','A','b',20,'X',35,40,80),
 S('w2','F','A','c',1,'Y',30,35),
 S('w5','F','B','b',20,'Z',30,40,100,'hold'),
 S('w4','F','B','b',1,'Z',30,40),
 S('w0','F','A','b',1,'Z',30,40),
 S('w9','F','A','b',21,'X',35,40,80,'hold')
],[
 N('u1','NO_ROUTE'),N('u2','NO_ROUTE'),N('u3','BUMPED'),N('u4','NO_FIT'),
 N('u5','VOID'),B('u6','v5','w3',35,40)
]),
pack(0,true,[
 O('e5','N','a',0,'nut',0,4),
 O('e4','N','2',0,'nut',0,4),
 O('e1','N','02',0,'nut',0,4),
 O('e2','N','10',0,'nut',0,4),
 O('e3','N','A',0,'key',0,4)
],[
 R('p2','N','nut','Y',0,240),
 R('p10','N','nut','X',0,240),
 R('p3','N','key','Y',0,240),
 R('p4','N','key','Z',0,240,'alt'),
 R('p1','N','nut','Z',1,240)
],[
 S('t2','N','A','1',0,'X',0,4),
 S('t10','N','B','1',0,'X',0,4),
 S('t0','N','C','1',0,'Y',0,4),
 S('t1','N','D','1',0,'Z',0,4)
],[
 B('e1','p10','t10',0,4),B('e2','p10','t2',0,4),B('e4','p2','t0',0,4),
 B('e3','p4','t1',0,4),N('e5','BUMPED')
]),
pack(100,true,[
 O('j4','R','D',4,'blue',1429,1437),
 O('j2','R','B',4,'green',1429,1440),
 O('j3','R','C',4,'red',1429,1430),
 O('j5','R','E',4,'black',1432,1435),
 O('j1','R','A',4,'white',1429,1440)
],[
 R('d2','R','white','S',4,360),
 R('d1','R','white','F',4,60,'alt'),
 R('d4','R','green','H',4,60),
 R('d3','R','green','G',4,540),
 R('d5','R','red','F',4,61),
 R('d6','R','blue','G',4,480),
 R('d7','R','black','H',4,60)
],[
 S('k1','R','P','1',4,'F',1429,1431),
 S('k2','R','Q','1',4,'S',1432,1440,75),
 S('k4','R','V','1',4,'H',1432,1436),
 S('k3','R','U','1',4,'G',1429,1438),
 S('k6','R','V','2',4,'H',1434,1435),
 S('k5','R','V','3',4,'H',1433,1434)
],[
 B('j1','d2','k2',1432,1440),B('j2','d4','k4',1432,1433),N('j3','NO_FIT'),
 B('j4','d6','k3',1429,1437),B('j5','d7','k5',1433,1434)
]),
pack(111,true,[
 O('h2','E','20',2,'axle',51,60,'rush'),
 O('h4','E','40',1,'gear',51,60),
 O('h6','E','60',5,'pin',51,54),
 O('h1','E','10',2,'rod',50,55,'rush'),
 O('h3','E','30',111,'cap',55,60),
 O('h5','E','50',1,'tube',53,57),
 O('h0','E','30',110,'cap',54,59,'rush')
],[
 R('m1','E','rod','A',5,300),
 R('m2','E','rod','B',5,300,'alt'),
 R('m3','E','axle','B',5,240),
 R('m4','E','axle','C',5,270,'alt'),
 R('m5','E','cap','A',5,300),
 R('m6','E','gear','D',5,180),
 R('m7','E','tube','C',5,270),
 R('m8','E','pin','D',5,181),
 R('m0','E','pin','D',1,60)
],[
 S('n4','E','2','x',1,'B',50,55),
 S('n2','E','1','y',1,'A',55,60),
 S('n1','E','1','x',1,'A',50,55),
 S('n3','E','1','z',1,'D',51,54),
 S('n5','E','3','x',1,'C',53,57,125),
 S('n6','E','3','z',1,'D',54,57),
 S('n0','E','2','y',112,'C',53,57,125)
],[
 B('h1','m1','n1',50,55),B('h2','m3','n4',51,55),B('h3','m5','n2',55,60),
 B('h4','m6','n6',54,57),N('h5','BUMPED'),N('h6','NO_FIT')
])
]
export function collision(roleIndex,keyIndex) {
  const base=cases[0].sources[roles[roleIndex]][0]
  const row={...base,event:'aaa',ref:'bbb',site:'other'}
  for(const k of keys[roleIndex][keyIndex]) row[k]=base[k]
  return row
}
