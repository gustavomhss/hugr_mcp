// OPS-12 isolated pure candidate. No provider access, registration or actions.
function obj(x){return x!==null&&typeof x==="object"&&!Array.isArray(x);}

function int(x,min,max){return Number.isSafeInteger(x)&&x>=min&&x<=max;}

function time(x){return int(x,0,4102444799);}

function alias(x){return typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(x);}

function ref(x){return typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(x);}

function code(x){return typeof x==="string"&&/^[A-Za-z0-9_-]{1,16}$/.test(x);}

function arr(x,max,min=0){return Array.isArray(x)&&x.length>=min&&x.length<=max;}

function unique(x){return new Set(x).size===x.length;}

function cmp(a,b){return a<b?-1:a>b?1:0;}

function range(x){return obj(x)&&time(x.start)&&time(x.end)&&x.start<x.end;}

function overlap(a,b){return a.start<b.end&&b.start<a.end;}

function validCore(x){
 const s=x?.scope,p=x?.policy;
 return obj(x)&&range(s)&&[s.tenant,s.environment,s.service,s.policyId].every(alias)&&time(x.asOf)&&x.asOf===s.end&&arr(s.authorizedAccounts,8,1)&&s.authorizedAccounts.every(alias)&&unique(s.authorizedAccounts)&&arr(s.authorizedBusinessServices,1,1)&&s.authorizedBusinessServices[0]===s.service&&obj(p)&&int(p.minimumSeparationSeconds,1,31*86400)&&int(p.windowSeconds,1,43200)&&int(p.minAfter,1,40)&&int(p.minDelta,1,40)&&int(p.minEpisodes,2,6)&&obj(x.sourceStatus)&&typeof x.cohortComplete==="boolean";
}

function bindingValid(x){
 const b=x.logBinding;
 return obj(b)&&b.service===x.scope.service&&x.scope.authorizedAccounts.includes(b.account)&&alias(b.logGroupAlias)&&["explicit","aliases"].includes(b.mode)&&arr(b.operations,40,1)&&b.operations.every(v=>alias(v)&&v===v.toLowerCase())&&unique(b.operations)&&arr(b.codes,40,1)&&b.codes.every(code)&&unique(b.codes)&&typeof b.normalization==="string"&&typeof b.emissionAttested==="boolean"&&b.population==="all_structured_error_events_in_selected_log_group"&&b.labelBasis==="explicit_case_sensitive_codes_and_operation_allowlist";
}

function canonicalEpisodes(rows){
 const ordered=[...rows].sort((a,b)=>a.start-b.start||a.end-b.end||cmp(a.id,b.id)),merged=[];
 for(const r of ordered){
  const prev=merged.at(-1);
  if(prev&&r.start<=prev.end){prev.end=Math.max(prev.end,r.end);prev.sourceIds.push(r.id);}
  else merged.push({id:r.id,start:r.start,end:r.end,sourceIds:[r.id]});
 }
 return merged.map(r=>({...r,sourceIds:[...r.sourceIds].sort(cmp)}));
}

function partitions(rows,start,end){
 const points=[...new Set([start,end,...rows.flatMap(r=>[r.start,r.end]).filter(v=>start<v&&v<end)])].sort((a,b)=>a-b);
 return points.slice(1).map((end,i)=>{
  const start=points[i],active=rows.filter(r=>r.start<=start&&end<=r.end),states=new Set(active.map(r=>r.state));
  return {start,end,state:states.size===1?[...states][0]:"unknown",refs:[...new Set(active.map(r=>r.id))].sort(cmp)};
 });
}

function longestOperational(rows,start,end){
 let length=0,max=0;
 for(const z of partitions(rows,start,end)){length=z.state==="operational"?length+z.end-z.start:0;max=Math.max(max,length);}
 return max;
}

function verdict(state,reason,action,metrics={},episodes=[],ranked=[],gaps=[]){
 return {version:1,candidate:"OPS-12",state,reason,action,metrics,episodes,ranked,gaps,causality:"not_established",
  limitations:["Counts describe structured ERROR records, not rates, users, or causes.","Associated impact seconds are full certified episode durations; they are not avoidable impact and cannot be summed across signatures.","The ranking is limited to this explicit service, cohort, policy and observation population.","No preventive intervention or remediation is executed."]};
}

