import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const fixture=fileURLToPath(new URL("./grouping-pool-release-fixture-server.ts",import.meta.url));
const cases:SnapshotCase[]=[
  {
    "name": "pd_grouping_observation_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "complete",
      "basis": "disjoint_alerts_partitioned_into_nonempty_groups",
      "rows": [
        {
          "alias": "b",
          "state": "complete",
          "distinctAlerts": 90,
          "distinctGroups": 90
        },
        {
          "alias": "a",
          "state": "complete",
          "distinctAlerts": 10,
          "distinctGroups": 2
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 8,
        "confidence": 1
      },
      "findings": {
        "counts": {
          "alerts": 100,
          "groups": 92,
          "comparable": 2
        },
        "coalescedPercent": 8
      }
    }
  },
  {
    "name": "supabase_projected_connection_budget_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "matching_nonoverlapping_connection_budget",
      "rows": [
        {
          "alias": "a",
          "budget": 100,
          "observed": 80,
          "additional": 20
        },
        {
          "alias": "b",
          "budget": 100,
          "observed": 90,
          "additional": 20
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 1
      },
      "findings": {
        "counts": {
          "comparable": 2,
          "exceedsBudget": 1
        },
        "rows": [
          {
            "alias": "a",
            "projected": 100,
            "remaining": 0
          },
          {
            "alias": "b",
            "projected": 110,
            "remaining": -10
          }
        ]
      }
    }
  },
  {
    "name": "vercel_release_flag_comparison_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "matching_nonsecurity_release_flags",
      "rows": [
        {
          "alias": "a",
          "expected": "enabled",
          "observed": "disabled"
        },
        {
          "alias": "b",
          "expected": "disabled",
          "observed": "disabled"
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 1
      },
      "findings": {
        "counts": {
          "comparable": 2,
          "matched": 1,
          "different": 1
        },
        "rows": [
          {
            "alias": "a",
            "check": "different"
          },
          {
            "alias": "b",
            "check": "matched"
          }
        ]
      }
    }
  }
];
const unknownRows=[
  [
    {
      "alias": "a",
      "state": "unavailable",
      "distinctAlerts": null,
      "distinctGroups": null
    }
  ],
  [
    {
      "alias": "a",
      "budget": null,
      "observed": 0,
      "additional": 0
    }
  ],
  [
    {
      "alias": "a",
      "expected": "enabled",
      "observed": "unknown"
    }
  ]
];
const legacy=["pd_alert_grouping_diagnosis","supabase_replica_scale_readiness","vercel_feature_flag_deployment_state"];
describe("qualified offline grouping, connection budget and release flag observations",()=>{
 it("preserves canonical results in both real stdio modes",async()=>{
  await verifySnapshotTextParity(fixture,cases,"HUGR_GROUPING_POOL_RELEASE_STDIO");
 });
 it("rejects unsupported inputs and valid unscorable observations",async()=>{
  await withSnapshotClient(fixture,["summary"],async client=>{
   for(const [i,t] of cases.entries()){
    const bad=await callSnapshot(client,t.name,{...t.args,rawProviderField:"synthetic-unsupported-detail"});
    expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
    expect(JSON.stringify(bad)).not.toContain("synthetic-unsupported-detail");
    expect(await callSnapshot(client,t.name,{...t.args,rows:unknownRows[i]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
   }
  });
 });
 it("exposes the reviewed offline tools but not legacy names through production CLI",async()=>{
  await withSnapshotClient(productionEntry,[],async client=>{
   const names=(await client.listTools()).tools.map(t=>t.name);
   for(const t of cases){
    expect(names).toContain(t.name);
    expect(await callSnapshot(client,t.name,t.args)).toMatchObject({structuredContent:{tool:t.name,...t.expected}});
   }
   for(const name of legacy){
    expect(names).not.toContain(name);
    expect(await callSnapshot(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
   }
  });
 });
});
