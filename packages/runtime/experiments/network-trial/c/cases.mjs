export const roles=['meterReads','certLots','retirementOrders']
export const keys=[['plant','vintage','stamp'],['lot','stamp'],['buyer','ticket','stamp']].map(x=>[['event'],['receipt'],x])
export const fields=['plant vintage stamp kwh state','lot stamp plant vintage first count expires state','buyer ticket stamp plant vintage qty due weight state'].map(x=>['event','receipt',...x.split(' ')])
export const claims=[{basis:'net-kwh',clock:'posted',scope:'plant-vintage'},{basis:'serial-range',expiry:'exclusive',overlap:'lowest-lot'},{basis:'whole-mwh',deadline:'inclusive',scope:'buyer-ticket'}]
const id=(...x)=>JSON.stringify(x), cmp=(a,b)=>a<b?-1:a>b?1:0
const key=(o)=>id(o.buyer,o.ticket), physical=u=>id(u.plant,u.vintage,u.serial), match=(o,u)=>o.vintage===u.vintage&&(o.plant==='*'||o.plant===u.plant)
const sorted=x=>[...new Set(x)].sort()
function dossier(i){
 const T=[100,200,305,410,500,999900][i],V=2020+i,W=V+1,A='P:1',B='P:10',C='p:1',D='D',q=i%3,r=(i+1)%3
 let seed=119+i, rand=n=>(seed=seed*16807%2147483647)%n
 const sources=Object.fromEntries(roles.map(x=>[x,[]]))
 function put(j,...args){
  const rows=sources[roles[j]], n=rows.length
  const v=['E'+i+['M','L','R'][j]+n,'R:'+i+':'+n,...args]
  rows.splice(rand(n+1),0,Object.fromEntries(fields[j].map((f,k)=>[f,v[k]])))
 }
 const m=(p,v,t,k,s='verified')=>put(0,p,v,T+t,k,s)
 m(A,V,-99,6999);m(A,V,-20,3999+q*1000);m(A,V,1,9000)
 m(A,W,-99,2999+q*1000);m(B,V,-80,4000+r*1000);m(B,V,0,i%2?1999:5000)
 m(C,V,-90,5000);m(C,V,-10,7000,i%2?'verified':'void')
 m(D,W,-55,4999);m(D,W,-5,3000+r*1000);m(B,W,-1,999)
 const l=(lot,t,p,v,a,n,e=25,s='valid')=>put(1,lot,T+t,p,v,a,n,T+e,s)
 l('L:2',-90,A,V,1,8,5);l('L:10',-80,A,V,2,2+q,10);l('L:10',1,A,V,2,1,10,'revoked')
 l('L:1',-90,B,V,1,5,2);l('X',-65,B,V,3,4,2)
 l('S',-90,A,W,1,6);l('S',-15,A,W,1+q,4)
 l('Z',-80,C,V,1,6,0);l('Y',-70,C,V,2,5,8);l('Y',-1,C,V,2,5,8,'revoked')
 l('J',-60,D,W,1,5,5);l('K',-10,D,W,2,3,3);l('H',0,B,W,1,3)
 l('Q',-60,A,V,1,1,-5);l('Q',0,i%2?C:B,V,1,4,6)
 const o=(b,t,p,v,n,d,w,h=-75,s='open')=>put(2,b,t,T+h,p,v,n,T+d,w,s)
 o('a:b','c','*',V,2+q,-50,2)
 o('a','b:c',A,V,2,-50,2)
 o('a','x',B,V,1+r,-35,4)
 o('b','x','*',W,2+r,-45,2)
 o('b','y',C,V,3,-40,6);o('b','y',C,V,3,-40,6,-10,'cancelled')
 o('C','y',D,W,3,-23,3)
 o('d','x','*',V,4,-20,3);o('d','x','*',V,1+q,0,5,-2)
 o('C','x',A,W,2,-10,4);o('C','x',A,W,1,-10,1,1,'cancelled')
 o('e','b',A,V,1+q,0,5,0)
 o('e','c',B,V,1,0,rand(6)+1,-2)
 o('f','x','*',W,4,1,7)
 o('b','z','*',V,2,15,8,-1)
 o('g','t',C,V,2,-5,2,-3)
 o('a','k',A,V,2,-5,7,-4,'cancelled')
 function snap(t,exclude){
  const [meters,batches,orders]=roles.map((name,j)=>{
   const latest=new Map()
   for(const row of sources[name].filter(x=>x.stamp<=t).sort((x,y)=>x.stamp-y.stamp))
    latest.set(id(...keys[j][2].slice(0,-1).map(k=>row[k])),row)
   return [...latest.values()]
  })
  const lots=batches.filter(x=>x.state==='valid'&&x.expires>t&&x.lot!==exclude).sort((x,y)=>cmp(x.lot,y.lot))
  const owned=new Map()
  for(const x of lots){
   const meter=meters.find(m=>match(x,m)&&m.state==='verified')
   for(let serial=x.first;serial<x.first+x.count&&serial*1000<=meter?.kwh;serial++){
    const u={...x,serial}
    if(!owned.has(physical(u)))owned.set(physical(u),u)
   }
  }
  const units=[...owned.values()].sort((a,b)=>a.expires-b.expires||cmp(a.lot,b.lot)||a.serial-b.serial)
  const open=orders.filter(x=>x.state==='open').sort((a,b)=>a.due-b.due||b.weight-a.weight||cmp(a.buyer,b.buyer)||cmp(a.ticket,b.ticket))
  return {lots,units,open,owned}
 }
 const {lots,units,open,owned}=snap(T), queue=open.filter(o=>o.due<=T)
 function firm(){
  let best,score=-1
  const pool=lots.map(l=>units.filter(u=>u.lot===l.lot).map(u=>u.serial))
  const plan=[]
  function go(k,value){
   if(k===queue.length){
    if(value>score){best=plan.slice();score=value}
    return
   }
   const o=queue[k]
   lots.forEach((l,a)=>{
    if(match(o,l)&&pool[a].length>=o.qty){
     const serials=pool[a].splice(0,o.qty)
     plan.push({order:o.event,lot:l.lot,serials})
     go(k+1,value+o.qty*o.weight*100000+1000+o.qty)
     plan.pop();pool[a].unshift(...serials)
    }
   })
   plan.push({order:o.event,lot:'-',serials:[]});go(k+1,value);plan.pop()
  }
  go(0,0);return best
 }
 function audit(){
  const spent=new Set(),closed=new Set(),answer=[]
  for(const d of [...new Set(sources.retirementOrders.filter(o=>o.stamp<=T&&o.due<=T).map(o=>o.due))].sort((a,b)=>a-b)){
   const s=snap(d)
   for(const o of s.open)if(o.due===d&&!closed.has(key(o))){
    closed.add(key(o))
    const used=s.units.filter(u=>match(o,u)&&!spent.has(physical(u))).slice(0,o.qty)
    used.forEach(u=>spent.add(physical(u)))
    const lost=used.filter(u=>owned.get(physical(u))?.lot!==u.lot).map(u=>[u.lot,u.serial])
    answer.push({order:o.event,taken:used.length,survived:used.length-lost.length,cancelled:!open.some(x=>key(x)===key(o)),lost})
   }
  }
  return answer
 }
 function stress(){
  function run(stock){
   return queue.map(o=>{
    const use=stock.filter(u=>match(o,u)).slice(0,o.qty)
    if(use.length<o.qty)return ''
    stock=stock.filter(u=>!use.includes(u))
    return id(...use.map(u=>id(physical(u),u.lot)).sort())
   })
  }
  const base=run(units)
  return lots.map(({lot})=>{
   const row={lot,lost:[],gained:[],delta:0,switched:0}
   run(snap(T,lot).units).forEach((v,k)=>{
    if(v===base[k])return
    const o=queue[k]
    if(v&&base[k])row.switched++
    else{row[v?'gained':'lost'].push(o.event);row.delta+=v?o.qty:-o.qty}
   })
   return row
  })
 }
 function share(){
  const buyers=sorted(open.map(o=>o.buyer)),left=units.slice(),n=new Map(open.map(o=>[o,0]))
  const rows=buyers.map(buyer=>({buyer,requested:open.reduce((a,o)=>a+(o.buyer===buyer?o.qty:0),0),served:0,last:0,orders:[]}))
  for(let tick=1;;tick++){
   const pending=open.filter(o=>n.get(o)<o.qty&&left.some(u=>match(o,u)))
   if(!pending.length)break
   const b=rows.filter(x=>pending.some(o=>o.buyer===x.buyer)).sort((x,y)=>x.served*y.requested-y.served*x.requested)[0]
   const o=pending.find(o=>o.buyer===b.buyer)
   const pressure=u=>new Set(pending.filter(x=>x.buyer!==b.buyer&&match(x,u)).map(x=>x.buyer)).size
   const u=left.filter(u=>match(o,u)).sort((x,y)=>pressure(x)-pressure(y))[0]
   left.splice(left.indexOf(u),1);n.set(o,n.get(o)+1);b.served++;b.last=tick
  }
  for(const x of rows)x.orders=open.filter(o=>o.buyer===x.buyer).map(o=>[o.event,n.get(o)])
  return rows
 }
 return {input:{at:T},sources,answers:[firm(),audit(),stress(),share()].map(decisions=>({decisions}))}
}
export const cases=Array.from({length:6},(_,i)=>dossier(i))
export function collision(j,n){
 const row={...cases[0].sources[roles[j]][0]}
 if(n!==0)row.event='extraEvent'
 if(n!==1)row.receipt='extraReceipt'
 if(n!==2)row.stamp=999000
 return row
}
