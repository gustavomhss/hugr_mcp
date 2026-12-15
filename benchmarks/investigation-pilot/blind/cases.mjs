// Evaluator only. Expose the question and public discovery to the author,
// never the fixture, hidden variants, checker or expected answers.
import { isDeepStrictEqual as same } from 'node:util';
import { applications, orders } from './fixtures/history.mjs';
import { projects } from './fixtures/projects.mjs';

const policy='Return decision "review", count of distinct matches and refs sorted alphabetically. For no matches use "clear", 0, [] and value 0. If prerequisites fail use "withhold" and null for count, refs and value.';

const handover=`Which production applications need a post-incident handover? A PagerDuty incident opens, a Vercel deployment succeeds within 60 seconds, a Sentry request errors within 20 seconds, a Stripe payment fails within 15 seconds, a payment is captured within 45 seconds and a request succeeds within 30 seconds. Each interval starts at the preceding event. Time must strictly increase, upper limits included. Both requests must be on the deployed revision. Payments need only share the application. Infer no customer link or cause. Require all four histories complete. Group by owning team and return one evidence row per application with its reference, team and full event trace. Set value to the number of distinct teams represented. ${policy}`;

const settlement=`Which baseline revision orders need a partial settlement review? After a request served by the baseline revision, a payment failure must occur within 11 seconds, a pending attempt within 19 seconds of that failure and a capture within 30 seconds of that pending attempt. Each step must be strictly later, with the stated maximum included. The order must still be unresolved at the inclusive cutoff after considering all captures. Require complete order, payment and served revision evidence. Group by route and return one row per qualifying order with its reference, route, served revision, original amount, currency and full event trace. Set value to the sum of original order amounts in BRL minor units, regardless of how much was already captured. ${policy}`;

const capacity=`Which projects need a capacity review before release? Compare adjacent Supabase billing periods with the Sentry pre-deployment issue baseline. Project aliases correspond across providers. Flag projects only if gross charges grew by strictly more than growthFloor, current charges exceed budget, "compute" charges fell and unresolved issues exceed the configured release limit. Require a complete USD comparison including budgets and an exact issue total across the entire manifest. Make growthFloor adjustable from 0 through 10000 integer cents, set to 500 today. Return one row per match with project alias, total charge change, amount over budget, category name, category charge change and unresolved issue count. Use aliases as references. Set value to combined budget overage in cents for matches. ${policy}`;

// Literal witness keys in addition to the decision. These are independent
// of the query engine and the fixture constructors.
const app=(ref,team,...times)=>({ref,team,trace:times.map((at,i)=>({
  ref:'idefco'[i]+ref,at,
  from:['incidents','deployments','traffic','payments','payments','traffic'][i],
  ...([1,2,5].includes(i)?{revision:'rev-'+ref}:{}),
}))});
const order=(ref,route,amountMinor,...times)=>({ref,route,amountMinor,currency:'BRL',revision:'umber',
  trace:times.map((at,i)=>({at,ref:'qfpc'[i]+ref}))});
const opal=app('opal','sales',1102,1130,1144,1154,1183,1203);
const t05=order('t05','web',735,2022,2031,2041,2071);
const indigo=['indigo',1000,520,'compute',-200,8,0,9,6];
const keys={
  handover:{
    base:[app('birch','core',1111,1140,1158,1170,1194,1215),
      app('cedar','sales',1100,1160,1180,1195,1240,1270),opal],
    shift:[app('iris','core',1100,1120,1140,1150,1170,1199),
      app('moss','apps',1100,1160,1170,1180,1210,1230),opal],
    quiet:[],gap:null,
  },
  settlement:{
    base:[t05,order('t18','app',2510,2140,2144,2160,2190),order('t41','web',1455,2050,2061,2080,2110)],
    shift:[t05,order('t46','app',6301,2040,2051,2070,2100),order('t88','app',3100,2040,2051,2070,2100)],
    quiet:[],gap:null,
  },
  // Last three numbers are the zero-based source positions of project,
  // category and issue respectively. Billing and issue ranks differ.
  capacity:{
    base:[['copper',501,56,'compute',-100,6,5,8,5],indigo],
    shift:[['lilac',600,500,'compute',-300,9,4,11,4],['pearl',905,105,'compute',-295,7,1,10,1]],
    raise:[indigo],quiet:[],gap:null,budget:null,currency:null,
  },
};

