// Pure arithmetic over supplied normalized gross-charge observations.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const PROJECT_CHARGE_SNAPSHOT_TOOL="supabase_project_charge_review_snapshot";
const amount=z.number().int().min(0).max(1_000_000_000_000);
const total=z.number().int().min(0).max(24_000_000_000_000);
const state=z.enum(["complete","partial","unavailable"]);
const row=z.strictObject({
  alias:observationId,
  chargeState:state,
  observedGrossMinor:amount.nullable(),
  observedAddonMinor:amount.nullable(),
  budgetMinor:amount.nullable(),
});
export const ProjectChargeSnapshotInput=z.strictObject({
  scopeAlias:observationId,periodStart:epochSeconds,periodEnd:epochSeconds,
  currency:z.string().regex(/^[A-Z]{3}$/).describe("Operator-supplied common currency code; amounts use the same minor unit."),
  basis:z.literal("nonnegative_gross_charges").describe("Same period and currency; gross charges before credits and refunds; add-ons are a subset of observed gross."),
  selectionState:z.enum(["complete","partial"]),
  projects:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
  if(s.periodEnd<=s.periodStart)ctx.addIssue({code:"custom",message:"Expected an ordered nonempty billing interval"});
  if(new Set(s.projects.map(r=>r.alias)).size!==s.projects.length)ctx.addIssue({code:"custom",message:"Duplicate project alias"});
  for(const r of s.projects){
    if((r.chargeState==="unavailable")!==(r.observedGrossMinor===null)
      || (r.observedAddonMinor!==null&&(r.observedGrossMinor===null||r.observedAddonMinor>r.observedGrossMinor))){
      ctx.addIssue({code:"custom",message:"Contradictory observed charge state or add-on subset"});
    }
  }
});
const check=z.enum(["above_budget","within_budget","partial_observed_above_budget","partial_charge","unknown_charge","unknown_budget"]);
const n=z.number().int().nonnegative();
export const ProjectChargeSnapshotFindings=z.strictObject({
  currency:ProjectChargeSnapshotInput.shape.currency,basis:ProjectChargeSnapshotInput.shape.basis,
  selectionState:ProjectChargeSnapshotInput.shape.selectionState,
  projects:z.array(row.extend({check,budgetDifferenceMinor:z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000).nullable()})).max(24),
  counts:z.strictObject({selected:n,complete:n,partial:n,unavailable:n,comparable:n,aboveBudget:n,observedPartialAboveBudget:n,knownAddon:n}),
  observedGrossMinor:total.nullable(),
  exactSelectedGrossMinor:total.nullable(),
  observedAddonMinor:total.nullable(),
  exactComparableGrossMinor:total.nullable(),
  exactComparableBudgetMinor:total.nullable(),
  aboveBudgetPercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof ProjectChargeSnapshotFindings>;
type Row=Findings["projects"][number];
export function assessProjectChargeSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=ProjectChargeSnapshotInput.parse(raw);
  const projects=s.projects.map<Row>(r=>{
    const difference=r.chargeState==="complete"&&r.observedGrossMinor!==null&&r.budgetMinor!==null?r.observedGrossMinor-r.budgetMinor:null;
    const check:Row["check"]=r.chargeState==="unavailable"?"unknown_charge"
      :r.chargeState==="partial"?(r.budgetMinor!==null&&r.observedGrossMinor!>r.budgetMinor?"partial_observed_above_budget":"partial_charge")
      :difference===null?"unknown_budget":difference>0?"above_budget":"within_budget";
    return {...r,check,budgetDifferenceMinor:difference};
  }).sort((a,b)=>compare(a.alias,b.alias));
  const selected=projects.length,observed=projects.filter(r=>r.observedGrossMinor!==null),complete=projects.filter(r=>r.chargeState==="complete").length;
  const comparable=projects.filter(r=>r.budgetDifferenceMinor!==null);
  const addons=projects.filter(r=>r.observedAddonMinor!==null);
  const aboveBudget=comparable.filter(r=>r.check==="above_budget").length;
  const counts={selected,complete,partial:projects.filter(r=>r.chargeState==="partial").length,
    unavailable:selected-observed.length,comparable:comparable.length,aboveBudget,
    observedPartialAboveBudget:projects.filter(r=>r.check==="partial_observed_above_budget").length,knownAddon:addons.length};
  const sumObserved=observed.length?observed.reduce((a,r)=>a+r.observedGrossMinor!,0):null;
  const findings=ProjectChargeSnapshotFindings.parse({
    currency:s.currency,basis:s.basis,selectionState:s.selectionState,projects,counts,
    observedGrossMinor:sumObserved,exactSelectedGrossMinor:complete===selected?sumObserved:null,
    observedAddonMinor:addons.length?addons.reduce((a,r)=>a+r.observedAddonMinor!,0):null,
    exactComparableGrossMinor:comparable.length?comparable.reduce((a,r)=>a+r.observedGrossMinor!,0):null,
    exactComparableBudgetMinor:comparable.length?comparable.reduce((a,r)=>a+r.budgetMinor!,0):null,
    aboveBudgetPercent:comparable.length?pct(aboveBudget,comparable.length):null,
  });
  if(findings.aboveBudgetPercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=comparable.length/selected;
  const partial=s.selectionState!=="complete"||comparable.length!==selected;
  const affected=projects.filter(r=>r.check==="above_budget"||r.check==="partial_observed_above_budget").map(r=>r.alias);
  return snapshotReport({
    tool:PROJECT_CHARGE_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,period_start:s.periodStart,period_end:s.periodEnd,source:"operator-supplied normalized gross charges and budgets"},
    decision:{verdict:partial?"partial_charge_review":affected.length?"observed_budget_exceedance":"observed_within_budget",
      headline:aboveBudget+" / "+comparable.length+" comparable selected projects exceed their supplied gross-charge budgets.",
      score:findings.aboveBudgetPercent,score_semantics:"Above budget / comparable complete charge observations (%); not savings, waste or net invoice amount.",
      confidence:coverage,counts,rationale:["Use one period, currency and nonnegative gross-charge basis. Partial charges are observed lower bounds, excluded from the exact budget comparison denominator. Add-on amounts are subsets, not extra charges."]},
    sources:[{source:"supplied_charge_observations",status:partial?"degraded":"ok",records:selected}],
    degraded:partial?[{source:"supplied_charge_observations",code:"partial_data",reason:"Some selected charges, budgets or inventory coverage are incomplete.",impact:"No extrapolation or exact fleet total.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Supplied budget comparisons only; actual net billing, savings and operational impact are unknown.",
    skillPath:"packages/supabase/src/tools/tl_fleet_cost_audit/MIGRATION.md",
    rules:["Integer minor units; no FX, price lookup, or inferred costs.","Do not count add-on subsets twice. Unknown charges are not zero.","No idle classification, pause eligibility, or automatic changes."],
    findings,nextAction:partial||affected.length?{action:"Review the supplied charge and budget observations against complete billing records.",why:"The normalized gross-charge comparison does not justify resource or billing changes."}:undefined,
  },now);
}
