// Candidate-only stdio registry. The operator binds a plan before launch.
// Nothing is added to the stable 108-diagnostic or six-investigation registry.
import { z } from "zod";
import { defineObservationTool } from "../src/observation-tool.ts";
import { errorResult } from "../src/registry.ts";
import { analyzeRelease } from "./release-intelligence.mjs";

const obj=z.strictObject;
const name=z.string().min(1).max(256);
const alias=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/);
const count=z.int().nonnegative(), stamp=count;
const pct=z.number().min(0).max(100).nullable();
const ns=(max=128)=>z.array(name).max(max);
const n=count.nullable();
const strings=ns(24);
const optional=x=>x.optional();
const bool=z.boolean();
const checked=obj({check:alias,state:z.enum(["satisfied","failed","pending","ambiguous"]),result:name,overBudget:bool,
  run:name.optional(),createdAtMs:stamp.optional(),completedAtMs:stamp.nullable().optional(),elapsedMs:n.optional()});
const tri=obj({sameDeployment:bool.nullable(),sameRevision:bool.nullable(),sameEnvironment:bool.nullable()});
const bucket=obj({at:stamp,a:n,b:n,total:n,targetBps:z.int().min(0).max(10000).nullable(),
  unaccounted:z.int().nullable(),lowerPercent:pct,upperPercent:pct,highExcessMin:n,lowShortfallMin:n,
  status:z.enum(["missing","conflict","no_traffic","insufficient_volume","no_target","outside_high","outside_low","within_bound","attribution_ambiguous"])});
