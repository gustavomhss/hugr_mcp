import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const ec2="aws_ec2_status_check_snapshot",sentry="sentry_alert_frequency_snapshot",vercel="vercel_log_drain_evidence_snapshot";
const fixture=fileURLToPath(new URL("./instance-alert-drain-fixture-server.ts",import.meta.url));
const ec2Input={scopeAlias:"sample",capturedAt:500,selectionState:"complete",observations:[
  {alias:"a",instanceState:"running",systemCheck:"ok",guestCheck:"ok",storageCheck:"ok"},
  {alias:"b",instanceState:"running",systemCheck:"impaired",guestCheck:"ok",storageCheck:"unknown"},
  {alias:"c",instanceState:"running",systemCheck:"unknown",guestCheck:"unknown",storageCheck:"ok"},
]};
const sentryInput={scopeAlias:"sample",windowStart:100,windowEnd:200,basis:"distinct_rule_attributed_incidents",selectionState:"complete",reviewAtLeastIncidents:5,rules:[
  {alias:"a",state:"complete",observedIncidents:6},{alias:"b",state:"complete",observedIncidents:0},{alias:"c",state:"partial",observedIncidents:7},
]};
const vercelInput={scopeAlias:"sample",capturedAt:500,selectionState:"complete",drains:[
  {alias:"a",configState:"complete",enabledState:"enabled",sourceState:"present",probeState:"observed_success"},
  {alias:"b",configState:"complete",enabledState:"enabled",sourceState:"present",probeState:"observed_failure"},
  {alias:"c",configState:"partial",enabledState:"unknown",sourceState:"unknown",probeState:"not_tested"},
]};
const cases:SnapshotCase[]=[
  {name:ec2,args:ec2Input,expected:{decision:{score:50,verdict:"partial_check_observations"},findings:{counts:{selected:3,comparable:2,impaired:1,incomplete:1}}}},
  {name:sentry,args:sentryInput,expected:{decision:{score:50,verdict:"partial_alert_counts"},findings:{counts:{selected:3,comparable:2,atOrAboveThreshold:1,partialObservedAbove:1}}}},
  {name:vercel,args:vercelInput,expected:{decision:{score:50,verdict:"partial_drain_evidence"},findings:{counts:{selected:3,comparable:2,reviewFlags:1,positiveProbes:1,unresolved:1}}}},
];
describe("offline EC2 status, Sentry alert frequency and Vercel drain observations",()=>{
  it("preserves all three canonical results across real stdio policies",async()=>{
    await verifySnapshotTextParity(fixture,cases,"HUGR_INSTANCE_ALERT_DRAIN_STDIO");
  });
  it("rejects unsupported input and missing comparable evidence",async()=>{
    await withSnapshotClient(fixture,["summary"],async client=>{
      const bad=await callSnapshot(client,ec2,{...ec2Input,credential:"synthetic-private-detail"});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-private-detail");
      expect(await callSnapshot(client,sentry,{...sentryInput,rules:[{alias:"a",state:"unavailable",observedIncidents:0}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(await callSnapshot(client,vercel,{...vercelInput,drains:[{alias:"a",configState:"unavailable",enabledState:"enabled",sourceState:"unknown",probeState:"unknown"}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(await callSnapshot(client,ec2,{...ec2Input,observations:[{alias:"a",instanceState:"not_running",systemCheck:"ok",guestCheck:"ok",storageCheck:"ok"}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await callSnapshot(client,sentry,{...sentryInput,rules:[{alias:"a",state:"partial",observedIncidents:10}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await callSnapshot(client,vercel,{...vercelInput,drains:[{alias:"a",configState:"complete",enabledState:"enabled",sourceState:"present",probeState:"not_tested"}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
    });
  });
  it("invokes reviewed offline tools through production without exposing legacy names",async()=>{
    await withSnapshotClient(productionEntry,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      for(const t of cases){
        expect(names).toContain(t.name);
        const result=await callSnapshot(client,t.name,t.args);
        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toMatchObject({tool:t.name,...t.expected});
      }
      for(const name of ["aws_ec2_instance_health_triage","sentry_alert_noise_audit","vercel_log_drain_health_check","aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(name);
        expect(await callSnapshot(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
      expect(names).toContain("aws_rds_storage_headroom_snapshot");
    });
  });
});
