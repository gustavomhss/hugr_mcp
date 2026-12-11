import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const fixture=fileURLToPath(new URL("./issue-rehearsal-build-fixture-server.ts",import.meta.url));
const cases:SnapshotCase[]=[
  {
    "name": "sentry_release_issue_delta_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "complete",
      "basis": "supplied_comparable_distinct_issue_observation_counts",
      "rows": [
        {
          "alias": "b",
          "state": "complete",
          "newIssues": 4,
          "resolvedIssues": 7
        },
        {
          "alias": "a",
          "state": "complete",
          "newIssues": 5,
          "resolvedIssues": 2
        },
        {
          "alias": "c",
          "state": "complete",
          "newIssues": 0,
          "resolvedIssues": 0
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 33.33,
        "confidence": 1
      },
      "findings": {
        "counts": {
          "comparable": 3,
          "positive": 1,
          "negative": 1,
          "balanced": 1
        },
        "totals": {
          "newIssues": 9,
          "resolvedIssues": 9,
          "positiveDelta": 3,
          "negativeMagnitude": 3,
          "netDelta": 0
        }
      }
    }
  },
  {
    "name": "pd_workflow_rehearsal_repeatability_snapshot",
    "args": {
      "scopeAlias": "sample",
      "comparisonKey": "same",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_matching_ordinary_rehearsal_criteria",
      "rows": [
        {
          "alias": "b",
          "first": "observed_fail",
          "repeat": "observed_pass"
        },
        {
          "alias": "a",
          "first": "observed_pass",
          "repeat": "observed_fail"
        },
        {
          "alias": "d",
          "first": "observed_fail",
          "repeat": "observed_fail"
        },
        {
          "alias": "c",
          "first": "observed_pass",
          "repeat": "observed_pass"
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
          "comparable": 4,
          "stablePass": 1,
          "stableFail": 1,
          "passToFail": 1,
          "failToPass": 1
        },
        "rows": [
          {
            "alias": "a",
            "check": "pass_to_fail"
          },
          {
            "alias": "b",
            "check": "fail_to_pass"
          },
          {
            "alias": "c",
            "check": "stable_pass"
          },
          {
            "alias": "d",
            "check": "stable_fail"
          }
        ]
      }
    }
  },
  {
    "name": "supabase_build_repeat_size_snapshot",
    "args": {
      "scopeAlias": "sample",
      "comparisonKey": "same",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_matching_build_input_and_artifact_size_basis",
      "toleranceBytes": 10,
      "rows": [
        {
          "alias": "b",
          "first": {
            "state": "complete",
            "bytes": 100
          },
          "repeat": {
            "state": "complete",
            "bytes": 110
          }
        },
        {
          "alias": "a",
          "first": {
            "state": "complete",
            "bytes": 100
          },
          "repeat": {
            "state": "complete",
            "bytes": 120
          }
        },
        {
          "alias": "d",
          "first": {
            "state": "complete",
            "bytes": 100
          },
          "repeat": {
            "state": "complete",
            "bytes": 89
          }
        },
        {
          "alias": "c",
          "first": {
            "state": "complete",
            "bytes": 0
          },
          "repeat": {
            "state": "complete",
            "bytes": 0
          }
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
          "comparable": 4,
          "equalSize": 1,
          "withinTolerance": 1,
          "aboveTolerance": 2,
          "repeatLarger": 2,
          "repeatSmaller": 1
        },
        "rows": [
          {
            "alias": "a",
            "differenceBytes": 20,
            "check": "above_tolerance"
          },
          {
            "alias": "b",
            "differenceBytes": 10,
            "check": "within_tolerance"
          },
          {
            "alias": "c",
            "differenceBytes": 0,
            "check": "equal_size"
          },
          {
            "alias": "d",
            "differenceBytes": -11,
            "check": "above_tolerance"
          }
        ]
      }
    }
  }
];
const unknownPatches=[
  {
    "rows": [
      {
        "alias": "a",
        "state": "unavailable",
        "newIssues": null,
        "resolvedIssues": null
      }
    ]
  },
  {
    "rows": [
      {
        "alias": "a",
        "first": "unknown",
        "repeat": "observed_pass"
      }
    ]
  },
  {
    "rows": [
      {
        "alias": "a",
        "first": {
          "state": "complete",
          "bytes": 0
        },
        "repeat": {
          "state": "unavailable",
          "bytes": null
        }
      }
    ]
  }
];
const legacy=["sentry_release_regression_analysis","pd_workflow_finder","supabase_edge_deploy_readiness"];
describe("qualified offline issue deltas, rehearsal outcomes and build sizes",()=>{
 it("preserves canonical results in both real stdio modes",async()=>{
  await verifySnapshotTextParity(fixture,cases,"HUGR_ISSUE_REHEARSAL_BUILD_STDIO");
 });
 it("rejects unsupported fields and valid unscorable observations",async()=>{
  await withSnapshotClient(fixture,["summary"],async client=>{
   for(const [i,t] of cases.entries()){
    const bad=await callSnapshot(client,t.name,{...t.args,rawProviderField:"synthetic-unsupported-detail"});
    expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
    expect(JSON.stringify(bad)).not.toContain("synthetic-unsupported-detail");
    expect(await callSnapshot(client,t.name,{...t.args,...unknownPatches[i]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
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
