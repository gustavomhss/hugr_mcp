import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const latency="sentry_latency_quantile_snapshot",deployment="vercel_deployment_outcome_snapshot",storage="aws_rds_storage_headroom_snapshot";
const fixture=fileURLToPath(new URL("./latency-deployment-storage-fixture-server.ts",import.meta.url));
const quantile=(quantileMs:number)=>({state:"complete",sampleCount:100,quantileMs});
const latencyInput={scopeAlias:"sample",comparisonKey:"same_workload",quantile:"p95",selectionState:"complete",baselineStart:100,baselineEnd:200,recentStart:300,recentEnd:400,minimumSamples:10,increaseThresholdPercent:25,
  rows:[{alias:"a",baseline:quantile(100),recent:quantile(125)},{alias:"b",baseline:quantile(100),recent:quantile(90)}]};
const deploymentInput={scopeAlias:"sample",windowStart:100,windowEnd:200,basis:"distinct_selected_deployment_attempts",selectionState:"complete",
  attempts:[{alias:"a",target:"production",outcome:"failed"},{alias:"b",target:"production",outcome:"succeeded"},{alias:"c",target:"preview",outcome:"succeeded"}]};
const storageInput={scopeAlias:"sample",capturedAt:500,basis:"matching_usable_capacity_and_free_mib",selectionState:"complete",reviewBelowOrAtPercent:20,
  observations:[{alias:"a",capacityMiB:100,freeMiB:20},{alias:"b",capacityMiB:100,freeMiB:50}]};
const cases:SnapshotCase[]=[
  {name:latency,args:latencyInput,expected:{decision:{score:50,confidence:1},findings:{counts:{comparable:2,increaseAtThreshold:1},rows:[{alias:"a",deltaMs:25,relativeIncreasePercent:25},{alias:"b",deltaMs:-10,relativeIncreasePercent:-10}]}}},
  {name:deployment,args:deploymentInput,expected:{decision:{score:33.33,confidence:1},findings:{counts:{selected:3,failed:1,succeeded:2},groups:[{target:"production",observedFailurePercent:50},{target:"preview",observedFailurePercent:0},{target:"unknown",observedFailurePercent:null}]}}},
  {name:storage,args:storageInput,expected:{decision:{score:50,confidence:1},findings:{counts:{comparable:2,atOrBelowThreshold:1},observations:[{alias:"a",usedMiB:80,freePercent:20},{alias:"b",usedMiB:50,freePercent:50}]}}},
];
describe("latency, deployment and storage staged offline reviews",()=>{
  it("preserves all three canonical results in both real stdio text policies",async()=>{
    await verifySnapshotTextParity(fixture,cases,"HUGR_LATENCY_DEPLOYMENT_STORAGE_STDIO");
  });
  it("rejects unsupported raw provider fields and unscorable observations",async()=>{
    await withSnapshotClient(fixture,["summary"],async client=>{
      const bad=await callSnapshot(client,latency,{...latencyInput,query:"synthetic-private-detail"});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-private-detail");
      expect(await callSnapshot(client,deployment,{...deploymentInput,attempts:[{...deploymentInput.attempts[0],deploymentUrl:"unsupported"}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(await callSnapshot(client,storage,{...storageInput,basis:"allocated_storage_only"})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(await callSnapshot(client,latency,{...latencyInput,rows:[{alias:"a",baseline:quantile(0),recent:quantile(10)}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await callSnapshot(client,deployment,{...deploymentInput,attempts:[{alias:"a",target:"preview",outcome:"pending"}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await callSnapshot(client,storage,{...storageInput,observations:[{alias:"a",capacityMiB:0,freeMiB:0}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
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
      for(const name of ["sentry_latency_spike_investigation","vercel_deployment_failure_triage","aws_rds_db_instance_health","aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(name);
        expect(await callSnapshot(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
      expect(names).toContain("supabase_recovery_window_evidence_snapshot");
    });
  });
});
