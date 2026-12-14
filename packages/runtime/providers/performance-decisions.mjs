// MIT. Experimental PERF/1 decisions. Pure, scoped, no provider access.
// Frozen design fixtures are independent expected results; callers validate host sources.

function invalid(reason){return result("invalid",reason,null)}

function result(state,reason,action,metrics={}){return {state,reason,action,metrics}}

function isInt(n,min=0,max=Number.MAX_SAFE_INTEGER){return Number.isSafeInteger(n)&&n>=min&&n<=max}

function isAlias(s){return typeof s==="string"&&/^[A-Za-z0-9_.-]{1,64}$/.test(s)}

function isObject(o){return o!==null&&typeof o==="object"&&!Array.isArray(o)}

function interval(r){return isObject(r)&&isInt(r.start,0,253402300799)&&isInt(r.end,1,253402300799)&&r.start<r.end}

function contains(rows,t){return rows.some(r=>r.start<=t&&t<r.end)}

function validObservations(o){return isObject(o)&&isAlias(o.monitor)&&typeof o.interruptionsComplete==="boolean"&&["coverage","interruptions"].every(k=>Array.isArray(o[k])&&o[k].length<=64&&o[k].every(interval))}

function unique(a){return new Set(a).size===a.length}

function sum(a){return a.reduce((s,n)=>{const v=s+n;if(!Number.isSafeInteger(v))throw Error("overflow");return v},0)}

function compareId(a,b){return a<b?-1:a>b?1:0}

function stateAt(o,t){if(!o||!contains(o.coverage,t))return null;if(contains(o.interruptions,t))return false;return o.interruptionsComplete?true:null}

function segmentCuts(w,...sources){const points=[w.start,w.end];for(const o of sources.filter(Boolean))for(const r of [...o.coverage,...o.interruptions]){if(r.start>w.start&&r.start<w.end)points.push(r.start);if(r.end>w.start&&r.end<w.end)points.push(r.end)}return [...new Set(points)].sort((a,b)=>a-b)}

function measuredBounds(w,primary,secondary){let low=0,high=0;const cuts=segmentCuts(w,primary,secondary);for(let i=0;i+1<cuts.length;i++){const t=cuts[i],len=cuts[i+1]-t,p=stateAt(primary,t),q=stateAt(secondary,t);if(p!==null&&q!==null&&p!==q)return null;const s=p??q;if(s===false){low+=len;high+=len}else if(s===null)high+=len}return [low,high]}

function availability(o){
 if(o.requiredFailure)return result("indeterminate","required_source_unavailable","restore_observation");
 if(!Array.isArray(o.windows)||o.windows.length!==2||!o.windows.every(w=>interval(w)&&validObservations(w.observations)))return invalid("invalid_comparison_windows");
 const [b,a]=o.windows,len=b.end-b.start,M=o.policy?.minimumImprovementSeconds;
 if(len>86400||a.end-a.start!==len||a.start!==b.end||!isInt(M,0,len))return invalid("invalid_comparison_windows");
 if(b.observations.monitor!==a.observations.monitor)return invalid("primary_monitor_mismatch");
 if(o.secondary?.mappingVerified&&(!isAlias(o.secondary.predicate)||!Array.isArray(o.secondary.windows)||o.secondary.windows.length>2||!o.secondary.windows.every(w=>interval(w)&&validObservations(w.observations)&&o.windows.some(v=>v.start===w.start&&v.end===w.end)&&w.observations.monitor!==b.observations.monitor)||!unique(o.secondary.windows.map(w=>w.start))))return invalid("invalid_secondary_observations");
 const bounds=o.windows.map(w=>measuredBounds(w,w.observations,o.secondary?.mappingVerified?o.secondary.windows.find(q=>q.start===w.start&&q.end===w.end)?.observations:null));
 if(bounds.includes(null))return result("indeterminate","conflicting_observations","reconcile_monitors");
 const [p,q]=bounds,delta=[q[0]-p[1],q[1]-p[0]],metrics={beforeBoundsSeconds:p,afterBoundsSeconds:q,deltaBoundsSeconds:delta};
 if(o.secondary&&!o.secondary.mappingVerified)metrics.ignoredSecondary=true;
 if(delta[1]<-M)return result("improved","strict_separation","report_bounded_improvement",metrics);
 if(delta[0]>M)return result("worse","strict_separation","continue_incident_review",metrics);
 if(delta[0]>=-M&&delta[1]<=M)return result("no_material_change","bounds_within_margin","report_no_material_change",metrics);
 return result("indeterminate","overlapping_bounds","restore_observation",metrics)
}

