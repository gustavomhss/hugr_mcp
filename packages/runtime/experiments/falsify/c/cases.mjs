const history = {rev:[1,99], filed:[0,1439], state:['live','void']}
const notes = {rev:'Ordinal of the replacement, larger wins',filed:'Minute the desk received the filing',state:'Live confirms the item and void cancels only this item'}
export const journals = [
  {
    title:'Theatre booking guarantees',
    tags:['theatre','booking','curtain','guarantee'],
    meaning:'Theatre gross guarantees in cents and inclusive earliest and latest curtain starts in day minutes. Replacement history by booking across venues, with receipt times.',
    near:'Theatre gross guarantees in cents and inclusive earliest arrival and latest strike in day minutes. Replacement history by booking within each venue, with receipt times.',
    fields:{event:'id',booking:'id',venue:'id',lo:[0,1439],hi:[0,1439],gross:[0,99999],...history},
    descriptions:{event:'Unique theatre filing identifier',booking:'Company booking code across all theatres',venue:'Host theatre code',lo:'First permitted curtain minute',hi:'Last permitted curtain minute',gross:'Guaranteed cents before all costs',...notes},
    keys:[['event'],['booking','rev']],
    valid:[['T11','B9','Isle',540,555,5300,1,10,'live'],['T12','B9','Pier',610,620,6700,2,30,'void'],['T13','B7','Pier',690,715,4900,1,22,'live']]
  },{
    title:'Guest actor availability',
    tags:['actor','availability','performance','charge'],
    meaning:'Firm guest actor blocks in day minutes with release at interval end and fee in cents per performance. Replacement history per actor and block with receipt times.',
    near:'Tentative guest actor blocks in day minutes with release at interval end and fee in cents per hour. Replacement history per actor and block with receipt times.',
    fields:{event:'id',actor:'id',block:'id',begin:[0,1439],release:[1,1440],fee:[0,99999],...history},
    descriptions:{event:'Unique availability filing identifier',actor:'Guest actor code',block:'Block code local to one guest',begin:'Minute the guest becomes available',release:'Minute by which the performance must finish',fee:'Cents charged for one performance in this interval',...notes},
    keys:[['event'],['actor','block','rev']],
    valid:[['A1','Jo','X',440,740,800,1,100,'live'],['A2','Jo','X',490,610,740,2,89,'void'],['A3','Bo','Y',520,590,820,1,65,'live']]
  },{
    title:'Set truck ferry timetable',
    tags:['truck','ferry','sailing','fare'],
    meaning:'Direct truck ferry departures in day minutes, transit minutes and whole truck fares in cents. Revisions by sailing within directed route with receipt times.',
    near:'Direct truck ferry arrivals in day minutes, transit minutes and per passenger fares in cents. Revisions by sailing within directed route with receipt times.',
    fields:{event:'id',src:'id',dst:'id',trip:'id',depart:[0,1439],duration:[1,1440],fare:[0,99999],...history},
    descriptions:{event:'Unique ferry filing identifier',src:'Departure theatre or depot code',dst:'Arrival theatre code',trip:'Sailing number local to the ordered pair of ports',depart:'Scheduled departure minute',duration:'Transit length in minutes',fare:'Cents for the entire set truck',...notes},
    keys:[['event'],['src','dst','trip','rev']],
    valid:[['F1','Yard','West','1',420,45,500,1,110,'live'],['F2','West','East','1',580,35,730,1,215,'void'],['F3','West','East','1',620,30,670,2,120,'live']]
  }
]
for (const j of journals) j.valid=j.valid.map(row=>Object.fromEntries(Object.keys(j.fields).map((key,i)=>[key,row[i]])))
function dossier(k) {
  const at=500+k*5, rows=[[],[],[]]
  const add=(j, data, rev=1, filed=at-20, state='live')=>{
    const event='TSF'[j]+(k+1)+String(rows[j].length+1).padStart(2,'0')
    rows[j].push({event,...data,rev,filed,state})
  }
  const [a,b,c]=['Arc','Bay','Cove'].slice(k%3).concat(['Arc','Bay','Cove']).slice(0,3)
  const t=i=>600+90*i
  const booking=(booking,venue,lo,hi,gross,...r)=>add(0,{booking,venue,lo,hi,gross},...r)
  const main=[a,b,b,c,a,c,b,a]
  const alt=[b,c,a,a,c,b]
  for(let i=0;i<8;i++){
    const price=i===4&&k===4?100:4000+100*((i*9+7*k)%20)
    booking('P'+i,main[i],t(i)-(i%2?7:15),t(i)+15,price)
  }
  booking('P3',a,870,870,12000,2,at-22)
  booking('P3',c,870,900,7200,3,at-30)
  booking('P7',a,1230,1260,9100,4,at+1,'void')
  booking('Q1',alt[k],675,735,6200+k*330)
  booking('Q2',c,945,980,k===4?900:5600+k*100)
  booking('Q3',b,1050,1095,6800)
  booking('Q3',b,1050,1095,6800,2,k===2?at+1:at,'void')
  booking('Q4',a,1170,1184,3700+300*k)
  booking('Q5',b,700,705,30000)
  booking('Q5',b,700,705,30000,5,at-50,'void')
  const cast=(actor,block,begin,release,fee,...r)=>add(1,{actor,block,begin,release,fee},...r)
  cast('Ada','I',570,735,600)
  cast('Ada','II',940,1320,200)
  cast('Bea','I',595,645,500+k*50)
  cast('Bea','II',750,1005,800)
  cast('Cal','I',675,830,700)
  cast('Cal','II',1050,1200,420)
  cast('Dan','I',775,915,920)
  cast('Dan','I',780,914,430,3,at-37)
  cast('Eve','I',870,1005,610)
  cast('Eve','II',1125,1320,320)
  cast('Eve','II',1125,1320,320,2,k%2?at:at+1,'void')
  cast('Fox','I',950,1095,720)
  cast('Gus','I',1035,1185,900)
  cast('Hal','I',1125,1275,900)
  cast('Ian','I',1125,1275,900)
  cast('Joy','I',586,1280,1250)
  cast('Joy','I',586,1280,0,2,at+1)
  cast('Mia','I',715,805,350+110*k)
  const boat=(src,dst,trip,depart,duration,fare,...r)=>add(2,{src,dst,trip,depart,duration,fare},...r)
  boat('Yard',a,'1',at,600-at,530)
  boat('Yard',a,'2',at-1,20,0)
  boat('Yard',b,'1',at+10,80,110)
  boat(a,b,'1',645,45,450)
  boat(a,b,'2',660,45,k===1?450:320)
  boat(a,c,'1',650,40,480)
  boat(b,c,'1',735,35,290)
  boat(c,b,'1',740,40,300)
  boat(b,c,'2',825,45,420)
  boat(b,c,'2',825,60,470,2,at-38,k===3?'void':'live')
  boat(c,a,'1',915,45,260)
  boat(c,a,'2',930,30,510)
  boat(a,c,'2',1005,45,310)
  boat(c,b,'2',1005,40,220)
  boat(c,b,'3',1095,45,360)
  boat(c,b,'3',1095,45,360,2,k===5?at:at+3,'void')
  boat(b,a,'1',1185,45,320)
  boat(b,a,'2',1200,45,320)
  boat(b,a,'3',1140,30,500)
  boat(a,b,'3',1050,70,140)
  boat(b,a,'4',825,45,150)
  boat(b,c,'3',930,35,190)
  boat(a,c,'3',930,45,230)
  boat(a,b,'4',1005,45,500)
  for(const group of rows) for(let i=group.length-1;i>0;i--){
    const ix=((17+k)*i+53+k*7)%(i+1)
    ;[group[ix],group[i]]=[group[i],group[ix]]
  }
  return {input:{at},rows,answer:optimize(rows,at)}
}
function optimize(rows,at) {
  const [plays,actors,ships]=rows.map((group,i)=>{
    const latest=new Map()
    for(const r of group) if(r.filed<=at){
      const key=journals[i].keys[1].slice(0,-1).map(f=>r[f]).join(':')
      if((latest.get(key)?.rev??0)<r.rev)latest.set(key,r)
    }
    return Array.from(latest.values()).filter(r=>r.state==='live')
  })
  const cache=new Map()
  function visit(place,time,used,last=''){
    const key=[place,time,last,...used.slice().sort()].join(':')
    if(cache.has(key))return cache.get(key)
    let best={sum:0,decisions:[],order:''}
    for(const p of plays)if(p.hi>=time&&p.booking!==last){
      // All offered windows are shorter than two shows, so only the previous booking can overlap.
      const inbound=place===p.venue?[{depart:time,duration:0,event:null,fare:0}]:
        ships.filter(s=>s.src===place&&s.dst===p.venue&&s.depart>=time)
      for(const s of inbound)for(const r of actors){
        if(used.includes(r.actor))continue
        // Earliest curtain dominates later ones with identical evidence.
        const start=15*Math.ceil(Math.max(s.depart+s.duration,p.lo,r.begin)/15)
        if(start>p.hi||start+45>r.release)continue
        const net=p.gross-s.fare-r.fee, tags=[p.event,r.event,s.event]
        const rest=visit(p.venue,start+45,[...used,r.actor],p.booking)
        const sum=net+rest.sum
        const order=[String(start).padStart(4,'0'),p.booking,r.actor,...tags].join(' ')+' '+rest.order
        if(sum>best.sum||sum===best.sum&&(rest.decisions.length+1>best.decisions.length||
          rest.decisions.length+1===best.decisions.length&&order<best.order))
          best={sum,decisions:[[start,p.booking,r.actor,net,tags],...rest.decisions],order}
      }
    }
    cache.set(key,best)
    return best
  }
  return {decisions:visit('Yard',at,[]).decisions}
}
export const cases=Array.from({length:6},(_,k)=>dossier(k))
export function collision(j,n){
  const r=cases[0].rows[j][0]
  return n?{...r,event:'EXTRA'}:{...r,rev:99}
}
