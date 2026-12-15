export const id='rail/rescue@1'
export const roles=['parties','trains']
export const profiles=[
  [['desk-manifest','desk-coupons'],['dispatch-spare','dispatch-stock']],
  [['relief-archive','relief-heads'],['ops-ledger','ops-patterns']]
]
export const keys=[
  [['event'],['agency','ref','rev'],['audit']],
  [['event'],['rail','run','rev'],['audit']]
]
const z=n=>String(n).padStart(2,'0')
const hm=n=>[Math.floor(n/60),n%60]
const clock=(n,sep)=>hm(n).map(z).join(sep)
export function encode(edition,roleIndex,r,invalid=false) {
  const {event,audit,rev,posted,state,from,to,agency,ref,rank,size,ready,by,budget,rail,run,depart,arrive,seats,cents}=r
  if(edition===0 && roleIndex===0) return {
    id:event,journal:audit,booking:[agency,ref,rev],logged:posted*60,flag:state==='WAIT'?'open':'withdrawn',
    priority:rank,travellers:size,route:from+'>'+to,window:[ready*60,by*60],
    limit:invalid?'10.5':Math.floor(budget/100)+'.'+z(budget%100)
  }
  if(edition===0) return {
    log:[event,rev,audit],line:rail,service:run,published:clock(posted,':'),enabled:state==='RUN',
    start:[from,clock(depart,':')],end:[to,clock(arrive,':')],vacancies:seats,mills:cents*10+(invalid?1:0)
  }
  if(roleIndex===0) return {
    node:event,stamp:{audit,at:clock(posted,''),version:rev},agent:agency,pnr:ref,class:rank,group:size,
    stop:invalid?false:Number(state==='VOID'),origin:[from,clock(ready,'')],destination:[to,clock(by,'')],funds:hmMoney(budget)
  }
  return {
    event,source:[rail,run],receipt:audit,edition:rev,seen:hm(posted),code:state==='RUN'?'S':'X',
    stations:[from,to],leaves:hm(depart),duration:(arrive-depart)*60,free:invalid?'12':String(seats).padStart(3,'0'),price:cents
  }
}
const hmMoney=n=>[Math.floor(n/100),n%100]
const ends=route=>({from:route[0].repeat(3),to:route[1].repeat(3)})
function p(event,route,rank,size,ready,by,budget,agency='DS',ref=event,rev=1,posted=0,state='WAIT'){
  return {event,agency,ref,rev,audit:'J-'+event,posted,state,...ends(route),rank,size,ready,by,budget}
}
function t(event,route,depart,arrive,seats,cents,rail='IC',run=event,rev=1,posted=0,state='RUN'){
  return {event,rail,run,rev,audit:'K-'+event,posted,state,...ends(route),depart,arrive,seats,cents}
}
function d(request,status,cost=0,...legs){return {request,status,legs,cost}}
function test(asOf,transfer,parties,trains,decisions){
  return {input:{asOf,transfer},sources:{parties,trains},answer:{decisions}}
}
export const cases=[
  test(540,10,[
    p('P2','AD',1,1,530,670,500,'DS','8|B',1,540),
    p('P5','AD',3,2,540,640,600),
    p('P1','AD',1,3,540,640,909,'DS|8','B',1,539),
    p('P0','AD',1,3,540,640,909,'DS|8','B',2,541,'VOID'),
    p('P4','BD',2,2,570,650,500),
    p('P3','AD',2,1,541,670,499,'DS','B'),
    p('P6','BC',3,1,570,599,101)
  ],[
    t('T4','AD',541,660,1,500,'IC','4|A'),
    t('T2','BC',570,590,4,101,'IC|4','A'),
    t('T1','AB',540,560,3,101),
    t('T6','AD',539,600,22,1),
    t('T5','BD',570,645,2,250,'IC','A'),
    t('T8','AD',550,641,8,200),
    t('T3','CD',600,640,3,101),
    t('T7','BD',569,610,5,10)
  ],[
    d('P1','BOOK',909,'T1','T2','T3'),d('P2','BOOK',200,'T8'),
    d('P3','BOOK',200,'T8'),d('P4','BOOK',500,'T5'),
    d('P5','NONE'),d('P6','BOOK',101,'T2')
  ]),
  test(600,8,[
    p('M4','AC',4,1,600,700,700,'R','03',4,600,'VOID'),
    p('M1','AC',1,3,580,700,1200,'R','3',3,570),
    p('M0','AC',1,3,580,700,1200,'R','3',2,599,'VOID'),
    p('M7','AC',1,3,580,700,1200,'R','03',3,580),
    p('M5','AC',3,2,600,700,800,'S','3',1,600),
    p('M8','AC',1,1,600,700,500,'S','3',3,601,'VOID'),
    p('M6','AC',1,1,600,700,500,'T','3',1,601),
    p('M2','BC',2,1,640,700,100),
    p('M3','AC',3,1,610,690,401)
  ],[
    t('U4','AC',610,661,1,401,'P','9',1,600),
    t('U7','AC',600,620,7,1,'R','9',3,560,'OFF'),
    t('U6','AC',600,620,7,1,'R','9',2,599),
    t('U8','AC',610,630,9,1,'P','09',1,601),
    t('U2','BC',640,680,3,100,'P','6',1,600),
    t('U3','AC',600,699,4,400,'G','9'),
    t('U1','AB',605,632,5,300,'R','6'),
    t('U5','AC',600,625,1,2,'P','9',2,601)
  ],[
    d('M1','BOOK',1200,'U1','U2'),d('M2','FULL',100,'U2'),d('M3','BOOK',401,'U4'),
    d('M5','BOOK',800,'U3'),d('M4','VOID')
  ]),
  test(420,5,[
    p('Q3','AX',2,1,420,510,900),
    p('Q2','AX',1,1,420,510,900),
    p('Q10','AX',1,1,420,510,900),
    p('Q1','AX',1,1,420,510,900),
    p('Q4','AX',3,1,420,510,900),
    p('Q5','AX',4,1,420,510,800)
  ],[
    t('B2','AX',460,510,1,800),
    t('A0','AX',425,510,5,900),
    t('A2','AB',421,440,1,201),
    t('B10','AX',470,510,1,800),
    t('J','BX',449,510,1,599),
    t('A10','AB',430,444,1,201),
    t('A1','AC',420,440,1,300),
    t('Z','CX',445,510,1,500),
    t('H','BX',450,510,1,599),
    t('S','AX',432,511,7,5)
  ],[
    d('Q1','BOOK',800,'B10'),d('Q10','BOOK',800,'B2'),d('Q2','BOOK',800,'A1','Z'),
    d('Q3','BOOK',800,'A10','H'),d('Q4','BOOK',800,'A2','J'),d('Q5','FULL',800,'B10')
  ]),
  test(0,1,[
    p('E4','AE',4,1,0,30,999999),
    p('E1','AD',1,2,0,5,0),
    p('E2','BC',2,1,2,3,0),
    p('E3','AD',3,1,0,5,0),
    p('E6','BE',6,1,1,8,999999),
    p('E5','CE',5,1,3,7,999999)
  ],[
    t('L4','DE',6,7,999,999999),
    t('L7','AC',0,4,3,0),
    t('L3','CD',4,5,3,0),
    t('L5','AE',0,6,3,0,'RB','1',1,1),
    t('L1','AB',0,1,2,0),
    t('L2','BC',2,3,4,0),
    t('L6','AD',0,6,0,0),
    t('L8','BD',2,6,8,0)
  ],[
    d('E1','BOOK',0,'L1','L2','L3'),d('E2','BOOK',0,'L2'),d('E3','FULL',0,'L1','L2','L3'),
    d('E4','NONE'),d('E5','BOOK',999999,'L3','L4'),d('E6','FULL',999999,'L2','L3','L4')
  ]),
  test(1250,30,[
    p('R8','FK',8,1,1250,1439,200),
    p('R1','FK',1,99,1200,1439,999999),
    p('R2','HK',2,2,1300,1439,202),
    p('R5','FK',5,1,1250,1439,10101),
    p('R3','FK',3,2,1251,1439,20202),
    p('R4','FH',4,1,1250,1300,10000)
  ],[
    t('N6','FK',1251,1439,4,10101),
    t('N1','FH',1250,1300,100,10000),
    t('N2','HK',1330,1438,100,101),
    t('N3','FK',1260,1437,999,10102),
    t('N4','HK',1329,1430,1,50),
    t('N5','FK',1249,1350,999,0),
    t('N7','FK',1300,1439,1,200)
  ],[
    d('R1','BOOK',999999,'N1','N2'),d('R2','FULL',100,'N4'),d('R3','BOOK',20202,'N6'),
    d('R4','BOOK',10000,'N1'),d('R5','BOOK',200,'N7'),d('R8','FULL',200,'N7')
  ]),
  test(700,12,[
    p('W1','AP',1,2,700,900,440,'X','1',2,700),
    p('W2','CP',1,1,700,900,130),
    p('W3','AB',2,1,700,900,100),
    p('W0','BP',1,2,700,900,440,'X','1',1,700),
    p('W5','AP',4,1,700,900,250),
    p('W4','AP',3,1,700,900,250),
    p('W6','AP',5,1,700,900,220)
  ],[
    t('D7','AP',720,812,0,1),
    t('D4','CP',764,800,2,130),
    t('D3','BC',737,752,3,40),
    t('D2','BP',737,799,1,200),
    t('D8','AP',700,790,1,200,'G','2',1,699),
    t('D1','AB',700,725,4,50),
    t('D9','AP',700,790,1,200,'G','2',2,700,'OFF'),
    t('D6','AP',700,835,1,200),
    t('D5','AC',701,753,12,1)
  ],[
    d('W1','BOOK',440,'D1','D3','D4'),d('W2','FULL',130,'D4'),d('W3','BOOK',50,'D1'),
    d('W4','BOOK',250,'D1','D2'),d('W5','BOOK',200,'D6'),d('W6','FULL',220,'D1','D3','D4')
  ])
]
export function collision(roleIndex,keyIndex){
  const base=cases[0].sources[roles[roleIndex]][0]
  const fresh=roleIndex===0?p('P90','AC',9,1,610,880,2,'DS','90',1,541):t('T90','AC',620,680,8,2,'IC','90',1,541)
  for (const f of keys[roleIndex][keyIndex]) fresh[f]=base[f]
  return fresh
}
