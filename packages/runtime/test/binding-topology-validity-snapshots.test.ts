import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";

const fixture=fileURLToPath(new URL("./binding-topology-validity-fixture-server.ts",import.meta.url));
const cases:SnapshotCase[]=[
  {
    "name": "aws_ec2_address_binding_snapshot",
    "args": {
      "scopeAlias": "selected_scope",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_address_binding_expectations",
      "rows": [
        {
          "alias": "z_unknown",
          "expectedTargetAlias": "target_z",
          "observationState": "unknown",
          "observedTargetAlias": null
        },
        {
          "alias": "d_unexpected",
          "expectedTargetAlias": null,
          "observationState": "associated",
          "observedTargetAlias": "target_shared"
        },
        {
          "alias": "b_matched_unassociated",
          "expectedTargetAlias": null,
          "observationState": "unassociated",
          "observedTargetAlias": null
        },
        {
          "alias": "e_different",
          "expectedTargetAlias": "target_a",
          "observationState": "associated",
          "observedTargetAlias": "target_b"
        },
        {
          "alias": "c_missing",
          "expectedTargetAlias": "target_missing",
          "observationState": "unassociated",
          "observedTargetAlias": null
        },
        {
          "alias": "a_matched",
          "expectedTargetAlias": "target_shared",
          "observationState": "associated",
          "observedTargetAlias": "target_shared"
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 60,
        "confidence": 0.8333333333333334,
        "verdict": "partial_address_binding_observations",
        "counts": {
          "selected": 6,
          "known": 5,
          "unknown": 1,
          "matchedAssociation": 1,
          "matchedUnassociated": 1,
          "missingAssociation": 1,
          "unexpectedAssociation": 1,
          "differentTarget": 1,
          "mismatches": 3
        }
      },
      "findings": {
        "scopeAlias": "selected_scope",
        "capturedAt": 500,
        "selectionState": "complete",
        "basis": "supplied_selected_address_binding_expectations",
        "rows": [
          {
            "alias": "a_matched",
            "expectedTargetAlias": "target_shared",
            "observationState": "associated",
            "observedTargetAlias": "target_shared",
            "classification": "matched_association"
          },
          {
            "alias": "b_matched_unassociated",
            "expectedTargetAlias": null,
            "observationState": "unassociated",
            "observedTargetAlias": null,
            "classification": "matched_unassociated"
          },
          {
            "alias": "c_missing",
            "expectedTargetAlias": "target_missing",
            "observationState": "unassociated",
            "observedTargetAlias": null,
            "classification": "missing_association"
          },
          {
            "alias": "d_unexpected",
            "expectedTargetAlias": null,
            "observationState": "associated",
            "observedTargetAlias": "target_shared",
            "classification": "unexpected_association"
          },
          {
            "alias": "e_different",
            "expectedTargetAlias": "target_a",
            "observationState": "associated",
            "observedTargetAlias": "target_b",
            "classification": "different_target"
          },
          {
            "alias": "z_unknown",
            "expectedTargetAlias": "target_z",
            "observationState": "unknown",
            "observedTargetAlias": null,
            "classification": "unknown"
          }
        ],
        "counts": {
          "selected": 6,
          "known": 5,
          "unknown": 1,
          "matchedAssociation": 1,
          "matchedUnassociated": 1,
          "missingAssociation": 1,
          "unexpectedAssociation": 1,
          "differentTarget": 1,
          "mismatches": 3
        },
        "mismatchSharePercent": 60
      }
    }
  },
  {
    "name": "pd_dependency_reachability_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_service_dependencies",
      "focusAliases": [
        "f"
      ],
      "services": [
        {
          "alias": "z",
          "state": "complete",
          "dependsOn": []
        },
        {
          "alias": "d",
          "state": "complete",
          "dependsOn": [
            "c"
          ]
        },
        {
          "alias": "b",
          "state": "complete",
          "dependsOn": [
            "f"
          ]
        },
        {
          "alias": "f",
          "state": "complete",
          "dependsOn": []
        },
        {
          "alias": "c",
          "state": "complete",
          "dependsOn": [
            "b",
            "a"
          ]
        },
        {
          "alias": "a",
          "state": "complete",
          "dependsOn": [
            "f"
          ]
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 80,
        "confidence": 1,
        "verdict": "observed_dependency_reachability",
        "counts": {
          "selectedServices": 6,
          "focusServices": 1,
          "nonFocusServices": 5,
          "observedEdges": 5,
          "completeDependencyLists": 6,
          "partialDependencyLists": 0,
          "unavailableDependencyLists": 0,
          "directDependents": 2,
          "transitiveDependents": 4,
          "withoutObservedPath": 1,
          "cycleComponents": 0
        }
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 500,
        "basis": "supplied_selected_service_dependencies",
        "selectionState": "complete",
        "focusAliases": [
          "f"
        ],
        "services": [
          {
            "alias": "a",
            "state": "complete",
            "dependsOn": [
              "f"
            ]
          },
          {
            "alias": "b",
            "state": "complete",
            "dependsOn": [
              "f"
            ]
          },
          {
            "alias": "c",
            "state": "complete",
            "dependsOn": [
              "a",
              "b"
            ]
          },
          {
            "alias": "d",
            "state": "complete",
            "dependsOn": [
              "c"
            ]
          },
          {
            "alias": "f",
            "state": "complete",
            "dependsOn": []
          },
          {
            "alias": "z",
            "state": "complete",
            "dependsOn": []
          }
        ],
        "directDependents": [
          "a",
          "b"
        ],
        "transitiveDependents": [
          "a",
          "b",
          "c",
          "d"
        ],
        "withoutObservedPath": [
          "z"
        ],
        "cycleComponents": [],
        "coverage": {
          "state": "complete",
          "completeDependencyListFraction": 1
        },
        "counts": {
          "selectedServices": 6,
          "focusServices": 1,
          "nonFocusServices": 5,
          "observedEdges": 5,
          "completeDependencyLists": 6,
          "partialDependencyLists": 0,
          "unavailableDependencyLists": 0,
          "directDependents": 2,
          "transitiveDependents": 4,
          "withoutObservedPath": 1,
          "cycleComponents": 0
        },
        "observedDependentSharePercent": 80
      }
    }
  },
  {
    "name": "vercel_certificate_validity_snapshot",
    "args": {
      "scopeAlias": "sample",
      "asOf": 1000,
      "reviewHorizonSeconds": 100,
      "selectionState": "complete",
      "basis": "supplied_x509_validity_intervals",
      "rows": [
        {
          "alias": "d",
          "state": "complete",
          "notBefore": 100,
          "notAfter": 1101
        },
        {
          "alias": "b",
          "state": "complete",
          "notBefore": 1001,
          "notAfter": 1200
        },
        {
          "alias": "a",
          "state": "complete",
          "notBefore": 100,
          "notAfter": 999
        },
        {
          "alias": "c",
          "state": "complete",
          "notBefore": 900,
          "notAfter": 1100
        },
        {
          "alias": "e",
          "state": "partial",
          "notBefore": 900,
          "notAfter": null
        },
        {
          "alias": "f",
          "state": "unavailable",
          "notBefore": null,
          "notAfter": null
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 75,
        "confidence": 0.6666666666666666,
        "verdict": "partial_certificate_validity_observations",
        "counts": {
          "selected": 6,
          "comparable": 4,
          "incomplete": 2,
          "expired": 1,
          "notYetValid": 1,
          "withinReviewHorizon": 1,
          "beyondReviewHorizon": 1,
          "reviewFlags": 3
        }
      },
      "findings": {
        "scopeAlias": "sample",
        "asOf": 1000,
        "reviewHorizonSeconds": 100,
        "selectionState": "complete",
        "basis": "supplied_x509_validity_intervals",
        "rows": [
          {
            "alias": "a",
            "state": "complete",
            "notBefore": 100,
            "notAfter": 999,
            "secondsUntilStart": -900,
            "secondsUntilEnd": -1,
            "check": "expired"
          },
          {
            "alias": "b",
            "state": "complete",
            "notBefore": 1001,
            "notAfter": 1200,
            "secondsUntilStart": 1,
            "secondsUntilEnd": 200,
            "check": "not_yet_valid"
          },
          {
            "alias": "c",
            "state": "complete",
            "notBefore": 900,
            "notAfter": 1100,
            "secondsUntilStart": -100,
            "secondsUntilEnd": 100,
            "check": "within_review_horizon"
          },
          {
            "alias": "d",
            "state": "complete",
            "notBefore": 100,
            "notAfter": 1101,
            "secondsUntilStart": -900,
            "secondsUntilEnd": 101,
            "check": "beyond_review_horizon"
          },
          {
            "alias": "e",
            "state": "partial",
            "notBefore": 900,
            "notAfter": null,
            "secondsUntilStart": -100,
            "secondsUntilEnd": null,
            "check": "incomplete"
          },
          {
            "alias": "f",
            "state": "unavailable",
            "notBefore": null,
            "notAfter": null,
            "secondsUntilStart": null,
            "secondsUntilEnd": null,
            "check": "incomplete"
          }
        ],
        "counts": {
          "selected": 6,
          "comparable": 4,
          "incomplete": 2,
          "expired": 1,
          "notYetValid": 1,
          "withinReviewHorizon": 1,
          "beyondReviewHorizon": 1,
          "reviewFlags": 3
        },
        "reviewSharePercent": 75
      }
    }
  }
];
const unscoredCases=[
  {
    "name": "aws_ec2_address_binding_snapshot",
    "args": {
      "scopeAlias": "selected_scope",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_address_binding_expectations",
      "rows": [
        {
          "alias": "z_unknown",
          "expectedTargetAlias": "target_z",
          "observationState": "unknown",
          "observedTargetAlias": null
        },
        {
          "alias": "a_unknown",
          "expectedTargetAlias": null,
          "observationState": "unknown",
          "observedTargetAlias": null
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "selected_scope",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_address_binding_expectations",
      "rows": [
        {
          "alias": "a_unknown",
          "expectedTargetAlias": null,
          "observationState": "unknown",
          "observedTargetAlias": null,
          "classification": "unknown"
        },
        {
          "alias": "z_unknown",
          "expectedTargetAlias": "target_z",
          "observationState": "unknown",
          "observedTargetAlias": null,
          "classification": "unknown"
        }
      ],
      "counts": {
        "selected": 2,
        "known": 0,
        "unknown": 2,
        "matchedAssociation": 0,
        "matchedUnassociated": 0,
        "missingAssociation": 0,
        "unexpectedAssociation": 0,
        "differentTarget": 0,
        "mismatches": 0
      },
      "mismatchSharePercent": null
    }
  },
  {
    "name": "pd_dependency_reachability_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_service_dependencies",
      "focusAliases": [
        "f"
      ],
      "services": [
        {
          "alias": "f",
          "state": "complete",
          "dependsOn": [
            "f"
          ]
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "basis": "supplied_selected_service_dependencies",
      "selectionState": "complete",
      "focusAliases": [
        "f"
      ],
      "services": [
        {
          "alias": "f",
          "state": "complete",
          "dependsOn": [
            "f"
          ]
        }
      ],
      "directDependents": [],
      "transitiveDependents": [],
      "withoutObservedPath": [],
      "cycleComponents": [
        [
          "f"
        ]
      ],
      "coverage": {
        "state": "complete",
        "completeDependencyListFraction": 1
      },
      "counts": {
        "selectedServices": 1,
        "focusServices": 1,
        "nonFocusServices": 0,
        "observedEdges": 1,
        "completeDependencyLists": 1,
        "partialDependencyLists": 0,
        "unavailableDependencyLists": 0,
        "directDependents": 0,
        "transitiveDependents": 0,
        "withoutObservedPath": 0,
        "cycleComponents": 1
      },
      "observedDependentSharePercent": null
    }
  },
  {
    "name": "vercel_certificate_validity_snapshot",
    "args": {
      "scopeAlias": "sample",
      "asOf": 1000,
      "reviewHorizonSeconds": 100,
      "selectionState": "complete",
      "basis": "supplied_x509_validity_intervals",
      "rows": [
        {
          "alias": "b",
          "state": "unavailable",
          "notBefore": null,
          "notAfter": null
        },
        {
          "alias": "a",
          "state": "partial",
          "notBefore": 900,
          "notAfter": 1100
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "asOf": 1000,
      "reviewHorizonSeconds": 100,
      "selectionState": "complete",
      "basis": "supplied_x509_validity_intervals",
      "rows": [
        {
          "alias": "a",
          "state": "partial",
          "notBefore": 900,
          "notAfter": 1100,
          "secondsUntilStart": -100,
          "secondsUntilEnd": 100,
          "check": "incomplete"
        },
        {
          "alias": "b",
          "state": "unavailable",
          "notBefore": null,
          "notAfter": null,
          "secondsUntilStart": null,
          "secondsUntilEnd": null,
          "check": "incomplete"
        }
      ],
      "counts": {
        "selected": 2,
        "comparable": 0,
        "incomplete": 2,
        "expired": 0,
        "notYetValid": 0,
        "withinReviewHorizon": 0,
        "beyondReviewHorizon": 0,
        "reviewFlags": 0
      },
      "reviewSharePercent": null
    }
  }
];
const legacy=["aws_ec2_elastic_ip_inventory","pd_service_topology_snapshot","vercel_ssl_cert_health"];
const bytes=(value:unknown)=>Buffer.byteLength(JSON.stringify(value),"utf8");

describe("qualified offline address bindings, dependency reachability and certificate validity",()=>{
 it("preserves canonical scored results in both real stdio modes",async()=>{
  await verifySnapshotTextParity(fixture,cases,"HUGR_BINDING_TOPOLOGY_VALIDITY_STDIO");
 });
 it("retains complete unscored evidence identically in both real stdio modes",async()=>{
  const run=(mode:"json"|"summary")=>withSnapshotClient(fixture,[mode],async client=>{
   await client.listTools();
   const results=[];
   for(const t of unscoredCases){
    const result=await callSnapshot(client,t.name,t.args);
    const expected={protocol:"hugr/unscored/1",tool:t.name,error:"insufficient_evidence",findings:t.expectedFindings};
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual(expected);
    expect(result.content).toHaveLength(2);
    expect(result.content[0]).toEqual({type:"text",text:'{"error":"insufficient_evidence"}'});
    const detail=result.content[1];
    if(detail?.type!=="text")throw Error("missing unscored JSON fallback");
    expect(JSON.parse(detail.text)).toEqual(expected);
    expect(result.structuredContent).not.toHaveProperty("decision");
    expect(bytes(result.structuredContent)).toBeLessThanOrEqual(20_000);
    results.push(result);
   }
   return results;
  });
  const full=await run("json"),summary=await run("summary");
  expect(summary).toEqual(full);
  for(const [i,t] of unscoredCases.entries()){
   console.info("HUGR_BINDING_TOPOLOGY_VALIDITY_UNSCORED "+JSON.stringify({tool:t.name,structuredBytes:bytes(full[i]!.structuredContent),findingsParity:true,textModes:2}));
  }
 });
 it("rejects unsupported input fields without echoing supplied details",async()=>{
  await withSnapshotClient(fixture,["summary"],async client=>{
   for(const t of cases){
    const bad=await callSnapshot(client,t.name,{...t.args,rawProviderField:"synthetic-unsupported-detail"});
    expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
    expect(JSON.stringify(bad)).not.toContain("synthetic-unsupported-detail");
    expect(bad.structuredContent).toBeUndefined();
   }
  });
 });
 it("invokes qualified snapshots and rejects legacy names through the production CLI",async()=>{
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
