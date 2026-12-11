// Hand-computed synthetic observations and expected results. Shared by the
// candidate transport tests and final production installation matrix.
// Expected findings are literals; no analyzer is imported to construct them.
export const scoredCases = [
  {
    "name": "stripe_issuing_evidence_chain_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_issuing_evidence_chain",
      "disputesState": "complete",
      "transactionsState": "complete",
      "authorizationsState": "complete",
      "disputes": [
        {
          "alias": "e",
          "transaction": {
            "state": "known",
            "alias": "tx_missing"
          },
          "createdAt": null
        },
        {
          "alias": "d",
          "transaction": {
            "state": "known",
            "alias": "tx_gap"
          },
          "createdAt": 950
        },
        {
          "alias": "c",
          "transaction": {
            "state": "known",
            "alias": "tx_bad"
          },
          "createdAt": 850
        },
        {
          "alias": "b",
          "transaction": {
            "state": "known",
            "alias": "tx_shared"
          },
          "createdAt": 950
        },
        {
          "alias": "a",
          "transaction": {
            "state": "known",
            "alias": "tx_shared"
          },
          "createdAt": 900
        }
      ],
      "transactions": [
        {
          "requestedAlias": "tx_unused",
          "result": "found",
          "returnedAlias": "tx_unused",
          "authorization": {
            "state": "known",
            "alias": "auth_unused"
          },
          "createdAt": null
        },
        {
          "requestedAlias": "tx_shared",
          "result": "found",
          "returnedAlias": "tx_shared",
          "authorization": {
            "state": "known",
            "alias": "auth_shared"
          },
          "createdAt": 800
        },
        {
          "requestedAlias": "tx_gap",
          "result": "found",
          "returnedAlias": "tx_gap",
          "authorization": {
            "state": "none"
          },
          "createdAt": 800
        },
        {
          "requestedAlias": "tx_bad",
          "result": "found",
          "returnedAlias": "tx_wrong",
          "authorization": {
            "state": "known",
            "alias": "auth_decoy"
          },
          "createdAt": 700
        }
      ],
      "authorizations": [
        {
          "requestedAlias": "auth_unused",
          "result": "found",
          "returnedAlias": "auth_unused",
          "createdAt": 500,
          "approved": null
        },
        {
          "requestedAlias": "auth_shared",
          "result": "found",
          "returnedAlias": "auth_shared",
          "createdAt": 700,
          "approved": false
        },
        {
          "requestedAlias": "auth_decoy",
          "result": "found",
          "returnedAlias": "auth_decoy",
          "createdAt": 600,
          "approved": true
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 0.8
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 1000,
        "basis": "supplied_issuing_evidence_chain",
        "disputesState": "complete",
        "transactionsState": "complete",
        "authorizationsState": "complete",
        "disputes": [
          {
            "alias": "a",
            "transaction": {
              "state": "known",
              "alias": "tx_shared"
            },
            "createdAt": 900,
            "createdOffsetSeconds": -100,
            "transactionLink": {
              "state": "supported",
              "reason": "matched",
              "requestedAlias": "tx_shared"
            },
            "authorizationLink": {
              "state": "supported",
              "reason": "matched",
              "requestedAlias": "auth_shared"
            },
            "classification": "supported",
            "disputeMinusTransactionSeconds": 100,
            "transactionMinusAuthorizationSeconds": 100
          },
          {
            "alias": "b",
            "transaction": {
              "state": "known",
              "alias": "tx_shared"
            },
            "createdAt": 950,
            "createdOffsetSeconds": -50,
            "transactionLink": {
              "state": "supported",
              "reason": "matched",
              "requestedAlias": "tx_shared"
            },
            "authorizationLink": {
              "state": "supported",
              "reason": "matched",
              "requestedAlias": "auth_shared"
            },
            "classification": "supported",
            "disputeMinusTransactionSeconds": 150,
            "transactionMinusAuthorizationSeconds": 100
          },
          {
            "alias": "c",
            "transaction": {
              "state": "known",
              "alias": "tx_bad"
            },
            "createdAt": 850,
            "createdOffsetSeconds": -150,
            "transactionLink": {
              "state": "gap_or_mismatch",
              "reason": "identity_mismatch",
              "requestedAlias": "tx_bad"
            },
            "authorizationLink": {
              "state": "unknown",
              "reason": "transaction_not_matched",
              "requestedAlias": null
            },
            "classification": "gap_or_mismatch",
            "disputeMinusTransactionSeconds": null,
            "transactionMinusAuthorizationSeconds": null
          },
          {
            "alias": "d",
            "transaction": {
              "state": "known",
              "alias": "tx_gap"
            },
            "createdAt": 950,
            "createdOffsetSeconds": -50,
            "transactionLink": {
              "state": "supported",
              "reason": "matched",
              "requestedAlias": "tx_gap"
            },
            "authorizationLink": {
              "state": "gap_or_mismatch",
              "reason": "reference_none",
              "requestedAlias": null
            },
            "classification": "gap_or_mismatch",
            "disputeMinusTransactionSeconds": 150,
            "transactionMinusAuthorizationSeconds": null
          },
          {
            "alias": "e",
            "transaction": {
              "state": "known",
              "alias": "tx_missing"
            },
            "createdAt": null,
            "createdOffsetSeconds": null,
            "transactionLink": {
              "state": "unknown",
              "reason": "lookup_missing",
              "requestedAlias": "tx_missing"
            },
            "authorizationLink": {
              "state": "unknown",
              "reason": "transaction_not_matched",
              "requestedAlias": null
            },
            "classification": "unknown",
            "disputeMinusTransactionSeconds": null,
            "transactionMinusAuthorizationSeconds": null
          }
        ],
        "transactions": [
          {
            "requestedAlias": "tx_bad",
            "result": "found",
            "returnedAlias": "tx_wrong",
            "authorization": {
              "state": "known",
              "alias": "auth_decoy"
            },
            "createdAt": 700,
            "createdOffsetSeconds": -300,
            "requestedByDisputes": [
              "c"
            ]
          },
          {
            "requestedAlias": "tx_gap",
            "result": "found",
            "returnedAlias": "tx_gap",
            "authorization": {
              "state": "none"
            },
            "createdAt": 800,
            "createdOffsetSeconds": -200,
            "requestedByDisputes": [
              "d"
            ]
          },
          {
            "requestedAlias": "tx_shared",
            "result": "found",
            "returnedAlias": "tx_shared",
            "authorization": {
              "state": "known",
              "alias": "auth_shared"
            },
            "createdAt": 800,
            "createdOffsetSeconds": -200,
            "requestedByDisputes": [
              "a",
              "b"
            ]
          },
          {
            "requestedAlias": "tx_unused",
            "result": "found",
            "returnedAlias": "tx_unused",
            "authorization": {
              "state": "known",
              "alias": "auth_unused"
            },
            "createdAt": null,
            "createdOffsetSeconds": null,
            "requestedByDisputes": []
          }
        ],
        "authorizations": [
          {
            "requestedAlias": "auth_decoy",
            "result": "found",
            "returnedAlias": "auth_decoy",
            "createdAt": 600,
            "approved": true,
            "createdOffsetSeconds": -400,
            "referencedByTransactions": [
              "tx_bad"
            ],
            "requestedByDisputes": []
          },
          {
            "requestedAlias": "auth_shared",
            "result": "found",
            "returnedAlias": "auth_shared",
            "createdAt": 700,
            "approved": false,
            "createdOffsetSeconds": -300,
            "referencedByTransactions": [
              "tx_shared"
            ],
            "requestedByDisputes": [
              "a",
              "b"
            ]
          },
          {
            "requestedAlias": "auth_unused",
            "result": "found",
            "returnedAlias": "auth_unused",
            "createdAt": 500,
            "approved": null,
            "createdOffsetSeconds": -500,
            "referencedByTransactions": [
              "tx_unused"
            ],
            "requestedByDisputes": []
          }
        ],
        "counts": {
          "selectedDisputes": 5,
          "transactionLookups": 4,
          "authorizationLookups": 3,
          "supportedChains": 2,
          "gapOrMismatchChains": 2,
          "unknownChains": 1,
          "determinableChains": 4,
          "supportedTransactionLinks": 3,
          "gapOrMismatchTransactionLinks": 1,
          "unknownTransactionLinks": 1,
          "supportedAuthorizationLinks": 2,
          "gapOrMismatchAuthorizationLinks": 1,
          "unknownAuthorizationLinks": 2,
          "unusedTransactionLookups": 1,
          "unusedAuthorizationLookups": 2
        },
        "coverage": {
          "state": "partial",
          "chainResolutionFraction": 0.8
        },
        "gapOrMismatchSharePercent": 50
      }
    }
  },
  {
    "name": "vercel_release_target_reference_snapshot",
    "args": {
      "scopeAlias": "sample",
      "projectAlias": "project",
      "capturedAt": 1000,
      "basis": "supplied_release_target_references",
      "releaseEnabled": false,
      "releaseUpdatedAt": 900,
      "currentStage": {
        "state": "known",
        "alias": "missing_stage"
      },
      "stages": {
        "state": "complete",
        "records": [
          {
            "alias": "c",
            "target": {
              "state": "unknown"
            },
            "trafficPercent": null,
            "status": "unknown"
          },
          {
            "alias": "b",
            "target": {
              "state": "known",
              "alias": "deploy_bad"
            },
            "trafficPercent": 50,
            "status": "pending"
          },
          {
            "alias": "a",
            "target": {
              "state": "known",
              "alias": "deploy_ok"
            },
            "trafficPercent": 0,
            "status": "active"
          }
        ]
      },
      "aliases": {
        "state": "partial",
        "records": [
          {
            "alias": "c",
            "target": {
              "state": "known",
              "alias": "deploy_missing"
            },
            "createdAt": 950
          },
          {
            "alias": "b",
            "target": {
              "state": "none"
            },
            "createdAt": null
          },
          {
            "alias": "a",
            "target": {
              "state": "known",
              "alias": "deploy_ok"
            },
            "createdAt": 900
          }
        ]
      },
      "deployments": {
        "state": "complete",
        "records": [
          {
            "requestedAlias": "deploy_unused",
            "outcome": "found",
            "returnedAlias": "deploy_unused",
            "status": "unknown",
            "createdAt": null
          },
          {
            "requestedAlias": "deploy_ok",
            "outcome": "found",
            "returnedAlias": "deploy_ok",
            "status": "ready",
            "createdAt": 700
          },
          {
            "requestedAlias": "deploy_bad",
            "outcome": "found",
            "returnedAlias": "deploy_wrong",
            "status": "error",
            "createdAt": 800
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 0.6666666666666666
      },
      "findings": {
        "scopeAlias": "sample",
        "projectAlias": "project",
        "capturedAt": 1000,
        "basis": "supplied_release_target_references",
        "releaseEnabled": false,
        "releaseUpdatedAt": 900,
        "currentStage": {
          "state": "known",
          "alias": "missing_stage"
        },
        "stages": {
          "state": "complete",
          "records": [
            {
              "alias": "a",
              "target": {
                "state": "known",
                "alias": "deploy_ok"
              },
              "trafficPercent": 0,
              "status": "active",
              "deploymentIndex": 1,
              "classification": "supported",
              "reason": "identity_matched"
            },
            {
              "alias": "b",
              "target": {
                "state": "known",
                "alias": "deploy_bad"
              },
              "trafficPercent": 50,
              "status": "pending",
              "deploymentIndex": 0,
              "classification": "gap_or_mismatch",
              "reason": "identity_mismatch"
            },
            {
              "alias": "c",
              "target": {
                "state": "unknown"
              },
              "trafficPercent": null,
              "status": "unknown",
              "deploymentIndex": null,
              "classification": "unknown",
              "reason": "reference_unknown"
            }
          ]
        },
        "aliases": {
          "state": "partial",
          "records": [
            {
              "alias": "a",
              "target": {
                "state": "known",
                "alias": "deploy_ok"
              },
              "createdAt": 900,
              "deploymentIndex": 1,
              "classification": "supported",
              "reason": "identity_matched"
            },
            {
              "alias": "b",
              "target": {
                "state": "none"
              },
              "createdAt": null,
              "deploymentIndex": null,
              "classification": "gap_or_mismatch",
              "reason": "reference_absent"
            },
            {
              "alias": "c",
              "target": {
                "state": "known",
                "alias": "deploy_missing"
              },
              "createdAt": 950,
              "deploymentIndex": null,
              "classification": "unknown",
              "reason": "lookup_not_supplied"
            }
          ]
        },
        "deployments": {
          "state": "complete",
          "records": [
            {
              "requestedAlias": "deploy_bad",
              "outcome": "found",
              "returnedAlias": "deploy_wrong",
              "status": "error",
              "createdAt": 800,
              "stageIndexes": [
                1
              ],
              "aliasIndexes": []
            },
            {
              "requestedAlias": "deploy_ok",
              "outcome": "found",
              "returnedAlias": "deploy_ok",
              "status": "ready",
              "createdAt": 700,
              "stageIndexes": [
                0
              ],
              "aliasIndexes": [
                0
              ]
            },
            {
              "requestedAlias": "deploy_unused",
              "outcome": "found",
              "returnedAlias": "deploy_unused",
              "status": "unknown",
              "createdAt": null,
              "stageIndexes": [],
              "aliasIndexes": []
            }
          ]
        },
        "currentStageResolution": {
          "stageIndex": null,
          "classification": "not_in_supplied_configuration",
          "trafficPercent": null
        },
        "counts": {
          "selectedStageReferences": 3,
          "supportedStageReferences": 1,
          "gapOrMismatchStageReferences": 1,
          "unknownStageReferences": 1,
          "determinateStageReferences": 2,
          "selectedAliasReferences": 3,
          "supportedAliasReferences": 1,
          "gapOrMismatchAliasReferences": 1,
          "unknownAliasReferences": 1,
          "determinateAliasReferences": 2,
          "selectedReferences": 6,
          "supportedReferences": 2,
          "gapOrMismatchReferences": 2,
          "unknownReferences": 2,
          "determinateReferences": 4,
          "suppliedDeployments": 3,
          "usedDeployments": 2,
          "unusedDeployments": 1
        },
        "coverage": {
          "state": "partial",
          "referenceResolutionFraction": 0.6666666666666666
        },
        "gapOrMismatchSharePercent": 50
      }
    }
  },
  {
    "name": "cf_bgp_prefix_event_association_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_exact_prefix_event_associations",
      "selectionState": "complete",
      "selectedPrefixes": [
        "d",
        "b",
        "a",
        "c"
      ],
      "announcementsState": "complete",
      "announcements": [
        {
          "announcementAlias": "ann_z",
          "prefixRef": {
            "state": "known",
            "alias": "z"
          }
        },
        {
          "announcementAlias": "ann_unknown",
          "prefixRef": {
            "state": "unknown"
          }
        },
        {
          "announcementAlias": "ann_a2",
          "prefixRef": {
            "state": "known",
            "alias": "a"
          }
        },
        {
          "announcementAlias": "ann_a",
          "prefixRef": {
            "state": "known",
            "alias": "a"
          }
        }
      ],
      "hijacksState": "complete",
      "hijacks": [
        {
          "eventAlias": "h_z",
          "prefixRef": {
            "state": "known",
            "alias": "z"
          },
          "observedAt": null
        },
        {
          "eventAlias": "h_b",
          "prefixRef": {
            "state": "known",
            "alias": "b"
          },
          "observedAt": 900
        },
        {
          "eventAlias": "h_a",
          "prefixRef": {
            "state": "known",
            "alias": "a"
          },
          "observedAt": null
        }
      ],
      "leaksState": "complete",
      "leaks": [
        {
          "eventAlias": "l_z",
          "prefixRef": {
            "state": "known",
            "alias": "z"
          },
          "observedAt": 1100
        },
        {
          "eventAlias": "l_a",
          "prefixRef": {
            "state": "known",
            "alias": "a"
          },
          "observedAt": 950
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 1
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 1000,
        "basis": "supplied_exact_prefix_event_associations",
        "selectionState": "complete",
        "announcementsState": "complete",
        "hijacksState": "complete",
        "leaksState": "complete",
        "prefixes": [
          {
            "alias": "a",
            "announcementIndexes": [
              0,
              1
            ],
            "hijackIndexes": [
              0
            ],
            "leakIndexes": [
              0
            ],
            "classification": "observed_match",
            "reason": "matching_both_event_families"
          },
          {
            "alias": "b",
            "announcementIndexes": [],
            "hijackIndexes": [
              1
            ],
            "leakIndexes": [],
            "classification": "observed_match",
            "reason": "matching_hijack_events"
          },
          {
            "alias": "c",
            "announcementIndexes": [],
            "hijackIndexes": [],
            "leakIndexes": [],
            "classification": "no_match_in_supplied_set",
            "reason": "complete_event_sets_without_match"
          },
          {
            "alias": "d",
            "announcementIndexes": [],
            "hijackIndexes": [],
            "leakIndexes": [],
            "classification": "no_match_in_supplied_set",
            "reason": "complete_event_sets_without_match"
          }
        ],
        "announcements": [
          {
            "announcementAlias": "ann_a",
            "prefixRef": {
              "state": "known",
              "alias": "a"
            },
            "prefixIndex": 0
          },
          {
            "announcementAlias": "ann_a2",
            "prefixRef": {
              "state": "known",
              "alias": "a"
            },
            "prefixIndex": 0
          },
          {
            "announcementAlias": "ann_unknown",
            "prefixRef": {
              "state": "unknown"
            },
            "prefixIndex": null
          },
          {
            "announcementAlias": "ann_z",
            "prefixRef": {
              "state": "known",
              "alias": "z"
            },
            "prefixIndex": null
          }
        ],
        "hijacks": [
          {
            "eventAlias": "h_a",
            "prefixRef": {
              "state": "known",
              "alias": "a"
            },
            "observedAt": null,
            "prefixIndex": 0
          },
          {
            "eventAlias": "h_b",
            "prefixRef": {
              "state": "known",
              "alias": "b"
            },
            "observedAt": 900,
            "prefixIndex": 1
          },
          {
            "eventAlias": "h_z",
            "prefixRef": {
              "state": "known",
              "alias": "z"
            },
            "observedAt": null,
            "prefixIndex": null
          }
        ],
        "leaks": [
          {
            "eventAlias": "l_a",
            "prefixRef": {
              "state": "known",
              "alias": "a"
            },
            "observedAt": 950,
            "prefixIndex": 0
          },
          {
            "eventAlias": "l_z",
            "prefixRef": {
              "state": "known",
              "alias": "z"
            },
            "observedAt": 1100,
            "prefixIndex": null
          }
        ],
        "counts": {
          "selectedPrefixes": 4,
          "prefixesWithAnnouncements": 1,
          "observedMatchPrefixes": 2,
          "noMatchPrefixes": 2,
          "unknownPrefixes": 0,
          "determinatePrefixes": 4,
          "suppliedAnnouncements": 4,
          "usedAnnouncements": 2,
          "unusedAnnouncements": 2,
          "suppliedHijacks": 3,
          "usedHijacks": 2,
          "unusedHijacks": 1,
          "suppliedLeaks": 2,
          "usedLeaks": 1,
          "unusedLeaks": 1,
          "unknownAnnouncementReferences": 1,
          "unknownHijackReferences": 0,
          "unknownLeakReferences": 0,
          "unknownHijackTimes": 2,
          "unknownLeakTimes": 0
        },
        "coverage": {
          "state": "partial",
          "determinatePrefixFraction": 1
        },
        "observedAssociationSharePercent": 50
      }
    }
  }
];

export const unscoredCases = [
  {
    "name": "stripe_issuing_evidence_chain_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_issuing_evidence_chain",
      "disputesState": "complete",
      "transactionsState": "complete",
      "authorizationsState": "partial",
      "disputes": [
        {
          "alias": "f",
          "transaction": {
            "state": "unknown"
          },
          "createdAt": 900
        },
        {
          "alias": "e",
          "transaction": {
            "state": "known",
            "alias": "tx_missing"
          },
          "createdAt": 950
        }
      ],
      "transactions": [
        {
          "requestedAlias": "tx_unused",
          "result": "found",
          "returnedAlias": "tx_unused",
          "authorization": {
            "state": "known",
            "alias": "auth_unused"
          },
          "createdAt": null
        },
        {
          "requestedAlias": "tx_shared",
          "result": "found",
          "returnedAlias": "tx_shared",
          "authorization": {
            "state": "known",
            "alias": "auth_shared"
          },
          "createdAt": 800
        },
        {
          "requestedAlias": "tx_gap",
          "result": "found",
          "returnedAlias": "tx_gap",
          "authorization": {
            "state": "none"
          },
          "createdAt": 800
        },
        {
          "requestedAlias": "tx_bad",
          "result": "found",
          "returnedAlias": "tx_wrong",
          "authorization": {
            "state": "known",
            "alias": "auth_decoy"
          },
          "createdAt": 700
        }
      ],
      "authorizations": [
        {
          "requestedAlias": "auth_unused",
          "result": "found",
          "returnedAlias": "auth_unused",
          "createdAt": 500,
          "approved": null
        },
        {
          "requestedAlias": "auth_shared",
          "result": "found",
          "returnedAlias": "auth_shared",
          "createdAt": 700,
          "approved": false
        },
        {
          "requestedAlias": "auth_decoy",
          "result": "found",
          "returnedAlias": "auth_decoy",
          "createdAt": 600,
          "approved": true
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_issuing_evidence_chain",
      "disputesState": "complete",
      "transactionsState": "complete",
      "authorizationsState": "partial",
      "disputes": [
        {
          "alias": "e",
          "transaction": {
            "state": "known",
            "alias": "tx_missing"
          },
          "createdAt": 950,
          "createdOffsetSeconds": -50,
          "transactionLink": {
            "state": "unknown",
            "reason": "lookup_missing",
            "requestedAlias": "tx_missing"
          },
          "authorizationLink": {
            "state": "unknown",
            "reason": "transaction_not_matched",
            "requestedAlias": null
          },
          "classification": "unknown",
          "disputeMinusTransactionSeconds": null,
          "transactionMinusAuthorizationSeconds": null
        },
        {
          "alias": "f",
          "transaction": {
            "state": "unknown"
          },
          "createdAt": 900,
          "createdOffsetSeconds": -100,
          "transactionLink": {
            "state": "unknown",
            "reason": "reference_unknown",
            "requestedAlias": null
          },
          "authorizationLink": {
            "state": "unknown",
            "reason": "transaction_not_matched",
            "requestedAlias": null
          },
          "classification": "unknown",
          "disputeMinusTransactionSeconds": null,
          "transactionMinusAuthorizationSeconds": null
        }
      ],
      "transactions": [
        {
          "requestedAlias": "tx_bad",
          "result": "found",
          "returnedAlias": "tx_wrong",
          "authorization": {
            "state": "known",
            "alias": "auth_decoy"
          },
          "createdAt": 700,
          "createdOffsetSeconds": -300,
          "requestedByDisputes": []
        },
        {
          "requestedAlias": "tx_gap",
          "result": "found",
          "returnedAlias": "tx_gap",
          "authorization": {
            "state": "none"
          },
          "createdAt": 800,
          "createdOffsetSeconds": -200,
          "requestedByDisputes": []
        },
        {
          "requestedAlias": "tx_shared",
          "result": "found",
          "returnedAlias": "tx_shared",
          "authorization": {
            "state": "known",
            "alias": "auth_shared"
          },
          "createdAt": 800,
          "createdOffsetSeconds": -200,
          "requestedByDisputes": []
        },
        {
          "requestedAlias": "tx_unused",
          "result": "found",
          "returnedAlias": "tx_unused",
          "authorization": {
            "state": "known",
            "alias": "auth_unused"
          },
          "createdAt": null,
          "createdOffsetSeconds": null,
          "requestedByDisputes": []
        }
      ],
      "authorizations": [
        {
          "requestedAlias": "auth_decoy",
          "result": "found",
          "returnedAlias": "auth_decoy",
          "createdAt": 600,
          "approved": true,
          "createdOffsetSeconds": -400,
          "referencedByTransactions": [
            "tx_bad"
          ],
          "requestedByDisputes": []
        },
        {
          "requestedAlias": "auth_shared",
          "result": "found",
          "returnedAlias": "auth_shared",
          "createdAt": 700,
          "approved": false,
          "createdOffsetSeconds": -300,
          "referencedByTransactions": [
            "tx_shared"
          ],
          "requestedByDisputes": []
        },
        {
          "requestedAlias": "auth_unused",
          "result": "found",
          "returnedAlias": "auth_unused",
          "createdAt": 500,
          "approved": null,
          "createdOffsetSeconds": -500,
          "referencedByTransactions": [
            "tx_unused"
          ],
          "requestedByDisputes": []
        }
      ],
      "counts": {
        "selectedDisputes": 2,
        "transactionLookups": 4,
        "authorizationLookups": 3,
        "supportedChains": 0,
        "gapOrMismatchChains": 0,
        "unknownChains": 2,
        "determinableChains": 0,
        "supportedTransactionLinks": 0,
        "gapOrMismatchTransactionLinks": 0,
        "unknownTransactionLinks": 2,
        "supportedAuthorizationLinks": 0,
        "gapOrMismatchAuthorizationLinks": 0,
        "unknownAuthorizationLinks": 2,
        "unusedTransactionLookups": 4,
        "unusedAuthorizationLookups": 3
      },
      "coverage": {
        "state": "partial",
        "chainResolutionFraction": 0
      },
      "gapOrMismatchSharePercent": null
    }
  },
  {
    "name": "vercel_release_target_reference_snapshot",
    "args": {
      "scopeAlias": "sample",
      "projectAlias": "project",
      "capturedAt": 1000,
      "basis": "supplied_release_target_references",
      "releaseEnabled": false,
      "releaseUpdatedAt": 900,
      "currentStage": {
        "state": "known",
        "alias": "c"
      },
      "stages": {
        "state": "partial",
        "records": [
          {
            "alias": "c",
            "target": {
              "state": "unknown"
            },
            "trafficPercent": 0,
            "status": "active"
          }
        ]
      },
      "aliases": {
        "state": "complete",
        "records": [
          {
            "alias": "b",
            "target": {
              "state": "unknown"
            },
            "createdAt": 950
          },
          {
            "alias": "a",
            "target": {
              "state": "known",
              "alias": "deploy_missing"
            },
            "createdAt": 900
          }
        ]
      },
      "deployments": {
        "state": "complete",
        "records": [
          {
            "requestedAlias": "deploy_unused",
            "outcome": "found",
            "returnedAlias": "deploy_unused",
            "status": "unknown",
            "createdAt": null
          },
          {
            "requestedAlias": "deploy_ok",
            "outcome": "found",
            "returnedAlias": "deploy_ok",
            "status": "ready",
            "createdAt": 700
          },
          {
            "requestedAlias": "deploy_bad",
            "outcome": "found",
            "returnedAlias": "deploy_wrong",
            "status": "error",
            "createdAt": 800
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "projectAlias": "project",
      "capturedAt": 1000,
      "basis": "supplied_release_target_references",
      "releaseEnabled": false,
      "releaseUpdatedAt": 900,
      "currentStage": {
        "state": "known",
        "alias": "c"
      },
      "stages": {
        "state": "partial",
        "records": [
          {
            "alias": "c",
            "target": {
              "state": "unknown"
            },
            "trafficPercent": 0,
            "status": "active",
            "deploymentIndex": null,
            "classification": "unknown",
            "reason": "reference_unknown"
          }
        ]
      },
      "aliases": {
        "state": "complete",
        "records": [
          {
            "alias": "a",
            "target": {
              "state": "known",
              "alias": "deploy_missing"
            },
            "createdAt": 900,
            "deploymentIndex": null,
            "classification": "unknown",
            "reason": "lookup_not_supplied"
          },
          {
            "alias": "b",
            "target": {
              "state": "unknown"
            },
            "createdAt": 950,
            "deploymentIndex": null,
            "classification": "unknown",
            "reason": "reference_unknown"
          }
        ]
      },
      "deployments": {
        "state": "complete",
        "records": [
          {
            "requestedAlias": "deploy_bad",
            "outcome": "found",
            "returnedAlias": "deploy_wrong",
            "status": "error",
            "createdAt": 800,
            "stageIndexes": [],
            "aliasIndexes": []
          },
          {
            "requestedAlias": "deploy_ok",
            "outcome": "found",
            "returnedAlias": "deploy_ok",
            "status": "ready",
            "createdAt": 700,
            "stageIndexes": [],
            "aliasIndexes": []
          },
          {
            "requestedAlias": "deploy_unused",
            "outcome": "found",
            "returnedAlias": "deploy_unused",
            "status": "unknown",
            "createdAt": null,
            "stageIndexes": [],
            "aliasIndexes": []
          }
        ]
      },
      "currentStageResolution": {
        "stageIndex": 0,
        "classification": "stage_observed",
        "trafficPercent": 0
      },
      "counts": {
        "selectedStageReferences": 1,
        "supportedStageReferences": 0,
        "gapOrMismatchStageReferences": 0,
        "unknownStageReferences": 1,
        "determinateStageReferences": 0,
        "selectedAliasReferences": 2,
        "supportedAliasReferences": 0,
        "gapOrMismatchAliasReferences": 0,
        "unknownAliasReferences": 2,
        "determinateAliasReferences": 0,
        "selectedReferences": 3,
        "supportedReferences": 0,
        "gapOrMismatchReferences": 0,
        "unknownReferences": 3,
        "determinateReferences": 0,
        "suppliedDeployments": 3,
        "usedDeployments": 0,
        "unusedDeployments": 3
      },
      "coverage": {
        "state": "partial",
        "referenceResolutionFraction": 0
      },
      "gapOrMismatchSharePercent": null
    }
  },
  {
    "name": "cf_bgp_prefix_event_association_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_exact_prefix_event_associations",
      "selectionState": "complete",
      "selectedPrefixes": [
        "d",
        "b",
        "a",
        "c"
      ],
      "announcementsState": "complete",
      "announcements": [
        {
          "announcementAlias": "ann_z",
          "prefixRef": {
            "state": "known",
            "alias": "z"
          }
        },
        {
          "announcementAlias": "ann_unknown",
          "prefixRef": {
            "state": "unknown"
          }
        },
        {
          "announcementAlias": "ann_a2",
          "prefixRef": {
            "state": "known",
            "alias": "a"
          }
        },
        {
          "announcementAlias": "ann_a",
          "prefixRef": {
            "state": "known",
            "alias": "a"
          }
        }
      ],
      "hijacksState": "partial",
      "hijacks": [
        {
          "eventAlias": "h_z",
          "prefixRef": {
            "state": "known",
            "alias": "z"
          },
          "observedAt": null
        },
        {
          "eventAlias": "h_unknown",
          "prefixRef": {
            "state": "unknown"
          },
          "observedAt": 900
        }
      ],
      "leaksState": "unavailable",
      "leaks": []
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_exact_prefix_event_associations",
      "selectionState": "complete",
      "announcementsState": "complete",
      "hijacksState": "partial",
      "leaksState": "unavailable",
      "prefixes": [
        {
          "alias": "a",
          "announcementIndexes": [
            0,
            1
          ],
          "hijackIndexes": [],
          "leakIndexes": [],
          "classification": "unknown",
          "reason": "incomplete_event_sources_and_unknown_references"
        },
        {
          "alias": "b",
          "announcementIndexes": [],
          "hijackIndexes": [],
          "leakIndexes": [],
          "classification": "unknown",
          "reason": "incomplete_event_sources_and_unknown_references"
        },
        {
          "alias": "c",
          "announcementIndexes": [],
          "hijackIndexes": [],
          "leakIndexes": [],
          "classification": "unknown",
          "reason": "incomplete_event_sources_and_unknown_references"
        },
        {
          "alias": "d",
          "announcementIndexes": [],
          "hijackIndexes": [],
          "leakIndexes": [],
          "classification": "unknown",
          "reason": "incomplete_event_sources_and_unknown_references"
        }
      ],
      "announcements": [
        {
          "announcementAlias": "ann_a",
          "prefixRef": {
            "state": "known",
            "alias": "a"
          },
          "prefixIndex": 0
        },
        {
          "announcementAlias": "ann_a2",
          "prefixRef": {
            "state": "known",
            "alias": "a"
          },
          "prefixIndex": 0
        },
        {
          "announcementAlias": "ann_unknown",
          "prefixRef": {
            "state": "unknown"
          },
          "prefixIndex": null
        },
        {
          "announcementAlias": "ann_z",
          "prefixRef": {
            "state": "known",
            "alias": "z"
          },
          "prefixIndex": null
        }
      ],
      "hijacks": [
        {
          "eventAlias": "h_unknown",
          "prefixRef": {
            "state": "unknown"
          },
          "observedAt": 900,
          "prefixIndex": null
        },
        {
          "eventAlias": "h_z",
          "prefixRef": {
            "state": "known",
            "alias": "z"
          },
          "observedAt": null,
          "prefixIndex": null
        }
      ],
      "leaks": [],
      "counts": {
        "selectedPrefixes": 4,
        "prefixesWithAnnouncements": 1,
        "observedMatchPrefixes": 0,
        "noMatchPrefixes": 0,
        "unknownPrefixes": 4,
        "determinatePrefixes": 0,
        "suppliedAnnouncements": 4,
        "usedAnnouncements": 2,
        "unusedAnnouncements": 2,
        "suppliedHijacks": 2,
        "usedHijacks": 0,
        "unusedHijacks": 2,
        "suppliedLeaks": 0,
        "usedLeaks": 0,
        "unusedLeaks": 0,
        "unknownAnnouncementReferences": 1,
        "unknownHijackReferences": 1,
        "unknownLeakReferences": 0,
        "unknownHijackTimes": 1,
        "unknownLeakTimes": 0
      },
      "coverage": {
        "state": "partial",
        "determinatePrefixFraction": 0
      },
      "observedAssociationSharePercent": null
    }
  }
];

export const legacyNames = [
  "stripe_transaction_dispute_evidence_chain",
  "vercel_canary_rollback_context",
  "cf_bgp_anomaly_investigation"
];
