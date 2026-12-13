// Literal decision keys. Test only generated observations, never operator files.
import { incident } from "../rc/cases.mjs";

const {service, environment, start, end} = incident;
const span = end-start;
const [payments,release,logs,,,point,monitor] = incident.sources;
const clone = structuredClone;
const tasks = {
  revenue_drop: "Split the Stripe statement change into current minus prior positive lines and current minus prior negative lines (signed, minor units). Return {positive,negative}. Abstain if incomplete.",
  deployment_regression: "For the assigned release vs its predecessor, compute expected errors at release volumes using predecessor rates per matched route window. Use complete traffic and eligible pairs only, respecting minimumRequests on both sides. Rank routes by summed observed minus expected errors. Return {observed,expected,leaders} with eligible totals and all tied largest positive routes sorted alphabetically. Abstain without eligible pairs.",
  incident_blast_radius: "Using confirmed historical impact only, return {duration,serviceSeconds,peak,simultaneous} for seconds with any impact, summed per-service seconds, peak simultaneous service count and seconds with at least two services impacted. Ignore duplicates and gaps. Abstain for a point reading.",
  cost_anomaly: "What is the net change in all selected bills, and the remaining net change if each provider separately stayed at its prior total? Return signed minor units {net,flat} where flat maps provider names to remaining changes. Abstain on incomplete statements or mixed currencies.",
  payment_failure: "For failed-only orders at cutoff, count distinct orders with at least one failure during an observed interruption, matching attempts, those orders also failing at a covered time outside, orders only failing outside, and orders with unknown overlap (gap and no confirmed hit). Return {hit,attempts,both,outside,unknown}. Exclude recovered orders and deduplicate exact events. Abstain on incomplete payment coverage.",
};
export const cases = [];
function add(topic, id, sources, answer, statements) {
  const name = "investigate_"+topic;
  const config = {version:1,synthetic:true,service,environment,start,end,questions:[name],sources:clone(sources),
    ...(statements && {finance:{service,environment,start,end,statements}})};
  cases.push({id,name,config,answer,task:tasks[topic]});
}
function bill(provider,before,after,complete=true,currency="USD") {
  const lines = (amounts,t) => amounts.map((minor,i)=>({id:"L"+t+"_"+i,at:t+i,minor}));
  return {provider,baselineStart:start-span,currency,complete,lines:[...lines(before,start-span),...lines(after,start)]};
}
const revenue = (id,statement,key) => add("revenue_drop",id,[release],key,[statement]);
revenue("signed",bill("stripe",[4500,-200,6000,-300],[2800,5200,-400,-1000]),{positive:-2500,negative:-900});
revenue("offset",bill("stripe",[100,200,300,400,-25,-25],[150,-450,550,500,-100,200]),{positive:400,negative:-500});
revenue("incomplete",bill("stripe",[1000,-100],[500],false),null);

function rollout(id,groups,key) {
  const r = clone(release);
  r.data.minimumRequests = 20;
  r.data.traffic.counters = groups.flatMap(([route,n,e,p,f]) => [
    {route,version:"jade",requests:n,withError:e,start:r.data.deployment.start,end},
    {route,version:"ruby",requests:p,withError:f,start:r.data.deployment.start,end},
  ]);
  add("deployment_regression",id,[r,logs],key);
}
rollout("exposure",[["cart",2000,50,400,4],["login",50,10,100,10],["tax",100,1,200,8],
  ["rare",15,15,100,1]],{observed:61,expected:29,leaders:["cart"]});
rollout("tie",[["save",60,8,40,2],["read",120,11,60,3],["list",40,2,40,5]],
  {observed:21,expected:14,leaders:["read","save"]});
rollout("thin",[["save",19,4,80,3],["read",300,12,18,1]],null);

function history(id,spans,key) {
  const services = [...new Set(spans.map(r=>r[0]))].map(serviceId=>({serviceId}));
  const intervals = spans.map(([serviceId,a,b,state="impacted"])=>({serviceId,start:start+a,end:start+b,state}));
  add("incident_blast_radius",id,[{id:point.id,query:{incidentId:"INC",minimumStableMinutes:1},
    data:{incidentId:"INC",openedAt:start,cutoff:end,servicesComplete:true,historyComplete:true,services,intervals}},logs],key);
}
history("overlap",[["a",0,120],["b",60,180],["b",60,180],["c",90,120],["d",180,220]],
  {duration:220,serviceSeconds:310,peak:3,simultaneous:60});
