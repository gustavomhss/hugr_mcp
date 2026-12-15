import * as fourth from './fourth/cases.mjs';
import * as third from './third/cases.mjs';
import {problems,list,sample} from './second/cases.mjs';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pool} from '../wide/pool.mjs';

export const ids={
  build:'supabase/edge_deploy_readiness',config:'vercel/edge_config_investigation',
  drill:'pagerduty/workflow_finder',size:'vercel/artifact_storage_audit',
  call:'pagerduty/escalation_resolver',perf:'http.route_sample_p95.v1',
  charge:'stripe/price_migration_verifier',dispute:'stripe/transaction_dispute_evidence_chain',
  replay:'sentry/replay_evidence_harvest',paid:'commerce.order.fully_paid_face_value.v1',
};
export const stories=['release','credit'];
export const stages=['create','reuse','policy','provider','output'];
export const change=i=>i===0||i===2||i===4;
export const variants=['visible','boundary','empty','gap','stress','gate'];
export function sources(id){
  if(fourth.problems.includes(id))return fourth.list(id);
  if(third.problems.includes(id))return third.list(id);
  if(problems.includes(id))return list(id);
  return (id==='release'?['build','config','drill','size','call','perf']:['charge','dispute','replay','call','paid']).map(k=>ids[k]);
}
export function world(id,i,v='visible'){
  if(fourth.problems.includes(id))return fourth.sample(id,i,v);
  if(third.problems.includes(id))return third.sample(id,i,v);
  if(problems.includes(id))return sample(id,i,v);
  const release=id==='release',swapped=i>=3;
  const f=pool();
  const {host}=f;
  host.sources=host.sources.filter(s=>sources(id).includes(s.id));
  const src=k=>host.sources.find(s=>s.id===ids[k]).options;
  const log=src('call').log;
  log.events=[];
  const round=i===3?2:i;
  const code=idx=>'C'+(1000+(311*idx+round*83+(v==='visible'?0:379))%8927);
  function transfer(key,late){
    const at=log.cutoff-2200;
    log.events.unshift({transfer:key,type:'request',at});
    if(late!=null)log.events.push({transfer:key,type:'ack',at:at+900+late});
  }
  if(release){
    const c=host.measurements.checkout,provider=swapped?'cloudwatch':'sentry';
    c.sources={latency:{provider,coverage:'complete',file:'checkout/latency-'+provider+'.json'}};
    delete c.ledger;delete c.prefer;
    host.measurements={checkout:c};
    const b=src('build'),edge=src('config'),w=src('drill'),a=src('size');
    const step=w.before.steps[0];
    b.first.files=[];b.second.files=[];w.before.steps=[];w.after.steps=[];
    for(const m of [a,edge])for(const side of ['baseline','revised'])m[side].rows=[];
    if(v==='gap')edge.revised.complete=false;
    for(let j=0;j<16;j++){
      const key=code(j);
      const slow=v==='boundary'?[90,91,135,136,155][j%5]:[99,181,138,150,220,146,230,148,149,146,190,141,115,173,117,133][j];
      transfer(key,j===6?null:slow+(v==='visible'?(round*11+j*3)%23:0));
      b.first.files.unshift({file:key,sha256:'a'.repeat(64)});
      b.second.files.push({file:key,sha256:(j===7||v==='empty'&&j!==9?'a':'c').repeat(64)});
      w.before.steps.push({...step,step:key,result:'pass'});
      w.after.steps.unshift({...step,step:key,result:j===8?'pass':'fail',...j===9?{parameters:[{key:'seconds',value:13}]}:{}});
      const delta=j===4?-65:j===10?160:-(66+((j*13+round*9)%131));
      for(const side of ['baseline','revised']){
        const revised=side==='revised';
        a[side].rows.unshift({key,label:'pack',bytes:301+(revised?delta:0)});
        edge[side].rows.push({key,fingerprint:(!revised||j===5||v==='stress'&&j%2===0?'a':'c').repeat(64)});
      }
    }
  }else{
    const p=host.measurements.payments;
    p.prefer=swapped?'abacatepay':'stripe';
    host.measurements={payments:p};
    const m=src('charge'),d=src('dispute'),r=src('replay');
    m.currency='brl';m.items=[];m.lines=[];d.transactions=[];d.authorizations=[];d.disputes=[];
    r.index={example:r.example,rows:[]};r.links.rows=[];r.errors.rows=[];
    if(v==='gap')log.coverage='partial';
    for(let j=0;j<14;j++){
      const key=code(j);
      const positive=j%2===1;
      const sign=positive?1:-1;
      const delta=sign*(v==='boundary'?(positive?31:23)+Number(j%4<2):
        34+(round*19+j*13)%65);
      transfer(key,j===9?105:j===10?null:j===11&&round===1?72:112+((j*7+round*23)%64));
      m.items.unshift({item:key,quantity:12});
      for(const [k,type] of ['adjustment','regular','regular'].entries())
        m.lines.unshift({item:key,line:key+'L'+k,at:m.changeAt+k+1,type,
          price:j===4||j===5?'old':'new',subtotalMinor:[300,120+delta,120][k]});
      const n=j<=1||v==='stress'?2:1;
      const count=j<4||v==='stress'?2:1;
      for(let k=1;k<=n;k++)d.disputes.unshift({dispute:key+'D'+k,transaction:key});
      d.transactions.push({requested:key,returned:key,authorization:key+'A'});
      d.authorizations.push({requested:key+'A',returned:[6,7].includes(j)?'other':key+'A'});
      if(j!==8&&j!==13&&v!=='empty')r.index.rows.push(key);
      for(let k=1;k<=count;k++){
        const error=key+'E'+k;
        r.errors.rows.unshift(error);r.links.rows.push({error,issue:key});
      }
    }
  }
  // The private holdout binds a genuine alternate snapshot at equality.
  // Do not edit the provider examples used by the other stages.
  if(v==='gate'){
    const dir=mkdtempSync(join(tmpdir(),'hugr-lifecycle-'));
    const source=release?host.measurements.checkout.sources.latency:
      host.measurements.payments.sources[host.measurements.payments.prefer];
    const file=source.file;
    const doc=JSON.parse(readFileSync(join(f.deps.directory,file),'utf8'));
    if(release){
      mkdirSync(join(dir,'checkout'));
      for(const row of doc.rows)row[swapped?'Sum':'span.duration']=650;
    }else{
      host.measurements.payments.orders[1].expectedMinor=2000;
      for(const row of doc.rows)if(row.id.endsWith('_B')){
        row.amount=2000;
        row[swapped?'paidAmount':'amount_captured']=2000;
      }
    }
    writeFileSync(join(dir,file),JSON.stringify(doc));
    f.deps.directory=dir;
    f.cleanup=()=>rmSync(dir,{recursive:true,force:true});
  }
  return f;
}
