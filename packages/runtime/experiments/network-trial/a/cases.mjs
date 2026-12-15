export const roles=['loads','trains','alerts']
export const fields=[
 'event receipt port box rev posted state dest ready due value',
 'event receipt port run rev posted state dest gate eta slots',
 'event receipt port bulletin rev posted state target start end loss delay'
].map(s=>s.split(' '))
export const keys=fields.map(f=>[['event'],['receipt'],f.slice(2,5)])
export const claims=[
 {basis:'port-box',promise:'arrival',weight:'commercial-value'},
 {basis:'port-run',cutoff:'inclusive',capacity:'boxes'},
 {basis:'port-bulletin',window:'gate-half-open',effects:'additive'}
]
function dossier(k){
 const at=[20,70,1000,27,42,999950][k], t=n=>at+n
 const p='D:'+k,q='D',d='Y',x='Z',prefix=k+':'
 const rows=[[],[],[]]
 function add(j,...v){
   const m=rows[j].length+1
   const data=['E:'+k+':'+m,'R:'+k+':'+(90-m),...v]
   rows[j].push(Object.fromEntries(fields[j].map((f,i)=>[f,data[i]])))
 }
 function box(b,value,ready=0,due=27,port=p,dest=d,rev=1,posted=-16,state='booked'){
   add(0,port,b,rev,t(posted),state,dest,t(ready),t(due),value)
 }
 box('B',8,-10,15);box('B',8,-8,20,p,d,3,-8,'void')
 box('B',100,0,22,p,d,2,-2)
 box('B',[9,8,4,5,7,9][k],0,27,p,d,4,-5)
 box('B',100,0,22,p,d,5,1,'void')
 box('B:2',9,-12,[14,15,16,15,14,17][k])
 box('B:10',7,[1,3,4,5,5,6][k],21)
 box('C',7,-10,[19,17,23,21,18,20][k])
 box('c',7,5+k%2,28)
 box('X',1,1,19,p,x)
 box(prefix+'B',9,-10,22,q)
 box('B',4,3,21,q)
 box('empty',3,0,12,p,d,1,0)
 box('old',2);box('old',2,0,22,p,d,2,0,'void')
 box('late',3,0,20,p,d,1,1)
 function train(r,g,e,s=1,port=p,dest=d,rev=1,posted=-16,state='listed'){
   add(1,port,r,rev,t(posted),state,dest,t(g),t(e),s)
 }
 train('F',-9,11); train('F',0,14,1,p,d,3,-4)
 train('F',3,9,3,p,d,2,-1)
 train('F',1,10,5,p,d,4,1)
 train('T:2',2,15,[1,2,1,1,1,1][k])
 train('T:10',2,15,1,p,d,1,-k)
 train('M',4,17,2)
 train('N',5,16,1)
 train('S',7,[19,21,19,18,17,18][k],1,p,d,1,-7)
 train('V',10,23,1,p,d,1,-4)
 train('old',-1,9,2)
 train('W',4,11,4);train('W',4,11,4,p,d,2,-11,'cancelled')
 train('X',6,18,1,p,x)
 train('F',3,13,1,q)
 train(prefix+'F',5,16,1,q)
 function alert(b,r,start,end,loss,delay,port=p,rev=1,posted=-12,state='issued'){
   add(2,port,b,rev,t(posted),state,r,t(start),t(end),loss,delay)
 }
 alert('A','*',0,5,4,0)
 alert('A','*',0,[4,5,7,3,5,6][k],0,[0,1,2,0,1,0][k],p,3,-6)
 alert('A','*',0,13,9,0,p,2,-1)
 alert('A','*',0,13,9,0,p,4,2)
 alert('B','T:2',2,3,[1,1,0,0,1,0][k],0)
 alert('C','M',4,6,1,k%3)
 alert('D','*',4,8,[0,0,1,0,0,0][k],[1,3,0,2,1,4][k],p,1,-3)
 alert('E','F',0,1,k%2,1,p,1,0)
 alert('G','*',6,11,0,k%2)
 alert('X','X',5,8,0,3)
 alert('Z','*',-10,14,8,3,p,1,-14)
 alert('Z','*',-10,14,8,3,p,2,-10,'lifted')
 alert('A','F',2,4,1,0,q)
 alert(prefix+'A','*',5,6,0,k+1,q)
 alert('J','*',1,2,5,0)
 return {input:{at},sources:Object.fromEntries(roles.map((r,j)=>[r,rows[j].sort((a,b)=>Number(a.receipt.slice(4))*17%31-Number(b.receipt.slice(4))*17%31)]))}
}
const cmp=(x,y)=>{
 if(!Array.isArray(x))return x<y?-1:x>y?1:0
 for(let i=0;i<Math.min(x.length,y.length);i++){const diff=cmp(x[i],y[i]);if(diff)return diff}
 return x.length-y.length
}
const by=f=>(a,b)=>cmp(f(a),f(b))
const covers=(a,r)=>a.port===r.port&&(a.target==='*'||a.target===r.run)&&a.start<=r.gate&&r.gate<a.end
function solve({input:{at},sources}){
 function snapshot(t,omit=''){
   const [loads,trains,alerts]=roles.map((role,j)=>{
     const winners=new Map()
     for(const row of sources[role].filter(r=>r.posted<=t).sort(by(r=>r.rev)))
       winners.set(JSON.stringify([row.port,row[fields[j][3]]]),row)
     return [...winners.values()].filter(r=>r.state===['booked','listed','issued'][j]).sort(by(r=>[r.port,r[fields[j][3]]]))
   })
   const options=trains.map(r=>{
     const impact=alerts.filter(a=>a.event!==omit&&covers(a,r))
     return {...r,alerts:impact.map(a=>a.event).sort(),arrival:impact.reduce((n,a)=>n+a.delay,r.eta),cap:impact.reduce((n,a)=>n-a.loss,r.slots)}
   }).sort(by(r=>[r.arrival,r.gate,r.run]))
   return {alerts,loads:loads.map(l=>({...l,opts:options.filter(r=>l.port===r.port&&l.dest===r.dest&&r.cap>0&&r.gate>=Math.max(t,l.ready)&&r.arrival<=l.due)}))}
 }
 const {loads,alerts}=snapshot(at)
 let best,plan
 function assign(i,list,value,count,sum){
   if(i===loads.length){
     const score=[-value,-count,sum,list.map(r=>r?.run??'~')]
     if(!best||cmp(score,best)<0){best=score;plan=list}
     return
   }
   for(const r of loads[i].opts)if(r.cap>0){
     r.cap--;assign(i+1,[...list,r],value+loads[i].value,count+1,sum+r.arrival);r.cap++
   }
   assign(i+1,[...list,null],value,count,sum)
 }
 assign(0,[],0,0,0)
 const allocation=plan.map((r,i)=>({load:loads[i].event,train:r?.event??'',arrival:r?.arrival??-1,alerts:r?.alerts??[]}))
 const marks=[...new Set([0,at+1,...Object.values(sources).flat().map(r=>r.posted),...sources.trains.map(r=>r.gate+1)])].filter(n=>n<=at+1).sort((a,b)=>a-b)
 const hist=marks.slice(0,-1).map((n,i)=>[n,marks[i+1]-1,snapshot(n).loads])
 const audit=loads.map(l=>{
   const spans=[]
   for(const [first,last,rows] of hist){
     const id=rows.find(a=>a.port===l.port&&a.box===l.box)?.opts[0]?.receipt
     if(!id)continue
     const prev=spans.at(-1)
     if(prev&&prev.last===first-1){prev.last=last;prev.close=id}
     else spans.push({first,last,open:id,close:id})
   }
   const ticks=spans.reduce((n,s)=>n+1+s.last-s.first,0)
   spans.sort(by(s=>[s.first-s.last,-s.last]))
   return {load:l.event,blocks:spans.length,ticks,...(spans[0]??{first:-1,last:-1,open:'',close:''})}
 })
 const relief=alerts.map(a=>{
   const result={alert:a.receipt,rescuedValue:0,saved:0,changes:[]}
   snapshot(at,a.event).loads.forEach((l,i)=>{
     const b=loads[i].opts[0],r=l.opts[0]
     if(!r||b&&b.arrival<=r.arrival)return
     if(b)result.saved+=b.arrival-r.arrival
     else result.rescuedValue+=l.value
     result.changes.push({load:l.receipt,before:b?.receipt??'',after:r.receipt})
   })
   return result
 }).sort(by(a=>[-a.rescuedValue,-a.saved]))
 const backups=loads.map(l=>{
   let seq=[],rank
   const options=l.opts.slice().sort(by(r=>r.gate))
   for(let m=1;m<2**options.length;m++){
     const subset=options.filter((r,i)=>m&(1<<i))
     if(subset.some((r,i)=>i&&r.gate<subset[i-1].gate+2))continue
     const hits=subset.flatMap(r=>r.alerts)
     if(hits.length!==new Set(hits).size)continue
     const score=[-subset.length,subset.at(-1).arrival,subset.reduce((s,r)=>s+r.arrival,0),subset.map(r=>r.run)]
     if(!rank||cmp(score,rank)<0){rank=score;seq=subset}
   }
   return {load:l.event,trains:seq.map(r=>r.event),margin:seq.length?l.due-seq.at(-1).arrival:-1,alerts:seq.flatMap(r=>r.alerts).sort()}
 })
 return [allocation,audit,relief,backups].map(decisions=>({decisions}))
}
export const cases=Array.from({length:6},(_,k)=>{const c=dossier(k);return {...c,answers:solve(c)}})
export function collision(j,n){
 const r={...cases[0].sources[roles[j]][0]}
 if(n!==0)r.event='new:event'
 if(n!==1)r.receipt='new:receipt'
 if(n!==2)r.rev=9999
 return r
}
