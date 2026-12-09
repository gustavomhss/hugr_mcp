import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const BACKLOG_SNAPSHOT_TOOL="sentry_backlog_review_snapshot";
const issue=z.strictObject({
  id:observationId,projectAlias:observationId,
  priority:z.enum(["high","medium"]),
  lastSeen:epochSeconds.nullable(),
  ownerState:z.enum(["assigned","unassigned","unknown"]),
});
export const BacklogSnapshotInput=z.strictObject({
  scopeAlias:observationId,asOf:epochSeconds,staleAfterDays:z.number().int().min(1).max(365),
  sampleState:z.enum(["complete","partial","unavailable"]),
  issues:z.array(issue).max(40),
}).superRefine((s,ctx)=>{
  if(s.sampleState==="unavailable"&&s.issues.length)ctx.addIssue({code:"custom",message:"Unavailable sample contains observations"});
  if(new Set(s.issues.map(r=>r.id)).size!==s.issues.length)ctx.addIssue({code:"custom",message:"Duplicate issue alias"});
  if(s.issues.some(r=>r.lastSeen!==null&&r.lastSeen>s.asOf))ctx.addIssue({code:"custom",message:"Observation after snapshot cutoff"});
});
export const BacklogSnapshotFindings=z.strictObject({
  sampleState:BacklogSnapshotInput.shape.sampleState,staleAfterDays:BacklogSnapshotInput.shape.staleAfterDays,
  issues:z.array(issue.extend({ageSeconds:z.number().int().nonnegative().nullable(),stale:z.boolean().nullable()})).max(40),
  counts:z.strictObject({
    observed:z.number().int().nonnegative(),high:z.number().int().nonnegative(),medium:z.number().int().nonnegative(),
    stale:z.number().int().nonnegative(),unassigned:z.number().int().nonnegative(),unknownStaleness:z.number().int().nonnegative(),
    unknownOwnership:z.number().int().nonnegative(),assessable:z.number().int().nonnegative(),flaggedAssessable:z.number().int().nonnegative(),
    flaggedObserved:z.number().int().nonnegative(),
  }),
  reviewSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof BacklogSnapshotFindings>;

/** Review a supplied sample of unresolved high/medium issues. No issue text,
 * individual owner identities, provider queries, or vulnerability assessment.
 */
export function assessBacklogSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=BacklogSnapshotInput.parse(raw);
  const issues=s.issues.map(r=>{
    const ageSeconds=r.lastSeen===null?null:s.asOf-r.lastSeen;
    return {...r,ageSeconds,stale:ageSeconds===null?null:ageSeconds>s.staleAfterDays*86400};
  }).sort((a,b)=>compare(a.id,b.id));
  const assessable=issues.filter(r=>r.stale!==null&&r.ownerState!=="unknown");
  const isFlagged=(r:typeof issues[number])=>r.stale===true||r.ownerState==="unassigned";
  const review=issues.filter(isFlagged).map(r=>r.id);
  const counts={
    observed:issues.length,high:issues.filter(r=>r.priority==="high").length,medium:issues.filter(r=>r.priority==="medium").length,
    stale:issues.filter(r=>r.stale===true).length,unassigned:issues.filter(r=>r.ownerState==="unassigned").length,
    unknownStaleness:issues.filter(r=>r.stale===null).length,unknownOwnership:issues.filter(r=>r.ownerState==="unknown").length,
    assessable:assessable.length,flaggedAssessable:assessable.filter(isFlagged).length,flaggedObserved:review.length,
  };
  const findings=BacklogSnapshotFindings.parse({sampleState:s.sampleState,staleAfterDays:s.staleAfterDays,issues,counts,
    reviewSharePercent:assessable.length?pct(counts.flaggedAssessable,assessable.length):null});
  if(findings.reviewSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=assessable.length/issues.length;
  const incomplete=s.sampleState!=="complete"||coverage<1;
  return snapshotReport({
    tool:BACKLOG_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,as_of:s.asOf,source:"operator-supplied unresolved high/medium issue sample"},
    decision:{verdict:incomplete?"partial_backlog_sample":review.length?"review_flags_observed":"no_review_flags_observed",
      headline:counts.flaggedAssessable+" / "+counts.assessable+" assessable issues have a staleness or ownership flag.",
      score:findings.reviewSharePercent,score_semantics:"Flagged / assessable observed issues (%); not incident risk or total backlog.",
      confidence:coverage,counts,
      rationale:["Coverage measures available metadata within observed rows, not sample representativeness. Stale means age strictly greater than the selected threshold."]},
    sources:[{source:"supplied_issue_sample",status:incomplete?"degraded":"ok",records:issues.length}],
    degraded:incomplete?[{source:"supplied_issue_sample",code:"partial_data",reason:"Partial selection or missing staleness/ownership metadata.",impact:"Do not extrapolate beyond supplied assessable issues.",confidence_penalty:1-coverage}]:[],
    affected:review,impact:"Observed review flags only; no severity, incident cause or operational impact claim.",
    skillPath:"packages/sentry/src/tools/tl_error_backlog_overview/MIGRATION.md",
    rules:["Input is a normalized sample of unresolved high/medium issues.","Unknown ownership is not unassigned; missing last-seen time is not fresh.","Do not include issue text, logs, or owner identities."],
    findings,nextAction:review.length||incomplete?{action:"Review observed flags and complete missing metadata.",why:"A staleness or ownership flag alone does not establish incident impact."}:undefined,
  },now);
}
