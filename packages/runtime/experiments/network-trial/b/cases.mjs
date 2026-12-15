export const roles=['mandates','licences','plays']
export const fields=[
'event receipt song area rev filed issuer state',
'event receipt issuer permit rev filed song area station start end slots rate state',
'event receipt station spin rev filed song area aired seconds state'
].map(s=>s.split(' '))
export const keys=fields.map(f=>[['event'],['receipt'],f.slice(2,5)])
export const claims=[
{basis:'exclusive',scope:'song-area',authority:'issuer'},
{basis:'permission',window:'half-open',price:'started-minute'},
{basis:'broadcast',clock:'seconds',identity:'station-spin'}]
const zip=(f,v)=>Object.fromEntries(f.map((k,i)=>[k,v[i]]))
function dossier(k){
 const base=[10,1200,7000,300,60000,999850][k], at=base+150
 const lists=[[],[],[]]
 const row=(j,i,...v)=>lists[j].push(zip(fields[j],['MLP'[j]+k+':'+i,'doc:'+k+':'+i,...v]))
 const m=(i,s,a,r,f,h,on='on')=>row(0,i,s,a,r,base+f,h,on)
 const l=(i,h,p,r,f,s,a,b,x,y,q,c,on='on')=>row(1,i,h,p,r,base+f,s,a,b,base+x,Math.min(1000001,base+y),q,c,on)
 const play=(i,b,n,r,f,s,a,t,d,on='on')=>row(2,i,b,n,r,base+f,s,a,base+t,d,on)
 const X='song:1', Y='song', N='n', S='1:n', A='a', B='a:b', U='east', V='west'
 m(1,X,N,1,-1,A)
 m(2,X,N,3,[90,0,151,60,80,150][k],B)
 m(3,X,N,2,101,'late')
 m(4,Y,S,1,0,B)
 m(5,Y,N,1,0,A)
 m(6,Y,N,2,[80,20,99,30,151,149][k],A,k===3?'on':'off')
 m(7,X,S,1,20,B)
 if(k===4)m(8,X,N,4,110,A)
 l(1,A,'b:c',1,0,'*',N,'*',0,210,k===1?2:1,4)
 l(2,B,'c',1,20,'*',N,'*',0,210,1,3)
 l(3,A,'c',1,0,X,N,U,0,60,1,4)
 l(4,A,'c',2,40,X,N,U,0,100,1,k===2?4:7)
 l(5,A,'tiny',1,0,Y,N,'*',5,80,1,1)
 l(6,A,'tiny',2,k===4?150:70,Y,N,'*',5,80,1,1,'off')
 l(7,B,'area',1,0,'*',S,'*',0,81,1,5)
 l(8,B,'radio',1,70,X,N,V,30,140,1,k===3?3:9)
 l(9,B,'area',2,81,Y,S,'*',10,100,1,2,k===1?'off':'on')
 l(10,B,'split',1,1,X,S,U,20,210,1,2)
 l(11,B,'mix',1,50,X,N,'*',60,180,k===5?2:1,k%2?3:5)
 l(12,A,'old',1,-1,'*',N,'*',0,5,2,1)
 if(k!==5)l(13,B,'c',2,151,'*',N,'*',0,210,1,1,'off')
 if(k===3)l(14,A,'bonus',1,150,Y,N,V,0,150,1,1)
 play(1,U,'a',2,100,X,N,5,[60,120,61,59,1,180][k])
 play(2,V,'a',1,110,X,N,30,61)
 play(3,U,'b',1,30,Y,N,30,60+k)
 play(4,V,'b',1,80,X,N,60,[180,119,121,61,125,60][k])
 play(5,U,'c',1,85,X,N,79,k===3?61:100)
 play(6,V,'c',1,150,Y,S,k===2?100:20,93)
 play(7,U,'d',1,100,X,S,20,80)
 play(8,V,'d',1,99,Y,N,95,59)
 play(9,U,'e',1,150,X,N,150,61)
 play(10,U,'a',1,130,Y,S,10,600)
 play(11,V,'f',1,0,X,S,0,180)
 play(12,V,'f',2,150,X,S,0,180,'off')
 if(k!==5){
  play(13,U,'e',2,151,Y,N,150,1,'off')
  play(14,V,'z',1,145,Y,N,151,30)
 } else {
  lists[0]=lists[0].filter(x=>x.filed<=at)
 }
 if(k===1||k===4) play(15,V,'g',1,90,X,N,60,119)
 const sources=zip(roles,lists.map(a=>a.slice(5).reverse().concat(a.slice(0,5))))
 return {input:{at},sources,answers:oracle(at,sources)}
}
const cmp=(a,b)=>a<b?-1:a>b?1:0
const fee=(l,d)=>l?l.rate*Math.ceil(d/60):0
const id=r=>r?.event??'~'
function oracle(T,s){
 const snap=(a,t)=>a.filter(x=>x.filed<=t&&x.state==='on'&&!a.some(y=>y.filed<=t&&x.rev<y.rev&&Object.keys(x).slice(2,4).every(z=>x[z]===y[z])))
 const plays=snap(s.plays,T).filter(p=>p.aired<=T).sort((a,b)=>a.aired-b.aired||cmp(a.event,b.event))
 const licences=snap(s.licences,T).sort((a,b)=>cmp(a.event,b.event))
 function opts(p,x,t=p.aired){
  const m=snap(s.mandates,x).find(r=>r.area===p.area&&r.song===p.song)
  const ls=snap(s.licences,x).filter(l=>l.issuer===m?.issuer&&l.area===p.area&&[p.song,'*'].includes(l.song)&&[p.station,'*'].includes(l.station)&&l.start<=t&&t<l.end)
  return [id(m),ls.sort((a,b)=>a.rate-b.rate||cmp(a.event,b.event))]
 }
 const choices=plays.map(p=>opts(p,T)[1])
 const quote=(p,t)=>{const [m,[l]]=opts(p,t);return [m,id(l),fee(l,p.seconds)]}
 const two=plays.map(p=>{
  const then=quote(p,p.aired), now=quote(p,T)
  return {play:id(p),then,now,delta:now[2]-then[2]}
 })
 let best
 const walk=(a,seconds,cost)=>{
  const i=a.length,p=plays[i]
  if(!p){
   const rank=[-seconds,cost,...a.map(id)]
   if(!best||rank.map((v,i)=>cmp(v,best.rank[i])).find(Boolean)<0)best={rank,a}
   return
  }
  for(const l of [...choices[i],null]) if(!l||a.filter(r=>r===l).length<l.slots)
    walk([...a,l],seconds+(l?p.seconds:0),cost+fee(l,p.seconds))
 }
 walk([],0,0)
 const one=plays.map((p,i)=>({play:id(p),licence:id(best.a[i]),cents:fee(best.a[i],p.seconds)}))
 function dispatch(skip){
  const left=new Map(licences.map(l=>[l.event,l===skip?0:l.slots]))
  return choices.map(ls=>{
   const pick=ls.find(l=>left.get(l.event)>0)
   if(pick)left.set(id(pick),left.get(id(pick))-1)
   return pick
  })
 }
 const old=dispatch()
 const three=licences.map(l=>{
  const next=dispatch(l),changes=[]
  let lost=0,delta=0
  plays.forEach((p,i)=>{
   const a=old[i],b=next[i]
   if(id(a)!==id(b))changes.push([id(p),id(a),id(b)])
   lost+=(!!a-!!b)*p.seconds
   delta+=fee(b,p.seconds)-fee(a,p.seconds)
  })
  return {withdraw:id(l),changes,lost,delta}
 })
 const four=plays.map(p=>{
  const runs=[]
  for(let d=0;d<p.seconds&&p.aired+d<=T;d++){
   const t=p.aired+d,[m,[l]]=opts(p,t,t)
   let r=runs.at(-1)
   if(!r||r[2]!==m||r[3]!==id(l))runs.push(r=[d,0,m,id(l),0])
   r[4]=fee(l,++r[1])
  }
  return {play:id(p),runs,cents:runs.reduce((a,r)=>a+r[4],0)}
 })
 return [one,two,three,four].map(decisions=>({decisions}))
}
export const cases=Array.from({length:6},(_,k)=>dossier(k))
export function collision(j,n){
 const copy={...cases[0].sources[roles[j]][0]}
 if(n!==0)copy.event='extra'
 if(n!==1)copy.receipt='new'
 if(n!==2)copy.rev=999
 return copy
}
