// OPS-01 isolated pure analysis. No provider access, registration or actions.
function object(x){return x!==null&&typeof x==="object"&&!Array.isArray(x);}

function integer(x,a,b){return Number.isSafeInteger(x)&&x>=a&&x<=b;}

function epoch(x){return integer(x,0,4102444799);}

function alias(x){return typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(x);}

function id(x){return typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(x);}

function unique(x){return new Set(x).size===x.length;}

function labels(x,min,max){return Array.isArray(x)&&x.length>=min&&x.length<=max&&x.every(alias)&&unique(x);}

function order(a,b){return a<b?-1:a>b?1:0;}

function range(x){return object(x)&&epoch(x.start)&&epoch(x.end)&&x.start<x.end;}

function interval(x){return range(x)&&id(x.id)&&["operational","impacted","unknown"].includes(x.state);}

function validCore(x){
 return object(x)&&object(x.scope)&&alias(x.scope.tenant)&&alias(x.scope.environment)&&alias(x.scope.service)&&alias(x.scope.policyId)&&range(x.scope)&&epoch(x.asOf)&&x.asOf===x.scope.end&&alias(x.incidentId)&&epoch(x.openedAt)&&x.openedAt>=x.scope.start&&x.openedAt<x.asOf&&labels(x.scope.authorizedAccounts,1,8)&&labels(x.scope.authorizedBusinessServices,1,8)&&labels(x.requiredServices,1,8)&&object(x.policy)&&integer(x.policy.minimumStableSeconds,60,43200*60)&&x.policy.minimumStableSeconds%60===0&&integer(x.policy.maxSnapshotAgeSeconds,1,3600)&&typeof x.policy.requirePriorImpact==="boolean"&&typeof x.servicesComplete==="boolean"&&typeof x.historyComplete==="boolean"&&object(x.sourceStatus)&&(x.monitorRequired===undefined||typeof x.monitorRequired==="boolean");
}

function pointStructure(p){
 return object(p)&&p.kind==="business_service"&&alias(p.account)&&alias(p.incidentId)&&epoch(p.observedAt)&&integer(p.count,0,8)&&Array.isArray(p.serviceIds)&&p.serviceIds.length<=8&&p.serviceIds.every(alias)&&Array.isArray(p.rows)&&p.rows.length<=8&&p.rows.every(z=>object(z)&&alias(z.service)&&["impacted","not_impacted"].includes(z.state))&&["complete","partial"].includes(p.coverage)&&(p.collectionFinishedAt===undefined||(epoch(p.collectionFinishedAt)&&p.collectionFinishedAt>=p.observedAt));
}

function pointScope(x){
 const p=x.point;
 return x.scope.authorizedAccounts.includes(p.account)&&p.incidentId===x.incidentId&&[...x.requiredServices,...p.serviceIds,...p.rows.map(z=>z.service)].every(s=>x.scope.authorizedBusinessServices.includes(s));
}

function pointConsistent(p){
 return unique(p.serviceIds)&&unique(p.rows.map(z=>z.service))&&p.count===p.serviceIds.length&&p.rows.filter(z=>z.state==="impacted").every(z=>p.serviceIds.includes(z.service))&&p.serviceIds.every(s=>p.rows.some(z=>z.service===s&&z.state==="impacted"));
}

function segments(rows,start,end){
 const points=[...new Set([start,end,...rows.flatMap(r=>[r.start,r.end]).filter(t=>t>start&&t<end)])].sort((a,b)=>a-b);
 return points.slice(1).map((b,i)=>{
   const a=points[i],active=rows.filter(z=>z.start<=a&&b<=z.end);
   const states=new Set(active.map(z=>z.state));
   const state=states.size===1?[...states][0]:"unknown";
   return {start:a,end:b,state,reason:!active.length?"gap":states.size>1?"conflict":state==="unknown"?"unknown":null,refs:[...new Set(active.map(z=>z.id))].sort(order)};
 });
}

function gate(name,rows,start,end,required){
 const s=segments(rows,start,end),last=s.at(-1);
 let suffix=null, since=null, witnesses=[];
 if(last.state==="impacted"){suffix=0;witnesses=last.refs;}
 if(last.state==="operational"){
  let k=s.length-1;
  while(k>=0&&s[k].state==="operational")k--;
  since=s[k+1].start;suffix=end-since;
  witnesses=[...new Set(s.slice(k+1).flatMap(z=>z.refs))].sort(order);
 }
 const horizon=Math.max(start,end-required);
 const knownImpact=s.some(z=>z.state==="impacted"&&z.end>horizon);
 const priorImpact=s.some(z=>z.state==="impacted"&&since!==null&&z.end<=since);
 const blocker=s.findLast(z=>z.state!=="operational"&&z.end>horizon);
 return {gate:name,suffixSeconds:suffix,observedOperationalSince:since,terminalState:last.state,priorImpact,knownImpact,
  witnessIds:witnesses,blocker:blocker?{start:blocker.start,end:blocker.end,state:blocker.state,reason:blocker.reason,refs:blocker.refs}:null};
}