const nodeState=z.enum(["match","different","unknown"]);
const scope=obj({service:alias,environment:z.enum(["production","staging"]),mappingRef:alias,planRef:alias});
const evidence=obj({key:alias,source:name,path:z.string().max(512),status:name,observedAt:stamp,sha256:z.string().regex(/^[a-f0-9]{64}$/).nullable()});
const fact=obj({source:alias,path:name,value:z.union([name,z.number(),bool,z.null()]),basis:z.enum(["observed","host_attested","derived"])});
const gap=obj({source:alias,reason:name});
const metrics={
 rows:optional(z.array(checked).max(24)),satisfied:optional(count),failed:optional(strings),pending:optional(strings),ambiguous:optional(strings),
 overBudget:optional(strings),requiredCount:optional(count),observedPassed:optional(count),aliasSameDeployment:optional(bool.nullable()),
 aliasSameRevision:optional(bool.nullable()),referenceConflicts:optional(strings),referenceChecks:optional(obj({stage:tri,alias:tri,candidate:tri})),
 satisfiedPercent:optional(pct),changed:optional(strings),
 retry:optional(name.nullable()),recoveryPercent:optional(pct),retryCoveragePercent:optional(pct),otherRevisionReadyCount:optional(count),
 attemptLagMs:optional(count),originalChecks:optional(z.array(checked).max(24)),retryChecks:optional(z.array(checked).max(24)),
 priorDeficitCount:optional(count),recoveredPriorCount:optional(count),retrySatisfied:optional(count),retryRequired:optional(count),
 remainingPrior:optional(strings),newDeficits:optional(strings),retryDeficits:optional(strings),
 buckets:optional(z.array(bucket).max(48)),knownOutsideMinRequests:optional(n),configMatchesPlanAtCapture:optional(bool.nullable()),
 ambiguousPeriods:optional(count),firstOutsideAt:optional(n),crossSourceCompatible:optional(bool.nullable()),
 conditionalAwsBounds:optional(z.tuple([pct,pct])),
 nodeStates:optional(z.record(alias,nodeState).nullable()),required:optional(n),matched:optional(n),different:optional(n),unknown:optional(n),
 frontier:optional(strings.nullable()),pendingFrontier:optional(strings),observedDifferences:optional(strings),
 dependent:optional(z.array(obj({node:alias,blockedBy:strings,localState:nodeState})).max(12))
};
const candidates={
 "REL-01":{name:"investigate_canary_evidence_integrity",question:"Are the intended stable and canary deployments and required checks actually the ones under review?",
   alternatives:["A different deployment may have the same Git SHA; it is not the approved deployment.","A green list can omit a required check. An unstable bracket cannot prove continuity."]},
 "REL-02":{name:"investigate_retry_evidence_recovery",question:"Did the latest comparable production retry recover every required check result?",
   alternatives:["A READY attempt may be another revision, or a newer failed attempt may supersede it.","Policy changes or missing retained runs can invalidate a comparison."]},
 "REL-06":{name:"investigate_rollout_exposure_reconciliation",question:"Does measured version exposure necessarily violate or remain inside the approved traffic band?",
   alternatives:["Unassigned requests may belong to either version or other versions.","Count discrepancies can reflect incompatible measurement populations; this is not evidence of causal impact."]},
 "REL-10":{name:"investigate_release_obligation_reconciliation",question:"Which selected obligations contradict the delivered revision's plan, and which conclusions depend on them?",
   alternatives:["A migration version is not proof of applied content; an unverified lookup is not proof of absence.","The declared dependency graph is not a causal or observed traffic graph."]}
};
const next={
 review_reference:"Reconcile the exact approved stable/canary and alias identities, then repeat the evidence review.",
 await_required_result:"Wait for the missing mandatory result and collect a new snapshot.",
 verify_check_coverage:"Verify terminal check history and the complete policy for the selected deployments.",
 continue_human_traffic_review:"Continue a human review of exposure and measured outcomes; this is not a promotion decision.",
 verify_identity:"Obtain the missing identity and environment evidence from the selected provider.",
 recapture_references:"Take a fresh bracketed snapshot of the selected release references.",
 review_failed_check:"Inspect the specific unsatisfied mandatory checks.",
 verify_check_order:"Resolve the ambiguous run ordering with trustworthy native timestamps.",
 verify_authorized_read:"Check authorization for the selected read-only resources; do not widen the scope automatically.",
 review_collection_failure:"Inspect collection coverage and retry manually within the same scope.",
 review_retry_deficits:"Review the remaining original and new check deficits on the latest comparable attempt.",
 close_check_evidence_review_only:"Close only the check-evidence review; other release criteria require human evaluation.",
 verify_history_coverage:"Verify the retained deployment history and terminal pagination.",
 await_comparable_attempt:"Collect evidence after an attempt on the same repository, revision and target.",
 review_latest_attempt:"Review the latest comparable attempt, not an older successful one.",
 verify_policy_identity:"Establish that the same mandatory check policy was effective in both attempts.",
 verify_attempt_order:"Resolve competing outcome timestamps before interpreting retries.",
 verify_history_scope:"Verify the original failed deployment and exact history scope.",
 review_rollout_and_attribution:"Inspect the affected periods and attribution before deciding whether to change the rollout.",
 continue_human_observation:"Continue observing the selected traffic population; no release is approved.",
 verify_attribution:"Improve assignment evidence for the selected versions and repeat the measurement.",
 verify_counter_semantics:"Reconcile the independent denominator, event unit and version dimensions.",
 collect_independent_total:"Collect an independent total for each selected period; missing is not zero.",
 await_measurable_traffic:"Wait for sufficient measurable traffic in a closed period.",
 verify_approved_schedule:"Obtain the effective schedule for the selected periods.",
 review_rate_limit:"Review rate limits and collect again within the configured scope.",
 reconcile_counter_sources:"Reconcile the purportedly equivalent populations before interpreting exposure.",
 await_complete_measurement:"Wait for the attested ingestion watermark to cover the full window.",
 review_obligation_frontier:"Review the frontier and pending prerequisites while retaining observed downstream differences.",
 continue_human_release_review:"Continue a human review of the selected release obligations only.",
 collect_missing_obligation_evidence:"Collect the missing scoped obligation evidence; unknown is not failure or success.",
 verify_source_scope:"Confirm the authorized account, project, environment and explicit release mapping.",
 reconcile_obligation_evidence:"Reconcile conflicting receipts for the same obligation.",
 review_release_identity:"Resolve the contradiction in the delivered deployment identity before attributing obligations.",
 recapture_obligation_evidence:"Recapture stale obligation observations for the selected release."
};
const findings=obj({version:z.literal(1),candidate:z.enum(Object.keys(candidates)),scope,
  window:obj({start:stamp,end:stamp}),observedAt:stamp,cutoff:stamp,
  state:z.enum(["supported","contradiction","failed","pending","inconclusive","invalid","covered","uncovered","outside","within"]),
  reason:name,action:name.nullable(),releaseApproved:z.literal(false),remediationExecuted:z.literal(false),causality:z.literal("not_established"),
  coverage:z.enum(["complete","partial"]),evidence:z.array(evidence).max(12),facts:z.array(fact).max(64),
  gaps:z.array(gap).max(24),reads:count.max(64),validUntil:stamp.optional(),synthetic:z.literal(true).optional(),
  alternatives:z.array(z.string().max(300)).max(4),
  nextStep:obj({kind:name,text:z.string().max(300)}).nullable(),
  ...metrics
});
export function releaseRegistry(raw,{clock=Date.now}={}){
 const c=candidates[raw.candidate];
 if(!c)throw Error("unsupported candidate");
 const report=findings.parse({...raw,alternatives:c.alternatives,
   nextStep:raw.action?{kind:raw.action,text:next[raw.action]??"Review the scoped evidence manually."}:null});
 const tool=defineObservationTool({
   id:"release-intelligence/"+c.name,name:c.name,
   description:(report.synthetic?"Synthetic demo; not production evidence. ":"")+c.question+
     " Host-bound scoped snapshot; this diagnostic never approves releases or executes remediation.",
   input:obj({}),findings,async run(){return report;}
 });
 const registry=new Map([[c.name,{...tool,async invoke(args,signal){
   const now=Math.floor(clock()/1000);
   if(!report.synthetic&&(now<report.observedAt||now>=(report.validUntil??report.observedAt+120)))return errorResult("snapshot_expired");
   return tool.invoke(args,signal);
 }}]]);
 return registry;
}

export function releaseDemo(c){
 if(!c||!candidates[c.candidate]||!c.input?.scope)throw Error("invalid demo");
 const result=analyzeRelease(c.candidate,c.input);
 return {version:1,candidate:c.candidate,scope:c.input.scope,window:c.input.window,cutoff:c.input.cutoff,observedAt:c.input.observedAt,
   ...result,coverage:result.state==="inconclusive"?"partial":"complete",evidence:[],facts:[],gaps:[],reads:0,synthetic:true};
}
