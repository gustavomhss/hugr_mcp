export const id='harbor/settle@1';
export const roles=['meters','offers'];
export const keys=[
  [['event'],['grid','port','start','posted'],['audit']],
  [['event'],['grid','port','plan','posted'],['audit']]
];
export const profiles=[
  [['quay-log-v3','pier-log-v3'],['auction-book-2','auction-book-4']],
  [['relay-node-v8','grid-node-v8'],['tender-view-1','tender-view-5']]
];
export function encode(edition,roleIndex,r,invalid=false){
  const {event,audit,grid,port,start,posted,state,amount,unit,plan,from,to,rate,basis,cap}=r;
  if(edition===0 && roleIndex===0) return {
    refs:[event,audit],point:{grid,port},minutes:[start,posted],
    flag:({actual:'A',estimate:'E',void:'V'})[state],
    energy:amount+(invalid?'.0 ':' ')+unit
  };
  if(edition===0) return [event,audit,[port,grid,plan],posted,
    invalid?1:state==='live',[from,to],{micros:rate,per:basis,limit:cap}];
  if(roleIndex===0) return {
    key:event,receipt:{at:posted,id:audit},link:[port,grid],quarter:start/15,
    quality:invalid?'2':({actual:2,estimate:1,void:0})[state],
    reading:[unit==='Wh'?1:0,amount]
  };
  return {ref:audit,rev:event,net:grid,tap:port,name:plan,received:posted,
    status:state==='live'?'OPEN':'CLOSED',begin:from,duration:to-from,
    price:[basis==='kWh'?'kilo':'mega',invalid?rate:String(rate)],budget:cap};
}

const m=(event,[grid,port],start,posted,amount,unit='mWh',state='actual')=>
  ({event,audit:'r-'+event,grid,port,start,posted,state,amount,unit});
const o=(event,[grid,port],plan,posted,from,to,rate,cap,basis='kWh',state='live')=>
  ({event,audit:'q-'+event,grid,port,plan,posted,state,from,to,rate,basis,cap});
