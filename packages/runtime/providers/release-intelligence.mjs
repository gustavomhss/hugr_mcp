// REL/1 isolated deterministic candidate. No IO, credentials, or mutation.
export function analyzeRelease(candidate, x) {
  // Inputs are bounded, host-projected evidence, never MCP arguments.
  const sorted = xs => [...xs].sort();
  const int = (n, min=0, max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n>=min && n<=max;
  const label = v => typeof v==="string" && v.length>0 && v.length<=256 && !/[\x00-\x1f]/.test(v);
  const sha = v => typeof v==="string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(v);
  const distinct = (xs, f) => new Set(xs.map(f)).size===xs.length;
  const array = (xs, min, max) => Array.isArray(xs) && xs.length>=min && xs.length<=max;
  const percentage = (n,d) => d ? Number((BigInt(n)*10000n+BigInt(d)/2n)/BigInt(d))/100 : null;
  const finish = (state,reason,action,metrics={}) => ({...metrics,state,reason,action,releaseApproved:false,remediationExecuted:false,causality:"not_established"});
  const invalid = reason => finish("invalid",reason,null);
  const unknown = (reason,action,metrics={}) => finish("inconclusive",reason,action,metrics);
  const missing = (s, action, metrics={}) => s==="complete" ? null : s==="partial"||s==="conflicting_duplicate"
    ? unknown("mandatory_source_incomplete",action,metrics)
    : s==="scope_mismatch" ? unknown("mandatory_source_scope_mismatch","verify_source_scope",metrics)
    : s==="stale" ? unknown("mandatory_source_stale","recapture_obligation_evidence",metrics)
    : unknown("mandatory_source_unavailable",s==="denied"||s==="access_denied"?"verify_authorized_read":s==="rate_limited"?"review_rate_limit":"review_collection_failure",metrics);
  const age = (at,max=120) => int(at)&&at<=x.observedAt&&x.observedAt-at<=max;
  const requiredValid = r => array(r,1,24)&&distinct(r,q=>q?.checkId)&&r.every(q=>q&&label(q.checkId)&&int(q.budgetSeconds,0,86400)&&typeof q.hardBudget==="boolean");
  const scopeValid = s => s&&["service","environment","mappingRef","planRef"].every(k=>label(s[k]));
  const checks = (runs, dep, required, cutoff, historical=false) => {
    if(!array(runs,0,128)||!distinct(runs,r=>r?.id)||runs.some(r=>!r||r.deployment!==dep||!label(r.id)||!int(r.createdAtMs)||!["completed","queued","running"].includes(r.status)||
        r.startedAtMs!=null&&(!int(r.startedAtMs)||r.startedAtMs<r.createdAtMs)||
        r.completedAtMs!=null&&(!int(r.completedAtMs)||r.completedAtMs<(r.startedAtMs??r.createdAtMs))||
        r.status!=="completed"&&(r.completedAtMs!=null||r.conclusion!=null))) return null;
    const rows = required.map(q=>{
      const choices=runs.filter(r=>r.checkId===q.checkId&&r.createdAtMs<cutoff).sort((a,b)=>b.createdAtMs-a.createdAtMs);
      const r=choices[0];
      if(!r)return {check:q.checkId,state:"pending",result:"missing",overBudget:false};
      if(choices[1]?.createdAtMs===r.createdAtMs)return {check:q.checkId,state:"ambiguous",result:"ambiguous",overBudget:false};
      if(r.status==="completed"&&(!int(r.completedAtMs)||r.completedAtMs>=cutoff)){
        return {check:q.checkId,state:historical?"ambiguous":"pending",result:"unknown_at_cutoff",overBudget:false};
      }
      const elapsed=int(r.startedAtMs)&&int(r.completedAtMs)?r.completedAtMs-r.startedAtMs:null;
      const overBudget=elapsed!==null&&elapsed>q.budgetSeconds*1000;
      let state="pending";
      const result=r.status==="completed"?r.conclusion??"unknown":r.status;
      if(result==="succeeded")state=q.hardBudget&&elapsed===null?"ambiguous":q.hardBudget&&overBudget?"failed":"satisfied";
      else if(["failed","canceled","timeout","skipped","neutral"].includes(result))state="failed";
      return {check:q.checkId,state,result,overBudget,run:r.id,createdAtMs:r.createdAtMs,completedAtMs:r.completedAtMs??null,elapsedMs:elapsed};
    }).sort((a,b)=>a.check<b.check?-1:a.check>b.check?1:0);
    const names=s=>rows.filter(r=>r.state===s).map(r=>r.check);
    return {rows,satisfied:names("satisfied").length,failed:names("failed"),pending:names("pending"),ambiguous:names("ambiguous"),overBudget:rows.filter(r=>r.overBudget).map(r=>r.check)};
  };
  if(!x||!scopeValid(x.scope))return invalid("missing_scope");
  const {start,end}=x.window??{};
  if(!int(start)||!int(end)||start>=end||!int(x.cutoff,end)||!int(x.observedAt,x.cutoff))return invalid("invalid_window");
  if(x.mappingVerified!==true||x.policyEffective!==true)return invalid("invalid_mapping_or_policy");
  const s=x.sourceStatus??{};
  if(candidate==="REL-01"){
    if(!requiredValid(x.required)||!x.approved||!x.expectedCandidate||!sha(x.approved.sha)||!sha(x.expectedCandidate.sha)||!label(x.approved.deployment)||!label(x.expectedCandidate.deployment)||x.approved.deployment===x.expectedCandidate.deployment)return invalid("invalid_policy");
    const empty={satisfiedPercent:null};
    for(const k of ["references","checks","policy"]){const fail=missing(s[k],k==="checks"?"verify_check_coverage":"recapture_references",empty);if(fail)return fail;}
    const f=x.references?.first,l=x.references?.last;
    if(!f||!l||!int(f.stage)||!int(l.stage)||typeof f.percent!=="number"||typeof l.percent!=="number"||f.percent<0||f.percent>100||l.percent<0||l.percent>100||!label(f.canary)||!label(f.stable)||!label(l.canary)||!label(l.stable))return unknown("identity_unproved","verify_identity",empty);
    if(!age(f.at,x.maxAgeSeconds??120)||!age(l.at,x.maxAgeSeconds??120)||l.at<f.at||l.at-f.at>(x.maxCaptureSkewSeconds??60))return unknown("stale_or_skewed_snapshot","recapture_references",empty);
    const changed=["stage","percent","canary","stable","alias"].filter(k=>f[k]!==l[k]);
    if(changed.length)return unknown("snapshot_changed","recapture_references",{changed,...empty});
    const tri=(a,b)=>a==null||b==null?null:a===b;
    const details=x.deploymentDetails??{};
    const identity=(id,expected)=>{const d=details[id];return {sameDeployment:tri(id,expected.deployment),sameRevision:d?.scopeVerified===true?tri(d.sha,expected.sha):null,sameEnvironment:d?.scopeVerified===true?tri(d.environment,expected.environment):null};};
    const refs={stage:identity(f.stable,x.approved),alias:identity(f.alias,x.approved),candidate:identity(f.canary,x.expectedCandidate)};
    const referenceConflicts=["stage","alias","candidate"].filter(k=>Object.values(refs[k]).includes(false));
    if(f.stage!==x.expectedCandidate.stage&&!referenceConflicts.includes("candidate"))referenceConflicts.push("candidate");
    const c=checks(x.checkRuns,x.expectedCandidate.deployment,x.required,x.cutoff*1000);
    if(!c)return unknown("mandatory_source_incomplete","verify_check_coverage",empty);
    const m={...c,requiredCount:x.required.length,observedPassed:x.checkRuns.filter(r=>r.status==="completed"&&r.conclusion==="succeeded"&&r.completedAtMs<x.cutoff*1000).length,aliasSameDeployment:refs.alias.sameDeployment,aliasSameRevision:refs.alias.sameRevision,referenceConflicts,referenceChecks:refs,satisfiedPercent:c.ambiguous.length?null:percentage(c.satisfied,x.required.length)};
    if(Object.values(details).some(d=>d?.scopeVerified!==true))return unknown("mandatory_source_scope_mismatch","verify_source_scope",m);
    if(referenceConflicts.length)return finish("contradiction","stable_reference_mismatch","review_reference",m);
    if(Object.values(refs).some(r=>Object.values(r).some(v=>v===null)))return unknown("identity_unproved","verify_identity",m);
    if(c.failed.length)return finish("failed","required_check_unsatisfied","review_failed_check",m);
    if(c.ambiguous.length)return unknown("ambiguous_latest_check","verify_check_order",m);
    if(c.pending.length)return finish("pending","required_result_pending","await_required_result",m);
    return finish("supported","references_and_checks_supported","continue_human_traffic_review",m);
  }
  if(candidate==="REL-02"){
    const empty={retry:null,recoveryPercent:null,retryCoveragePercent:null};
    if(!requiredValid(x.required)||!sha(x.sha)||!label(x.repository)||!label(x.failedDeployment)||x.target!=="production")return invalid("invalid_policy");
    const unavailable=missing(s.history,"verify_history_coverage",empty);if(unavailable)return unavailable;
    if(x.retentionAttested!==true)return unknown("mandatory_source_incomplete","verify_history_coverage",empty);
    if(!array(x.attempts,1,48)||!distinct(x.attempts,r=>r?.deployment)||x.attempts.some(r=>!r||!label(r.deployment)||!sha(r.sha)||!int(r.outcomeAtMs)||r.scopeVerified!==true||r.repository!==x.repository||!["production","preview","staging"].includes(r.target)))return unknown("history_scope_conflict","verify_history_scope",empty);
    const within=r=>r.outcomeAtMs>=start*1000&&r.outcomeAtMs<end*1000&&r.outcomeAtMs<x.cutoff*1000;
    const f=x.attempts.find(r=>r.deployment===x.failedDeployment&&r.sha===x.sha&&r.target===x.target&&r.outcome==="ERROR"&&within(r));
    if(!f)return unknown("original_failure_unproved","verify_history_scope",empty);
    const later=x.attempts.filter(r=>r.outcomeAtMs>f.outcomeAtMs&&within(r)&&r.target===x.target);
    const peers=later.filter(r=>r.sha===x.sha).sort((a,b)=>b.outcomeAtMs-a.outcomeAtMs);
    const otherRevisionReadyCount=later.filter(r=>r.sha!==x.sha&&r.outcome==="READY").length;
    const r=peers[0];if(!r)return finish("pending","no_same_revision_retry","await_comparable_attempt",{...empty,otherRevisionReadyCount});
    if(peers[1]?.outcomeAtMs===r.outcomeAtMs)return unknown("ambiguous_retry","verify_attempt_order",empty);
    const m={...empty,retry:r.deployment,otherRevisionReadyCount,attemptLagMs:r.outcomeAtMs-f.outcomeAtMs};
    if(r.outcome!=="READY")return finish("pending","retry_not_ready","review_latest_attempt",m);
    for(const key of ["policy","checksF","checksR"]){const fail=missing(s[key],"verify_check_coverage",m);if(fail)return fail;}
    if(x.policySemanticsAttested!==true||!label(x.policyRef)||x.policyAtF!==x.policyRef||x.policyAtR!==x.policyRef)return unknown("policy_not_comparable","verify_policy_identity",m);
    const cf=checks(x.checkRuns?.[f.deployment],f.deployment,x.required,f.outcomeAtMs,true),cr=checks(x.checkRuns?.[r.deployment],r.deployment,x.required,x.cutoff*1000);
    if(!cf||!cr)return unknown("mandatory_source_incomplete","verify_check_coverage",m);
    if(cf.ambiguous.length||cr.ambiguous.length)return unknown("ambiguous_required_check","verify_check_order",{...m,originalChecks:cf.rows,retryChecks:cr.rows});
    const before=sorted([...cf.failed,...cf.pending]),after=sorted([...cr.failed,...cr.pending]);
    const remainingPrior=before.filter(k=>after.includes(k)),newDeficits=after.filter(k=>!before.includes(k));
    const recovered=before.length-remainingPrior.length;
    const metrics={...m,originalChecks:cf.rows,retryChecks:cr.rows,priorDeficitCount:before.length,recoveredPriorCount:recovered,recoveryPercent:percentage(recovered,before.length),retrySatisfied:cr.satisfied,retryRequired:x.required.length,retryCoveragePercent:percentage(cr.satisfied,x.required.length),remainingPrior,newDeficits,retryDeficits:after};
    return after.length?finish("uncovered","retry_check_deficit","review_retry_deficits",metrics):finish("covered","retry_checks_covered","close_check_evidence_review_only",metrics);
  }
  if(candidate==="REL-06"){
    const empty={buckets:[],knownOutsideMinRequests:null,configMatchesPlanAtCapture:null};
    if(!int(x.period,60,3600)||x.period%60||start%x.period||end%x.period||(end-start)/x.period>48||!int(x.minTotal,1,1e12)||!int(x.toleranceBps,0,10000))return invalid("invalid_window");
    const fail=missing(s.aws,"review_collection_failure",empty)??missing(s.plan,"verify_approved_schedule",empty);if(fail)return fail;
    if(x.populationAttested!==true||x.versionMappingAttested!==true||x.reconcileTotal!==true||x.unit!=="final_request")return unknown("population_semantics_unproved","verify_counter_semantics",empty);
    if(!int(x.ingestionCompleteThrough,end))return unknown("measurement_not_closed","await_complete_measurement",empty);
    if(!array(x.buckets,0,48)||!distinct(x.buckets,b=>b?.at)||x.buckets.some(b=>!b||!int(b.at,start,end-1)||(b.at-start)%x.period||["a","b","total"].some(k=>b[k]!=null&&!int(b[k],0,1e12))||b.targetBps!=null&&!int(b.targetBps,0,10000)))return unknown("mandatory_source_incomplete","review_collection_failure",empty);
    const map=new Map(x.buckets.map(b=>[b.at,b]));
    const buckets=[];
    for(let at=start;at<end;at+=x.period){
      const b=map.get(at)??{at,a:null,b:null,total:null,targetBps:null};
      const row={...b,unaccounted:null,lowerPercent:null,upperPercent:null,highExcessMin:null,lowShortfallMin:null};
      const {a,b:B,total:t,targetBps:target}=b;
      if(a==null||B==null||t==null)row.status="missing";
      else{
        const u=t-a-B;row.unaccounted=u;
        if(u<0)row.status="conflict";
        else if(t===0)row.status="no_traffic";
        else{
          row.lowerPercent=percentage(B,t);row.upperPercent=percentage(B+u,t);
          if(t<x.minTotal)row.status="insufficient_volume";
          else if(target==null)row.status="no_target";
          else{
            const lo=Math.max(0,target-x.toleranceBps),hi=Math.min(10000,target+x.toleranceBps);
            const low=BigInt(B)*10000n,high=BigInt(B+u)*10000n,T=BigInt(t),L=BigInt(lo)*T,H=BigInt(hi)*T;
            row.status=low>H?"outside_high":high<L?"outside_low":low>=L&&high<=H?"within_bound":"attribution_ambiguous";
            row.highExcessMin=Math.max(0,B-Number(H/10000n));row.lowShortfallMin=Math.max(0,Number((L+9999n)/10000n)-(B+u));
          }
        }
      }
      buckets.push(row);
    }
    const outside=buckets.filter(b=>b.status.startsWith("outside_"));
    const m={...empty,buckets,ambiguousPeriods:buckets.filter(b=>b.status==="attribution_ambiguous").length,firstOutsideAt:outside[0]?.at??null,knownOutsideMinRequests:outside.reduce((a,b)=>a+b.highExcessMin+b.lowShortfallMin,0),crossSourceCompatible:null};
    if(buckets.some(b=>b.status==="conflict"))return unknown("counter_population_conflict","verify_counter_semantics",{...m,knownOutsideMinRequests:null});
    if(s.sentry==="complete"&&x.sentryPopulationEquivalentAttested===true){
      const c=x.sentryCounters;
      if(!array(c,1,48)||!distinct(c,r=>r?.at)||c.some(r=>!r||!int(r.at)||!["a","b","total"].every(k=>int(r[k],0,1e12))||r.a+r.b!==r.total||!map.has(r.at)))return unknown("cross_source_population_conflict","reconcile_counter_sources",{...m,knownOutsideMinRequests:null});
      for(const r of c){const b=buckets.find(q=>q.at===r.at);if(b.unaccounted===null||b.unaccounted<0||b.total===0)continue;
        m.conditionalAwsBounds=[b.lowerPercent,b.upperPercent];
        if(r.total!==b.total||r.a<b.a||r.a>b.a+b.unaccounted||r.b<b.b||r.b>b.b+b.unaccounted)return unknown("cross_source_population_conflict","reconcile_counter_sources",{...m,crossSourceCompatible:false,knownOutsideMinRequests:null});
        m.crossSourceCompatible=true;
      }
    }
    if(outside.length)return finish("outside",buckets.length===1?"bound_"+outside[0].status:"one_or_more_bounds_outside","review_rollout_and_attribution",m);
    if(buckets.every(b=>b.status==="within_bound"))return finish("within","all_bounds_within_plan","continue_human_observation",m);
    const reasons=[["missing","missing_denominator","collect_independent_total"],["no_target","missing_target","verify_approved_schedule"],["no_traffic","no_traffic","await_measurable_traffic"],["insufficient_volume","insufficient_volume","await_measurable_traffic"],["attribution_ambiguous","attribution_ambiguous","verify_attribution"]];
    const [,reason,action]=reasons.find(([k])=>buckets.some(b=>b.status===k))??["","measurement_not_closed","await_complete_measurement"];
    return unknown(reason,action,m);
  }
  if(candidate==="REL-10"){
    const nodes=x.nodes,selectors=x.selectors??{},families={migration_record:"migration",flag_default:"flag",worker_binding:"worker",build_key:"build"},providers={migration_record:"supabase",flag_default:"vercel",worker_binding:"cloudflare",build_key:"vercel"};
    if(!array(nodes,2,12)||!distinct(nodes,n=>n?.id)||nodes.some(n=>!n||!label(n.id)||!Object.hasOwn(families,n.kind)||!label(n.selectorRef)||!n.expected||!array(n.requires,0,4)||!distinct(n.requires,k=>k)))return invalid("invalid_dependency_graph");
    const by=new Map(nodes.map(n=>[n.id,n]));const ancestors=new Map();
    function visit(id,stack=[]){if(stack.includes(id)||!by.has(id))throw Error("graph");if(ancestors.has(id))return ancestors.get(id);const all=new Set();for(const p of by.get(id).requires){all.add(p);for(const a of visit(p,[...stack,id]))all.add(a);}ancestors.set(id,all);return all;}
    try{for(const n of nodes)visit(n.id);}catch{return invalid("invalid_dependency_graph");}
    if(!nodes.some(n=>n.requires.length)||new Set(nodes.map(n=>providers[n.kind])).size<2||new Set(nodes.map(n=>n.selectorRef)).size>3)return invalid("invalid_dependency_graph");
    if(nodes.some(n=>!selectors[n.selectorRef]||selectors[n.selectorRef].authorized!==true||selectors[n.selectorRef].releaseMappingAttested!==true||selectors[n.selectorRef].provider!==providers[n.kind]||selectors[n.selectorRef].environment!==x.scope.environment))return invalid("unauthorized_selector");
    const key=n=>n.expected.version??n.expected.slug??n.expected.name??n.expected.key;
    if(!distinct(nodes,n=>JSON.stringify([n.kind,n.selectorRef,key(n)])))return invalid("invalid_dependency_graph");
    const no={nodeStates:null,required:null,matched:null,different:null,unknown:null,frontier:null};
    const fail=missing(s.identity,"verify_source_scope",no);if(fail)return fail;
    const r=x.release,o=x.observedDeployment;
    if(!r||!sha(r.sha)||!label(r.deployment)||!label(r.repository)||!label(r.target))return invalid("invalid_policy");
    if(!o||o.scopeVerified!==true||!age(o.at))return unknown("identity_unproved","verify_identity",no);
    if(["deployment","repository","sha","target"].some(k=>o[k]!=null&&o[k]!==r[k]))return finish("contradiction","identity_mismatch","review_release_identity",no);
    if(["deployment","repository","sha","target"].some(k=>o[k]==null))return unknown("identity_unproved","verify_identity",no);
    let sourceFailure=null,receiptConflict=false;const nodeStates={};
    for(const n of [...nodes].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
      const f=families[n.kind],e=n.expected,v=x.observations?.[n.id],sel=selectors[n.selectorRef];
      let state="unknown";
      let status=s[f];
      if(status==="complete"&&v&&!age(v.at))status="stale";
      if(status!=="complete"){sourceFailure??=missing(status,"verify_source_scope");}
      else if(v){
        if(n.kind==="migration_record"){
          if(v.ref!==sel.ref||v.version!==e.version){sourceFailure??=unknown("mandatory_source_scope_mismatch","verify_source_scope");}
          else{
            const rec=v.negativeReceipt,negative=rec?.notApplied===true&&rec.ref===sel.ref&&rec.environment===sel.environment&&rec.version===e.version&&rec.capturedAt===v.at;
            if(v.listed===true&&negative)receiptConflict=true;
            else if(v.listed===false&&negative)state="different";
            else if(v.listed===true){if(e.requireContent===false)state="match";else if(e.requireContent===true&&e.hash?.basis===v.appliedHash?.basis&&typeof e.hash?.sha256==="string"&&typeof v.appliedHash?.sha256==="string")state=e.hash.sha256===v.appliedHash.sha256?"match":"different";}
          }
        }else if(n.kind==="flag_default"){
          if(v.deployment!==sel.deployment||v.deployment!==r.deployment||v.slug!==e.slug)sourceFailure??=unknown("mandatory_source_scope_mismatch","verify_source_scope");
          else if(v.listed===false&&v.manifestComplete===true)state=e.value==="absent"?"match":"different";
          else if(v.listed===true&&typeof v.defaultValue==="boolean")state=v.defaultValue===e.value?"match":"different";
        }else if(n.kind==="build_key"){
          if(v.deployment!==sel.deployment||v.deployment!==r.deployment||v.key!==e.key)sourceFailure??=unknown("mandatory_source_scope_mismatch","verify_source_scope");
          else if(v.buildSkipped===false&&v.keyListComplete===true&&typeof v.present==="boolean"&&typeof e.requiredPresence==="boolean")state=v.present===e.requiredPresence?"match":"different";
        }else if(n.kind==="worker_binding"){
          if(v.account!==sel.account||v.script!==sel.script||v.versionId!==sel.versionId||v.name!==e.name)sourceFailure??=unknown("mandatory_source_scope_mismatch","verify_source_scope");
          else if(label(v.declaredTarget)&&(v.kind!==e.kind||v.declaredTarget!==e.targetId))state="different";
          else if(v.manifestComplete===true&&v.declaredTarget===e.targetId&&v.kind===e.kind&&v.lookupStatus==="found"&&v.lookupTarget===e.targetId)state="match";
        }
      }
      nodeStates[n.id]=state;
    }
    const names=state=>Object.keys(nodeStates).filter(k=>nodeStates[k]===state).sort();
    const frontier=[],pendingFrontier=[],dependent=[];
    for(const id of sorted(by.keys())){const blockedBy=sorted(ancestors.get(id)).filter(a=>nodeStates[a]!=="match");if(blockedBy.length)dependent.push({node:id,blockedBy,localState:nodeStates[id]});else if(nodeStates[id]==="different")frontier.push(id);else if(nodeStates[id]==="unknown")pendingFrontier.push(id);}
    const m={nodeStates,required:nodes.length,matched:names("match").length,different:names("different").length,unknown:names("unknown").length,frontier,pendingFrontier,dependent,observedDifferences:names("different")};
    if(sourceFailure)return finish(sourceFailure.state,sourceFailure.reason,sourceFailure.action,m);
    if(m.different)return finish("contradiction","obligation_difference","review_obligation_frontier",m);
    if(m.unknown)return unknown("required_obligation_unknown",receiptConflict?"reconcile_obligation_evidence":"collect_missing_obligation_evidence",m);
    return finish("supported","selected_obligations_supported","continue_human_release_review",m);
  }
  return invalid("unsupported_candidate");
}
