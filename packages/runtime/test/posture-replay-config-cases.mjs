// Hand-computed synthetic observations and expected results, shared by the
// candidate transport tests and final production installation matrix.
// Expected findings are literals; no analyzer is imported to construct them.
export const scoredCases = [
  {
    "name": "cf_device_posture_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "ruleAlias": "focus",
      "basis": "supplied_device_posture_observations",
      "selectionState": "complete",
      "postureState": "complete",
      "fleetState": "complete",
      "ruleState": "complete",
      "integrationReference": {
        "state": "known",
        "alias": "integration_used"
      },
      "integrationsState": "complete",
      "selectedDevices": [
        "c",
        "b",
        "a"
      ],
      "posture": [
        {
          "deviceAlias": "z",
          "ruleAlias": "focus",
          "passed": false
        },
        {
          "deviceAlias": "c",
          "ruleAlias": "other",
          "passed": false
        },
        {
          "deviceAlias": "b",
          "ruleAlias": "focus",
          "passed": false
        },
        {
          "deviceAlias": "a",
          "ruleAlias": "focus",
          "passed": true
        }
      ],
      "fleet": [
        {
          "deviceAlias": "z",
          "connection": "connected",
          "observedAt": 900
        },
        {
          "deviceAlias": "b",
          "connection": "disconnected",
          "observedAt": 950
        },
        {
          "deviceAlias": "a",
          "connection": "connected",
          "observedAt": 900
        }
      ],
      "integrations": [
        {
          "alias": "integration_used",
          "configPresent": false
        },
        {
          "alias": "integration_unused",
          "configPresent": true
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 0.6666666666666666
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 1000,
        "ruleAlias": "focus",
        "basis": "supplied_device_posture_observations",
        "selectionState": "complete",
        "postureState": "complete",
        "fleetState": "complete",
        "ruleState": "complete",
        "integrationReference": {
          "state": "known",
          "alias": "integration_used"
        },
        "integrationsState": "complete",
        "devices": [
          {
            "alias": "a",
            "postureIndex": 0,
            "posture": "reported_pass",
            "postureReason": "reported_result",
            "fleetIndex": 0,
            "fleet": "connected",
            "fleetReason": "reported_status"
          },
          {
            "alias": "b",
            "postureIndex": 1,
            "posture": "reported_fail",
            "postureReason": "reported_result",
            "fleetIndex": 1,
            "fleet": "disconnected",
            "fleetReason": "reported_status"
          },
          {
            "alias": "c",
            "postureIndex": null,
            "posture": "unknown",
            "postureReason": "observation_not_supplied",
            "fleetIndex": null,
            "fleet": "unknown",
            "fleetReason": "observation_not_supplied"
          }
        ],
        "posture": [
          {
            "deviceAlias": "a",
            "ruleAlias": "focus",
            "passed": true,
            "deviceIndex": 0
          },
          {
            "deviceAlias": "b",
            "ruleAlias": "focus",
            "passed": false,
            "deviceIndex": 1
          },
          {
            "deviceAlias": "c",
            "ruleAlias": "other",
            "passed": false,
            "deviceIndex": null
          },
          {
            "deviceAlias": "z",
            "ruleAlias": "focus",
            "passed": false,
            "deviceIndex": null
          }
        ],
        "fleet": [
          {
            "deviceAlias": "a",
            "connection": "connected",
            "observedAt": 900,
            "deviceIndex": 0
          },
          {
            "deviceAlias": "b",
            "connection": "disconnected",
            "observedAt": 950,
            "deviceIndex": 1
          },
          {
            "deviceAlias": "z",
            "connection": "connected",
            "observedAt": 900,
            "deviceIndex": null
          }
        ],
        "integrations": [
          {
            "alias": "integration_unused",
            "configPresent": true,
            "referenced": false
          },
          {
            "alias": "integration_used",
            "configPresent": false,
            "referenced": true
          }
        ],
        "integration": {
          "integrationIndex": 1,
          "classification": "referenced_observation"
        },
        "counts": {
          "selectedDevices": 3,
          "reportedPassDevices": 1,
          "reportedFailDevices": 1,
          "unknownPostureDevices": 1,
          "comparableDevices": 2,
          "connectedDevices": 1,
          "disconnectedDevices": 1,
          "otherFleetDevices": 0,
          "unknownFleetDevices": 1,
          "postureObservations": 4,
          "usedPostureObservations": 2,
          "unusedPostureObservations": 2,
          "fleetObservations": 3,
          "usedFleetObservations": 2,
          "unusedFleetObservations": 1,
          "integrationObservations": 2,
          "usedIntegrationObservations": 1,
          "unusedIntegrationObservations": 1
        },
        "postureByFleet": {
          "reported_pass": {
            "connected": 1,
            "disconnected": 0,
            "other": 0,
            "unknown": 0
          },
          "reported_fail": {
            "connected": 0,
            "disconnected": 1,
            "other": 0,
            "unknown": 0
          },
          "unknown": {
            "connected": 0,
            "disconnected": 0,
            "other": 0,
            "unknown": 1
          }
        },
        "coverage": {
          "state": "partial",
          "postureResolutionFraction": 0.6666666666666666
        },
        "reportedFailureSharePercent": 50
      }
    }
  },
  {
    "name": "sentry_replay_issue_association_snapshot",
    "args": {
      "scopeAlias": "sample",
      "replayAlias": "replay",
      "capturedAt": 1000,
      "basis": "supplied_replay_error_issue_associations",
      "references": {
        "state": "complete",
        "errorAliases": [
          "d",
          "b",
          "a",
          "c"
        ]
      },
      "associations": {
        "state": "complete",
        "records": [
          {
            "errorAlias": "z_unused",
            "outcome": "linked",
            "issueAlias": "unused_issue"
          },
          {
            "errorAlias": "c",
            "outcome": "confirmed_unlinked",
            "issueAlias": null
          },
          {
            "errorAlias": "b",
            "outcome": "linked",
            "issueAlias": "issue_missing"
          },
          {
            "errorAlias": "a",
            "outcome": "linked",
            "issueAlias": "issue_one"
          }
        ]
      },
      "issues": {
        "state": "complete",
        "records": [
          {
            "issueAlias": "unused_issue",
            "presence": "present",
            "status": "resolved"
          },
          {
            "issueAlias": "issue_one",
            "presence": "present",
            "status": "unresolved"
          },
          {
            "issueAlias": "issue_missing",
            "presence": "confirmed_absent",
            "status": "unknown"
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 66.67,
        "confidence": 0.75
      },
      "findings": {
        "scopeAlias": "sample",
        "replayAlias": "replay",
        "capturedAt": 1000,
        "basis": "supplied_replay_error_issue_associations",
        "references": {
          "state": "complete",
          "records": [
            {
              "errorAlias": "a",
              "associationIndex": 0,
              "issueIndex": 1,
              "classification": "linked_issue_present",
              "reason": "issue_present"
            },
            {
              "errorAlias": "b",
              "associationIndex": 1,
              "issueIndex": 0,
              "classification": "linked_issue_absent",
              "reason": "issue_confirmed_absent"
            },
            {
              "errorAlias": "c",
              "associationIndex": 2,
              "issueIndex": null,
              "classification": "confirmed_unlinked",
              "reason": "association_confirmed_unlinked"
            },
            {
              "errorAlias": "d",
              "associationIndex": null,
              "issueIndex": null,
              "classification": "unresolved",
              "reason": "association_not_supplied"
            }
          ]
        },
        "associations": {
          "state": "complete",
          "records": [
            {
              "errorAlias": "a",
              "outcome": "linked",
              "issueAlias": "issue_one",
              "referenceIndex": 0
            },
            {
              "errorAlias": "b",
              "outcome": "linked",
              "issueAlias": "issue_missing",
              "referenceIndex": 1
            },
            {
              "errorAlias": "c",
              "outcome": "confirmed_unlinked",
              "issueAlias": null,
              "referenceIndex": 2
            },
            {
              "errorAlias": "z_unused",
              "outcome": "linked",
              "issueAlias": "unused_issue",
              "referenceIndex": null
            }
          ]
        },
        "issues": {
          "state": "complete",
          "records": [
            {
              "issueAlias": "issue_missing",
              "presence": "confirmed_absent",
              "status": "unknown",
              "referenceIndexes": [
                1
              ]
            },
            {
              "issueAlias": "issue_one",
              "presence": "present",
              "status": "unresolved",
              "referenceIndexes": [
                0
              ]
            },
            {
              "issueAlias": "unused_issue",
              "presence": "present",
              "status": "resolved",
              "referenceIndexes": []
            }
          ]
        },
        "counts": {
          "selectedReferences": 4,
          "linkedIssuePresent": 1,
          "linkedIssueAbsent": 1,
          "confirmedUnlinked": 1,
          "unresolvedReferences": 1,
          "determinateReferences": 3,
          "evidenceGaps": 2,
          "suppliedAssociations": 4,
          "usedAssociations": 3,
          "unusedAssociations": 1,
          "suppliedIssueObservations": 3,
          "usedIssueObservations": 2,
          "unusedIssueObservations": 1
        },
        "coverage": {
          "state": "partial",
          "determinateReferenceFraction": 0.75
        },
        "evidenceGapSharePercent": 66.67
      }
    }
  },
  {
    "name": "vercel_edge_config_fingerprint_snapshot",
    "args": {
      "scopeAlias": "sample",
      "comparisonAlias": "config_reference",
      "capturedAt": 1000,
      "basis": "supplied_comparable_edge_config_metadata",
      "selectionState": "partial",
      "reference": {
        "alias": "reference",
        "state": "complete",
        "digestAlias": "fingerprint_a",
        "itemCount": 10,
        "updatedAt": 900
      },
      "observations": [
        {
          "alias": "c_unknown",
          "state": "complete",
          "digestAlias": null,
          "itemCount": 0,
          "updatedAt": 1100
        },
        {
          "alias": "b_different",
          "state": "partial",
          "digestAlias": "fingerprint_b",
          "itemCount": null,
          "updatedAt": 800
        },
        {
          "alias": "a_same",
          "state": "complete",
          "digestAlias": "fingerprint_a",
          "itemCount": 12,
          "updatedAt": null
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 0.6666666666666666
      },
      "findings": {
        "scopeAlias": "sample",
        "comparisonAlias": "config_reference",
        "capturedAt": 1000,
        "basis": "supplied_comparable_edge_config_metadata",
        "selectionState": "partial",
        "reference": {
          "alias": "reference",
          "state": "complete",
          "digestAlias": "fingerprint_a",
          "itemCount": 10,
          "updatedAt": 900,
          "captureOffsetSeconds": -100
        },
        "observations": [
          {
            "alias": "a_same",
            "state": "complete",
            "digestAlias": "fingerprint_a",
            "itemCount": 12,
            "updatedAt": null,
            "digestComparison": "same",
            "digestReason": "matching_digest_aliases",
            "itemCountDelta": 2,
            "updateOffsetSeconds": null,
            "captureOffsetSeconds": null
          },
          {
            "alias": "b_different",
            "state": "partial",
            "digestAlias": "fingerprint_b",
            "itemCount": null,
            "updatedAt": 800,
            "digestComparison": "different",
            "digestReason": "different_digest_aliases",
            "itemCountDelta": null,
            "updateOffsetSeconds": -100,
            "captureOffsetSeconds": -200
          },
          {
            "alias": "c_unknown",
            "state": "complete",
            "digestAlias": null,
            "itemCount": 0,
            "updatedAt": 1100,
            "digestComparison": "unknown",
            "digestReason": "unknown_observation_digest",
            "itemCountDelta": -10,
            "updateOffsetSeconds": 200,
            "captureOffsetSeconds": 100
          }
        ],
        "counts": {
          "selectedObservations": 3,
          "comparableDigests": 2,
          "matchingDigests": 1,
          "differingDigests": 1,
          "unknownDigestComparisons": 1,
          "comparableItemCounts": 2,
          "comparableUpdateTimes": 2
        },
        "coverage": {
          "state": "partial",
          "digestComparisonFraction": 0.6666666666666666
        },
        "digestDifferenceSharePercent": 50
      }
    }
  }
];

export const unscoredCases = [
  {
    "name": "cf_device_posture_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "ruleAlias": "focus",
      "basis": "supplied_device_posture_observations",
      "selectionState": "complete",
      "postureState": "partial",
      "fleetState": "complete",
      "ruleState": "complete",
      "integrationReference": {
        "state": "known",
        "alias": "integration_used"
      },
      "integrationsState": "complete",
      "selectedDevices": [
        "c",
        "b",
        "a"
      ],
      "posture": [
        {
          "deviceAlias": "z",
          "ruleAlias": "focus",
          "passed": true
        },
        {
          "deviceAlias": "c",
          "ruleAlias": "other",
          "passed": false
        },
        {
          "deviceAlias": "a",
          "ruleAlias": "focus",
          "passed": null
        }
      ],
      "fleet": [
        {
          "deviceAlias": "z",
          "connection": "connected",
          "observedAt": 900
        },
        {
          "deviceAlias": "b",
          "connection": "disconnected",
          "observedAt": 950
        },
        {
          "deviceAlias": "a",
          "connection": "connected",
          "observedAt": 900
        }
      ],
      "integrations": [
        {
          "alias": "integration_used",
          "configPresent": false
        },
        {
          "alias": "integration_unused",
          "configPresent": true
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "ruleAlias": "focus",
      "basis": "supplied_device_posture_observations",
      "selectionState": "complete",
      "postureState": "partial",
      "fleetState": "complete",
      "ruleState": "complete",
      "integrationReference": {
        "state": "known",
        "alias": "integration_used"
      },
      "integrationsState": "complete",
      "devices": [
        {
          "alias": "a",
          "postureIndex": 0,
          "posture": "unknown",
          "postureReason": "result_unknown",
          "fleetIndex": 0,
          "fleet": "connected",
          "fleetReason": "reported_status"
        },
        {
          "alias": "b",
          "postureIndex": null,
          "posture": "unknown",
          "postureReason": "observation_not_supplied",
          "fleetIndex": 1,
          "fleet": "disconnected",
          "fleetReason": "reported_status"
        },
        {
          "alias": "c",
          "postureIndex": null,
          "posture": "unknown",
          "postureReason": "observation_not_supplied",
          "fleetIndex": null,
          "fleet": "unknown",
          "fleetReason": "observation_not_supplied"
        }
      ],
      "posture": [
        {
          "deviceAlias": "a",
          "ruleAlias": "focus",
          "passed": null,
          "deviceIndex": 0
        },
        {
          "deviceAlias": "c",
          "ruleAlias": "other",
          "passed": false,
          "deviceIndex": null
        },
        {
          "deviceAlias": "z",
          "ruleAlias": "focus",
          "passed": true,
          "deviceIndex": null
        }
      ],
      "fleet": [
        {
          "deviceAlias": "a",
          "connection": "connected",
          "observedAt": 900,
          "deviceIndex": 0
        },
        {
          "deviceAlias": "b",
          "connection": "disconnected",
          "observedAt": 950,
          "deviceIndex": 1
        },
        {
          "deviceAlias": "z",
          "connection": "connected",
          "observedAt": 900,
          "deviceIndex": null
        }
      ],
      "integrations": [
        {
          "alias": "integration_unused",
          "configPresent": true,
          "referenced": false
        },
        {
          "alias": "integration_used",
          "configPresent": false,
          "referenced": true
        }
      ],
      "integration": {
        "integrationIndex": 1,
        "classification": "referenced_observation"
      },
      "counts": {
        "selectedDevices": 3,
        "reportedPassDevices": 0,
        "reportedFailDevices": 0,
        "unknownPostureDevices": 3,
        "comparableDevices": 0,
        "connectedDevices": 1,
        "disconnectedDevices": 1,
        "otherFleetDevices": 0,
        "unknownFleetDevices": 1,
        "postureObservations": 3,
        "usedPostureObservations": 1,
        "unusedPostureObservations": 2,
        "fleetObservations": 3,
        "usedFleetObservations": 2,
        "unusedFleetObservations": 1,
        "integrationObservations": 2,
        "usedIntegrationObservations": 1,
        "unusedIntegrationObservations": 1
      },
      "postureByFleet": {
        "reported_pass": {
          "connected": 0,
          "disconnected": 0,
          "other": 0,
          "unknown": 0
        },
        "reported_fail": {
          "connected": 0,
          "disconnected": 0,
          "other": 0,
          "unknown": 0
        },
        "unknown": {
          "connected": 1,
          "disconnected": 1,
          "other": 0,
          "unknown": 1
        }
      },
      "coverage": {
        "state": "partial",
        "postureResolutionFraction": 0
      },
      "reportedFailureSharePercent": null
    }
  },
  {
    "name": "sentry_replay_issue_association_snapshot",
    "args": {
      "scopeAlias": "sample",
      "replayAlias": "replay",
      "capturedAt": 1000,
      "basis": "supplied_replay_error_issue_associations",
      "references": {
        "state": "complete",
        "errorAliases": [
          "d"
        ]
      },
      "associations": {
        "state": "complete",
        "records": [
          {
            "errorAlias": "z_unused",
            "outcome": "linked",
            "issueAlias": "unused_issue"
          },
          {
            "errorAlias": "c",
            "outcome": "confirmed_unlinked",
            "issueAlias": null
          },
          {
            "errorAlias": "b",
            "outcome": "linked",
            "issueAlias": "issue_missing"
          },
          {
            "errorAlias": "a",
            "outcome": "linked",
            "issueAlias": "issue_one"
          }
        ]
      },
      "issues": {
        "state": "complete",
        "records": [
          {
            "issueAlias": "unused_issue",
            "presence": "present",
            "status": "resolved"
          },
          {
            "issueAlias": "issue_one",
            "presence": "present",
            "status": "unresolved"
          },
          {
            "issueAlias": "issue_missing",
            "presence": "confirmed_absent",
            "status": "unknown"
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "replayAlias": "replay",
      "capturedAt": 1000,
      "basis": "supplied_replay_error_issue_associations",
      "references": {
        "state": "complete",
        "records": [
          {
            "errorAlias": "d",
            "associationIndex": null,
            "issueIndex": null,
            "classification": "unresolved",
            "reason": "association_not_supplied"
          }
        ]
      },
      "associations": {
        "state": "complete",
        "records": [
          {
            "errorAlias": "a",
            "outcome": "linked",
            "issueAlias": "issue_one",
            "referenceIndex": null
          },
          {
            "errorAlias": "b",
            "outcome": "linked",
            "issueAlias": "issue_missing",
            "referenceIndex": null
          },
          {
            "errorAlias": "c",
            "outcome": "confirmed_unlinked",
            "issueAlias": null,
            "referenceIndex": null
          },
          {
            "errorAlias": "z_unused",
            "outcome": "linked",
            "issueAlias": "unused_issue",
            "referenceIndex": null
          }
        ]
      },
      "issues": {
        "state": "complete",
        "records": [
          {
            "issueAlias": "issue_missing",
            "presence": "confirmed_absent",
            "status": "unknown",
            "referenceIndexes": []
          },
          {
            "issueAlias": "issue_one",
            "presence": "present",
            "status": "unresolved",
            "referenceIndexes": []
          },
          {
            "issueAlias": "unused_issue",
            "presence": "present",
            "status": "resolved",
            "referenceIndexes": []
          }
        ]
      },
      "counts": {
        "selectedReferences": 1,
        "linkedIssuePresent": 0,
        "linkedIssueAbsent": 0,
        "confirmedUnlinked": 0,
        "unresolvedReferences": 1,
        "determinateReferences": 0,
        "evidenceGaps": 0,
        "suppliedAssociations": 4,
        "usedAssociations": 0,
        "unusedAssociations": 4,
        "suppliedIssueObservations": 3,
        "usedIssueObservations": 0,
        "unusedIssueObservations": 3
      },
      "coverage": {
        "state": "partial",
        "determinateReferenceFraction": 0
      },
      "evidenceGapSharePercent": null
    }
  },
  {
    "name": "vercel_edge_config_fingerprint_snapshot",
    "args": {
      "scopeAlias": "sample",
      "comparisonAlias": "config_reference",
      "capturedAt": 1000,
      "basis": "supplied_comparable_edge_config_metadata",
      "selectionState": "partial",
      "reference": {
        "alias": "reference",
        "state": "partial",
        "digestAlias": null,
        "itemCount": 10,
        "updatedAt": 900
      },
      "observations": [
        {
          "alias": "c_unknown",
          "state": "complete",
          "digestAlias": null,
          "itemCount": 0,
          "updatedAt": 1100
        },
        {
          "alias": "b_different",
          "state": "partial",
          "digestAlias": "fingerprint_b",
          "itemCount": null,
          "updatedAt": 800
        },
        {
          "alias": "a_same",
          "state": "complete",
          "digestAlias": "fingerprint_a",
          "itemCount": 12,
          "updatedAt": null
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "comparisonAlias": "config_reference",
      "capturedAt": 1000,
      "basis": "supplied_comparable_edge_config_metadata",
      "selectionState": "partial",
      "reference": {
        "alias": "reference",
        "state": "partial",
        "digestAlias": null,
        "itemCount": 10,
        "updatedAt": 900,
        "captureOffsetSeconds": -100
      },
      "observations": [
        {
          "alias": "a_same",
          "state": "complete",
          "digestAlias": "fingerprint_a",
          "itemCount": 12,
          "updatedAt": null,
          "digestComparison": "unknown",
          "digestReason": "unknown_reference_digest",
          "itemCountDelta": 2,
          "updateOffsetSeconds": null,
          "captureOffsetSeconds": null
        },
        {
          "alias": "b_different",
          "state": "partial",
          "digestAlias": "fingerprint_b",
          "itemCount": null,
          "updatedAt": 800,
          "digestComparison": "unknown",
          "digestReason": "unknown_reference_digest",
          "itemCountDelta": null,
          "updateOffsetSeconds": -100,
          "captureOffsetSeconds": -200
        },
        {
          "alias": "c_unknown",
          "state": "complete",
          "digestAlias": null,
          "itemCount": 0,
          "updatedAt": 1100,
          "digestComparison": "unknown",
          "digestReason": "unknown_both_digests",
          "itemCountDelta": -10,
          "updateOffsetSeconds": 200,
          "captureOffsetSeconds": 100
        }
      ],
      "counts": {
        "selectedObservations": 3,
        "comparableDigests": 0,
        "matchingDigests": 0,
        "differingDigests": 0,
        "unknownDigestComparisons": 3,
        "comparableItemCounts": 2,
        "comparableUpdateTimes": 2
      },
      "coverage": {
        "state": "partial",
        "digestComparisonFraction": 0
      },
      "digestDifferenceSharePercent": null
    }
  }
];

export const legacyNames = [
  "cf_device_posture_triage",
  "sentry_replay_evidence_harvest",
  "vercel_edge_config_investigation"
];
