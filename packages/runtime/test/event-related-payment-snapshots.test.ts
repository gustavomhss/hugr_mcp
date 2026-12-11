import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const fixture=fileURLToPath(new URL("./event-related-payment-fixture-server.ts",import.meta.url));
const cases:SnapshotCase[]=[
  {
    "name": "aws_rds_event_volume_snapshot",
    "args": {
      "scopeAlias": "sample",
      "comparisonKey": "same",
      "basis": "distinct_comparable_event_counts",
      "selectionState": "complete",
      "baselineStart": 100,
      "baselineEnd": 200,
      "recentStart": 300,
      "recentEnd": 400,
      "reviewIncreaseAtLeast": 5,
      "rows": [
        {
          "alias": "b",
          "baseline": {
            "state": "complete",
            "count": 10
          },
          "recent": {
            "state": "complete",
            "count": 8
          }
        },
        {
          "alias": "a",
          "baseline": {
            "state": "complete",
            "count": 0
          },
          "recent": {
            "state": "complete",
            "count": 5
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
          "comparable": 2,
          "atOrAboveIncrease": 1,
          "belowIncrease": 1
        },
        "rows": [
          {
            "alias": "a",
            "delta": 5,
            "check": "at_or_above_increase"
          },
          {
            "alias": "b",
            "delta": -2,
            "check": "below_increase"
          }
        ]
      }
    }
  },
  {
    "name": "pd_related_review_coverage_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 200,
      "basis": "disjoint_distinct_candidate_pairs",
      "selectionState": "complete",
      "rows": [
        {
          "alias": "b",
          "selectedPairs": 90,
          "reviewedRelated": 0,
          "reviewedSeparate": 90,
          "unreviewed": 0
        },
        {
          "alias": "a",
          "selectedPairs": 10,
          "reviewedRelated": 10,
          "reviewedSeparate": 0,
          "unreviewed": 0
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 10,
        "confidence": 1
      },
      "findings": {
        "counts": {
          "selectedPairs": 100,
          "reviewed": 100,
          "reviewedRelated": 10,
          "reviewedSeparate": 90
        },
        "reviewedRelatedPercent": 10
      }
    }
  },
  {
    "name": "stripe_payment_attempt_outcome_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 200,
      "basis": "disjoint_distinct_payment_attempts",
      "selectionState": "complete",
      "rows": [
        {
          "alias": "b",
          "attempts": 90,
          "succeeded": 90,
          "failed": 0,
          "pending": 0,
          "unknown": 0
        },
        {
          "alias": "a",
          "attempts": 10,
          "succeeded": 0,
          "failed": 10,
          "pending": 0,
          "unknown": 0
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 10,
        "confidence": 1
      },
      "findings": {
        "counts": {
          "attempts": 100,
          "comparable": 100,
          "succeeded": 90,
          "failed": 10
        },
        "observedFailurePercent": 10
      }
    }
  }
];
const unknownRows=[
  [
    {
      "alias": "a",
      "baseline": {
        "state": "unavailable",
        "count": null
      },
      "recent": {
        "state": "complete",
        "count": 0
      }
    }
  ],
  [
    {
      "alias": "a",
      "selectedPairs": 5,
      "reviewedRelated": 0,
      "reviewedSeparate": 0,
      "unreviewed": 5
    }
  ],
  [
    {
      "alias": "a",
      "attempts": 5,
      "succeeded": 0,
      "failed": 0,
      "pending": 0,
      "unknown": 5
    }
  ]
];
const legacy=["aws_rds_db_event_log","pd_related_incident_audit","stripe_payment_failure_triage"];
describe("qualified offline event volume, related review and payment attempt observations",()=>{
 it("preserves canonical results in both real stdio modes",async()=>{
  await verifySnapshotTextParity(fixture,cases,"HUGR_EVENT_RELATED_PAYMENT_STDIO");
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
