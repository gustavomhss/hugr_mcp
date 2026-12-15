export const id='circuit/seeding@1'
export const roles=['results','permits']
export const profiles=[
 [['arena-ledger','arena-board'],['club-register','club-renewals']],
 [['score-nodes','score-display'],['license-audit','license-intake']]
]
export const keys=['game','team'].map(field=>[['event'],['series',field,'rev'],['receipt']])
export function encode(edition, roleIndex, canonicalRow, invalid=false){
 const {event,series,game,team,rev,receipt,posted,home,away,h,a,state,start,end}=canonicalRow
 if(!edition&&!roleIndex) return {ref:[event,receipt],match:{pool:series,code:game,version:rev},postedMs:posted*1000,sides:[[home,h],[away,a]],official:invalid?1:state==='final'}
 if(!edition) return {ticket:event,audit:receipt,holder:[team,series],change:(invalid?'v0':'v')+rev,issued:posted,span:{from:start,until:end},flag:state==='allow'?'Y':'N'}
 if(!roleIndex) return {node:event,ledger:receipt,route:[game,rev,series],published:posted,visitor:{club:away,units:String(a)},host:{club:home,units:String(h)},kind:invalid?'10':state==='final'?10:20}
 return {pk:{pool:series,club:team,seq:rev},trace:[receipt,event],times:[posted*1000,start*1000,end*1000+(invalid?1:0)],blocked:state==='bar'}
}
function dossier(series,at,teams,places,results,permits,decisions){
 return {input:{series,at,teams,places},sources:{
   results:results.map(([event,game,home,away,h,a,rev=1,posted=1,state='final',pool=series])=>({event,series:pool,game,rev,receipt:'R.'+event,posted,home,away,h,a,state})),
   permits:permits.map(([event,team,rev=1,posted=1,start=0,end=4000000000,state='allow',pool=series])=>({event,series:pool,team,rev,receipt:'P.'+event,posted,start,end,state}))
 },answer:{decisions:decisions.map(([team,status,permit,rank=null,points=null,...games])=>({team,status,rank,points,permit,games}))}}
}
export const cases=[
 dossier('Cup:North',100,['Blue','Pink','Gold','Gray','Red','Sky'],1,[
 ['s9','Leg','Red','Blue',2,1,10,100],
 ['s8','Leg','Red','Blue',2,3,11,101],
 ['s1','Leg','Red','Blue',0,1,1],
 ['s2','North:Leg','Red','Blue',0,1,1,1,'final','Cup'],
 ['s6','semi','Gold','Red',7,4,2,99,'void'],
 ['s4','semi','Gold','Red',7,4],
 ['s10','play','Blue','Gold',99,0],
 ['s5','lost','Pink','Blue',12,3],
 ['s3','Leg','Red','Blue',1,1,9,100],
 ['s0','skip','Gray','Gold',5,2]
 ],[
 ['p2','Red',2,100,100,102],
 ['p3','Red',1,80,1,400,'bar'],
 ['p4','North:Red',1,80,1,400,'bar','Cup'],
 ['p6','Pink',5,77,30,150,'bar'],
 ['p1','Pink',4,88],
 ['p8','Blue'],['p7','Gold'],
 ['p9','Gray',2,40,12,100],
 ['p11','Gray'],
 ['p10','Sky',1,101]
 ],[
 ['Blue','reserve','p8',2,3,'s10','s9'],['Pink','barred','p6'],
 ['Gold','reserve','p7',3,0,'s10'],['Gray','outside','p9'],
 ['Red','advance','p2',1,3,'s9'],['Sky','missing',null]
 ]),
 dossier('Forest',50,['B','X','A','C'],2,[
 ['a7','zzz','X','C',1,0],['a4','j','B','X',40,0],
 ['a1','t','C','A',12,0],['a6','n','A','X',1,0],
 ['a5','k','C','B',0,30],['a3','e','A','B',1,0],
 ['a2','u','B','C',1,2]
 ],[['x','X'],['z','C'],['b','B'],['a','A']],[
 ['B','reserve','b',3,6,'a2','a3','a4','a5'],['X','reserve','x',4,3,'a4','a6','a7'],
 ['A','advance','a',2,6,'a1','a3','a6'],['C','advance','z',1,6,'a1','a2','a5','a7']
 ]),
 dossier('Race',400,['Alpha','Zulu','Zero','Mid'],2,[
 ['t2','r2','Mid','Zulu',999999998,0],['t9','r1','Zulu','Mid',999999999,0],
 ['t1','q1','Alpha','Mid',1000000000,0],['t4','q2','Mid','Alpha',999999999,0]
 ],[['d','Mid'],['e','Alpha'],['a','Zero'],['g','Zulu']],[
 ['Alpha','reserve','e',3,3,'t1','t4'],['Zulu','advance','g',2,3,'t2','t9'],
 ['Zero','reserve','a',4,0],['Mid','advance','d',1,6,'t1','t2','t4','t9']
 ]),
 dossier('Final',90,['North','south','South','W','East'],3,[
 ['e','br','North','south',1,4],['r','bs','South','North',2,1],
 ['t','bx','W','East',4,1]
 ],[
 ['h','North',8,90,91,110,'bar'],['n','North',1],
 ['s','South',999999,90,90,91],['l','South',4,89,0,99,'bar'],
 ['x','W',10,50,32,100,'bar'],['y','W',9,52],['e','East',1,2,0,90],
 ['d','south',2,90,0,99,'allow','final']
 ],[
 ['North','outside','h'],['south','missing',null],['South','advance','s',1,0],
 ['W','barred','x'],['East','outside','e']
 ]),
 dossier('Plate',0,['a','2','10','A','Z'],3,[
 ['F3','draw','2','10',0,0,1,0],
 ['F1','late','10','a',9,0,2,1],['F4','late','10','a',9,9,1,0],
 ['F2','split','a','2',7,7,1,0],['F0','out','Z','A',1,0,1,0,'void']
 ],[['q','10',1,0],['a','a',1,0],['r','2',1,0],['s','Z',1,0],['b','A',1,0]],[
 ['a','advance','a',3,2,'F2','F4'],['2','advance','r',2,2,'F2','F3'],
 ['10','advance','q',1,2,'F3','F4'],['A','reserve','b',4,0],['Z','reserve','s',5,0]
 ]),
 dossier('Quartz',3999999999,['Bee','Ox','Ant','Jay'],2,[
 ['j3','m','Ant','Bee',5,0,3,3500000000],
 ['j4','m','Jay','Bee',5,0,2,3700000000,'void'],
 ['j0','m','Jay','Bee',5,0],
 ['j7','o','Ox','Bee',0,3],['J1','n','Ant','Ox',0,1],
 ['J2','p','Jay','Hen',20,0],['j1','m','Ant','Bee',1,1,4,4000000000],
 ['j5','q','Jay','Ant',0,1],['j6','r','Ox','Jay',2,0],['j2','s','Jay','Bee',1,4]
 ],[['k','Bee'],['f','Ox'],['c','Ant'],['m','Jay'],['v','Hen']],[
 ['Bee','advance','k',2,6,'j2','j3','j7'],['Ox','reserve','f',3,6,'J1','j6','j7'],
 ['Ant','advance','c',1,6,'J1','j3','j5'],['Jay','reserve','m',4,0,'j2','j5','j6']
 ])
]
export function collision(roleIndex,keyIndex){
 const base=cases[0].sources[roles[roleIndex]][0]
 const row={...base,event:'New',receipt:'NewReceipt',rev:44}
 for(const key of keys[roleIndex][keyIndex]) row[key]=base[key]
 return row
}
