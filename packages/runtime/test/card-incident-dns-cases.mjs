// Independently calculated literal fixtures. No analyzer output is used as an oracle.
// Keep complete findings, including excluded/unused observations and unresolved witnesses.
export const scoredCases = [
  {
    "name": "stripe_card_authorization_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_card_authorization_evidence",
      "focalCardAlias": "card_a",
      "cardState": "complete",
      "card": {
        "result": "found",
        "returnedAlias": "wrong_card",
        "status": "canceled",
        "createdAt": 100
      },
      "authorizationsState": "complete",
      "authorizations": [
        {
          "alias": "g",
          "cardRef": {
            "state": "unknown"
          },
          "status": "pending",
          "createdAt": 500,
          "approved": null
        },
        {
          "alias": "e",
          "cardRef": {
            "state": "none"
          },
          "status": "pending",
          "createdAt": 800,
          "approved": false
        },
        {
          "alias": "a",
          "cardRef": {
            "state": "known",
            "alias": "card_a"
          },
          "status": "pending",
          "createdAt": 900,
          "approved": false
        },
        {
          "alias": "f",
          "cardRef": {
            "state": "unknown"
          },
          "status": "closed",
          "createdAt": 600,
          "approved": true
        },
        {
          "alias": "b",
          "cardRef": {
            "state": "known",
            "alias": "card_a"
          },
          "status": "closed",
          "createdAt": null,
          "approved": true
        },
        {
          "alias": "d",
          "cardRef": {
            "state": "known",
            "alias": "card_b"
          },
          "status": "pending",
          "createdAt": 700,
          "approved": true
        },
        {
          "alias": "c",
          "cardRef": {
            "state": "known",
            "alias": "card_a"
          },
          "status": "unknown",
          "createdAt": 950,
          "approved": null
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 0.4
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 1000,
        "basis": "supplied_card_authorization_evidence",
        "focalCardAlias": "card_a",
        "cardState": "complete",
        "card": {
          "result": "found",
          "returnedAlias": "wrong_card",
          "status": "canceled",
          "createdAt": 100
        },
        "authorizationsState": "complete",
        "authorizations": [
          {
            "alias": "a",
            "cardRef": {
              "state": "known",
              "alias": "card_a"
            },
            "status": "pending",
            "createdAt": 900,
            "approved": false,
            "membership": "focal_card",
            "statusClass": "pending",
            "comparison": "pending",
            "reason": "focal_pending",
            "createdOffsetSeconds": -100,
            "couldBeFocalPending": true
          },
          {
            "alias": "b",
            "cardRef": {
              "state": "known",
              "alias": "card_a"
            },
            "status": "closed",
            "createdAt": null,
            "approved": true,
            "membership": "focal_card",
            "statusClass": "not_pending",
            "comparison": "not_pending",
            "reason": "focal_nonpending",
            "createdOffsetSeconds": null,
            "couldBeFocalPending": false
          },
          {
            "alias": "c",
            "cardRef": {
              "state": "known",
              "alias": "card_a"
            },
            "status": "unknown",
            "createdAt": 950,
            "approved": null,
            "membership": "focal_card",
            "statusClass": "unknown",
            "comparison": "unknown",
            "reason": "focal_unknown_status",
            "createdOffsetSeconds": -50,
            "couldBeFocalPending": true
          },
          {
            "alias": "d",
            "cardRef": {
              "state": "known",
              "alias": "card_b"
            },
            "status": "pending",
            "createdAt": 700,
            "approved": true,
            "membership": "other_card",
            "statusClass": "pending",
            "comparison": "not_applicable",
            "reason": "other_card_reference",
            "createdOffsetSeconds": -300,
            "couldBeFocalPending": false
          },
          {
            "alias": "e",
            "cardRef": {
              "state": "none"
            },
            "status": "pending",
            "createdAt": 800,
            "approved": false,
            "membership": "reference_none",
            "statusClass": "pending",
            "comparison": "not_applicable",
            "reason": "no_card_reference",
            "createdOffsetSeconds": -200,
            "couldBeFocalPending": false
          },
          {
            "alias": "f",
            "cardRef": {
              "state": "unknown"
            },
            "status": "closed",
            "createdAt": 600,
            "approved": true,
            "membership": "unknown",
            "statusClass": "not_pending",
            "comparison": "unknown",
            "reason": "unknown_card_reference",
            "createdOffsetSeconds": -400,
            "couldBeFocalPending": false
          },
          {
            "alias": "g",
            "cardRef": {
              "state": "unknown"
            },
            "status": "pending",
            "createdAt": 500,
            "approved": null,
            "membership": "unknown",
            "statusClass": "pending",
            "comparison": "unknown",
            "reason": "unknown_card_reference",
            "createdOffsetSeconds": -500,
            "couldBeFocalPending": true
          }
        ],
        "cardEvidence": {
          "identity": "identity_mismatch",
          "focalStatus": "unknown",
          "createdOffsetSeconds": null,
          "authorizationIndexes": [
            0,
            1,
            2
          ]
        },
        "pendingPresence": {
          "state": "observed_pending",
          "reason": "matching_pending_authorizations",
          "observedIndexes": [
            0
          ],
          "unresolvedIndexes": [
            2,
            6
          ]
        },
        "counts": {
          "selectedAuthorizations": 7,
          "focalAuthorizations": 3,
          "otherCardAuthorizations": 1,
          "noCardReferenceAuthorizations": 1,
          "unknownCardReferences": 2,
          "pendingStatusObservations": 4,
          "nonpendingStatusObservations": 2,
          "unknownStatusObservations": 1,
          "pendingFocalAuthorizations": 1,
          "nonpendingFocalAuthorizations": 1,
          "unknownFocalStatuses": 1,
          "unknownComparisons": 3,
          "notApplicable": 2,
          "comparableAuthorizations": 2,
          "eligibleOrUnknownAuthorizations": 5,
          "unresolvedPendingCandidates": 2
        },
        "coverage": {
          "state": "partial",
          "authorizationResolutionFraction": 0.4
        },
        "pendingSharePercent": 50
      }
    }
  },
  {
    "name": "pd_incident_service_context_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_incident_service_context",
      "incidentSourceState": "complete",
      "serviceSourceState": "complete",
      "incidents": [
        {
          "incidentAlias": "e",
          "serviceRef": {
            "state": "known",
            "alias": "missing"
          },
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "unavailable",
            "aliases": []
          },
          "status": "unknown",
          "urgency": "unknown"
        },
        {
          "incidentAlias": "b",
          "serviceRef": {
            "state": "known",
            "alias": "shared"
          },
          "escalationPolicyRef": {
            "state": "none"
          },
          "teams": {
            "state": "partial",
            "aliases": [
              "team_c",
              "team_b"
            ]
          },
          "status": "triggered",
          "urgency": "high"
        },
        {
          "incidentAlias": "f",
          "serviceRef": {
            "state": "known",
            "alias": "empty"
          },
          "escalationPolicyRef": {
            "state": "none"
          },
          "teams": {
            "state": "complete",
            "aliases": []
          },
          "status": "resolved",
          "urgency": "low"
        },
        {
          "incidentAlias": "c",
          "serviceRef": {
            "state": "known",
            "alias": "bad"
          },
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_bad"
          },
          "teams": {
            "state": "complete",
            "aliases": [
              "team_bad"
            ]
          },
          "status": "acknowledged",
          "urgency": "low"
        },
        {
          "incidentAlias": "a",
          "serviceRef": {
            "state": "known",
            "alias": "shared"
          },
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_shared"
          },
          "teams": {
            "state": "complete",
            "aliases": [
              "team_c",
              "team_a"
            ]
          },
          "status": "resolved",
          "urgency": "low"
        },
        {
          "incidentAlias": "d",
          "serviceRef": {
            "state": "none"
          },
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_old"
          },
          "teams": {
            "state": "complete",
            "aliases": []
          },
          "status": "other",
          "urgency": "low"
        }
      ],
      "services": [
        {
          "requestedAlias": "unused_absent",
          "outcome": "confirmed_absent",
          "returnedAlias": null,
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "unavailable",
            "aliases": []
          },
          "status": "unknown"
        },
        {
          "requestedAlias": "shared",
          "outcome": "found",
          "returnedAlias": "shared",
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_shared"
          },
          "teams": {
            "state": "complete",
            "aliases": [
              "team_b",
              "team_a"
            ]
          },
          "status": "maintenance"
        },
        {
          "requestedAlias": "bad",
          "outcome": "found",
          "returnedAlias": "wrong_service",
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_bad"
          },
          "teams": {
            "state": "complete",
            "aliases": [
              "team_bad"
            ]
          },
          "status": "critical"
        },
        {
          "requestedAlias": "unused",
          "outcome": "found",
          "returnedAlias": "unused",
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "unavailable",
            "aliases": []
          },
          "status": "unknown"
        },
        {
          "requestedAlias": "empty",
          "outcome": "found",
          "returnedAlias": "empty",
          "escalationPolicyRef": {
            "state": "none"
          },
          "teams": {
            "state": "complete",
            "aliases": []
          },
          "status": "active"
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 40,
        "confidence": 0.5
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 1000,
        "basis": "supplied_incident_service_context",
        "incidentSourceState": "complete",
        "serviceSourceState": "complete",
        "incidents": [
          {
            "incidentAlias": "a",
            "serviceRef": {
              "state": "known",
              "alias": "shared"
            },
            "escalationPolicyRef": {
              "state": "known",
              "alias": "policy_shared"
            },
            "teams": {
              "state": "complete",
              "aliases": [
                "team_a",
                "team_c"
              ]
            },
            "status": "resolved",
            "urgency": "low",
            "serviceIndex": 2,
            "serviceResolution": "identity_matched",
            "policyComparison": {
              "state": "same",
              "reason": "references_equal"
            },
            "teamComparison": {
              "state": "different",
              "reason": "complete_sets_differ",
              "commonTeamIndexes": [
                {
                  "incidentTeamIndex": 0,
                  "serviceTeamIndex": 0
                }
              ],
              "incidentUnmatchedTeamIndexes": [
                1
              ],
              "serviceUnmatchedTeamIndexes": [
                1
              ]
            }
          },
          {
            "incidentAlias": "b",
            "serviceRef": {
              "state": "known",
              "alias": "shared"
            },
            "escalationPolicyRef": {
              "state": "none"
            },
            "teams": {
              "state": "partial",
              "aliases": [
                "team_b",
                "team_c"
              ]
            },
            "status": "triggered",
            "urgency": "high",
            "serviceIndex": 2,
            "serviceResolution": "identity_matched",
            "policyComparison": {
              "state": "different",
              "reason": "references_differ"
            },
            "teamComparison": {
              "state": "unknown",
              "reason": "team_sets_incomplete",
              "commonTeamIndexes": [
                {
                  "incidentTeamIndex": 0,
                  "serviceTeamIndex": 1
                }
              ],
              "incidentUnmatchedTeamIndexes": [
                1
              ],
              "serviceUnmatchedTeamIndexes": [
                0
              ]
            }
          },
          {
            "incidentAlias": "c",
            "serviceRef": {
              "state": "known",
              "alias": "bad"
            },
            "escalationPolicyRef": {
              "state": "known",
              "alias": "policy_bad"
            },
            "teams": {
              "state": "complete",
              "aliases": [
                "team_bad"
              ]
            },
            "status": "acknowledged",
            "urgency": "low",
            "serviceIndex": 0,
            "serviceResolution": "identity_mismatch",
            "policyComparison": {
              "state": "unknown",
              "reason": "service_context_unresolved"
            },
            "teamComparison": {
              "state": "unknown",
              "reason": "service_context_unresolved",
              "commonTeamIndexes": [],
              "incidentUnmatchedTeamIndexes": [],
              "serviceUnmatchedTeamIndexes": []
            }
          },
          {
            "incidentAlias": "d",
            "serviceRef": {
              "state": "none"
            },
            "escalationPolicyRef": {
              "state": "known",
              "alias": "policy_old"
            },
            "teams": {
              "state": "complete",
              "aliases": []
            },
            "status": "other",
            "urgency": "low",
            "serviceIndex": null,
            "serviceResolution": "reference_absent",
            "policyComparison": {
              "state": "not_applicable",
              "reason": "service_reference_absent"
            },
            "teamComparison": {
              "state": "not_applicable",
              "reason": "service_reference_absent",
              "commonTeamIndexes": [],
              "incidentUnmatchedTeamIndexes": [],
              "serviceUnmatchedTeamIndexes": []
            }
          },
          {
            "incidentAlias": "e",
            "serviceRef": {
              "state": "known",
              "alias": "missing"
            },
            "escalationPolicyRef": {
              "state": "unknown"
            },
            "teams": {
              "state": "unavailable",
              "aliases": []
            },
            "status": "unknown",
            "urgency": "unknown",
            "serviceIndex": null,
            "serviceResolution": "lookup_not_supplied",
            "policyComparison": {
              "state": "unknown",
              "reason": "service_context_unresolved"
            },
            "teamComparison": {
              "state": "unknown",
              "reason": "service_context_unresolved",
              "commonTeamIndexes": [],
              "incidentUnmatchedTeamIndexes": [],
              "serviceUnmatchedTeamIndexes": []
            }
          },
          {
            "incidentAlias": "f",
            "serviceRef": {
              "state": "known",
              "alias": "empty"
            },
            "escalationPolicyRef": {
              "state": "none"
            },
            "teams": {
              "state": "complete",
              "aliases": []
            },
            "status": "resolved",
            "urgency": "low",
            "serviceIndex": 1,
            "serviceResolution": "identity_matched",
            "policyComparison": {
              "state": "same",
              "reason": "references_equal"
            },
            "teamComparison": {
              "state": "same",
              "reason": "complete_sets_equal",
              "commonTeamIndexes": [],
              "incidentUnmatchedTeamIndexes": [],
              "serviceUnmatchedTeamIndexes": []
            }
          }
        ],
        "services": [
          {
            "requestedAlias": "bad",
            "outcome": "found",
            "returnedAlias": "wrong_service",
            "escalationPolicyRef": {
              "state": "known",
              "alias": "policy_bad"
            },
            "teams": {
              "state": "complete",
              "aliases": [
                "team_bad"
              ]
            },
            "status": "critical",
            "referencingIncidentIndexes": [
              2
            ]
          },
          {
            "requestedAlias": "empty",
            "outcome": "found",
            "returnedAlias": "empty",
            "escalationPolicyRef": {
              "state": "none"
            },
            "teams": {
              "state": "complete",
              "aliases": []
            },
            "status": "active",
            "referencingIncidentIndexes": [
              5
            ]
          },
          {
            "requestedAlias": "shared",
            "outcome": "found",
            "returnedAlias": "shared",
            "escalationPolicyRef": {
              "state": "known",
              "alias": "policy_shared"
            },
            "teams": {
              "state": "complete",
              "aliases": [
                "team_a",
                "team_b"
              ]
            },
            "status": "maintenance",
            "referencingIncidentIndexes": [
              0,
              1
            ]
          },
          {
            "requestedAlias": "unused",
            "outcome": "found",
            "returnedAlias": "unused",
            "escalationPolicyRef": {
              "state": "unknown"
            },
            "teams": {
              "state": "unavailable",
              "aliases": []
            },
            "status": "unknown",
            "referencingIncidentIndexes": []
          },
          {
            "requestedAlias": "unused_absent",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "escalationPolicyRef": {
              "state": "unknown"
            },
            "teams": {
              "state": "unavailable",
              "aliases": []
            },
            "status": "unknown",
            "referencingIncidentIndexes": []
          }
        ],
        "counts": {
          "selectedIncidents": 6,
          "matchedServiceIncidents": 3,
          "mismatchedServiceIncidents": 1,
          "confirmedAbsentServiceIncidents": 0,
          "absentServiceReferenceIncidents": 1,
          "unknownServiceIncidents": 1,
          "suppliedServices": 5,
          "usedServices": 3,
          "unusedServices": 2,
          "samePolicyDimensions": 2,
          "differentPolicyDimensions": 1,
          "unknownPolicyDimensions": 2,
          "notApplicablePolicyDimensions": 1,
          "sameTeamDimensions": 1,
          "differentTeamDimensions": 1,
          "unknownTeamDimensions": 3,
          "notApplicableTeamDimensions": 1,
          "selectedDimensions": 12,
          "notApplicableDimensions": 2,
          "eligibleDimensions": 10,
          "comparableDimensions": 5,
          "sameDimensions": 3,
          "differentDimensions": 2,
          "unknownDimensions": 5
        },
        "coverage": {
          "state": "partial",
          "comparableDimensionFraction": 0.5
        },
        "contextDifferenceSharePercent": 40
      }
    }
  },
  {
    "name": "cf_dns_record_selection_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "zoneAlias": "zone",
      "capturedAt": 1000,
      "basis": "supplied_dns_record_selection_evidence",
      "selectionState": "complete",
      "queries": [
        {
          "alias": "d",
          "ownerAlias": "other",
          "recordType": "TXT"
        },
        {
          "alias": "b",
          "ownerAlias": "app",
          "recordType": "AAAA"
        },
        {
          "alias": "a",
          "ownerAlias": "app",
          "recordType": "A"
        },
        {
          "alias": "c",
          "ownerAlias": "mail",
          "recordType": "MX"
        }
      ],
      "recordsState": "complete",
      "records": [
        {
          "alias": "r_z",
          "ownerRef": {
            "state": "known",
            "alias": "z"
          },
          "recordType": "NS",
          "proxied": false,
          "modifiedAt": 850
        },
        {
          "alias": "r_unknown_type",
          "ownerRef": {
            "state": "known",
            "alias": "mail"
          },
          "recordType": "unknown",
          "proxied": false,
          "modifiedAt": null
        },
        {
          "alias": "r_a2",
          "ownerRef": {
            "state": "known",
            "alias": "app"
          },
          "recordType": "A",
          "proxied": false,
          "modifiedAt": null
        },
        {
          "alias": "r_unknown_owner",
          "ownerRef": {
            "state": "unknown"
          },
          "recordType": "AAAA",
          "proxied": null,
          "modifiedAt": 950
        },
        {
          "alias": "r_a1",
          "ownerRef": {
            "state": "known",
            "alias": "app"
          },
          "recordType": "A",
          "proxied": true,
          "modifiedAt": 900
        }
      ],
      "zoneState": "complete",
      "zone": {
        "status": "active",
        "paused": false
      },
      "dnssecState": "complete",
      "dnssecStatus": "error",
      "secondaryState": "partial",
      "secondary": {
        "state": "configured",
        "peerCount": 0,
        "checkedAt": null
      }
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 0.5
      },
      "findings": {
        "scopeAlias": "sample",
        "zoneAlias": "zone",
        "capturedAt": 1000,
        "basis": "supplied_dns_record_selection_evidence",
        "selectionState": "complete",
        "queries": [
          {
            "alias": "a",
            "ownerAlias": "app",
            "recordType": "A",
            "matchingRecordIndexes": [
              0,
              1
            ],
            "unresolvedRecordIndexes": [],
            "classification": "observed_present",
            "reason": "matching_records"
          },
          {
            "alias": "b",
            "ownerAlias": "app",
            "recordType": "AAAA",
            "matchingRecordIndexes": [],
            "unresolvedRecordIndexes": [
              2
            ],
            "classification": "unknown",
            "reason": "unresolved_record_keys"
          },
          {
            "alias": "c",
            "ownerAlias": "mail",
            "recordType": "MX",
            "matchingRecordIndexes": [],
            "unresolvedRecordIndexes": [
              3
            ],
            "classification": "unknown",
            "reason": "unresolved_record_keys"
          },
          {
            "alias": "d",
            "ownerAlias": "other",
            "recordType": "TXT",
            "matchingRecordIndexes": [],
            "unresolvedRecordIndexes": [],
            "classification": "no_match_in_complete_selection",
            "reason": "complete_selection_without_match"
          }
        ],
        "recordsState": "complete",
        "records": [
          {
            "alias": "r_a1",
            "ownerRef": {
              "state": "known",
              "alias": "app"
            },
            "recordType": "A",
            "proxied": true,
            "modifiedAt": 900,
            "matchingQueryIndexes": [
              0
            ],
            "unresolvedQueryIndexes": []
          },
          {
            "alias": "r_a2",
            "ownerRef": {
              "state": "known",
              "alias": "app"
            },
            "recordType": "A",
            "proxied": false,
            "modifiedAt": null,
            "matchingQueryIndexes": [
              0
            ],
            "unresolvedQueryIndexes": []
          },
          {
            "alias": "r_unknown_owner",
            "ownerRef": {
              "state": "unknown"
            },
            "recordType": "AAAA",
            "proxied": null,
            "modifiedAt": 950,
            "matchingQueryIndexes": [],
            "unresolvedQueryIndexes": [
              1
            ]
          },
          {
            "alias": "r_unknown_type",
            "ownerRef": {
              "state": "known",
              "alias": "mail"
            },
            "recordType": "unknown",
            "proxied": false,
            "modifiedAt": null,
            "matchingQueryIndexes": [],
            "unresolvedQueryIndexes": [
              2
            ]
          },
          {
            "alias": "r_z",
            "ownerRef": {
              "state": "known",
              "alias": "z"
            },
            "recordType": "NS",
            "proxied": false,
            "modifiedAt": 850,
            "matchingQueryIndexes": [],
            "unresolvedQueryIndexes": []
          }
        ],
        "zoneState": "complete",
        "zone": {
          "status": "active",
          "paused": false
        },
        "dnssecState": "complete",
        "dnssecStatus": "error",
        "secondaryState": "partial",
        "secondary": {
          "state": "configured",
          "peerCount": 0,
          "checkedAt": null
        },
        "counts": {
          "selectedQueries": 4,
          "presentQueries": 1,
          "noMatchQueries": 1,
          "unknownQueries": 2,
          "determinateQueries": 2,
          "suppliedRecords": 5,
          "matchedRecords": 2,
          "unresolvedRecords": 2,
          "unusedRecords": 1,
          "unknownOwnerReferences": 1,
          "unknownRecordTypes": 1,
          "unknownProxiedFlags": 1,
          "unknownModifiedTimes": 2
        },
        "coverage": {
          "state": "partial",
          "queryResolutionFraction": 0.5
        },
        "noMatchSharePercent": 50
      }
    }
  }
];

