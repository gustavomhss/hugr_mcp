import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {sample,ids} from './cases.mjs';

function backlog(get,changed,extended,origin,data){
  const edge=get('config'),assets=get('size'),log=get('call').log,q=get('load').ledger;
  if(log.coverage!=='complete'||[edge,assets].some(t=>!t.baseline.complete||!t.revised.complete)||
    q.closing-q.opening!==q.arrivals-q.completions-q.discarded)return null;
  const rows=[];
  if(q.closing-q.opening<=100||!data.rows.length)return rows;
  const residual=w=>w.opening+w.admitted-w.completed-w.otherTerminal-w.closing;
  for(const {id,before,after} of get('queue').sources){
    const balance=residual(after);
    if(residual(before)!==0||before.closing!==after.opening||before.end!==after.start||
      (changed?balance>=-8:balance<=5))continue;
    const fingerprint=side=>edge[side].rows.find(r=>r.key===id)?.fingerprint;
    if(fingerprint('baseline')===fingerprint('revised'))continue;
    const time=type=>log.events.find(e=>e.transfer===id&&e.type===type)?.at;
    const late=time('ack')-time('request')-get('call').deadlineMinutes*60;
    if(!(late>(changed?110:90)))continue;
    for(const file of assets.revised.rows){
      if(file.label!==id)continue;
      const old=assets.baseline.rows.find(r=>r.key===file.key);
      if(!old||file.bytes-old.bytes<=64)continue;
      rows.push({queue:id,artifact:file.key,bytes:file.bytes-old.bytes,late,balance,origin,
        ...extended?{ack:time('ack'),previous:old.bytes,growth:q.closing-q.opening}:{}});
    }
  }
  return rows.length>10?null:rows;
}
function appeals(get,changed,extended,origin,data){
  const q=get('pair').queue,r=get('link'),d=get('chain'),h=get('lag');
  if(q.coverage!=='complete'||!h.complete)return null;
  const recent=data.rows.filter(x=>(x.created??Date.parse(x.date_created)/1000)>=data.after[0]);
  const failed=recent.filter(x=>['failed','rejected'].includes(x.status)).length;
  const deliveries=new Map();
  for(const a of h.attempts){
    if(a.started<h.baselineStart+h.duration||a.started>=h.baselineStart+2*h.duration||
      a.destination!==h.destination||a.at-a.started>h.followUp)continue;
    if(!deliveries.has(a.delivery))deliveries.set(a.delivery,[]);
    deliveries.get(a.delivery).push(a);
  }
  const retries=[...deliveries.values()].filter(batch=>{
    const elapsed=a=>a.at-a.started;
    const first=Math.min(...batch.map(elapsed)),success=Math.min(...batch.filter(a=>a.success).map(elapsed));
    return first<=h.delayThreshold&&Number.isFinite(success)&&success>h.delayThreshold;
  }).length;
  if(retries<=2||failed/recent.length<=0.15)return [];
  const rows=[];
  for(const {transaction,dispute} of d.disputes){
    const t=d.transactions.find(x=>x.requested===transaction&&x.returned===transaction);
    if(!t||!d.authorizations.some(a=>a.requested===t.authorization&&a.returned===a.requested))continue;
    if(!r.errors.rows.includes(dispute)||!r.index.rows.includes(transaction)||
      !r.links.rows.some(l=>l.issue===transaction&&l.error===dispute))continue;
    const matches=x=>x.at<=q.cutoff&&[x.a,x.b].sort().join('/')===transaction+'/'+dispute;
    const since=Math.min(...q.nominations.filter(matches).map(n=>n.at)),age=q.cutoff-since;
    const votes=new Set(q.decisions.filter(x=>matches(x)&&x.at>=since).map(x=>x.decision));
    if(votes.size!==(changed?0:2)||age<=(changed?650:450))continue;
    rows.push({transaction,dispute,age,authorization:t.authorization,origin,
      ...extended?{since,retries,rate:failed/recent.length}:{}});
  }
  return rows;
}
export function expected(id,i,v){
  const {host,deps}=sample(id,i,v),first=id==='backlog';
  const get=k=>host.sources.find(s=>s.id===ids[k]).options;
  const {file,provider}=Object.values(host.measurements.checkout.sources)[0];
  const data=JSON.parse(readFileSync(join(deps.directory,file),'utf8'));
  const rows=(first?backlog:appeals)(get,i>=2,i===4,provider,data);
  if(!rows)return {rows,decision:{decision:'unknown'}};
  const counted=new Map(rows.map(r=>first?[r.queue,r.late]:[r.dispute,r.age]));
  const total=[...counted.values()].reduce((s,n)=>s+n,0);
  return {rows,decision:{count:rows.length,ids:[...counted.keys()].sort(),total,
    decision:total>=(first?608:4888)?'review':'monitor'}};
}