function decimalMicro(n){
 if(typeof n!=="number"||!Number.isFinite(n)||n<0||n>Number.MAX_SAFE_INTEGER)throw Error("invalid decimal");
 const m=/^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(n));if(!m)throw Error("invalid decimal");
 const digits=BigInt(m[1]+(m[2]??"")),exp=6+Number(m[3]??0)-(m[2]?.length??0);
 if(exp>=0)return digits*10n**BigInt(exp);
 const divisor=10n**BigInt(-exp);if(digits%divisor!==0n)throw Error("unsupported precision");return digits/divisor
}

function displayMicro(n){const v=Number(n)/1e6;if(!Number.isFinite(v)||v>Number.MAX_SAFE_INTEGER||decimalMicro(v)!==n)throw Error("lossy output");return v}

function latency(o){
 const abstain=(reason,action="collect_comparable_windows")=>result("indeterminate",reason,action);
 if(!o.coverageComplete||o.requiredFailure)return abstain("required_source_unavailable");
 if(!o.metric?.basisVerified)return abstain("unverified_sample_basis","verify_measurement_contract");
 if(!o.calendarVerified)return abstain("unverified_calendar","verify_reference_calendar");
 if(o.metric.unit!=="Milliseconds")return invalid("invalid_metric_unit");
 const p=o.policy,period=o.metric.periodSeconds,slots=o.periods;
 if(!p||!isInt(period,60,3600)||period%60||!isInt(slots,2,24)||!isInt(o.currentStart)||o.currentStart%period||!isInt(p.minSamples,1,1e12)||!isInt(p.loadTolerancePpm,0,1000000)||!isInt(p.minReferenceDays,3,6)||typeof p.minExcessSampleMs!=="number"||p.minExcessSampleMs<=0||!Array.isArray(o.current)||!Array.isArray(o.references)||o.references.length<3||o.references.length>6)return invalid("invalid_latency_policy");
 if(!o.current.every(isObject)||!o.references.every(r=>isObject(r)&&Array.isArray(r.points)&&r.points.every(isObject)))return invalid("invalid_metric_point");
 const starts=o.references.map(r=>r.start);
 if(!unique(o.current.map(r=>r.at))||o.references.some(r=>!unique(r.points.map(p=>p.at))))return invalid("duplicate_slot");
 if(!unique(starts))return invalid("duplicate_reference_window");
 const sorted=[...starts].sort((a,b)=>a-b),span=period*slots;
 if(sorted.some((s,i)=>!isInt(s)||s%period||s+span>o.currentStart-span||(i&&s<sorted[i-1]+span)))return invalid("invalid_reference_windows");
 const grid=start=>Array.from({length:slots},(_,i)=>start+i*period);
 const matchGrid=(rows,start)=>rows.length===slots&&grid(start).every(t=>rows.some(r=>r.at===t));
 if(!matchGrid(o.current,o.currentStart))return abstain("incomplete_grid");
 if(o.references.some(r=>!matchGrid(r.points,r.start)))return abstain("incomplete_reference_grid");
 try{
  const threshold=decimalMicro(p.minExcessSampleMs),bs=[];
  for(const at of grid(o.currentStart)){
   const cur=o.current.find(r=>r.at===at),refs=o.references.map(r=>r.points.find(q=>q.at===r.start+at-o.currentStart));
   if(![cur,...refs].every(r=>isInt(r.n,1,1e12)&&typeof r.meanMs==="number"&&Number.isFinite(r.meanMs)&&r.meanMs>=0))return invalid("invalid_metric_point");
   const cm=decimalMicro(cur.meanMs);const eligible=refs.filter(r=>r.n>=p.minSamples&&BigInt(Math.abs(r.n-cur.n))*1000000n<=BigInt(p.loadTolerancePpm)*BigInt(cur.n));
   // Check the precision of every selected point, not only those that win.
   for(const r of refs)decimalMicro(r.meanMs);
   if(cur.n<p.minSamples||eligible.length<p.minReferenceDays)return abstain("insufficient_matched_references");
   const values=eligible.map(r=>{const delta=cm-decimalMicro(r.meanMs);return BigInt(cur.n)*(delta>0n?delta:0n)}).sort((a,b)=>a<b?-1:a>b?1:0);
   bs.push({at,lo:values[0],hi:values.at(-1)});
  }
  const maxL=bs.reduce((a,r)=>a>r.lo?a:r.lo,0n),maxU=bs.reduce((a,r)=>a>r.hi?a:r.hi,0n);
  const metrics=leaders=>({boundsSampleMs:bs.map(r=>[r.at,displayMicro(r.lo),displayMicro(r.hi)]),possibleLeaders:leaders});
  if(maxU===0n)return result("no_excess","all_upper_bounds_zero","no_priority_from_this_metric",metrics([]));
  if(maxU<threshold)return result("no_material_excess","all_upper_bounds_below_threshold","no_priority_from_this_metric",metrics([]));
  const win=bs.find(r=>r.lo>=threshold&&bs.every(q=>r===q||r.lo>q.hi));
  if(win)return result("prioritize","strictly_dominant_interval","inspect_ranked_interval",metrics([win.at]));
  const floor=maxL>threshold?maxL:threshold;
  return result("ambiguous",maxL<threshold?"materiality_unresolved":"overlapping_scenarios","inspect_shortlist",metrics(bs.filter(r=>r.hi>=floor).map(r=>r.at)));
 }catch{return invalid("unsupported_numeric_precision")}
}

