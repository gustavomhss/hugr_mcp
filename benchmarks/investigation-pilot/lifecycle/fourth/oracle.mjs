import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {sample,ids} from './cases.mjs';

// Raw evidence only. No planner, normalized diagnostic, or authored program.
function rollback(get,revised,extra,origin,data){
  const builds=get('build').records,w=get('drill'),files=get('size'),r=get('link'),q=get('load').ledger;
  const growth=q.closing-q.opening;
  if(!files.baseline.complete||!files.revised.complete||growth!==q.arrivals-q.completions-q.discarded)return null;
  const rows=[];
  if(growth<=100||!data.rows.length)return rows;
  for(const {stage,seconds} of builds.at(-1).stages){
    const previous=builds.slice(0,-1).flatMap(b=>b.stages.filter(s=>s.stage===stage).map(s=>s.seconds)).sort((a,b)=>a-b);
    const median=previous[1],slow=seconds-median;
    if(previous.length!==3||slow<=32)continue;
    const step=s=>w[s].steps.find(t=>t.step===stage);
    const old=step('before'),now=step('after');
    if(old.result!=='pass'||now.result!=='fail'||old.criterion!==now.criterion||
      JSON.stringify(old.parameters)!==JSON.stringify(now.parameters)||!r.index.rows.includes(stage))continue;
    for(const file of files.revised.rows.filter(f=>f.label===stage)){
      const prior=files.baseline.rows.find(f=>f.key===file.key);
      const bytes=file.bytes-prior?.bytes;
      if(!prior||(revised?bytes<=77:bytes>=-49))continue;
      for(const {issue,error} of r.links.rows){
        if(issue!==stage||!r.errors.rows.includes(error))continue;
        rows.push({stage,file:file.key,error,bytes,slow,origin,...extra?{median,previous:prior.bytes,growth}:{}});
      }
    }
  }
  return rows;
}

function outage(get,revised,extra,origin,data){
  const q=get('pair').queue,n=get('notice'),calls=get('call'),l=get('ledger');
  if(l.currency!=='brl'||q.coverage!=='complete'||calls.log.coverage!=='complete'||
    !n.inventory.complete||!n.notices.complete)return null;
  const rows=[];
  const recent=data.rows.filter(x=>(x.created??Date.parse(x.date_created)/1000)>=data.after[0]);
  if(recent.filter(x=>['failed','rejected'].includes(x.status)).length/recent.length<=0.15)return rows;
  const canonical=p=>[p.a,p.b].sort().join('/');
  const pairs=Map.groupBy(q.nominations,canonical);
  let prev=l.opening;
  for(const point of l.checkpoints){
    const {at,balanceMinor:balance}=point;
    const net=l.entries.filter(e=>e.at>prev.at&&e.at<=at).reduce((s,e)=>s+e.netMinor,0);
    const gap=balance-prev.balanceMinor-net;
    prev=point;
    if(revised?gap<=41:gap>=-23)continue;
    for(const {transfer} of calls.log.events.filter(e=>e.type==='ack'&&e.at===at)){
      const req=calls.log.events.find(e=>e.type==='request'&&e.transfer===transfer);
      const late=at-req.at-calls.deadlineMinutes*60;
      if(late<=95)continue;
      for(const [key,batch] of pairs){
        if(Math.min(...batch.map(x=>x.at))!==at)continue;
        const votes=new Set(q.decisions.filter(d=>canonical(d)===key&&d.at>=at&&d.at<=q.cutoff).map(d=>d.decision));
        if(votes.size!==(revised?0:2))continue;
        const [first,second]=key.split('/');
        for(const event of n.notices.rows){
          if(event.at!==at||at<n.window.start||at>=n.window.end||!n.inventory.assignments.some(
            a=>a.prefix===event.prefix&&at>=a.active.start&&at<a.active.end))continue;
          rows.push({at,first,second,notice:event.id,transfer,gap,origin,...extra?{balance,late,age:q.cutoff-at}:{}});
        }
      }
    }
  }
  return rows;
}

export function expected(id,i,v){
  const {host,deps}=sample(id,i,v),first=id==='rollback';
  const get=k=>host.sources.find(s=>s.id===ids[k]).options;
  const {file,provider}=Object.values(host.measurements.checkout.sources)[0];
  const data=JSON.parse(readFileSync(join(deps.directory,file),'utf8'));
  const rows=(first?rollback:outage)(get,i>=2,i===4,provider,data);
  if(!rows||rows.length>12)return {rows:null,decision:{decision:'unknown'}};
  const unique=new Map(rows.map(r=>first?[r.stage,r.slow]:[r.transfer,Math.abs(r.gap)]));
  const total=[...unique.values()].reduce((s,n)=>s+n,0);
  return {rows,decision:{count:rows.length,ids:[...unique.keys()].sort(),total,
    decision:total>=(first?269:307)?'review':'monitor'}};
}
