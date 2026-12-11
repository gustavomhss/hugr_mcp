import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const fixture=fileURLToPath(new URL("./delivery-handoff-storage-fixture-server.ts",import.meta.url));
const cases:SnapshotCase[]=[
  {
    "name": "stripe_delivery_duration_distribution_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "complete",
      "basis": "supplied_disjoint_completed_delivery_duration_bands",
      "reviewAboveSeconds": 30,
      "bands": [
        {
          "upperInclusiveSeconds": 10,
          "count": 40
        },
        {
          "upperInclusiveSeconds": 30,
          "count": 30
        },
        {
          "upperInclusiveSeconds": 60,
          "count": 20
        }
      ],
      "overflowCount": 10
    },
    "expected": {
      "decision": {
        "score": 30,
        "confidence": 1
      },
      "findings": {
        "counts": {
          "knownBands": 4,
          "unknownBands": 0,
          "observedCompleted": 100,
          "observedAboveReview": 30
        },
        "overflowCount": 10,
        "observedAboveReviewPercent": 30
      }
    }
  },
  {
    "name": "pd_handoff_record_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_anonymous_handoff_documentation_observations",
      "rows": [
        {
          "alias": "b",
          "requestRecord": "present",
          "acknowledgmentRecord": "present"
        },
        {
          "alias": "a",
          "requestRecord": "present",
          "acknowledgmentRecord": "confirmed_absent"
        },
        {
          "alias": "c",
          "requestRecord": "confirmed_absent",
          "acknowledgmentRecord": "present"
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
          "comparableRequests": 2,
          "bothObserved": 1,
          "requestWithoutAckRecord": 1,
          "ackWithoutRequestRecord": 1
        },
        "rows": [
          {
            "alias": "a",
            "check": "request_without_ack_record"
          },
          {
            "alias": "b",
            "check": "both_observed"
          },
          {
            "alias": "c",
            "check": "ack_without_request_record"
          }
        ]
      }
    }
  },
  {
    "name": "supabase_storage_volume_reconciliation_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_disjoint_comparable_object_count_and_logical_bytes",
      "rows": [
        {
          "alias": "b",
          "declared": {
            "state": "complete",
            "objects": 10,
            "logicalBytes": 100
          },
          "observed": {
            "state": "complete",
            "objects": 12,
            "logicalBytes": 100
          }
        },
        {
          "alias": "a",
          "declared": {
            "state": "complete",
            "objects": 10,
            "logicalBytes": 100
          },
          "observed": {
            "state": "complete",
            "objects": 10,
            "logicalBytes": 90
          }
        },
        {
          "alias": "c",
          "declared": {
            "state": "complete",
            "objects": 0,
            "logicalBytes": 0
          },
          "observed": {
            "state": "complete",
            "objects": 0,
            "logicalBytes": 0
          }
        },
        {
          "alias": "d",
          "declared": {
            "state": "complete",
            "objects": 10,
            "logicalBytes": 100
          },
          "observed": {
            "state": "complete",
            "objects": 8,
            "logicalBytes": 110
          }
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 75,
        "confidence": 1
      },
      "findings": {
        "counts": {
          "comparable": 4,
          "matched": 1,
          "countOnlyDifference": 1,
          "bytesOnlyDifference": 1,
          "bothDiffer": 1
        },
        "comparableTotals": {
          "declaredObjects": 30,
          "observedObjects": 30,
          "declaredBytes": 300,
          "observedBytes": 300,
          "objectShortfall": 2,
          "objectExcess": 2,
          "byteShortfall": 10,
          "byteExcess": 10
        }
      }
    }
  }
];
const unknownPatches=[
  {
    "bands": [
      {
        "upperInclusiveSeconds": 10,
        "count": null
      },
      {
        "upperInclusiveSeconds": 30,
        "count": null
      },
      {
        "upperInclusiveSeconds": 60,
        "count": null
      }
    ],
    "overflowCount": null
  },
  {
    "rows": [
      {
        "alias": "a",
        "requestRecord": "unknown",
        "acknowledgmentRecord": "unknown"
      }
    ]
  },
  {
    "rows": [
      {
        "alias": "a",
        "declared": {
          "state": "complete",
          "objects": 1,
          "logicalBytes": 1
        },
        "observed": {
          "state": "unavailable",
          "objects": null,
          "logicalBytes": null
        }
      }
    ]
  }
];
const legacy=["stripe_webhook_delivery_lag_vs_edge","pd_escalation_resolver","supabase_storage_compliance_snapshot"];
describe("qualified offline delivery durations, handoff records and storage volumes",()=>{
 it("preserves canonical results in both real stdio modes",async()=>{
  await verifySnapshotTextParity(fixture,cases,"HUGR_DELIVERY_HANDOFF_STORAGE_STDIO");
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
