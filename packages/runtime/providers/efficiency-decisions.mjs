// EFF candidate, deterministic analysis only. No I/O, credentials or remediation.
// Inputs are internal normalized, host-scoped observations, not public MCP arguments.
function integer(v,lo=0,hi=1_000_000_000){return Number.isSafeInteger(v)&&v>=lo&&v<=hi}

function seconds(v){return integer(v,0,253402300799)}

function alias(v){return typeof v==="string"&&/^[A-Za-z0-9_.-]{1,64}$/.test(v)}

function listOfKeys(v,max){return Array.isArray(v)&&v.length>=1&&v.length<=max&&v.every(alias)&&new Set(v).size===v.length}

function validScope(s){return s&&alias(s.service)&&alias(s.environment)&&alias(s.caseId)&&seconds(s.start)&&seconds(s.end)&&seconds(s.observedAt)&&s.start<s.end&&s.end<=s.observedAt&&typeof s.selectionDigest==="string"&&/^[a-f0-9]{64}$/.test(s.selectionDigest)}

function sortedKeys(xs){return [...xs].sort((a,b)=>a<b?-1:a>b?1:0)}

function transportReason(x){return ["access_denied","not_configured","not_found","rate_limited","timeout","read_limit","response_too_large","invalid_response","upstream_failed","invalid_observation","invalid_config","incomplete_pages","scope_mismatch","evidence_stale","evidence_mismatch","invalid_evidence","provider_unavailable","collection_failed","analysis_failed"].includes(x)?x:"collection_failed"}

