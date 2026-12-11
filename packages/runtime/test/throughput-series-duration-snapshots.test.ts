import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const fixture=fileURLToPath(new URL("./throughput-series-duration-fixture-server.ts",import.meta.url));
const cases:SnapshotCase[]=[
  {
    "name": "cf_workload_throughput_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_distinct_completed_work_units",
      "rows": [
        {
          "alias": "b",
          "state": "complete",
          "completed": 100,
          "elapsedSeconds": 60,
          "targetPerMinute": 100
        },
        {
          "alias": "a",
          "state": "complete",
          "completed": 49,
          "elapsedSeconds": 30,
          "targetPerMinute": 100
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
          "belowTarget": 1,
          "atOrAboveTarget": 1
        },
        "rows": [
          {
            "alias": "a",
            "observedPerMinute": 98,
            "check": "below_target"
          },
          {
            "alias": "b",
            "observedPerMinute": 100,
            "check": "at_or_above_target"
          }
        ]
      }
    }
  },
  {
    "name": "aws_cloudwatch_paired_count_series_snapshot",
    "args": {
      "scopeAlias": "sample",
      "comparisonKey": "same",
      "windowStart": 100,
      "windowEnd": 400,
      "periodSeconds": 100,
      "basis": "matching_distinct_count_measurements",
      "selectionState": "complete",
      "reviewAbsoluteDifference": 5,
      "rows": [
        {
          "start": 200,
          "left": 10,
          "right": 5
        },
        {
          "start": 100,
          "left": 0,
          "right": 5
        },
        {
          "start": 300,
          "left": 10,
          "right": 10
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 66.67,
        "confidence": 1
      },
      "findings": {
        "counts": {
          "comparable": 3,
          "atOrAboveDifference": 2,
          "belowDifference": 1
        },
        "comparableTotals": {
          "left": 20,
          "right": 20,
          "positiveDifference": 5,
          "negativeMagnitude": 5
        },
        "rows": [
          {
            "start": 100,
            "difference": 5
          },
          {
            "start": 200,
            "difference": -5
          },
          {
            "start": 300,
            "difference": 0
          }
        ]
      }
    }
  },
  {
    "name": "vercel_check_duration_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_ordinary_ci_check_execution_times",
      "rows": [
        {
          "alias": "b",
          "state": "completed",
          "startedAt": 100,
          "finishedAt": 200,
          "budgetSeconds": 100
        },
        {
          "alias": "a",
          "state": "completed",
          "startedAt": 100,
          "finishedAt": 210,
          "budgetSeconds": 100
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
          "withinBudget": 1,
          "overBudget": 1
        },
        "rows": [
          {
            "alias": "a",
            "durationSeconds": 110,
            "excessSeconds": 10,
            "check": "over_budget"
          },
          {
            "alias": "b",
            "durationSeconds": 100,
            "excessSeconds": 0,
            "check": "within_budget"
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
      "completed": null,
      "elapsedSeconds": null,
      "targetPerMinute": 1
    }
  ],
  [
    {
      "start": 100,
      "left": null,
      "right": null
    },
    {
      "start": 200,
      "left": 1,
      "right": null
    },
    {
      "start": 300,
      "left": null,
      "right": 1
    }
  ],
  [
    {
      "alias": "a",
      "state": "unknown",
      "startedAt": null,
      "finishedAt": null,
      "budgetSeconds": 1
    }
  ]
];
const legacy=["cf_platform_incident_triage","aws_cloudwatch_get_metric_data","vercel_check_gated_promotion"];
describe("qualified offline throughput, paired counts and check duration",()=>{
 it("preserves canonical results in both real stdio modes",async()=>{
  await verifySnapshotTextParity(fixture,cases,"HUGR_THROUGHPUT_SERIES_DURATION_STDIO");
 });
 it("rejects unsupported fields and valid unscorable observations",async()=>{
  await withSnapshotClient(fixture,["summary"],async client=>{
   for(const [i,t] of cases.entries()){
    const bad=await callSnapshot(client,t.name,{...t.args,rawProviderField:"synthetic-unsupported-detail"});
    expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
    expect(JSON.stringify(bad)).not.toContain("synthetic-unsupported-detail");
    expect(await callSnapshot(client,t.name,{...t.args,rows:unknownRows[i]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
   }
  });
 });
 it("exposes reviewed offline tools but not legacy names through production CLI",async()=>{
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
