import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const fixture=fileURLToPath(new URL("./phase-migration-dispute-fixture-server.ts",import.meta.url));
const cases:SnapshotCase[]=[
  {
    "name": "sentry_incident_phase_duration_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "selectionState": "complete",
      "basis": "matching_software_incident_milestones",
      "reviewDurationAtLeastSeconds": 100,
      "rows": [
        {
          "alias": "b",
          "detectedAt": 300,
          "acknowledgedAt": 310,
          "mitigatedAt": 330,
          "resolvedAt": 350
        },
        {
          "alias": "a",
          "detectedAt": 100,
          "acknowledgedAt": 110,
          "mitigatedAt": 150,
          "resolvedAt": 200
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
          "atOrAboveDuration": 1
        },
        "rows": [
          {
            "alias": "a",
            "detectionToAckSeconds": 10,
            "ackToMitigationSeconds": 40,
            "mitigationToResolutionSeconds": 50,
            "detectionToResolutionSeconds": 100
          },
          {
            "alias": "b",
            "detectionToResolutionSeconds": 50
          }
        ]
      }
    }
  },
  {
    "name": "supabase_migration_sequence_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "operator_supplied_ordered_migration_plan",
      "rows": [
        {
          "alias": "z",
          "state": "applied"
        },
        {
          "alias": "a",
          "state": "confirmed_not_applied"
        },
        {
          "alias": "b",
          "state": "applied"
        },
        {
          "alias": "c",
          "state": "unknown"
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 33.33,
        "confidence": 0.75
      },
      "findings": {
        "counts": {
          "known": 3,
          "applied": 2,
          "confirmedNotApplied": 1,
          "unknown": 1,
          "knownAppliedPrefix": 1,
          "appliedAfterConfirmedGap": 1
        },
        "rows": [
          {
            "alias": "z",
            "ordinal": 1
          },
          {
            "alias": "a",
            "ordinal": 2
          },
          {
            "alias": "b",
            "ordinal": 3,
            "afterConfirmedGap": true
          },
          {
            "alias": "c",
            "ordinal": 4
          }
        ]
      }
    }
  },
  {
    "name": "stripe_dispute_amount_reconciliation_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 200,
      "currency": "USD",
      "basis": "disjoint_normalized_historical_dispute_amounts",
      "selectionState": "complete",
      "rows": [
        {
          "alias": "b",
          "disputedMinor": 900,
          "wonMinor": 900,
          "lostMinor": 0,
          "openMinor": 0,
          "otherClosedMinor": 0,
          "unknownMinor": 0
        },
        {
          "alias": "a",
          "disputedMinor": 100,
          "wonMinor": 0,
          "lostMinor": 100,
          "openMinor": 0,
          "otherClosedMinor": 0,
          "unknownMinor": 0
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 10,
        "confidence": 1
      },
      "findings": {
        "amounts": {
          "disputedMinor": 1000,
          "wonMinor": 900,
          "lostMinor": 100,
          "adjudicatedMinor": 1000
        },
        "lostAmountSharePercent": 10
      }
    }
  }
];
const unknownRows=[
  [
    {
      "alias": "a",
      "detectedAt": 100,
      "acknowledgedAt": 110,
      "mitigatedAt": null,
      "resolvedAt": null
    }
  ],
  [
    {
      "alias": "a",
      "state": "unknown"
    }
  ],
  [
    {
      "alias": "a",
      "disputedMinor": 5,
      "wonMinor": 0,
      "lostMinor": 0,
      "openMinor": 5,
      "otherClosedMinor": 0,
      "unknownMinor": 0
    }
  ]
];
const legacy=["sentry_postmortem_builder","supabase_schema_deploy_gate","stripe_dispute_portfolio_review"];
describe("qualified offline phase duration, migration sequence and dispute amounts",()=>{
 it("preserves canonical results in both real stdio modes",async()=>{
  await verifySnapshotTextParity(fixture,cases,"HUGR_PHASE_MIGRATION_DISPUTE_STDIO");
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