export function capacity(input){
 const {scope:s,plan:p,execution:e,pools,transport={}}=input??{};
 const blank={decision:null,maxAdditionalWorkers:null,recommendedAdditionalWorkers:null,costImpactMinor:null,observedBlockers:[]};
 const invalid=reason=>({state:"invalid",reason,...blank});
 const unknown=(reason,observedBlockers=[])=>({state:"inconclusive",reason,...blank,observedBlockers});
 if(!s)return invalid("missing_scope");
 if(!validScope(s))return invalid("invalid_scope");
 if(!p||!integer(p.nRequested,1,10000))return invalid("invalid_requested_workers");
 if(!alias(p.planRevision)||!integer(p.slotsPerWorker,1)||!integer(p.regionalFloor)||!integer(p.baseReservation)||!seconds(p.validUntil)||!integer(p.maxAgeSeconds,1,300)||!integer(p.maxCollectionSkewSeconds,0,120)||!listOfKeys(p.selectedPoolKeys,8)||p.baseReservation+p.nRequested*p.slotsPerWorker>1e9)return invalid("invalid_plan");
 if(Array.isArray(pools)&&new Set(pools.map(v=>v?.key)).size!==pools.length)return invalid("duplicate_pool_key_conflict");
 if(!p.scopeBinding)return unknown("missing_explicit_worker_binding");
 if(p.limitsStable!==true)return unknown("capacity_history_unproved");
 if(p.simultaneousAdditiveDemand!==true||p.peakCoverageExpected!==true||s.observedAt>=p.validUntil)return unknown("plan_unproved_or_expired");
 const n=p.nRequested,r=p.slotsPerWorker;
 const timeIn=t=>seconds(t)&&t>=s.start&&t<s.end;
 const chronology=(a,b)=>seconds(a)&&seconds(b)&&a<=b&&b<=s.observedAt;
 if(e&&(seconds(e.observedAt)&&e.observedAt>s.observedAt||seconds(e.collectedThrough)&&e.collectedThrough>s.observedAt)||Array.isArray(pools)&&pools.some(v=>v&&(seconds(v.readAt)&&v.readAt>s.observedAt||seconds(v.peakEnd)&&v.peakEnd>s.observedAt||seconds(v.collectedThrough)&&v.collectedThrough>s.observedAt)))return unknown("clock_conflict");
 const gaps=[],axes=[];
 if(transport.lambda||!e)gaps.push(transport.lambda?transportReason(transport.lambda):"provider_unavailable");
 else if(e.scopeMatch!==true)gaps.push("scope_mismatch");
 else if(e.current===null||e.current==="unconfigured")return unknown("unconfigured_reservation_outside_model");
 else if(e.reason!=="reconciled"||e.complete!==true)gaps.push("unreconciled_reservations");
 else if(!integer(e.current)||!integer(e.proposed)||!integer(e.change,0)||!integer(e.projectedUnreserved,-2e9,2e9)||!integer(e.margin,-2e9,2e9))return invalid("invalid_execution_measurement");
 else if(!chronology(e.collectedFrom,e.collectedThrough)||!seconds(e.observedAt)||e.observedAt<e.collectedFrom||e.observedAt>e.collectedThrough)return unknown("clock_conflict");
 else if(s.observedAt-e.observedAt>p.maxAgeSeconds)gaps.push("stale");
 else if(e.current!==p.baseReservation)gaps.push("base_reservation_mismatch");
 else if(e.proposed!==e.current+n*r||e.change!==n*r||e.margin!==e.projectedUnreserved-p.regionalFloor||e.projectedUnreserved+e.change<0)return unknown("plan_observation_conflict");
 else axes.push({key:"lambda",margin:e.projectedUnreserved+e.change-p.regionalFloor,demand:r,unit:"execution_slots",collectedFrom:e.collectedFrom,collectedThrough:e.collectedThrough});
 if(transport.pool||!Array.isArray(pools))gaps.push(transport.pool?transportReason(transport.pool):"provider_unavailable");
 else if(pools.length>8)return invalid("invalid_pool_selection");
 else {
  const keys=new Set(pools.map(v=>v.key));
  if(pools.some(v=>!p.selectedPoolKeys.includes(v.key)))return unknown("scope_mismatch");
  // Missing selection invalidates the complete pool-side constraint set, not the independent Lambda witness.
  if(p.selectedPoolKeys.some(k=>!keys.has(k)))return unknown("missing_required_pool",axes.filter(a=>n*a.demand>a.margin).map(a=>a.key));
  for(const v of [...pools].sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)){
   if(v.scopeMatch!==true){gaps.push("scope_mismatch");continue}
   if(v.complete!==true){gaps.push("incomplete_peak_grid");continue}
   if(v.usedLatest===null||v.peakUsed===null){gaps.push("missing_usage");continue}
   if(v.capacity===null){gaps.push("missing_capacity");continue}
   if(v.perReplica===null){gaps.push("missing_demand");continue}
   if(!alias(v.key)||!alias(v.pool)||!["transaction","session"].includes(v.mode)||!["client","server"].includes(v.side)||!integer(v.capacity)||!integer(v.usedLatest)||!integer(v.peakUsed)||!integer(v.reserve)||!integer(v.perReplica,1)||!integer(v.missingSamples,0,576))return invalid("invalid_pool_measurement");
   if(!chronology(v.collectedFrom,v.collectedThrough)||!seconds(v.readAt)||!seconds(v.peakStart)||!seconds(v.peakEnd)||v.readAt>v.collectedThrough||v.peakEnd>v.collectedThrough)return unknown("clock_conflict");
   if(s.observedAt-v.readAt>p.maxAgeSeconds||s.observedAt-v.peakEnd>p.maxAgeSeconds){gaps.push("stale");continue}
   if(v.missingSamples!==0||!integer(v.cadenceSeconds,1)||v.peakStart>=v.peakEnd||(v.peakEnd-v.peakStart)%v.cadenceSeconds!==0||v.expectedSamples!==(v.peakEnd-v.peakStart)/v.cadenceSeconds+1||!integer(v.expectedSamples,2,576)){gaps.push("incomplete_peak_grid");continue}
   if(!["instantaneous","complete_buckets"].includes(v.peakBasis))return invalid("invalid_peak_basis");
   if(!timeIn(v.readAt)||!timeIn(v.peakStart)||!timeIn(v.peakEnd)||v.peakBasis==="complete_buckets"&&v.peakEnd+v.cadenceSeconds>s.end){gaps.push("temporal_mismatch");continue}
   axes.push({key:v.key,margin:v.capacity-Math.max(v.usedLatest,v.peakUsed)-v.reserve,demand:v.perReplica,unit:"connections",collectedFrom:v.collectedFrom,collectedThrough:v.collectedThrough});
  }
 }
 const blockers=axes.filter(a=>n*a.demand>a.margin).map(a=>a.key);
 if(gaps.length)return {...unknown(gaps[0],blockers),gaps:[...new Set(gaps)]};
 if(axes.length!==p.selectedPoolKeys.length+1)return unknown("missing_required_pool",blockers);
 if(Math.max(...axes.map(a=>a.collectedThrough))-Math.min(...axes.map(a=>a.collectedFrom))>p.maxCollectionSkewSeconds)return unknown("clock_conflict");
 const limits=axes.map(({key,margin,demand,unit})=>({key,margin,demand,unit,bound:Math.max(0,Math.floor(margin/demand)),deficit:Math.max(0,n*demand-margin)}));
 const baseFits=limits.every(a=>a.margin>=0),max=baseFits?Math.min(...limits.map(a=>a.bound)):null;
 const recommended=baseFits&&max>0?Math.min(max,n):null;
 return {state:"supported",decision:!baseFits||max===0?"hold_plan":n<=max?"arithmetically_feasible":"review_smaller_plan",reason:"scoped_reserved_and_sampled_envelope",requestedWorkers:n,baseFits,maxAdditionalWorkers:max,recommendedAdditionalWorkers:recommended,blockers,limiting:max===null?[]:limits.filter(a=>a.bound===max).map(a=>a.key),limits,deficits:{lambdaSlots:limits[0].deficit,poolConnections:Object.fromEntries(limits.slice(1).map(a=>[a.key,a.deficit]))},alternatives:limits.filter(a=>a.deficit>0).map(a=>({changeOnly:a.key,remainingBlockers:blockers.filter(k=>k!==a.key)})),costImpactMinor:null,observedBlockers:[]};
}

