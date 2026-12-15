import {readFileSync} from 'node:fs';
import {projectSnapshot} from '../blind/fixtures/projects.mjs';
import {fixture} from '../authoring.mjs';

function example(name) {
  const host=JSON.parse(readFileSync(new URL('../../../packages/runtime/examples/pilot/'+name+'.json',import.meta.url)));
  return {host,reads:0,deps:{}};
}

function apps(change) {
  const f=example('applications');
  const e=f.host.evidence;
  for(const k of ['applications','deployments','traffic','payments','incidents']) e[k]=[];
  e.scope.complete.payments=change!=='gap';
  // Times are offsets, not durations. A trace may have several viable prefixes.
  for(const [application,tier,o,c,r,i,p] of [
    ['luna','standard',17,48,61,108,128],['cairo','critical',9,20,25,50,65],
    ['delta','critical',12,33,44,48,60],['lux','standard',18,31,42,60,74],
    ['sol','standard',10,42,54,71,80],['vale','critical',12,31,45,57,74],
    ['rosa','critical',10,25,30,78,87],['lima','standard',7,24,35,72,93],
    ['faro','standard',7,24,24,72,80],['vento','standard',9,20,28,54,61],
    ['brisa','critical',12,18,28,41,53],
  ]) {
    const event=(code,time)=>({ref:code+'-'+application,application,at:1200+time});
    const revision='build-'+application;
    e.applications.unshift({ref:application,tier,team:'squad-'+tier});
    e.deployments.push({...event('d',0),outcome:application==='brisa'?'failed':'succeeded',revision});
    e.traffic.push({...event('r',r),result:'error',revision:application==='vento'&&change!=='shift'?'other':revision},
      {...event('o',o),result:'ok',revision});
    e.incidents.unshift({...event('i',i),event:'opened'});
    e.payments.push({...event('p',p+(application==='luna'&&change==='shift'?1:0)),state:'failed'},
      {...event('c',c),state:change==='quiet'?'failed':'captured'});
  }
  e.traffic.unshift({application:'luna',ref:'early',revision:'build-luna',at:1201,result:'ok'});
  e.incidents.push({application:'delta',ref:'other',at:1250,event:'opened'});
  return f;
}

function bookings(change) {
  const scope={service:'rail',environment:'prod',start:2000,end:2100,cutoff:2190,currency:'BRL',
    baseline:'green',candidate:'gold',complete:{orders:true,attempts:true,requests:change!=='gap'}};
  const e={scope,orders:[],attempts:[],requests:[]};
  for(const [ref,route,amountMinor,q,b,c] of [
    ['k12','kiosk',1847,14,37,75],['k17','app',12450,8,22,47],['k93','app',301,5,10,25],
    ['k31','app',800,15,20,30],['k32','app',945,11,35,44],['k33','app',720,10,19,58],
    ['k34','app',5700,10,10,20],['k35','app',3400,10,20,30],['k36','kiosk',7700,10,20,30],
    ['k37','kiosk',111,10,20,30],['k38','app',335,10,20,30],
  ]) {
    const order='rail-'+ref;
    const revision=(ref==='k35'&&change!=='shift')||change==='quiet'?'green':'gold';
    e.orders.unshift({ref,order,at:2010,amountMinor,currency:'BRL'});
    // Initial request establishes attribution before any attempt.
    e.requests.push({order,ref:'start'+ref,revision,route,at:2020});
    e.requests.push({order,ref:'q'+ref,revision,route,at:2040+q});
    const add=(key,t,state='failed')=>e.attempts.push({order,ref:key+ref,at:2040+t,state,amountMinor,currency:'BRL',issuer:'local'});
    add('c',c);add('a',0);add('b',b);
    if(ref==='k36'||(ref==='k17'&&change==='shift')) add('z',150,'captured');
    if(ref==='k37') add('z',150,'pending');
    if(ref==='k38') add('z',-5,'captured');
    if(ref==='k93') add('x',27);
  }
  return {host:{selected:['stripe/payment_failure_triage','sentry/deploy_regression_report'],evidence:e},reads:0,deps:{}};
}

function services(change) {
  const f=example('services'),e=f.host.evidence;
  e.scope.complete.incidents=change==='full'||change==='quiet';
  e.incidents=[];e.deployments=[];
  for(const [service,a,b,c] of [['catalog',90,170,215],['search',91,150,170],['billing',75,130,155]]) {
    const event=(code,t)=>({service,ref:code+'-'+service,at:1400+t});
    e.incidents.push({...event('i',0),event:'opened'},{...event('j',c),event:'opened'});
    e.deployments.push({...event('a',a),outcome:'failed'},{...event('b',b),outcome:change==='quiet'?'failed':'succeeded'});
  }
  return f;
}

function projects(change) {
  const {host,deps,reads}=projectSnapshot([
    ['junco',699,1751,2450,6],['marfim',400,2140,3000,8],['amora',690,1750,4000,9],
    ['nuvem',700,2160,3000,7],['areia',450,2220,2669,7],['uva',330,1800,3000,5],
    ['cacto',change==='shift'?500:710,2050,3100,9],
  ],change);
  return {host,deps,reads};
}

// Identical for every live conversation. No question or answer enters this function.
export function world(change='base') {
  const {host,deps}=fixture('base');
  return new Map([['apps',apps(change)],['billing',projects(change)],['checkout',bookings(change)],
    ['deploys',example('revisions')],['edge',{host,deps,reads:3}],['operations',services(change)]]);
}
