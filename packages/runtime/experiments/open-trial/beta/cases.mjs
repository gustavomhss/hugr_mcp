export const id = 'edge/offset@1';
export const roles = ['bursts','passes'];
export const profiles = [
  [['rill-41','rill-42'],['cedar-9','cedar-7']],
  [['strand-5','strand-3'],['delta-2','delta-8']]
];
export function encode(edition,roleIndex,r,invalid=false){
  const {eid,job,pass,version,posted,state,tenant,tier,end,millis,start,stop,credits} = r;
  const live = state === 'live';
  if (edition === 0 && roleIndex === 0)
    return {trace:eid,run:job+'#'+version,at:posted,op:live?'+':'-',account:'acct/'+tenant,
      class:tier==='GPU'?'accelerated':'standard',ended:end,duration:millis+(invalid?'s':'ms')};
  if (edition === 0 && roleIndex === 1)
    return {hash:eid,grant:{code:pass,rev:version},saved:posted,revoked:invalid?String(!live):!live,
      owner:Number(tenant),scope:{ALL:0,CPU:1,GPU:2}[tier],window:[start,stop],units:credits};
  if (edition === 1 && roleIndex === 0)
    return {node:eid,key:[job,version],postedAt:posted,active:live,ownerId:Number(tenant),
      meter:{engine:tier==='GPU'?'G':'C',finish:end,micros:millis*1000+(invalid?1:0)}};
  if (edition === 1 && roleIndex === 1)
    return {event_id:eid,pass_id:pass,revision:String(version),written:posted,status:live?'I':'X',
      bill_to:tenant,engine:invalid?'all':{ALL:'*',CPU:'c',GPU:'g'}[tier],
      from_sec:start,length_sec:stop-start,capacity:credits+'cr'};
  throw Error('Unknown layout');
}

const C='CPU', G='GPU', A='ALL', X='void';
const b=(eid,job,tenant,tier,end,millis,version=1,posted=1,state='live')=>
  ({eid,job,version,posted,state,tenant,tier,end,millis});
const p=(eid,pass,tenant,tier,start,stop,credits,version=1,posted=1,state='live')=>
  ({eid,pass,version,posted,state,tenant,tier,start,stop,credits});
