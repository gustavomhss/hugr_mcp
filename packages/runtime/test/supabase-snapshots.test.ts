import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const charge="supabase_project_charge_review_snapshot",utilization="supabase_connection_utilization_snapshot";
const fixture=fileURLToPath(new URL("./supabase-snapshot-fixture-server.ts",import.meta.url));
const chargeInput={scopeAlias:"sample",periodStart:100,periodEnd:200,currency:"USD",basis:"nonnegative_gross_charges",selectionState:"complete",
  projects:[{alias:"a",chargeState:"complete",observedGrossMinor:1500,observedAddonMinor:400,budgetMinor:1000},{alias:"b",chargeState:"complete",observedGrossMinor:800,observedAddonMinor:0,budgetMinor:1000}]};
const utilizationInput={scopeAlias:"sample",capturedAt:500,measurementBasis:"client_connections",selectionState:"complete",reviewAtPercent:80,
  observations:[{alias:"a",observedConnections:80,capacity:100},{alias:"b",observedConnections:50,capacity:100},{alias:"c",observedConnections:110,capacity:100}]};
const cases:SnapshotCase[]=[
  {name:charge,args:chargeInput,expected:{decision:{score:50,confidence:1},findings:{observedGrossMinor:2300,exactSelectedGrossMinor:2300,observedAddonMinor:400}}},
  {name:utilization,args:utilizationInput,expected:{decision:{score:66.67,confidence:1},findings:{counts:{comparable:3,aboveCapacity:1,atOrAboveReviewThreshold:2,belowThreshold:1}}}},
];
describe("Supabase staged offline snapshots",()=>{
  it("preserves canonical evidence through stdio in both text modes",async()=>{
    await verifySnapshotTextParity(fixture,cases,"HUGR_SUPABASE_STDIO_BENCHMARK");
  });
  it("rejects unsupported fields and refuses unscorable observations",async()=>{
    await withSnapshotClient(fixture,["summary"],async client=>{
      const bad=await callSnapshot(client,charge,{...chargeInput,credential:"synthetic-private-detail"});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-private-detail");
      expect(await callSnapshot(client,charge,{...chargeInput,projects:[{alias:"a",chargeState:"unavailable",observedGrossMinor:null,observedAddonMinor:null,budgetMinor:1000}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await callSnapshot(client,utilization,{...utilizationInput,observations:[{alias:"a",observedConnections:0,capacity:0}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
    });
  });
  it("invokes the reviewed offline snapshots without exposing legacy live names",async()=>{
    await withSnapshotClient(productionEntry,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      for(const t of cases){
        expect(names).toContain(t.name);
        const result=await callSnapshot(client,t.name,t.args);
        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toMatchObject({tool:t.name,...t.expected});
      }
      for(const name of ["supabase_fleet_cost_audit","supabase_connection_pool_diagnostics","aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(name);
        expect(await callSnapshot(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
      expect(names).toContain("aws_lambda_reserved_capacity_snapshot");
    });
  });
});