function recovery(o){
 const missing=(reason="required_source_unavailable",action="restore_observation")=>result("indeterminate",reason,action);
 if(o.requiredFailure==="stale")return missing("stale_evidence");
 if(o.requiredFailure||!o.serviceMonitor)return missing();
 if(!o.serviceMonitor.mappingVerified)return missing("service_monitor_scope_unverified","verify_monitor_mapping");
 if(!o.inventory?.complete||o.inventory.kind!=="historical")return missing("historical_membership_missing","collect_membership_history");
 const k=o.policy?.stableMinutes,min=o.policy?.minMembers;
 if(!isInt(o.periods,1,12)||o.periodSeconds!==60||!isInt(o.gridStart)||o.gridStart%60||!isInt(k,1,o.periods)||!isInt(min,1,6))return invalid("invalid_recovery_policy");
 if(!Array.isArray(o.checks)||!o.checks.length||!unique(o.checks)||!o.checks.every(v=>["system","guest","storage"].includes(v))||!Array.isArray(o.health)||o.health.length>18||!Array.isArray(o.inventory.members)||o.inventory.members.length>6||!validObservations(o.serviceMonitor.observations))return invalid("invalid_recovery_input");
 const end=o.gridStart+60*o.periods,tail=end-k*60,mem=o.inventory.members;
 if(!isInt(o.inventory.selectedAt,end)||!mem.every(m=>isObject(m)&&isAlias(m.instance)&&Array.isArray(m.intervals)&&m.intervals.length>=1&&m.intervals.length<=6&&m.intervals.every((r,i)=>interval(r)&&r.start>=o.gridStart&&r.end<=end&&r.start%60===0&&r.end%60===0&&(!i||r.start>=m.intervals[i-1].end)))||!unique(mem.map(m=>m.instance)))return invalid("membership_conflict");
 if(!o.health.every(r=>isObject(r)&&mem.some(m=>m.instance===r.instance)&&o.checks.includes(r.check)&&Array.isArray(r.timeline)&&r.timeline.length===o.periods&&r.timeline.every(s=>["ok","failed","stopped","outside_group","missing","unknown","conflict"].includes(s))))return invalid("invalid_recovery_input");
 if(!unique(o.health.map(r=>r.instance+"|"+r.check)))return invalid("duplicate_member_check");
 const exits=new Set();let prior=false,failed=false,unknown=false,conflict=false,healthy=0,floor=false;
 for(const m of mem){let inPrevious=false,lastFail=false;
  for(let i=0;i<o.periods;i++){
   const t=o.gridStart+i*60,inside=contains(m.intervals,t),v=o.checks.map(c=>o.health.find(r=>r.instance===m.instance&&r.check===c)?.timeline[i]??"missing");
   if(inside&&v.includes("outside_group")||!inside&&v.some(s=>s==="ok"||s==="failed"||s==="stopped"))return invalid("membership_conflict");
   if(!inside){if(inPrevious&&lastFail)exits.add(m.instance);inPrevious=false;continue}
   const bad=v.includes("failed"),ok=v.every(s=>s==="ok");
   if(v.includes("conflict"))conflict=true;
   if(bad)lastFail=true;if(ok){lastFail=false;exits.delete(m.instance)}
   if(!ok&&!bad||v.some(s=>!["ok","failed"].includes(s)))unknown=true;
   if(t<tail&&bad)prior=true;
   if(t>=tail){if(bad)failed=true;if(ok)healthy++}
   inPrevious=true;
  }
 }
 for(let at=tail;at<end;at+=60)if(mem.filter(m=>contains(m.intervals,at)).length<min)floor=true;
 if(conflict)return missing("conflicting_observations");
 if(floor)return result("not_stable","member_floor_not_met","verify_capacity_and_membership");
 if(failed)return result("not_stable","member_failure_in_tail","continue_mitigation");
 const obs=o.serviceMonitor.observations,tailBounds=measuredBounds({start:tail,end},obs,null),priorBounds=tail>o.gridStart?measuredBounds({start:o.gridStart,end:tail},obs,null):[0,0];
 if(priorBounds[0]>0)prior=true;
 if(tailBounds[0]>0)return result("not_stable","service_interruption_in_tail","continue_mitigation");
 if(unknown||o.healthCoverage!=="complete")return missing("missing_member_check");
 if(tailBounds[1]>0)return missing("service_monitor_gap");
 const metrics={tail:[tail,end],healthyMemberMinutes:healthy,failedExits:[...exits].sort(compareId)};
 if(exits.size)return result("stable_with_turnover","failed_member_left_group","verify_exit_before_close",metrics);
 return prior?result("stable","both_planes_sustained","candidate_close_review",metrics):result("stable_without_anchor","no_prior_observed_failure","report_stability_only",metrics)
}

