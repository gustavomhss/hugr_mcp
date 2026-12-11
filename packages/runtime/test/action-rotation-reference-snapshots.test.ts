import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";

const fixture=fileURLToPath(new URL("./action-rotation-reference-fixture-server.ts",import.meta.url));
const cases:SnapshotCase[]=[
  {
    "name": "aws_iam_action_pattern_snapshot",
    "args": {
      "scopeAlias": "selected_scope",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_action_statements_and_candidate_actions",
      "statements": [
        {
          "alias": "z_unknown_deny",
          "effect": "Deny",
          "actionPatterns": null
        },
        {
          "alias": "c_deny",
          "effect": "Deny",
          "actionPatterns": [
            "s3:Get?bject",
            "iam:Delete*"
          ]
        },
        {
          "alias": "b_allow",
          "effect": "Allow",
          "actionPatterns": [
            "s3:Get*",
            "iam:PassRole",
            "IAM:*Role",
            "iam:Get*"
          ]
        },
        {
          "alias": "a_allow",
          "effect": "Allow",
          "actionPatterns": [
            "ec2:Describe*"
          ]
        }
      ],
      "candidateActions": [
        "s3:GetObject",
        "IAM:GetRole",
        "iam:DeleteUser",
        "ec2:DescribeInstances",
        "lambda:InvokeFunction",
        "iam:PassRole"
      ]
    },
    "expected": {
      "decision": {
        "verdict": "partial_action_pattern_observations",
        "headline": "4 / 6 determinate supplied candidate actions have an observed Allow Action-pattern match; 2 have observed Deny matches.",
        "score": 66.67,
        "score_semantics": "Supplied candidate actions with an observed Allow Action-pattern match / candidates with a determinate Allow match state (%), rounded to two decimals; unknown states are excluded. This is pattern matching, not effective permissions or risk.",
        "confidence": 1,
        "counts": {
          "candidates": 6,
          "statements": 4,
          "knownStatements": 3,
          "unknownStatements": 1,
          "allowMatched": 4,
          "allowNotMatched": 2,
          "allowUnknown": 0,
          "allowKnown": 6,
          "denyMatched": 2,
          "denyNotMatched": 0,
          "denyUnknown": 4,
          "denyKnown": 2,
          "bothMatched": 1
        },
        "rationale": [
          "Allow and Deny witnesses remain independent; resources, conditions, principals, NotAction and policy precedence are not evaluated.",
          "Positive matches remain known. Missing matches are unknown for partial selections or unavailable patterns of that effect.",
          "Excluding unknown Allow states can yield 100% for partial evidence. Confidence is determinate Allow states / supplied candidates, not authorization confidence."
        ]
      },
      "findings": {
        "scopeAlias": "selected_scope",
        "capturedAt": 500,
        "selectionState": "complete",
        "basis": "supplied_selected_action_statements_and_candidate_actions",
        "statements": [
          {
            "alias": "a_allow",
            "effect": "Allow",
            "actionPatterns": [
              "ec2:Describe*"
            ]
          },
          {
            "alias": "b_allow",
            "effect": "Allow",
            "actionPatterns": [
              "IAM:*Role",
              "iam:Get*",
              "iam:PassRole",
              "s3:Get*"
            ]
          },
          {
            "alias": "c_deny",
            "effect": "Deny",
            "actionPatterns": [
              "iam:Delete*",
              "s3:Get?bject"
            ]
          },
          {
            "alias": "z_unknown_deny",
            "effect": "Deny",
            "actionPatterns": null
          }
        ],
        "candidates": [
          {
            "action": "ec2:DescribeInstances",
            "allowMatchState": "matched",
            "denyMatchState": "unknown",
            "allowMatches": [
              {
                "statementAlias": "a_allow",
                "patternIndexes": [
                  0
                ]
              }
            ],
            "denyMatches": []
          },
          {
            "action": "iam:DeleteUser",
            "allowMatchState": "not_matched",
            "denyMatchState": "matched",
            "allowMatches": [],
            "denyMatches": [
              {
                "statementAlias": "c_deny",
                "patternIndexes": [
                  0
                ]
              }
            ]
          },
          {
            "action": "IAM:GetRole",
            "allowMatchState": "matched",
            "denyMatchState": "unknown",
            "allowMatches": [
              {
                "statementAlias": "b_allow",
                "patternIndexes": [
                  0,
                  1
                ]
              }
            ],
            "denyMatches": []
          },
          {
            "action": "iam:PassRole",
            "allowMatchState": "matched",
            "denyMatchState": "unknown",
            "allowMatches": [
              {
                "statementAlias": "b_allow",
                "patternIndexes": [
                  0,
                  2
                ]
              }
            ],
            "denyMatches": []
          },
          {
            "action": "lambda:InvokeFunction",
            "allowMatchState": "not_matched",
            "denyMatchState": "unknown",
            "allowMatches": [],
            "denyMatches": []
          },
          {
            "action": "s3:GetObject",
            "allowMatchState": "matched",
            "denyMatchState": "matched",
            "allowMatches": [
              {
                "statementAlias": "b_allow",
                "patternIndexes": [
                  3
                ]
              }
            ],
            "denyMatches": [
              {
                "statementAlias": "c_deny",
                "patternIndexes": [
                  1
                ]
              }
            ]
          }
        ],
        "unknownStatements": {
          "allow": [],
          "deny": [
            "z_unknown_deny"
          ]
        },
        "counts": {
          "candidates": 6,
          "statements": 4,
          "knownStatements": 3,
          "unknownStatements": 1,
          "allowMatched": 4,
          "allowNotMatched": 2,
          "allowUnknown": 0,
          "allowKnown": 6,
          "denyMatched": 2,
          "denyNotMatched": 0,
          "denyUnknown": 4,
          "denyKnown": 2,
          "bothMatched": 1
        },
        "allowMatchSharePercent": 66.67
      }
    }
  },
  {
    "name": "aws_secrets_rotation_timing_snapshot",
    "args": {
      "scopeAlias": "sample",
      "asOf": 1000,
      "selectionState": "complete",
      "basis": "supplied_rotation_timing_observations",
      "maxCompletionAgeSeconds": 100,
      "reviewHorizonSeconds": 20,
      "rows": [
        {
          "alias": "f_unknown",
          "configuration": "unknown",
          "completionState": "unknown",
          "lastCompletedAt": null,
          "deadlineState": "unknown",
          "nextDeadlineAt": null
        },
        {
          "alias": "c_future",
          "configuration": "enabled",
          "completionState": "recorded",
          "lastCompletedAt": 1001,
          "deadlineState": "recorded",
          "nextDeadlineAt": 1021
        },
        {
          "alias": "a_fresh",
          "configuration": "enabled",
          "completionState": "recorded",
          "lastCompletedAt": 900,
          "deadlineState": "recorded",
          "nextDeadlineAt": 1020
        },
        {
          "alias": "e_no_completion",
          "configuration": "disabled",
          "completionState": "none_recorded",
          "lastCompletedAt": null,
          "deadlineState": "recorded",
          "nextDeadlineAt": 999
        },
        {
          "alias": "d_no_deadline",
          "configuration": "disabled",
          "completionState": "recorded",
          "lastCompletedAt": 800,
          "deadlineState": "none_recorded",
          "nextDeadlineAt": null
        },
        {
          "alias": "b_at_assessment",
          "configuration": "unknown",
          "completionState": "recorded",
          "lastCompletedAt": 1000,
          "deadlineState": "recorded",
          "nextDeadlineAt": 1000
        }
      ]
    },
    "expected": {
      "decision": {
        "verdict": "partial_rotation_timing_observations",
        "headline": "1 / 3 comparable supplied completion records exceed the age limit.",
        "score": 33.33,
        "score_semantics": "Over-age records / supplied completion records at or before asOf (%); completion-age review only, not compliance, security or rotation-success assurance.",
        "confidence": 0.5,
        "counts": {
          "selected": 6,
          "configurationEnabled": 2,
          "configurationDisabled": 2,
          "configurationUnknown": 2,
          "ageComparable": 3,
          "ageWithinLimit": 2,
          "ageOverLimit": 1,
          "completionAfterAssessment": 1,
          "completionNoneRecorded": 1,
          "completionUnknown": 1,
          "deadlineRecorded": 4,
          "deadlinePast": 1,
          "deadlineAtAssessment": 1,
          "deadlineWithinReviewHorizon": 1,
          "deadlineBeyondReviewHorizon": 1,
          "deadlineNoneRecorded": 1,
          "deadlineUnknown": 1
        },
        "rationale": [
          "Exact age-limit equality is within the limit. Future completion records, absent records and unknown completion evidence are excluded from the age denominator and retained in findings.",
          "Configuration and recorded deadline comparisons are independent observations. Deadline equality is distinct from a past deadline; a positive review horizon includes its endpoint."
        ]
      },
      "findings": {
        "scopeAlias": "sample",
        "asOf": 1000,
        "selectionState": "complete",
        "basis": "supplied_rotation_timing_observations",
        "maxCompletionAgeSeconds": 100,
        "reviewHorizonSeconds": 20,
        "rows": [
          {
            "alias": "a_fresh",
            "configuration": "enabled",
            "completionState": "recorded",
            "lastCompletedAt": 900,
            "deadlineState": "recorded",
            "nextDeadlineAt": 1020,
            "secondsSinceCompletion": 100,
            "secondsUntilDeadline": 20,
            "completionCheck": "within_age_limit",
            "deadlineCheck": "within_review_horizon"
          },
          {
            "alias": "b_at_assessment",
            "configuration": "unknown",
            "completionState": "recorded",
            "lastCompletedAt": 1000,
            "deadlineState": "recorded",
            "nextDeadlineAt": 1000,
            "secondsSinceCompletion": 0,
            "secondsUntilDeadline": 0,
            "completionCheck": "within_age_limit",
            "deadlineCheck": "at_deadline"
          },
          {
            "alias": "c_future",
            "configuration": "enabled",
            "completionState": "recorded",
            "lastCompletedAt": 1001,
            "deadlineState": "recorded",
            "nextDeadlineAt": 1021,
            "secondsSinceCompletion": -1,
            "secondsUntilDeadline": 21,
            "completionCheck": "after_assessment",
            "deadlineCheck": "beyond_review_horizon"
          },
          {
            "alias": "d_no_deadline",
            "configuration": "disabled",
            "completionState": "recorded",
            "lastCompletedAt": 800,
            "deadlineState": "none_recorded",
            "nextDeadlineAt": null,
            "secondsSinceCompletion": 200,
            "secondsUntilDeadline": null,
            "completionCheck": "over_age_limit",
            "deadlineCheck": "none_recorded"
          },
          {
            "alias": "e_no_completion",
            "configuration": "disabled",
            "completionState": "none_recorded",
            "lastCompletedAt": null,
            "deadlineState": "recorded",
            "nextDeadlineAt": 999,
            "secondsSinceCompletion": null,
            "secondsUntilDeadline": -1,
            "completionCheck": "none_recorded",
            "deadlineCheck": "past_deadline"
          },
          {
            "alias": "f_unknown",
            "configuration": "unknown",
            "completionState": "unknown",
            "lastCompletedAt": null,
            "deadlineState": "unknown",
            "nextDeadlineAt": null,
            "secondsSinceCompletion": null,
            "secondsUntilDeadline": null,
            "completionCheck": "unknown",
            "deadlineCheck": "unknown"
          }
        ],
        "counts": {
          "selected": 6,
          "configurationEnabled": 2,
          "configurationDisabled": 2,
          "configurationUnknown": 2,
          "ageComparable": 3,
          "ageWithinLimit": 2,
          "ageOverLimit": 1,
          "completionAfterAssessment": 1,
          "completionNoneRecorded": 1,
          "completionUnknown": 1,
          "deadlineRecorded": 4,
          "deadlinePast": 1,
          "deadlineAtAssessment": 1,
          "deadlineWithinReviewHorizon": 1,
          "deadlineBeyondReviewHorizon": 1,
          "deadlineNoneRecorded": 1,
          "deadlineUnknown": 1
        },
        "overAgeSharePercent": 33.33
      }
    }
  },
  {
    "name": "aws_detective_related_reference_overlap_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_investigation_related_references",
      "investigations": [
        {
          "alias": "d",
          "state": "unavailable",
          "findingAliases": [],
          "findingGroupAliases": []
        },
        {
          "alias": "b",
          "state": "partial",
          "findingAliases": [
            "shared",
            "f3"
          ],
          "findingGroupAliases": [
            "shared",
            "g2"
          ]
        },
        {
          "alias": "a",
          "state": "complete",
          "findingAliases": [
            "shared",
            "f1"
          ],
          "findingGroupAliases": [
            "shared"
          ]
        },
        {
          "alias": "c",
          "state": "complete",
          "findingAliases": [],
          "findingGroupAliases": []
        }
      ]
    },
    "expected": {
      "decision": {
        "verdict": "partial_reference_overlap",
        "headline": "2 / 5 distinct supplied typed references occur in at least two investigation observations.",
        "score": 40,
        "score_semantics": "Distinct typed references observed in at least two investigation lists / distinct typed references in the supplied union (%); descriptive repetition, not threat linkage or group membership.",
        "confidence": 0.5,
        "counts": {
          "selectedInvestigations": 4,
          "completeObservationLists": 2,
          "partialObservationLists": 1,
          "unavailableObservationLists": 1,
          "observedReferenceOccurrences": 7,
          "distinctFindingReferences": 3,
          "distinctFindingGroupReferences": 2,
          "distinctReferences": 5,
          "repeatedReferences": 2,
          "pairs": 6,
          "completePairs": 1,
          "partialPairs": 2,
          "unavailablePairs": 3
        },
        "rationale": [
          "Finding and finding-group aliases are separate namespaces. The reverse reference index preserves every observed investigation association and is the deduplicated union.",
          "Pair counts compare only same-kind supplied aliases. Unavailable pairs retain null counts; zero overlap in an available pair does not establish independence or security assurance.",
          "The score describes the observed subset, including partial lists. Missing references can change both numerator and denominator, so this is not a bound or estimate for complete provider data.",
          "Confidence is the complete observation-list fraction, not a calibrated probability. Selection completeness and provenance are caller assertions."
        ]
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 500,
        "basis": "supplied_selected_investigation_related_references",
        "selectionState": "complete",
        "investigations": [
          {
            "alias": "a",
            "state": "complete",
            "findingAliases": [
              "f1",
              "shared"
            ],
            "findingGroupAliases": [
              "shared"
            ]
          },
          {
            "alias": "b",
            "state": "partial",
            "findingAliases": [
              "f3",
              "shared"
            ],
            "findingGroupAliases": [
              "g2",
              "shared"
            ]
          },
          {
            "alias": "c",
            "state": "complete",
            "findingAliases": [],
            "findingGroupAliases": []
          },
          {
            "alias": "d",
            "state": "unavailable",
            "findingAliases": [],
            "findingGroupAliases": []
          }
        ],
        "references": [
          {
            "kind": "finding",
            "alias": "f1",
            "investigationAliases": [
              "a"
            ],
            "observedInvestigationCount": 1
          },
          {
            "kind": "finding",
            "alias": "f3",
            "investigationAliases": [
              "b"
            ],
            "observedInvestigationCount": 1
          },
          {
            "kind": "finding",
            "alias": "shared",
            "investigationAliases": [
              "a",
              "b"
            ],
            "observedInvestigationCount": 2
          },
          {
            "kind": "finding_group",
            "alias": "g2",
            "investigationAliases": [
              "b"
            ],
            "observedInvestigationCount": 1
          },
          {
            "kind": "finding_group",
            "alias": "shared",
            "investigationAliases": [
              "a",
              "b"
            ],
            "observedInvestigationCount": 2
          }
        ],
        "pairs": [
          {
            "leftAlias": "a",
            "rightAlias": "b",
            "state": "partial",
            "observedFindingOverlapCount": 1,
            "observedFindingGroupOverlapCount": 1,
            "observedReferenceOverlapCount": 2
          },
          {
            "leftAlias": "a",
            "rightAlias": "c",
            "state": "complete",
            "observedFindingOverlapCount": 0,
            "observedFindingGroupOverlapCount": 0,
            "observedReferenceOverlapCount": 0
          },
          {
            "leftAlias": "a",
            "rightAlias": "d",
            "state": "unavailable",
            "observedFindingOverlapCount": null,
            "observedFindingGroupOverlapCount": null,
            "observedReferenceOverlapCount": null
          },
          {
            "leftAlias": "b",
            "rightAlias": "c",
            "state": "partial",
            "observedFindingOverlapCount": 0,
            "observedFindingGroupOverlapCount": 0,
            "observedReferenceOverlapCount": 0
          },
          {
            "leftAlias": "b",
            "rightAlias": "d",
            "state": "unavailable",
            "observedFindingOverlapCount": null,
            "observedFindingGroupOverlapCount": null,
            "observedReferenceOverlapCount": null
          },
          {
            "leftAlias": "c",
            "rightAlias": "d",
            "state": "unavailable",
            "observedFindingOverlapCount": null,
            "observedFindingGroupOverlapCount": null,
            "observedReferenceOverlapCount": null
          }
        ],
        "coverage": {
          "state": "partial",
          "completeObservationListFraction": 0.5
        },
        "counts": {
          "selectedInvestigations": 4,
          "completeObservationLists": 2,
          "partialObservationLists": 1,
          "unavailableObservationLists": 1,
          "observedReferenceOccurrences": 7,
          "distinctFindingReferences": 3,
          "distinctFindingGroupReferences": 2,
          "distinctReferences": 5,
          "repeatedReferences": 2,
          "pairs": 6,
          "completePairs": 1,
          "partialPairs": 2,
          "unavailablePairs": 3
        },
        "observedRepeatedReferenceSharePercent": 40
      }
    }
  }
];
const unscoredCases=[
  {
    "name": "aws_iam_action_pattern_snapshot",
    "args": {
      "scopeAlias": "selected_scope",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_action_statements_and_candidate_actions",
      "statements": [
        {
          "alias": "z_unknown_allow",
          "effect": "Allow",
          "actionPatterns": null
        },
        {
          "alias": "b_known_deny",
          "effect": "Deny",
          "actionPatterns": [
            "s3:Get*",
            "iam:*"
          ]
        },
        {
          "alias": "a_unknown_deny",
          "effect": "Deny",
          "actionPatterns": null
        }
      ],
      "candidateActions": [
        "s3:GetObject",
        "ec2:StartInstances",
        "IAM:PassRole"
      ]
    },
    "expectedFindings": {
      "scopeAlias": "selected_scope",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_action_statements_and_candidate_actions",
      "statements": [
        {
          "alias": "a_unknown_deny",
          "effect": "Deny",
          "actionPatterns": null
        },
        {
          "alias": "b_known_deny",
          "effect": "Deny",
          "actionPatterns": [
            "iam:*",
            "s3:Get*"
          ]
        },
        {
          "alias": "z_unknown_allow",
          "effect": "Allow",
          "actionPatterns": null
        }
      ],
      "candidates": [
        {
          "action": "ec2:StartInstances",
          "allowMatchState": "unknown",
          "denyMatchState": "unknown",
          "allowMatches": [],
          "denyMatches": []
        },
        {
          "action": "IAM:PassRole",
          "allowMatchState": "unknown",
          "denyMatchState": "matched",
          "allowMatches": [],
          "denyMatches": [
            {
              "statementAlias": "b_known_deny",
              "patternIndexes": [
                0
              ]
            }
          ]
        },
        {
          "action": "s3:GetObject",
          "allowMatchState": "unknown",
          "denyMatchState": "matched",
          "allowMatches": [],
          "denyMatches": [
            {
              "statementAlias": "b_known_deny",
              "patternIndexes": [
                1
              ]
            }
          ]
        }
      ],
      "unknownStatements": {
        "allow": [
          "z_unknown_allow"
        ],
        "deny": [
          "a_unknown_deny"
        ]
      },
      "counts": {
        "candidates": 3,
        "statements": 3,
        "knownStatements": 1,
        "unknownStatements": 2,
        "allowMatched": 0,
        "allowNotMatched": 0,
        "allowUnknown": 3,
        "allowKnown": 0,
        "denyMatched": 2,
        "denyNotMatched": 0,
        "denyUnknown": 1,
        "denyKnown": 2,
        "bothMatched": 0
      },
      "allowMatchSharePercent": null
    }
  },
  {
    "name": "aws_secrets_rotation_timing_snapshot",
    "args": {
      "scopeAlias": "sample",
      "asOf": 1000,
      "selectionState": "complete",
      "basis": "supplied_rotation_timing_observations",
      "maxCompletionAgeSeconds": 100,
      "reviewHorizonSeconds": 20,
      "rows": [
        {
          "alias": "z_unknown",
          "configuration": "unknown",
          "completionState": "unknown",
          "lastCompletedAt": null,
          "deadlineState": "unknown",
          "nextDeadlineAt": null
        },
        {
          "alias": "b_none",
          "configuration": "disabled",
          "completionState": "none_recorded",
          "lastCompletedAt": null,
          "deadlineState": "none_recorded",
          "nextDeadlineAt": null
        },
        {
          "alias": "a_future",
          "configuration": "enabled",
          "completionState": "recorded",
          "lastCompletedAt": 1001,
          "deadlineState": "recorded",
          "nextDeadlineAt": 999
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "asOf": 1000,
      "selectionState": "complete",
      "basis": "supplied_rotation_timing_observations",
      "maxCompletionAgeSeconds": 100,
      "reviewHorizonSeconds": 20,
      "rows": [
        {
          "alias": "a_future",
          "configuration": "enabled",
          "completionState": "recorded",
          "lastCompletedAt": 1001,
          "deadlineState": "recorded",
          "nextDeadlineAt": 999,
          "secondsSinceCompletion": -1,
          "secondsUntilDeadline": -1,
          "completionCheck": "after_assessment",
          "deadlineCheck": "past_deadline"
        },
        {
          "alias": "b_none",
          "configuration": "disabled",
          "completionState": "none_recorded",
          "lastCompletedAt": null,
          "deadlineState": "none_recorded",
          "nextDeadlineAt": null,
          "secondsSinceCompletion": null,
          "secondsUntilDeadline": null,
          "completionCheck": "none_recorded",
          "deadlineCheck": "none_recorded"
        },
        {
          "alias": "z_unknown",
          "configuration": "unknown",
          "completionState": "unknown",
          "lastCompletedAt": null,
          "deadlineState": "unknown",
          "nextDeadlineAt": null,
          "secondsSinceCompletion": null,
          "secondsUntilDeadline": null,
          "completionCheck": "unknown",
          "deadlineCheck": "unknown"
        }
      ],
      "counts": {
        "selected": 3,
        "configurationEnabled": 1,
        "configurationDisabled": 1,
        "configurationUnknown": 1,
        "ageComparable": 0,
        "ageWithinLimit": 0,
        "ageOverLimit": 0,
        "completionAfterAssessment": 1,
        "completionNoneRecorded": 1,
        "completionUnknown": 1,
        "deadlineRecorded": 1,
        "deadlinePast": 1,
        "deadlineAtAssessment": 0,
        "deadlineWithinReviewHorizon": 0,
        "deadlineBeyondReviewHorizon": 0,
        "deadlineNoneRecorded": 1,
        "deadlineUnknown": 1
      },
      "overAgeSharePercent": null
    }
  },
  {
    "name": "aws_detective_related_reference_overlap_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_investigation_related_references",
      "investigations": [
        {
          "alias": "c",
          "state": "unavailable",
          "findingAliases": [],
          "findingGroupAliases": []
        },
        {
          "alias": "b",
          "state": "partial",
          "findingAliases": [],
          "findingGroupAliases": []
        },
        {
          "alias": "a",
          "state": "complete",
          "findingAliases": [],
          "findingGroupAliases": []
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "basis": "supplied_selected_investigation_related_references",
      "selectionState": "complete",
      "investigations": [
        {
          "alias": "a",
          "state": "complete",
          "findingAliases": [],
          "findingGroupAliases": []
        },
        {
          "alias": "b",
          "state": "partial",
          "findingAliases": [],
          "findingGroupAliases": []
        },
        {
          "alias": "c",
          "state": "unavailable",
          "findingAliases": [],
          "findingGroupAliases": []
        }
      ],
      "references": [],
      "pairs": [
        {
          "leftAlias": "a",
          "rightAlias": "b",
          "state": "partial",
          "observedFindingOverlapCount": 0,
          "observedFindingGroupOverlapCount": 0,
          "observedReferenceOverlapCount": 0
        },
        {
          "leftAlias": "a",
          "rightAlias": "c",
          "state": "unavailable",
          "observedFindingOverlapCount": null,
          "observedFindingGroupOverlapCount": null,
          "observedReferenceOverlapCount": null
        },
        {
          "leftAlias": "b",
          "rightAlias": "c",
          "state": "unavailable",
          "observedFindingOverlapCount": null,
          "observedFindingGroupOverlapCount": null,
          "observedReferenceOverlapCount": null
        }
      ],
      "coverage": {
        "state": "partial",
        "completeObservationListFraction": 0.3333333333333333
      },
      "counts": {
        "selectedInvestigations": 3,
        "completeObservationLists": 1,
        "partialObservationLists": 1,
        "unavailableObservationLists": 1,
        "observedReferenceOccurrences": 0,
        "distinctFindingReferences": 0,
        "distinctFindingGroupReferences": 0,
        "distinctReferences": 0,
        "repeatedReferences": 0,
        "pairs": 3,
        "completePairs": 0,
        "partialPairs": 1,
        "unavailablePairs": 2
      },
      "observedRepeatedReferenceSharePercent": null
    }
  }
];
const legacy=["aws_iam_policy_overprivilege_scan","aws_security_secrets_rotation_compliance","aws_security_ext_detective_finding_groups"];
const bytes=(value:unknown)=>Buffer.byteLength(JSON.stringify(value),"utf8");

describe("offline action patterns, rotation timing and investigation references",()=>{
 it("preserves canonical scored results in both real stdio modes",async()=>{
  await verifySnapshotTextParity(fixture,cases,"HUGR_ACTION_ROTATION_REFERENCE_STDIO");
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
   console.info("HUGR_ACTION_ROTATION_REFERENCE_UNSCORED "+JSON.stringify({tool:t.name,structuredBytes:bytes(full[i]!.structuredContent),findingsParity:true,textModes:2}));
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
 it("keeps candidates and original live names out of the production CLI",async()=>{
  await withSnapshotClient(productionEntry,[],async client=>{
   const names=(await client.listTools()).tools.map(t=>t.name);
   for(const name of [...cases.map(t=>t.name),...legacy]){
    expect(names).not.toContain(name);
    expect(await callSnapshot(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
   }
  });
 });
});
