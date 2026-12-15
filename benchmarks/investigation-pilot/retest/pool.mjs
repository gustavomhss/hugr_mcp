// One common workspace. No task identity, question or grading material.
import {pool as shared} from '../wide/pool.mjs';

function claims(opts,changed) {
  const invoice=opts['stripe/price_migration_verifier'];
  const chain=opts['stripe/transaction_dispute_evidence_chain'];
  const ledger=opts['stripe/balance_fund_flow_reconciliation'];
  invoice.items=[];invoice.lines=[];
  chain.disputes=[];chain.transactions=[];chain.authorizations=[];
  // Quantity, cents above target on first regular line, dispute count.
  const data=[['Tulip',7,changed?3:37,3],['Maple',9,63,2],['Poppy',5,changed?50:20,1],
    ['Mica',4,-90,2],['Sage',6,96,1],['Iris',2,48,1],['Flax',8,changed?44:25,1],['Silt',6,54,0]];
  for(const [item,quantity,d,n] of data) {
    invoice.items.unshift({item,quantity});
    for(const [i,type] of ['adjustment','regular','regular'].entries())
      invoice.lines.unshift({item,line:item+'L'+i,at:invoice.changeAt+20+i,type,
        price:item==='Sage'?'old':'new',subtotalMinor:10*quantity+(i===0?400:i===1?d:0)});
    const auth='A'+item;
    for(let j=1;j<=n;j++) chain.disputes.push({dispute:'D'+item+j,transaction:item});
    chain.transactions.push({requested:item,returned:item,authorization:auth});
    chain.authorizations.unshift({requested:auth,returned:item==='Iris'?'Other':auth});
  }
  ledger.checkpoints[0].balanceMinor=changed?133:111;
}

function incidents(opts,change) {
  const q=opts['pagerduty/related_incident_audit'].queue;
  const links=opts['sentry/incident_triage'];
  q.nominations=[];q.decisions=[];links.incidents=[];links.rules=[];
  if(change==='partial') q.coverage='partial';
  for(const [a,b,age,kind] of [
    ['B1','Z7',2101,'both'],['B1','X5',1001,'both'],['E6','Y2',change==='shift'?1701:900,'both'],
    ['F4','R3',2200,'both'],['N8','P3',2400,'none'],['K2','M1',2700,'one'],['J9','T6',1600,'both'],
    ['Q2','V1',1555,'both'],
  ]) {
    const at=q.cutoff-age;
    q.nominations.push({a:b,b:a,group:'north',at},{a,b,group:'south',at:at+55});
    if(kind!=='none') q.decisions.push({a,b,decision:'confirmed',at:at+100});
    if(kind==='both') q.decisions.push({a:b,b:a,decision:'dismissed',at:at+200});
    for(const id of [a,b]) {
      if(links.incidents.some(i=>i.incident===id)) continue;
      const rule='R'+id;
      const mismatch=['B1','E6','K2','N8','Q2'].includes(id)||(id==='F4'&&change==='shift');
      links.incidents.unshift({incident:id,returnedIncident:id==='J9'?'Wrong':id,rule});
      links.rules.push({requested:rule,returned:mismatch||id==='J9'?'W'+id:rule,outcome:'found'});
    }
  }
}

function rehearsal(opts,change) {
  const drill=opts['pagerduty/workflow_finder'];
  const cache=opts['vercel/build_cache_health'];
  const config=opts['vercel/edge_config_investigation'];
  drill.before.steps=[];drill.after.steps=[];
  config.baseline.rows=[];config.revised.rows=[];
  for(const r of cache.records) r.stages=[];
  // The outlier at the left must not drive the comparable median.
  for(const [stage,delta,reason] of [
    ['prepare',11,'ok'],['pack',26,'ok'],['send',change==='shift'?12:44,'ok'],
    ['render',25,'ok'],['certify',change==='shift'?60:10,'ok'],
    ['route',111,'criteria'],['persist',90,'same'],['report',80,'already'],
  ]) {
    for(const side of ['before','after']) {
      const after=side==='after';
      drill[side].steps.push({step:stage,criterion:'ready',version:'v2',
        parameters:[{key:'seconds',value:after&&reason==='criteria'?29:30}],
        result:after||reason==='already'?'fail':'pass'});
      config[after?'revised':'baseline'].rows.unshift({key:stage,
        fingerprint:(after&&reason!=='same'?'f':'b').repeat(64)});
    }
    cache.records.forEach((r,i)=>r.stages.push({stage,seconds:[300,31,29,31+delta][i]}));
  }
  if(change==='partial') config.revised.complete=false;
}

export function pool(change='base') {
  const f=shared(change);
  const opts=Object.fromEntries(f.host.sources.map(s=>[s.id,s.options]));
  claims(opts,change==='shift');
  incidents(opts,change);
  rehearsal(opts,change);
  const checkout=f.host.measurements.checkout;
  checkout.ledger.postings[0].postedMinor=123400;
  checkout.ledger.postings[1].postedMinor=change==='shift'?96020:95980;
  if(change==='tie') {
    checkout.prefer.failures='stripe';
    delete checkout.prefer.latency;
  }
  return f;
}
