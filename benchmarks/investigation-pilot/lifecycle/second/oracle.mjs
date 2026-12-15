import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {sample,ids} from './cases.mjs';

function pipeline(get,changed,expanded,provider,context){
  const q=get('load').ledger;
  if(q.opening+q.arrivals-q.completions-q.discarded!==q.closing)return null;
  const builds=get('build').records,issues=get('ticket'),replay=get('error'),rows=[];
  if(q.closing-q.opening<=100||context.rows.length===0)return rows;
  for(const {id,before,after} of get('queue').sources){
    if(before.partition!==after.partition||before.end!==after.start||before.unit!==after.unit||
       [before,after].some(a=>!a.complete||a.opening+a.admitted-a.completed-a.otherTerminal!==a.closing))continue;
    const jump=after.opening-before.closing;
    if(changed?jump>=-9:jump<=7)continue;
    const times=builds.map(b=>b.stages.find(s=>s.stage===id)?.seconds);
    if(times.some(t=>t==null))continue;
    const median=times.slice(0,3).sort((a,b)=>a-b)[1],slow=times[3]-median;
    if(slow<=(changed?35:24))continue;
    const ticket=issues.incidents.find(r=>r.incident===id&&r.returnedIncident===id);
    const record=issues.rules.find(r=>r.requested===ticket?.rule);
    if(!record||record.outcome!=='found'||record.returned===ticket.rule||!replay.index.rows.includes(id))continue;
    for(const link of replay.links.rows)if(link.issue===id&&replay.errors.rows.includes(link.error))
      rows.push({worker:id,error:link.error,boundary:-jump,slow,rule:ticket.rule,origin:provider,
        ...expanded?{observed:record.returned,median,growth:q.closing-q.opening}:{}});
  }
  return rows.length>9?null:rows;
}
function settlement(get,changed,expanded,provider,context){
  const book=get('ledger'),migration=get('price'),network=get('notice'),calls=get('call');
  if(!network.inventory.complete||!network.notices.complete||calls.log.coverage!=='complete'||
    book.currency!=='brl'||migration.currency!=='brl')return null;
  const rows=[];
  const payments=context.rows.filter(r=>(r.created??Date.parse(r.date_created)/1000)>=context.after[0]);
  if(payments.filter(r=>['failed','rejected'].includes(r.status)).length/payments.length<=0.15)return rows;
  let prev=book.opening;
  for(const point of book.checkpoints){
    const t=point.at;
    const net=book.entries.filter(e=>e.at>prev.at&&e.at<=t).reduce((s,e)=>s+e.netMinor,0);
    const gap=point.balanceMinor-prev.balanceMinor-net;
    prev=point;
    if(changed?gap<=26:gap>=-17)continue;
    const ack=calls.log.events.find(e=>e.type==='ack'&&e.at===t);
    const req=calls.log.events.find(e=>e.type==='request'&&e.transfer===ack?.transfer);
    if(!req)continue;
    const late=t-req.at-calls.deadlineMinutes*60;
    if(late<=(changed?115:80))continue;
    for(const item of migration.items){
      const line=migration.lines.filter(l=>l.item===item.item&&l.type==='regular'&&l.at>migration.changeAt)
        .sort((a,b)=>a.at-b.at)[0];
      if(line.at!==t||line.price!==migration.price)continue;
      const deviation=line.subtotalMinor-item.quantity*migration.unitMinor;
      if(changed?deviation>=0:deviation<=0)continue;
      for(const n of network.notices.rows){
        if(n.at!==t||!network.inventory.assignments.some(a=>a.prefix===n.prefix&&a.active.start<=t&&t<a.active.end))continue;
        rows.push({at:t,invoice:item.item,notice:n.id,gap,deviation,origin:provider,
          ...expanded?{balance:point.balanceMinor,late,transfer:ack.transfer}:{}});
      }
    }
  }
  return rows.length>12?null:rows;
}
export function expected(id,i,v){
  const {host,deps}=sample(id,i,v),first=id==='pipeline';
  const get=k=>host.sources.find(s=>s.id===ids[k]).options;
  const {file,provider}=Object.values(host.measurements.checkout.sources)[0];
  const context=JSON.parse(readFileSync(join(deps.directory,file),'utf8'));
  const rows=(first?pipeline:settlement)(get,i>=2,i===4,provider,context);
  if(!rows)return {rows,decision:{decision:'unknown'}};
  const unique=new Map(rows.map(r=>first?[r.worker,r.slow]:[r.at,Math.abs(r.gap)]));
  const total=[...unique.values()].reduce((s,n)=>s+n,0);
  return {rows,decision:{decision:total>=(first?211:177)?'review':'monitor',total,count:rows.length,
    ids:[...unique.keys()].sort(first?undefined:(a,b)=>a-b)}};
}