function queueWitness(p){
 const growth=w=>w.closing-w.opening,b=p.before,a=p.after;
 const contributions={arrivals:a.admitted-b.admitted,completions:b.completed-a.completed,otherTerminal:b.otherTerminal-a.otherTerminal};
 const model=(key)=>{const w={...a,[key]:b[key]},end=w.opening+w.admitted-w.completed-w.otherTerminal;return end<0?null:end-w.opening};
 return {partition:b.partition,growthBefore:growth(b),growthAfter:growth(a),contributions,counterfactualGrowth:{restoreArrivals:model("admitted"),restoreCompletions:model("completed"),restoreOtherTerminal:model("otherTerminal")}}
}

function queue(o){
 const incomplete=(reason="incomplete_ledger")=>result("indeterminate",reason,"collect_complete_job_ledger"),rec=reason=>result("reconcile",reason,"reconcile_job_ledger");
 if(o.requiredFailure)return incomplete("required_source_unavailable");
 const m=o.manifest,ps=o.pairs;
 if(!m?.complete||!m.disjoint||!Array.isArray(ps)||!ps.length||ps.length>20||!Array.isArray(m.partitions)||!m.partitions.every(isAlias)||!unique(m.partitions)||m.partitions.length!==ps.length||!ps.every(p=>isObject(p)&&isObject(p.before)&&isObject(p.after)&&p.before.complete===true&&p.after.complete===true)||!unique(ps.map(p=>p.before.partition))||m.partitions.some(n=>!ps.some(p=>p.before.partition===n&&p.after.partition===n)))return incomplete();
 if(!isInt(o.policy?.auditNonCompletionAtOrAbove,1,1e12))return invalid("invalid_queue_policy");
 const first=ps[0].before,second=ps[0].after;
 for(const p of ps){
  for(const w of [p.before,p.after]){
   if(!interval(w)||w.unit!=="jobs"||!["opening","admitted","completed","otherTerminal","closing"].every(k=>isInt(w[k],0,1e12)))return invalid("invalid_job_ledger");
   if(w.opening+w.admitted-w.completed-w.otherTerminal!==w.closing)return rec("residual_mismatch");
  }
  if(p.before.start!==first.start||p.before.end!==first.end||p.after.start!==second.start||p.after.end!==second.end||p.before.end!==p.after.start||p.before.end-p.before.start!==p.after.end-p.after.start)return invalid("invalid_job_windows");
  if(p.before.closing!==p.after.opening)return rec("boundary_mismatch");
 }
 if(m.globalDuplicateTerminalCount>0||ps.some(p=>p.duplicateTerminalCount>0))return rec("duplicate_terminal");
 if(!m.globalIdentityVerified||m.globalDuplicateTerminalCount!==0||ps.some(p=>p.identityCheck!=="checked"||p.duplicateTerminalCount!==0))return incomplete("unverified_job_identity");
 try{
  const rows=ps.map(queueWitness);
  const g0=sum(rows.map(r=>r.growthBefore)),g1=sum(rows.map(r=>r.growthAfter)),a=sum(rows.map(r=>r.contributions.arrivals)),c=sum(rows.map(r=>r.contributions.completions)),v=sum(rows.map(r=>r.contributions.otherTerminal));
  if(g1-g0!==a+c+v)return rec("residual_mismatch");
  const scenario=key=>rows.some(r=>r.counterfactualGrowth[key]===null)?null:sum(rows.map(r=>r.counterfactualGrowth[key]));
  const ra=scenario("restoreArrivals"),rc=scenario("restoreCompletions"),rx=scenario("restoreOtherTerminal");
  const metrics={growthBefore:g0,growthAfter:g1,contributions:{arrivals:a,completions:c,otherTerminal:v},counterfactualGrowth:{restoreArrivals:ra,restoreCompletions:rc,restoreOtherTerminal:rx}};
  if(sum(ps.map(p=>p.after.otherTerminal))>=o.policy.auditNonCompletionAtOrAbove)return result("audit_exits","non_completion_threshold","reconcile_non_completion_outcomes",metrics);
  if(rows.some(r=>r.growthAfter>0)&&rows.some(r=>r.growthAfter<0))return result("partition_divergence","aggregate_masks_partition_growth","inspect_growing_partitions",metrics);
  if(g1<=0)return result("no_growth","current_growth_nonpositive","monitor_without_capacity_claim",metrics);
  if(v>0)return result("terminal_shift","fewer_other_terminals_contribute","review_terminal_policy_and_outcomes",metrics);
  if(ra===null||rc===null)return result("indeterminate","infeasible_counterfactual","inspect_feasible_flow_scenarios",metrics);
  const ia=a>0&&rows.every(r=>r.counterfactualGrowth.restoreArrivals<=0),ic=c>0&&rows.every(r=>r.counterfactualGrowth.restoreCompletions<=0);
  if(ia&&!ic)return result("arrivals","only_arrival_restore_removes_growth","inspect_ingress",metrics);
  if(ic&&!ia)return result("completions","only_completion_restore_removes_growth","inspect_processing",metrics);
  if(a<=0&&c<=0)return result("persistent_growth","no_new_adverse_flow","inspect_existing_imbalance",metrics);
  if(a>0&&c<=0)return result("arrivals","only_arrivals_worsened_growth_persists","inspect_ingress_and_existing_imbalance",metrics);
  if(c>0&&a<=0)return result("completions","only_completions_worsened_growth_persists","inspect_processing_and_existing_imbalance",metrics);
  return result("mixed",ia&&ic?"both_restores_remove_growth":"neither_restore_removes_growth","inspect_ingress_and_processing",metrics)
 }catch{return invalid("numeric_overflow")}
}

function evaluatePerformance(candidate,input){
 if(!isObject(input)||!isObject(input.scope)||!["service","environment","accountAlias"].every(k=>isAlias(input.scope[k])))return invalid("missing_scope");
 const evaluators={"PERF-01":availability,"PERF-03":latency,"PERF-08":recovery,"PERF-02":queue};
 if(!Object.hasOwn(evaluators,candidate))return invalid("unknown_candidate");
 const fn=evaluators[candidate];
 try{return fn(input)}catch{return invalid("invalid_evidence")}
}

export { evaluatePerformance, queueWitness, measuredBounds };
