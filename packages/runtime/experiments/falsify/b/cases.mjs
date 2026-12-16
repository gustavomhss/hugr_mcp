const grow = (event,org,ref,rev,pub,zone,due,qty,rate,extra) => ({event,org,ref,rev,pub,zone,due,qty,rate,extra})
const fly = (event,leg,rev,pub,zone,when,cap,size,haze,link) => ({event,leg,rev,pub,zone,when,cap,size,haze,link})
const fund = (event,org,link,slip,rev,pub,opens,until,gross,cut) => ({event,org,link,slip,rev,pub,opens,until,gross,cut})
const publication = 'Unique publication identifier'
const revision = 'Replacement revision number, higher takes precedence'
const released = 'Minute this revision became known on the absolute clock'
const member = 'Cooperative code'
const region = 'Agricultural district code'
const pool = 'Downlink pool code'
export const journals = [
  {
    title:'Grower imagery requests',
    tags:['crop','imagery','growers','strips','completion'],
    meaning:'Grower requests for crop imagery by cooperative and local number. Published revisions restate outstanding strips, deadline minute and point terms on the planning clock.',
    near:'Grower requests for crop imagery by cooperative and local number. Published revisions restate original ordered strips, deadline minute and point terms on the planning clock.',
    fields:{event:'id',org:'id',ref:'id',rev:[1,999],pub:'int',zone:'id',due:'int',qty:[0,50],rate:[1,500],extra:[0,500]},
    descriptions:{event:publication,org:member,ref:'Local request code within this cooperative',rev:revision,pub:released,zone:region,due:'Latest acceptable acquisition minute',qty:'Strips outstanding following this revision',rate:'Points per strip before cloud adjustment',extra:'Completion bonus in points'},
    keys:[['event'],['org','ref','rev']],
    valid:[grow('A5','North','01',1,8,'Corn',85,3,12,9),grow('A6','North','01',2,10,'Corn',90,1,13,0),grow('A9','Lake','02',1,13,'Tea',70,2,12,5)]
  },
  {
    title:'Satellite acquisition forecast',
    tags:['imagery','acquisition','passes','forecast','cloud','strips'],
    meaning:'Forecast opportunities by global pass. Publications replace district coverage, acquisition minute, strip capacity, cloud percent and downlink MiB per strip.',
    near:'Forecast opportunities by global pass. Publications replace district coverage, acquisition minute, strip capacity, cloud percent and downlink MiB for the entire pass.',
    fields:{event:'id',leg:'id',rev:[1,999],pub:'int',zone:'id',when:'int',cap:[0,50],size:[1,500],haze:[0,100],link:'id'},
    descriptions:{event:publication,leg:'Global pass code',rev:revision,pub:released,zone:region,when:'Scheduled acquisition minute on the absolute clock',cap:'Maximum whole strips available',size:'Downlink consumption in MiB for one strip',haze:'Forecast cloud coverage percentage',link:pool},
    keys:[['event'],['leg','rev']],
    valid:[fly('F2','C4',1,7,'Tea',60,4,2,32,'Blue'),fly('F7','C4',2,10,'Tea',58,0,2,41,'Blue'),fly('F8','B1',1,11,'Corn',81,2,3,12,'Gold')]
  },
  {
    title:'Downlink entitlement vouchers',
    tags:['downlink','credit','vouchers','cooperatives','cancellations'],
    meaning:'Voucher revisions by cooperative and downlink pool. At publication, grant and cumulative cancellation in MiB replace prior totals. Validity uses absolute minutes.',
    near:'Voucher revisions by cooperative and downlink pool. At publication, grant replaces prior total but cancellation is incremental in MiB. Validity uses absolute minutes.',
    fields:{event:'id',org:'id',link:'id',slip:'id',rev:[1,999],pub:'int',opens:'int',until:'int',gross:[1,5000],cut:[0,5000]},
    descriptions:{event:publication,org:member,link:pool,slip:'Voucher code local to a cooperative and downlink pool',rev:revision,pub:released,opens:'First minute of validity',until:'First minute after expiry',gross:'Granted MiB before cancellations',cut:'Total MiB cancelled to date on this voucher'},
    keys:[['event'],['org','link','slip','rev']],
    valid:[fund('U1','Lake','Blue','D4',1,5,20,80,40,4),fund('U3','Lake','Blue','D4',2,9,20,80,40,11),fund('U9','North','Gold','D4',1,7,18,95,35,0)]
  }
]
const cmp = (a,b) => a < b ? -1 : a > b ? 1 : 0
function solve(at,rows) {
  const [orders,passes,credits] = rows.map((log,i)=>{
    const accepted = new Map()
    const scope = journals[i].keys[1].slice(0,-1)
    for (const r of log) {
      const k = JSON.stringify(scope.map(c=>r[c]))
      if (r.pub<=at && (!accepted.has(k)||accepted.get(k).rev<r.rev)) accepted.set(k,r)
    }
    return [...accepted.values()]
  })
  const active = orders.filter(o=>o.qty).sort((a,b)=>cmp(a.org,b.org)||cmp(a.ref,b.ref))
  const pots = new Map()
  for(const v of credits.sort((a,b)=>cmp(a.slip,b.slip))){
    if (v.opens>at || v.until<=at) continue
    const k = JSON.stringify([v.org,v.link])
    if (!pots.has(k)) pots.set(k,{free:0,proof:[]})
    const pot = pots.get(k)
    pot.free += v.gross-v.cut
    pot.proof.push(v.event)
  }
  const options = active.map(o=>{
    const choices=[]
    for (const p of passes) {
      const pot = pots.get(JSON.stringify([o.org,p.link]))
      if (!pot || o.zone!==p.zone || p.when<=at || p.when>o.due) continue
      for(let n=1;n<=Math.min(p.cap,o.qty);n++){
        const score=Math.floor(n*o.rate*(100-p.haze)/100)+(n===o.qty?o.extra:0)
        choices.push({pot,line:[o.org,o.ref,p.leg,n,score,n*p.size,[o.event,p.event,...pot.proof]]})
      }
    }
    choices.sort(({line:a},{line:b})=>cmp(a[2],b[2])||b[3]-a[3])
    return [...choices,{line:[o.org,o.ref,'',0,0,0,[o.event]]}]
  })
  const taken = new Set(), plan=[]
  let best = null
  // Depth-first traversal visits plans in the final preference order.
  function visit(i,points,filled,mib){
    if(i===active.length){
      if(!best || points>best.points || (points===best.points && (filled>best.filled || (filled===best.filled && mib<best.mib))))
        best={points,filled,mib,decisions:plan.slice()}
      return
    }
    for (const {pot,line} of options[i]) {
      const [, ,name,n,earned,cost]=line
      if(pot){
        if (taken.has(name)||cost>pot.free) continue
        taken.add(name)
        pot.free-=cost
      }
      plan.push(line)
      visit(i+1,points+earned,filled+Number(n===active[i].qty),mib+cost)
      plan.pop()
      if(pot){ taken.delete(name); pot.free+=cost }
    }
  }
  visit(0,0,0,0)
  return {decisions:best.decisions}
}
function dossier(at,orders,passes,credits) {
  const rows=[orders.map(a=>grow(...a)),passes.map(a=>fly(...a)),credits.map(a=>fund(...a))]
  return {input:{at},rows,answer:solve(at,rows)}
}
export const cases=[
  dossier(100,[
    ['j4','Vale','B',1,88,'Orchard',122,4,8,2],
    ['j2','Acre','2',2,100,'Rice',110,3,12,10],
    ['j6','Acre','4',1,94,'Rice',150,2,16,6],
    ['j5','Vale','10',1,88,'Rice',112,4,9,14],
    ['j0','Acre','2',1,89,'Rice',112,6,9,25],
    ['j3','Acre','10',1,75,'Rice',106,2,13,10],
    ['j9','Vale','B',2,101,'Orchard',122,0,8,2],
    ['j7','Vale','2',1,95,'Orchard',118,3,10,12]
  ],[
    ['p1','S1',1,89,'Rice',105,3,3,12,'L'],
    ['p4','S4',1,93,'Orchard',118,3,2,13,'L'],
    ['p3','S3',1,88,'Rice',112,4,2,5,'M'],
    ['p8','S1',2,101,'Rice',105,0,3,12,'L'],
    ['p2','S2',1,89,'Rice',110,3,2,26,'L'],
    ['p5','S5',1,96,'Orchard',121,4,2,1,'L'],
    ['p6','S6',1,93,'Rice',100,5,1,0,'L']
  ],[
    ['v2','Acre','L','z',2,95,75,120,10,3],
    ['v4','Vale','L','z',1,90,95,150,12,2],
    ['v5','Vale','M','z',1,95,99,120,8,0],
    ['v0','Acre','L','z',1,99,75,120,20,1],
    ['v7','Acre','M','z',1,88,90,200,5,1],
    ['v1','Acre','L','a',1,88,100,101,4,0],
    ['v3','Acre','L','b',1,100,100,110,2,2]
  ]),
  dossier(50,[
    ['q8','Sun','B',2,49,'Hill',65,0,60,2],
    ['q7','Sun','B',1,40,'Hill',65,4,60,2],
    ['q6','Sun','A',3,43,'Hill',65,3,10,6],
    ['q5','Sun','A',2,49,'Hill',55,1,10,16],
    ['q2','Sun','C',1,48,'Banks',63,3,13,7],
    ['q3','Sun','D',1,35,'Hill',50,1,100,5],
    ['q4','Sun','E',1,39,'Hill',66,4,9,3],
    ['q1','Sun','F',1,34,'Banks',70,2,12,8],
    ['q9','Sun','G',1,51,'Banks',66,2,30,7]
  ],[
    ['f1','A1',1,35,'Hill',53,6,1,2,'N'],
    ['f2','A1',2,50,'Hill',53,0,1,2,'N'],
    ['f3','A2',1,40,'Hill',65,3,2,11,'N'],
    ['f4','A3',1,45,'Hill',66,4,1,33,'P'],
    ['f5','B1',1,40,'Banks',64,3,1,0,'N'],
    ['f6','B1',2,49,'Banks',63,3,2,15,'N'],
    ['f7','B2',1,42,'Banks',70,3,1,14,'P'],
    ['f8','B3',1,42,'Banks',61,2,3,10,'N']
  ],[
    ['b1','Sun','N','4',1,36,40,70,18,2],
    ['b2','Sun','N','4',2,41,40,70,18,8],
    ['b3','Sun','P','4',1,36,40,70,6,1],
    ['b4','Sun','P','1',1,36,40,80,9,0],
    ['b5','Sun','P','1',2,50,51,80,9,0],
    ['b6','Sun','N','1',1,36,40,50,15,1]
  ]),
  dossier(225,[
    ['d1','Fen','r2',1,201,'F',260,4,7,0],
    ['d2','Fen','r10',1,199,'F',248,4,7,0],
    ['d3','Fen','Z',1,198,'W',255,1,14,0],
    ['d4','Fen','a',1,209,'W',255,1,14,0],
    ['d5','Fen','9',1,200,'E',259,3,5,6],
    ['d6','Fen','8',1,200,'E',259,3,5,6]
  ],[
    ['s1','R2',1,200,'F',241,3,2,0,'Q'],
    ['s2','R10',1,211,'F',245,3,2,0,'Q'],
    ['s3','C',1,222,'W',240,1,3,0,'T'],
    ['s4','D',1,215,'W',245,1,2,0,'T'],
    ['s5','H',1,200,'E',240,3,1,40,'Y'],
    ['s6','G',1,199,'E',241,3,1,40,'Y']
  ],[
    ['u1','Fen','Q','t',1,200,219,242,13,5],
    ['u2','Fen','T','t',1,211,225,260,3,0],
    ['u3','Fen','Y','t',1,210,215,235,4,0],
    ['u4','Fen','Y','t',2,227,215,235,4,3]
  ]),
  dossier(0,[
    ['o4','Elm','A',1,-12,'N',11,4,10,0],
    ['o3','Elm','B',1,-5,'N',12,2,10,0],
    ['o2','Elm','C',1,-4,'S',16,2,10,0],
    ['o1','Bay','A',1,-11,'N',13,1,24,0],
    ['o5','Bay','B',1,-2,'S',16,2,9,6],
    ['o6','Bay','C',1,-3,'E',12,2,10,5],
    ['o8','Bay','D',1,-4,'E',21,1,10,0]
  ],[
    ['w1','U',1,-8,'N',11,4,1,0,'I'],
    ['w2','V',1,-3,'S',16,2,1,0,'I'],
    ['w3','W',1,-1,'N',13,1,2,0,'I'],
    ['w4','X',1,-6,'S',14,2,1,0,'J'],
    ['w5','Y',1,-2,'E',12,2,1,100,'K'],
    ['w6','Z',1,0,'E',21,1,1,100,'K']
  ],[
    ['x1','Elm','I','2',1,-2,-5,1,7,3],
    ['x2','Bay','I','2',1,-4,-5,1,2,0],
    ['x3','Bay','J','2',1,-4,-5,1,3,1],
    ['x4','Bay','K','2',1,-4,-5,1,3,0]
  ]),
  dossier(360,[
    ['r1','Peak','5',1,340,'Tea',379,5,10,15],
    ['r2','Peak','6',1,340,'Tea',388,4,11,9],
    ['r3','Peak','7',1,341,'Rye',400,5,13,5],
    ['r4','Peak','9',1,345,'Tea',382,3,16,5],
    ['r5','Moss','6',1,353,'Tea',382,4,13,6],
    ['r6','Moss','7',1,350,'Rye',394,3,15,10],
    ['r7','Moss','7',2,358,'Rye',395,2,15,10],
    ['r8','Moss','9',1,348,'Tea',399,3,12,14]
  ],[
    ['a1','T6',1,330,'Tea',376,5,2,27,'A'],
    ['a2','T7',1,342,'Tea',379,5,3,9,'B'],
    ['a3','T8',1,335,'Tea',382,4,2,7,'A'],
    ['a4','T9',1,342,'Tea',388,4,1,8,'B'],
    ['a5','T9',2,355,'Tea',388,3,1,31,'B'],
    ['a6','R6',1,330,'Rye',395,5,2,5,'A'],
    ['a7','R7',1,330,'Rye',399,4,2,11,'B'],
    ['a8','R8',1,330,'Rye',390,2,1,35,'B']
  ],[
    ['c1','Peak','A','11',1,345,350,390,12,1],
    ['c2','Peak','B','11',1,350,352,365,19,6],
    ['c3','Moss','A','11',1,340,345,399,10,1],
    ['c4','Moss','B','11',1,340,345,399,8,2],
    ['c5','Moss','B','2',1,352,353,395,7,0],
    ['c6','Moss','B','11',2,355,345,399,8,7]
  ]),
  dossier(88,[
    ['h3','Delta','P',1,75,'Ridge',95,4,8,4],
    ['h5','Dune','P',1,69,'Ridge',94,3,11,4],
    ['h4','Dune','Q',1,69,'Marsh',102,2,12,9],
    ['h6','Dune','Q',2,88,'Ridge',93,2,11,7],
    ['h7','Delta','Q',1,75,'Marsh',102,4,7,12],
    ['h8','Delta','R',1,84,'Ridge',97,2,15,0],
    ['h9','Dune','R',1,85,'Marsh',105,3,9,11]
  ],[
    ['k1','P1',1,83,'Marsh',93,3,1,0,'A'],
    ['k2','P1',2,81,'Ridge',93,2,1,1,'A'],
    ['k3','P2',1,82,'Ridge',94,3,2,1,'A'],
    ['k4','P3',1,84,'Ridge',95,4,1,18,'B'],
    ['k5','P4',1,88,'Marsh',102,4,2,2,'A'],
    ['k6','P5',1,88,'Marsh',105,3,1,0,'B'],
    ['k7','P6',1,86,'Ridge',97,2,1,25,'A']
  ],[
    ['y1','Delta','A','T',1,60,83,100,7,2],
    ['y2','Delta','A','T',2,85,83,100,7,3],
    ['y3','Delta','B','T',1,75,81,120,4,0],
    ['y4','Dune','A','T',1,80,83,100,8,1],
    ['y5','Dune','B','T',1,80,81,100,5,0],
    ['y6','Dune','B','T',2,87,81,88,5,0],
    ['y7','Delta','A','B',1,80,83,100,5,1]
  ])
]
export function collision(j,n) {
  const r=cases[0].rows[j][0]
  return n===0 ? {...r,rev:99} : {...r,event:'fresh'}
}
