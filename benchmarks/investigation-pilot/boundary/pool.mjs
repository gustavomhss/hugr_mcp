// Every question in a batch gets the same scope, clock, public facts and source order.
import {pool as shared} from '../wide/pool.mjs';

function billing(o,shift){
  const p=o['stripe/price_migration_verifier'];
  p.items=[];p.lines=[];
  for(const [item,quantity,d] of [
    ['Kite',9,42],['Moss',9,shift?48:36],['Pine',9,-35],['Lime',9,shift?-44:-28],
    ['Pear',7,51],['Loam',7,shift?-30:-46],['Clay',9,30],['Ivory',9,-25],
    ['Lilac',9,66],['Spruce',8,-61],['Peach',7,shift?59:21],['Ash',9,-80],
  ]){
    p.items.push({item,quantity});
    for(const [j,type] of ['adjustment','regular','regular'].entries())
      p.lines.unshift({item,at:p.changeAt+50+j,type,line:item+'X'+j,price:item==='Lilac'?'old':'new',
        subtotalMinor:j===0?555:quantity*10+(j===1?d:0)});
    if(item==='Ash') p.lines.unshift({item,line:'AshTie',type:'regular',at:p.changeAt+51,price:'new',subtotalMinor:12});
  }
}
function replays(o,shift,partial){
  const q=o['pagerduty/related_incident_audit'].queue;
  q.coverage=partial?'partial':'complete';q.nominations=[];q.decisions=[];
  for(const [a,b,age] of [['A1','Y1',2700],['A1','X2',shift?1750:1660],['C3','Z3',1920],
    ['D4','V4',2400],['F5','Z5',2110],['G6','T6',1310],['C3','W8',1200]]){
    const at=q.cutoff-age;
    q.nominations.push({a:b,b:a,at,group:'east'},{a,b,at:at+33,group:'west'});
    q.decisions.push({a,b,at:at+45,decision:'dismissed'});
    if(a!=='F5') q.decisions.push({a:b,b:a,at:at+55,decision:'confirmed'});
  }
  const r=o['sentry/replay_evidence_harvest'];
  const issues=['A1','C3','A1','D4','F5','G6','H7',shift?'C3':'G6'];
  r.index={example:r.example,rows:['A1','C3','F5','G6','H7']};
  r.errors.rows=issues.map((v,i)=>'err'+i).concat(['orphan']);
  r.links.rows=issues.map((issue,i)=>({error:'err'+i,issue})).reverse();
}

function work(o,shift){
  const t=o['pagerduty/escalation_resolver'].log;
  const queues=o['aws-lambda/event_source_triage'],sample=queues.sources[0];
  t.events=[];queues.sources=[];
  for(const [id,gap,late] of [['basil',6,95],['clove',4,91],['dill',8,90],['mint',shift?11:5,shift?96:54],
    ['sage',7,null],['fennel',5,300],['ginger',10,180],['nutmeg',-4,290],['thyme',12,shift?88:99],
    ['lime',3,160],['salt',9,400]]){
    const at=t.cutoff-1900;
    t.events.push({transfer:id,type:'request',at});
    if(late!==null)t.events.unshift({transfer:id,type:'ack',at:at+900+late});
    const {before,after}=structuredClone(sample);
    after.opening=before.closing-gap;
    after.closing=after.opening+2+(id==='fennel'?1:0);
    if(id==='ginger') after.start++;
    if(id==='salt') before.complete=false;
    queues.sources.unshift({id,before,after});
  }
}
export function pool(batch='base'){
  const f=shared(batch==='shift'?'shift':'base');
  const opts=Object.fromEntries(f.host.sources.map(s=>[s.id,s.options]));
  billing(opts,batch==='shift');
  replays(opts,batch==='shift',batch==='partial');
  work(opts,batch==='shift');
  const ch=f.host.measurements.checkout;
  ch.ledger.postings[0].postedMinor=120000;
  ch.ledger.postings[1].postedMinor=batch==='shift'?91998:92001;
  if(batch==='tie') delete ch.prefer.revenue;
  return {...f,publishDataModes:true,publishCurrency:true};
}