const d=(job,status,cost,using,...evidence)=>({job,status,cost,using,evidence});
const dossier=(asOf,requests,bursts,passes,decisions)=>({input:{asOf,requests},sources:{bursts,passes},answer:{decisions}});
export const cases=[
  dossier(90,['RUN4','RUN2','RUN1','RUN3'],[
    b('B1','RUN4','0017',G,80,1001,2,89),
    b('B9','RUN4','0017',G,80,1000,1,90),
    b('B2','RUN2','0017',C,81,2001),
    b('B3','RUN1','0017',C,80,2000),
    b('B4','RUN3','0170',G,80,500),
    b('B7','SIDE','0017',C,79,2000),
  ],[
    p('P1','FLEX','0017',A,80,99,6,1,70),
    p('P5','SMALL','0017',G,70,91,3),
    p('P8','LARGE','0017',A,60,80,100),
    p('P4','CLOUD','0170',C,50,100,9),
  ],[
    d('RUN4','offset',4,'P1','B1','P5','P1'),
    d('RUN2','short',3,null,'B2','P1'),
    d('RUN1','offset',2,'P1','B3','P1'),
    d('RUN3','uncovered',2,null,'B4'),
  ]),
  dossier(50,['BETA','ALPHA','GAMMA','ETA','KAPPA','OMEGA'],[
    b('S1','ALPHA','0070',C,40,555),
    b('S2','BETA','0070',G,41,300,1,51),
    b('S3','ALPHA','0070',C,100,555,10,50,X),
    b('S4','ALPHA','0070',C,40,555,11,51),
    b('S5','GAMMA','0070',G,51,1,2,25),
    b('S6','ETA','0070',C,50,2999,2,50),
    b('S7','ETA','0070',G,31,7000,1,48,X),
    b('S8','KAPPA','0070',G,42,333,3,10),
    b('S9','KAPPA','0007',C,41,1000,2,43),
  ],[
    p('T1','NEW','0070',G,20,65,22),
    p('T2','NEW','0070',G,20,65,22,3,50,X),
    p('T3','NEW','0070',G,20,65,22,4,55),
    p('T4','OLD','0070',C,50,51,3,12,3),
    p('T5','OLD','0070',A,1,52,99,9,49),
  ],[
    d('BETA','missing',0,null),
    d('ALPHA','withdrawn',0,null,'S3'),
    d('GAMMA','pending',0,null,'S5'),
    d('ETA','offset',3,'T4','S6','T4'),
    d('KAPPA','uncovered',1,null,'S8'),
    d('OMEGA','missing',0,null),
  ]),
  dossier(100,['J2','J10','J20','J1','J3'],[
    b('E2','J2','0000',C,20,3000),
    b('E10','J10','0000',C,20,1001),
    b('E20','J20','0000',C,21,4000),
    b('E1','J1','0000',G,20,666),
    b('E3','J3','0000',G,21,1),
  ],[
    p('C1','A','0000',A,0,30,4),
    p('C2','Z2','0000',C,1,30,3),
    p('C3','Z10','0000',C,1,30,2),
    p('C4','SHORT','0000',A,0,21,2),
    p('C5','ZERO','0000',A,21,25,0),
  ],[
    d('J2','offset',3,'C2','E2','C4','C3','C2','C1'),
    d('J10','offset',2,'C3','E10','C4','C3','C2','C1'),
    d('J20','offset',4,'C1','E20','C5','C3','C2','C1'),
    d('J1','offset',2,'C4','E1','C4','C1'),
    d('J3','short',1,null,'E3','C5','C1'),
  ]),
  dossier(999999999,['BIG','MID','MIN','ZERO','MORE'],[
    b('R0','ZERO','9999',G,0,1000,1,0),
    b('R1','BIG','9999',G,999999998,999999999),
    b('R2','MID','9999',G,999999995,334),
    b('R3','MIN','9999',G,999999996,333),
    b('R4','MORE','9999',C,999999999,1),
  ],[
    p('Q0','OPEN','9999',A,0,1,0,1,0),
    p('Q1','FRAG','9999',G,999999995,999999997,1),
    p('Q2','MENT','9999',A,999999995,999999997,1),
    p('Q3','MAX','9999',G,999999998,999999999,3000000),
  ],[
    d('BIG','offset',3000000,'Q3','R1','Q3'),
    d('MID','short',2,null,'R2','Q1','Q2'),
    d('MIN','offset',1,'Q1','R3','Q1','Q2'),
    d('ZERO','short',3,null,'R0','Q0'),
    d('MORE','uncovered',1,null,'R4'),
  ]),
  dossier(200,['RED','TAN','BLUE','GREEN'],[
    b('A1','RED','0123',C,130,3200),
    b('A2','TAN','1230',C,140,1500),
    b('A3','BLUE','0123',G,125,1000),
    b('A4','GREEN','1230',G,130,400),
    b('A5','RED','1230',G,150,1000,7,198),
    b('A6','BLUE','0123',G,125,1000,9,201,X),
  ],[
    p('Z1','TEAM','0123',G,100,200,40),
    p('Z2','TEAM','1230',A,130,151,6,2,200),
    p('Z3','TEAM','1230',A,130,151,7,3,201),
    p('Z4','IND','1230',G,120,161,2),
    p('Z5','OLD','0123',G,125,126,4,2,151),
    p('Z6','OLD','0123',A,125,127,4,1,150,X),
    p('Z7','TEMP','1230',A,130,151,9,1,220),
  ],[
    d('RED','short',3,null,'A5','Z2','Z4'),
    d('TAN','offset',2,'Z2','A2','Z2'),
    d('BLUE','offset',3,'Z5','A3','Z5'),
    d('GREEN','offset',2,'Z2','A4','Z2','Z4'),
  ]),
  dossier(0,['A','B','C','D'],[
    b('F1','A','0001',C,0,1,1,0),
    b('F2','B','0001',C,0,1,1,0,X),
    b('F3','C','0001',C,1,1,1,0),
    b('F4','D','0001',C,0,1,1,1),
  ],[],[
    d('A','uncovered',1,null,'F1'),
    d('B','withdrawn',0,null,'F2'),
    d('C','pending',0,null,'F3'),
    d('D','missing',0,null),
  ]),
];
