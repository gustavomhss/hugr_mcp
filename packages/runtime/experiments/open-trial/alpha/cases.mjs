export const id = 'quay/boarding@1';
export const roles = ['trailers','sailings'];
export const profiles = [
  [['yard_total','yard_goods'],['deck_free','deck_design']],
  [['graph_history','graph_current'],['manifest_spare','manifest_rated']]
];

function decimal(n, places) {
  const digits = String(n).padStart(places + 1,'0');
  return digits.slice(0,-places) + '.' + digits.slice(-places);
}
export function encode(edition,roleIndex,row,invalid=false) {
  const {id,lot,run,rev,seen,state,port,ready,depart,height,g,mm} = row;
  const high = height === 'tall';
  if (edition === 0 && roleIndex === 0) return {
    ticket:id,tag:'L-'+lot,version:rev,logged:seen,
    release:{clear:'Y',held:'N',void:'X'}[state],
    pickup:{pier:port,minute:ready},high,
    kg:invalid ? decimal(g,3).slice(0,-1) : decimal(g,3),cm:decimal(mm,1)
  };
  if (edition === 0 && roleIndex === 1) return [
    id,'R'+run+'@'+port,rev,seen,invalid ? true : {open:1,closed:0,void:-1}[state],
    depart, high ? 'H':'S',[Math.floor(g/1000),g%1000],mm
  ];
  if (edition === 1 && roleIndex === 0) return {
    name:'lot/'+lot+'/'+id,stamp:[seen,rev],gate:{clear:10,held:20,void:90}[state],
    dock:Number(port),at:ready,class:high ? 2:1,
    size:invalid ? [Math.max(0,Math.floor(mm/1000)-1),1000+mm%1000,g] : [Math.floor(mm/1000),mm%1000,g]
  };
  if (edition === 1 && roleIndex === 1) return {
    event_id:id,run_no:Number(run),revision:rev,effective_min:seen,
    disposition:{open:'GO',closed:'STOP',void:'DROP'}[state],
    origin:'P'+port,departure_sec:depart*60+(invalid ? 1:0),tall_ok:high,free_g:g,free_mm:mm
  };
  throw new RangeError('edition or role index');
}

const T = (id,lot,rev,seen,state,port,ready,height,g,mm) =>
  ({id,lot,rev,seen,state,port,ready,height,g,mm});
const F = (id,run,rev,seen,state,port,depart,height,g,mm) =>
  ({id,run,rev,seen,state,port,depart,height,g,mm});
const Q = (ref,rank,lot,run) => ({ref,rank,lot,run});
const D = (ref,code,lotId,runId,left=null) => ({ref,code,lotId,runId,left});
const C = (asOf,orders,trailers,sailings,decisions) =>
  ({input:{asOf,orders},sources:{trailers,sailings},answer:{decisions}});
