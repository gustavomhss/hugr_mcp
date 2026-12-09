// Offline FinOps assessment for a bounded, explicitly supplied RDS snapshot.
// No network requests, estimated savings, or resource mutation. This is the
// analytical core for the staged migration, not the production MCP adapter.
import { z } from "zod";

const sourceState = z.enum(["complete", "partial", "unavailable"]);
const id = z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/);
const instanceClass = z.string().max(60).regex(/^db\.[a-z0-9]+\.[a-z0-9]+$/);
const storageType = z.string().min(1).max(30).regex(/^[a-z0-9-]+$/);
export const CostSnapshotSchema = z.strictObject({
  instances: z.strictObject({
    state: sourceState,
    records: z.array(z.strictObject({
      id,
      instanceClass: instanceClass.nullable(),
      storageType: storageType.nullable(),
      allocatedGiB: z.number().int().positive().max(1_000_000).nullable(),
    })).max(100),
  }),
  reservations: z.strictObject({
    state: sourceState,
    records: z.array(z.strictObject({
      id,
      instanceClass: instanceClass.nullable(),
      active: z.boolean(),
      count: z.number().int().nonnegative().max(1_000_000).nullable(),
    })).max(100),
  }),
}).superRefine((s,ctx)=>{
  for(const source of ["instances","reservations"] as const){
    const {state,records}=s[source];
    if(state==="unavailable" && records.length)ctx.addIssue({code:"custom",path:[source,"records"],message:"Unavailable source cannot contain records"});
    if(new Set(records.map(r=>r.id)).size!==records.length)ctx.addIssue({code:"custom",path:[source,"records"],message:"Duplicate observation identifier"});
  }
});
export type CostSnapshot = z.infer<typeof CostSnapshotSchema>;

const rule = z.enum(["review_gp2_storage","review_older_class"]);
export const CostAssessmentSchema = z.strictObject({
  status: z.enum(["observed","partial","empty","unavailable","insufficient"]),
  observedInstances: z.number().int().nonnegative(),
  fullyAssessableInstances: z.number().int().nonnegative(),
  flaggedAssessableInstances: z.number().int().nonnegative(),
  reviewSharePercent: z.number().min(0).max(100).nullable(),
  findings: z.array(z.strictObject({id, rule, instanceClass:instanceClass.nullable(), storageType:storageType.nullable()})).max(200),
  classCounts: z.array(z.strictObject({instanceClass, observedInstances:z.number().int().nonnegative(), observedActiveReservedUnits:z.number().int().nonnegative().nullable()})).max(100),
  limitations: z.array(z.string()),
  estimatedSavingsUsd: z.null(),
});
export type CostAssessment = z.infer<typeof CostAssessmentSchema>;
const olderClass = /^(?:db\.(?:m4|r4|t2))\./;
const cmp = (a:string,b:string) => a<b?-1:a>b?1:0;

/** A review flag identifies metadata worth investigating, not eligibility or
 * a recommendation to change a database. Exact-class reservation unit counts
 * are descriptive; they must not be presented as actual billing coverage.
 */
export function assessCostSnapshot(raw: unknown): CostAssessment {
  const s=CostSnapshotSchema.parse(raw);
  const limitations:string[]=[
    "No prices, billing records, utilization or compatibility evidence supplied; savings and actual reservation coverage are unknown.",
    "Flags request a human review; they do not establish that a migration is feasible or economical.",
  ];
  if(s.instances.state!=="complete")limitations.push("Instance source is "+s.instances.state+"; do not extrapolate observations to the account.");
  if(s.reservations.state!=="complete")limitations.push("Reservation source is "+s.reservations.state+"; reservation unit counts are unknown.");
  const reservesComplete=s.reservations.state==="complete"&&s.reservations.records.every(r=>!r.active||(r.instanceClass!==null&&r.count!==null));
  if(s.reservations.state==="complete"&&!reservesComplete)limitations.push("Active reservation metadata is incomplete; reservation unit counts are unknown.");
  const classCounts=new Map<string,number>();
  const reserveCounts=new Map<string,number>();
  if(reservesComplete){
    for(const r of s.reservations.records){
      if(r.active&&r.instanceClass!==null&&r.count!==null)reserveCounts.set(r.instanceClass,(reserveCounts.get(r.instanceClass)??0)+r.count);
    }
  }
  const findings:CostAssessment["findings"]=[];
  let assessed=0,flagged=0;
  for(const r of s.instances.records){
    if(r.instanceClass!==null)classCounts.set(r.instanceClass,(classCounts.get(r.instanceClass)??0)+1);
    const fullyAssessable=r.instanceClass!==null&&r.storageType!==null&&r.allocatedGiB!==null;
    const rules:CostAssessment["findings"][number]["rule"][]=[];
    if(r.storageType==="gp2")rules.push("review_gp2_storage");
    if(r.instanceClass!==null&&olderClass.test(r.instanceClass))rules.push("review_older_class");
    if(fullyAssessable){assessed++;if(rules.length)flagged++;}
    for(const rule of rules)findings.push({id:r.id,rule,instanceClass:r.instanceClass,storageType:r.storageType});
  }
  if(assessed<s.instances.records.length)limitations.push("Some instance observations lack class, storage type or allocation; the review-share denominator excludes them.");
  const status:CostAssessment["status"]=s.instances.state==="unavailable"?"unavailable":
    s.instances.state==="partial"?"partial":
    s.instances.records.length===0?"empty":
    assessed===0?"insufficient":
    assessed<s.instances.records.length?"partial":"observed";
  return CostAssessmentSchema.parse({
    status, observedInstances:s.instances.records.length,fullyAssessableInstances:assessed,flaggedAssessableInstances:flagged,
    reviewSharePercent:assessed===0?null:Math.round(10000*flagged/assessed)/100,
    findings:findings.sort((a,b)=>cmp(a.id,b.id)||cmp(a.rule,b.rule)),
    classCounts:[...classCounts].sort(([a],[b])=>cmp(a,b)).map(([instanceClass,observedInstances])=>({
      instanceClass,observedInstances,observedActiveReservedUnits:reservesComplete?(reserveCounts.get(instanceClass)??0):null,
    })),
    limitations,estimatedSavingsUsd:null,
  });
}
