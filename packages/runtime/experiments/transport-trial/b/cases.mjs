export const id = "market/remit@1";
export const roles = ["charges","returns","batches"];
export const profiles = [
  [["store/captures-v3","store/original-v3"],["review/posted-v1","review/opened-v1"],["bank/room-v2","bank/sales-v2"]],
  [["counter/seller-v2","counter/network-v2"],["claims/history-v4","claims/latest-v4"],["remit/lane-v1","remit/shared-v1"]]
];
export const keys = [
  [["id"],["shop","order"],["receipt"]],
  [["id"],["shop","order","claim","rev"],["trace"]],
  [["id"],["shop","lane","close"],["wire"]]
];
const dollars = n => String(Math.floor(n/100))+"."+String(n%100).padStart(2,"0");
export function encode(edition,roleIndex,r,invalid=false) {
  if (edition===0) {
    if (roleIndex===0) return {event:r.id,merchant:{code:r.shop,sale:r.order},ticket:r.receipt,route:r.lane,paidMs:r.paid*1000,dollars:invalid?"14.7":dollars(r.gross),rate:r.bps};
    if (roleIndex===1) return [r.id,r.trace,[r.shop,r.order,r.claim],r.rev,r.posted,invalid?"2":({WAIT:1,ALLOW:2,DROP:3})[r.state],-r.amount];
    if (roleIndex===2) return {node:r.id,edge:[r.shop,r.lane],transfer:r.wire,second:r.close,mode:invalid?true:r.live?"RUN":"VOID",room:dollars(r.cap)};
  } else if (edition===1) {
    if (roleIndex===0) return [r.receipt,r.id,[r.lane,r.order,r.shop],r.paid,r.gross,r.bps*100+(invalid?1:0)];
    if (roleIndex===1) return {ref:r.trace,change:r.id,sale:[r.order,r.shop],issue:{code:r.claim,version:(invalid?"0":"")+r.rev},at:r.posted*1000,result:({WAIT:"open",ALLOW:"credit",DROP:"denied"})[r.state],cents:r.amount};
    if (roleIndex===2) return [r.wire,r.close*1000,r.id,{channel:r.lane,seller:r.shop},invalid?1:r.live,String(r.cap)];
  }
  throw new Error("Bad edition or role");
}
const c=(id,shop,order,receipt,lane,paid,gross,bps=0)=>({id,shop,order,receipt,lane,paid,gross,bps});
const a=(id,shop,order,claim,rev,posted,state,amount,trace="t"+id)=>({id,shop,order,claim,rev,posted,state,amount,trace});
const b=(id,shop,lane,close,cap,live=true,wire="w"+id)=>({id,shop,lane,close,cap,live,wire});
const d=(receipt,status,charge=null,batch=null,returns=[],net=null)=>({receipt,status,charge,batch,returns,net});
const fixture=(asOf,receipts,charges,returns,batches,decisions)=>({input:{asOf,receipts},sources:{charges,returns,batches},answer:{decisions}});
const W="WAIT",A="ALLOW",D="DROP";
export const cases = [
 fixture(30,["p3","p2","p1","p0","p4"],[
   c("C2","X","Y|Z","p2","Y|L",10,900,1000),
   c("C3","X|Y","T","p3","L",10,300),
   c("C1","X|Y","Z","p1","L",10,700,500),
   c("C4","X|Y","M","p4","L",11,200),
   c("C5","X|Y","N","p5","L",1,500)
 ],[
   a("R3","X|Y","Z","k",2,21,A,100),
   a("R1","X|Y","Z","k",1,10,W,100),
   a("R2","X","Y|Z","k",1,10,A,200),
   a("R4","X|Y","T","j",1,11,A,300),
   a("R5","X|Y","M","k",1,29,D,200)
 ],[
   b("B3","X|Y","L",30,570), b("B2","X","Y|L",10,630),
   b("B4","X|Y","L",20,200,false), b("B1","X|Y","L",10,300)
 ],[
   d("p3","PAID","C3","B1",[],300), d("p2","PAID","C2","B2",["R2"],630),
   d("p1","PAID","C1","B3",["R3"],570), d("p0","MISSING"),
   d("p4","FULL","C4","B3",["R5"],200)
 ]),
 fixture(100,["new","late","void","now","wait","old"],[
   c("m","S","4","now","K",100,250,200),
   c("n","S","5","wait","K",98,130),
   c("o","S","6","old","K",60,500),
   c("p","S","1","new","K",101,70),
   c("q","S","2","late","J",91,400),
   c("r","S","3","void","V",1,5)
 ],[
   a("a","S","5","a",2,101,D,130),
   a("b","S","5","a",1,100,W,130),
   a("c","S","5","b",1,98,A,150),
   a("d","S","6","x",1,72,A,700),
   a("e","S","4","z",1,100,A,25)
 ],[
   b("x","S","K",100,221), b("v","S","V",100,500,false),
   b("j","S","J",90,500), b("k","S","K",70,499),
   b("l","S","J",101,500), b("u","s","V",99,10)
 ],[
   d("new","MISSING"), d("late","UNCLOSED","q"), d("void","UNCLOSED","r"),
   d("now","PAID","m","x",["e"],221), d("wait","HELD","n","x",["b","c"]),
   d("old","ZERO","o","x",["d"],0)
 ]),
 fixture(9999999999,["D","B","C","A","E","F"],[
   c("f","Q","6","F","s",0,999,10000),
   c("d","Q","4","D","g",0,9000000000000,9999),
   c("b","Q","2","B","s",0,103,5000),
   c("c","Q","3","C","s",0,45,1000),
   c("a","Q","1","A","s",0,107,5000),
   c("e","Q","5","E","g",0,8999999995000,9999)
 ],[
   a("1","Q","1","z",1,0,A,6),
   a("2","Q","4","r",999999,9999999999,A,5001),
   a("3","Q","2","u",1,1,A,100),
   a("4","Q","3","v",1,0,D,45)
 ],[
   b("5","Q","g",9999999999,1799999999), b("6","Q","s",0,142)
 ],[
   d("D","PAID","d","5",["2"],899999999), d("B","PAID","b","6",[],51),
   d("C","FULL","c","6",["4"],41), d("A","PAID","a","6",["1"],51),
   d("E","PAID","e","5",[],900000000), d("F","ZERO","f","6",[],0)
 ]),
 fixture(90,["R","r","01","1"],[
   c("s","a","02","r","z",40,90),
   c("t","a","01","R","z",30,150),
   c("u","a","1","1","z",20,180,2500),
   c("v","a","2","01","z",10,100)
 ],[
   a("z","a","01","a",3,25,A,60),
   a("k","a","01","a",2,55,W,150),
   a("K","a","01","b",1,60,A,30),
   a("T","a","01","c",4,59,D,150),
   a("2","a","2","c",1,5,A,105),
   a("9","a","2","c",2,90,D,105),
   a("11","a","1","c",2,89,A,60),
   a("10","a","1","c",1,40,W,60),
   a("A","a","02","a",7,61,W,40),
   a("B","a","02","a",6,89,D,40)
 ],[
   b("late","a","z",90,190), b("early","a","z",60,60)
 ],[
   d("R","PAID","t","early",["K","T","z"],60),
   d("r","HELD","s","late",["A"]), d("01","PAID","v","late",["9"],100),
   d("1","PAID","u","late",["11"],90)
 ]),
 fixture(55,["a","B","D","A","H","C"],[
   c("j","M","2","B","L",20,300),
   c("h","M","1","A","L",20,400),
   c("d","M","5","H","L",50,200),
   c("f","M","0","a","L",10,650),
   c("e","M","4","D","L",25,300),
   c("i","M","3","C","L",20,100)
 ],[
   a("b","M","2","x",2,49,A,150), a("a","M","2","x",1,31,A,50),
   a("d","M","0","r",1,40,A,250), a("c","M","3","x",1,31,W,50),
   a("e","M","4","r",1,51,A,10)
 ],[
   b("3","M","L",55,440), b("2","M","L",40,400),
   b("1","M","L",30,500), b("4","M","L",56,999)
 ],[
   d("a","PAID","f","2",["d"],400), d("B","PAID","j","3",["b"],150),
   d("D","PAID","e","3",["e"],290), d("A","PAID","h","1",[],400),
   d("H","FULL","d","3",[],200), d("C","PAID","i","1",[],100)
 ]),
 fixture(1000,["X4","X2","X1","X5","X3"],[
   c("L","ab:c","d","X1","f",990,1020,75),
   c("M","ab","c:d","X2","c:f",995,1020,75),
   c("N","ab:c","d:0","X3","f",990,500),
   c("O","ab","d","X4","f",998,400),
   c("P","ab","c:D","X5","c:f",999,300)
 ],[
   a("N","ab","c:d","w",1,997,A,20), a("L","ab:c","d","w",1,997,A,10),
   a("M","ab:c","d","0:w",1,996,A,10), a("O","ab:c","d:0","w",1,995,A,100),
   a("P","ab","d","w",1,999,A,99), a("Q","ab","c:D","w",1,999,W,20),
   a("R","ab","c:D","w",2,1000,D,20), a("S","ab:c","d","w",2,1000,D,10)
 ],[
   b("M","ab","c:f",1000,300), b("N","ab:c","f",998,991),
   b("L","ab","c:f",998,992), b("O","ab","f",999,300),
   b("P","ab:c","f",1000,1002)
 ],[
   d("X4","FULL","O","O",["P"],301), d("X2","PAID","M","L",["N"],992),
   d("X1","PAID","L","P",["M","S"],1002), d("X5","PAID","P","M",["R"],300),
   d("X3","PAID","N","N",["O"],400)
 ])
];
export function collision(roleIndex,keyIndex) {
  const row = [
    c("unique","U","V","unique","M",20,10),
    a("unique","U","V","x",5,20,A,5),
    b("unique","U","M",21,10)
  ][roleIndex];
  const first=cases[0].sources[roles[roleIndex]][0];
  for(const field of keys[roleIndex][keyIndex]) row[field]=first[field];
  return row;
}