function validHistory(x){
 if(x.historyBasis!=="certified_intervals"||!object(x.history))return false;
 const keys=Object.keys(x.history);
 if(keys.some(k=>!x.requiredServices.includes(k)))return false;
 if(!keys.every(k=>Array.isArray(x.history[k])))return false;
 const rows=keys.flatMap(k=>x.history[k]);
 return rows.length<=32&&rows.every(r=>interval(r)&&r.start>=x.scope.start&&r.end<=x.asOf)&&unique(rows.map(r=>r.id));
}

function validMonitor(x){
 const m=x.monitor;
 return object(m)&&object(m.binding)&&alias(m.binding.monitor)&&m.binding.service===x.scope.service&&x.scope.authorizedAccounts.includes(m.binding.account)&&m.binding.environment===x.scope.environment&&["complete","partial"].includes(m.coverage)&&typeof m.interruptionsComplete==="boolean"&&Array.isArray(m.history)&&m.history.length<=257&&m.history.every(r=>interval(r)&&r.start>=x.scope.start&&r.end<=x.asOf)&&unique(m.history.map(r=>r.id));
}

function handoffMetrics(x){
 const h=x.handoff;
 if(h===undefined)return {handoff:"unavailable"};
 if(!object(h)||!object(h.binding)||h.binding.incidentId!==x.incidentId||!alias(h.binding.transfer)||!object(h.shift)||h.binding.shiftId!==h.shift.id||!range(h.shift)||h.shift.cutoff!==x.asOf||!integer(h.deadlineMinutes,1,1440)||!["complete","partial"].includes(h.coverage)||!Array.isArray(h.events)||h.events.length>48)return {handoff:"unknown"};
 if(h.events.some(e=>!object(e)||!id(e.id)||!alias(e.transfer)||!epoch(e.at)||e.at<h.shift.start||(e.type==="request"&&e.at>=h.shift.end)||!["request","ack"].includes(e.type))||!unique(h.events.map(e=>e.id)))return {handoff:"unknown"};
 const events=h.events.filter(e=>e.transfer===h.binding.transfer&&e.at<=x.asOf);
 const req=events.filter(e=>e.type==="request"),acks=events.filter(e=>e.type==="ack");
 if(req.length!==1||acks.length>1)return {handoff:"unknown"};
 const request=req[0],age=x.asOf-request.at,due=request.at+h.deadlineMinutes*60;
 if(acks.length){
  if(acks[0].at<request.at)return {handoff:"unknown"};
  return {handoff:"acknowledged",handoffAgeSeconds:age,ackElapsedSeconds:acks[0].at-request.at,lateSeconds:Math.max(0,acks[0].at-due),handoffWitnessIds:[request.id,acks[0].id]};
 }
 if(h.coverage!=="complete")return {handoff:"unknown",handoffWitnessIds:[request.id]};
 return {handoff:age>h.deadlineMinutes*60?"overdue":"pending",handoffAgeSeconds:age,overdueBySeconds:Math.max(0,x.asOf-due),handoffWitnessIds:[request.id]};
}

function result(state,reason,action,metrics={},gates=[],gaps=[]){
 return {version:1,candidate:"OPS-01",state,reason,action,metrics,gates,gaps,causality:"not_established",limitations:["Eligibility is for human review only; no incident is closed.","Reported impact at one point is not a continuous status interval.","The handoff is independent of technical eligibility; ACK is not delivery, acceptance or recovery.","Conditional review time is not a recovery ETA."]};
}