const s=([grid,port],start)=>({grid,port,start});
const d=(result,meter,offers=[],winner=null,micros=0)=>({result,meter,offers,winner,micros});
const c=(cutoff,slots,meters,offers,decisions)=>({input:{cutoff,slots},sources:{meters,offers},answer:{decisions}});
const A=['N|7','J'],B=['N','7|J'],C=['R','01'],D=['R','1'],E=['x:y','z'],F=['x','y:z'];
export const cases=[
  c(100,[s(A,30),s(B,15),s(A,15),s(A,45),s(B,30)],[
    m('m7',A,30,77,6,'Wh'),m('m3',B,15,90,3000),m('m1',A,15,90,4,'Wh'),
    m('m2',A,15,72,2,'Wh'),m('m5',A,45,91,1001),m('m8',B,30,77,1000),
    m('m9',A,15,101,4,'Wh','void'),m('m0',A,0,25,4000)
  ],[
    o('b4',B,'main',55,15,45,900000,3000,'MWh'),
    o('b3',A,'base',40,0,60,800,7000),o('b2',A,'main',55,0,60,1500,5000),
    o('b1',A,'main',24,0,60,1700,20000),o('b5',B,'main',101,0,60,1000,8000)
  ],[
    d('sold','m7',['b2','b3'],'b3',5),d('sold','m3',['b4'],'b4',3),
    d('sold','m1',['b2','b3'],'b2',6),d('limited','m5',['b2','b3']),d('limited','m8',['b4'])
  ]),
  c(180,[s(C,75),s(C,30),s(C,0),s(C,60),s(C,15),s(C,45)],[
    m('n1',C,0,180,45,'Wh','void'),m('n2',C,0,179,45,'Wh'),
    m('n3',C,15,181,4),m('n4',C,30,90,0,'mWh','estimate'),
    m('n5',C,30,80,5000),m('n6',C,45,115,0),m('n7',C,60,180,5,'Wh'),
    m('n8',C,75,142,5,'Wh'),m('n9',D,15,100,1)
  ],[
    o('u2',C,'flex',180,0,30,2000,80000,'kWh','withdrawn'),
    o('u1',C,'flex',140,0,90,2000,80000),o('u3',C,'fixed',100,0,90,700,5000),
    o('u4',C,'pool',110,0,90,600,5000),o('u5',C,'fixed',181,0,90,9000,10000)
  ],[
    d('sold','n8',['u3','u4'],'u4',3),d('estimate','n4'),d('void','n1'),
    d('sold','n7',['u3','u4'],'u3',4),d('missing',null),d('empty','n6')
  ]),
  c(240,[s(D,105),s(D,75),s(D,90),s(D,135),s(D,120)],[
    m('p5',D,135,180,1,'Wh'),m('p3',D,105,150,2000),m('p2',D,90,150,1000),
    m('p1',D,75,120,1000),m('p4',D,120,180,1,'Wh')
  ],[
    o('v5',D,'ramp',235,106,150,7000,1000),o('v1',D,'ramp',100,75,150,7000,9000),
    o('v2',D,'day',110,76,119,4000,5000),o('v3',D,'peak',110,90,120,4000000,1999,'MWh'),
    o('v4',D,'dusk',120,105,149,3000,3000)
  ],[
    d('sold','p3',['v3','v4'],'v4',6),d('uncovered','p1'),
    d('sold','p2',['v2','v3'],'v2',4),d('limited','p5',['v5']),d('sold','p4',['v5','v4'],'v5',7)
  ]),
  c(400,[s(E,60),s(F,60),s(E,75),s(F,75),s(E,90)],[
    m('k3',E,75,140,1,'Wh'),m('k1',E,60,120,9000000001),m('k2',F,60,120,10000000,'Wh'),
    m('k5',E,90,150,3,'Wh'),m('k4',F,75,140,1,'Wh')
  ],[
    o('h2',E,'cash',100,60,105,1500000001,9000000001,'MWh'),
    o('h1',E,'bill',100,60,75,1500000,10000000000),
    o('h3',F,'cash',100,60,90,10000000000,10000000000),
    o('h4',E,'offset',140,75,105,2500,4000),o('h5',F,'offset',140,75,90,500,1000)
  ],[
    d('sold','k1',['h2','h1'],'h2',13500000011),d('sold','k2',['h3'],'h3',100000000000000),
    d('sold','k3',['h2','h4'],'h4',2),d('sold','k4',['h3','h5'],'h5',0),
    d('sold','k5',['h2','h4'],'h4',8)
  ]),
  c(360,[s(C,240),s(C,180),s(C,210),s(C,225),s(C,195),s(C,255)],[
    m('t6',C,255,340,2),m('t1',C,180,220,1),m('t5',C,240,330,2000),
    m('t4',C,225,300,999),m('t2',C,195,260,2000),m('t3',C,210,280,4,'Wh')
  ],[
    o('z3',C,'reserve',180,180,270,0,2000),o('z1',C,'spot',80,180,270,5000,1000),
    o('z2',C,'standard',70,180,270,4000,3000),o('z4',C,'phantom',50,180,270,8000,0)
  ],[
    d('sold','t5',['z4','z1','z2','z3'],'z3',0),d('sold','t1',['z4','z1','z2','z3'],'z1',0),
    d('limited','t3',['z4','z1','z2','z3']),d('sold','t4',['z4','z1','z2','z3'],'z1',5),
    d('sold','t2',['z4','z1','z2','z3'],'z2',8),d('sold','t6',['z4','z1','z2','z3'],'z2',0)
  ]),
  c(600,[s(A,360),s(A,315),s(B,315),s(A,300),s(A,345),s(A,330)],[
    m('a5',A,345,400,1,'Wh'),m('a2',A,315,500,1000),m('a3',B,315,500,1000),
    m('a4',A,330,450,1000),m('a1',A,300,600,1000),m('a6',A,360,500,1000),
    m('a0',A,300,550,0,'Wh','void')
  ],[
    o('w2',A,'P2',100,300,375,2000,1000),o('w1',A,'P10',100,300,375,2000000,1000,'MWh'),
    o('w4',A,'z',100,300,345,2000,1000),o('w3',A,'p',100,300,375,2000,1000),
    o('w5',B,'P2',100,300,330,3000,1000),o('w6',A,'P',100,300,375,1500000,1000,'MWh')
  ],[
    d('sold','a6',['w1','w2','w3','w6'],'w6',2),d('sold','a2',['w4','w1','w2','w3','w6'],'w1',2),
    d('sold','a3',['w5'],'w5',3),d('sold','a1',['w4','w1','w2','w3','w6'],'w4',2),
    d('sold','a5',['w1','w2','w3','w6'],'w3',2),d('sold','a4',['w4','w1','w2','w3','w6'],'w2',2)
  ])
];

export function collision(roleIndex,keyIndex){
  const source=cases[0].sources[roles[roleIndex]][0];
  const row=roleIndex===0?m('extra',C,60,99,100):o('extra',C,'more',99,60,75,100,100);
  for(const field of keys[roleIndex][keyIndex])row[field]=source[field];
  return row;
}
