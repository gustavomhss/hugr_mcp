// One synthetic scope for all questions in the batch. No expectedOutput,
// task routing, questions or grading data here.
import {pool as shared} from '../wide/pool.mjs';

function surplus(o,batch) {
  const shift=batch==='shift',clean=batch==='zero';
  const q=o['aws-lambda/event_source_triage'],sample=q.sources[0];
  const h=o['pagerduty/escalation_resolver'].log;
  q.sources=[];h.events=[];
  for(const [id,rise,late] of [
    ['birch',7,shift?109:101],['cedar',8,116],['elm',12,70],['oak',5,121],
    ['fir',14,240],['ash',10,205],['yew',13,null],['pine',9,shift?133:84],
    ['teak',11,shift?111:71],['palm',16,shift?110:93],
  ]){
    const {before,after}=structuredClone(sample);
    after.opening=before.closing+(clean&&['ash','fir'].includes(id)?4:rise);
    after.closing=after.opening+2+(id==='pine'?1:0);
    if(id==='ash'&&!clean) after.start++;
    if(id==='fir'&&!clean) after.complete=false;
    q.sources.unshift({id,before,after});
    const at=h.cutoff-1900;
    h.events.push({transfer:id,type:'request',at});
    if(late!==null)h.events.unshift({transfer:id,type:'ack',at:at+900+late});
  }
}

function disputes(o,batch){
  const shift=batch==='shift',over=batch==='overflow';
  const p=o['stripe/price_migration_verifier'],d=o['stripe/transaction_dispute_evidence_chain'];
  const r=o['sentry/replay_evidence_harvest'];
  p.items=[];p.lines=[];d.disputes=[];d.transactions=[];d.authorizations=[];
  r.errors.rows=['unlinked'];r.links.rows=[];r.index={example:r.example,rows:[]};
  for(const [id,excess,n,m] of [
    ['iris',43,2,over?6:2],['lily',shift?30:59,1,2],['rose',shift?67:35,2,1],
    ['daisy',66,1,2],['fern',79,2,1],['ivy',88,1,1],['sage',73,1,0],
  ]){
    p.items.unshift({item:id,quantity:12});
    for(const [i,type] of ['adjustment','regular','regular'].entries())
      p.lines.unshift({item:id,line:id+'L'+i,at:p.changeAt+i+1,type,
        price:id==='daisy'?'other':'new',subtotalMinor:[500,120+excess,120][i]});
    for(let j=1;j<=n;j++) d.disputes.push({dispute:id+'D'+j,transaction:id});
    d.transactions.unshift({requested:id,returned:id,authorization:id+'A'});
    d.authorizations.push({requested:id+'A',returned:id==='fern'?'other':id+'A'});
    if(id!=='ivy')r.index.rows.push(id);
    for(let j=1;j<=m;j++){
      const error=id+'E'+j;
      r.errors.rows.unshift(error);r.links.rows.push({error,issue:id});
    }
  }
}

function artifacts(o,batch) {
  const shift=batch==='shift',cache=o['vercel/build_cache_health'];
  const assets=o['vercel/artifact_storage_audit'],edge=o['vercel/edge_config_investigation'];
  for(const r of cache.records)r.stages=[];
  for(const s of ['baseline','revised']){assets[s].rows=[];edge[s].rows=[];}
  for(const [stage,growth,delay,excluded] of [
    ['fetch',101,28],['bundle',380,shift?12:31],['sign',450,25],['export',260,shift?44:23],
    ['link',100,91],['check',700,53,true],['emit',310,null],['sync',shift?55:420,null],
  ]){
    cache.records.forEach((r,i)=>{
      if(delay===null&&i===1)return;
      r.stages.unshift({stage,seconds:[51,30,26,30+(delay??120)][i]});
    });
    for(const s of ['baseline','revised']){
      assets[s].rows.push({key:stage,label:'worker',bytes:200+(s==='baseline'?0:growth)});
      edge[s].rows.unshift({key:stage,fingerprint:(s==='baseline'||excluded?'a':'b').repeat(64)});
    }
  }
  if(batch==='incomplete') assets.baseline.complete=false;
}

export function pool(batch='base'){
  const f=shared(batch==='shift'?'shift':'base');
  const opts=Object.fromEntries(f.host.sources.map(s=>[s.id,s.options]));
  surplus(opts,batch);disputes(opts,batch);artifacts(opts,batch);
  return {...f,publishDataModes:true,publishCurrency:true};
}
