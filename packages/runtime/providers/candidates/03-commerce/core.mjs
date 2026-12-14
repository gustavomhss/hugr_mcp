// Candidate-only pure evidence projections. No network, identities, or remediation.
export const fail = code => { throw new Error(code); };
export const check = (ok, code="invalid_response") => { if (!ok) fail(code); };
export const alias = x => typeof x === "string" && /^[A-Za-z0-9_.:-]{1,96}$/.test(x);
export const count = x => Number.isSafeInteger(x) && x >= 0;
export const isoSeconds = s => {
  check(typeof s === "string" && /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)?$/.test(s));
  const t = Date.parse(s.replace(" ","T") + (/(Z|[+-]\d\d:\d\d)$/.test(s) ? "" : "Z")) / 1000;
  check(Number.isFinite(t)); return t;
};
const sum = xs => xs.reduce((a,b)=>a+b,0);
const safeSum = xs => { const n=sum(xs); check(count(n),"amount_overflow"); return n; };
const mapStates = (value, mapping) => Object.hasOwn(mapping,value) ? mapping[value] : "unknown";
const own = (o,k) => Object.hasOwn(o,k);
const unique = xs => new Set(xs).size === xs.length;
const eventNames = ["checkout_started","checkout_completed"];
export const analytics = ["posthog","mixpanel","amplitude"];
export const relationships = ["hubspot","salesforce","intercom","zendesk"];
export const payments = ["paddle","mercadopago","shopify","abacatepay","stripe"];
export function validateSelection(o, now) {
  check(o.start < o.split && o.split < o.end && o.split-o.start===o.end-o.split &&
    o.end<=o.asOf && o.asOf<=now && o.end-o.start<=31*86400 &&
    o.asOf-o.end<=31*86400, "invalid_config");
  check(unique(o.units.map(u=>u.alias)), "invalid_config");
  const ids=o.units.flatMap(u=>u.ids);
  check(ids.length<=128 && unique(ids), "invalid_config");
  check(o.units.every(u=>u.created>=o.start && u.created<o.end),"scope_mismatch");
}
function eventRow(provider, r) {
  const p=provider==="amplitude"?r.event_properties:r.properties;
  const event=provider==="amplitude"?r.event_type:r.event;
  const id=provider==="posthog"?(r.uuid??r.id):provider==="mixpanel"?p?.$insert_id:r.uuid;
  const at=provider==="mixpanel"?p?.time:isoSeconds(provider==="amplitude"?r.event_time:r.timestamp);
  check(alias(id) && alias(p?.checkout_id) && Number.isFinite(at) && at>=0 && eventNames.includes(event));
  return {id, key:p.checkout_id, event, at};
}
function eventReport(provider, o, rows, coverage) {
  check(Number.isSafeInteger(o.followupSeconds)&&o.followupSeconds>0&&o.followupSeconds<=31*86400&&
    o.units.every(u=>u.referenceAt===u.created+o.followupSeconds&&u.referenceAt<=o.asOf),"invalid_config");
  const selected=new Map(o.units.flatMap(u=>u.ids.map(id=>[id,u])));
  const events=new Map(), byUnit=new Map();
  let duplicates=0, ignored=0;
  for(const raw of rows) {
    const r=eventRow(provider,raw);
    if(!selected.has(r.key)) { ignored++; continue; }
    check(r.at>=o.start && r.at<o.asOf,"scope_mismatch");
    const prev=events.get(r.id);
    if(prev) { check(JSON.stringify(prev)===JSON.stringify(r),"conflicting_evidence"); duplicates++; continue; }
    events.set(r.id,r);
    const u=selected.get(r.key);
    if(!byUnit.has(u.alias)) byUnit.set(u.alias,[]);
    byUnit.get(u.alias).push(r);
  }
  const segs=new Map();
  let missingStarts=0, missingCompletion=0, completionWithoutPaid=0, unknownPayments=0, chronology=0;
  for(const u of o.units) {
    const all=byUnit.get(u.alias)??[];
    // Equal order age, not a shared observation cutoff that favors the older cohort.
    const e=all.filter(r=>r.at<u.referenceAt);
    const starts=e.filter(r=>r.event===eventNames[0] && r.at>=u.created);
    const first=starts.length?Math.min(...starts.map(r=>r.at)):null;
    const completed=first!==null && e.some(r=>r.event===eventNames[1] && r.at>=first && r.at<u.referenceAt);
    if(first===null) missingStarts++;
    if(e.some(r=>r.event===eventNames[1] && (first===null||r.at<first))) chronology++;
    if(u.reference==="paid"&&!completed) missingCompletion++;
    if(u.reference==="unpaid"&&completed) completionWithoutPaid++;
    if(u.reference==="unknown") unknownPayments++;
    if(!segs.has(u.segment)) segs.set(u.segment,[{units:0,starts:0,completed:0,paid:0},{units:0,starts:0,completed:0,paid:0}]);
    const cell=segs.get(u.segment)[u.created<o.split?0:1];
    cell.units++; cell.starts+=Number(first!==null); cell.completed+=Number(completed);
    cell.paid+=Number(u.reference==="paid");
  }
  const segments=[...segs.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([segment,[before,after]])=>({segment,before,after}));
  const totals=[0,1].map(i=>["units","starts","completed","paid"].reduce((a,k)=>({...a,[k]:sum(segments.map(s=>(i?s.after:s.before)[k]))}),{}));
  const [b,a]=totals;
  const comparable=coverage==="complete" && b.units>0 && a.units>0 && !unknownPayments &&
    segments.every(s=>!s.before.units||s.after.units);
  const baseline=comparable?b.paid/b.units:null;
  const observed=comparable?a.paid/a.units:null;
  const adjusted=comparable?sum(segments.filter(s=>s.before.units).map(s=>s.before.units/b.units*s.after.paid/s.after.units)):null;
  const paidDelta=observed===null?null:observed-baseline;
  const withinMix=adjusted===null?null:adjusted-baseline;
  return {kind:"conversion",coverage,duplicates,ignored,missingStarts,missingCompletion,completionWithoutPaid,unknownPayments,chronology,
    segments, paidDelta, withinMix, mixDelta:paidDelta===null?null:paidDelta-withinMix,
    decision:!comparable?"inconclusive":missingStarts||missingCompletion||completionWithoutPaid||chronology?"check_instrumentation":
      Math.abs(withinMix)>1e-9?"inspect_within_segment":Math.abs(paidDelta)>1e-9?"inspect_mix":"no_observed_change"};
}
function rowId(provider,r) {
  const id=provider==="salesforce"?r.Id:r.id;
  check((typeof id==="string"||count(id))&&(alias(String(id))||provider==="shopify"&&/^gid:\/\/shopify\/Order\/\d{1,20}$/.test(String(id)))); return String(id);
}
function state(provider,r,o) {
  if(provider==="hubspot") {
    check(typeof r.properties?.dealstage==="string");
    return mapStates(r.properties.dealstage,o.stageMap??{});
  }
  if(provider==="salesforce") {
    check(typeof r.IsClosed==="boolean"&&typeof r.IsWon==="boolean"&&(!r.IsWon||r.IsClosed));
    return r.IsWon?"won":r.IsClosed?"lost":"open";
  }
  if(provider==="intercom") return mapStates(r.state,{open:"open",closed:"closed",snoozed:"open"});
  if(provider==="zendesk") return mapStates(r.status,{new:"open",open:"open",pending:"open",hold:"open",solved:"closed",closed:"closed"});
  if(provider==="paddle") {
    check(Array.isArray(r.payments)&&r.payments.length<=128);
    const ids=r.payments.map(p=>p.payment_attempt_id);
    check(ids.every(alias)&&unique(ids),"conflicting_evidence");
    const attempts=r.payments.map(p=>({status:p.status,created:isoSeconds(p.created_at),captured:p.captured_at==null?null:isoSeconds(p.captured_at)}));
    check(attempts.every(p=>typeof p.status==="string"&&(p.status!=="captured"||p.captured!==null)));
    check(attempts.every(p=>p.created<o.asOf&&(p.captured===null||p.captured<o.asOf&&p.captured>=p.created)),"scope_mismatch");
    const paid=attempts.some(p=>p.status==="captured");
    const failed=attempts.some(p=>p.status==="error"||p.status==="dropped"||p.status==="canceled");
    const pending=attempts.some(p=>["authorized","authorized_flagged","action_required","pending_no_action_required","created"].includes(p.status));
    const unknown=attempts.some(p=>!["captured","error","dropped","canceled","authorized","authorized_flagged","action_required","pending_no_action_required","created"].includes(p.status));
    return paid&&failed?"mixed":paid?"paid":unknown?"unknown":pending?"pending":failed?"failed":"unknown";
  }
  if(provider==="mercadopago") {
    check(typeof r.status==="string"&&typeof r.live_mode==="boolean"&&r.live_mode===o.live&&isoSeconds(r.date_created)<o.asOf,"scope_mismatch");
    if(r.status==="approved") check(r.date_approved!=null&&isoSeconds(r.date_approved)<o.asOf);
    return mapStates(r.status,{approved:"paid",rejected:"failed",cancelled:"failed",pending:"pending",in_process:"pending",authorized:"pending",refunded:"other",charged_back:"other"});
  }
  if(provider==="shopify") return mapStates(r.displayFinancialStatus,{PAID:"paid",PENDING:"pending",AUTHORIZED:"pending",PARTIALLY_PAID:"other",REFUNDED:"other",PARTIALLY_REFUNDED:"other",VOIDED:"other",EXPIRED:"other"});
  if(provider==="abacatepay") {
    check(typeof r.status==="string"&&typeof r.devMode==="boolean"&&r.devMode===!o.live&&isoSeconds(r.createdAt)<o.asOf,"scope_mismatch");
    if(r.status==="PAID") check(count(r.paidAmount)&&r.paidAmount>0);
    return mapStates(r.status,{PAID:"paid",PENDING:"pending",EXPIRED:"expired",CANCELLED:"other",REFUNDED:"other"});
  }
  if(provider==="stripe") {
    check(r.object==="charge"&&r.livemode===o.live&&count(r.created)&&r.created<o.asOf,"scope_mismatch");
    check(count(r.amount_captured)&&count(r.amount_refunded)&&r.amount_refunded<=r.amount_captured);
    if(r.amount_refunded>0||r.disputed===true) return "other";
    return r.status==="succeeded"&&r.captured===true&&r.amount_captured>0?"paid":
      r.status==="failed"?"failed":r.status==="pending"||r.status==="succeeded"?"pending":"unknown";
  }
  fail("invalid_config");
}
function stateReport(provider,o,rows,coverage) {
  const wanted=new Set(o.units.flatMap(u=>u.ids)), records=new Map();
  let duplicates=0;
  for(const r of rows) {
    const id=rowId(provider,r);
    check(wanted.has(id),"scope_mismatch");
    const s=state(provider,r,o);
    // A second snapshot with the same ID is not another attempt. Refuse it
    // even if the coarse state agrees (amount/timing may differ).
    if(records.has(id)) { fail("conflicting_evidence"); }
    records.set(id,s);
  }
  let missing=0, paid=0, failedOnly=0, mixed=0, pending=0, other=0, wonWithoutPaid=0, paidOpen=0, stateUnknown=0, recovered=0, expiredWithPaid=0;
  const evidence=[];
  for(const u of o.units) {
    const ss=u.ids.map(id=>records.get(id)??"missing");
    const gap=ss.includes("missing")||ss.includes("unknown");
    if(ss.includes("missing")) missing++;
    if(gap||u.reference==="unknown") stateUnknown++;
    const hasPaid=ss.some(s=>s==="paid"||s==="mixed");
    const hasFailed=ss.some(s=>s==="failed"||s==="mixed");
    const hasPending=ss.includes("pending");
    if(hasPaid) paid++;
    if(hasPaid&&hasFailed) mixed++;
    if(hasPaid&&ss.includes("expired")) expiredWithPaid++;
    let recovery="unproved";
    if(u.timeline){
      const t=u.timeline;
      check(u.ids.includes(t.failedId)&&u.ids.includes(t.paidId)&&t.failedId!==t.paidId&&t.failedAt>=u.created&&t.failedAt<t.paidAt&&t.paidAt<o.asOf,"invalid_config");
      if(records.get(t.failedId)==="failed"&&records.get(t.paidId)==="paid"){recovered++;recovery="observed_sequence";}
      else recovery="conflicting_evidence";
    }
    if(hasFailed&&!hasPaid&&!hasPending&&!gap&&!ss.includes("other")&&!ss.includes("expired")) failedOnly++;
    if(hasPending) pending++;
    if(ss.includes("other")) other++;
    if(ss.includes("won")&&u.reference==="unpaid") wonWithoutPaid++;
    if(ss.includes("open")&&u.reference==="paid") paidOpen++;
    evidence.push({alias:u.alias,states:ss,reference:u.reference,recovery});
    if(recovery==="conflicting_evidence") stateUnknown++;
  }
  const complete=coverage==="complete"&&o.units.length>0&&!missing&&!stateUnknown;
  return {kind:relationships.includes(provider)?"relationship":"payment_states",coverage:complete?"complete":"partial",
    duplicates,missing,paid,failedOnly,mixed,pending,other,wonWithoutPaid,paidOpen,stateUnknown,recovered,expiredWithPaid,evidence,
    decision:!complete?"inconclusive":relationships.includes(provider)?
      (wonWithoutPaid||paidOpen?"review_state_disagreement":"no_observed_disagreement"):
      recovered?"inspect_observed_recovery":mixed?"inspect_mixed_attempts":expiredWithPaid?"inspect_checkout_restarts":failedOnly?"inspect_failed_only":"no_observed_failed_only"};
}
// GA is an aggregate count of emitted events, not a unique order funnel.
function gaReport(o,rows,coverage) {
  const days=new Map();
  check(o.start%86400===0&&o.split%86400===0&&o.end%86400===0,"invalid_config");
  for(const r of rows) {
    check(Array.isArray(r.dimensionValues)&&r.dimensionValues.length===2&&Array.isArray(r.metricValues)&&r.metricValues.length===1);
    const [date,event]=r.dimensionValues.map(x=>x.value);
    const n=r.metricValues[0].value;
    check(/^\d{8}$/.test(date)&&eventNames.includes(event)&&typeof n==="string"&&/^\d+$/.test(n)&&count(Number(n)));
    const at=isoSeconds(date.slice(0,4)+"-"+date.slice(4,6)+"-"+date.slice(6,8)+"T00:00:00Z");
    check(at>=o.start&&at<o.end,"scope_mismatch");
    const key=date+"/"+event;
    check(!days.has(key),"conflicting_evidence"); days.set(key,{at,event,n:Number(n)});
  }
  const periods=[0,1].map(i=>{
    const rs=[...days.values()].filter(r=>(r.at<o.split?0:1)===i);
    const units=o.units.filter(u=>(u.created<o.split?0:1)===i);
    return {eventsStarted:coverage==="complete"?safeSum(rs.filter(r=>r.event===eventNames[0]).map(r=>r.n)):null,
      eventsCompleted:coverage==="complete"?safeSum(rs.filter(r=>r.event===eventNames[1]).map(r=>r.n)):null,
      referencePaid:units.filter(u=>u.reference==="paid").length,
      unknown:units.filter(u=>u.reference==="unknown").length};
  });
  const complete=coverage==="complete"&&o.utcAttested===true&&o.units.length>0&&!periods.some(p=>p.unknown);
  return {kind:"event_volume",coverage:complete?"complete":"partial",periods,
    decision:!complete?"inconclusive":periods.some(p=>p.eventsCompleted!==p.referencePaid)?"review_event_volume_not_conversion":"counts_match_not_identity"};
}
export function analyze(provider,o,rows,coverage) {
  check(["complete","partial","absent"].includes(coverage)&&Array.isArray(rows)&&rows.length<=1000);
  if(coverage==="absent") check(rows.length===0);
  const result=analytics.includes(provider)?eventReport(provider,o,rows,coverage):
    provider==="google_analytics"?gaReport(o,rows,coverage):stateReport(provider,o,rows,coverage);
  check(new TextEncoder().encode(JSON.stringify(result)).length<=18000,"response_too_large");
  return result;
}
// Strict portability: only independently linked, one-time, BRL commercial
// orders, one provider object per order, face value fully paid, no refunds/disputes.
// This is a snapshot of creation cohorts, NOT capture-date revenue or settlement.
export function portable(provider,o,rows,coverage) {
  check(["stripe","abacatepay"].includes(provider)&&["complete","partial","absent"].includes(coverage)&&Array.isArray(rows)&&rows.length<=128);
  if(coverage==="absent") check(rows.length===0);
  const key=new Map(), wanted=new Set(o.units.flatMap(u=>u.ids));
  for(const r of rows) {
    const id=rowId(provider,r);
    check(wanted.has(id),"scope_mismatch");
    check(!key.has(id),"conflicting_evidence"); key.set(id,r);
  }
  const evidence=[]; let reason=o.brlAttested&&o.oneTimeAttested&&o.noAdjustmentsAttested?null:"unproved_order_contract", value=0;
  for(const u of o.units) {
    if(u.ids.length!==1||u.expectedMinor===null||u.expectedMinor<=0||u.reference!=="paid") { reason="unproved_order_contract"; continue; }
    const r=key.get(u.ids[0]);
    if(!r){reason="missing_record";continue;}
    const s=state(provider,r,o);
    const created=provider==="stripe"?r.created:isoSeconds(r.createdAt);
    // Explicit independently selected one-to-one order linking is required;
    // the AbacatePay listing has no currency attribute. Host must attest BRL.
    const link=provider==="stripe"?r.metadata?.order_alias:r.externalId;
    if(link!==u.alias||created!==u.created||created<o.start||created>=o.end){reason="incompatible_cohort";continue;}
    const same=provider==="stripe"?r.currency==="brl"&&r.amount===u.expectedMinor&&r.amount_captured===u.expectedMinor&&
      r.amount_refunded===0&&r.disputed===false&&r.paid===true&&r.captured===true:
      r.amount===u.expectedMinor&&r.paidAmount===u.expectedMinor&&o.brlAttested===true&&o.oneTimeAttested===true&&
      o.noAdjustmentsAttested===true&&r.customerFee===null;
    if(s!=="paid"||!same){reason="incompatible_payment_semantics";continue;}
    evidence.push(u.alias);value=safeSum([value,u.expectedMinor]);
  }
  if(!o.units.length) reason="unproved_empty_universe";
  if(coverage!=="complete") reason="incomplete_evidence";
  return {kind:"portable",coverage:reason?"partial":"complete",value:reason?null:value,evidence,
    decision:reason??"comparable",window:[o.start,o.end],asOf:o.asOf,scope:o.scope};
}