const S='standard', H='tall';
export const cases = [
  C(1000,[
    Q('R2',2,'0013','0021'),Q('R11',2,'0014','0021'),
    Q('R10',2,'0012','0021'),Q('R15',2,'0015','0021'),
    Q('R1',10,'0012','0021')
  ],[
    T('A1','0012',3,980,'clear','004',1005,S,5500125,10805),
    T('A2','0013',1,990,'clear','004',1050,H,4500125,11695),
    T('A3','0014',1,990,'clear','004',1020,S,4500126,11696),
    T('A4','0015',1,985,'clear','004',1049,H,4500125,11696)
  ],[
    F('F1','0021',4,900,'open','004',1050,H,10000250,22500)
  ],[
    D('R2','board','A2','F1',[0,0]),D('R11','payload','A3','F1'),
    D('R10','board','A1','F1',[4500125,11695]),D('R15','lane','A4','F1'),
    D('R1','taken','A1','F1')
  ]),
  C(2000,[
    Q('C',1,'0310','0102'),Q('B',1,'0311','0102'),Q('A',1,'0310','0101'),
    Q('D',1,'0312','0102'),Q('E',1,'0310','0103')
  ],[
    T('B20','0310',20,1900,'clear','040',2005,H,7000999,12345),
    T('B21','0310',21,2001,'void','040',2005,H,7000999,12345),
    T('B9','0310',9,2000,'held','040',2005,H,7000999,12345),
    T('K2','0311',2,2000,'held','040',2000,S,3001000,9400),
    T('K1','0311',1,1999,'clear','040',2000,S,3001000,9400),
    T('Z4','0312',4,2001,'clear','040',2010,S,5000000,11000)
  ],[
    F('V10','0102',10,1899,'open','040',2011,H,12001000,24000),
    F('V9','0102',9,1999,'closed','040',2011,H,12001000,24000),
    F('V11','0102',11,2001,'void','040',2011,H,0,0),
    F('W2','0101',2,2000,'closed','040',2000,H,0,0),
    F('W1','0101',1,1990,'open','040',2030,H,22000000,25000),
    F('J1','0103',1,2001,'open','040',2020,H,30000000,35000)
  ],[
    D('C','board','B20','V10',[5000001,11655]),D('B','held','K2','V10'),
    D('A','closed','B20','W2'),D('D','lot_unknown',null,'V10'),
    D('E','run_unknown','B20',null)
  ]),
  C(3210,[
    Q('Q1',1,'1000','1000'),Q('Q2',2,'0000','1000'),
    Q('Q3',3,'1001','1000'),Q('Q4',4,'0000','0000'),
    Q('Q5',5,'1000','0000'),Q('Q6',6,'1001','0000'),
    Q('Q7',7,'1001','1001')
  ],[
    T('L2','1000',2,3210,'void','000',3300,S,6000000,15000),
    T('L1','1000',1,3100,'clear','000',3300,S,6000000,15000),
    T('L3','1001',1,3200,'clear','000',3300,S,6000000,15000)
  ],[
    F('G1','1000',1,3000,'open','000',3300,S,12000000,30000),
    F('G3','1001',1,3210,'open','000',3300,S,6000000,15000),
    F('G2','1000',2,3210,'void','000',3300,S,0,0)
  ],[
    D('Q1','lot_void','L2','G2'),D('Q2','lot_unknown',null,'G2'),
    D('Q3','run_void','L3','G2'),D('Q4','lot_unknown',null,null),
    D('Q5','lot_void','L2',null),D('Q6','run_unknown','L3',null),
    D('Q7','board','L3','G3',[0,0])
  ]),
  C(4400,[
    Q('P5',5,'0700','0205'),Q('P1',1,'0700','0201'),
    Q('P2',2,'0700','0202'),Q('P3',3,'0700','0203'),
    Q('P4',4,'0700','0204'),Q('P6',6,'0700','0204'),
    Q('P7',7,'0700','0206'),Q('P8',8,'0701','0204')
  ],[
    T('T1','0700',1,4312,'clear','007',4450,H,13999999,13001),
    T('T2','0701',1,4310,'clear','007',4401,S,3500000,8050)
  ],[
    F('U4','0204',1,4311,'open','007',4450,S,3500100,8051),
    F('U1','0201',1,4311,'open','070',4400,S,0,0),
    F('U2','0202',1,4311,'open','070',4401,S,0,0),
    F('U3','0203',1,4311,'open','007',4449,S,0,0),
    F('U5','0205',1,4311,'open','007',4450,H,14000000,14000),
    F('U6','0206',1,4311,'open','007',4451,H,0,0)
  ],[
    D('P5','board','T1','U5',[1,999]),D('P1','departed','T1','U1'),
    D('P2','port','T1','U2'),D('P3','late','T1','U3'),
    D('P4','height','T1','U4'),D('P6','height','T1','U4'),
    D('P7','taken','T1','U6'),D('P8','board','T2','U4',[100,1])
  ]),
  C(5100,[
    Q('X',8,'0101','0910'),Q('Y',7,'0101','0909'),Q('Z',3,'0102','0909'),
    Q('A',9,'0103','0909'),Q('B',6,'0102','0910'),Q('C',10,'0104','0910'),
    Q('D',12,'0104','0909'),Q('E',15,'0105','0910')
  ],[
    T('D5','0105',1,5000,'clear','888',5150,S,1000000,5000),
    T('D2','0102',1,5000,'clear','888',5150,H,15000000,12000),
    T('D1','0101',1,5000,'clear','888',5150,H,11000000,13500),
    T('D3','0103',1,5000,'clear','888',5150,S,5000000,9500),
    T('D4','0104',1,5000,'clear','888',5150,S,5000000,8500)
  ],[
    F('M1','0909',1,4950,'open','888',5200,H,25000000,30000),
    F('M2','0910',1,4950,'open','888',5200,H,20000000,19000)
  ],[
    D('X','board','D1','M2',[9000000,5500]),D('Y','payload','D1','M1'),
    D('Z','board','D2','M1',[10000000,18000]),D('A','board','D3','M1',[5000000,8500]),
    D('B','taken','D2','M2'),D('C','lane','D4','M2'),
    D('D','board','D4','M1',[0,0]),D('E','board','D5','M2',[8000000,500])
  ]),
  C(99999998,[
    Q('A0',999,'0000','9999'),Q('A',999,'9999','9999'),
    Q('A00',999,'9998','9999'),Q('B',1,'0000','0000'),
    Q('C',1,'9998','0001'),Q('D',10,'9997','9999')
  ],[
    T('J9','9999',999,99999998,'clear','999',99999999,H,33999999,11999),
    T('J8','9998',1,99999997,'clear','999',99999998,H,34000000,12000),
    T('J7','9997',1,99999997,'held','999',99999998,H,34000000,12000),
    T('J0','0000',100,99999990,'clear','999',99999998,S,32000000,11000),
    T('J1','0000',99,99999998,'void','999',99999998,S,32000000,11000)
  ],[
    F('K0','0000',100,99999990,'open','999',99999999,H,0,99999),
    F('K1','0001',1,99999990,'open','999',99999999,H,99999999,0),
    F('K9','9999',999,99999998,'open','999',99999999,H,99999999,99999)
  ],[
    D('A0','board','J0','K9',[34000000,77000]),D('A','board','J9','K9',[66000000,88000]),
    D('A00','board','J8','K9',[0,65000]),D('B','payload','J0','K0'),
    D('C','lane','J8','K1'),D('D','held','J7','K9')
  ])
];
