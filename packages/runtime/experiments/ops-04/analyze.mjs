// OPS-04 isolated deterministic composition. No external effects.
function obj(x){return x!==null&&typeof x==="object"&&!Array.isArray(x);}

function int(x,min,max){return Number.isSafeInteger(x)&&x>=min&&x<=max;}

function time(x){return int(x,0,4102444799);}

function alias(x){return typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(x);}

function ref(x){return typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(x);}

function arr(x,max,min=0){return Array.isArray(x)&&x.length>=min&&x.length<=max;}

function unique(x){return new Set(x).size===x.length;}

function cmp(a,b){return a<b?-1:a>b?1:0;}

function range(x){return obj(x)&&time(x.start)&&time(x.end)&&x.start<x.end;}

function sameKey(a,b){return a.rule===b.rule&&a.channel===b.channel&&a.stage===b.stage;}

function ruleKey(x){return obj(x)&&alias(x.rule)&&alias(x.channel)&&int(x.stage,0,99)&&alias(x.version);}

function validCore(x){
 const s=x?.scope;
 return obj(x)&&range(s)&&[s.tenant,s.environment,s.service,s.policyId].every(alias)&&s.end-s.start<=14*86400&&time(x.asOf)&&x.asOf===s.end&&
 arr(s.authorizedAccounts,8,1)&&s.authorizedAccounts.every(alias)&&unique(s.authorizedAccounts)&&
 arr(s.authorizedTechnicalServices,1,1)&&s.authorizedTechnicalServices[0]===s.service&&obj(x.sourceStatus)&&
 alias(x.senderAccount)&&alias(x.groupingAccount)&&ruleKey(x.ruleKey)&&alias(x.groupingRevision)&&
 typeof x.crosswalkComplete==="boolean"&&typeof x.versionsComplete==="boolean"&&typeof x.groupingCohortComplete==="boolean"&&
 ["complete","partial"].includes(x.coverage)&&int(x.cadenceSeconds,1,4102444799)&&int(x.minimumHomogeneousGroups,1,26)&&
 x.pairBasis==="both_sends_inside_selected_window_and_revision"&&x.groupingBasis==="current_observed_parentage_reviewed_for_selected_cohort";
}

function validatePolicy(x){
 if(!x.versionsComplete||!arr(x.policyLedger,48,1)||x.policyLedger.some(p=>!range(p)||!ref(p.id)||!ruleKey(p)||!int(p.cadenceSeconds,1,4102444799))||
 !unique(x.policyLedger.map(p=>p.id)))return null;
 const rows=x.policyLedger.filter(p=>sameKey(p,x.ruleKey)&&p.start<x.scope.end&&p.end>x.scope.start).sort((a,b)=>a.start-b.start||a.end-b.end||cmp(a.id,b.id));
 if(!rows.length||!unique(rows.map(p=>p.version)))return null;
 // Require an unambiguous policy over the selected window, even if no sends
 // happened. A revision cannot disappear and reappear under one identifier.
 let cursor=x.scope.start;
 for(const p of rows){
  const start=Math.max(p.start,x.scope.start),end=Math.min(p.end,x.scope.end);
  if(start!==cursor)return null;
  cursor=end;
 }
 const selected=rows.find(p=>p.version===x.ruleKey.version);
 if(cursor!==x.scope.end||!selected||selected.cadenceSeconds!==x.cadenceSeconds)return null;
 return rows;
}

function bindingStatus(x){
 if(!x.crosswalkComplete||!arr(x.incidentBindings,26))return "incident_binding_missing";
 const a=x.incidentBindings;
 if(a.some(b=>!obj(b)||![b.incident,b.pdGroup,b.senderIncident].every(alias)||
  b.senderAccount!==x.senderAccount||b.groupingAccount!==x.groupingAccount))return "incident_binding_conflict";
 if(!unique(a.map(b=>b.incident))||!unique(a.map(b=>b.pdGroup))||!unique(a.map(b=>b.senderIncident)))return "incident_binding_conflict";
 return null;
}

function groupStatus(x){
 const bound=x.evaluatedAt??x.asOf;
 if(!time(bound)||bound<x.asOf||!x.groupingCohortComplete||!arr(x.groups,26)||!unique(x.groups.map(g=>g?.incident))||
 x.groups.some(g=>!obj(g)||!alias(g.incident)||g.reviewed!==true||!["mixed","homogeneous"].includes(g.state)||
  g.groupingRevision!==x.groupingRevision||!time(g.parentageAt)||g.parentageAt<x.asOf||g.parentageAt>bound))return "review_coverage_incomplete";
 return null;
}

function sendValid(s){
 return obj(s)&&ref(s.id)&&alias(s.incident)&&ruleKey(s)&&time(s.at)&&int(s.subsecondNanos,0,999999999);
}

function dedupSends(rows){
 if(!arr(rows,48)||!rows.every(sendValid))return null;
 const map=new Map();
 for(const s of rows){
  const old=map.get(s.id);
  if(old&&["incident","at","subsecondNanos","rule","channel","stage","version"].some(k=>old[k]!==s[k]))return null;
  map.set(s.id,s);
 }
 return [...map.values()].sort((a,b)=>a.at-b.at||a.subsecondNanos-b.subsecondNanos||cmp(a.id,b.id));
}

