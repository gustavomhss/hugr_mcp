// Prelinked synthetic event histories. All times are UTC seconds.
// No ordering or one-to-one relationship follows from array position.
const release='sentry/deploy_regression_report', payment='stripe/payment_failure_triage';
const snapshot=(selected,evidence)=>({host:{selected,evidence},reads:0,args:{},deps:{}});

export function applications(variant) {
  const evidence={
    scope:{environment:'production',start:1000,end:2000,
      complete:{incidents:variant!=='gap',deployments:true,traffic:true,payments:true}},
    applications:[],incidents:[],deployments:[],traffic:[],payments:[],
  };
  // Incident, deployment, request error, failed payment, capture, OK.
  // Four different final-step defects, a gap just outside each bound,
  // an alternative dead end and two valid paths for one application.
  const changed=variant==='shift';
  const histories=[
    ['cedar','sales',1100,1160,1180,1195,1240,changed?1271:1270],
    ['opal','sales',1102,1130,1144,1154,1183,1203],
    ['birch','core',1111,1140,1158,1170,1194,1215],
    ['moss','apps',1100,changed?1160:1161,1170,1180,1210,1230],
    ['elm','core',1100,1120,1141,1151,1172,1182],
    ['pine','apps',1100,1120,1140,1156,1172,1182],
    ['yew','sales',1100,1120,1140,1150,1196,1200],
    ['ash','sales',1100,1120,1140,1150,1170,1201],
    ['fern','apps',1100,1120,1140,1150,1150,1175],
    ['iris','core',1100,1120,1140,1150,1170,1199],
    ['fir','sales',1100,1120,1140,1150,1170,1199],
    ['plum','core',1100,1120,1140,1150,1170,1199],
  ];
  for (const [application,team,i,d,e,f,c,o] of histories.reverse()) {
    const event=(prefix,at)=>({ref:prefix+application,application,at});
    const revision='rev-'+application;
    evidence.applications.push({ref:application,team,tier:team==='apps'?'standard':'critical'});
    evidence.incidents.push({...event('i',i),event:'opened'});
    evidence.deployments.push({...event('d',d),revision,
      outcome:application==='plum'||variant==='quiet'?'failed':'succeeded'});
    evidence.traffic.push(
      {...event('o',o),result:'ok',revision:application==='iris'&&!changed?'rev-other':revision},
      {...event('e',e),result:'error',revision});
    evidence.payments.push(
      {...event('c',c),state:application==='fir'||(changed&&application==='birch')?'failed':'captured'},
      {...event('f',f),state:'failed'});
  }
  evidence.deployments.push({ref:'early',application:'opal',revision:'rev-opal',outcome:'succeeded',at:1105});
  evidence.payments.push({ref:'extra',application:'birch',state:'failed',at:1171});
  return snapshot(['vercel/deployment_failure_triage',release,'pagerduty/incident_health_snapshot',payment],evidence);
}

export function orders(variant) {
  const scope={service:'tickets',environment:'prod',start:2000,end:2100,cutoff:2190,currency:'BRL',
    baseline:'umber',candidate:'ochre',complete:{orders:true,attempts:variant!=='gap',requests:true}};
  const evidence={scope,orders:[],requests:[],attempts:[]};
  const changed=variant==='shift';
  // Original value, request, failed, pending, captured, capture amount.
  for (const [ref,route,amountMinor,q,f,p,c,paid] of [
    ['t41','web',1455,2050,2061,2080,2110,changed?1455:1200],
    ['t18','app',2510,2140,2144,2160,2190,1100],
    ['t05','web',735,2022,2031,2041,2071,300],
    ['t46','app',6301,2040,2051,2070,2100,changed?100:6301],
    ['t16','web',940,2040,2052,2070,2100,801],
    ['t62','app',1620,2040,2051,2071,2100,1200],
    ['t28','web',3210,2040,2051,2070,2101,2010],
    ['t30','web',1380,2141,2152,2161,2191,410],
    ['t75','app',4700,2040,2051,2051,2070,600],
    ['t88','app',3100,2040,2051,2070,2100,900],
    ['t94','web',1850,2040,2051,2070,2100,920],
  ]) {
    const order='booking-'+ref;
    const revision=(ref==='t88'&&!changed)||variant==='quiet'?scope.candidate:scope.baseline;
    evidence.orders.push({order,ref,at:2010,amountMinor,currency:scope.currency});
    evidence.requests.push({order,ref:'q'+ref,route,revision,at:q});
    const attempt=(prefix,at,state,minor=amountMinor)=>evidence.attempts.push({
      order,ref:prefix+ref,state,at,amountMinor:minor,currency:scope.currency,issuer:'local'});
    attempt('c',c,'captured',paid);
    attempt('p',p,'pending');
    attempt('f',f,'failed');
    if (ref==='t94') attempt('x',2189,'captured',930);
    if (ref==='t05') attempt('b',2032,'failed');
    if (ref==='t18') evidence.requests.push({order,ref:'first',route,revision,at:2030});
  }
  if (changed) evidence.attempts.find(a=>a.ref==='pt18').at=2144;
  return snapshot([payment,release],evidence);
}
