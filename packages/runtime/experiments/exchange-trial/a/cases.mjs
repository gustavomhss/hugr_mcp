const identity = {event:'Unique event ID within this history.',site:'Borrowing museum code.',rev:'Revision number, highest published wins.',posted:'Publication hour since campaign epoch.'}
const work='Object code local to borrowing museum.'
const hall='Gallery code local to borrowing museum.'
function book(title,tags,basis,alternative,altTitle,key,types,descriptions,samples) {
 const fields={event:'id',site:'id',[key]:'id',rev:[1,999],posted:'int',...types}
 const claims={basis,scope:'Museum-local object, gallery and proposal codes. Complete revision history including cancellations.',
 clock:'Integer hours since common campaign epoch. Windows include opening and exclude closing. Publication inclusive at snapshot.',
 identity:'Unique event. Also unique by site, '+key+', rev. Greatest published revision per site and '+key+' supersedes the whole record.'}
 const valid=samples.map(values=>Object.fromEntries(Object.keys(fields).map((k,i)=>[k,values[i]])))
 return {title,tags,claims,fields,keys:[['event'],['site',key,'rev']],meaning:{...identity,...descriptions},valid,invalid:[{...valid[0],rev:0}],alternative,altTitle}
}
export const journals=[
 book('Museum exhibition proposals',['show','display','curator','schedule','request'],
 'Curator-signed requests for public display time only.',
 'Registrar forecasts of installation occupancy including setup and removal.','Projected gallery occupancy',
 'ticket',{status:['filed','withdrawn'],work:'id',hall:'id',start:'int',hours:[1,96]},
 {ticket:'Proposal code local to museum.',status:'filed requests display, withdrawn cancels it.',work,hall,start:'First requested hour.',hours:'Requested duration in hours.'},
 [['p1','elm','one',1,39,'filed','ark','red',130,3],['p2','elm','one',3,40,'withdrawn','ark','red',130,3],['p3','oak','two',2,26,'filed','fan','bay',118,2]]),
 book('Museum loan permissions',['lender','consent','loan','rest','object','display'],
 'Executed lender permission for public display and mandatory dark rest between appearances.',
 'Proposed lender terms pending countersignature for public display and dark rest.','Provisional loan terms',
 'work',{status:['granted','revoked'],opens:'int',closes:'int',rest:[0,72]},
 {work,status:'granted permits the loan, revoked cancels it.',opens:'First permitted hour.',closes:'Exclusive end hour of permission.',rest:'Minimum whole hours between displays of this work.'},
 [['l1','oak','fan',3,41,'granted',90,110,1],['l2','ash','map',4,61,'revoked',91,120,2],['l3','oak','fan',2,44,'granted',80,115,0]]),
 book('Conservation light allowances',['lux','dose','conservator','exposure','light','object'],
 'Conservator release with peak lux and residual lux-hours after all prior exposure.',
 'Conservator release with peak lux and original gross lux-hours before prior exposure.','Original conservation allocations',
 'work',{status:['clear','hold'],peak:[1,500],budget:[0,48000]},
 {work,status:'clear releases the work, hold blocks exhibition.',peak:'Maximum illuminance in lux.',budget:'Exposure allowance for this work in lux-hours.'},
 [['c1','elm','urn',9,21,'clear',70,420],['c2','elm','fan',6,31,'hold',50,0],['c3','ash','urn',1,12,'clear',30,95]]),
 book('Gallery opening certificates',['museum','room','gallery','hall','lux','lighting','display'],
 'Certified public opening window with constant illuminance measured at the object plane.',
 'Certified public opening window with constant illuminance measured at the ceiling sensor.','Gallery ceiling readings',
 'hall',{status:['open','closed'],opens:'int',closes:'int',lux:[1,500]},
 {hall,status:'open permits display, closed suspends it.',opens:'First available hour.',closes:'Exclusive closing hour.',lux:'Measured illuminance in lux during opening.'},
 [['g1','elm','bay',4,15,'open',100,119,40],['g2','ash','red',2,22,'open',110,125,80],['g3','elm','bay',5,24,'closed',94,109,30]])
]
export const unavailable='Actual object-plane illuminance during each completed display hour and actual attendance are absent. Certificates and requested hours cannot establish exposure or visits.'
const cmp=(x,y)=>x<y?-1:x>y?1:0
const order=(x,y)=>cmp(x.site,y.site)||cmp(x.ticket,y.ticket)
const key=(site,id)=>site+'/'+id
function view(rows,t){
 return rows.map((data,i)=>{
 const m=new Map
 for(const r of data){
 const k=key(r.site,r[journals[i].keys[1][1]])
 if(r.posted<=t&&(!m.has(k)||r.rev>m.get(k).rev))m.set(k,r)
 }
 return m
 })
}
function judge(v,p,room=p?.hall,delay=0){
 if(!p)return {state:'absent',proof:[]}
 const l=v[1].get(key(p.site,p.work)), c=v[2].get(key(p.site,p.work)), g=v[3].get(key(p.site,room))
 const proof=[p.event,l?.event??null,c?.event??null,g?.event??null]
 const start=p.start+delay,end=start+p.hours,dose=p.hours*g?.lux
 const state=p.status==='withdrawn'?'withdrawn':
 l?.status!=='granted'?'loan':
 c?.status!=='clear'?'hold':
 g?.status!=='open'?'closed':
 start<l.opens||end>l.closes?'term':
 start<g.opens||end>g.closes?'window':
 g.lux>c.peak?'peak':dose>c.budget?'dose':'pass'
 return {state,proof}
}
function solve(rows,at){
 const v=view(rows,at),old=view(rows,at-12)
 const all=[...v[0].values()].sort(order)
 const live=all.filter(p=>p.status==='filed')
 const safe=live.filter(p=>judge(v,p).state==='pass')
 const id=({site,ticket})=>({site,ticket})
 const lux=(p,h=p.hall)=>v[3].get(key(p.site,h)).lux
 const dose=p=>lux(p)*p.hours
 const chosen=[]
 for(const site of new Set(safe.map(p=>p.site))){
 const ps=safe.filter(p=>p.site===site)
 let best=[],hours=0
 for(let m=1;m<2**ps.length;m++){
 const group=ps.filter((p,i)=>m&(1<<i))
 const n=group.reduce((s,p)=>s+p.hours,0)
 if(n<hours||n===hours&&(group.length<best.length||group.length===best.length&&group.map(p=>p.ticket).join('/')>=best.map(p=>p.ticket).join('/')))continue
 if(group.some((p,i)=>{
 const k=key(site,p.work)
 if(group.filter(q=>q.work===p.work).reduce((s,q)=>s+dose(q),0)>v[2].get(k).budget)return true
 return group.slice(0,i).some(q=>{
 const gap=Math.max(p.start-q.start-q.hours,q.start-p.start-p.hours)
 return p.hall===q.hall&&gap<0||p.work===q.work&&gap<v[1].get(k).rest
 })
 }))continue
 best=group;hours=n
 }
 chosen.push(...best.map(p=>({...id(p),dose:dose(p),proof:judge(v,p).proof})))
 }
 const history=all.map(p=>({...id(p),before:judge(old,old[0].get(key(p.site,p.ticket))),now:judge(v,p)}))
 const rescue=live.map(p=>{
 const options=[]
 for(const g of v[3].values())if(g.site===p.site&&g.hall!==p.hall)
 for(let delay=0;delay<=3;delay++){
 const {state,proof}=judge(v,p,g.hall,delay)
 if(state==='pass')options.push({hall:g.hall,delay,dose:g.lux*p.hours,proof})
 }
 options.sort((a,b)=>a.delay-b.delay||a.dose-b.dose||cmp(a.hall,b.hall))
 return {...id(p),move:options[0]??null}
 })
 const peaks=[]
 for(const g of [...v[3].values()].filter(g=>g.status==='open').sort((a,b)=>cmp(a.site,b.site)||cmp(a.hall,b.hall))){
 let top={hour:null,total:0,picks:[]}
 for(let h=g.opens;h<g.closes;h++){
 const works=new Map()
 for(const p of safe)if(p.site===g.site&&p.hall===g.hall&&p.start<=h&&h<p.start+p.hours&&(!works.has(p.work)||works.get(p.work).hours<p.hours))works.set(p.work,p)
 const picks=[...works.values()].sort(order),total=picks.reduce((s,p)=>s+p.hours,0)
 if(picks.length>top.picks.length||picks.length===top.picks.length&&total>top.total)
 top={hour:h,total,picks:picks.map(p=>({ticket:p.ticket,proof:judge(v,p).proof}))}
 }
 peaks.push({site:g.site,hall:g.hall,...top})
 }
 return [chosen,history,rescue,peaks].map(decisions=>({decisions}))
}
function dossier(d){
 const at=200+47*d,rows=journals.map(()=>[])
 let event=0
 for(let i=0;i<2;i++){
 const site=['Alto','Vale'][i]+d,b=at+10+2*i,x=(d+3*i)%6
 function add(j,k,...a){
 const [rev,off,...vals]=a
 const values=['E'+(1000*d+100+(++event*79)%997),site,k,rev,at+off,...vals]
 rows[j].push(Object.fromEntries(Object.keys(journals[j].fields).map((f,z)=>[f,values[z]])))
 }
 function req(n,w,h,s,len,rev=1,off=-16,status='filed'){
 add(0,'T'+(10+(n*5+2*d)%17),rev,off,status,w,h,b+s,len)
 }
 const q=x%3
 req(0,'Map','Bay',0,3)
 req(1,'Map','Bay',0,3)
 req(2,'Fan','Bay',1,4)
 req(3,'Urn','Bay',3,2+q)
 req(4,'Map','Elm',3+q,3)
 req(5,'Fan','Elm',5,3)
 req(6,'Urn','Ivy',7,3)
 req(7,'Fan','Ivy',0,2)
 req(7,'Map','Elm',0,2,3,0)
 req(7,'Urn','Bay',4,1,2,0,'withdrawn')
 req(8,'Ink','Elm',1,5)
 req(9,'Fan','Den',6,2)
 req(10,'Urn','Bay',9,2)
 req(11,'Map','Bay',6,2)
 req(11,'Map','Bay',6,2,2,-1,'withdrawn')
 req(12,'Pot','Elm',0,3,1,-9)
 req(13,'Fan','Ivy',9,3,1,-12)
 req(14,'Urn','Elm',5,2,1,1)
 req(15,'Map','Ivy',4,2,1,-4)
 req(16,'Urn','Elm',2,2,1,-15)
 for(const w of ['Map','Fan','Urn','Ink']){
 add(1,w,1,-25,'granted',b,b+12,0)
 add(2,w,1,-19,'clear',90,600)
 }
 add(1,'Map',3,-12,'granted',b,b+8,1+q%2)
 add(1,'Map',2,0,'revoked',b,b+12,0)
 add(1,'Fan',2,-2,'granted',b+q,b+10+x%2,1)
 add(1,'Urn',4,0,'granted',b+2,b+11,2)
 add(1,'Ink',2,-1,x<3?'revoked':'granted',b,b+10,0)
 add(1,'Pot',1,-2,x%2?'granted':'revoked',b,b+7,1)
 add(1,'Map',4,1,'revoked',b,b+12,1)
 add(2,'Map',3,-6,'clear',60,[120,180,240,160,200,220][x])
 add(2,'Fan',2,0,'clear',x%2?40:50,[160,140,200,180,120,150][x])
 add(2,'Urn',3,-12,'clear',60,[180,200,220,150,160,240][x])
 add(2,'Urn',2,-3,'hold',30,10)
 add(2,'Ink',2,-4,'hold',20,50)
 add(2,'Fan',4,2,'hold',20,10)
 add(3,'Bay',1,-16,'closed',b,b+12,80)
 add(3,'Bay',3,0,'open',b,b+10,40)
 add(3,'Bay',2,0,'closed',b,b+10,90)
 add(3,'Elm',1,-21,'open',b,b+8,30+10*q)
 add(3,'Ivy',1,-12,'open',b+1,b+12,40)
 add(3,'Ivy',2,-4,'open',b+2-q,b+12,x%2?30:60)
 add(3,'Den',1,-20,'open',b+4,b+10,20)
 add(3,'Den',2,-1,'closed',b,b+12,20)
 add(3,'Elm',3,1,'closed',b,b+12,20)
 }
 for(const a of rows)a.sort((r,s)=>cmp(r.event,s.event))
 return {input:{at},rows,answers:solve(rows,at)}
}
export const cases=Array.from({length:6},(_,d)=>dossier(d))