history("gaps",[["a",10,60],["a",100,160],["b",60,100],["c",110,130],["c",200,220]],
  {duration:170,serviceSeconds:190,peak:2,simultaneous:20});
add("incident_blast_radius","point",[point,logs],null);

const bills = [bill("aws",[2000,800],[3600,-200]),bill("vercel",[1200],[700]),bill("supabase",[200,-50],[300,-25])];
add("cost_anomaly","portfolio",[],{net:225,flat:{aws:-375,vercel:725,supabase:100}},bills);
add("cost_anomaly","credits",[],{net:-300,flat:{aws:-500,vercel:200}},
  [bill("aws",[850,-50],[1200,-200]),bill("vercel",[1800],[1500,-200])]);
add("cost_anomaly","currency",[],null,[bills[0],{...bills[1],currency:"EUR"}]);

function payment(id, coverage, key) {
  const p = clone(payments), m = clone(monitor);
  const obs = m.options.observations;
  obs.coverage = coverage.map(([a,b])=>({start:start+a,end:start+b}));
  obs.interruptions = [{start:start+90,end:start+130},{start:start+250,end:start+270}];
  p.data.orders = ["a","b","c","d","e"].map(order=>({order,createdAt:start}));
  p.data.events = [["a",90],["a",120],["a",130],["b",122],["b",150,"succeeded"],["c",270],
    ["d",150],["e",252]].map(([order,t,state="failed"],i)=>({order,at:start+t,state,event:"ev"+i,attempt:"tr"+i}));
  p.data.events.push({...p.data.events[0]});
  if (id==="missing") p.data.eventsComplete=false;
  add("payment_failure",id,[p,m],key);
}
payment("retries",[[0,360]],{hit:2,attempts:3,both:1,outside:2,unknown:0});
payment("unseen",[[0,140],[155,360]],{hit:2,attempts:3,both:1,outside:1,unknown:1});
payment("missing",[[0,360]],null);

// Separate follow-up cohort chosen after inspecting the first small cases.
// Keep all original tasks and responses. These inputs increase row counts, not scopes.
export const initialCount = cases.length;
const seq = (n,fn) => Array.from({length:n},(_,i)=>fn(i));
const lines = (n,seed) => seq(n,i=>(100+(i*7919+seed*379)%8549)*((i+seed)%5===0?-1:1));
revenue("ledger120",bill("stripe",lines(60,1),lines(60,2)),{positive:-6466,negative:-3559});
rollout("routes12",seq(12,i=>["path"+i,40*(i+2),(i*11+3)%39,80,(i*6+2)%18]),
  {observed:216,expected:384,leaders:["path3"]});
history("spans32",seq(8,i=>seq(4,j=>{
  const at=80*j+(i*23+j*11)%54;
  return ["service"+i,at,at+21+(i*13+j*5)%36];
})).flat(),{duration:327,serviceSeconds:1191,peak:8,simultaneous:299});
add("cost_anomaly","bills150",[],{net:-13090,flat:{aws:-3926,vercel:-21024,supabase:-1230}},
  ["aws","vercel","supabase"].map((name,i)=>bill(name,lines(25,2*i+1),lines(25,2*i+2))));
const bulk = clone(payments);
bulk.data.orders = seq(24,i=>({order:"o"+i,createdAt:start}));
bulk.data.events = bulk.data.orders.flatMap(({order},i)=>{
  const events = [(i*31+7)%160+30,(i*13+20)%140+200];
  if (i%3===0) events.push(350);
  return events.map((t,j)=>({event:order+"e"+j,attempt:order+"a"+j,order,at:start+t,state:j===2?"succeeded":"failed"}));
});
const intermittent = cases.find(c=>c.id==="unseen").config.sources[1];
add("payment_failure","orders24",[bulk,intermittent],{hit:6,attempts:6,both:5,outside:9,unknown:1});
