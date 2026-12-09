import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const FIELD_SNAPSHOT_TOOL="pd_required_field_presence_snapshot";
const fieldState=z.enum(["present","missing","unknown"]);
const service=z.strictObject({
  alias:observationId,teamAlias:observationId.nullable(),
  // The fieldStates array aligns positionally with requiredFields.
  fieldStates:z.array(fieldState).min(1).max(12),
});
export const FieldSnapshotInput=z.strictObject({
  scopeAlias:observationId,capturedAt:epochSeconds,
  requiredFields:z.array(observationId).min(1).max(12),
  services:z.array(service).min(1).max(24),
}).superRefine((s,ctx)=>{
  if(new Set(s.requiredFields).size!==s.requiredFields.length||new Set(s.services.map(r=>r.alias)).size!==s.services.length)
    ctx.addIssue({code:"custom",message:"Duplicate required-field or service alias"});
  if(s.services.some(r=>r.fieldStates.length!==s.requiredFields.length))
    ctx.addIssue({code:"custom",message:"Each service must supply one state per required field"});
});
const count=z.number().int().nonnegative();
const pairCounts=z.strictObject({selected:count,known:count,present:count,missing:count,unknown:count});
export const FieldSnapshotFindings=z.strictObject({
  requiredFields:FieldSnapshotInput.shape.requiredFields,
  services:FieldSnapshotInput.shape.services,
  counts:pairCounts.extend({servicesSelected:count,servicesWithMissing:count,servicesWithUnknown:count}),
  teams:z.array(z.strictObject({teamAlias:observationId.nullable(),services:count,counts:pairCounts})).max(24),
  missingSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof FieldSnapshotFindings>;
type Counts=z.infer<typeof pairCounts>;
function summarize(rows:z.infer<typeof service>[]):Counts {
  const states=rows.flatMap(r=>r.fieldStates);
  const present=states.filter(s=>s==="present").length,missing=states.filter(s=>s==="missing").length;
  return {selected:states.length,known:present+missing,present,missing,unknown:states.length-present-missing};
}
/** The caller supplies selected required fields and normalized presence states.
 * No actual field values, service discovery, or remediation execution.
 */
export function assessFieldSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=FieldSnapshotInput.parse(raw);
  const services=[...s.services].sort((a,b)=>compare(a.alias,b.alias));
  const review=services.filter(r=>r.fieldStates.includes("missing")).map(r=>r.alias);
  const pairs=summarize(services);
  const groups=new Map<string|null,typeof services>();
  for(const r of services){const g=groups.get(r.teamAlias)??[];g.push(r);groups.set(r.teamAlias,g);}
  const teams=[...groups.entries()].map(([teamAlias,rows])=>({teamAlias,services:rows.length,counts:summarize(rows)})).sort((a,b)=>compare(a.teamAlias??"",b.teamAlias??""));
  const counts={...pairs,servicesSelected:services.length,servicesWithMissing:review.length,servicesWithUnknown:services.filter(r=>r.fieldStates.includes("unknown")).length};
  const findings=FieldSnapshotFindings.parse({requiredFields:s.requiredFields,services,counts,teams,missingSharePercent:pairs.known?pct(pairs.missing,pairs.known):null});
  if(findings.missingSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=pairs.known/pairs.selected;
  return snapshotReport({
    tool:FIELD_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"operator-supplied required-field presence matrix"},
    decision:{verdict:pairs.unknown?"partial_field_observations":pairs.missing?"missing_fields_observed":"no_missing_fields_observed",
      headline:pairs.missing+" / "+pairs.known+" known selected service-field pairs are missing.",
      score:findings.missingSharePercent,score_semantics:"Missing / known selected service-field pairs (%); not compliance or validity.",
      confidence:coverage,counts,
      rationale:["Field states align with requiredFields by index. Unknown is not missing. Present describes presence only. Team alias null means attribution not supplied."]},
    sources:[{source:"supplied_field_states",status:pairs.unknown?"degraded":"ok",records:pairs.selected}],
    degraded:pairs.unknown?[{source:"supplied_field_states",code:"partial_data",reason:"Some selected service-field states are unknown.",impact:"Unknown pairs are excluded from the score.",confidence_penalty:1-coverage}]:[],
    affected:review,impact:"Services with observed missing metadata only; compliance and operational impact are not established.",
    skillPath:"packages/pagerduty/src/tools/tl_required_field_audit/MIGRATION.md",
    rules:["Do not provide field values, account identifiers, or credentials.","Selected fields only; no account-wide audit or inferred field validity.","No automated remediation."],
    findings,nextAction:pairs.unknown||pairs.missing?{action:"Review missing and unknown presence states with the service owners.",why:"Missing observations and known missing fields require different follow-up."}:undefined,
  },now);
}