function historyPlan(x){
 const bad=(reason,action,gaps=[])=>({reason,action,gaps});
 if(!x.cohortComplete)return bad("cohort_incomplete","verify_episode_cohort");
 if(!arr(x.episodes,32)||!arr(x.operational,32)||x.episodes.length+x.operational.length>32||
  x.episodes.some(e=>!range(e)||!ref(e.id)||typeof e.impactCertified!=="boolean"||e.start<x.scope.start||e.end>x.asOf)||
  x.operational.some(o=>!range(o)||!ref(o.id)||!["operational","unknown"].includes(o.state)||o.start<x.scope.start||o.end>x.asOf)||
  !unique([...x.episodes,...x.operational].map(e=>e.id)))return bad("episode_evidence_invalid","verify_episode_evidence");
 if(x.episodes.some(e=>!e.impactCertified))return bad("impact_window_unproven","verify_episode_evidence");
 const episodes=canonicalEpisodes(x.episodes);
 if(episodes.length>6)return bad("episode_limit_exceeded","verify_episode_cohort");
 for(const e of episodes){
  if(x.operational.some(o=>o.state==="operational"&&overlap(o,e)))return bad("episode_history_conflict","verify_operational_intervals",e.sourceIds);
  if(x.operational.some(o=>o.state==="unknown"&&overlap(o,e)))return bad("impact_window_unproven","verify_episode_evidence",e.sourceIds);
 }
 for(let i=1;i<episodes.length;i++){
  if(longestOperational(x.operational,episodes[i-1].end,episodes[i].start)<x.policy.minimumSeparationSeconds)
   return bad("episode_separation_unproven","verify_operational_intervals",[episodes[i-1].id,episodes[i].id]);
 }
 for(const e of episodes){
  const W=x.policy.windowSeconds;
  if(e.start-W<x.scope.start||partitions(x.operational,e.start-W,e.start).some(o=>o.state!=="operational"))
   return bad("control_interval_unproven","verify_operational_intervals",[e.id]);
  if(e.end-e.start<W)return bad("impact_window_unproven","verify_episode_evidence",[e.id]);
 }
 return {episodes};
}

