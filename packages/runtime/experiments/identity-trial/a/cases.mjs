export const id = "ink/settle@1";
export const roles = ["pools", "splits"];
export const profiles = [
  [["press/archive@1","press/balance@1"],["folio/ledger@1","folio/current@1"]],
  [["bindery/postings@2","bindery/closing@2"],["studio/changes@2","studio/roster@2"]]
];
export const keys = [
  [["event"],["press","run","rev"],["trace"]],
  [["event"],["series","plate","payee","rev"],["trace"]]
];
function decimal(value) {
  return String(BigInt(value)/100n) + "." + String(BigInt(value)%100n).padStart(2,"0");
}
export function encode(edition,roleIndex,row,invalid=false) {
  const {event,trace,press,run,rev,posted,series,plate,used,cents,state,payee,start,end,bps}=row;
  if (edition===0 && roleIndex===0) return {
    ref:event,journal:trace,job:[press,run],version:rev,days:{posted,used},art:[series,plate],
    usd:invalid ? decimal(cents).slice(0,-1) : decimal(cents),void:state==="VOID"
  };
  if (edition===0) return {
    log:[event,trace,posted,rev],credit:{plate,series,artist:payee},inclusive:[start,end-1],
    percent:(invalid ? decimal(bps).slice(0,-1) : decimal(bps))+"%",action:state==="ON"?"grant":"revoke"
  };
  if (roleIndex===0) return {
    id:event,audit:[trace,rev,posted],press,item:{number:run,plate,collection:series,day:used},
    value:[Number(BigInt(cents)/100n),cents%100],flag:invalid ? true : Number(state==="LIVE")
  };
  return {
    receipt:trace,change:{id:event,day:posted,sequence:rev},party:[payee,series,plate],
    term:{first:start,length:end-start},ppm:bps*100+Number(invalid),withdrawn:state==="OFF"
  };
}
function p(event,press,run,rev,posted,series,plate,used,cents,state="LIVE"){
  return {event,trace:"book-"+event,press,run,rev,posted,series,plate,used,cents,state};
}
function s(event,series,plate,payee,rev,posted,bps,start=0,end=1000,state="ON"){
  return {event,trace:"memo-"+event,series,plate,payee,rev,posted,start,end,bps,state};
}
function d(status,pool,splits=[],payments=[]){return {status,pool,splits,payments}}
function dossier(asOf,runs,pools,splits,decisions){
  return {input:{asOf,runs},sources:{pools,splits},answer:{decisions}};
}
export const cases=[
  dossier(100,[["P","a:b"],["P:a","b"],["P","a"],["P","00"],["P","0"]],[
    p("p9","P:a","b",1,99,"ink:2","cat",70,101),
    p("p3","P","a:b",1,100,"ink","2:cat",70,103),
    p("p6","P","a",2,72,"ink","2:cat",72,555,"VOID"),
    p("p4","P","a",1,88,"ink:2","cat",70,90),
    p("p7","P","00",1,91,"ink","cat",60,100),
    p("p1","P","0",1,101,"ink","cat",100,81)
  ],[
    s("s8","ink:2","cat","a",1,60,5000),
    s("s4","ink","2:cat","a",1,100,7500),
    s("s3","ink:2","cat","Z",1,70,5000),
    s("s9","ink","2:cat","Z",1,80,2500),
    s("s2","ink","cat","a",1,60,9999),
    s("s5","ink:2","cat","Z",2,101,9900)
  ],[
    d("PAY","p3",["s9","s4"],[["Z",26],["a",77]]),
    d("PAY","p9",["s3","s8"],[["Z",51],["a",50]]),
    d("VOID","p6"),d("SHORT","p7",["s2"]),d("MISSING",null)
  ]),
  dossier(250,[["r","03"],["r","01"],["r","02"],["t","02"],["r","04"]],[
    p("u2","r","01",2,230,"A","v",200,7),
    p("u9","r","01",1,249,"A","w",210,39),
    p("u3","r","02",1,213,"A","v",199,9),
    p("u7","r","03",1,230,"A","w",215,35),
    p("u5","t","02",1,210,"B","w",199,0),
    p("u8","r","01",3,251,"A","v",211,8,"VOID"),
    p("u4","r","04",1,250,"B","v",250,25)
  ],[
    s("d9","A","v","C",3,235,3000,200,300),
    s("d2","A","v","C",1,250,9000),
    s("d8","A","v","B",1,205,7000),
    s("d7","A","v","D",2,250,3000,0,300,"OFF"),
    s("d4","A","v","D",1,209,3000),
    s("d6","A","w","B",1,180,10000),
    s("d1","A","w","B",2,240,10000,216,300),
    s("d5","B","w","B",1,211,10000),
    s("d3","B","v","B",1,225,10000),
    s("d0","B","v","C",1,250,1)
  ],[
    d("EMPTY","u7",["d1"]),
    d("PAY","u2",["d8","d9","d7"],[["B",5],["C",2]]),
    d("SHORT","u3",["d8","d9","d7"]),
    d("PAY","u5",["d5"],[["B",0]]),
    d("OVER","u4",["d3","d0"])
  ]),
  dossier(50,[["x","c"],["x","a"],["x","e"],["x","d"],["x","b"]],[
    p("l1","x","a",1,50,"s","m",0,101),
    p("l2","x","b",1,50,"s","m",19,2),
    p("l3","x","c",1,50,"s","m",20,3),
    p("l4","x","d",1,50,"s","m",21,5),
    p("l5","x","e",1,50,"s","m",22,10)
  ],[
    s("t1","s","m","2",1,49,5000,0,21),
    s("t8","s","m","b",1,20,5000,20,22),
    s("t4","s","m","10",1,0,5000,0,20),
    s("t5","s","m","A",1,50,1,19,20),
    s("t3","s","m","z",1,51,5000,21,23)
  ],[
    d("PAY","l3",["t4","t1","t5","t8"],[["2",2],["b",1]]),
    d("PAY","l1",["t4","t1","t5","t8"],[["10",51],["2",50]]),
    d("EMPTY","l5",["t4","t1","t5","t8"]),
    d("SHORT","l4",["t4","t1","t5","t8"]),
    d("OVER","l2",["t4","t1","t5","t8"])
  ]),
  dossier(800,[["Q","r"],["Q","s"],["Q","t"],["Q","u"]],[
    p("b2","Q","s",5,799,"C","2",650,9000000000000001),
    p("b3","Q","t",1,710,"C","2",650,2),
    p("b1","Q","r",2,789,"C","1",700,8999999999999999),
    p("b0","Q","r",1,790,"C","2",702,1234),
    p("b4","Q","u",1,800,"C","1",780,0)
  ],[
    s("m8","C","1","a",1,700,5000),
    s("m7","C","2","a",1,780,3333),
    s("m6","C","1","b",1,700,3000),
    s("m5","C","2","c",1,740,3334),
    s("m4","C","2","b",1,740,3333),
    s("m3","C","1","c",1,780,2000)
  ],[
    d("PAY","b1",["m8","m6","m3"],[["a",4499999999999999],["b",2700000000000000],["c",1800000000000000]]),
    d("PAY","b2",["m7","m4","m5"],[["a",2999700000000000],["b",2999700000000000],["c",3000600000000001]]),
    d("PAY","b3",["m7","m4","m5"],[["a",1],["b",0],["c",1]]),
    d("PAY","b4",["m8","m6","m3"],[["a",0],["b",0],["c",0]])
  ]),
  dossier(90,[["a","x"],["A","x"],["A","X"],["a","X"],["a","y"],["a","Y"]],[
    p("E6","a","y",1,89,"aa","ee",25,999),
    p("E2","A","x",1,75,"aa","e",25,898),
    p("E5","a","X",4,90,"aa","E",25,400,"VOID"),
    p("E1","a","x",1,75,"aa","E",25,101),
    p("E3","A","X",2,89,"AA","E",25,888),
    p("E7","a","y",2,90,"AA","e",25,100)
  ],[
    s("D8","aa","e","b",2,90,10000,0,30,"OFF"),
    s("D6","AA","E","b",1,91,10000),
    s("D4","aa","E","b",1,88,5000),
    s("D7","aa","E","B",1,88,5000),
    s("D9","aa","e","b",1,89,10000),
    s("D3","aa","ee","b",1,87,10000),
    s("D2","AA","e","b",1,81,10000,25,26),
    s("D1","AA","e","B",1,89,10000,0,25)
  ],[
    d("PAY","E1",["D7","D4"],[["B",51],["b",50]]),d("EMPTY","E2",["D8"]),
    d("EMPTY","E3"),d("VOID","E5"),d("PAY","E7",["D1","D2"],[["b",100]]),d("MISSING",null)
  ]),
  dossier(400,[["p","o"],["q","o"],["p","n"],["q","n"],["q","m"]],[
    p("R4","p","o",1,398,"L","a:b",250,39,"VOID"),
    p("R1","q","o",1,320,"L","a",250,13),
    p("R5","p","n",1,300,"L","a:b",249,11),
    p("R6","q","m",1,340,"L","a",251,17),
    p("R3","q","n",2,302,"L","a",249,17),
    p("R2","p","o",2,399,"L","a:b",250,19)
  ],[
    s("T1","L","a:b","c",1,280,4000),
    s("T2","L","a","b:c",1,280,8000),
    s("T8","L","a","c",3,300,2000,250,251),
    s("T3","L","a:b","d",1,285,6000,250,251),
    s("T7","L","a","c",2,350,2000),
    s("T4","L","a","d",1,310,2000,0,250),
    s("T9","L","a:b","c",2,401,10000),
    s("T5","L","a:b","e",1,342,6001,0,250)
  ],[
    d("PAY","R2",["T1","T3","T5"],[["c",8],["d",11]]),
    d("PAY","R1",["T2","T8","T4"],[["b:c",10],["c",3]]),
    d("OVER","R5",["T1","T3","T5"]),
    d("PAY","R3",["T2","T8","T4"],[["b:c",14],["d",3]]),
    d("SHORT","R6",["T2","T8","T4"])
  ])
];
export function collision(roleIndex,keyIndex) {
  const base=cases[0].sources[roles[roleIndex]][0];
  const fresh=roleIndex===0 ? p("pX","N","K",8,99,"G","L",70,50) : s("sX","G","L","W",8,80,1250);
  for (const field of keys[roleIndex][keyIndex]) fresh[field]=base[field];
  return fresh;
}
