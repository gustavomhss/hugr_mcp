import {pool} from '../concise/cases.mjs';
import {compileProjection} from '../../../packages/runtime/providers/pilot/planner/compose.mjs';

const eq=(field,value)=>({field,op:'eq',value});
const gt=(field,value)=>({field,op:'gt',value});
const lt=(field,value)=>({field,op:'lt',value});
const row=(as,source,key,where=[],require=[])=>({as,source,on:[key],...where.length?{where}:{},...require.length?{require}:{}});
const delay=row('p','pagerduty/escalation_resolver','transfers[].transfer',[
  eq('transfers[].state','acknowledged'),gt('transfers[].lateSeconds',{input:'floor'})],[eq('coverage','complete')]);
const asset=rule=>row('a','vercel/artifact_storage_audit','rows[].key',[rule],[eq('complete',true)]);
const common={operation:'compose',inputs:{floor:{type:'integer',min:0,max:600}}};
function rehearsal(gain,speed,growth){
  return {...common,from:[
    row('q','aws-lambda/event_source_triage','rows[].id',[eq('rows[].beforeResidual',0),eq('rows[].afterResidual',0),
      gain>0?lt('rows[].boundaryDifference',-gain):gt('rows[].boundaryDifference',-gain)]),
    row('w','pagerduty/workflow_finder','comparison[].step',[eq('comparison[].state','regressed')]),
    row('b','vercel/build_cache_health','rows[].stage',[speed>0?lt('rows[].deltaSeconds',-speed):gt('rows[].deltaSeconds',-speed)]),
    asset(gt('rows[].delta',growth)),delay],
    select:{ensaio:'q.rows[].id',saldo:'q.rows[].boundaryDifference',tempo:'b.rows[].deltaSeconds',
      tamanho:'a.rows[].delta',atraso:'p.transfers[].lateSeconds'},
    output:{pageSize:8,coverage:'verified',auditKeys:true}};
}
function claims(excess,shrink){
  return {...common,from:[
    row('m','stripe/price_migration_verifier','items[].item',[eq('items[].result','wrong_subtotal'),
      excess>0?gt('items[].differenceMinor',excess):lt('items[].differenceMinor',excess)],[eq('currency','usd')]),
    row('d','stripe/transaction_dispute_evidence_chain','verified[].transaction'),
    row('r','sentry/replay_evidence_harvest','checks[].issue',[eq('checks[].result','confirmed')]),
    asset(shrink>0?lt('rows[].delta',-shrink):gt('rows[].delta',-shrink)),delay],
    select:{pedido:'m.items[].item',contestacao:'d.verified[].dispute',erro:'r.checks[].error',
      excesso:'m.items[].differenceMinor',bytes:'a.rows[].delta',atraso:'p.transfers[].lateSeconds'},
    join:{mode:'many_to_many',maxRows:9},output:{pageSize:2}};
}

const choices=[rehearsal(6,12,70),claims(31,60),rehearsal(-6,12,70),rehearsal(6,-12,70),
  rehearsal(6,12,71),claims(-31,60),claims(31,-60),claims(32,60)];
// Four unrelated reports share the same library and field vocabulary.
for(const [i,rule] of [gt('rows[].delta',100),lt('rows[].delta',-80),gt('rows[].delta',30),lt('rows[].delta',-40)].entries()){
  choices.push({...common,from:[asset(rule),delay],select:{['lote'+i]:'a.rows[].key',atraso:'p.transfers[].lateSeconds'},output:{pageSize:5}});
}
export const plans=choices.map(c=>compileProjection(c,{inferOutput:true}).saved);

export function workspace(shift){
  const f=pool();
  const src=id=>f.host.sources.find(s=>s.id===id).options;
  const q=src('aws-lambda/event_source_triage'),sample=q.sources[0];
  const build=src('vercel/build_cache_health'),a=src('vercel/artifact_storage_audit');
  const w=src('pagerduty/workflow_finder'),step=w.before.steps[0];
  const log=src('pagerduty/escalation_resolver').log;
  log.events=[];q.sources=[];w.before.steps=[];w.after.steps=[];
  for(const r of build.records)r.stages=[];
  for(const side of [a.baseline,a.revised])side.rows=[];
  function linked(id,delta,late){
    a.baseline.rows.push({key:id,label:'pack',bytes:500});
    a.revised.rows.unshift({key:id,label:'pack',bytes:500+delta});
    const at=log.cutoff-2500;
    log.events.push({transfer:id,type:'request',at},{transfer:id,type:'ack',at:at+900+late});
  }
  for(const [id,gain,faster,growth,late] of [
    ['opal',8,14,71,121],['clay',12,23,98,195],['mist',11,shift?17:null,77,177],
    ['sand',9,19,130,184],['mint',6,24,180,188],['silk',7,12,96,230],
    ['ruby',15,31,70,201],['onyx',10,18,88,shift?169:120],
  ]){
    const {before,after}=structuredClone(sample);
    after.opening=before.closing+gain;after.closing=after.opening+2;
    q.sources.unshift({id,before,after});
    w.before.steps.push({...step,step:id,result:'pass'});
    w.after.steps.unshift({...step,step:id,result:'fail',...id==='sand'?{parameters:[{key:'seconds',value:59}]}:{}});
    build.records.forEach((r,i)=>{
      if(faster===null&&i===1)return;
      r.stages.push({stage:id,seconds:[47,43,40,43-(faster??20)][i]});
    });
    linked(id,growth,late);
  }
  const m=src('stripe/price_migration_verifier'),d=src('stripe/transaction_dispute_evidence_chain'),r=src('sentry/replay_evidence_harvest');
  m.items=[];m.lines=[];d.transactions=[];d.authorizations=[];d.disputes=[];
  r.index.rows=[];r.links.rows=[];r.errors.rows=[];
  for(const [id,extra,loss,late,n,k] of [
    ['alto',32,61,190,2,2],['vale',53,73,165,2,2],['luna',78,110,181,1,shift?2:1],
    ['cove',76,120,120,3,2],['reef',31,100,211,1,3],['gale',72,60,222,1,2],
    ['wave',71,113,201,2,3],['wind',80,110,230,2,1],
  ]){
    linked(id,-loss,late);
    m.items.push({item:id,quantity:12});
    for(const [j,type] of ['adjustment','regular','regular'].entries())
      m.lines.unshift({item:id,line:id+'L'+j,at:m.changeAt+j+1,type,price:'new',subtotalMinor:[800,120+extra,120][j]});
    for(let j=1;j<=n;j++)d.disputes.unshift({dispute:id+'D'+j,transaction:id});
    d.transactions.push({requested:id,returned:id,authorization:id+'A'});
    d.authorizations.push({requested:id+'A',returned:id==='wave'?'mismatch':id+'A'});
    if(id!=='wind')r.index.rows.push(id);
    for(let j=1;j<=k;j++){
      const error=id+'E'+j;
      r.errors.rows.unshift(error);r.links.rows.push({error,issue:id});
    }
  }
  return f;
}