function analyzeRecurrence(x){
 if(!obj(x)||!obj(x.scope))return verdict("invalid","missing_scope",null);
 if(!validCore(x))return verdict("invalid","invalid_config",null);
 const unknown=(r,a,g=[],ep=[])=>verdict("inconclusive",r,a,{},ep,[],g);
 const codes=["access_denied","rate_limited","timeout","unavailable","pagination_incomplete","scope_mismatch","invalid_observation","invalid_response","upstream_failed","read_limit","response_too_large","not_configured","not_found","evidence_stale","invalid_config","partial"];
 for(const source of ["impactLedger","logs"])if(x.sourceStatus[source]!=="complete")return unknown("required_source_"+(codes.includes(x.sourceStatus[source])?x.sourceStatus[source]:"unavailable"),"verify_required_source",[source]);
 if(!x.cohortComplete)return unknown("cohort_incomplete","verify_episode_cohort");
 if(!bindingValid(x))return unknown("required_source_scope_mismatch","verify_required_source",["logBinding"]);
 if(x.logBinding.mode!=="explicit"||!x.logBinding.emissionAttested||(Array.isArray(x.logPairs)&&x.logPairs.some(p=>p?.identityMode!=="explicit")))return unknown("signature_identity_unverified","verify_signature");
 const plan=historyPlan(x);
 if(plan.reason)return unknown(plan.reason,plan.action,plan.gaps);
 const ep=plan.episodes,W=x.policy.windowSeconds;
 if(!arr(x.logPairs,6)||!arr(x.observations,240))return unknown("required_log_pair_missing","verify_evidence",[],ep);
 const pairById=new Map();
 for(const e of ep){
  const rows=x.logPairs.filter(p=>obj(p)&&p.episode===e.id);
  if(rows.length!==1)return unknown("required_log_pair_missing","verify_evidence",[e.id],ep);
  const p=rows[0];
  if(p.normalization!=="operation_code_v1"||x.logBinding.normalization!=="operation_code_v1")return unknown("normalization_mismatch","verify_signature",[e.id],ep);
  if(p.account!==x.logBinding.account||!x.scope.authorizedAccounts.includes(p.account))return unknown("required_source_scope_mismatch","verify_required_source",[e.id],ep);
  if(!ref(p.id)||p.start!==e.start-W||p.changeAt!==e.start||p.end!==e.start+W||!time(p.observedAt)||p.observedAt<p.end||
    (x.evaluatedAt!==undefined&&(!time(x.evaluatedAt)||p.observedAt>x.evaluatedAt))||
    p.beforeComplete!==true||p.afterComplete!==true||p.populationComplete!==true||p.emissionAttested!==true||p.unresolvedCount!==0||p.conflictCount!==0)
   return unknown("control_window_incomplete","verify_evidence",[e.id],ep);
  pairById.set(e.id,p);
 }
 if(x.logPairs.length!==ep.length||!unique(x.logPairs.map(p=>p.id)))return unknown("required_log_pair_missing","verify_evidence",[],ep);
 const agg=new Map(),ids=new Map();
 for(const o of x.observations){
  if(!obj(o)||!ref(o.id)||!pairById.has(o.episode)||!x.logBinding.operations.includes(o.operation)||!x.logBinding.codes.includes(o.code)||
    !int(o.before,0,40)||!int(o.after,0,40)||o.before+o.after>40)return unknown("control_window_incomplete","verify_evidence",[],ep);
  if(o.normalization!=="operation_code_v1")return unknown("normalization_mismatch","verify_signature",[o.id],ep);
  if(o.beforeComplete!==true||o.afterComplete!==true)return unknown("control_window_incomplete","verify_evidence",[o.id],ep);
  const k=o.episode+"/"+o.operation+"/"+o.code,identity=[k,o.before,o.after].join("/");
  if(ids.has(o.id)&&ids.get(o.id)!==identity)return unknown("signature_aggregate_conflict","verify_evidence",[o.id],ep);
  ids.set(o.id,identity);
  const prev=agg.get(k);
  if(prev&&(prev.before!==o.before||prev.after!==o.after))return unknown("signature_aggregate_conflict","verify_evidence",[prev.id,o.id].sort(cmp),ep);
  if(!prev||cmp(o.id,prev.id)<0)agg.set(k,o);
 }
 for(const e of ep)if([...agg.values()].filter(o=>o.episode===e.id).reduce((a,o)=>a+o.before+o.after,0)>40)
  return unknown("control_window_incomplete","verify_evidence",[e.id],ep);
 const candidates=new Map();
 for(const o of agg.values()){
  if(o.after<x.policy.minAfter||o.after-o.before<x.policy.minDelta)continue;
  const signature=o.operation+"/"+o.code,e=ep.find(e=>e.id===o.episode),row=candidates.get(signature)??[];
  row.push({episode:e.id,start:e.start,end:e.end,before:o.before,after:o.after,delta:o.after-o.before,pairId:pairById.get(e.id).id,observationId:o.id});
  candidates.set(signature,row);
 }
 const ranked=[...candidates].filter(([_,hits])=>hits.length>=x.policy.minEpisodes).map(([signature,hits])=>{
  hits.sort((a,b)=>a.start-b.start||cmp(a.episode,b.episode));
  return {signature,episodes:hits.length,associatedImpactSeconds:hits.reduce((n,h)=>n+h.end-h.start,0),latestEpisodeStart:hits.at(-1).start,hits};
 }).sort((a,b)=>b.associatedImpactSeconds-a.associatedImpactSeconds||b.episodes-a.episodes||b.latestEpisodeStart-a.latestEpisodeStart||cmp(a.signature,b.signature));
 const rank=ranked.slice(0,5).map(r=>r.signature);
 const metrics={rank,selectedEpisodeCount:ep.length,completePairCount:pairById.size,omittedCandidates:Math.max(0,ranked.length-5)};
 if(!ranked.length)return verdict("supported","no_candidate_meets_policy","review_other_hypotheses",metrics,ep);
 const first=ranked[0];
 return verdict("supported","recurrent_contrast","review_prevention_candidate",{...metrics,signature:first.signature,episodes:first.episodes,associatedImpactSeconds:first.associatedImpactSeconds},ep,ranked.slice(0,5));
}

export { analyzeRecurrence, validCore, bindingValid, historyPlan, canonicalEpisodes, partitions };