export function rds(input){
 const {scope:s,policy:p,dbs,selectedDbKeys:keys,transport={}}=input??{};
 const invalid=reason=>({state:"invalid",decision:null,reason,savingsMinor:null});
 if(!validScope(s))return invalid("invalid_scope");
 if(!p||!integer(p.thresholdPercent,1,99))return invalid("invalid_threshold_policy");
 if(!alias(p.revision)||!integer(p.lowCpuBps,0,10000)||!integer(p.horizonSeconds,1,300)||!integer(p.responseLeadSeconds,0,p.horizonSeconds)||!integer(p.maxStorageAgeSeconds,1,300)||!integer(p.maxCpuAgeSeconds,1,172800)||!listOfKeys(keys,8)||!Array.isArray(dbs)||dbs.length>8||new Set(dbs.map(d=>d?.key)).size!==dbs.length||dbs.some(d=>!keys.includes(d.key)))return invalid("invalid_policy_or_selection");
 const queues={storage:[],uncertainty:[],economic:[],noLowCpu:[],inconclusive:[]},rows=[],gaps=[],observedBlockers=[];
 const costFields=(d,cpu)=>{const c=d.cost;return c?.complete===true&&c.exclusive===true&&c.currency==="USD"&&c.basis==="unblended_cost"&&c.periodStart===cpu.periodStart&&c.periodEnd===cpu.periodEnd&&integer(c.directMinor,0,64_000_000_000_000)?c.directMinor:null};
 for(const key of sortedKeys(keys)){
  const d=dbs.find(v=>v.key===key),a=d?.storage,cpu=d?.cpu;
  let gap=null,thresholdSeconds=null,leadTimeAtRisk=null,decision=null,free=null,cap=null,age=null;
  if(!d)gap="missing_database";
  else if(input.scopeBinding!==true)gap="identity_mismatch";
  else if(transport.storage||!a)gap=transport.storage?transportReason(transport.storage):"missing_storage_sample";
  else if(d.identityMatch!==true)gap="identity_mismatch";
  else if(d.stable!==true)gap="capacity_not_stable";
  else if(!Array.isArray(a.samples)||a.samples.length>3||a.samples.some(v=>!seconds(v.at)||!integer(v.capacityMiB,1,100_000_000)||v.freeMiB!==null&&(!integer(v.freeMiB,0,v.capacityMiB))))return invalid("invalid_storage_measurement");
  else if(!seconds(a.asOf)||a.intervalSeconds!==60||a.asOf%60!==0)return invalid("invalid_storage_measurement");
  else if(a.asOf+60>s.observedAt)gap="clock_conflict";
  else if((age=s.observedAt-(a.asOf+60))>p.maxStorageAgeSeconds)gap="stale_storage";
  else if(a.asOf-120<s.start||a.asOf+60>s.end)gap="temporal_mismatch";
  else if(a.complete!==true||a.samples.length!==3||a.samples.some(v=>v.freeMiB===null))gap="missing_storage_sample";
  else {
   const ss=[...a.samples].sort((x,y)=>x.at-y.at);
   if(ss.some((v,i)=>v.at!==a.asOf-120+i*60))gap="missing_storage_sample";
   else if(ss.some(v=>v.capacityMiB!==ss[2].capacityMiB))gap="capacity_not_stable";
   else{
    free=ss[2].freeMiB;cap=ss[2].capacityMiB;
    const margin=BigInt(free)*100n-BigInt(p.thresholdPercent)*BigInt(cap);
    const drops=[ss[0].freeMiB-ss[1].freeMiB,ss[1].freeMiB-free];
    if(margin<=0n){thresholdSeconds={earliest:0,latest:0};decision="storage_first"}
    else if(drops.every(x=>x>0)){
     const time=drop=>{const den=BigInt(drop)*100n;return Number((margin*60n+den-1n)/den)};
     thresholdSeconds={earliest:time(Math.max(...drops)),latest:time(Math.min(...drops))};
     if(thresholdSeconds.latest<=p.horizonSeconds)decision="storage_first";
     else if(thresholdSeconds.earliest<=p.horizonSeconds+age)decision="review_storage_uncertainty";
    }else if(!drops.every(x=>x<=0))decision="review_storage_uncertainty";
    leadTimeAtRisk=thresholdSeconds===null?null:thresholdSeconds.earliest<=p.responseLeadSeconds+age;
   }
  }
  if(!gap){
   if(transport.cpu||!cpu||cpu.complete!==true||cpu.meanBps===null){gap=transport.cpu?transportReason(transport.cpu):decision==="storage_first"&&thresholdSeconds?.earliest===0?"missing_cpu_with_independent_storage_witness":"missing_cpu"}
   else if(!integer(cpu.meanBps,0,10000)||!seconds(cpu.periodStart)||!seconds(cpu.periodEnd)||cpu.periodStart%86400!==0||cpu.periodEnd-cpu.periodStart!==86400)return invalid("invalid_cpu_measurement");
   else if(s.observedAt-cpu.periodEnd>p.maxCpuAgeSeconds)gap="stale_cpu_day";
   else if(cpu.periodStart<s.start||cpu.periodEnd>s.end||cpu.periodEnd>a.asOf+60)gap="temporal_mismatch";
  }
  if(gap){
   if(free!==null&&cap!==null&&free*100<=cap*p.thresholdPercent)observedBlockers.push({key,kind:"storage_threshold_observed",freeMiB:free,capacityMiB:cap});
   gaps.push({key,reason:gap});
   rows.push({key,decision:"inconclusive",thresholdSeconds:null,attributedCostMinor:null,leadTimeAtRisk:null});
   continue;
  }
  decision??=cpu.meanBps<=p.lowCpuBps?"economic_review":"no_low_cpu_signal";
  rows.push({key,decision,thresholdSeconds,attributedCostMinor:costFields(d,cpu),leadTimeAtRisk,meanCpuBps:cpu.meanBps,freeMiB:free,capacityMiB:cap,ageSeconds:age,flags:Array.isArray(d.flags)?d.flags.filter(v=>["gp2","older_family"].includes(v)):[]});
 }
 const rankable=rows.filter(r=>r.decision!=="inconclusive");
 const known=rankable.filter(r=>r.attributedCostMinor!==null);
 const monetaryRank=known.length===0?"unavailable":known.length===rankable.length&&!gaps.length?"complete":"partial";
 const byKey=(a,b)=>a.key<b.key?-1:a.key>b.key?1:0;
 const times=(a,b)=>(a.thresholdSeconds?.earliest??Infinity)-(b.thresholdSeconds?.earliest??Infinity)||(a.thresholdSeconds?.latest??Infinity)-(b.thresholdSeconds?.latest??Infinity)||byKey(a,b);
 for(const [q,d] of Object.entries({storage:"storage_first",uncertainty:"review_storage_uncertainty",economic:"economic_review",noLowCpu:"no_low_cpu_signal",inconclusive:"inconclusive"})){
  queues[q]=rows.filter(r=>r.decision===d).sort(q==="storage"||q==="uncertainty"?times:q==="economic"?(a,b)=>(monetaryRank==="complete"?b.attributedCostMinor-a.attributedCostMinor:0)||a.meanCpuBps-b.meanCpuBps||byKey(a,b):byKey).map(r=>r.key);
 }
 return {state:gaps.length?"inconclusive":"supported",decision:gaps.length?null:"prioritize_reviews",reason:gaps[0]?.reason??"scoped_storage_and_economic_review",rows,queues,monetaryRank,monetaryRankScope:"selected_resource_tagged_costs_only",savingsMinor:null,observedBlockers,gaps};
}
