// Independent literal expectations frozen before reading candidate analyzers.
export const scoredCases = [
  {
    "name": "sentry_issue_event_detail_snapshot",
    "args": {
      "scopeAlias": "sample",
      "issueAlias": "focus",
      "capturedAt": 1000,
      "basis": "supplied_issue_event_detail_evidence",
      "issue": {
        "state": "complete",
        "outcome": "found",
        "returnedAlias": "wrong_issue",
        "status": "resolved",
        "eventCount": 999
      },
      "events": {
        "state": "partial",
        "records": [
          {
            "eventAlias": "f",
            "occurredAt": 1100,
            "platformAlias": "other"
          },
          {
            "eventAlias": "b",
            "occurredAt": 200,
            "platformAlias": "web"
          },
          {
            "eventAlias": "e",
            "occurredAt": null,
            "platformAlias": null
          },
          {
            "eventAlias": "a",
            "occurredAt": 100,
            "platformAlias": "node"
          },
          {
            "eventAlias": "d",
            "occurredAt": 400,
            "platformAlias": "node"
          },
          {
            "eventAlias": "c",
            "occurredAt": 300,
            "platformAlias": "node"
          }
        ]
      },
      "details": {
        "state": "complete",
        "records": [
          {
            "requestedAlias": "z",
            "outcome": "unknown",
            "returnedAlias": null,
            "issueAlias": null,
            "occurredAt": null,
            "exception": {
              "state": "unknown",
              "typeAlias": null
            },
            "inAppFrames": null,
            "breadcrumbs": null,
            "requestContext": "unknown",
            "userContext": "unknown"
          },
          {
            "requestedAlias": "d",
            "outcome": "found",
            "returnedAlias": "d",
            "issueAlias": "other_issue",
            "occurredAt": 450,
            "exception": {
              "state": "unknown",
              "typeAlias": null
            },
            "inAppFrames": null,
            "breadcrumbs": 4,
            "requestContext": "unknown",
            "userContext": "present"
          },
          {
            "requestedAlias": "b",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "issueAlias": null,
            "occurredAt": null,
            "exception": {
              "state": "unknown",
              "typeAlias": null
            },
            "inAppFrames": null,
            "breadcrumbs": null,
            "requestContext": "unknown",
            "userContext": "unknown"
          },
          {
            "requestedAlias": "y",
            "outcome": "found",
            "returnedAlias": "y",
            "issueAlias": "focus",
            "occurredAt": 800,
            "exception": {
              "state": "present",
              "typeAlias": "TypeY"
            },
            "inAppFrames": 1,
            "breadcrumbs": 1,
            "requestContext": "present",
            "userContext": "present"
          },
          {
            "requestedAlias": "a",
            "outcome": "found",
            "returnedAlias": "a",
            "issueAlias": "focus",
            "occurredAt": 150,
            "exception": {
              "state": "present",
              "typeAlias": "TypeA"
            },
            "inAppFrames": 2,
            "breadcrumbs": 3,
            "requestContext": "present",
            "userContext": "confirmed_absent"
          },
          {
            "requestedAlias": "c",
            "outcome": "found",
            "returnedAlias": "wrong_c",
            "issueAlias": "focus",
            "occurredAt": 350,
            "exception": {
              "state": "confirmed_absent",
              "typeAlias": null
            },
            "inAppFrames": 0,
            "breadcrumbs": 0,
            "requestContext": "confirmed_absent",
            "userContext": "unknown"
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 0.3333333333333333
      },
      "findings": {
        "scopeAlias": "sample",
        "issueAlias": "focus",
        "capturedAt": 1000,
        "basis": "supplied_issue_event_detail_evidence",
        "issue": {
          "state": "complete",
          "outcome": "found",
          "returnedAlias": "wrong_issue",
          "status": "resolved",
          "eventCount": 999,
          "identity": "mismatch"
        },
        "events": {
          "state": "partial",
          "records": [
            {
              "eventAlias": "a",
              "occurredAt": 100,
              "platformAlias": "node",
              "detailIndex": 0,
              "resolution": "matched",
              "detailState": "present",
              "occurredOffsetSeconds": -900,
              "timestampComparison": "different",
              "timestampDeltaSeconds": 50
            },
            {
              "eventAlias": "b",
              "occurredAt": 200,
              "platformAlias": "web",
              "detailIndex": 1,
              "resolution": "confirmed_absent",
              "detailState": "confirmed_absent",
              "occurredOffsetSeconds": -800,
              "timestampComparison": "unknown",
              "timestampDeltaSeconds": null
            },
            {
              "eventAlias": "c",
              "occurredAt": 300,
              "platformAlias": "node",
              "detailIndex": 2,
              "resolution": "event_identity_mismatch",
              "detailState": "unknown",
              "occurredOffsetSeconds": -700,
              "timestampComparison": "unknown",
              "timestampDeltaSeconds": null
            },
            {
              "eventAlias": "d",
              "occurredAt": 400,
              "platformAlias": "node",
              "detailIndex": 3,
              "resolution": "issue_identity_mismatch",
              "detailState": "unknown",
              "occurredOffsetSeconds": -600,
              "timestampComparison": "unknown",
              "timestampDeltaSeconds": null
            },
            {
              "eventAlias": "e",
              "occurredAt": null,
              "platformAlias": null,
              "detailIndex": null,
              "resolution": "not_supplied",
              "detailState": "unknown",
              "occurredOffsetSeconds": null,
              "timestampComparison": "unknown",
              "timestampDeltaSeconds": null
            },
            {
              "eventAlias": "f",
              "occurredAt": 1100,
              "platformAlias": "other",
              "detailIndex": null,
              "resolution": "not_supplied",
              "detailState": "unknown",
              "occurredOffsetSeconds": 100,
              "timestampComparison": "unknown",
              "timestampDeltaSeconds": null
            }
          ]
        },
        "details": {
          "state": "complete",
          "records": [
            {
              "requestedAlias": "a",
              "outcome": "found",
              "returnedAlias": "a",
              "issueAlias": "focus",
              "occurredAt": 150,
              "exception": {
                "state": "present",
                "typeAlias": "TypeA"
              },
              "inAppFrames": 2,
              "breadcrumbs": 3,
              "requestContext": "present",
              "userContext": "confirmed_absent",
              "eventIndex": 0,
              "eventIdentity": "matched",
              "issueIdentity": "matched",
              "occurredOffsetSeconds": -850
            },
            {
              "requestedAlias": "b",
              "outcome": "confirmed_absent",
              "returnedAlias": null,
              "issueAlias": null,
              "occurredAt": null,
              "exception": {
                "state": "unknown",
                "typeAlias": null
              },
              "inAppFrames": null,
              "breadcrumbs": null,
              "requestContext": "unknown",
              "userContext": "unknown",
              "eventIndex": 1,
              "eventIdentity": "confirmed_absent",
              "issueIdentity": "not_applicable",
              "occurredOffsetSeconds": null
            },
            {
              "requestedAlias": "c",
              "outcome": "found",
              "returnedAlias": "wrong_c",
              "issueAlias": "focus",
              "occurredAt": 350,
              "exception": {
                "state": "confirmed_absent",
                "typeAlias": null
              },
              "inAppFrames": 0,
              "breadcrumbs": 0,
              "requestContext": "confirmed_absent",
              "userContext": "unknown",
              "eventIndex": 2,
              "eventIdentity": "mismatch",
              "issueIdentity": "matched",
              "occurredOffsetSeconds": -650
            },
            {
              "requestedAlias": "d",
              "outcome": "found",
              "returnedAlias": "d",
              "issueAlias": "other_issue",
              "occurredAt": 450,
              "exception": {
                "state": "unknown",
                "typeAlias": null
              },
              "inAppFrames": null,
              "breadcrumbs": 4,
              "requestContext": "unknown",
              "userContext": "present",
              "eventIndex": 3,
              "eventIdentity": "matched",
              "issueIdentity": "mismatch",
              "occurredOffsetSeconds": -550
            },
            {
              "requestedAlias": "y",
              "outcome": "found",
              "returnedAlias": "y",
              "issueAlias": "focus",
              "occurredAt": 800,
              "exception": {
                "state": "present",
                "typeAlias": "TypeY"
              },
              "inAppFrames": 1,
              "breadcrumbs": 1,
              "requestContext": "present",
              "userContext": "present",
              "eventIndex": null,
              "eventIdentity": "matched",
              "issueIdentity": "matched",
              "occurredOffsetSeconds": -200
            },
            {
              "requestedAlias": "z",
              "outcome": "unknown",
              "returnedAlias": null,
              "issueAlias": null,
              "occurredAt": null,
              "exception": {
                "state": "unknown",
                "typeAlias": null
              },
              "inAppFrames": null,
              "breadcrumbs": null,
              "requestContext": "unknown",
              "userContext": "unknown",
              "eventIndex": null,
              "eventIdentity": "unknown",
              "issueIdentity": "not_applicable",
              "occurredOffsetSeconds": null
            }
          ]
        },
        "summary": {
          "selectedEvents": 6,
          "detailsPresent": 1,
          "detailsAbsent": 1,
          "detailsUnknown": 4,
          "determinateEvents": 2,
          "suppliedDetails": 6,
          "usedDetails": 4,
          "unusedDetails": 2
        },
        "detailGapSharePercent": 50,
        "coverage": {
          "state": "partial",
          "determinateEventFraction": 0.3333333333333333
        }
      }
    }
  },
  {
    "name": "stripe_warning_dispute_association_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_warning_dispute_charge_references",
      "disputes": {
        "state": "complete",
        "records": [
          {
            "alias": "f",
            "chargeRef": {
              "state": "known",
              "alias": "c1"
            },
            "createdAt": null,
            "reasonAlias": "fraud",
            "statusAlias": "open"
          },
          {
            "alias": "d",
            "chargeRef": {
              "state": "unknown"
            },
            "createdAt": 400,
            "reasonAlias": "fraud",
            "statusAlias": null
          },
          {
            "alias": "a",
            "chargeRef": {
              "state": "known",
              "alias": "c1"
            },
            "createdAt": 200,
            "reasonAlias": "fraud",
            "statusAlias": "open"
          },
          {
            "alias": "e",
            "chargeRef": {
              "state": "none"
            },
            "createdAt": 500,
            "reasonAlias": "other",
            "statusAlias": "open"
          },
          {
            "alias": "c",
            "chargeRef": {
              "state": "known",
              "alias": "c3"
            },
            "createdAt": 300,
            "reasonAlias": null,
            "statusAlias": "won"
          },
          {
            "alias": "b",
            "chargeRef": {
              "state": "known",
              "alias": "c2"
            },
            "createdAt": 100,
            "reasonAlias": "other",
            "statusAlias": "lost"
          }
        ]
      },
      "warnings": {
        "state": "complete",
        "records": [
          {
            "alias": "e",
            "chargeRef": {
              "state": "known",
              "alias": "c9"
            },
            "createdAt": 1200,
            "fraudTypeAlias": "other",
            "actionable": false
          },
          {
            "alias": "c",
            "chargeRef": {
              "state": "known",
              "alias": "c1"
            },
            "createdAt": 250,
            "fraudTypeAlias": null,
            "actionable": true
          },
          {
            "alias": "a",
            "chargeRef": {
              "state": "known",
              "alias": "c1"
            },
            "createdAt": 150,
            "fraudTypeAlias": "alpha",
            "actionable": true
          },
          {
            "alias": "f",
            "chargeRef": {
              "state": "none"
            },
            "createdAt": null,
            "fraudTypeAlias": "other",
            "actionable": true
          },
          {
            "alias": "d",
            "chargeRef": {
              "state": "known",
              "alias": "c2"
            },
            "createdAt": 50,
            "fraudTypeAlias": "alpha",
            "actionable": null
          },
          {
            "alias": "b",
            "chargeRef": {
              "state": "known",
              "alias": "c1"
            },
            "createdAt": 200,
            "fraudTypeAlias": "beta",
            "actionable": false
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 25,
        "confidence": 0.8
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 1000,
        "basis": "supplied_warning_dispute_charge_references",
        "disputes": {
          "state": "complete",
          "records": [
            {
              "alias": "a",
              "chargeRef": {
                "state": "known",
                "alias": "c1"
              },
              "createdAt": 200,
              "reasonAlias": "fraud",
              "statusAlias": "open",
              "createdOffsetSeconds": -800,
              "matchingWarningIndexes": [
                0,
                1,
                2
              ],
              "nonmatchingWarningIndexes": [
                3,
                4,
                5
              ],
              "unknownWarningIndexes": [],
              "association": "observed_match",
              "associationReason": "matched_charge_reference"
            },
            {
              "alias": "b",
              "chargeRef": {
                "state": "known",
                "alias": "c2"
              },
              "createdAt": 100,
              "reasonAlias": "other",
              "statusAlias": "lost",
              "createdOffsetSeconds": -900,
              "matchingWarningIndexes": [
                3
              ],
              "nonmatchingWarningIndexes": [
                0,
                1,
                2,
                4,
                5
              ],
              "unknownWarningIndexes": [],
              "association": "observed_match",
              "associationReason": "matched_charge_reference"
            },
            {
              "alias": "c",
              "chargeRef": {
                "state": "known",
                "alias": "c3"
              },
              "createdAt": 300,
              "reasonAlias": null,
              "statusAlias": "won",
              "createdOffsetSeconds": -700,
              "matchingWarningIndexes": [],
              "nonmatchingWarningIndexes": [
                0,
                1,
                2,
                3,
                4,
                5
              ],
              "unknownWarningIndexes": [],
              "association": "no_match_in_complete_selection",
              "associationReason": "complete_no_match"
            },
            {
              "alias": "d",
              "chargeRef": {
                "state": "unknown"
              },
              "createdAt": 400,
              "reasonAlias": "fraud",
              "statusAlias": null,
              "createdOffsetSeconds": -600,
              "matchingWarningIndexes": [],
              "nonmatchingWarningIndexes": [
                5
              ],
              "unknownWarningIndexes": [
                0,
                1,
                2,
                3,
                4
              ],
              "association": "unknown",
              "associationReason": "unknown_charge_reference"
            },
            {
              "alias": "e",
              "chargeRef": {
                "state": "none"
              },
              "createdAt": 500,
              "reasonAlias": "other",
              "statusAlias": "open",
              "createdOffsetSeconds": -500,
              "matchingWarningIndexes": [],
              "nonmatchingWarningIndexes": [
                0,
                1,
                2,
                3,
                4,
                5
              ],
              "unknownWarningIndexes": [],
              "association": "not_applicable",
              "associationReason": "no_charge_reference"
            },
            {
              "alias": "f",
              "chargeRef": {
                "state": "known",
                "alias": "c1"
              },
              "createdAt": null,
              "reasonAlias": "fraud",
              "statusAlias": "open",
              "createdOffsetSeconds": null,
              "matchingWarningIndexes": [
                0,
                1,
                2
              ],
              "nonmatchingWarningIndexes": [
                3,
                4,
                5
              ],
              "unknownWarningIndexes": [],
              "association": "observed_match",
              "associationReason": "matched_charge_reference"
            }
          ]
        },
        "warnings": {
          "state": "complete",
          "records": [
            {
              "alias": "a",
              "chargeRef": {
                "state": "known",
                "alias": "c1"
              },
              "createdAt": 150,
              "fraudTypeAlias": "alpha",
              "actionable": true,
              "createdOffsetSeconds": -850,
              "matchingDisputeIndexes": [
                0,
                5
              ],
              "nonmatchingDisputeIndexes": [
                1,
                2,
                4
              ],
              "unknownDisputeIndexes": [
                3
              ]
            },
            {
              "alias": "b",
              "chargeRef": {
                "state": "known",
                "alias": "c1"
              },
              "createdAt": 200,
              "fraudTypeAlias": "beta",
              "actionable": false,
              "createdOffsetSeconds": -800,
              "matchingDisputeIndexes": [
                0,
                5
              ],
              "nonmatchingDisputeIndexes": [
                1,
                2,
                4
              ],
              "unknownDisputeIndexes": [
                3
              ]
            },
            {
              "alias": "c",
              "chargeRef": {
                "state": "known",
                "alias": "c1"
              },
              "createdAt": 250,
              "fraudTypeAlias": null,
              "actionable": true,
              "createdOffsetSeconds": -750,
              "matchingDisputeIndexes": [
                0,
                5
              ],
              "nonmatchingDisputeIndexes": [
                1,
                2,
                4
              ],
              "unknownDisputeIndexes": [
                3
              ]
            },
            {
              "alias": "d",
              "chargeRef": {
                "state": "known",
                "alias": "c2"
              },
              "createdAt": 50,
              "fraudTypeAlias": "alpha",
              "actionable": null,
              "createdOffsetSeconds": -950,
              "matchingDisputeIndexes": [
                1
              ],
              "nonmatchingDisputeIndexes": [
                0,
                2,
                4,
                5
              ],
              "unknownDisputeIndexes": [
                3
              ]
            },
            {
              "alias": "e",
              "chargeRef": {
                "state": "known",
                "alias": "c9"
              },
              "createdAt": 1200,
              "fraudTypeAlias": "other",
              "actionable": false,
              "createdOffsetSeconds": 200,
              "matchingDisputeIndexes": [],
              "nonmatchingDisputeIndexes": [
                0,
                1,
                2,
                4,
                5
              ],
              "unknownDisputeIndexes": [
                3
              ]
            },
            {
              "alias": "f",
              "chargeRef": {
                "state": "none"
              },
              "createdAt": null,
              "fraudTypeAlias": "other",
              "actionable": true,
              "createdOffsetSeconds": null,
              "matchingDisputeIndexes": [],
              "nonmatchingDisputeIndexes": [
                0,
                1,
                2,
                3,
                4,
                5
              ],
              "unknownDisputeIndexes": []
            }
          ]
        },
        "associations": [
          {
            "disputeIndex": 0,
            "warningIndex": 0,
            "chronology": "before_dispute",
            "warningMinusDisputeSeconds": -50
          },
          {
            "disputeIndex": 0,
            "warningIndex": 1,
            "chronology": "same_time",
            "warningMinusDisputeSeconds": 0
          },
          {
            "disputeIndex": 0,
            "warningIndex": 2,
            "chronology": "after_dispute",
            "warningMinusDisputeSeconds": 50
          },
          {
            "disputeIndex": 1,
            "warningIndex": 3,
            "chronology": "before_dispute",
            "warningMinusDisputeSeconds": -50
          },
          {
            "disputeIndex": 5,
            "warningIndex": 0,
            "chronology": "unknown",
            "warningMinusDisputeSeconds": null
          },
          {
            "disputeIndex": 5,
            "warningIndex": 1,
            "chronology": "unknown",
            "warningMinusDisputeSeconds": null
          },
          {
            "disputeIndex": 5,
            "warningIndex": 2,
            "chronology": "unknown",
            "warningMinusDisputeSeconds": null
          }
        ],
        "summary": {
          "disputes": 6,
          "warnings": 6,
          "linkedDisputes": 3,
          "unlinkedDisputes": 1,
          "unknownDisputes": 1,
          "notApplicableDisputes": 1,
          "eligibleDisputes": 5,
          "comparableDisputes": 4,
          "matchedPairs": 7,
          "nonmatchingPairs": 24,
          "unknownPairs": 5,
          "beforeDisputePairs": 2,
          "sameTimePairs": 1,
          "afterDisputePairs": 1,
          "unknownChronologyPairs": 3
        },
        "noWarningAssociationSharePercent": 25,
        "comparisonCoverage": 0.8,
        "dataQuality": "partial"
      }
    }
  },
  {
    "name": "supabase_function_error_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_nonoverlapping_function_error_observations",
      "window": {
        "startAt": 100,
        "endAt": 900
      },
      "api": {
        "state": "complete",
        "totalRequests": 200,
        "success2xx": 150,
        "client4xx": 10,
        "server5xx": 20
      },
      "statistics": {
        "state": "partial",
        "records": [
          {
            "alias": "f",
            "executions": 30,
            "errors": 30,
            "avgDurationMs": 7,
            "p99DurationMs": 8
          },
          {
            "alias": "b",
            "executions": 50,
            "errors": 0,
            "avgDurationMs": 1200,
            "p99DurationMs": 1500
          },
          {
            "alias": "d",
            "executions": 20,
            "errors": null,
            "avgDurationMs": 10,
            "p99DurationMs": null
          },
          {
            "alias": "a",
            "executions": 100,
            "errors": 10,
            "avgDurationMs": 20,
            "p99DurationMs": 30
          },
          {
            "alias": "e",
            "executions": null,
            "errors": 5,
            "avgDurationMs": null,
            "p99DurationMs": 99
          },
          {
            "alias": "c",
            "executions": 0,
            "errors": 0,
            "avgDurationMs": 0,
            "p99DurationMs": 0
          }
        ]
      },
      "inventory": {
        "state": "complete",
        "records": [
          {
            "alias": "y",
            "reportedStatus": "unknown",
            "version": 4,
            "verifyJwt": false
          },
          {
            "alias": "d",
            "reportedStatus": "other",
            "version": null,
            "verifyJwt": null
          },
          {
            "alias": "a",
            "reportedStatus": "active",
            "version": 1,
            "verifyJwt": true
          },
          {
            "alias": "z",
            "reportedStatus": "active",
            "version": 5,
            "verifyJwt": true
          },
          {
            "alias": "f",
            "reportedStatus": "inactive",
            "version": 3,
            "verifyJwt": true
          },
          {
            "alias": "b",
            "reportedStatus": "throttled",
            "version": 2,
            "verifyJwt": false
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 22.22,
        "confidence": 0.6666666666666666
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 1000,
        "basis": "supplied_nonoverlapping_function_error_observations",
        "window": {
          "startAt": 100,
          "endAt": 900
        },
        "api": {
          "state": "complete",
          "totalRequests": 200,
          "success2xx": 150,
          "client4xx": 10,
          "server5xx": 20,
          "errorCount": 30,
          "errorSharePercent": 15,
          "otherCount": 20
        },
        "statistics": {
          "state": "partial",
          "records": [
            {
              "alias": "a",
              "executions": 100,
              "errors": 10,
              "avgDurationMs": 20,
              "p99DurationMs": 30,
              "countState": "comparable",
              "errorSharePercent": 10,
              "inventoryIndex": 0,
              "inventoryResolution": "matched"
            },
            {
              "alias": "b",
              "executions": 50,
              "errors": 0,
              "avgDurationMs": 1200,
              "p99DurationMs": 1500,
              "countState": "comparable",
              "errorSharePercent": 0,
              "inventoryIndex": 1,
              "inventoryResolution": "matched"
            },
            {
              "alias": "c",
              "executions": 0,
              "errors": 0,
              "avgDurationMs": 0,
              "p99DurationMs": 0,
              "countState": "zero_executions",
              "errorSharePercent": null,
              "inventoryIndex": null,
              "inventoryResolution": "not_supplied"
            },
            {
              "alias": "d",
              "executions": 20,
              "errors": null,
              "avgDurationMs": 10,
              "p99DurationMs": null,
              "countState": "unknown",
              "errorSharePercent": null,
              "inventoryIndex": 2,
              "inventoryResolution": "matched"
            },
            {
              "alias": "e",
              "executions": null,
              "errors": 5,
              "avgDurationMs": null,
              "p99DurationMs": 99,
              "countState": "unknown",
              "errorSharePercent": null,
              "inventoryIndex": null,
              "inventoryResolution": "not_supplied"
            },
            {
              "alias": "f",
              "executions": 30,
              "errors": 30,
              "avgDurationMs": 7,
              "p99DurationMs": 8,
              "countState": "comparable",
              "errorSharePercent": 100,
              "inventoryIndex": 3,
              "inventoryResolution": "matched"
            }
          ]
        },
        "inventory": {
          "state": "complete",
          "records": [
            {
              "alias": "a",
              "reportedStatus": "active",
              "version": 1,
              "verifyJwt": true,
              "statisticsIndex": 0
            },
            {
              "alias": "b",
              "reportedStatus": "throttled",
              "version": 2,
              "verifyJwt": false,
              "statisticsIndex": 1
            },
            {
              "alias": "d",
              "reportedStatus": "other",
              "version": null,
              "verifyJwt": null,
              "statisticsIndex": 3
            },
            {
              "alias": "f",
              "reportedStatus": "inactive",
              "version": 3,
              "verifyJwt": true,
              "statisticsIndex": 5
            },
            {
              "alias": "y",
              "reportedStatus": "unknown",
              "version": 4,
              "verifyJwt": false,
              "statisticsIndex": null
            },
            {
              "alias": "z",
              "reportedStatus": "active",
              "version": 5,
              "verifyJwt": true,
              "statisticsIndex": null
            }
          ]
        },
        "summary": {
          "statistics": 6,
          "knownCountPairs": 4,
          "unknownCountPairs": 2,
          "rateComparableFunctions": 3,
          "zeroExecutionFunctions": 1,
          "knownExecutions": 180,
          "knownErrors": 40,
          "matchedFunctions": 4,
          "unmatchedFunctions": 2,
          "inventoryRows": 6,
          "unusedInventoryRows": 2
        },
        "functionErrorSharePercent": 22.22,
        "countCoverage": 0.6666666666666666,
        "dataQuality": "partial"
      }
    }
  }
];
export const unscoredCases = [
  {
    "name": "sentry_issue_event_detail_snapshot",
    "args": {
      "scopeAlias": "sample",
      "issueAlias": "focus",
      "capturedAt": 1000,
      "basis": "supplied_issue_event_detail_evidence",
      "issue": {
        "state": "complete",
        "outcome": "confirmed_absent",
        "returnedAlias": null,
        "status": "unknown",
        "eventCount": null
      },
      "events": {
        "state": "partial",
        "records": [
          {
            "eventAlias": "f",
            "occurredAt": 1100,
            "platformAlias": "other"
          },
          {
            "eventAlias": "b",
            "occurredAt": 200,
            "platformAlias": "web"
          },
          {
            "eventAlias": "e",
            "occurredAt": null,
            "platformAlias": null
          },
          {
            "eventAlias": "a",
            "occurredAt": 100,
            "platformAlias": "node"
          },
          {
            "eventAlias": "d",
            "occurredAt": 400,
            "platformAlias": "node"
          },
          {
            "eventAlias": "c",
            "occurredAt": 300,
            "platformAlias": "node"
          }
        ]
      },
      "details": {
        "state": "complete",
        "records": [
          {
            "requestedAlias": "z",
            "outcome": "unknown",
            "returnedAlias": null,
            "issueAlias": null,
            "occurredAt": null,
            "exception": {
              "state": "unknown",
              "typeAlias": null
            },
            "inAppFrames": null,
            "breadcrumbs": null,
            "requestContext": "unknown",
            "userContext": "unknown"
          },
          {
            "requestedAlias": "d",
            "outcome": "found",
            "returnedAlias": "d",
            "issueAlias": "other_issue",
            "occurredAt": 450,
            "exception": {
              "state": "unknown",
              "typeAlias": null
            },
            "inAppFrames": null,
            "breadcrumbs": 4,
            "requestContext": "unknown",
            "userContext": "present"
          },
          {
            "requestedAlias": "b",
            "outcome": "unknown",
            "returnedAlias": null,
            "issueAlias": null,
            "occurredAt": null,
            "exception": {
              "state": "unknown",
              "typeAlias": null
            },
            "inAppFrames": null,
            "breadcrumbs": null,
            "requestContext": "unknown",
            "userContext": "unknown"
          },
          {
            "requestedAlias": "y",
            "outcome": "found",
            "returnedAlias": "y",
            "issueAlias": "focus",
            "occurredAt": 800,
            "exception": {
              "state": "present",
              "typeAlias": "TypeY"
            },
            "inAppFrames": 1,
            "breadcrumbs": 1,
            "requestContext": "present",
            "userContext": "present"
          },
          {
            "requestedAlias": "a",
            "outcome": "found",
            "returnedAlias": "wrong_a",
            "issueAlias": "focus",
            "occurredAt": 150,
            "exception": {
              "state": "present",
              "typeAlias": "TypeA"
            },
            "inAppFrames": 2,
            "breadcrumbs": 3,
            "requestContext": "present",
            "userContext": "confirmed_absent"
          },
          {
            "requestedAlias": "c",
            "outcome": "found",
            "returnedAlias": "wrong_c",
            "issueAlias": "focus",
            "occurredAt": 350,
            "exception": {
              "state": "confirmed_absent",
              "typeAlias": null
            },
            "inAppFrames": 0,
            "breadcrumbs": 0,
            "requestContext": "confirmed_absent",
            "userContext": "unknown"
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "issueAlias": "focus",
      "capturedAt": 1000,
      "basis": "supplied_issue_event_detail_evidence",
      "issue": {
        "state": "complete",
        "outcome": "confirmed_absent",
        "returnedAlias": null,
        "status": "unknown",
        "eventCount": null,
        "identity": "confirmed_absent"
      },
      "events": {
        "state": "partial",
        "records": [
          {
            "eventAlias": "a",
            "occurredAt": 100,
            "platformAlias": "node",
            "detailIndex": 0,
            "resolution": "event_identity_mismatch",
            "detailState": "unknown",
            "occurredOffsetSeconds": -900,
            "timestampComparison": "unknown",
            "timestampDeltaSeconds": null
          },
          {
            "eventAlias": "b",
            "occurredAt": 200,
            "platformAlias": "web",
            "detailIndex": 1,
            "resolution": "lookup_unknown",
            "detailState": "unknown",
            "occurredOffsetSeconds": -800,
            "timestampComparison": "unknown",
            "timestampDeltaSeconds": null
          },
          {
            "eventAlias": "c",
            "occurredAt": 300,
            "platformAlias": "node",
            "detailIndex": 2,
            "resolution": "event_identity_mismatch",
            "detailState": "unknown",
            "occurredOffsetSeconds": -700,
            "timestampComparison": "unknown",
            "timestampDeltaSeconds": null
          },
          {
            "eventAlias": "d",
            "occurredAt": 400,
            "platformAlias": "node",
            "detailIndex": 3,
            "resolution": "issue_identity_mismatch",
            "detailState": "unknown",
            "occurredOffsetSeconds": -600,
            "timestampComparison": "unknown",
            "timestampDeltaSeconds": null
          },
          {
            "eventAlias": "e",
            "occurredAt": null,
            "platformAlias": null,
            "detailIndex": null,
            "resolution": "not_supplied",
            "detailState": "unknown",
            "occurredOffsetSeconds": null,
            "timestampComparison": "unknown",
            "timestampDeltaSeconds": null
          },
          {
            "eventAlias": "f",
            "occurredAt": 1100,
            "platformAlias": "other",
            "detailIndex": null,
            "resolution": "not_supplied",
            "detailState": "unknown",
            "occurredOffsetSeconds": 100,
            "timestampComparison": "unknown",
            "timestampDeltaSeconds": null
          }
        ]
      },
      "details": {
        "state": "complete",
        "records": [
          {
            "requestedAlias": "a",
            "outcome": "found",
            "returnedAlias": "wrong_a",
            "issueAlias": "focus",
            "occurredAt": 150,
            "exception": {
              "state": "present",
              "typeAlias": "TypeA"
            },
            "inAppFrames": 2,
            "breadcrumbs": 3,
            "requestContext": "present",
            "userContext": "confirmed_absent",
            "eventIndex": 0,
            "eventIdentity": "mismatch",
            "issueIdentity": "matched",
            "occurredOffsetSeconds": -850
          },
          {
            "requestedAlias": "b",
            "outcome": "unknown",
            "returnedAlias": null,
            "issueAlias": null,
            "occurredAt": null,
            "exception": {
              "state": "unknown",
              "typeAlias": null
            },
            "inAppFrames": null,
            "breadcrumbs": null,
            "requestContext": "unknown",
            "userContext": "unknown",
            "eventIndex": 1,
            "eventIdentity": "unknown",
            "issueIdentity": "not_applicable",
            "occurredOffsetSeconds": null
          },
          {
            "requestedAlias": "c",
            "outcome": "found",
            "returnedAlias": "wrong_c",
            "issueAlias": "focus",
            "occurredAt": 350,
            "exception": {
              "state": "confirmed_absent",
              "typeAlias": null
            },
            "inAppFrames": 0,
            "breadcrumbs": 0,
            "requestContext": "confirmed_absent",
            "userContext": "unknown",
            "eventIndex": 2,
            "eventIdentity": "mismatch",
            "issueIdentity": "matched",
            "occurredOffsetSeconds": -650
          },
          {
            "requestedAlias": "d",
            "outcome": "found",
            "returnedAlias": "d",
            "issueAlias": "other_issue",
            "occurredAt": 450,
            "exception": {
              "state": "unknown",
              "typeAlias": null
            },
            "inAppFrames": null,
            "breadcrumbs": 4,
            "requestContext": "unknown",
            "userContext": "present",
            "eventIndex": 3,
            "eventIdentity": "matched",
            "issueIdentity": "mismatch",
            "occurredOffsetSeconds": -550
          },
          {
            "requestedAlias": "y",
            "outcome": "found",
            "returnedAlias": "y",
            "issueAlias": "focus",
            "occurredAt": 800,
            "exception": {
              "state": "present",
              "typeAlias": "TypeY"
            },
            "inAppFrames": 1,
            "breadcrumbs": 1,
            "requestContext": "present",
            "userContext": "present",
            "eventIndex": null,
            "eventIdentity": "matched",
            "issueIdentity": "matched",
            "occurredOffsetSeconds": -200
          },
          {
            "requestedAlias": "z",
            "outcome": "unknown",
            "returnedAlias": null,
            "issueAlias": null,
            "occurredAt": null,
            "exception": {
              "state": "unknown",
              "typeAlias": null
            },
            "inAppFrames": null,
            "breadcrumbs": null,
            "requestContext": "unknown",
            "userContext": "unknown",
            "eventIndex": null,
            "eventIdentity": "unknown",
            "issueIdentity": "not_applicable",
            "occurredOffsetSeconds": null
          }
        ]
      },
      "summary": {
        "selectedEvents": 6,
        "detailsPresent": 0,
        "detailsAbsent": 0,
        "detailsUnknown": 6,
        "determinateEvents": 0,
        "suppliedDetails": 6,
        "usedDetails": 4,
        "unusedDetails": 2
      },
      "detailGapSharePercent": null,
      "coverage": {
        "state": "partial",
        "determinateEventFraction": 0
      }
    }
  },
  {
    "name": "stripe_warning_dispute_association_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_warning_dispute_charge_references",
      "disputes": {
        "state": "complete",
        "records": [
          {
            "alias": "f",
            "chargeRef": {
              "state": "known",
              "alias": "c4"
            },
            "createdAt": null,
            "reasonAlias": "fraud",
            "statusAlias": "open"
          },
          {
            "alias": "d",
            "chargeRef": {
              "state": "unknown"
            },
            "createdAt": 400,
            "reasonAlias": "fraud",
            "statusAlias": null
          },
          {
            "alias": "a",
            "chargeRef": {
              "state": "known",
              "alias": "c4"
            },
            "createdAt": 200,
            "reasonAlias": "fraud",
            "statusAlias": "open"
          },
          {
            "alias": "e",
            "chargeRef": {
              "state": "none"
            },
            "createdAt": 500,
            "reasonAlias": "other",
            "statusAlias": "open"
          },
          {
            "alias": "c",
            "chargeRef": {
              "state": "known",
              "alias": "c3"
            },
            "createdAt": 300,
            "reasonAlias": null,
            "statusAlias": "won"
          },
          {
            "alias": "b",
            "chargeRef": {
              "state": "known",
              "alias": "c5"
            },
            "createdAt": 100,
            "reasonAlias": "other",
            "statusAlias": "lost"
          }
        ]
      },
      "warnings": {
        "state": "partial",
        "records": [
          {
            "alias": "e",
            "chargeRef": {
              "state": "known",
              "alias": "c9"
            },
            "createdAt": 1200,
            "fraudTypeAlias": "other",
            "actionable": false
          },
          {
            "alias": "c",
            "chargeRef": {
              "state": "known",
              "alias": "c1"
            },
            "createdAt": 250,
            "fraudTypeAlias": null,
            "actionable": true
          },
          {
            "alias": "a",
            "chargeRef": {
              "state": "known",
              "alias": "c1"
            },
            "createdAt": 150,
            "fraudTypeAlias": "alpha",
            "actionable": true
          },
          {
            "alias": "f",
            "chargeRef": {
              "state": "none"
            },
            "createdAt": null,
            "fraudTypeAlias": "other",
            "actionable": true
          },
          {
            "alias": "d",
            "chargeRef": {
              "state": "known",
              "alias": "c2"
            },
            "createdAt": 50,
            "fraudTypeAlias": "alpha",
            "actionable": null
          },
          {
            "alias": "b",
            "chargeRef": {
              "state": "known",
              "alias": "c1"
            },
            "createdAt": 200,
            "fraudTypeAlias": "beta",
            "actionable": false
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_warning_dispute_charge_references",
      "disputes": {
        "state": "complete",
        "records": [
          {
            "alias": "a",
            "chargeRef": {
              "state": "known",
              "alias": "c4"
            },
            "createdAt": 200,
            "reasonAlias": "fraud",
            "statusAlias": "open",
            "createdOffsetSeconds": -800,
            "matchingWarningIndexes": [],
            "nonmatchingWarningIndexes": [
              0,
              1,
              2,
              3,
              4,
              5
            ],
            "unknownWarningIndexes": [],
            "association": "unknown",
            "associationReason": "warnings_incomplete"
          },
          {
            "alias": "b",
            "chargeRef": {
              "state": "known",
              "alias": "c5"
            },
            "createdAt": 100,
            "reasonAlias": "other",
            "statusAlias": "lost",
            "createdOffsetSeconds": -900,
            "matchingWarningIndexes": [],
            "nonmatchingWarningIndexes": [
              0,
              1,
              2,
              3,
              4,
              5
            ],
            "unknownWarningIndexes": [],
            "association": "unknown",
            "associationReason": "warnings_incomplete"
          },
          {
            "alias": "c",
            "chargeRef": {
              "state": "known",
              "alias": "c3"
            },
            "createdAt": 300,
            "reasonAlias": null,
            "statusAlias": "won",
            "createdOffsetSeconds": -700,
            "matchingWarningIndexes": [],
            "nonmatchingWarningIndexes": [
              0,
              1,
              2,
              3,
              4,
              5
            ],
            "unknownWarningIndexes": [],
            "association": "unknown",
            "associationReason": "warnings_incomplete"
          },
          {
            "alias": "d",
            "chargeRef": {
              "state": "unknown"
            },
            "createdAt": 400,
            "reasonAlias": "fraud",
            "statusAlias": null,
            "createdOffsetSeconds": -600,
            "matchingWarningIndexes": [],
            "nonmatchingWarningIndexes": [
              5
            ],
            "unknownWarningIndexes": [
              0,
              1,
              2,
              3,
              4
            ],
            "association": "unknown",
            "associationReason": "unknown_charge_reference"
          },
          {
            "alias": "e",
            "chargeRef": {
              "state": "none"
            },
            "createdAt": 500,
            "reasonAlias": "other",
            "statusAlias": "open",
            "createdOffsetSeconds": -500,
            "matchingWarningIndexes": [],
            "nonmatchingWarningIndexes": [
              0,
              1,
              2,
              3,
              4,
              5
            ],
            "unknownWarningIndexes": [],
            "association": "not_applicable",
            "associationReason": "no_charge_reference"
          },
          {
            "alias": "f",
            "chargeRef": {
              "state": "known",
              "alias": "c4"
            },
            "createdAt": null,
            "reasonAlias": "fraud",
            "statusAlias": "open",
            "createdOffsetSeconds": null,
            "matchingWarningIndexes": [],
            "nonmatchingWarningIndexes": [
              0,
              1,
              2,
              3,
              4,
              5
            ],
            "unknownWarningIndexes": [],
            "association": "unknown",
            "associationReason": "warnings_incomplete"
          }
        ]
      },
      "warnings": {
        "state": "partial",
        "records": [
          {
            "alias": "a",
            "chargeRef": {
              "state": "known",
              "alias": "c1"
            },
            "createdAt": 150,
            "fraudTypeAlias": "alpha",
            "actionable": true,
            "createdOffsetSeconds": -850,
            "matchingDisputeIndexes": [],
            "nonmatchingDisputeIndexes": [
              0,
              1,
              2,
              4,
              5
            ],
            "unknownDisputeIndexes": [
              3
            ]
          },
          {
            "alias": "b",
            "chargeRef": {
              "state": "known",
              "alias": "c1"
            },
            "createdAt": 200,
            "fraudTypeAlias": "beta",
            "actionable": false,
            "createdOffsetSeconds": -800,
            "matchingDisputeIndexes": [],
            "nonmatchingDisputeIndexes": [
              0,
              1,
              2,
              4,
              5
            ],
            "unknownDisputeIndexes": [
              3
            ]
          },
          {
            "alias": "c",
            "chargeRef": {
              "state": "known",
              "alias": "c1"
            },
            "createdAt": 250,
            "fraudTypeAlias": null,
            "actionable": true,
            "createdOffsetSeconds": -750,
            "matchingDisputeIndexes": [],
            "nonmatchingDisputeIndexes": [
              0,
              1,
              2,
              4,
              5
            ],
            "unknownDisputeIndexes": [
              3
            ]
          },
          {
            "alias": "d",
            "chargeRef": {
              "state": "known",
              "alias": "c2"
            },
            "createdAt": 50,
            "fraudTypeAlias": "alpha",
            "actionable": null,
            "createdOffsetSeconds": -950,
            "matchingDisputeIndexes": [],
            "nonmatchingDisputeIndexes": [
              0,
              1,
              2,
              4,
              5
            ],
            "unknownDisputeIndexes": [
              3
            ]
          },
          {
            "alias": "e",
            "chargeRef": {
              "state": "known",
              "alias": "c9"
            },
            "createdAt": 1200,
            "fraudTypeAlias": "other",
            "actionable": false,
            "createdOffsetSeconds": 200,
            "matchingDisputeIndexes": [],
            "nonmatchingDisputeIndexes": [
              0,
              1,
              2,
              4,
              5
            ],
            "unknownDisputeIndexes": [
              3
            ]
          },
          {
            "alias": "f",
            "chargeRef": {
              "state": "none"
            },
            "createdAt": null,
            "fraudTypeAlias": "other",
            "actionable": true,
            "createdOffsetSeconds": null,
            "matchingDisputeIndexes": [],
            "nonmatchingDisputeIndexes": [
              0,
              1,
              2,
              3,
              4,
              5
            ],
            "unknownDisputeIndexes": []
          }
        ]
      },
      "associations": [],
      "summary": {
        "disputes": 6,
        "warnings": 6,
        "linkedDisputes": 0,
        "unlinkedDisputes": 0,
        "unknownDisputes": 5,
        "notApplicableDisputes": 1,
        "eligibleDisputes": 5,
        "comparableDisputes": 0,
        "matchedPairs": 0,
        "nonmatchingPairs": 31,
        "unknownPairs": 5,
        "beforeDisputePairs": 0,
        "sameTimePairs": 0,
        "afterDisputePairs": 0,
        "unknownChronologyPairs": 0
      },
      "noWarningAssociationSharePercent": null,
      "comparisonCoverage": 0,
      "dataQuality": "partial"
    }
  },
  {
    "name": "supabase_function_error_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_nonoverlapping_function_error_observations",
      "window": {
        "startAt": 100,
        "endAt": 900
      },
      "api": {
        "state": "complete",
        "totalRequests": 200,
        "success2xx": 150,
        "client4xx": 10,
        "server5xx": 20
      },
      "statistics": {
        "state": "partial",
        "records": [
          {
            "alias": "f",
            "executions": 0,
            "errors": 0,
            "avgDurationMs": 7,
            "p99DurationMs": 8
          },
          {
            "alias": "b",
            "executions": 0,
            "errors": 0,
            "avgDurationMs": 1200,
            "p99DurationMs": 1500
          },
          {
            "alias": "d",
            "executions": 20,
            "errors": null,
            "avgDurationMs": 10,
            "p99DurationMs": null
          },
          {
            "alias": "a",
            "executions": 0,
            "errors": 0,
            "avgDurationMs": 20,
            "p99DurationMs": 30
          },
          {
            "alias": "e",
            "executions": null,
            "errors": 5,
            "avgDurationMs": null,
            "p99DurationMs": 99
          },
          {
            "alias": "c",
            "executions": 0,
            "errors": 0,
            "avgDurationMs": 0,
            "p99DurationMs": 0
          }
        ]
      },
      "inventory": {
        "state": "complete",
        "records": [
          {
            "alias": "y",
            "reportedStatus": "unknown",
            "version": 4,
            "verifyJwt": false
          },
          {
            "alias": "d",
            "reportedStatus": "other",
            "version": null,
            "verifyJwt": null
          },
          {
            "alias": "a",
            "reportedStatus": "active",
            "version": 1,
            "verifyJwt": true
          },
          {
            "alias": "z",
            "reportedStatus": "active",
            "version": 5,
            "verifyJwt": true
          },
          {
            "alias": "f",
            "reportedStatus": "inactive",
            "version": 3,
            "verifyJwt": true
          },
          {
            "alias": "b",
            "reportedStatus": "throttled",
            "version": 2,
            "verifyJwt": false
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_nonoverlapping_function_error_observations",
      "window": {
        "startAt": 100,
        "endAt": 900
      },
      "api": {
        "state": "complete",
        "totalRequests": 200,
        "success2xx": 150,
        "client4xx": 10,
        "server5xx": 20,
        "errorCount": 30,
        "errorSharePercent": 15,
        "otherCount": 20
      },
      "statistics": {
        "state": "partial",
        "records": [
          {
            "alias": "a",
            "executions": 0,
            "errors": 0,
            "avgDurationMs": 20,
            "p99DurationMs": 30,
            "countState": "zero_executions",
            "errorSharePercent": null,
            "inventoryIndex": 0,
            "inventoryResolution": "matched"
          },
          {
            "alias": "b",
            "executions": 0,
            "errors": 0,
            "avgDurationMs": 1200,
            "p99DurationMs": 1500,
            "countState": "zero_executions",
            "errorSharePercent": null,
            "inventoryIndex": 1,
            "inventoryResolution": "matched"
          },
          {
            "alias": "c",
            "executions": 0,
            "errors": 0,
            "avgDurationMs": 0,
            "p99DurationMs": 0,
            "countState": "zero_executions",
            "errorSharePercent": null,
            "inventoryIndex": null,
            "inventoryResolution": "not_supplied"
          },
          {
            "alias": "d",
            "executions": 20,
            "errors": null,
            "avgDurationMs": 10,
            "p99DurationMs": null,
            "countState": "unknown",
            "errorSharePercent": null,
            "inventoryIndex": 2,
            "inventoryResolution": "matched"
          },
          {
            "alias": "e",
            "executions": null,
            "errors": 5,
            "avgDurationMs": null,
            "p99DurationMs": 99,
            "countState": "unknown",
            "errorSharePercent": null,
            "inventoryIndex": null,
            "inventoryResolution": "not_supplied"
          },
          {
            "alias": "f",
            "executions": 0,
            "errors": 0,
            "avgDurationMs": 7,
            "p99DurationMs": 8,
            "countState": "zero_executions",
            "errorSharePercent": null,
            "inventoryIndex": 3,
            "inventoryResolution": "matched"
          }
        ]
      },
      "inventory": {
        "state": "complete",
        "records": [
          {
            "alias": "a",
            "reportedStatus": "active",
            "version": 1,
            "verifyJwt": true,
            "statisticsIndex": 0
          },
          {
            "alias": "b",
            "reportedStatus": "throttled",
            "version": 2,
            "verifyJwt": false,
            "statisticsIndex": 1
          },
          {
            "alias": "d",
            "reportedStatus": "other",
            "version": null,
            "verifyJwt": null,
            "statisticsIndex": 3
          },
          {
            "alias": "f",
            "reportedStatus": "inactive",
            "version": 3,
            "verifyJwt": true,
            "statisticsIndex": 5
          },
          {
            "alias": "y",
            "reportedStatus": "unknown",
            "version": 4,
            "verifyJwt": false,
            "statisticsIndex": null
          },
          {
            "alias": "z",
            "reportedStatus": "active",
            "version": 5,
            "verifyJwt": true,
            "statisticsIndex": null
          }
        ]
      },
      "summary": {
        "statistics": 6,
        "knownCountPairs": 4,
        "unknownCountPairs": 2,
        "rateComparableFunctions": 0,
        "zeroExecutionFunctions": 4,
        "knownExecutions": 0,
        "knownErrors": 0,
        "matchedFunctions": 4,
        "unmatchedFunctions": 2,
        "inventoryRows": 6,
        "unusedInventoryRows": 2
      },
      "functionErrorSharePercent": null,
      "countCoverage": 0.6666666666666666,
      "dataQuality": "partial"
    }
  }
];
export const legacyNames = [
  "sentry_issue_triage_and_forensics",
  "stripe_fraud_coverage_gap_analysis",
  "supabase_incident_triage"
];
