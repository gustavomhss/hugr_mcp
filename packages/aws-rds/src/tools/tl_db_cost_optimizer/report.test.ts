import { describe,it,expect,vi } from "vitest";
import { buildRdsCostReport,RdsCostFindingsSchema,RDS_COST_TOOL } from "./report.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00.000Z");
const signal=()=>new AbortController().signal;
const scope={region:"us-east-1",instanceIds:["db-b","db-a"],includeReservations:false};
const row=(id:string)=>({DBInstanceIdentifier:id,DBInstanceClass:"db.m5.large",StorageType:id==="db-a"?"gp2":"gp3",AllocatedStorage:50});
const reader=()=>({region:vi.fn(async()=>"us-east-1"),instance:vi.fn(async(id:string,_s:AbortSignal):Promise<unknown>=>({DBInstances:[row(id)]})),reservations:vi.fn(async(_m:string|undefined,_s:AbortSignal):Promise<unknown>=>({ReservedDBInstances:[]}))});
describe("RDS cost canonical candidate report",()=>{
  it("validates the entire typed result without silently dropping findings",async()=>{
    const r=await buildRdsCostReport(scope,reader(),signal(),now);
    expect(r.kind).toBe("validated");if(r.kind!=="validated")throw Error("not scored");
    expect(r.envelope).toMatchObject({protocol:"hugr/1",tool:RDS_COST_TOOL,generated_at:now().toISOString(),decision:{score:50,confidence:1,verdict:"review_flags_observed"},impact:{estimated_cost_usd:null},findings:{selectedInstances:["db-a","db-b"],calls:{instance:2,reservation:0}}});
    expect(prepareQualifiedEnvelope(RDS_COST_TOOL,r.envelope,RdsCostFindingsSchema).ok).toBe(true);
    expect(r.envelope.findings.instances.records).toHaveLength(2);
    expect(r.envelope.degraded).toContainEqual(expect.objectContaining({code:"not_configured",confidence_penalty:0}));
    expect(r.envelope.next_actions.every(a=>!a.mutating&&!a.command)).toBe(true);
  });
  it("retains exact evidence for every normalized flag reference",async()=>{
    const rd=reader();
    rd.instance.mockImplementation(async id=>({DBInstances:[{...row(id),DBInstanceClass:"db.r4.large",StorageType:"gp2"}]}));
    const r=await buildRdsCostReport(scope,rd,signal(),now);
    if(r.kind!=="validated")throw Error("not scored");
    const {assessment,instances}=r.envelope.findings;
    expect(assessment.findings).toEqual([
      {id:"db-a",rule:"review_gp2_storage"},{id:"db-a",rule:"review_older_class"},
      {id:"db-b",rule:"review_gp2_storage"},{id:"db-b",rule:"review_older_class"},
    ]);
    for(const flag of assessment.findings){
      const observed=instances.records.filter(row=>row.id===flag.id);
      expect(observed).toHaveLength(1);
      expect(observed[0]).toMatchObject({instanceClass:"db.r4.large",storageType:"gp2",allocatedGiB:50});
    }
    expect(assessment.limitations.join(" ")).toContain("savings and actual reservation coverage are unknown");
    expect(r.envelope.decision.rationale).toEqual(["Confidence is assessable / selected, not probability. See findings.assessment.limitations."]);
  });
  it("uses a coverage proxy and reports failure separately from zero",async()=>{
    const rd=reader();rd.instance.mockRejectedValueOnce(new Error("403 private fixture value"));
    const r=await buildRdsCostReport(scope,rd,signal(),now);
    if(r.kind!=="validated")throw Error("not scored");
    expect(r.envelope.decision).toMatchObject({score:0,confidence:0.5,verdict:"partial_observation"});
    expect(r.envelope.degraded).toContainEqual(expect.objectContaining({code:"access_denied",confidence_penalty:0.5}));
    expect(JSON.stringify(r)).not.toContain("private fixture value");
  });
  it("does not publish a made-up numerical score with no assessable observations",async()=>{
    const rd=reader();rd.instance.mockResolvedValue({DBInstances:[]});
    const r=await buildRdsCostReport(scope,rd,signal(),now);
    expect(r).toMatchObject({kind:"not_scored",reason:"no_assessable_observations",findings:{assessment:{reviewSharePercent:null,observedInstances:0}}});
    expect(r).not.toHaveProperty("envelope");
  });
  it("counts partial flags separately from assessable denominator",async()=>{
    const rd=reader();rd.instance.mockResolvedValueOnce({DBInstances:[{DBInstanceIdentifier:"db-a",StorageType:"gp2"}]});
    const r=await buildRdsCostReport(scope,rd,signal(),now);
    if(r.kind!=="validated")throw Error("not scored");
    expect(r.envelope.decision).toMatchObject({score:0,confidence:0.5,counts:{flagged_assessable:0,flagged_observed:1}});
    expect(r.envelope.impact.affected_resources).toEqual(["db-a"]);
  });
  it("keeps reservation unit counts unknown after a denied optional call",async()=>{
    const rd=reader();rd.reservations.mockRejectedValue(new Error("403"));
    const r=await buildRdsCostReport({...scope,includeReservations:true},rd,signal(),now);
    if(r.kind!=="validated")throw Error("not scored");
    expect(r.envelope.decision.score).toBe(50);
    expect(r.envelope.findings.assessment.classCounts[0]?.observedActiveReservedUnits).toBeNull();
    expect(r.envelope.degraded).toContainEqual(expect.objectContaining({source:"rds_reservation_context",code:"access_denied",confidence_penalty:0}));
  });
  it("keeps a maximum selected-scope fixture within the publication byte budget",async()=>{
    const instanceIds=Array.from({length:10},(_,i)=>"db-"+String(i)+"a".repeat(59));
    const rd=reader();rd.instance.mockImplementation(async id=>({DBInstances:[{...row(id),DBInstanceClass:"db.r4.large",StorageType:"gp2"}]}));
    rd.reservations.mockResolvedValue({ReservedDBInstances:Array.from({length:100},(_,i)=>({ReservedDBInstanceId:"reservation-"+i,State:"active",DBInstanceClass:"db.r4.large",DBInstanceCount:1}))});
    const r=await buildRdsCostReport({...scope,instanceIds,includeReservations:true},rd,signal(),now);
    if(r.kind!=="validated")throw Error("not scored");
    expect(r.utf8Bytes).toBeLessThanOrEqual(20000);
    expect(r.envelope.findings.assessment.findings).toHaveLength(20);
    expect(r.envelope.findings.assessment.classCounts[0]?.observedActiveReservedUnits).toBe(100);
  });
  it("is deterministic for reordered selections with fixed time",async()=>{
    const a=await buildRdsCostReport(scope,reader(),signal(),now);
    const b=await buildRdsCostReport({...scope,instanceIds:[...scope.instanceIds].reverse()},reader(),signal(),now);
    expect(a).toEqual(b);
  });
});