export const unscoredCases = [
  {
    "name": "stripe_card_authorization_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_card_authorization_evidence",
      "focalCardAlias": "card_a",
      "cardState": "partial",
      "card": {
        "result": "found",
        "returnedAlias": "card_a",
        "status": "canceled",
        "createdAt": 500
      },
      "authorizationsState": "complete",
      "authorizations": [
        {
          "alias": "e",
          "cardRef": {
            "state": "unknown"
          },
          "status": "pending",
          "createdAt": 600,
          "approved": false
        },
        {
          "alias": "c",
          "cardRef": {
            "state": "known",
            "alias": "card_b"
          },
          "status": "pending",
          "createdAt": 800,
          "approved": true
        },
        {
          "alias": "b",
          "cardRef": {
            "state": "unknown"
          },
          "status": "closed",
          "createdAt": 1000,
          "approved": true
        },
        {
          "alias": "d",
          "cardRef": {
            "state": "none"
          },
          "status": "pending",
          "createdAt": 700,
          "approved": null
        },
        {
          "alias": "a",
          "cardRef": {
            "state": "known",
            "alias": "card_a"
          },
          "status": "unknown",
          "createdAt": 900,
          "approved": false
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_card_authorization_evidence",
      "focalCardAlias": "card_a",
      "cardState": "partial",
      "card": {
        "result": "found",
        "returnedAlias": "card_a",
        "status": "canceled",
        "createdAt": 500
      },
      "authorizationsState": "complete",
      "authorizations": [
        {
          "alias": "a",
          "cardRef": {
            "state": "known",
            "alias": "card_a"
          },
          "status": "unknown",
          "createdAt": 900,
          "approved": false,
          "membership": "focal_card",
          "statusClass": "unknown",
          "comparison": "unknown",
          "reason": "focal_unknown_status",
          "createdOffsetSeconds": -100,
          "couldBeFocalPending": true
        },
        {
          "alias": "b",
          "cardRef": {
            "state": "unknown"
          },
          "status": "closed",
          "createdAt": 1000,
          "approved": true,
          "membership": "unknown",
          "statusClass": "not_pending",
          "comparison": "unknown",
          "reason": "unknown_card_reference",
          "createdOffsetSeconds": 0,
          "couldBeFocalPending": false
        },
        {
          "alias": "c",
          "cardRef": {
            "state": "known",
            "alias": "card_b"
          },
          "status": "pending",
          "createdAt": 800,
          "approved": true,
          "membership": "other_card",
          "statusClass": "pending",
          "comparison": "not_applicable",
          "reason": "other_card_reference",
          "createdOffsetSeconds": -200,
          "couldBeFocalPending": false
        },
        {
          "alias": "d",
          "cardRef": {
            "state": "none"
          },
          "status": "pending",
          "createdAt": 700,
          "approved": null,
          "membership": "reference_none",
          "statusClass": "pending",
          "comparison": "not_applicable",
          "reason": "no_card_reference",
          "createdOffsetSeconds": -300,
          "couldBeFocalPending": false
        },
        {
          "alias": "e",
          "cardRef": {
            "state": "unknown"
          },
          "status": "pending",
          "createdAt": 600,
          "approved": false,
          "membership": "unknown",
          "statusClass": "pending",
          "comparison": "unknown",
          "reason": "unknown_card_reference",
          "createdOffsetSeconds": -400,
          "couldBeFocalPending": true
        }
      ],
      "cardEvidence": {
        "identity": "matched",
        "focalStatus": "canceled",
        "createdOffsetSeconds": -500,
        "authorizationIndexes": [
          0
        ]
      },
      "pendingPresence": {
        "state": "unknown",
        "reason": "unresolved_pending_candidates",
        "observedIndexes": [],
        "unresolvedIndexes": [
          0,
          4
        ]
      },
      "counts": {
        "selectedAuthorizations": 5,
        "focalAuthorizations": 1,
        "otherCardAuthorizations": 1,
        "noCardReferenceAuthorizations": 1,
        "unknownCardReferences": 2,
        "pendingStatusObservations": 3,
        "nonpendingStatusObservations": 1,
        "unknownStatusObservations": 1,
        "pendingFocalAuthorizations": 0,
        "nonpendingFocalAuthorizations": 0,
        "unknownFocalStatuses": 1,
        "unknownComparisons": 3,
        "notApplicable": 2,
        "comparableAuthorizations": 0,
        "eligibleOrUnknownAuthorizations": 3,
        "unresolvedPendingCandidates": 2
      },
      "coverage": {
        "state": "partial",
        "authorizationResolutionFraction": 0
      },
      "pendingSharePercent": null
    }
  },
  {
    "name": "pd_incident_service_context_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_incident_service_context",
      "incidentSourceState": "complete",
      "serviceSourceState": "complete",
      "incidents": [
        {
          "incidentAlias": "e",
          "serviceRef": {
            "state": "known",
            "alias": "missing"
          },
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "unavailable",
            "aliases": []
          },
          "status": "unknown",
          "urgency": "unknown"
        },
        {
          "incidentAlias": "b",
          "serviceRef": {
            "state": "known",
            "alias": "shared"
          },
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "partial",
            "aliases": [
              "team_c",
              "team_b"
            ]
          },
          "status": "triggered",
          "urgency": "high"
        },
        {
          "incidentAlias": "f",
          "serviceRef": {
            "state": "known",
            "alias": "empty"
          },
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "partial",
            "aliases": []
          },
          "status": "resolved",
          "urgency": "low"
        },
        {
          "incidentAlias": "c",
          "serviceRef": {
            "state": "known",
            "alias": "bad"
          },
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_bad"
          },
          "teams": {
            "state": "complete",
            "aliases": [
              "team_bad"
            ]
          },
          "status": "acknowledged",
          "urgency": "low"
        },
        {
          "incidentAlias": "a",
          "serviceRef": {
            "state": "known",
            "alias": "shared"
          },
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "partial",
            "aliases": [
              "team_c",
              "team_a"
            ]
          },
          "status": "resolved",
          "urgency": "low"
        },
        {
          "incidentAlias": "d",
          "serviceRef": {
            "state": "none"
          },
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_old"
          },
          "teams": {
            "state": "complete",
            "aliases": []
          },
          "status": "other",
          "urgency": "low"
        }
      ],
      "services": [
        {
          "requestedAlias": "unused_absent",
          "outcome": "confirmed_absent",
          "returnedAlias": null,
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "unavailable",
            "aliases": []
          },
          "status": "unknown"
        },
        {
          "requestedAlias": "shared",
          "outcome": "found",
          "returnedAlias": "shared",
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_shared"
          },
          "teams": {
            "state": "complete",
            "aliases": [
              "team_b",
              "team_a"
            ]
          },
          "status": "maintenance"
        },
        {
          "requestedAlias": "bad",
          "outcome": "found",
          "returnedAlias": "wrong_service",
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_bad"
          },
          "teams": {
            "state": "complete",
            "aliases": [
              "team_bad"
            ]
          },
          "status": "critical"
        },
        {
          "requestedAlias": "unused",
          "outcome": "found",
          "returnedAlias": "unused",
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "unavailable",
            "aliases": []
          },
          "status": "unknown"
        },
        {
          "requestedAlias": "empty",
          "outcome": "found",
          "returnedAlias": "empty",
          "escalationPolicyRef": {
            "state": "none"
          },
          "teams": {
            "state": "complete",
            "aliases": []
          },
          "status": "active"
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_incident_service_context",
      "incidentSourceState": "complete",
      "serviceSourceState": "complete",
      "incidents": [
        {
          "incidentAlias": "a",
          "serviceRef": {
            "state": "known",
            "alias": "shared"
          },
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "partial",
            "aliases": [
              "team_a",
              "team_c"
            ]
          },
          "status": "resolved",
          "urgency": "low",
          "serviceIndex": 2,
          "serviceResolution": "identity_matched",
          "policyComparison": {
            "state": "unknown",
            "reason": "reference_unknown"
          },
          "teamComparison": {
            "state": "unknown",
            "reason": "team_sets_incomplete",
            "commonTeamIndexes": [
              {
                "incidentTeamIndex": 0,
                "serviceTeamIndex": 0
              }
            ],
            "incidentUnmatchedTeamIndexes": [
              1
            ],
            "serviceUnmatchedTeamIndexes": [
              1
            ]
          }
        },
        {
          "incidentAlias": "b",
          "serviceRef": {
            "state": "known",
            "alias": "shared"
          },
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "partial",
            "aliases": [
              "team_b",
              "team_c"
            ]
          },
          "status": "triggered",
          "urgency": "high",
          "serviceIndex": 2,
          "serviceResolution": "identity_matched",
          "policyComparison": {
            "state": "unknown",
            "reason": "reference_unknown"
          },
          "teamComparison": {
            "state": "unknown",
            "reason": "team_sets_incomplete",
            "commonTeamIndexes": [
              {
                "incidentTeamIndex": 0,
                "serviceTeamIndex": 1
              }
            ],
            "incidentUnmatchedTeamIndexes": [
              1
            ],
            "serviceUnmatchedTeamIndexes": [
              0
            ]
          }
        },
        {
          "incidentAlias": "c",
          "serviceRef": {
            "state": "known",
            "alias": "bad"
          },
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_bad"
          },
          "teams": {
            "state": "complete",
            "aliases": [
              "team_bad"
            ]
          },
          "status": "acknowledged",
          "urgency": "low",
          "serviceIndex": 0,
          "serviceResolution": "identity_mismatch",
          "policyComparison": {
            "state": "unknown",
            "reason": "service_context_unresolved"
          },
          "teamComparison": {
            "state": "unknown",
            "reason": "service_context_unresolved",
            "commonTeamIndexes": [],
            "incidentUnmatchedTeamIndexes": [],
            "serviceUnmatchedTeamIndexes": []
          }
        },
        {
          "incidentAlias": "d",
          "serviceRef": {
            "state": "none"
          },
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_old"
          },
          "teams": {
            "state": "complete",
            "aliases": []
          },
          "status": "other",
          "urgency": "low",
          "serviceIndex": null,
          "serviceResolution": "reference_absent",
          "policyComparison": {
            "state": "not_applicable",
            "reason": "service_reference_absent"
          },
          "teamComparison": {
            "state": "not_applicable",
            "reason": "service_reference_absent",
            "commonTeamIndexes": [],
            "incidentUnmatchedTeamIndexes": [],
            "serviceUnmatchedTeamIndexes": []
          }
        },
        {
          "incidentAlias": "e",
          "serviceRef": {
            "state": "known",
            "alias": "missing"
          },
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "unavailable",
            "aliases": []
          },
          "status": "unknown",
          "urgency": "unknown",
          "serviceIndex": null,
          "serviceResolution": "lookup_not_supplied",
          "policyComparison": {
            "state": "unknown",
            "reason": "service_context_unresolved"
          },
          "teamComparison": {
            "state": "unknown",
            "reason": "service_context_unresolved",
            "commonTeamIndexes": [],
            "incidentUnmatchedTeamIndexes": [],
            "serviceUnmatchedTeamIndexes": []
          }
        },
        {
          "incidentAlias": "f",
          "serviceRef": {
            "state": "known",
            "alias": "empty"
          },
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "partial",
            "aliases": []
          },
          "status": "resolved",
          "urgency": "low",
          "serviceIndex": 1,
          "serviceResolution": "identity_matched",
          "policyComparison": {
            "state": "unknown",
            "reason": "reference_unknown"
          },
          "teamComparison": {
            "state": "unknown",
            "reason": "team_sets_incomplete",
            "commonTeamIndexes": [],
            "incidentUnmatchedTeamIndexes": [],
            "serviceUnmatchedTeamIndexes": []
          }
        }
      ],
      "services": [
        {
          "requestedAlias": "bad",
          "outcome": "found",
          "returnedAlias": "wrong_service",
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_bad"
          },
          "teams": {
            "state": "complete",
            "aliases": [
              "team_bad"
            ]
          },
          "status": "critical",
          "referencingIncidentIndexes": [
            2
          ]
        },
        {
          "requestedAlias": "empty",
          "outcome": "found",
          "returnedAlias": "empty",
          "escalationPolicyRef": {
            "state": "none"
          },
          "teams": {
            "state": "complete",
            "aliases": []
          },
          "status": "active",
          "referencingIncidentIndexes": [
            5
          ]
        },
        {
          "requestedAlias": "shared",
          "outcome": "found",
          "returnedAlias": "shared",
          "escalationPolicyRef": {
            "state": "known",
            "alias": "policy_shared"
          },
          "teams": {
            "state": "complete",
            "aliases": [
              "team_a",
              "team_b"
            ]
          },
          "status": "maintenance",
          "referencingIncidentIndexes": [
            0,
            1
          ]
        },
        {
          "requestedAlias": "unused",
          "outcome": "found",
          "returnedAlias": "unused",
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "unavailable",
            "aliases": []
          },
          "status": "unknown",
          "referencingIncidentIndexes": []
        },
        {
          "requestedAlias": "unused_absent",
          "outcome": "confirmed_absent",
          "returnedAlias": null,
          "escalationPolicyRef": {
            "state": "unknown"
          },
          "teams": {
            "state": "unavailable",
            "aliases": []
          },
          "status": "unknown",
          "referencingIncidentIndexes": []
        }
      ],
      "counts": {
        "selectedIncidents": 6,
        "matchedServiceIncidents": 3,
        "mismatchedServiceIncidents": 1,
        "confirmedAbsentServiceIncidents": 0,
        "absentServiceReferenceIncidents": 1,
        "unknownServiceIncidents": 1,
        "suppliedServices": 5,
        "usedServices": 3,
        "unusedServices": 2,
        "samePolicyDimensions": 0,
        "differentPolicyDimensions": 0,
        "unknownPolicyDimensions": 5,
        "notApplicablePolicyDimensions": 1,
        "sameTeamDimensions": 0,
        "differentTeamDimensions": 0,
        "unknownTeamDimensions": 5,
        "notApplicableTeamDimensions": 1,
        "selectedDimensions": 12,
        "notApplicableDimensions": 2,
        "eligibleDimensions": 10,
        "comparableDimensions": 0,
        "sameDimensions": 0,
        "differentDimensions": 0,
        "unknownDimensions": 10
      },
      "coverage": {
        "state": "partial",
        "comparableDimensionFraction": 0
      },
      "contextDifferenceSharePercent": null
    }
  },
  {
    "name": "cf_dns_record_selection_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "zoneAlias": "zone",
      "capturedAt": 1000,
      "basis": "supplied_dns_record_selection_evidence",
      "selectionState": "complete",
      "queries": [
        {
          "alias": "c",
          "ownerAlias": "mail",
          "recordType": "MX"
        },
        {
          "alias": "b",
          "ownerAlias": "app",
          "recordType": "AAAA"
        }
      ],
      "recordsState": "complete",
      "records": [
        {
          "alias": "r_z",
          "ownerRef": {
            "state": "known",
            "alias": "z"
          },
          "recordType": "NS",
          "proxied": false,
          "modifiedAt": 850
        },
        {
          "alias": "r_unknown_type",
          "ownerRef": {
            "state": "known",
            "alias": "mail"
          },
          "recordType": "unknown",
          "proxied": false,
          "modifiedAt": null
        },
        {
          "alias": "r_a2",
          "ownerRef": {
            "state": "known",
            "alias": "app"
          },
          "recordType": "A",
          "proxied": false,
          "modifiedAt": null
        },
        {
          "alias": "r_unknown_owner",
          "ownerRef": {
            "state": "unknown"
          },
          "recordType": "AAAA",
          "proxied": null,
          "modifiedAt": 950
        },
        {
          "alias": "r_a1",
          "ownerRef": {
            "state": "known",
            "alias": "app"
          },
          "recordType": "A",
          "proxied": true,
          "modifiedAt": 900
        }
      ],
      "zoneState": "unavailable",
      "zone": {
        "status": "unknown",
        "paused": null
      },
      "dnssecState": "complete",
      "dnssecStatus": "error",
      "secondaryState": "partial",
      "secondary": {
        "state": "configured",
        "peerCount": 0,
        "checkedAt": null
      }
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "zoneAlias": "zone",
      "capturedAt": 1000,
      "basis": "supplied_dns_record_selection_evidence",
      "selectionState": "complete",
      "queries": [
        {
          "alias": "b",
          "ownerAlias": "app",
          "recordType": "AAAA",
          "matchingRecordIndexes": [],
          "unresolvedRecordIndexes": [
            2
          ],
          "classification": "unknown",
          "reason": "unresolved_record_keys"
        },
        {
          "alias": "c",
          "ownerAlias": "mail",
          "recordType": "MX",
          "matchingRecordIndexes": [],
          "unresolvedRecordIndexes": [
            3
          ],
          "classification": "unknown",
          "reason": "unresolved_record_keys"
        }
      ],
      "recordsState": "complete",
      "records": [
        {
          "alias": "r_a1",
          "ownerRef": {
            "state": "known",
            "alias": "app"
          },
          "recordType": "A",
          "proxied": true,
          "modifiedAt": 900,
          "matchingQueryIndexes": [],
          "unresolvedQueryIndexes": []
        },
        {
          "alias": "r_a2",
          "ownerRef": {
            "state": "known",
            "alias": "app"
          },
          "recordType": "A",
          "proxied": false,
          "modifiedAt": null,
          "matchingQueryIndexes": [],
          "unresolvedQueryIndexes": []
        },
        {
          "alias": "r_unknown_owner",
          "ownerRef": {
            "state": "unknown"
          },
          "recordType": "AAAA",
          "proxied": null,
          "modifiedAt": 950,
          "matchingQueryIndexes": [],
          "unresolvedQueryIndexes": [
            0
          ]
        },
        {
          "alias": "r_unknown_type",
          "ownerRef": {
            "state": "known",
            "alias": "mail"
          },
          "recordType": "unknown",
          "proxied": false,
          "modifiedAt": null,
          "matchingQueryIndexes": [],
          "unresolvedQueryIndexes": [
            1
          ]
        },
        {
          "alias": "r_z",
          "ownerRef": {
            "state": "known",
            "alias": "z"
          },
          "recordType": "NS",
          "proxied": false,
          "modifiedAt": 850,
          "matchingQueryIndexes": [],
          "unresolvedQueryIndexes": []
        }
      ],
      "zoneState": "unavailable",
      "zone": {
        "status": "unknown",
        "paused": null
      },
      "dnssecState": "complete",
      "dnssecStatus": "error",
      "secondaryState": "partial",
      "secondary": {
        "state": "configured",
        "peerCount": 0,
        "checkedAt": null
      },
      "counts": {
        "selectedQueries": 2,
        "presentQueries": 0,
        "noMatchQueries": 0,
        "unknownQueries": 2,
        "determinateQueries": 0,
        "suppliedRecords": 5,
        "matchedRecords": 0,
        "unresolvedRecords": 2,
        "unusedRecords": 3,
        "unknownOwnerReferences": 1,
        "unknownRecordTypes": 1,
        "unknownProxiedFlags": 1,
        "unknownModifiedTimes": 2
      },
      "coverage": {
        "state": "partial",
        "queryResolutionFraction": 0
      },
      "noMatchSharePercent": null
    }
  }
];

export const legacyNames = [
  "stripe_card_cancellation_verifier",
  "pd_incident_context",
  "cf_dns_incident_triage"
];
