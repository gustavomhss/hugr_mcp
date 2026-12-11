import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const fixture=fileURLToPath(new URL("./communication-inventory-processing-fixture-server.ts",import.meta.url));
const cases:SnapshotCase[]=[
  {
    "name": "pd_communication_schedule_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_software_status_update_schedule",
      "rows": [
        {
          "alias": "b",
          "dueAt": 200,
          "state": "published",
          "publishedAt": 200
        },
        {
          "alias": "a",
          "dueAt": 100,
          "state": "published",
          "publishedAt": 110
        },
        {
          "alias": "c",
          "dueAt": 300,
          "state": "confirmed_not_published",
          "publishedAt": null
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
          "onTime": 1,
          "late": 1,
          "overdue": 1
        },
        "rows": [
          {
            "alias": "a",
            "check": "published_late",
            "delaySeconds": 10
          },
          {
            "alias": "b",
            "check": "published_on_time",
            "delaySeconds": 0
          },
          {
            "alias": "c",
            "check": "overdue_unpublished",
            "delaySeconds": 200
          }
        ]
      }
    }
  },
  {
    "name": "stripe_terminal_inventory_count_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_disjoint_aggregate_inventory_counts",
      "rows": [
        {
          "alias": "b",
          "expectedCount": 10,
          "observedCount": 12,
          "observationState": "complete"
        },
        {
          "alias": "a",
          "expectedCount": 10,
          "observedCount": 8,
          "observationState": "complete"
        },
        {
          "alias": "c",
          "expectedCount": 0,
          "observedCount": 0,
          "observationState": "complete"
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
          "matched": 1,
          "belowExpected": 1,
          "aboveExpected": 1
        },
        "comparableTotals": {
          "expected": 20,
          "observed": 20,
          "shortfall": 2,
          "excess": 2
        }
      }
    }
  },
  {
    "name": "aws_lambda_work_count_reconciliation_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "complete",
      "basis": "supplied_disjoint_normalized_work_unit_counts",
      "rows": [
        {
          "alias": "b",
          "opening": 10,
          "admitted": 20,
          "completed": 25,
          "otherTerminal": 0,
          "closing": 7,
          "observationState": "complete"
        },
        {
          "alias": "a",
          "opening": 10,
          "admitted": 20,
          "completed": 25,
          "otherTerminal": 0,
          "closing": 3,
          "observationState": "complete"
        },
        {
          "alias": "c",
          "opening": 10,
          "admitted": 20,
          "completed": 25,
          "otherTerminal": 2,
          "closing": 3,
          "observationState": "complete"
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
          "reconciled": 1,
          "positive": 1,
          "negative": 1
        },
        "rows": [
          {
            "alias": "a",
            "difference": 2
          },
          {
            "alias": "b",
            "difference": -2
          },
          {
            "alias": "c",
            "difference": 0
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
      "dueAt": 100,
      "state": "unknown",
      "publishedAt": null
    }
  ],
  [
    {
      "alias": "a",
      "expectedCount": 1,
      "observedCount": null,
      "observationState": "unavailable"
    }
  ],
  [
    {
      "alias": "a",
      "opening": null,
      "admitted": null,
      "completed": null,
      "otherTerminal": null,
      "closing": null,
      "observationState": "unavailable"
    }
  ]
];
const legacy=["pd_status_post_ready","stripe_terminal_fleet_audit","aws_lambda_event_source_triage"];
describe("qualified offline communication, inventory and work-count observations",()=>{
 it("preserves canonical results in both real stdio modes",async()=>{
  await verifySnapshotTextParity(fixture,cases,"HUGR_COMMUNICATION_INVENTORY_PROCESSING_STDIO");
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
