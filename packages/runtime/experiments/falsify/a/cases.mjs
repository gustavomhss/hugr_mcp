const rev = {version:[1,999],published:[0,1439]}
const notes = {version:'Replacement sequence number, increasing within the notice series',published:'Minute the notice became visible after midnight'}
const exam = (event,paper,version,published,campus,cohort,earliest,latest,duration,weight) =>
  ({event,paper,version,published,campus,cohort,earliest,latest,duration,weight})
const batch = (event,paper,lot,version,published,gross,withdrawn,bonus,kit) =>
  ({event,paper,lot,version,published,gross,withdrawn,bonus,kit})
const offer = (event,campus,hall,start,version,published,close,seats,devices) =>
  ({event,campus,hall,start,version,published,close,seats,devices})

export const journals=[
  {
    title:'Registrar sitting mandates',
    tags:['examinations','cohorts','priority'],
    meaning:'Authorized exam windows for one day, inclusive limits on commencement. Replacement notices published in minutes from midnight. Zero priority revokes authority.',
    near:'Requested exam windows for one day, inclusive limits on commencement. Replacement notices published in minutes from midnight. Zero priority revokes the request.',
    fields:{event:'id',paper:'id',...rev,campus:'id',cohort:'id',earliest:[0,1439],latest:[0,1439],duration:[1,360],weight:[0,99]},
    descriptions:{event:'Unique registrar notice identifier',paper:'University examination code',...notes,campus:'Required teaching site code',cohort:'University conflict group code',earliest:'First allowed commencement minute',latest:'Last allowed commencement minute',duration:'Standard writing time in minutes',weight:'Priority points per attending candidate, zero for withdrawal'},
    keys:[['event'],['paper','version']],
    valid:[exam('X1','BIO',2,380,'W','BIO1',480,510,60,4),exam('X2','ART',3,390,'S','ART2',520,540,70,6),exam('X3','BIO',1,200,'W','A',580,620,45,3)]
  },
  {
    title:'Candidate accommodation rolls',
    tags:['registration','withdrawals','reader','extra time'],
    meaning:'Disjoint exam batches, gross registrations and cumulative cancellations, approved extensions in percent. Replacement snapshots published in minutes from midnight.',
    near:'Disjoint exam batches, gross registrations and cumulative cancellations, requested extensions in percent. Replacement snapshots published in minutes from midnight.',
    fields:{event:'id',paper:'id',lot:'id',...rev,gross:[1,999],withdrawn:[0,999],bonus:[0,100],kit:['ordinary','reader']},
    descriptions:{event:'Unique registration notice identifier',paper:'University examination code',lot:'Candidate batch code local to this examination',...notes,gross:'Total candidates before cancellations',withdrawn:'Number of candidates cancelled to date',bonus:'Extra writing time as a percentage of standard minutes',kit:'Station requirement shared by all members of this batch'},
    keys:[['event'],['paper','lot','version']],
    valid:[batch('Y1','BIO','A',1,160,12,4,20,'reader'),batch('Y2','BIO','A',2,210,14,5,25,'reader'),batch('Y3','ART','B',1,300,22,0,0,'ordinary')]
  },
  {
    title:'Facilities exam offers',
    tags:['rooms','capacity','reader','availability'],
    meaning:'Bookable exam commencement slots by site and room, usable seats including working readers. Replacement offers published in minutes from midnight. Zero capacity retracts.',
    near:'Bookable exam commencement slots by site and room, usable seats excluding working readers. Replacement offers published in minutes from midnight. Zero capacity retracts.',
    fields:{event:'id',campus:'id',hall:'id',start:[0,1439],...rev,close:[1,1440],seats:[0,999],devices:[0,999]},
    descriptions:{event:'Unique facilities notice identifier',campus:'Teaching site code',hall:'Room label within site',start:'Offered commencement minute',...notes,close:'Final permitted exam finish minute',seats:'Usable seating capacity, zero for retraction',devices:'Count of functioning reader stations'},
    keys:[['event'],['campus','hall','start','version']],
    valid:[offer('Z1','W','R5',480,1,330,570,24,4),offer('Z2','S','T6',530,3,370,660,30,8),offer('Z3','W','R5',480,2,395,580,0,0)]
  }
]

