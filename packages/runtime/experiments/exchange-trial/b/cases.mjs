const head = {event:'id',depot:'id'}
const revs = {rev:[1,99],posted:[0,9999],state:['live','void']}
const meta = {event:'Unique publication identifier',depot:'Distribution depot code',
  rev:'Replacement revision number',posted:'Publication day, inclusive',
  state:'live replaces the whole record, void withdraws it'}
const lot='Lot code local to the depot',sku='Product code',store='Store code'
const units=[1,999]
function journal(title,tags,basis,alternative,altTitle,identity,ids,body,description,samples){
  const fields={...head,...body,...revs}
  const valid=samples.map(a=>Object.fromEntries(Object.keys(fields).map((k,i)=>[k,a[i]])))
  return {title,tags,claims:{basis,scope:'All depot histories including withdrawals and later publications',
    clock:'Integer business days on a shared calendar. Greatest revision posted by cutoff wins.',
    identity:'Unique event and unique depot + '+identity+' + rev'},fields,
    keys:[['event'],['depot',...ids,'rev']],meaning:{...meta,...description},valid,
    invalid:[{...valid[0],rev:0}],alternative,altTitle}
}
export const journals=[
  journal('Opening lot census',['inventory','food','expiry','stock'],
    'Physically counted opening cases before destruction and dispatch',
    'Supplier advised opening cases before destruction and dispatch','Opening lot advice',
    'lot',['lot'],{lot:'id',sku:'id',cases:units,expiry:[0,9999]},
    {lot,sku,cases:'Opening quantity in whole cases',expiry:'Last permissible shipping day inclusive'},
    [['i1','N','F','pear',17,81,2,62,'live'],['i2','N','C','apple',14,80,1,61,'live'],['i3','S','F','pear',9,73,3,68,'void']]),
  journal('Store commitments',['order','demand','priority','life'],
    'Binding accepted store orders, total cases including prior shipments',
    'Nonbinding store sales forecasts, total cases including prior shipments','Store sales outlook',
    'store + sku',['store','sku'],{store:'id',sku:'id',cases:units,life:[0,30],points:[1,99]},
    {store,sku,cases:'Total quantity in whole cases',life:'Minimum remaining days, expiry less shipping day',points:'Service points for a complete line'},
    [['o1','S','hill','pear',14,2,8,1,61,'live'],['o2','N','park','apple',12,0,5,2,63,'void'],['o3','S','park','pear',13,1,8,1,62,'live']]),
  journal('Lot destruction tally',['waste','spoilage','loss','discard'],
    'Cumulative confirmed spoilage destroyed at the depot',
    'Cumulative projected spoilage to be destroyed at the depot','Projected lot waste',
    'lot',['lot'],{lot:'id',cases:[0,999]},
    {lot,cases:'Cumulative spoiled quantity in whole cases'},
    [['w1','N','F',5,2,61,'live'],['w2','S','C',3,1,62,'live'],['w3','N','A',1,4,63,'void']]),
  journal('Outbound gate tickets',['shipment','dispatch','store','handover'],
    'Confirmed physical gate exits to stores',
    'Picking reservations for future gate exits to stores','Outbound picking tickets',
    'ticket',['ticket'],{ticket:'id',lot:'id',store:'id',cases:units},
    {ticket:'Ticket code local to the depot',lot,store,cases:'Ticket quantity in whole cases'},
    [['g1','N','X','F','hill',6,1,62,'live'],['g2','S','X','C','park',4,3,61,'live'],['g3','N','Y','A','park',5,2,62,'void']])
]
const cmp=(a,b)=>a<b?-1:a>b?1:0
const order=(...keys)=>(a,b)=>{for(const k of keys){const c=cmp(a[k],b[k]);if(c)return c}return 0}
function current(rows,t){
  return rows.map((arr,i)=>{
    const m=new Map()
    for(const r of arr)if(r.posted<=t){
      const k=JSON.stringify(journals[i].keys[1].slice(0,-1).map(x=>r[x]))
      if(!m.has(k)||m.get(k).rev<r.rev)m.set(k,{...r})
    }
    return [...m.values()].filter(r=>r.state==='live')
  })
}
function balances(rows,t,audit=false){
  const [lots,orders,waste,ships]=current(rows,t)
  for(const l of lots){
    l.loss=waste.find(w=>w.depot===l.depot&&w.lot===l.lot)
    l.left=Math.max(0,l.cases-(l.loss?.cases??0))
  }
  for(const o of orders)o.left=o.cases
  for(const s of ships.sort(order('depot','ticket'))){
    const l=s.source=lots.find(l=>s.depot===l.depot&&s.lot===l.lot)
    const o=s.line=orders.find(o=>o.depot===s.depot&&o.store===s.store&&o.sku===l?.sku)
    s.verdict=!l?'LOT':!o?'ORDER':l.expiry-t<o.life?'LIFE':l.left<s.cases?'STOCK':o.left<s.cases?'EXCESS':'OK'
    if(!audit||s.verdict==='OK'){
      if(l)l.left=Math.max(0,l.left-s.cases)
      if(o)o.left=Math.max(0,o.left-s.cases)
    }
  }
  return {lots,orders:orders.sort(order('depot','store','sku')),ships}
}
function plan(rows,t){
  const {lots,orders}=balances(rows,t)
  const open=orders.filter(o=>o.left)
  let best
  function visit(i,p,q,d,vec,used){
    if(i===open.length){
      const candidate={p,q,d,key:vec.map(l=>l?.lot??'~').join('/'),vec}
      if(!best||order('p','q','d','key')(candidate,best)<0)best=candidate
      return
    }
    const o=open[i]
    visit(i+1,p,q,d,[...vec,null],used)
    for(const l of lots)if(l.depot===o.depot&&l.sku===o.sku&&l.expiry-t>=o.life&&l.left>=o.left){
      if(!used.has(l)&&[...used].filter(x=>x.depot===o.depot).length>=2)continue
      l.left-=o.left
      visit(i+1,p-o.points,q-o.left,d+o.left*(l.expiry-t),[...vec,l],new Set([...used,l]))
      l.left+=o.left
    }
  }
  visit(0,0,0,0,[],new Set())
  return {decisions:open.map((o,i)=>({order:o.event,need:o.left,lot:best.vec[i]?.event??null}))}
}
function reconcile(rows,t){
  const a=balances(rows,t-6,true).ships,b=balances(rows,t,true).ships
  const verdict=(list,depot,ticket)=>{
    const s=list.find(s=>s.depot===depot&&s.ticket===ticket)
    return s?[s.event,s.verdict]:null
  }
  return {decisions:[...a,...b.filter(s=>!verdict(a,s.depot,s.ticket))].sort(order('depot','ticket')).map(({depot,ticket})=>({
    depot,ticket,before:verdict(a,depot,ticket),after:verdict(b,depot,ticket)}))}
}
function delay(rows,t){
  function fill(day){
    const {lots,orders}=balances(rows,t),result=new Map()
    lots.sort(order('expiry','lot'))
    for(const o of orders.sort((a,b)=>b.life-a.life||b.points-a.points||order('store')(a,b))){
      if(!o.left)continue
      const picks=[]
      for(const l of lots)if(o.depot===l.depot&&o.sku===l.sku&&l.expiry-day>=o.life&&o.left&&l.left){
        const q=Math.min(l.left,o.left)
        l.left-=q;o.left-=q;picks.push([l.event,q])
      }
      result.set(o.event,picks)
    }
    return result
  }
  const now=fill(t),later=fill(t+3)
  return {decisions:balances(rows,t).orders.filter(o=>o.left).map(o=>({order:o.event,now:now.get(o.event),later:later.get(o.event)}))}
}
function trace(rows,t){
  const {lots,ships}=balances(rows,t)
  const queue=lots.filter(l=>l.loss?.cases).map(l=>({node:l,path:[l.loss.event]}))
  const found=new Map()
  while(queue.length){
    queue.sort((a,b)=>a.path.length-b.path.length||cmp(a.path.join('/'),b.path.join('/')))
    const {node,path}=queue.shift()
    if(found.has(node))continue
    found.set(node,path)
    for(const s of ships)if(s.source&&s.line){
      const k=s.depot+'/'+s.store
      const next=node===s.source?k:node===k?s.source:null
      if(next&&!found.has(next))queue.push({node:next,path:[...path,s.event]})
    }
  }
  return {decisions:[...found].filter(([k])=>typeof k==='string').map(([k,path])=>{
    const [depot,store]=k.split('/')
    return {depot,store,path}
  }).sort(order('depot','store'))}
}
function dossier(i){
  const at=100+17*i,rows=journals.map(()=>[])
  const add=(j,d,...args)=>{
    const [rev,offset,state='live']=args.pop()
    const event='ILWG'[j]+i+String(rows[j].length+1).padStart(2,'0')
    rows[j].push(Object.fromEntries(Object.keys(journals[j].fields).map((k,n)=>[k,[event,d,...args,rev,at+offset,state][n]])))
  }
  for(let n=0;n<2;n++){
    const d=['Bay','Elm'][n],v=(i+3*n)%6,f=[1,2,4,3,0,2][v],old=[1,-9],now=[2,0],voided=[2,-1,'void']
    const lot=(l,p,c,x,r=old)=>add(0,d,l,p,c,at+x,r)
    const order=(s,p,c,h,b,r=old)=>add(1,d,s,p,c,h,b,r)
    const waste=(l,c,r=old)=>add(2,d,l,c,r)
    const ship=(k,l,s,c,r=old)=>add(3,d,k,l,s,c,r)
    lot('A','fig',9+f,3);lot('B','fig',11,5);lot('B','fig',7+v,5+v%2,now)
    lot('C','fig',7+v,5+v%2);lot('D','plum',10+f,v%3)
    lot('E','plum',6,6);lot('F','fig',4,0);lot('F','fig',4,0,v%2?voided:[2,-2])
    lot('D','plum',25,9,[3,1]);lot('A','fig',2,-1,[3,2])
    order('Oak','fig',6+v,3,8);order('Oak','plum',4,0,6)
    order('Pine','fig',5+f,1,7);order('Rose','fig',6,0,5)
    order('Ash','fig',4,5,7);order('Bee','plum',7,2,8)
    order('Bee','plum',4+f,v%3,8,now);order('Fern','plum',4,3,5)
    order('Fern','plum',4,3,5,v%3===0?voided:[2,-6])
    order('Pine','fig',14,7,9,[2,1]);order('Ivy','fig',2,0,1)
    waste('A',1);waste('A',1+v%3,[3,-2]);waste('A',8,now)
    waste('D',2);waste('D',2,v%2?now:voided)
    waste('B',3);waste('B',3,voided);waste('C',5,[1,2])
    ship('01','A','Oak',2);ship('02','B','Oak',1);ship('03','B','Pine',2)
    ship('04','D','Oak',1);ship('05','D','Bee',2)
    ship('06','E','Bee',1);ship('07','E','Fern',2);ship('08','B','Rose',1)
    ship('09','F','Rose',1);ship('10','A','Ivy',3)
    ship('11','A','Pine',7);ship('11','A','Pine',7,voided)
    ship('12','D','Bee',1,[1,0]);ship('03',v%2?'B':'C','Pine',1+v%3,now)
    ship('08','B','Rose',1,[2,1,'void']);ship('13','A','Oak',1,v%2?[1,-6]:[1,1])
  }
  for(const arr of rows)arr.sort((a,b)=>((+a.event.slice(1)*17)%43)-((+b.event.slice(1)*17)%43))
  return {input:{at},rows,answers:[plan,reconcile,delay,trace].map(fn=>fn(rows,at))}
}
export const cases=Array.from({length:6},(_,i)=>dossier(i))
export const unavailable='No record of actual retail checkout sales by lot and store. Gate exits, commitments and forecasts cannot establish sell-through.'