function analyzeClosure(x){
 const unknown=(r,a,m={},g=[],p=[])=>result("inconclusive",r,a,m,g,p);
 const supported=(r,a,m,g)=>result("supported",r,a,m,g);
 if(!object(x)||!object(x.scope))return result("invalid","missing_scope",null);
 if(!validCore(x))return result("invalid","invalid_config",null);
 const mandatory=["pd","history",...(x.monitorRequired?["monitor"]:[])];
 const codes=["access_denied","rate_limited","timeout","unavailable","pagination_incomplete","scope_mismatch","invalid_observation","invalid_response","upstream_failed","read_limit","response_too_large","not_configured","not_found","evidence_stale","invalid_config","partial"];
 for(const source of mandatory){
  const status=x.sourceStatus[source];
  if(status!=="complete"){
   const safe=source!=="pd"&&x.sourceStatus.pd==="complete"&&pointStructure(x.point)&&pointScope(x)&&pointConsistent(x.point)&&x.point.observedAt===x.asOf&&(x.point.collectionFinishedAt===undefined||x.point.collectionFinishedAt===x.asOf)&&x.point.coverage==="complete"&&x.point.count>0;
   return unknown("required_source_"+(codes.includes(status)?status:"unavailable"),"verify_required_source",safe?{reportedCurrentImpactCount:x.point.count,confirmedBlocker:true}:{},[],[source]);
  }
 }
 if(!pointStructure(x.point)||!validHistory(x)||(x.monitorRequired&&!object(x.monitor)))return result("invalid","invalid_evidence",null);
 if(!pointScope(x)||x.requiredServices.some(s=>!x.scope.authorizedBusinessServices.includes(s)))return unknown("required_source_scope_mismatch","verify_required_source");
 if(!x.servicesComplete||x.point.serviceIds.some(s=>!x.requiredServices.includes(s)))return unknown("membership_incomplete","verify_scope");
 if(!pointConsistent(x.point))return unknown("point_count_inconsistent","verify_current_membership");
 if(!x.historyComplete)return unknown("required_source_partial","verify_required_source",{},[],["history"]);
 if(x.monitorRequired&&!validMonitor(x))return unknown("required_source_scope_mismatch","verify_required_source",{},[],["monitor"]);
 if(x.monitorRequired&&(!x.monitor.interruptionsComplete||x.monitor.coverage!=="complete"))return unknown("monitor_continuity_unproven","verify_required_source",{},[],["monitor"]);
 const req=x.policy.minimumStableSeconds;
 const pd=[...x.requiredServices].sort(order).map(s=>gate("pd:"+s,x.history[s]??[],x.openedAt,x.asOf,req));
 const gates=x.monitorRequired?[...pd,gate("monitor:"+x.monitor.binding.monitor,x.monitor.history,x.openedAt,x.asOf,req)]:pd;
 const suffixes=gates.map(g=>g.suffixSeconds),joint=suffixes.includes(null)?null:Math.min(...suffixes);
 const m={provenSuffixSeconds:joint,requiredSeconds:req,reportedCurrentImpactCount:x.point.count,...handoffMetrics(x)};
 if(x.point.observedAt>x.asOf)return unknown("as_of_not_aligned","refresh_required",m,gates);
 if(x.asOf-x.point.observedAt>x.policy.maxSnapshotAgeSeconds)return unknown("snapshot_stale","refresh_required",m,gates);
 if(x.point.observedAt!==x.asOf||(x.point.collectionFinishedAt!==undefined&&x.point.collectionFinishedAt!==x.asOf))return unknown("as_of_not_aligned","refresh_required",m,gates);
 if(x.point.coverage==="complete"&&x.point.count>0)return supported("current_impact_reported","hold",{...m,confirmedBlocker:true,conditionalReviewAt:null},gates);
 if(x.point.coverage!=="complete"||x.requiredServices.some(s=>!x.point.rows.some(z=>z.service===s&&z.state==="not_impacted")))return unknown("member_current_status_unobserved","verify_current_membership",m,gates);
 const missingPriorImpact=pd.filter(g=>!g.priorImpact).map(g=>g.gate.slice(3));
 if(x.policy.requirePriorImpact&&missingPriorImpact.length)return unknown("prior_impact_unproven","verify_recovery_transition",{...m,missingPriorImpact,conditionalReviewAt:null},gates);
 m.conditionalReviewAt=null;
 if(joint!==null){m.shortfallSeconds=Math.max(0,req-joint);if(!suffixes.includes(0))m.conditionalReviewAt=x.asOf+m.shortfallSeconds;}
 if(suffixes.includes(0))return supported("required_gate_impacted","hold",{...m,confirmedBlocker:true},gates);
 if(joint!==null&&joint>=req)return supported("stable_interval_proven","eligible_for_human_review",m,gates);
 if(gates.some(g=>g.knownImpact))return supported("stable_interval_too_short","hold",m,gates);
 return unknown("recovery_gap","hold_and_verify",m,gates,gates.filter(g=>g.blocker?.state==="unknown").map(g=>g.gate));
}

export { analyzeClosure, validCore, validHistory, validMonitor, handoffMetrics };