function visible(rows,at,identity){
  const current=new Map()
  for(const r of rows){
    const k=JSON.stringify(identity(r))
    if(r.published<=at && (!current.has(k)||current.get(k).version<r.version)) current.set(k,r)
  }
  return [...current.values()]
}
function cmp(x,y){return x<y?-1:x>y?1:0}
function solve([orders,rolls,slots],at){
  const papers=visible(orders,at,r=>r.paper).filter(r=>r.weight).sort((a,b)=>cmp(a.paper,b.paper))
  const groups=visible(rolls,at,r=>[r.paper,r.lot]).filter(r=>r.gross>r.withdrawn).sort((a,b)=>cmp(a.lot,b.lot))
  const rooms=visible(slots,at,r=>[r.campus,r.hall,r.start])
  const options=papers.map(p=>{
    const g=groups.filter(b=>b.paper===p.paper)
    if(!g.length) return []
    const count=bs=>bs.reduce((s,b)=>s+b.gross-b.withdrawn,0)
    const candidates=count(g),readers=count(g.filter(b=>b.kit==='reader'))
    const minutes=p.duration+Math.ceil(p.duration*Math.max(...g.map(b=>b.bonus))/100)
    return rooms.filter(r=>r.campus===p.campus && r.start>=at && r.start>=p.earliest && r.start<=p.latest &&
      r.seats>=candidates && r.devices>=readers && r.close>=r.start+minutes).map(r=>({
        paper:p.paper,campus:p.campus,room:r.hall,start:r.start,end:r.start+minutes,candidates,readers,
        points:candidates*p.weight,waste:(r.seats-candidates)*minutes,evidence:[p.event,...g.map(b=>b.event),r.event]
      }))
  })
  const cohorts=new Map(papers.map(p=>[p.paper,p.cohort]))
  function conflict(x,y){
    const gap=Math.max(x.start-y.end,y.start-x.end)
    return (gap<0 && cohorts.get(x.paper)===cohorts.get(y.paper)) ||
      (gap<10 && x.room===y.room && x.campus===y.campus)
  }
  let best,answer
  const chosen=[]
  function visit(i,points,waste){
    if(i===papers.length){
      const key=[-points,-chosen.length,waste,...chosen.flatMap(x=>[x.paper,x.start,x.room])]
      const d=best && key.findIndex((v,j)=>v!==best[j])
      if(!best || (d>=0 && key[d]<best[d])) {best=key;answer=chosen.slice()}
      return
    }
    visit(i+1,points,waste)
    for(const x of options[i]) if(!chosen.some(y=>conflict(x,y))){
      chosen.push(x)
      visit(i+1,points+x.points,waste+x.waste)
      chosen.pop()
    }
  }
  visit(0,0,0)
  return {decisions:answer}
}
function dossier(i){
  const at=[480,490,455,500,510,540][i], t=at+[0,10,25,0,15,30][i]
  const ids=['AR','BU','CE','DA','ES','FI','GE','HU','IX'].map((code,k)=>code+(10+i*7+k))
  let n=0
  const id=()=>String.fromCharCode(75+i)+(101+n++*13)
  const e=(k,site,c,lo,hi,d,w,v=1,time=-30)=>exam(id(),ids[k],v,at+time,site,c,t+lo,t+hi,d,w)
  const b=(k,l,g,w,x=0,r=false,v=1,time=-25)=>batch(id(),ids[k],l,v,at+time,g,w,x,r?'reader':'ordinary')
  const o=(site,h,s,len,seats,dev,v=1,time=-20)=>offer(id(),site,h,t+s,v,at+time,t+s+len,seats,dev)
  const orders=[
    e(4,'N','X',-5,140,60,[6,5,7,2,4,8][i]),
    e(0,'N','X',0,70,53,5,3,0),
    e(1,'N','Y',0,140,60,4),
    e(3,'N','Z',70,140,60,[3,8,4,6,5,2][i]),
    e(6,'S','X',0,i===2?0:70,60,7),
    e(5,'N','Y',0,70,60,[4,4,4,7,4,4][i]),
    e(0,'S','Z',0,0,90,9,2,0),
    e(8,'N','Z',0,140,45,9),
    e(7,'S','U',0,140,60,5),
    e(2,'N','Z',0,140,48,[4,3,5,4,8,6][i]),
    e(8,'N','Z',0,140,45,0,2,i===5?1:-1),
    e(1,'S','U',70,140,60,0,2,i===3?0:3)
  ]
  const rolls=[
    b(0,'Q',6,3,25,true,2,0),b(1,'A',20,2),b(6,'Q',16,0),
    b(4,'A',18,2),b(0,'B',15,2),b(2,'B',10,i===2?7:6,25,true),
    b(5,'A',21,i===4?21:3),b(0,'Q',7,0,75,true,1,-1),
    b(7,'A',12,1,0,true),b(2,'A',12,0),b(3,'A',16,0),
    b(8,'B',14,2),b(4,'C',9,9,100,true,2,-10),b(4,'C',9,1,50,true,1,-5),
    b(0,'B',15,15,0,false,2,1)
  ]
  const slots=[
    o('N','R2',70,60,18,4),o('S','R1',0,65,18,12),
    o('N','R1',0,i===2?66:67,18,3,2,0),o('N','R1',70,67,18,4),
    o('N','R2',0,70,18,i===2?4:2),o('N','R2',140,60,18,4),
    o('S','R1',70,60,16,11),o('N','R1',140,60,i===4?16:18,4),
    o('N','R1',77,67,16,3),o('N','R1',0,90,0,0,1,-5),
    o('N','R2',70,60,0,0,2,i%2?0:1),o('S','R1',140,60,18,12),
    o('N','R3',-1,90,16,7),o('N','R2',0,90,0,0,2,1)
  ]
  const rows=[orders,rolls,slots]
  return {input:{at},rows,answer:solve(rows,at)}
}
export const cases=Array.from({length:6},(_,i)=>dossier(i))
export function collision(j,n){
  const r=cases[0].rows[j][0]
  return n===0 ? {...r,version:999} : {...r,event:'EXTRA'+j}
}
