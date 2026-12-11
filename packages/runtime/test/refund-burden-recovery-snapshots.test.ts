import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const refund="stripe_refund_amount_review_snapshot",burden="pd_assignment_burden_snapshot",recovery="supabase_recovery_window_evidence_snapshot";
const fixture=fileURLToPath(new URL("./refund-burden-recovery-fixture-server.ts",import.meta.url));
const refundInput={scopeAlias:"sample",capturedAt:500,currency:"USD",basis:"disjoint_confirmed_and_pending_refunds",selectionState:"complete",
  cases:[{alias:"a",capturedMinor:1000,expectedRefundMinor:700,refundState:"complete",observedConfirmedMinor:300,observedPendingMinor:400},
    {alias:"b",capturedMinor:1000,expectedRefundMinor:500,refundState:"complete",observedConfirmedMinor:500,observedPendingMinor:0}]};
const burdenInput={scopeAlias:"sample",windowStart:100,windowEnd:60100,basis:"unique_assigned_minutes",selectionState:"complete",reviewMultiplier:2,
  members:[50,100,100,200,300].map((assignedMinutes,i)=>({alias:"member"+i,assignedMinutes}))};
const recoveryInput={scopeAlias:"sample",capturedAt:500,basis:"reported_recoverable_intervals",intervalState:"complete",
  intervals:[{start:100,end:200},{start:300,end:400}],targets:[{alias:"a",at:100},{alias:"b",at:250},{alias:"c",at:350}]};
const cases:SnapshotCase[]=[
  {name:refund,args:refundInput,expected:{decision:{score:50,confidence:1},findings:{observedComparableConfirmedMinor:800,observedComparablePendingMinor:400,comparableExpectedMinor:1200}}},
  {name:burden,args:burdenInput,expected:{decision:{score:20,confidence:1},findings:{observedMedianMinutes:100,observedThresholdMinutes:200,counts:{known:5,aboveThreshold:1}}}},
  {name:recovery,args:recoveryInput,expected:{decision:{score:66.67,confidence:1},findings:{counts:{selected:3,comparable:3,inside:2,outsideComplete:1,unknown:0}}}},
];
describe("refund, assignment and recovery-window staged offline reviews",()=>{
  it("preserves all three canonical results in both real stdio text policies",async()=>{
    await verifySnapshotTextParity(fixture,cases,"HUGR_REFUND_BURDEN_RECOVERY_STDIO");
  });
  it("rejects unsupported raw fields and unscorable observations",async()=>{
    await withSnapshotClient(fixture,["summary"],async client=>{
      const bad=await callSnapshot(client,refund,{...refundInput,customerId:"synthetic-private-detail"});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-private-detail");
      expect(await callSnapshot(client,burden,{...burdenInput,members:[{...burdenInput.members[0],schedule:"unsupported"},...burdenInput.members.slice(1)]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(await callSnapshot(client,recovery,{...recoveryInput,basis:"backup_creation_range"})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(await callSnapshot(client,refund,{...refundInput,cases:[{...refundInput.cases[0],expectedRefundMinor:1001}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await callSnapshot(client,burden,{...burdenInput,members:burdenInput.members.map(r=>({...r,assignedMinutes:0}))})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await callSnapshot(client,recovery,{...recoveryInput,intervalState:"unavailable",intervals:[]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
    });
  });
  it("invokes reviewed offline snapshots without exposing legacy live names",async()=>{
    await withSnapshotClient(productionEntry,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      for(const t of cases){
        expect(names).toContain(t.name);
        const result=await callSnapshot(client,t.name,t.args);
        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toMatchObject({tool:t.name,...t.expected});
      }
      for(const name of ["stripe_ops_charge_refund_resolver","pd_oncall_program_health_audit","supabase_pitr_restore_readiness","aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(name);
        expect(await callSnapshot(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
      expect(names).toContain("stripe_cancellation_rate_snapshot");
    });
  });
});
