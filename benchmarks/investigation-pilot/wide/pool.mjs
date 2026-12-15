import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {portable} from '../../../packages/runtime/providers/pilot/catalog/portable.mjs';

const directory=fileURLToPath(new URL('../../../packages/runtime/examples/recipes/',import.meta.url));
const example=name=>JSON.parse(readFileSync(directory+name+'.host.json','utf8'));
const sources={};
for(const group of ['aws-records','cloudflare','pagerduty','sentry','stripe','supabase','vercel'])
  Object.assign(sources,(await import('../../../packages/runtime/providers/tasks/'+group+'.examples.mjs')).tasks);

const selected=`aws-lambda/event_source_triage
cloudflare/bgp_anomaly_investigation
cloudflare/incident_triage
cloudflare/platform_incident_triage
pagerduty/escalation_resolver
pagerduty/related_incident_audit
pagerduty/workflow_finder
sentry/incident_triage
sentry/postmortem_builder
sentry/replay_evidence_harvest
stripe/balance_fund_flow_reconciliation
stripe/price_migration_verifier
stripe/transaction_dispute_evidence_chain
stripe/webhook_delivery_lag_vs_edge
supabase/edge_deploy_readiness
supabase/storage_compliance_snapshot
vercel/artifact_storage_audit
vercel/build_cache_health
vercel/edge_config_investigation
vercel/route_exposure_audit`.split('\n');

function signals(change) {
  const checkout=example('checkout'),payments=example('portable').measurements.payments,work=example('shop');
  delete work.bindings;
  work.prefer='json';
  checkout.prefer={};
  for(const {role,providers} of portable.values()) if(role) {
    checkout.prefer[role]=providers[0];
    checkout.sources[role]=providers.map((provider,i)=>({provider,file:'checkout/'+role+'-'+provider+'.json',
      coverage:change==='shift'&&!i?'partial':'complete'}));
  }
  if(change==='tie') delete checkout.prefer.failures;
  checkout.ledger.postings[0].postedMinor=128400;
  checkout.ledger.postings[1].postedMinor=change==='shift'?96500:89750;
  return {checkout,payments,work};
}

function builds(opts,change) {
  const shifted=change==='shift';
  const assets=opts['vercel/artifact_storage_audit'],settings=opts['vercel/edge_config_investigation'];
  // All four snapshots use stable SKU aliases. Component labels correspond to stages.
  const rows=[
    ['Aster','compile',shifted?45:140,true],['Beryl','compile',90,true],
    ['Coral','compile',-100,false],['Dune','compile',-70,true],
    ['Ember','compile',50,true],['Fjord','install',130,false],
    ['Grove','install',-80,true],['Hazel','compile',shifted?125:41,shifted],
    ['Ibis','lint',110,true],['Jade','lint',-120,false],
  ];
  for(const side of ['baseline','revised']) {
    const after=side==='revised';
    assets[side].rows=rows.map(([key,label,d])=>({key,label,bytes:500+(after?d:0)}));
    settings[side].rows=rows.map(([key,,,changed])=>({key,fingerprint:(after&&changed?'f':'b').repeat(64)})).reverse();
  }
  if(change==='partial') assets.revised.complete=false;
  const cache=opts['vercel/build_cache_health'];
  cache.records.forEach(({stages},i)=>{
    stages[0].seconds=[25,20,15,40][i];
    stages[1].seconds=[45,30,40,90][i];
    stages.push({stage:'lint',seconds:[31,28,30,shifted?68:33][i]});
  });
  const invoices=opts['stripe/price_migration_verifier'];
  invoices.items=rows.map(([item])=>({item,quantity:10}));
  invoices.lines=rows.flatMap(([item],i)=>['adjustment','regular','regular'].map((type,j)=>({
    item,line:'R'+i+'Z'+j,at:invoices.changeAt+20+j,type,price:i===8?'other':'new',
    subtotalMinor:j===0?1:j===2?100:100+[ -24,shifted?-19:12,-8,-33,-25,-41,-50,-32,-22,0 ][i],
  }))).reverse();
}

function operations(opts,change) {
  const log=opts['pagerduty/escalation_resolver'].log;
  log.events=[];
  for(const [transfer,age,delay] of [['elm',2000,981],['ash',2600,960],['elm2',1800,1211],
    ['oak',2300,change==='shift'?1170:800],['fir',1100,null],['beech',900,null],['pine',1200,961]]) {
    const at=log.cutoff-age;
    log.events.push({transfer,type:'request',at});
    if(delay) log.events.unshift({transfer,type:'ack',at:at+delay});
  }
  if(change==='partial') log.coverage='partial';
  const queue=opts['cloudflare/platform_incident_triage'];
  Object.assign(queue.ledger,{opening:17,arrivals:189,completions:80,discarded:4,closing:122});
  const timeline=opts['sentry/postmortem_builder'].transitions;
  timeline[2].at=1700000000-(change==='shift'?1300:2400);
  timeline[3].at=1700000000-1000;
}

export function pool(change='base') {
  const opts=Object.fromEntries(selected.map(id=>[id,structuredClone(sources[id].options)]));
  builds(opts,change);
  operations(opts,change);
  const host={version:1,bindScope:true,sources:selected.map(id=>({id,options:opts[id]})),measurements:signals(change)};
  const block=()=>{throw Error('unexpected_transport');};
  return {host,reads:0,deps:{directory,clock:()=>1700000400000,env:{},fetchImpl:block,run:block}};
}
