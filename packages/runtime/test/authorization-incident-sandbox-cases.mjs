// Handwritten complete findings from the accepted contracts, frozen before
// reading candidate derivations or executing analyzers. No analyzer oracle.

export const scoredCases = [
  {
    "name": "stripe_authorization_cohort_snapshot",
    "args": {
      "scopeAlias": "cohort-sample",
      "capturedAt": 1000,
      "basis": "supplied_authorization_cohort",
      "window": {
        "startAt": 100,
        "endAt": 900
      },
      "authorizationsState": "complete",
      "authorizations": [
        {
          "alias": "h",
          "createdAt": null,
          "approved": false,
          "currency": "usd",
          "merchantCategoryAlias": "travel",
          "amountMinorUnits": 700
        },
        {
          "alias": "b",
          "createdAt": 200,
          "approved": true,
          "currency": "usd",
          "merchantCategoryAlias": "food",
          "amountMinorUnits": 0
        },
        {
          "alias": "f",
          "createdAt": 950,
          "approved": false,
          "currency": "usd",
          "merchantCategoryAlias": "fuel",
          "amountMinorUnits": 90
        },
        {
          "alias": "d",
          "createdAt": 450,
          "approved": true,
          "currency": null,
          "merchantCategoryAlias": "food",
          "amountMinorUnits": 400
        },
        {
          "alias": "a",
          "createdAt": 100,
          "approved": false,
          "currency": "usd",
          "merchantCategoryAlias": "food",
          "amountMinorUnits": -50
        },
        {
          "alias": "g",
          "createdAt": 50,
          "approved": true,
          "currency": "eur",
          "merchantCategoryAlias": "travel",
          "amountMinorUnits": 900
        },
        {
          "alias": "i",
          "createdAt": 500,
          "approved": null,
          "currency": "usd",
          "merchantCategoryAlias": null,
          "amountMinorUnits": 100
        },
        {
          "alias": "e",
          "createdAt": 900,
          "approved": false,
          "currency": "eur",
          "merchantCategoryAlias": "food",
          "amountMinorUnits": 250
        },
        {
          "alias": "c",
          "createdAt": 300,
          "approved": null,
          "currency": "eur",
          "merchantCategoryAlias": "food",
          "amountMinorUnits": null
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 0.5714285714285714
      },
      "findings": {
        "scopeAlias": "cohort-sample",
        "capturedAt": 1000,
        "basis": "supplied_authorization_cohort",
        "window": {
          "startAt": 100,
          "endAt": 900
        },
        "authorizationsState": "complete",
        "authorizations": [
          {
            "alias": "a",
            "createdAt": 100,
            "approved": false,
            "currency": "usd",
            "merchantCategoryAlias": "food",
            "amountMinorUnits": -50,
            "windowPosition": "in_window",
            "approvalClass": "declined",
            "comparison": "declined",
            "comparisonReason": "known_in_window_approval",
            "groupIndex": 1
          },
          {
            "alias": "b",
            "createdAt": 200,
            "approved": true,
            "currency": "usd",
            "merchantCategoryAlias": "food",
            "amountMinorUnits": 0,
            "windowPosition": "in_window",
            "approvalClass": "approved",
            "comparison": "approved",
            "comparisonReason": "known_in_window_approval",
            "groupIndex": 1
          },
          {
            "alias": "c",
            "createdAt": 300,
            "approved": null,
            "currency": "eur",
            "merchantCategoryAlias": "food",
            "amountMinorUnits": null,
            "windowPosition": "in_window",
            "approvalClass": "unknown",
            "comparison": "unknown",
            "comparisonReason": "unknown_approval",
            "groupIndex": 0
          },
          {
            "alias": "d",
            "createdAt": 450,
            "approved": true,
            "currency": null,
            "merchantCategoryAlias": "food",
            "amountMinorUnits": 400,
            "windowPosition": "in_window",
            "approvalClass": "approved",
            "comparison": "approved",
            "comparisonReason": "known_in_window_approval",
            "groupIndex": null
          },
          {
            "alias": "e",
            "createdAt": 900,
            "approved": false,
            "currency": "eur",
            "merchantCategoryAlias": "food",
            "amountMinorUnits": 250,
            "windowPosition": "in_window",
            "approvalClass": "declined",
            "comparison": "declined",
            "comparisonReason": "known_in_window_approval",
            "groupIndex": 0
          },
          {
            "alias": "f",
            "createdAt": 950,
            "approved": false,
            "currency": "usd",
            "merchantCategoryAlias": "fuel",
            "amountMinorUnits": 90,
            "windowPosition": "after_window",
            "approvalClass": "declined",
            "comparison": "not_applicable",
            "comparisonReason": "outside_window",
            "groupIndex": null
          },
          {
            "alias": "g",
            "createdAt": 50,
            "approved": true,
            "currency": "eur",
            "merchantCategoryAlias": "travel",
            "amountMinorUnits": 900,
            "windowPosition": "before_window",
            "approvalClass": "approved",
            "comparison": "not_applicable",
            "comparisonReason": "outside_window",
            "groupIndex": null
          },
          {
            "alias": "h",
            "createdAt": null,
            "approved": false,
            "currency": "usd",
            "merchantCategoryAlias": "travel",
            "amountMinorUnits": 700,
            "windowPosition": "unknown",
            "approvalClass": "declined",
            "comparison": "unknown",
            "comparisonReason": "unknown_created_at",
            "groupIndex": null
          },
          {
            "alias": "i",
            "createdAt": 500,
            "approved": null,
            "currency": "usd",
            "merchantCategoryAlias": null,
            "amountMinorUnits": 100,
            "windowPosition": "in_window",
            "approvalClass": "unknown",
            "comparison": "unknown",
            "comparisonReason": "unknown_approval",
            "groupIndex": null
          }
        ],
        "groups": [
          {
            "currency": "eur",
            "merchantCategoryAlias": "food",
            "authorizationIndexes": [
              2,
              4
            ],
            "total": 2,
            "approved": 0,
            "declined": 1,
            "unknownApproval": 1,
            "knownAmountCount": 1,
            "unknownAmountCount": 1,
            "amountMinorUnitsSum": 250
          },
          {
            "currency": "usd",
            "merchantCategoryAlias": "food",
            "authorizationIndexes": [
              0,
              1
            ],
            "total": 2,
            "approved": 1,
            "declined": 1,
            "unknownApproval": 0,
            "knownAmountCount": 2,
            "unknownAmountCount": 0,
            "amountMinorUnitsSum": -50
          }
        ],
        "ungroupedAuthorizationIndexes": [
          3,
          5,
          6,
          7,
          8
        ],
        "summary": {
          "totalRows": 9,
          "inWindowRows": 6,
          "outsideWindowRows": 2,
          "unknownWindowRows": 1,
          "eligibleRows": 7,
          "comparableRows": 4,
          "approvedRows": 2,
          "declinedRows": 2,
          "unknownApprovalRows": 2,
          "groupedRows": 4,
          "ungroupedRows": 5,
          "groupCount": 2,
          "declinedSharePct": 50,
          "comparisonCoverage": 0.5714285714285714
        },
        "dataQuality": "partial"
      }
    }
  },
  {
    "name": "sentry_incident_rule_association_snapshot",
    "args": {
      "scopeAlias": "incident-sample",
      "capturedAt": 1000,
      "basis": "supplied_incident_rule_associations",
      "selections": {
        "state": "complete",
        "incidentAliases": [
          "f",
          "a",
          "d",
          "c",
          "e",
          "b"
        ]
      },
      "incidents": {
        "state": "partial",
        "records": [
          {
            "requestedAlias": "z",
            "outcome": "found",
            "returnedAlias": "z",
            "status": "other",
            "startedAt": null,
            "detectedAt": 1100,
            "ruleRef": {
              "state": "known",
              "alias": "rz"
            }
          },
          {
            "requestedAlias": "b",
            "outcome": "found",
            "returnedAlias": "b",
            "status": "critical",
            "startedAt": 900,
            "detectedAt": 800,
            "ruleRef": {
              "state": "known",
              "alias": "rb"
            }
          },
          {
            "requestedAlias": "e",
            "outcome": "found",
            "returnedAlias": "wrong-e",
            "status": "critical",
            "startedAt": 200,
            "detectedAt": 250,
            "ruleRef": {
              "state": "known",
              "alias": "re"
            }
          },
          {
            "requestedAlias": "a",
            "outcome": "found",
            "returnedAlias": "a",
            "status": "resolved",
            "startedAt": 100,
            "detectedAt": 130,
            "ruleRef": {
              "state": "known",
              "alias": "ra"
            }
          },
          {
            "requestedAlias": "d",
            "outcome": "found",
            "returnedAlias": "d",
            "status": "warning",
            "startedAt": 1100,
            "detectedAt": null,
            "ruleRef": {
              "state": "none"
            }
          },
          {
            "requestedAlias": "c",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "status": "unknown",
            "startedAt": null,
            "detectedAt": null,
            "ruleRef": {
              "state": "unknown"
            }
          }
        ]
      },
      "rules": {
        "state": "complete",
        "records": [
          {
            "requestedAlias": "rz",
            "outcome": "found",
            "returnedAlias": "rz",
            "status": "other",
            "aggregateAlias": "latency",
            "timeWindowMinutes": 30,
            "threshold": null
          },
          {
            "requestedAlias": "re",
            "outcome": "found",
            "returnedAlias": "re",
            "status": "inactive",
            "aggregateAlias": "errors",
            "timeWindowMinutes": 0,
            "threshold": 0
          },
          {
            "requestedAlias": "rb",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "status": "unknown",
            "aggregateAlias": null,
            "timeWindowMinutes": null,
            "threshold": null
          },
          {
            "requestedAlias": "rv",
            "outcome": "unknown",
            "returnedAlias": null,
            "status": "unknown",
            "aggregateAlias": null,
            "timeWindowMinutes": null,
            "threshold": null
          },
          {
            "requestedAlias": "ra",
            "outcome": "found",
            "returnedAlias": "ra",
            "status": "active",
            "aggregateAlias": "count",
            "timeWindowMinutes": 60,
            "threshold": 100
          },
          {
            "requestedAlias": "ru",
            "outcome": "found",
            "returnedAlias": "wrong-u",
            "status": "active",
            "aggregateAlias": "metric",
            "timeWindowMinutes": 15,
            "threshold": -2
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 75,
        "confidence": 0.6666666666666666
      },
      "findings": {
        "scopeAlias": "incident-sample",
        "capturedAt": 1000,
        "basis": "supplied_incident_rule_associations",
        "selections": {
          "state": "complete",
          "records": [
            {
              "incidentAlias": "a",
              "incidentIndex": 0,
              "incidentResolution": "identity_matched",
              "ruleIndex": 0,
              "ruleResolution": "identity_matched",
              "classification": "matched_rule"
            },
            {
              "incidentAlias": "b",
              "incidentIndex": 1,
              "incidentResolution": "identity_matched",
              "ruleIndex": 1,
              "ruleResolution": "confirmed_absent",
              "classification": "rule_absent"
            },
            {
              "incidentAlias": "c",
              "incidentIndex": 2,
              "incidentResolution": "confirmed_absent",
              "ruleIndex": null,
              "ruleResolution": "incident_absent",
              "classification": "incident_absent"
            },
            {
              "incidentAlias": "d",
              "incidentIndex": 3,
              "incidentResolution": "identity_matched",
              "ruleIndex": null,
              "ruleResolution": "reference_none",
              "classification": "no_rule"
            },
            {
              "incidentAlias": "e",
              "incidentIndex": 4,
              "incidentResolution": "identity_mismatch",
              "ruleIndex": null,
              "ruleResolution": "incident_unresolved",
              "classification": "unresolved"
            },
            {
              "incidentAlias": "f",
              "incidentIndex": null,
              "incidentResolution": "lookup_not_supplied",
              "ruleIndex": null,
              "ruleResolution": "incident_unresolved",
              "classification": "unresolved"
            }
          ]
        },
        "incidents": {
          "state": "partial",
          "records": [
            {
              "requestedAlias": "a",
              "outcome": "found",
              "returnedAlias": "a",
              "status": "resolved",
              "startedAt": 100,
              "detectedAt": 130,
              "ruleRef": {
                "state": "known",
                "alias": "ra"
              },
              "selectionIndex": 0,
              "rawRuleIndex": 0,
              "startedOffsetSeconds": -900,
              "detectedOffsetSeconds": -870
            },
            {
              "requestedAlias": "b",
              "outcome": "found",
              "returnedAlias": "b",
              "status": "critical",
              "startedAt": 900,
              "detectedAt": 800,
              "ruleRef": {
                "state": "known",
                "alias": "rb"
              },
              "selectionIndex": 1,
              "rawRuleIndex": 1,
              "startedOffsetSeconds": -100,
              "detectedOffsetSeconds": -200
            },
            {
              "requestedAlias": "c",
              "outcome": "confirmed_absent",
              "returnedAlias": null,
              "status": "unknown",
              "startedAt": null,
              "detectedAt": null,
              "ruleRef": {
                "state": "unknown"
              },
              "selectionIndex": 2,
              "rawRuleIndex": null,
              "startedOffsetSeconds": null,
              "detectedOffsetSeconds": null
            },
            {
              "requestedAlias": "d",
              "outcome": "found",
              "returnedAlias": "d",
              "status": "warning",
              "startedAt": 1100,
              "detectedAt": null,
              "ruleRef": {
                "state": "none"
              },
              "selectionIndex": 3,
              "rawRuleIndex": null,
              "startedOffsetSeconds": 100,
              "detectedOffsetSeconds": null
            },
            {
              "requestedAlias": "e",
              "outcome": "found",
              "returnedAlias": "wrong-e",
              "status": "critical",
              "startedAt": 200,
              "detectedAt": 250,
              "ruleRef": {
                "state": "known",
                "alias": "re"
              },
              "selectionIndex": 4,
              "rawRuleIndex": 2,
              "startedOffsetSeconds": -800,
              "detectedOffsetSeconds": -750
            },
            {
              "requestedAlias": "z",
              "outcome": "found",
              "returnedAlias": "z",
              "status": "other",
              "startedAt": null,
              "detectedAt": 1100,
              "ruleRef": {
                "state": "known",
                "alias": "rz"
              },
              "selectionIndex": null,
              "rawRuleIndex": 5,
              "startedOffsetSeconds": null,
              "detectedOffsetSeconds": 100
            }
          ]
        },
        "rules": {
          "state": "complete",
          "records": [
            {
              "requestedAlias": "ra",
              "outcome": "found",
              "returnedAlias": "ra",
              "status": "active",
              "aggregateAlias": "count",
              "timeWindowMinutes": 60,
              "threshold": 100,
              "selectionIndexes": [
                0
              ],
              "rawIncidentIndexes": [
                0
              ]
            },
            {
              "requestedAlias": "rb",
              "outcome": "confirmed_absent",
              "returnedAlias": null,
              "status": "unknown",
              "aggregateAlias": null,
              "timeWindowMinutes": null,
              "threshold": null,
              "selectionIndexes": [
                1
              ],
              "rawIncidentIndexes": [
                1
              ]
            },
            {
              "requestedAlias": "re",
              "outcome": "found",
              "returnedAlias": "re",
              "status": "inactive",
              "aggregateAlias": "errors",
              "timeWindowMinutes": 0,
              "threshold": 0,
              "selectionIndexes": [],
              "rawIncidentIndexes": [
                4
              ]
            },
            {
              "requestedAlias": "ru",
              "outcome": "found",
              "returnedAlias": "wrong-u",
              "status": "active",
              "aggregateAlias": "metric",
              "timeWindowMinutes": 15,
              "threshold": -2,
              "selectionIndexes": [],
              "rawIncidentIndexes": []
            },
            {
              "requestedAlias": "rv",
              "outcome": "unknown",
              "returnedAlias": null,
              "status": "unknown",
              "aggregateAlias": null,
              "timeWindowMinutes": null,
              "threshold": null,
              "selectionIndexes": [],
              "rawIncidentIndexes": []
            },
            {
              "requestedAlias": "rz",
              "outcome": "found",
              "returnedAlias": "rz",
              "status": "other",
              "aggregateAlias": "latency",
              "timeWindowMinutes": 30,
              "threshold": null,
              "selectionIndexes": [],
              "rawIncidentIndexes": [
                5
              ]
            }
          ]
        },
        "counts": {
          "selectedIncidents": 6,
          "matchedRules": 1,
          "absentIncidents": 1,
          "absentRules": 1,
          "noRuleReferences": 1,
          "unresolvedSelections": 2,
          "determinateSelections": 4,
          "associationGaps": 3,
          "suppliedIncidentLookups": 6,
          "usedIncidentLookups": 5,
          "unusedIncidentLookups": 1,
          "suppliedRuleLookups": 6,
          "usedRuleLookups": 2,
          "unusedRuleLookups": 4,
          "rawReferencedRuleLookups": 4
        },
        "coverage": {
          "state": "partial",
          "determinateSelectionFraction": 0.6666666666666666
        },
        "associationGapSharePercent": 75
      }
    }
  },
  {
    "name": "vercel_sandbox_command_age_snapshot",
    "args": {
      "scopeAlias": "sandbox-sample",
      "capturedAt": 1000,
      "basis": "supplied_sandbox_command_age",
      "ageThresholdSeconds": 300,
      "sandboxes": {
        "state": "partial",
        "records": [
          {
            "requestedAlias": "sz",
            "outcome": "found",
            "returnedAlias": "sz",
            "status": "running",
            "createdAt": 1100
          },
          {
            "requestedAlias": "sb",
            "outcome": "found",
            "returnedAlias": "wrong-sb",
            "status": "running",
            "createdAt": null
          },
          {
            "requestedAlias": "su",
            "outcome": "unknown",
            "returnedAlias": null,
            "status": "unknown",
            "createdAt": null
          },
          {
            "requestedAlias": "sa",
            "outcome": "found",
            "returnedAlias": "sa",
            "status": "stopped",
            "createdAt": 50
          },
          {
            "requestedAlias": "sc",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "status": "unknown",
            "createdAt": null
          }
        ]
      },
      "commands": {
        "state": "complete",
        "records": [
          {
            "alias": "h",
            "sandboxRef": {
              "state": "known",
              "alias": "sa"
            },
            "status": "running",
            "createdAt": 600,
            "exitCode": 1
          },
          {
            "alias": "d",
            "sandboxRef": {
              "state": "unknown"
            },
            "status": "unknown",
            "createdAt": 950,
            "exitCode": 0
          },
          {
            "alias": "f",
            "sandboxRef": {
              "state": "known",
              "alias": "sc"
            },
            "status": "other",
            "createdAt": 100,
            "exitCode": null
          },
          {
            "alias": "b",
            "sandboxRef": {
              "state": "known",
              "alias": "sb"
            },
            "status": "running",
            "createdAt": 700,
            "exitCode": null
          },
          {
            "alias": "a",
            "sandboxRef": {
              "state": "known",
              "alias": "sa"
            },
            "status": "running",
            "createdAt": 100,
            "exitCode": 0
          },
          {
            "alias": "g",
            "sandboxRef": {
              "state": "known",
              "alias": "su"
            },
            "status": "unknown",
            "createdAt": null,
            "exitCode": 5
          },
          {
            "alias": "e",
            "sandboxRef": {
              "state": "none"
            },
            "status": "running",
            "createdAt": null,
            "exitCode": -2
          },
          {
            "alias": "c",
            "sandboxRef": {
              "state": "known",
              "alias": "sx"
            },
            "status": "completed",
            "createdAt": 1100,
            "exitCode": 0
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 40,
        "confidence": 0.625
      },
      "findings": {
        "scopeAlias": "sandbox-sample",
        "capturedAt": 1000,
        "basis": "supplied_sandbox_command_age",
        "ageThresholdSeconds": 300,
        "sandboxes": {
          "state": "partial",
          "records": [
            {
              "requestedAlias": "sa",
              "outcome": "found",
              "returnedAlias": "sa",
              "status": "stopped",
              "createdAt": 50,
              "createdOffsetSeconds": -950,
              "commandIndexes": [
                0,
                7
              ]
            },
            {
              "requestedAlias": "sb",
              "outcome": "found",
              "returnedAlias": "wrong-sb",
              "status": "running",
              "createdAt": null,
              "createdOffsetSeconds": null,
              "commandIndexes": [
                1
              ]
            },
            {
              "requestedAlias": "sc",
              "outcome": "confirmed_absent",
              "returnedAlias": null,
              "status": "unknown",
              "createdAt": null,
              "createdOffsetSeconds": null,
              "commandIndexes": [
                5
              ]
            },
            {
              "requestedAlias": "su",
              "outcome": "unknown",
              "returnedAlias": null,
              "status": "unknown",
              "createdAt": null,
              "createdOffsetSeconds": null,
              "commandIndexes": [
                6
              ]
            },
            {
              "requestedAlias": "sz",
              "outcome": "found",
              "returnedAlias": "sz",
              "status": "running",
              "createdAt": 1100,
              "createdOffsetSeconds": 100,
              "commandIndexes": []
            }
          ]
        },
        "commands": {
          "state": "complete",
          "records": [
            {
              "alias": "a",
              "sandboxRef": {
                "state": "known",
                "alias": "sa"
              },
              "status": "running",
              "createdAt": 100,
              "exitCode": 0,
              "sandboxIndex": 0,
              "sandboxResolution": "identity_matched",
              "createdOffsetSeconds": -900,
              "ageSeconds": 900,
              "ageState": "observed",
              "ageComparison": "above_threshold",
              "statusClass": "running",
              "predicate": "exceeds",
              "predicateReason": "running_above_threshold"
            },
            {
              "alias": "b",
              "sandboxRef": {
                "state": "known",
                "alias": "sb"
              },
              "status": "running",
              "createdAt": 700,
              "exitCode": null,
              "sandboxIndex": 1,
              "sandboxResolution": "identity_mismatch",
              "createdOffsetSeconds": -300,
              "ageSeconds": 300,
              "ageState": "observed",
              "ageComparison": "within_threshold",
              "statusClass": "running",
              "predicate": "does_not_exceed",
              "predicateReason": "age_within_threshold"
            },
            {
              "alias": "c",
              "sandboxRef": {
                "state": "known",
                "alias": "sx"
              },
              "status": "completed",
              "createdAt": 1100,
              "exitCode": 0,
              "sandboxIndex": null,
              "sandboxResolution": "lookup_not_supplied",
              "createdOffsetSeconds": 100,
              "ageSeconds": null,
              "ageState": "future",
              "ageComparison": "unknown",
              "statusClass": "not_running",
              "predicate": "does_not_exceed",
              "predicateReason": "status_not_running"
            },
            {
              "alias": "d",
              "sandboxRef": {
                "state": "unknown"
              },
              "status": "unknown",
              "createdAt": 950,
              "exitCode": 0,
              "sandboxIndex": null,
              "sandboxResolution": "reference_unknown",
              "createdOffsetSeconds": -50,
              "ageSeconds": 50,
              "ageState": "observed",
              "ageComparison": "within_threshold",
              "statusClass": "unknown",
              "predicate": "does_not_exceed",
              "predicateReason": "age_within_threshold"
            },
            {
              "alias": "e",
              "sandboxRef": {
                "state": "none"
              },
              "status": "running",
              "createdAt": null,
              "exitCode": -2,
              "sandboxIndex": null,
              "sandboxResolution": "reference_absent",
              "createdOffsetSeconds": null,
              "ageSeconds": null,
              "ageState": "missing",
              "ageComparison": "unknown",
              "statusClass": "running",
              "predicate": "unknown",
              "predicateReason": "age_unknown"
            },
            {
              "alias": "f",
              "sandboxRef": {
                "state": "known",
                "alias": "sc"
              },
              "status": "other",
              "createdAt": 100,
              "exitCode": null,
              "sandboxIndex": 2,
              "sandboxResolution": "confirmed_absent",
              "createdOffsetSeconds": -900,
              "ageSeconds": 900,
              "ageState": "observed",
              "ageComparison": "above_threshold",
              "statusClass": "unknown",
              "predicate": "unknown",
              "predicateReason": "status_unknown"
            },
            {
              "alias": "g",
              "sandboxRef": {
                "state": "known",
                "alias": "su"
              },
              "status": "unknown",
              "createdAt": null,
              "exitCode": 5,
              "sandboxIndex": 3,
              "sandboxResolution": "lookup_unknown",
              "createdOffsetSeconds": null,
              "ageSeconds": null,
              "ageState": "missing",
              "ageComparison": "unknown",
              "statusClass": "unknown",
              "predicate": "unknown",
              "predicateReason": "status_and_age_unknown"
            },
            {
              "alias": "h",
              "sandboxRef": {
                "state": "known",
                "alias": "sa"
              },
              "status": "running",
              "createdAt": 600,
              "exitCode": 1,
              "sandboxIndex": 0,
              "sandboxResolution": "identity_matched",
              "createdOffsetSeconds": -400,
              "ageSeconds": 400,
              "ageState": "observed",
              "ageComparison": "above_threshold",
              "statusClass": "running",
              "predicate": "exceeds",
              "predicateReason": "running_above_threshold"
            }
          ]
        },
        "counts": {
          "commands": 8,
          "exceeds": 2,
          "doesNotExceed": 3,
          "unknown": 3,
          "determinate": 5,
          "sandboxes": 5,
          "usedSandboxes": 4,
          "unusedSandboxes": 1,
          "identityMatchedCommands": 2,
          "contextUnresolvedCommands": 5
        },
        "coverage": {
          "state": "partial",
          "predicateFraction": 0.625
        },
        "runningAboveThresholdSharePercent": 40
      }
    }
  }
];

export const unscoredCases = [
  {
    "name": "stripe_authorization_cohort_snapshot",
    "args": {
      "scopeAlias": "cohort-sample",
      "capturedAt": 1000,
      "basis": "supplied_authorization_cohort",
      "window": {
        "startAt": 100,
        "endAt": 900
      },
      "authorizationsState": "complete",
      "authorizations": [
        {
          "alias": "h",
          "createdAt": null,
          "approved": false,
          "currency": "usd",
          "merchantCategoryAlias": "travel",
          "amountMinorUnits": 700
        },
        {
          "alias": "b",
          "createdAt": 200,
          "approved": null,
          "currency": "usd",
          "merchantCategoryAlias": "food",
          "amountMinorUnits": 0
        },
        {
          "alias": "f",
          "createdAt": 950,
          "approved": false,
          "currency": "usd",
          "merchantCategoryAlias": "fuel",
          "amountMinorUnits": 90
        },
        {
          "alias": "d",
          "createdAt": 450,
          "approved": null,
          "currency": null,
          "merchantCategoryAlias": "food",
          "amountMinorUnits": 400
        },
        {
          "alias": "a",
          "createdAt": 100,
          "approved": null,
          "currency": "usd",
          "merchantCategoryAlias": "food",
          "amountMinorUnits": -50
        },
        {
          "alias": "g",
          "createdAt": 50,
          "approved": true,
          "currency": "eur",
          "merchantCategoryAlias": "travel",
          "amountMinorUnits": 900
        },
        {
          "alias": "i",
          "createdAt": 500,
          "approved": null,
          "currency": "usd",
          "merchantCategoryAlias": null,
          "amountMinorUnits": 100
        },
        {
          "alias": "e",
          "createdAt": 900,
          "approved": null,
          "currency": "eur",
          "merchantCategoryAlias": "food",
          "amountMinorUnits": 250
        },
        {
          "alias": "c",
          "createdAt": 300,
          "approved": null,
          "currency": "eur",
          "merchantCategoryAlias": "food",
          "amountMinorUnits": null
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "cohort-sample",
      "capturedAt": 1000,
      "basis": "supplied_authorization_cohort",
      "window": {
        "startAt": 100,
        "endAt": 900
      },
      "authorizationsState": "complete",
      "authorizations": [
        {
          "alias": "a",
          "createdAt": 100,
          "approved": null,
          "currency": "usd",
          "merchantCategoryAlias": "food",
          "amountMinorUnits": -50,
          "windowPosition": "in_window",
          "approvalClass": "unknown",
          "comparison": "unknown",
          "comparisonReason": "unknown_approval",
          "groupIndex": 1
        },
        {
          "alias": "b",
          "createdAt": 200,
          "approved": null,
          "currency": "usd",
          "merchantCategoryAlias": "food",
          "amountMinorUnits": 0,
          "windowPosition": "in_window",
          "approvalClass": "unknown",
          "comparison": "unknown",
          "comparisonReason": "unknown_approval",
          "groupIndex": 1
        },
        {
          "alias": "c",
          "createdAt": 300,
          "approved": null,
          "currency": "eur",
          "merchantCategoryAlias": "food",
          "amountMinorUnits": null,
          "windowPosition": "in_window",
          "approvalClass": "unknown",
          "comparison": "unknown",
          "comparisonReason": "unknown_approval",
          "groupIndex": 0
        },
        {
          "alias": "d",
          "createdAt": 450,
          "approved": null,
          "currency": null,
          "merchantCategoryAlias": "food",
          "amountMinorUnits": 400,
          "windowPosition": "in_window",
          "approvalClass": "unknown",
          "comparison": "unknown",
          "comparisonReason": "unknown_approval",
          "groupIndex": null
        },
        {
          "alias": "e",
          "createdAt": 900,
          "approved": null,
          "currency": "eur",
          "merchantCategoryAlias": "food",
          "amountMinorUnits": 250,
          "windowPosition": "in_window",
          "approvalClass": "unknown",
          "comparison": "unknown",
          "comparisonReason": "unknown_approval",
          "groupIndex": 0
        },
        {
          "alias": "f",
          "createdAt": 950,
          "approved": false,
          "currency": "usd",
          "merchantCategoryAlias": "fuel",
          "amountMinorUnits": 90,
          "windowPosition": "after_window",
          "approvalClass": "declined",
          "comparison": "not_applicable",
          "comparisonReason": "outside_window",
          "groupIndex": null
        },
        {
          "alias": "g",
          "createdAt": 50,
          "approved": true,
          "currency": "eur",
          "merchantCategoryAlias": "travel",
          "amountMinorUnits": 900,
          "windowPosition": "before_window",
          "approvalClass": "approved",
          "comparison": "not_applicable",
          "comparisonReason": "outside_window",
          "groupIndex": null
        },
        {
          "alias": "h",
          "createdAt": null,
          "approved": false,
          "currency": "usd",
          "merchantCategoryAlias": "travel",
          "amountMinorUnits": 700,
          "windowPosition": "unknown",
          "approvalClass": "declined",
          "comparison": "unknown",
          "comparisonReason": "unknown_created_at",
          "groupIndex": null
        },
        {
          "alias": "i",
          "createdAt": 500,
          "approved": null,
          "currency": "usd",
          "merchantCategoryAlias": null,
          "amountMinorUnits": 100,
          "windowPosition": "in_window",
          "approvalClass": "unknown",
          "comparison": "unknown",
          "comparisonReason": "unknown_approval",
          "groupIndex": null
        }
      ],
      "groups": [
        {
          "currency": "eur",
          "merchantCategoryAlias": "food",
          "authorizationIndexes": [
            2,
            4
          ],
          "total": 2,
          "approved": 0,
          "declined": 0,
          "unknownApproval": 2,
          "knownAmountCount": 1,
          "unknownAmountCount": 1,
          "amountMinorUnitsSum": 250
        },
        {
          "currency": "usd",
          "merchantCategoryAlias": "food",
          "authorizationIndexes": [
            0,
            1
          ],
          "total": 2,
          "approved": 0,
          "declined": 0,
          "unknownApproval": 2,
          "knownAmountCount": 2,
          "unknownAmountCount": 0,
          "amountMinorUnitsSum": -50
        }
      ],
      "ungroupedAuthorizationIndexes": [
        3,
        5,
        6,
        7,
        8
      ],
      "summary": {
        "totalRows": 9,
        "inWindowRows": 6,
        "outsideWindowRows": 2,
        "unknownWindowRows": 1,
        "eligibleRows": 7,
        "comparableRows": 0,
        "approvedRows": 0,
        "declinedRows": 0,
        "unknownApprovalRows": 6,
        "groupedRows": 4,
        "ungroupedRows": 5,
        "groupCount": 2,
        "declinedSharePct": null,
        "comparisonCoverage": 0
      },
      "dataQuality": "partial"
    }
  },
  {
    "name": "sentry_incident_rule_association_snapshot",
    "args": {
      "scopeAlias": "incident-sample",
      "capturedAt": 1000,
      "basis": "supplied_incident_rule_associations",
      "selections": {
        "state": "complete",
        "incidentAliases": [
          "f",
          "a",
          "d",
          "c",
          "e",
          "b"
        ]
      },
      "incidents": {
        "state": "partial",
        "records": [
          {
            "requestedAlias": "z",
            "outcome": "found",
            "returnedAlias": "z",
            "status": "other",
            "startedAt": null,
            "detectedAt": 1100,
            "ruleRef": {
              "state": "known",
              "alias": "rz"
            }
          },
          {
            "requestedAlias": "b",
            "outcome": "found",
            "returnedAlias": "b",
            "status": "critical",
            "startedAt": 900,
            "detectedAt": 800,
            "ruleRef": {
              "state": "known",
              "alias": "rb"
            }
          },
          {
            "requestedAlias": "e",
            "outcome": "found",
            "returnedAlias": "wrong-e",
            "status": "critical",
            "startedAt": 200,
            "detectedAt": 250,
            "ruleRef": {
              "state": "known",
              "alias": "re"
            }
          },
          {
            "requestedAlias": "a",
            "outcome": "found",
            "returnedAlias": "a",
            "status": "resolved",
            "startedAt": 100,
            "detectedAt": 130,
            "ruleRef": {
              "state": "known",
              "alias": "ra"
            }
          },
          {
            "requestedAlias": "d",
            "outcome": "found",
            "returnedAlias": "d",
            "status": "warning",
            "startedAt": 1100,
            "detectedAt": null,
            "ruleRef": {
              "state": "unknown"
            }
          },
          {
            "requestedAlias": "c",
            "outcome": "unknown",
            "returnedAlias": null,
            "status": "unknown",
            "startedAt": null,
            "detectedAt": null,
            "ruleRef": {
              "state": "unknown"
            }
          }
        ]
      },
      "rules": {
        "state": "complete",
        "records": [
          {
            "requestedAlias": "rz",
            "outcome": "found",
            "returnedAlias": "rz",
            "status": "other",
            "aggregateAlias": "latency",
            "timeWindowMinutes": 30,
            "threshold": null
          },
          {
            "requestedAlias": "re",
            "outcome": "found",
            "returnedAlias": "re",
            "status": "inactive",
            "aggregateAlias": "errors",
            "timeWindowMinutes": 0,
            "threshold": 0
          },
          {
            "requestedAlias": "rb",
            "outcome": "unknown",
            "returnedAlias": null,
            "status": "unknown",
            "aggregateAlias": null,
            "timeWindowMinutes": null,
            "threshold": null
          },
          {
            "requestedAlias": "rv",
            "outcome": "unknown",
            "returnedAlias": null,
            "status": "unknown",
            "aggregateAlias": null,
            "timeWindowMinutes": null,
            "threshold": null
          },
          {
            "requestedAlias": "ra",
            "outcome": "found",
            "returnedAlias": "wrong-ra",
            "status": "active",
            "aggregateAlias": "count",
            "timeWindowMinutes": 60,
            "threshold": 100
          },
          {
            "requestedAlias": "ru",
            "outcome": "found",
            "returnedAlias": "wrong-u",
            "status": "active",
            "aggregateAlias": "metric",
            "timeWindowMinutes": 15,
            "threshold": -2
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "incident-sample",
      "capturedAt": 1000,
      "basis": "supplied_incident_rule_associations",
      "selections": {
        "state": "complete",
        "records": [
          {
            "incidentAlias": "a",
            "incidentIndex": 0,
            "incidentResolution": "identity_matched",
            "ruleIndex": 0,
            "ruleResolution": "identity_mismatch",
            "classification": "unresolved"
          },
          {
            "incidentAlias": "b",
            "incidentIndex": 1,
            "incidentResolution": "identity_matched",
            "ruleIndex": 1,
            "ruleResolution": "lookup_unknown",
            "classification": "unresolved"
          },
          {
            "incidentAlias": "c",
            "incidentIndex": 2,
            "incidentResolution": "lookup_unknown",
            "ruleIndex": null,
            "ruleResolution": "incident_unresolved",
            "classification": "unresolved"
          },
          {
            "incidentAlias": "d",
            "incidentIndex": 3,
            "incidentResolution": "identity_matched",
            "ruleIndex": null,
            "ruleResolution": "reference_unknown",
            "classification": "unresolved"
          },
          {
            "incidentAlias": "e",
            "incidentIndex": 4,
            "incidentResolution": "identity_mismatch",
            "ruleIndex": null,
            "ruleResolution": "incident_unresolved",
            "classification": "unresolved"
          },
          {
            "incidentAlias": "f",
            "incidentIndex": null,
            "incidentResolution": "lookup_not_supplied",
            "ruleIndex": null,
            "ruleResolution": "incident_unresolved",
            "classification": "unresolved"
          }
        ]
      },
      "incidents": {
        "state": "partial",
        "records": [
          {
            "requestedAlias": "a",
            "outcome": "found",
            "returnedAlias": "a",
            "status": "resolved",
            "startedAt": 100,
            "detectedAt": 130,
            "ruleRef": {
              "state": "known",
              "alias": "ra"
            },
            "selectionIndex": 0,
            "rawRuleIndex": 0,
            "startedOffsetSeconds": -900,
            "detectedOffsetSeconds": -870
          },
          {
            "requestedAlias": "b",
            "outcome": "found",
            "returnedAlias": "b",
            "status": "critical",
            "startedAt": 900,
            "detectedAt": 800,
            "ruleRef": {
              "state": "known",
              "alias": "rb"
            },
            "selectionIndex": 1,
            "rawRuleIndex": 1,
            "startedOffsetSeconds": -100,
            "detectedOffsetSeconds": -200
          },
          {
            "requestedAlias": "c",
            "outcome": "unknown",
            "returnedAlias": null,
            "status": "unknown",
            "startedAt": null,
            "detectedAt": null,
            "ruleRef": {
              "state": "unknown"
            },
            "selectionIndex": 2,
            "rawRuleIndex": null,
            "startedOffsetSeconds": null,
            "detectedOffsetSeconds": null
          },
          {
            "requestedAlias": "d",
            "outcome": "found",
            "returnedAlias": "d",
            "status": "warning",
            "startedAt": 1100,
            "detectedAt": null,
            "ruleRef": {
              "state": "unknown"
            },
            "selectionIndex": 3,
            "rawRuleIndex": null,
            "startedOffsetSeconds": 100,
            "detectedOffsetSeconds": null
          },
          {
            "requestedAlias": "e",
            "outcome": "found",
            "returnedAlias": "wrong-e",
            "status": "critical",
            "startedAt": 200,
            "detectedAt": 250,
            "ruleRef": {
              "state": "known",
              "alias": "re"
            },
            "selectionIndex": 4,
            "rawRuleIndex": 2,
            "startedOffsetSeconds": -800,
            "detectedOffsetSeconds": -750
          },
          {
            "requestedAlias": "z",
            "outcome": "found",
            "returnedAlias": "z",
            "status": "other",
            "startedAt": null,
            "detectedAt": 1100,
            "ruleRef": {
              "state": "known",
              "alias": "rz"
            },
            "selectionIndex": null,
            "rawRuleIndex": 5,
            "startedOffsetSeconds": null,
            "detectedOffsetSeconds": 100
          }
        ]
      },
      "rules": {
        "state": "complete",
        "records": [
          {
            "requestedAlias": "ra",
            "outcome": "found",
            "returnedAlias": "wrong-ra",
            "status": "active",
            "aggregateAlias": "count",
            "timeWindowMinutes": 60,
            "threshold": 100,
            "selectionIndexes": [
              0
            ],
            "rawIncidentIndexes": [
              0
            ]
          },
          {
            "requestedAlias": "rb",
            "outcome": "unknown",
            "returnedAlias": null,
            "status": "unknown",
            "aggregateAlias": null,
            "timeWindowMinutes": null,
            "threshold": null,
            "selectionIndexes": [
              1
            ],
            "rawIncidentIndexes": [
              1
            ]
          },
          {
            "requestedAlias": "re",
            "outcome": "found",
            "returnedAlias": "re",
            "status": "inactive",
            "aggregateAlias": "errors",
            "timeWindowMinutes": 0,
            "threshold": 0,
            "selectionIndexes": [],
            "rawIncidentIndexes": [
              4
            ]
          },
          {
            "requestedAlias": "ru",
            "outcome": "found",
            "returnedAlias": "wrong-u",
            "status": "active",
            "aggregateAlias": "metric",
            "timeWindowMinutes": 15,
            "threshold": -2,
            "selectionIndexes": [],
            "rawIncidentIndexes": []
          },
          {
            "requestedAlias": "rv",
            "outcome": "unknown",
            "returnedAlias": null,
            "status": "unknown",
            "aggregateAlias": null,
            "timeWindowMinutes": null,
            "threshold": null,
            "selectionIndexes": [],
            "rawIncidentIndexes": []
          },
          {
            "requestedAlias": "rz",
            "outcome": "found",
            "returnedAlias": "rz",
            "status": "other",
            "aggregateAlias": "latency",
            "timeWindowMinutes": 30,
            "threshold": null,
            "selectionIndexes": [],
            "rawIncidentIndexes": [
              5
            ]
          }
        ]
      },
      "counts": {
        "selectedIncidents": 6,
        "matchedRules": 0,
        "absentIncidents": 0,
        "absentRules": 0,
        "noRuleReferences": 0,
        "unresolvedSelections": 6,
        "determinateSelections": 0,
        "associationGaps": 0,
        "suppliedIncidentLookups": 6,
        "usedIncidentLookups": 5,
        "unusedIncidentLookups": 1,
        "suppliedRuleLookups": 6,
        "usedRuleLookups": 2,
        "unusedRuleLookups": 4,
        "rawReferencedRuleLookups": 4
      },
      "coverage": {
        "state": "partial",
        "determinateSelectionFraction": 0
      },
      "associationGapSharePercent": null
    }
  },
  {
    "name": "vercel_sandbox_command_age_snapshot",
    "args": {
      "scopeAlias": "sandbox-sample",
      "capturedAt": 1000,
      "basis": "supplied_sandbox_command_age",
      "ageThresholdSeconds": 300,
      "sandboxes": {
        "state": "partial",
        "records": [
          {
            "requestedAlias": "sz",
            "outcome": "found",
            "returnedAlias": "sz",
            "status": "running",
            "createdAt": 1100
          },
          {
            "requestedAlias": "sb",
            "outcome": "found",
            "returnedAlias": "wrong-sb",
            "status": "running",
            "createdAt": null
          },
          {
            "requestedAlias": "su",
            "outcome": "unknown",
            "returnedAlias": null,
            "status": "unknown",
            "createdAt": null
          },
          {
            "requestedAlias": "sa",
            "outcome": "found",
            "returnedAlias": "sa",
            "status": "stopped",
            "createdAt": 50
          },
          {
            "requestedAlias": "sc",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "status": "unknown",
            "createdAt": null
          }
        ]
      },
      "commands": {
        "state": "partial",
        "records": [
          {
            "alias": "h",
            "sandboxRef": {
              "state": "known",
              "alias": "sa"
            },
            "status": "running",
            "createdAt": 1100,
            "exitCode": 1
          },
          {
            "alias": "d",
            "sandboxRef": {
              "state": "unknown"
            },
            "status": "unknown",
            "createdAt": null,
            "exitCode": 0
          },
          {
            "alias": "f",
            "sandboxRef": {
              "state": "known",
              "alias": "sc"
            },
            "status": "other",
            "createdAt": 100,
            "exitCode": null
          },
          {
            "alias": "b",
            "sandboxRef": {
              "state": "known",
              "alias": "sb"
            },
            "status": "unknown",
            "createdAt": 100,
            "exitCode": null
          },
          {
            "alias": "a",
            "sandboxRef": {
              "state": "known",
              "alias": "sa"
            },
            "status": "running",
            "createdAt": null,
            "exitCode": 0
          },
          {
            "alias": "g",
            "sandboxRef": {
              "state": "known",
              "alias": "su"
            },
            "status": "unknown",
            "createdAt": null,
            "exitCode": 5
          },
          {
            "alias": "e",
            "sandboxRef": {
              "state": "none"
            },
            "status": "running",
            "createdAt": null,
            "exitCode": -2
          },
          {
            "alias": "c",
            "sandboxRef": {
              "state": "known",
              "alias": "sx"
            },
            "status": "other",
            "createdAt": 1100,
            "exitCode": 0
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "sandbox-sample",
      "capturedAt": 1000,
      "basis": "supplied_sandbox_command_age",
      "ageThresholdSeconds": 300,
      "sandboxes": {
        "state": "partial",
        "records": [
          {
            "requestedAlias": "sa",
            "outcome": "found",
            "returnedAlias": "sa",
            "status": "stopped",
            "createdAt": 50,
            "createdOffsetSeconds": -950,
            "commandIndexes": [
              0,
              7
            ]
          },
          {
            "requestedAlias": "sb",
            "outcome": "found",
            "returnedAlias": "wrong-sb",
            "status": "running",
            "createdAt": null,
            "createdOffsetSeconds": null,
            "commandIndexes": [
              1
            ]
          },
          {
            "requestedAlias": "sc",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "status": "unknown",
            "createdAt": null,
            "createdOffsetSeconds": null,
            "commandIndexes": [
              5
            ]
          },
          {
            "requestedAlias": "su",
            "outcome": "unknown",
            "returnedAlias": null,
            "status": "unknown",
            "createdAt": null,
            "createdOffsetSeconds": null,
            "commandIndexes": [
              6
            ]
          },
          {
            "requestedAlias": "sz",
            "outcome": "found",
            "returnedAlias": "sz",
            "status": "running",
            "createdAt": 1100,
            "createdOffsetSeconds": 100,
            "commandIndexes": []
          }
        ]
      },
      "commands": {
        "state": "partial",
        "records": [
          {
            "alias": "a",
            "sandboxRef": {
              "state": "known",
              "alias": "sa"
            },
            "status": "running",
            "createdAt": null,
            "exitCode": 0,
            "sandboxIndex": 0,
            "sandboxResolution": "identity_matched",
            "createdOffsetSeconds": null,
            "ageSeconds": null,
            "ageState": "missing",
            "ageComparison": "unknown",
            "statusClass": "running",
            "predicate": "unknown",
            "predicateReason": "age_unknown"
          },
          {
            "alias": "b",
            "sandboxRef": {
              "state": "known",
              "alias": "sb"
            },
            "status": "unknown",
            "createdAt": 100,
            "exitCode": null,
            "sandboxIndex": 1,
            "sandboxResolution": "identity_mismatch",
            "createdOffsetSeconds": -900,
            "ageSeconds": 900,
            "ageState": "observed",
            "ageComparison": "above_threshold",
            "statusClass": "unknown",
            "predicate": "unknown",
            "predicateReason": "status_unknown"
          },
          {
            "alias": "c",
            "sandboxRef": {
              "state": "known",
              "alias": "sx"
            },
            "status": "other",
            "createdAt": 1100,
            "exitCode": 0,
            "sandboxIndex": null,
            "sandboxResolution": "lookup_not_supplied",
            "createdOffsetSeconds": 100,
            "ageSeconds": null,
            "ageState": "future",
            "ageComparison": "unknown",
            "statusClass": "unknown",
            "predicate": "unknown",
            "predicateReason": "status_and_age_unknown"
          },
          {
            "alias": "d",
            "sandboxRef": {
              "state": "unknown"
            },
            "status": "unknown",
            "createdAt": null,
            "exitCode": 0,
            "sandboxIndex": null,
            "sandboxResolution": "reference_unknown",
            "createdOffsetSeconds": null,
            "ageSeconds": null,
            "ageState": "missing",
            "ageComparison": "unknown",
            "statusClass": "unknown",
            "predicate": "unknown",
            "predicateReason": "status_and_age_unknown"
          },
          {
            "alias": "e",
            "sandboxRef": {
              "state": "none"
            },
            "status": "running",
            "createdAt": null,
            "exitCode": -2,
            "sandboxIndex": null,
            "sandboxResolution": "reference_absent",
            "createdOffsetSeconds": null,
            "ageSeconds": null,
            "ageState": "missing",
            "ageComparison": "unknown",
            "statusClass": "running",
            "predicate": "unknown",
            "predicateReason": "age_unknown"
          },
          {
            "alias": "f",
            "sandboxRef": {
              "state": "known",
              "alias": "sc"
            },
            "status": "other",
            "createdAt": 100,
            "exitCode": null,
            "sandboxIndex": 2,
            "sandboxResolution": "confirmed_absent",
            "createdOffsetSeconds": -900,
            "ageSeconds": 900,
            "ageState": "observed",
            "ageComparison": "above_threshold",
            "statusClass": "unknown",
            "predicate": "unknown",
            "predicateReason": "status_unknown"
          },
          {
            "alias": "g",
            "sandboxRef": {
              "state": "known",
              "alias": "su"
            },
            "status": "unknown",
            "createdAt": null,
            "exitCode": 5,
            "sandboxIndex": 3,
            "sandboxResolution": "lookup_unknown",
            "createdOffsetSeconds": null,
            "ageSeconds": null,
            "ageState": "missing",
            "ageComparison": "unknown",
            "statusClass": "unknown",
            "predicate": "unknown",
            "predicateReason": "status_and_age_unknown"
          },
          {
            "alias": "h",
            "sandboxRef": {
              "state": "known",
              "alias": "sa"
            },
            "status": "running",
            "createdAt": 1100,
            "exitCode": 1,
            "sandboxIndex": 0,
            "sandboxResolution": "identity_matched",
            "createdOffsetSeconds": 100,
            "ageSeconds": null,
            "ageState": "future",
            "ageComparison": "unknown",
            "statusClass": "running",
            "predicate": "unknown",
            "predicateReason": "age_unknown"
          }
        ]
      },
      "counts": {
        "commands": 8,
        "exceeds": 0,
        "doesNotExceed": 0,
        "unknown": 8,
        "determinate": 0,
        "sandboxes": 5,
        "usedSandboxes": 4,
        "unusedSandboxes": 1,
        "identityMatchedCommands": 2,
        "contextUnresolvedCommands": 5
      },
      "coverage": {
        "state": "partial",
        "predicateFraction": 0
      },
      "runningAboveThresholdSharePercent": null
    }
  }
];

export const legacyNames = [
  "stripe_authorization_pattern_analysis",
  "sentry_incident_triage",
  "vercel_sandbox_incident_inspector"
];