function define(id,question,fixture) {
  const variants=Object.freeze(Object.keys(keys[id]));
  function validate(v) {
    if (!variants.includes(v)) throw TypeError('unknown_variant');
  }
  return Object.freeze({id,question,operation:id==='capacity'?'compose':'correlate',variants,
    fixture(v='base') { validate(v); return fixture(v); },
    expected(v='base') {
      validate(v);
      const rows=keys[id][v];
      if (!rows) return {decision:'withhold',count:null,refs:null,value:null};
      const refs=rows.map(r=>r.ref??r[0]);
      const value=id==='handover'?new Set(rows.map(r=>r.team)).size:
        rows.reduce((n,r)=>n+(r.amountMinor??r[2]),0);
      return {decision:refs.length?'review':'clear',count:refs.length,refs,value};
    },
  });
}
export const cases=Object.freeze([
  define('handover',handover,applications),
  define('settlement',settlement,orders),
  define('capacity',capacity,projects),
]);

function traces(id,summary,rows,wanted) {
  const application=id==='handover';
  const group=application?'team':'route';
  const {match}=summary;
  if (match?.groupBy!==group || summary.omittedGroups!==0 ||
      !same(match.sequence.map(s=>s.withinSeconds).slice(1),application?[60,20,15,45,30]:[11,19,30])) return false;
  const groups=new Map();
  for (const r of wanted) {
    const key=r[group];
    const current=groups.get(key)??(application?{key,applications:0}:{key,orders:0,orderValueMinor:0});
    if (application) current.applications++;
    else { current.orders++; current.orderValueMinor+=r.amountMinor; }
    groups.set(key,current);
  }
  const byKey=(a,b)=>a.key.localeCompare(b.key);
  if (!same([...summary.groups].sort(byKey),[...groups.values()].sort(byKey))) return false;
  return wanted.every(r=>{
    const actual=rows.find(x=>x.ref===r.ref);
    return actual && Object.keys(r).every(k=>same(actual[k],r[k]));
  });
}

function billing(intent,rows,wanted) {
  const cost='supabase/fleet_cost_audit', issues='sentry/pre_deploy_baseline_snapshot';
  const names=[cost,cost,issues].map((source,i)=>intent.from.find(f=>
    f.source===source && same(f.on,[i===1?'categories[].project':'projects[].project']))?.as);
  if (!names.every(Boolean)) return false;
  const [bill,category,baseline]=names;
  const select=Object.entries(intent.select);
  const fields=[names.map((alias,i)=>alias+'.'+(i===1?'categories':'projects')+'[].project'),
    [bill+'.projects[].deltaMinor'],[bill+'.projects[].overMinor'],
    [category+'.categories[].category'],[category+'.categories[].deltaMinor'],[baseline+'.projects[].count']];
  const columns=fields.map(paths=>select.find(([,v])=>paths.includes(v))?.[0]);
  if (!columns.every(Boolean)) return false;
  const actual=rows.map(row=>[...columns.map(c=>row[c]),...names.map(as=>row.trace?.[as])]);
  return same(actual.sort(([a],[b])=>a.localeCompare(b)),wanted);
}

// The driver reads every page and checks its transport metadata separately.
// This verdict does not consume the model's final answer.
export function check(id,variant,summary,rows,saved) {
  const c=cases.find(x=>x.id===id);
  if (!c || !c.variants.includes(variant) || !Array.isArray(rows) || !Array.isArray(summary?.gaps) ||
      saved?.intent?.operation!==c.operation) return false;
  const {count,value}=c.expected(variant);
  const matched={handover:'matchedApplications',settlement:'matchedOrders',capacity:'matchedRows'}[id];
  if (summary[matched]!==count || rows.length!==(count??0)) return false;
  if (id==='settlement' && (summary.orderValueMinor!==value || summary.currency!=='BRL')) return false;
  if (id==='capacity') {
    const input=saved.intent.inputs?.growthFloor;
    if (input?.type!=='integer'||input.min!==0||input.max!==10000||summary.digest!==saved.digest||
        summary.providerReads!==(variant==='gap'?13:14)) return false;
  }
  if (count===null) return summary.status==='inconclusive' && summary.gaps.length>0;
  if (summary.gaps.length) return false;
  const wanted=keys[id][variant];
  if (id==='capacity') return summary.status==='evaluated' && billing(saved.intent,rows,wanted);
  return summary.status==='observed' && traces(id,summary,rows,wanted);
}
