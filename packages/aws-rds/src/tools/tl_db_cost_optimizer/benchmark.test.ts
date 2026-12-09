import { describe,it,expect } from "vitest";
import { DescribeDBInstancesCommand,DescribeReservedDBInstancesCommand } from "@aws-sdk/client-rds";
import type { ToolContext } from "@hugr/kernel/tool";
import type { RDSProvider } from "../../adapter/client.js";
import { dbCostOptimizerHandler } from "./handler.js";
import { buildRdsCostReport } from "./report.js";

const fixtures=[
  {DBInstanceIdentifier:"db-a",DBInstanceClass:"db.r4.large",StorageType:"gp2",AllocatedStorage:50},
  {DBInstanceIdentifier:"db-b",DBInstanceClass:"db.m5.large",StorageType:"gp3",AllocatedStorage:50},
];
const reservation={ReservedDBInstanceId:"fixture-reservation",DBInstanceClass:"db.m5.large",State:"active",DBInstanceCount:1};
const scope={region:"us-east-1",instanceIds:fixtures.map(r=>r.DBInstanceIdentifier),includeReservations:true};
const now=()=>new Date("2026-01-01T00:00:00Z");
const bytes=(value:unknown)=>Buffer.byteLength(JSON.stringify(value),"utf8");
describe("RDS cost pilot regression benchmark (synthetic, no network)",()=>{
  for(const scenario of ["complete","reservation_unavailable"] as const){
    it("records output size and API call counts: "+scenario,async()=>{
      let legacyCalls=0;
      const ctx={provider:{rds:{send:async(command:unknown)=>{
        legacyCalls++;
        if(command instanceof DescribeDBInstancesCommand)return {DBInstances:fixtures};
        if(command instanceof DescribeReservedDBInstancesCommand){
          if(scenario==="reservation_unavailable")throw Error("403");
          return {ReservedDBInstances:[reservation]};
        }
        throw Error("unexpected fixture operation");
      }}}} as unknown as ToolContext<RDSProvider>;
      const legacy=await dbCostOptimizerHandler({limit:50},ctx);
      const reader={
        region:async()=>"us-east-1",
        instance:async(id:string)=>({DBInstances:fixtures.filter(r=>r.DBInstanceIdentifier===id)}),
        reservations:async()=>{
          if(scenario==="reservation_unavailable")throw Error("403");
          return {ReservedDBInstances:[reservation]};
        },
      };
      const report=await buildRdsCostReport(scope,reader,new AbortController().signal,now);
      if(report.kind!=="validated")throw Error("expected validated fixture report");
      const e=report.envelope;
      const previousEnvelopeBytes=scenario==="complete"?3776:4278;
      const measurement={
        scenario,scope:"two synthetic instances, optional reservation context",
        legacy:{serializedResultBytes:bytes(legacy),logicalProviderCalls:legacyCalls},
        candidate:{serializedEnvelopeBytes:report.utf8Bytes,logicalProviderCalls:e.findings.calls.instance+e.findings.calls.reservation,
          mcpResultBytes:bytes({content:[{type:"text",text:JSON.stringify(e)}],structuredContent:e})},
        previousEnvelopeBytes, envelopeReductionPercent:Math.round((1-report.utf8Bytes/previousEnvelopeBytes)*10000)/100,
        evidence:{selected:e.decision.counts.selected,assessable:e.decision.counts.assessable,flagged:e.decision.counts.flagged_assessable,
          reservationState:e.findings.reservationContext.state,savingsUsd:e.impact.estimated_cost_usd},
      };
      console.info("HUGR_RDS_PILOT_BENCHMARK "+JSON.stringify(measurement));
      expect(measurement.legacy.logicalProviderCalls).toBe(2);
      expect(measurement.candidate.logicalProviderCalls).toBe(3);
      expect(measurement.candidate.serializedEnvelopeBytes).toBeLessThanOrEqual(20000);
      expect(measurement.candidate.serializedEnvelopeBytes).toBeLessThan(previousEnvelopeBytes);
      expect(e.findings.assessment.findings.every(flag=>e.findings.instances.records.some(row=>row.id===flag.id))).toBe(true);
      expect(e.decision.score).toBe(50);
      expect(e.impact.estimated_cost_usd).toBeNull();
      if(scenario==="reservation_unavailable"){
        expect(e.findings.assessment.classCounts.every(c=>c.observedActiveReservedUnits===null)).toBe(true);
        expect(e.degraded).toContainEqual(expect.objectContaining({code:"access_denied"}));
      }else{
        expect(e.findings.assessment.classCounts).toContainEqual({instanceClass:"db.m5.large",observedInstances:1,observedActiveReservedUnits:1});
      }
    });
  }
});
