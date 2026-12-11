import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const name="stripe_entitlement_cohort_snapshot";
const fixture=fileURLToPath(new URL("./entitlement-cohort-fixture-server.ts",import.meta.url));
const input={scopeAlias:"sample",capturedAt:500,basis:"disjoint_unique_expected_recipients",selectionState:"complete",
  cohorts:[{alias:"b",expectedRecipients:90,present:90,confirmedAbsent:0,unknown:0},{alias:"a",expectedRecipients:10,present:0,confirmedAbsent:10,unknown:0}]};
const cases:SnapshotCase[]=[{name,args:input,expected:{decision:{score:10,confidence:1},findings:{counts:{expectedRecipients:100,comparable:100,present:90,confirmedAbsent:10,unknown:0},cohorts:[{alias:"a",observedAbsencePercent:100},{alias:"b",observedAbsencePercent:0}]}}}];
describe("qualified offline entitlement cohort MCP candidate",()=>{
  it("preserves canonical evidence in both real stdio modes",async()=>{
    await verifySnapshotTextParity(fixture,cases,"HUGR_ENTITLEMENT_COHORT_STDIO");
  });
  it("rejects raw fields, inconsistent counts and unscorable evidence without leaking invalid inputs",async()=>{
    await withSnapshotClient(fixture,["summary"],async client=>{
      const bad=await callSnapshot(client,name,{...input,customerId:"synthetic-unsupported-detail"});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-unsupported-detail");
      expect(await callSnapshot(client,name,{...input,cohorts:[{alias:"a",expectedRecipients:1,present:1,confirmedAbsent:1,unknown:0}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      for(const cohorts of [[{alias:"a",expectedRecipients:1,present:0,confirmedAbsent:0,unknown:1}],[{alias:"a",expectedRecipients:0,present:0,confirmedAbsent:0,unknown:0}]]){
        expect(await callSnapshot(client,name,{...input,cohorts})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      }
    });
  });
  it("exposes only the reviewed offline tool through the production CLI",async()=>{
    await withSnapshotClient(productionEntry,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      expect(names).toContain(name);
      expect(await callSnapshot(client,name,input)).toMatchObject({structuredContent:{tool:name,...cases[0]!.expected}});
      const legacy="stripe_entitlement_rollout_verifier";
      expect(names).not.toContain(legacy);
      expect(await callSnapshot(client,legacy,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
    });
  });
});