function verdict(state,reason,action,metrics={},witnesses=[],groups=[],gaps=[]){
 return {version:1,candidate:"OPS-04",state,reason,action,metrics,witnesses,groups,gaps,causality:"not_established",
  limitations:["Observed sender records are not delivery, human ACK, fatigue, or necessity.","Pairs include only sends within the selected window and the same effective rule revision.","Grouping refers to reviewed observed parentage at acquisition, not historical parentage at send time.","No notification, suppression, escalation, or rule change is executed."]};
}

function analyzeCadence(x){
 if(!obj(x)||!obj(x.scope))return verdict("invalid","missing_scope",null);
 if(!validCore(x))return verdict("invalid","invalid_config",null);
 const unknown=(reason,action,gaps=[])=>verdict("inconclusive",reason,action,{},[],[],gaps);
 const codes=["access_denied","rate_limited","timeout","unavailable","pagination_incomplete","scope_mismatch","invalid_observation","invalid_response","upstream_failed","read_limit","response_too_large","not_configured","not_found","evidence_stale","invalid_config","partial"];
 for(const source of ["sender","grouping"])if(x.sourceStatus[source]!=="complete")return unknown("required_source_"+(codes.includes(x.sourceStatus[source])?x.sourceStatus[source]:"unavailable"),"verify_required_source",[source]);
 if(!x.scope.authorizedAccounts.includes(x.senderAccount)||!x.scope.authorizedAccounts.includes(x.groupingAccount))return unknown("required_source_scope_mismatch","verify_required_source");
 if(x.coverage!=="complete")return unknown("sender_coverage_incomplete","verify_sender_evidence");
 const bind=bindingStatus(x);
 if(bind)return unknown(bind,"verify_identity");
 const policies=validatePolicy(x);
 if(!policies)return unknown("policy_version_unverified","verify_policy_version");
 const groupError=groupStatus(x);
 if(groupError)return unknown(groupError,"verify_review_labels");
 const sends=dedupSends(x.sends);
 if(!sends)return unknown("conflicting_send_identity","verify_sender_evidence");
 const binds=new Map(x.incidentBindings.map(b=>[b.incident,b])),groups=new Map(x.groups.map(g=>[g.incident,g]));
 const byIncident=new Map();
 for(const s of sends){
  if(s.at<x.scope.start||s.at>=x.scope.end||!sameKey(s,x.ruleKey))continue;
  const p=policies.filter(p=>p.start<=s.at&&s.at<p.end);
  if(p.length!==1||p[0].version!==s.version)return unknown("policy_version_unverified","verify_policy_version",[s.id]);
  if(s.version!==x.ruleKey.version)continue;
  if(!binds.has(s.incident))return unknown("incident_binding_missing","verify_identity",[s.id]);
  if(!groups.has(s.incident))return unknown("review_coverage_incomplete","verify_review_labels",[s.incident]);
  const rows=byIncident.get(s.incident)??[];rows.push(s);byIncident.set(s.incident,rows);
 }
 let earlySendCount=0,eligibleHomogeneousGroups=0,homogeneousGroupsWithEarly=0,mixedGroupsWithEarly=0;
 const witnesses=[],summaries=[];
 for(const [incident,rows] of [...byIncident].sort((a,b)=>cmp(a[0],b[0]))){
  const g=groups.get(incident);let early=0;
  if(g.state==="homogeneous")eligibleHomogeneousGroups++;
  for(let i=1;i<rows.length;i++){
    const previous=rows[i-1],next=rows[i];
    let elapsedSeconds=next.at-previous.at,elapsedNanos=next.subsecondNanos-previous.subsecondNanos;
    if(elapsedNanos<0){elapsedSeconds--;elapsedNanos+=1000000000;}
    if(elapsedSeconds<x.cadenceSeconds){
      early++;witnesses.push({incident,groupState:g.state,previous:previous.id,later:next.id,elapsedSeconds,elapsedNanos,thresholdSeconds:x.cadenceSeconds,policyVersion:x.ruleKey.version,groupingRevision:g.groupingRevision,parentageAt:g.parentageAt});
    }
  }
  earlySendCount+=early;
  if(early){if(g.state==="mixed")mixedGroupsWithEarly++;else homogeneousGroupsWithEarly++;}
  summaries.push({incident,state:g.state,sendCount:rows.length,earlySendCount:early,parentageAt:g.parentageAt});
 }
 // Stable group order and time order give reproducible bounded evidence.
 const metrics={earlySendCount,eligibleHomogeneousGroups,homogeneousGroupsWithEarly,mixedGroupsWithEarly,
   earlyGroupShare:eligibleHomogeneousGroups?homogeneousGroupsWithEarly/eligibleHomogeneousGroups:null,
   selectedSendCount:[...byIncident.values()].reduce((n,v)=>n+v.length,0),eligibleGroupCount:summaries.length,
   omittedWitnesses:Math.max(0,witnesses.length-12)};
 const supported=(r,a)=>verdict("supported",r,a,metrics,witnesses.slice(0,12),summaries);
 if(mixedGroupsWithEarly)return supported("mixed_group_early_send","review_grouping_first");
 if(homogeneousGroupsWithEarly>=x.minimumHomogeneousGroups)return supported("homogeneous_early_send_pattern","review_cadence");
 if(homogeneousGroupsWithEarly)return supported("single_eligible_homogeneous_group_with_early","collect_more_evidence");
 return supported("no_early_send_in_cohort","review_other_hypotheses");
}

export { analyzeCadence, validCore, validatePolicy, bindingStatus };
