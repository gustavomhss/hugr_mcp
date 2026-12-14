import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { makePlanner } from "./core.mjs";
const canonical = v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const digest = v => createHash("sha256").update(JSON.stringify(canonical(v))).digest("hex");
function exercise(test,assert,makePlanner,digest){
  const stripe="stripe/payment_failure_triage",sentry="sentry/deploy_regression_report",cf="cloudflare/incident_triage";
  const num={type:"integer"},str={type:"string"},obj=properties=>({type:"object",properties});
  const contract=answer=>({name:"fixture",input:obj({}),answer});
  const published=new Map([[stripe,contract(obj({failedOnly:num,coverage:{type:"string",enum:["complete","partial"]},orders:{type:"array",items:obj({order:str,outcome:str})}}))],[sentry,contract(obj({state:{type:"string",enum:["observed","partial"]},windows:{type:"array",items:obj({assignedRate:str})}}))],[cf,contract(obj({interruptedMinutes:{type:"number"},interruptionsComplete:{type:"boolean"}}))]]);
  const cards=[
    {id:"payments",source:stripe,measure:"payment_outcome",grain:"payment_intent",unit:"count",clock:"utc_cutoff",keys:[],fields:{failedOnly:"number",coverage:"string","orders[].order":"string","orders[].outcome":"string"},modes:["diagnostic","linked"],requires:["orders","attempts"]},
    {id:"releases",source:sentry,measure:"release_exposure",grain:"route_window_version",unit:"request_count",clock:"utc_window",keys:[],fields:{state:"string","windows[].assignedRate":"string"},modes:["diagnostic","linked"],requires:["requests"]},
    {id:"monitor",source:cf,measure:"monitor_interruption",grain:"monitor_window",unit:"minutes",clock:"utc_window",keys:[],fields:{interruptedMinutes:"number",interruptionsComplete:"boolean"},modes:["diagnostic"],requires:[]}
  ];
  const host={cards,selected:[stripe,sentry,cf],available:["orders","attempts","requests"]};
  let calls=0;
  const p=makePlanner({contracts:()=>published,preflight:r=>{calls++;assert.equal(r.plan.version,2);},digest});
  const check={question:"investigate_payment_failure",operation:"check",use:["payments"],checks:[{card:"payments",field:"failedOnly",op:"gt",value:10}]};
  const linked={question:"investigate_deployment_regression",operation:"compare_exposure",use:["payments","releases"]};
  const multi={...check,use:["payments","monitor"],checks:[...check.checks,{card:"monitor",field:"interruptedMinutes",op:"gt",value:2}]};
  const run=(intent,more={})=>p.compile({intent,...host,...more});
  const has=(r,s)=>assert.ok(r.needs.includes(s));
  const rule=patch=>({...check,checks:[{...check.checks[0],...patch}]});
  test("direct request",()=>assert.deepEqual(run(check),{status:"ready",route:"diagnostic",request:{id:stripe,checks:[{field:"failedOnly",op:"gt",value:10}]},needs:[]}));
  test("independent checks preflight with no fabricated alignment",()=>{const before=calls,r=run(multi);assert.equal(r.route,"composition");assert.equal(calls,before+1);assert.deepEqual(r.request.plan.steps.map(s=>s.id),[stripe,cf]);assert.equal(Object.hasOwn(r.request.plan,"align"),false);});
  test("unknown field and scalar mismatch",()=>{has(run(rule({field:"lostRevenue"})),"unknown_field:payments:lostRevenue");for(const value of ["10",true])has(run(rule({value})),"incompatible_predicate:payments:failedOnly");});
  test("enum and count_gt on scalar",()=>{has(run(rule({field:"coverage",op:"eq",value:"invented"})),"incompatible_predicate:payments:coverage");has(run(rule({op:"count_gt"})),"incompatible_predicate:payments:failedOnly");});
  test("missing selection and all evidence collections",()=>{const r=run(linked,{selected:[stripe],available:[]});assert.equal(r.status,"missing");assert.equal(r.request,null);for(const n of host.available)has(r,"missing_collection:"+n);has(r,"source_not_selected:"+sentry);});
  test("missing Datadog never silently drops predicate",()=>{const r=run({...multi,use:[...multi.use,"datadog_latency"],checks:[...multi.checks,{card:"datadog_latency",field:"p95Ms",op:"gt",value:400}]});assert.equal(r.status,"missing");has(r,"missing_card:datadog_latency");});
  test("exact linked request",()=>assert.deepEqual(run(linked),{status:"ready",route:"linked",request:{question:linked.question,operation:linked.operation,use:linked.use},needs:[]}));
  test("wrong-grain aggregate cannot be exposure",()=>{const decoy={...cards[2],id:"decoy",measure:"release_exposure",modes:["linked"],requires:["requests"]};const r=run({...linked,use:["payments","decoy"]},{cards:[cards[0],decoy]});assert.equal(r.status,"unsupported");has(r,"incompatible_linked_measure:decoy");has(r,"missing_measure:release_exposure");});
  test("linked mode and prerequisites required",()=>has(run(linked,{cards:[cards[0],{...cards[1],modes:["diagnostic"],requires:[]}]}),"incompatible_linked_capability:releases"));
  test("linked not available for other question",()=>has(run({...linked,question:"investigate_revenue_drop"}),"unsupported_linked_question"));
  test("rows projection only from linked same snapshot",()=>{const output={view:"rows",fields:["ref","amountMinor","currency"],limit:20};assert.deepEqual(run({...linked,output}),run(linked));has(run({...check,output}),"rows_unsupported_for_diagnostic_or_composition");has(run({...linked,output:{...output,fields:["issuer"]}}),"unsupported_row_projection");assert.throws(()=>run({...linked,output:{...output,limit:101}}),TypeError);});
  test("advertised wrong scalar type",()=>has(run(check,{cards:[{...cards[0],fields:{...cards[0].fields,failedOnly:"string"}}]}),"card_schema_mismatch:payments"));
  test("invalid selectors and request shape",()=>{for(const intent of [{...check,args:{account:"other"}},{...check,use:["payments","payments"]},{...check,checks:[{...check.checks[0],card:"other"}]},{...check,question:"unknown"}])assert.throws(()=>run(intent),TypeError);assert.throws(()=>run(check,{selected:[stripe,stripe]}),TypeError);assert.throws(()=>run(check,{available:["unregistered"]}),TypeError);});
  test("same-array predicates cannot imply same row",()=>has(run({...check,checks:[{card:"payments",field:"orders[].order",op:"eq",value:"A"},{card:"payments",field:"orders[].outcome",op:"eq",value:"failedOnly"}]}),"ambiguous_rows:payments"));
  test("preflight rejection never falls back",()=>{const bad=makePlanner({contracts:()=>published,preflight:()=>{throw Error("invalid_config");},digest});has(bad.compile({intent:multi,...host}),"composition_preflight_failed");});
  test("deterministic save, reuse and unseen threshold",()=>{const saved=p.saveIntent({intent:check,...host});const reordered={operation:check.operation,checks:check.checks,use:check.use,question:check.question};assert.equal(saved.digest,p.saveIntent({intent:reordered,...host}).digest);assert.deepEqual(p.reuseIntent({saved,...host}),run(check));assert.deepEqual(saved.intent.output,{view:"summary"});const renewed=rule({value:17});const next=p.saveIntent({intent:renewed,...host});assert.notEqual(next.digest,saved.digest);assert.deepEqual(p.reuseIntent({saved:next,...host}),run(renewed));});
  test("saved row view separate",()=>{const intent={...linked,output:{view:"rows",fields:["ref"],limit:5}};const saved=p.saveIntent({intent,...host});assert.deepEqual(saved.intent.output,intent.output);assert.deepEqual(p.reuseIntent({saved,...host}),run(linked));});
  test("reuse blocks unit, grain, clock, provider drift",()=>{const saved=p.saveIntent({intent:check,...host});for(const [k,v] of [["unit","minor_currency"],["grain","commercial_order"],["clock","different_window"],["source",cf]]){const r=p.reuseIntent({saved,...host,cards:[{...cards[0],[k]:v},...cards.slice(1)]});assert.equal(r.status,"unsupported");has(r,"changed_capability:payments");}});
  test("reuse checks authorization and evidence",()=>{const saved=p.saveIntent({intent:linked,...host});const r=p.reuseIntent({saved,...host,selected:[stripe],available:["orders"]});assert.equal(r.status,"missing");has(r,"source_not_selected:"+sentry);has(r,"missing_collection:requests");});
  test("tampering and private string cannot be saved",()=>{const saved=p.saveIntent({intent:check,...host});const tampered=JSON.parse(JSON.stringify(saved));tampered.intent.checks[0].value=999;assert.throws(()=>p.reuseIntent({saved:tampered,...host}),TypeError);const identity=rule({field:"orders[].order",op:"eq",value:"private_alias"});assert.equal(run(identity).status,"ready");assert.throws(()=>p.saveIntent({intent:identity,...host}),TypeError);});
  test("published enum literal is portable",()=>{const intent=rule({field:"coverage",op:"eq",value:"complete"});const saved=p.saveIntent({intent,...host});assert.deepEqual(p.reuseIntent({saved,...host}),run(intent));});
}
exercise(test,assert,makePlanner,digest);
