import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const fixture=fileURLToPath(new URL("./sequence-interval-manifest-fixture-server.ts",import.meta.url));
const cases:SnapshotCase[]=[
  {
    "name": "aws_cloudwatch_evaluation_sequence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 700,
      "periodSeconds": 100,
      "selectionState": "complete",
      "basis": "supplied_matching_ordinary_evaluation_slots",
      "rows": [
        {
          "start": 200,
          "state": "outside_reference"
        },
        {
          "start": 100,
          "state": "within_reference"
        },
        {
          "start": 300,
          "state": "outside_reference"
        },
        {
          "start": 400,
          "state": "unknown"
        },
        {
          "start": 500,
          "state": "outside_reference"
        },
        {
          "start": 600,
          "state": "within_reference"
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 60,
        "verdict": "partial_evaluation_sequence"
      },
      "findings": {
        "counts": {
          "known": 5,
          "unknown": 1,
          "outsideReference": 3,
          "comparableAdjacentPairs": 3,
          "changedAdjacentPairs": 2,
          "longestObservedOutsideRunSlots": 2
        }
      }
    }
  },
  {
    "name": "cf_interruption_interval_union_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "windowSeconds": 1000,
      "selectionState": "complete",
      "basis": "supplied_same_software_observation_window",
      "coverageIntervals": [
        {
          "startOffsetSeconds": 300,
          "endOffsetSeconds": 600
        },
        {
          "startOffsetSeconds": 0,
          "endOffsetSeconds": 400
        },
        {
          "startOffsetSeconds": 800,
          "endOffsetSeconds": 1000
        }
      ],
      "interruptionIntervals": [
        {
          "startOffsetSeconds": 200,
          "endOffsetSeconds": 400
        },
        {
          "startOffsetSeconds": 100,
          "endOffsetSeconds": 300
        },
        {
          "startOffsetSeconds": 850,
          "endOffsetSeconds": 950
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 0.8,
        "verdict": "partial_interruption_interval_observations"
      },
      "findings": {
        "mergedCoverage": [
          {
            "startOffsetSeconds": 0,
            "endOffsetSeconds": 600
          },
          {
            "startOffsetSeconds": 800,
            "endOffsetSeconds": 1000
          }
        ],
        "mergedInterruptions": [
          {
            "startOffsetSeconds": 100,
            "endOffsetSeconds": 400
          },
          {
            "startOffsetSeconds": 850,
            "endOffsetSeconds": 950
          }
        ],
        "durations": {
          "coveredSeconds": 800,
          "uncoveredSeconds": 200,
          "observedInterruptionSeconds": 400,
          "coveredWithoutSuppliedInterruptionSeconds": 400
        }
      }
    }
  },
  {
    "name": "vercel_subscription_manifest_overlap_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_disjoint_ordinary_manifest_set_cardinalities",
      "rows": [
        {
          "alias": "b",
          "state": "complete",
          "expectedCount": 6,
          "observedCount": 6,
          "commonCount": 6
        },
        {
          "alias": "a",
          "state": "complete",
          "expectedCount": 10,
          "observedCount": 10,
          "commonCount": 8
        },
        {
          "alias": "c",
          "state": "complete",
          "expectedCount": 0,
          "observedCount": 0,
          "commonCount": 0
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 22.22,
        "confidence": 1
      },
      "findings": {
        "counts": {
          "comparable": 3,
          "matched": 1,
          "different": 1,
          "emptyMatch": 1
        },
        "totals": {
          "expectedCount": 16,
          "observedCount": 16,
          "commonCount": 14,
          "unionCount": 18,
          "missingCount": 2,
          "unexpectedCount": 2,
          "mismatchCount": 4
        }
      }
    }
  }
];
const unknownPatches=[
  {
    "rows": [
      {
        "start": 200,
        "state": "unknown"
      },
      {
        "start": 100,
        "state": "unknown"
      },
      {
        "start": 300,
        "state": "unknown"
      },
      {
        "start": 400,
        "state": "unknown"
      },
      {
        "start": 500,
        "state": "unknown"
      },
      {
        "start": 600,
        "state": "unknown"
      }
    ]
  },
  {
    "coverageIntervals": [],
    "interruptionIntervals": []
  },
  {
    "rows": [
      {
        "alias": "a",
        "state": "unavailable",
        "expectedCount": null,
        "observedCount": null,
        "commonCount": null
      }
    ]
  }
];
const legacy=["aws_cloudwatch_alarm_triage","cf_incident_triage","vercel_webhook_registration_check"];
describe("qualified offline evaluation sequences, interval unions and manifest overlaps",()=>{
 it("preserves canonical results in both real stdio modes",async()=>{
  await verifySnapshotTextParity(fixture,cases,"HUGR_SEQUENCE_INTERVAL_MANIFEST_STDIO");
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
 it("invokes qualified snapshots and rejects legacy names through production CLI",async()=>{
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
