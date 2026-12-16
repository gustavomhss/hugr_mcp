const id='id', time=[0,5000], base={event:id,lot:id}, edition={posted:time,rev:[1,99]}
const common={event:'Unique bulletin ID within this history',lot:'Studio lot code',posted:'Minute published',rev:'Revision number, larger supersedes smaller'}
const access={opens:time,closes:time}, windowText={opens:'First covered minute',closes:'Exclusive end minute'}
const stage='Stage code within lot', crew='Crew code within lot', scene='Scene code within lot'
function journal(title,tags,basis,alternative,altTitle,entity,body,description,samples){
 const fields={...base,[entity]:id,...edition,...body}
 const valid=samples.map(a=>Object.fromEntries(Object.keys(fields).map((k,i)=>[k,a[i]])))
 return {title,tags,claims:{basis,scope:'Codes are local to a studio lot',clock:'Integer minutes from festival epoch, end exclusive. Publication inclusive.',
 identity:'Unique event or unique (lot, '+entity+', rev). Highest published revision governs.'},
 fields,keys:[['event'],['lot',entity,'rev']],meaning:{...common,...description},valid,invalid:[{...valid[0],event:'bad',rev:0}],alternative,altTitle}
}
export const journals=[
 journal('Director call sheets',['film','shoot','scene','priority'],'Director-signed principal photography requests and priority points','Director-signed rehearsal requests and priority points','Director rehearsal calls','scene',
 {stage:id,crew:id,start:time,duration:[1,240],points:[0,100]},
 {scene,stage,crew,start:'Requested roll minute',duration:'Continuous minutes on camera',points:'Priority points. Zero withdraws request'},
 [['d1','Hill','Dawn',40,1,'East','Fox',140,30,6],['d2','Hill','Dawn',64,3,'West','Bug',199,40,0],['d3','Pine','Gate',68,2,'South','Bug',204,60,12]]),
 journal('Soundstage access',['stage','facilities','reset'],'Facilities release for exclusive live filming on the soundstage','Facilities release for exclusive set construction on the soundstage','Construction access','stage',
 {...access,reset:[0,90],state:['open','shut']},{stage,...windowText,reset:'Required idle minutes between shoots on this stage',state:'open authorizes use, shut withdraws access'},
 [['f1','Pine','East',20,1,90,210,9,'open'],['f2','Pine','East',30,2,94,200,8,'shut'],['f3','Bay','West',44,1,100,400,0,'open']]),
 journal('Crew duty releases',['crew','rest','shift'],'Union-confirmed on-camera duty availability of the full crew','Crew chief estimate of full crew on-camera duty availability','Projected crew duty','crew',
 {...access,rest:[0,90],state:['ready','off']},{crew,...windowText,rest:'Minimum rest minutes between shoots by this crew',state:'ready confirms duty, off cancels duty'},
 [['c1','Pine','Fox',12,1,96,211,5,'ready'],['c2','Bay','Bug',18,1,52,349,8,'off'],['c3','Pine','Fox',53,4,98,265,0,'ready']]),
 journal('Filming permits',['municipal','permit','stage','scene'],'Issued municipal filming authority for a specific scene and stage','Municipal permit application status before issuance for a specific scene and stage','Filming applications','scene',
 {stage:id,...access,state:['approved','revoked']},{scene,stage,...windowText,state:'approved means affirmative disposition, revoked cancels it'},
 [['m1','Pine','Dawn',31,1,'South',128,190,'approved'],['m2','Hill','Gate',41,1,'East',141,231,'approved'],['m3','Pine','Dawn',82,2,'East',155,233,'revoked']])
]
const cmp=(a,b)=>a<b?-1:a>b?1:0
function solve({at},rows){
 function current(i,lot,name,t){
  const key=['scene','stage','crew','scene'][i]
  return rows[i].filter(x=>x.lot===lot&&x[key]===name&&x.posted<=t).sort((a,b)=>b.rev-a.rev)[0]
 }
 function lookup(r,t){
  return [r,current(1,r.lot,r.stage,t),current(2,r.lot,r.crew,t),current(3,r.lot,r.scene,t)]
 }
 const refs=a=>a.map(x=>x?.event??null)
 function faults([r,s,c,p],delay=0){
  const covers=(x,state)=>x?.state===state&&x.opens<=r.start+delay&&r.start+delay+r.duration<=x.closes
  return [covers(s,'open'),covers(c,'ready'),covers(p,'approved')&&p.stage===r.stage].flatMap((ok,i)=>ok?[]:[['stage','crew','permit'][i]])
 }
 const live=rows[0].filter(r=>r.points&&current(0,r.lot,r.scene,at)===r).sort((a,b)=>cmp(a.lot,b.lot)||cmp(a.scene,b.scene)).map(r=>lookup(r,at))
 const green=live.filter(a=>!faults(a).length)
 function conflict([r,s,c],[b],delay=0){
  if(r.lot!==b.lot)return false
  const gap=Math.max(b.start-(r.start+delay+r.duration),r.start+delay-(b.start+b.duration))
  return (r.stage===b.stage&&gap<s.reset)||(r.crew===b.crew&&gap<c.rest)
 }
 let best=[],top=-1
 function choose(i,picked,total){
  if(i===green.length){
   // Take-first visits equal-cardinality lists in ascending lexicographic order.
   if(total>top||total===top&&picked.length>best.length){best=picked;top=total}
   return
  }
  const item=green[i]
  if(!picked.some(x=>conflict(item,x)))choose(i+1,[...picked,item],total+item[0].points)
  choose(i+1,picked,total)
 }
 choose(0,[],0)
 const schedule=best.map(a=>({lot:a[0].lot,scene:a[0].scene,points:a[0].points,proof:refs(a)}))
 const audit=live.map(a=>{
  const then=lookup(a[0],a[0].posted)
  return {request:a[0].event,then:refs(then).slice(1),now:refs(a).slice(1),was:faults(then),is:faults(a)}
 })
 const hold=green.map((a,i)=>{
  const higher=green.filter(([r],j)=>r.points>a[0].points||r.points===a[0].points&&j<i)
  const blockers=d=>higher.filter(x=>conflict(a,x,d)).map(x=>x[0].event)
  let delay=null
  for(let d=15;d<=60;d++)if(!faults(a,d).length&&!blockers(d).length){delay=d;break}
  return {proof:refs(a),delay,failed:faults(a,15),blockedBy:blockers(15)}
 })
 const recall=[]
 for(let i=1;i<4;i++){
  for(const event of new Set(green.map(a=>a[i].event))){
   const hit=green.filter(a=>a[i].event===event)
   recall.push({kind:['','stage','crew','permit'][i],event,points:hit.reduce((n,[r])=>n+r.points,0),requests:hit.map(a=>a[0].event)})
  }
 }
 recall.sort((a,b)=>b.points-a.points||b.requests.length-a.requests.length||cmp(a.kind,b.kind)||cmp(a.event,b.event))
 return [schedule,audit,hold,recall].map(decisions=>({decisions}))
}
function dossier(n){
 const at=100+91*n,input={at},rows=journals.map(()=>[])
 let serial=0
 function add(i,...values){
   const keys=Object.keys(journals[i].fields)
   const event='B'+String((++serial*43+n*37)%997).padStart(3,'0')
   const vals=[event,...values]
   rows[i].push(Object.fromEntries(keys.map((k,j)=>[k,vals[j]])))
 }
 for(const [l,lot] of [['West','East'],['Cove','Glen'],['Mill','Farm'],['Mesa','Loft'],['Dune','Park'],['Yard','Pier']][n].entries()){
  const k=(n+l*3)%6, t=at+100+7*l
  const st=(name,v,post,open,end,reset,state='open')=>add(1,lot,name,at+post,v,t+open,t+end,reset,state)
  const team=(name,v,post,open,end,rest,state='ready')=>add(2,lot,name,at+post,v,t+open,t+end,rest,state)
  st('Oak',1,-55,1,170,8)
  st('Oak',3,0,0,170,[10,11,9,0,15,10][k])
  st('Oak',2,0,0,170,0,'shut')
  st('Ash',2,-42,0,140+k*4,k%2?10:5)
  st('Ash',1,-2,0,200,10,'shut')
  st('Ash',3,1,0,200,10,'shut')
  st('Elm',1,-65,0,200,0)
  st('Elm',2,-1,0,200,0,'shut')
  team('Red',1,-60,0,155,0,'off')
  team('Red',3,-20,0,120+5*k,[10,7,11,10,3,9][k])
  team('Red',2,-5,2,160,10,'off')
  team('Blue',1,-50,0,100,8)
  team('Blue',2,-10,0,90+k*7,k%2?11:10)
  team('Gray',1,-70,0,200,0)
  if(l===0)team('Gray',2,0,0,200,0,'off')
  function shoot(scene,stage,crew,start,len,value,open=start,end=start+len+45,post=-30){
    const request=(v,p,points)=>add(0,lot,scene,at+p,v,stage,crew,t+start,len,points)
    const permit=(v,p,where=stage,state='approved',until=end)=>add(3,lot,scene,at+p,v,where,t+open,t+until,state)
    request(1,post,value)
    return {request,permit}
  }
  const a=shoot('Arch','Oak','Red',0,30,[13,14,15,16,12,18][k])
  a.request(3,-12,[14,16,18,12,15,17][k]);a.request(2,-1,0)
  a.permit(2,-12);a.permit(1,-1,'Ash','revoked')
  shoot('Boat','Oak','Blue',0,20,8).permit(1,-31)
  shoot('Cave','Ash','Red',10,20,6+k%3).permit(1,-30)
  const d=shoot('Door','Oak','Red',40,20,6+k,40,60+k*8)
  d.permit(1,-40,'Ash'); d.permit(2,0)
  shoot('Exit','Ash','Blue',40,20,8+k%2).permit(1,-5)
  const f=shoot('Fog','Oak','Blue',70,20,10-k%3)
  f.permit(1,-65);f.permit(2,1,'Oak','revoked')
  for(const scene of ['Gate','Hall'])shoot(scene,'Ash','Red',100,20,9,100,150).permit(1,-50)
  const i=shoot('Inn','Elm','Gray',32,25,30)
  i.permit(1,-50); if(l===1)i.permit(2,-1,'Elm','revoked')
  const j=shoot('Jet','Oak','Blue',70,20,31)
  j.permit(1,-55);j.permit(2,-3,'Ash')
  const p=shoot('Kite','Ash','Blue',20,20,40)
  if(l===0)p.permit(1,-55,'Ash','approved',39)
  else p.permit(1,2)
  const w=shoot('Lake','Ash','Red',60,10,32)
  w.permit(1,-50);w.request(2,0,0);w.request(3,1,32)
  if(k%2===1)shoot('Moon','Oak','Gray',95,20,11,95,115,-1).permit(1,-2)
  if(k%3===2)shoot('Noon','Oak','Blue',110,20,20).permit(1,-50)
 }
 rows.forEach(a=>a.sort((x,y)=>cmp(x.event,y.event)))
 return {input,rows,answers:solve(input,rows)}
}
export const cases=Array.from({length:6},(_,n)=>dossier(n))
export const unavailable='No camera operator logs or actual wrap minutes are supplied. Planned duration and authorization windows cannot establish actual wrap events.'
