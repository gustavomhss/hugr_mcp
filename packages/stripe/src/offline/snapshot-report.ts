// Common envelope construction for deterministic, explicitly supplied
// accounting snapshots. These tools have no provider client or credential access.
import { z } from "zod";
import type { HugrEnvelope, DegradedEntry, SourceStatus } from "@hugr-datadog/shared/protocol";

export const observationId=z.string().min(1).max(48).regex(/^[a-zA-Z0-9_-]+$/);
export const currencyCode=z.string().regex(/^[a-z]{3}$/);
export const epochSeconds=z.number().int().min(1).max(4_102_444_800);
// Bound arithmetic so even the largest supported input stays within safe integer range.
export const signedMinor=z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000);
export const nonnegativeMinor=signedMinor.min(0);
export const sourceState=z.enum(["complete","partial","unavailable"]);
export type SnapshotReport<F> =
  | {kind:"not_scored";reason:"insufficient_evidence";findings:F}
  | {kind:"validated_candidate";envelope:HugrEnvelope<F>};
export const pct=(n:number,d:number)=>Math.round(10000*n/d)/100;
export const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;

export function snapshotReport<F>(config:{
  tool:string;scope:HugrEnvelope<F>["scope"];decision:HugrEnvelope<F>["decision"];
  sources:SourceStatus[];degraded:DegradedEntry[];affected:string[];impact:string;
  skillPath:string;rules:string[];findings:F;
  nextAction?:{action:string;why:string};
},now:()=>Date):SnapshotReport<F>{
  return {kind:"validated_candidate",envelope:{
    protocol:"hugr/1",tool:config.tool,generated_at:now().toISOString(),scope:config.scope,
    decision:config.decision,
    onset:{detected:false,first_breach_at:null,last_breach_at:null,ongoing:false,duration_minutes:null,signal:null,source:null,method:"Supplied snapshot; onset not assessed."},
    join:{keys:[],sources:config.sources,edges:[],correlations:[]},
    memory:{key:config.tool,store:"disabled",previous_run_at:null,runs_seen:0,trend:"unknown",deltas:{},baseline:null,new_items:[],resolved_items:[],persisted:false},
    impact:{summary:config.impact,affected_count:config.affected.length,affected_resources:config.affected,blast_radius:{operational_impact_known:false},estimated_cost_usd:null,cost_model:null},
    next_actions:config.nextAction?[{rank:1,priority:"info",...config.nextAction,command:"",api_call:"",mutating:false}]:[],
    degraded:config.degraded,skill:{skill:config.tool,version:"1",path:config.skillPath,rules:config.rules,interpret:["Results describe only the supplied observations; provenance is not independently verified."]},findings:config.findings,
  }};
}
