import { unscoredCases as cloudflareFinalUnscoredCases } from "./cloudflare-final-cases.mjs";
// Explicit synthetic fixtures for every currently qualified offline tool.
// These valid inputs have no defensible aggregate decision score. Findings still
// preserve known observations, denominators and the reason for non-comparability.
// No provider data, credentials, dev imports or runtime tool discovery.
// Expected findings are deliberately partial assertions, independently derived
// from these inputs and the documented analytical rules, not captured output.

import { unscoredCases as recurrenceRelationshipThresholdUnscoredCases } from "./recurrence-relationship-threshold-cases.mjs";
import { unscoredCases as findingAutomationAccessGroupUnscoredCases } from "./finding-automation-access-group-cases.mjs";
import { unscoredCases as workerJwtPaymentActionUnscoredCases } from "./worker-jwt-payment-action-cases.mjs";
import { unscoredCases as postureReplayConfigUnscoredCases } from "./posture-replay-config-cases.mjs";
import { unscoredCases as issuingReleaseBgpUnscoredCases } from "./issuing-release-bgp-cases.mjs";
import { unscoredCases as cardIncidentDnsUnscoredCases } from "./card-incident-dns-cases.mjs";
import { unscoredCases as authorizationIncidentSandboxUnscoredCases } from "./authorization-incident-sandbox-cases.mjs";

import { unscoredCases as roleScopeUnscoredCases } from "./iam-role-scope-cases.mjs";

import { unscoredCases as alertAccessNetworkUnscoredCases } from "./alert-access-network-cases.mjs";
import { unscoredCases as issueWarningFunctionUnscoredCases } from "./issue-warning-function-cases.mjs";
import { unscoredCases as contextSessionRouteUnscoredCases } from "./context-session-route-cases.mjs";
import { unscoredCases as firewallConnectivityDlpUnscoredCases } from "./firewall-connectivity-dlp-cases.mjs";

import { unscoredCases as bypassIdentityWafUnscoredCases } from "./bypass-identity-waf-cases.mjs";

export const unscoredCases = [
  ...cloudflareFinalUnscoredCases,
  ...bypassIdentityWafUnscoredCases,
  ...firewallConnectivityDlpUnscoredCases,
  ...contextSessionRouteUnscoredCases,
  ...issueWarningFunctionUnscoredCases,
  ...alertAccessNetworkUnscoredCases,
  ...roleScopeUnscoredCases,
  ...authorizationIncidentSandboxUnscoredCases,
  ...cardIncidentDnsUnscoredCases,
  ...issuingReleaseBgpUnscoredCases,
  ...postureReplayConfigUnscoredCases,
  ...workerJwtPaymentActionUnscoredCases,
  ...findingAutomationAccessGroupUnscoredCases,
  ...recurrenceRelationshipThresholdUnscoredCases,
  {
    "name": "aws_cloudwatch_evaluation_sequence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 700,
      "periodSeconds": 100,
      "selectionState": "complete",
      "basis": "supplied_matching_ordinary_evaluation_slots",
      "rows": [
        {
          "start": 200,
          "state": "unknown"
        },
        {
          "start": 100,
          "state": "unknown"
        },
        {
          "start": 300,
          "state": "unknown"
        },
        {
          "start": 400,
          "state": "unknown"
        },
        {
          "start": 500,
          "state": "unknown"
        },
        {
          "start": 600,
          "state": "unknown"
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 6,
        "known": 0,
        "unknown": 6,
        "longestObservedOutsideRunSlots": 0
      },
      "observedOutsideSharePercent": null
    }
  },
  {
    "name": "aws_cloudwatch_paired_count_series_snapshot",
    "args": {
      "scopeAlias": "sample",
      "comparisonKey": "same",
      "windowStart": 100,
      "windowEnd": 400,
      "periodSeconds": 100,
      "basis": "matching_distinct_count_measurements",
      "selectionState": "complete",
      "reviewAbsoluteDifference": 5,
      "rows": [
        {
          "start": 200,
          "left": null,
          "right": null
        },
        {
          "start": 100,
          "left": null,
          "right": null
        },
        {
          "start": 300,
          "left": null,
          "right": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 3,
        "comparable": 0,
        "incomplete": 3,
        "leftMissing": 3,
        "rightMissing": 3
      },
      "differenceSharePercent": null
    }
  },
  {
    "name": "aws_cloudwatch_metric_statistics_snapshot",
    "args": {
      "metricAlias": "metric",
      "unitAlias": "count",
      "windowStart": 100,
      "windowEnd": 400,
      "periodSeconds": 100,
      "buckets": []
    },
    "expectedFindings": {
      "buckets": [],
      "missingStarts": [
        100,
        200,
        300
      ],
      "counts": {
        "expected": 3,
        "observed": 0,
        "missing": 3,
        "samples": 0
      },
      "observedSum": null,
      "weightedMean": null
    }
  },
  {
    "name": "aws_cloudwatch_metric_deviation_snapshot",
    "args": {
      "metricAlias": "metric",
      "unitAlias": "count",
      "comparisonKey": "same",
      "statistic": "bucket_average",
      "baselineStart": 100,
      "recentStart": 600,
      "windowEnd": 800,
      "periodSeconds": 100,
      "deviationThreshold": 2,
      "points": [
        {
          "start": 100,
          "value": 10
        },
        {
          "start": 200,
          "value": 10
        },
        {
          "start": 300,
          "value": 10
        },
        {
          "start": 400,
          "value": 10
        },
        {
          "start": 500,
          "value": 10
        },
        {
          "start": 600,
          "value": 10
        },
        {
          "start": 700,
          "value": 10
        }
      ]
    },
    "expectedFindings": {
      "comparisonState": "flat_baseline",
      "baselineMean": 10,
      "baselineSampleDeviation": 0,
      "meanZ": null,
      "outsideBandPercent": null
    }
  },
  {
    "name": "aws_ec2_status_check_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "observations": [
        {
          "alias": "a",
          "instanceState": "running",
          "systemCheck": "unknown",
          "guestCheck": "unknown",
          "storageCheck": "unknown"
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomplete": 1
      },
      "observations": [
        {
          "alias": "a",
          "check": "checks_incomplete"
        }
      ],
      "impairedSharePercent": null
    }
  },
  {
    "name": "aws_lambda_reserved_capacity_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "inventoryState": "complete",
      "allocationBasis": "reserved_only_partition",
      "quota": 1000,
      "reportedUnreserved": 700,
      "functions": [
        {
          "alias": "a",
          "state": "unknown",
          "reservedUnits": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "known": 0,
        "unknown": 1
      },
      "observedReservedUnits": null,
      "exactSelectedReservedUnits": null,
      "reconciliationState": "not_comparable",
      "coveragePercent": 0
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
          "alias": "a",
          "observationState": "unavailable",
          "opening": null,
          "admitted": null,
          "completed": null,
          "otherTerminal": null,
          "closing": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomplete": 1
      },
      "rows": [
        {
          "alias": "a",
          "difference": null,
          "check": "incomplete"
        }
      ],
      "mismatchSharePercent": null
    }
  },
  {
    "name": "aws_lambda_provisioned_allocation_snapshot",
    "args": {
      "functionAlias": "sample",
      "capturedAt": 500,
      "functionState": "active",
      "updateState": "successful",
      "sampleState": "complete",
      "allocations": [
        {
          "alias": "a",
          "requested": null,
          "allocated": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "knownPairs": 0,
        "unknownPairs": 1,
        "positiveRequests": 0
      },
      "observedRequestedUnits": null,
      "observedAllocatedUnits": null,
      "fulfilledPercent": null
    }
  },
  {
    "name": "aws_rds_cost_review_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectedInstanceIds": [
        "a",
        "b",
        "c"
      ],
      "instances": {
        "state": "unavailable",
        "records": []
      },
      "reservations": null
    },
    "expectedFindings": {
      "instances": {
        "state": "unavailable",
        "records": []
      },
      "missingInstanceIds": [
        "a",
        "b",
        "c"
      ],
      "counts": {
        "selected": 3,
        "observed": 0,
        "assessable": 0
      },
      "assessment": {
        "reviewSharePercent": null
      }
    }
  },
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
          "alias": "a",
          "baseline": {
            "state": "unavailable",
            "count": null
          },
          "recent": {
            "state": "complete",
            "count": 5
          }
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomplete": 1
      },
      "rows": [
        {
          "alias": "a",
          "delta": null,
          "check": "incomplete"
        }
      ],
      "increaseSharePercent": null
    }
  },
  {
    "name": "aws_rds_storage_headroom_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "basis": "matching_usable_capacity_and_free_mib",
      "selectionState": "complete",
      "reviewBelowOrAtPercent": 20,
      "observations": [
        {
          "alias": "a",
          "capacityMiB": 0,
          "freeMiB": 0
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "zeroCapacity": 1,
        "unknown": 0
      },
      "observations": [
        {
          "alias": "a",
          "check": "zero_capacity",
          "freePercent": null
        }
      ],
      "reviewSharePercent": null
    }
  },
  {
    "name": "cf_interruption_interval_union_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "windowSeconds": 1000,
      "selectionState": "complete",
      "basis": "supplied_same_software_observation_window",
      "coverageIntervals": [],
      "interruptionIntervals": []
    },
    "expectedFindings": {
      "mergedCoverage": [],
      "mergedInterruptions": [],
      "durations": {
        "coveredSeconds": 0,
        "uncoveredSeconds": 1000,
        "observedInterruptionSeconds": 0
      },
      "observedInterruptionSharePercent": null
    }
  },
  {
    "name": "cf_workload_throughput_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_distinct_completed_work_units",
      "rows": [
        {
          "alias": "a",
          "state": "unavailable",
          "completed": null,
          "elapsedSeconds": null,
          "targetPerMinute": 100
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomplete": 1
      },
      "rows": [
        {
          "alias": "a",
          "observedPerMinute": null,
          "check": "incomplete"
        }
      ],
      "belowTargetSharePercent": null
    }
  },
  {
    "name": "pd_grouping_observation_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "complete",
      "basis": "disjoint_alerts_partitioned_into_nonempty_groups",
      "rows": [
        {
          "alias": "a",
          "state": "unavailable",
          "distinctAlerts": null,
          "distinctGroups": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "empty": 0,
        "incomplete": 1
      },
      "coalescedPercent": null
    }
  },
  {
    "name": "pd_handoff_record_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_anonymous_handoff_documentation_observations",
      "rows": [
        {
          "alias": "a",
          "requestRecord": "unknown",
          "acknowledgmentRecord": "unknown"
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "known": 0,
        "comparableRequests": 0,
        "unknown": 1
      },
      "rows": [
        {
          "alias": "a",
          "check": "unknown"
        }
      ],
      "missingAckRecordSharePercent": null
    }
  },
  {
    "name": "pd_service_recovery_snapshot",
    "args": {
      "cohortAlias": "sample",
      "beforeAt": 100,
      "afterAt": 200,
      "services": [
        {
          "alias": "a",
          "kind": "business",
          "before": "impacted",
          "after": "unknown"
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "knownPairs": 0,
        "priorImpacted": 1,
        "comparablePriorImpacted": 0,
        "priorImpactedAfterUnknown": 1,
        "currentUnknown": 1
      },
      "services": [
        {
          "alias": "a",
          "transition": "unknown"
        }
      ],
      "recoveredSharePercent": null
    }
  },
  {
    "name": "pd_assignment_burden_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 60100,
      "basis": "unique_assigned_minutes",
      "selectionState": "complete",
      "reviewMultiplier": 2,
      "members": [
        {
          "alias": "member0",
          "assignedMinutes": 0
        },
        {
          "alias": "member1",
          "assignedMinutes": 0
        },
        {
          "alias": "member2",
          "assignedMinutes": 0
        },
        {
          "alias": "member3",
          "assignedMinutes": 0
        },
        {
          "alias": "member4",
          "assignedMinutes": 0
        }
      ]
    },
    "expectedFindings": {
      "comparisonState": "zero_median",
      "counts": {
        "selected": 5,
        "known": 5,
        "unknown": 0,
        "aboveThreshold": null
      },
      "observedMedianMinutes": 0,
      "observedThresholdMinutes": null,
      "reviewSharePercent": null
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
          "alias": "a",
          "selectedPairs": 10,
          "reviewedRelated": 0,
          "reviewedSeparate": 0,
          "unreviewed": 10
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selectedCohorts": 1,
        "selectedPairs": 10,
        "reviewed": 0,
        "unreviewed": 10
      },
      "reviewedRelatedPercent": null
    }
  },
  {
    "name": "pd_required_field_presence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "requiredFields": [
        "owner",
        "purpose"
      ],
      "services": [
        {
          "alias": "a",
          "teamAlias": "team",
          "fieldStates": [
            "unknown",
            "unknown"
          ]
        },
        {
          "alias": "b",
          "teamAlias": null,
          "fieldStates": [
            "unknown",
            "unknown"
          ]
        }
      ]
    },
    "expectedFindings": {
      "requiredFields": [
        "owner",
        "purpose"
      ],
      "counts": {
        "selected": 4,
        "known": 0,
        "unknown": 4,
        "servicesSelected": 2,
        "servicesWithUnknown": 2
      },
      "missingSharePercent": null
    }
  },
  {
    "name": "pd_communication_schedule_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_software_status_update_schedule",
      "rows": [
        {
          "alias": "a",
          "dueAt": 100,
          "state": "unknown",
          "publishedAt": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "unknown": 1
      },
      "rows": [
        {
          "alias": "a",
          "delaySeconds": null,
          "check": "unknown"
        }
      ],
      "lateSharePercent": null
    }
  },
  {
    "name": "pd_workflow_rehearsal_repeatability_snapshot",
    "args": {
      "scopeAlias": "sample",
      "comparisonKey": "same",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_matching_ordinary_rehearsal_criteria",
      "rows": [
        {
          "alias": "a",
          "first": "not_executed",
          "repeat": "not_executed"
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomparable": 1,
        "unknownPairs": 0,
        "notExecutedPairs": 1
      },
      "rows": [
        {
          "alias": "a",
          "check": "incomparable"
        }
      ],
      "changedOutcomeSharePercent": null
    }
  },
  {
    "name": "sentry_alert_frequency_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 200,
      "basis": "distinct_rule_attributed_incidents",
      "selectionState": "complete",
      "reviewAtLeastIncidents": 5,
      "rules": [
        {
          "alias": "a",
          "state": "partial",
          "observedIncidents": 7
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "complete": 0,
        "comparable": 0,
        "partial": 1,
        "partialObservedAbove": 1
      },
      "rules": [
        {
          "alias": "a",
          "observedIncidents": 7,
          "review": "partial_observed_at_or_above_threshold"
        }
      ],
      "observedCompleteIncidents": null,
      "atOrAboveSharePercent": null
    }
  },
  {
    "name": "sentry_release_error_rate_snapshot",
    "args": {
      "scopeAlias": "sample",
      "comparisonKey": "same",
      "basis": "request_error_fraction",
      "selectionState": "complete",
      "releaseAlias": "release",
      "releaseAt": 250,
      "baselineStart": 100,
      "baselineEnd": 200,
      "recentStart": 300,
      "recentEnd": 400,
      "minimumPopulation": 10,
      "increaseThresholdBasisPoints": 100,
      "rows": [
        {
          "alias": "a",
          "baseline": {
            "state": "complete",
            "population": 0,
            "affected": 0
          },
          "recent": {
            "state": "complete",
            "population": 0,
            "affected": 0
          }
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomplete": 0,
        "insufficientPopulation": 1
      },
      "rows": [
        {
          "alias": "a",
          "check": "insufficient_population",
          "baselinePercent": null,
          "recentPercent": null
        }
      ],
      "increaseSharePercent": null
    }
  },
  {
    "name": "sentry_backlog_review_snapshot",
    "args": {
      "scopeAlias": "sample",
      "asOf": 1000000,
      "staleAfterDays": 7,
      "sampleState": "complete",
      "issues": [
        {
          "id": "a",
          "projectAlias": "project",
          "priority": "high",
          "lastSeen": null,
          "ownerState": "unknown"
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "observed": 1,
        "unknownStaleness": 1,
        "unknownOwnership": 1,
        "assessable": 0
      },
      "issues": [
        {
          "id": "a",
          "ageSeconds": null,
          "stale": null
        }
      ],
      "reviewSharePercent": null
    }
  },
  {
    "name": "sentry_latency_quantile_snapshot",
    "args": {
      "scopeAlias": "sample",
      "comparisonKey": "same_workload",
      "quantile": "p95",
      "selectionState": "complete",
      "baselineStart": 100,
      "baselineEnd": 200,
      "recentStart": 300,
      "recentEnd": 400,
      "minimumSamples": 10,
      "increaseThresholdPercent": 25,
      "rows": [
        {
          "alias": "a",
          "baseline": {
            "state": "complete",
            "sampleCount": 100,
            "quantileMs": 0
          },
          "recent": {
            "state": "complete",
            "sampleCount": 100,
            "quantileMs": 125
          }
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "zeroBaseline": 1,
        "incomplete": 0
      },
      "rows": [
        {
          "alias": "a",
          "deltaMs": 125,
          "relativeIncreasePercent": null,
          "check": "zero_baseline"
        }
      ],
      "increaseSharePercent": null
    }
  },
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
          "alias": "a",
          "detectedAt": 100,
          "acknowledgedAt": 110,
          "mitigatedAt": 150,
          "resolvedAt": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "missingEndpoints": 1,
        "missingMilestones": 1
      },
      "rows": [
        {
          "alias": "a",
          "detectionToAckSeconds": 10,
          "ackToMitigationSeconds": 40,
          "detectionToResolutionSeconds": null,
          "check": "missing_endpoints"
        }
      ],
      "durationSharePercent": null
    }
  },
  {
    "name": "sentry_predeploy_issue_snapshot",
    "args": {
      "releaseAlias": "release",
      "environmentAlias": "prod",
      "capturedAt": 1000000,
      "basis": "distinct_unresolved_issues",
      "reviewAbove": 10,
      "projects": [
        {
          "alias": "a",
          "state": "partial",
          "observedUnresolved": 15
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "complete": 0,
        "reviewObserved": 1
      },
      "projects": [
        {
          "alias": "a",
          "review": "lower_bound_above_threshold",
          "observedUnresolved": 15
        }
      ],
      "observedLowerBound": 15,
      "completeScopeTotal": null,
      "aboveThresholdPercent": null
    }
  },
  {
    "name": "sentry_release_issue_delta_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "complete",
      "basis": "supplied_comparable_distinct_issue_observation_counts",
      "rows": [
        {
          "alias": "a",
          "state": "partial",
          "newIssues": 5,
          "resolvedIssues": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomplete": 1
      },
      "rows": [
        {
          "alias": "a",
          "newIssues": 5,
          "delta": null,
          "check": "incomplete"
        }
      ],
      "positiveSharePercent": null
    }
  },
  {
    "name": "stripe_balance_reconciliation_snapshot",
    "args": {
      "windowStart": 100,
      "windowEnd": 200,
      "basis": "normalized_total_ledger",
      "currencies": [
        {
          "currency": "usd",
          "state": "partial",
          "openingMinor": 100,
          "closingMinor": 180,
          "entries": [
            {
              "id": "posting",
              "at": 110,
              "kind": "payment",
              "grossMinor": 100,
              "feeMinor": 20,
              "netMinor": 80
            }
          ]
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "assessable": 0,
        "reconciled": 0
      },
      "currencies": [
        {
          "currency": "usd",
          "state": "partial",
          "observedNetMinor": 80,
          "expectedClosingMinor": null,
          "residualMinor": null,
          "result": "insufficient"
        }
      ]
    }
  },
  {
    "name": "stripe_cancellation_rate_snapshot",
    "args": {
      "scopeAlias": "sample",
      "comparisonKey": "same",
      "basis": "start_cohort_cancelled_fraction",
      "selectionState": "complete",
      "baselineStart": 100,
      "baselineEnd": 200,
      "recentStart": 300,
      "recentEnd": 400,
      "minimumPopulation": 10,
      "increaseThresholdBasisPoints": 100,
      "rows": [
        {
          "alias": "a",
          "baseline": {
            "state": "unavailable",
            "population": null,
            "affected": null
          },
          "recent": {
            "state": "complete",
            "population": 100,
            "affected": 3
          }
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomplete": 1,
        "insufficientPopulation": 0
      },
      "rows": [
        {
          "alias": "a",
          "baselinePercent": null,
          "recentPercent": 3,
          "deltaBasisPoints": null,
          "check": "incomplete_observations"
        }
      ],
      "increaseSharePercent": null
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
          "alias": "a",
          "disputedMinor": 100,
          "wonMinor": 0,
          "lostMinor": 0,
          "openMinor": 100,
          "otherClosedMinor": 0,
          "unknownMinor": 0
        }
      ]
    },
    "expectedFindings": {
      "amounts": {
        "disputedMinor": 100,
        "openMinor": 100,
        "adjudicatedMinor": 0
      },
      "lostAmountSharePercent": null
    }
  },
  {
    "name": "stripe_entitlement_cohort_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "basis": "disjoint_unique_expected_recipients",
      "selectionState": "complete",
      "cohorts": [
        {
          "alias": "a",
          "expectedRecipients": 10,
          "present": 0,
          "confirmedAbsent": 0,
          "unknown": 10
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selectedCohorts": 1,
        "expectedRecipients": 10,
        "comparable": 0,
        "unknown": 10,
        "emptyCohorts": 0
      },
      "cohorts": [
        {
          "alias": "a",
          "check": "unknown_observations",
          "observedAbsencePercent": null
        }
      ],
      "observedAbsencePercent": null
    }
  },
  {
    "name": "stripe_refund_amount_review_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "currency": "USD",
      "basis": "disjoint_confirmed_and_pending_refunds",
      "selectionState": "complete",
      "cases": [
        {
          "alias": "a",
          "capturedMinor": 1000,
          "expectedRefundMinor": 700,
          "refundState": "partial",
          "observedConfirmedMinor": 300,
          "observedPendingMinor": 400
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomplete": 1,
        "inconsistent": 0
      },
      "cases": [
        {
          "alias": "a",
          "observedConfirmedMinor": 300,
          "observedPendingMinor": 400,
          "check": "incomplete_observations",
          "confirmedDifferenceMinor": null
        }
      ],
      "differenceSharePercent": null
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
          "alias": "a",
          "attempts": 10,
          "succeeded": 0,
          "failed": 0,
          "pending": 10,
          "unknown": 0
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selectedCohorts": 1,
        "attempts": 10,
        "comparable": 0,
        "pending": 10,
        "unknown": 0
      },
      "observedFailurePercent": null
    }
  },
  {
    "name": "stripe_price_migration_snapshot",
    "args": {
      "cutover": 200,
      "asOf": 300,
      "oldPriceId": "old",
      "target": {
        "priceId": "new",
        "currency": "usd",
        "unitAmountMinor": 100
      },
      "items": [
        {
          "id": "item",
          "beforePriceId": null,
          "currentPriceId": "new",
          "invoice": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "assessable": 0,
        "migrated": 0
      },
      "items": [
        {
          "id": "item",
          "migration": "unknown",
          "invoiceCheck": "not_supplied"
        }
      ],
      "migrationPercent": null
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
          "alias": "a",
          "expectedCount": 10,
          "observedCount": null,
          "observationState": "unavailable"
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomplete": 1
      },
      "rows": [
        {
          "alias": "a",
          "expectedCount": 10,
          "observedCount": null,
          "difference": null,
          "check": "incomplete"
        }
      ],
      "mismatchSharePercent": null
    }
  },
  {
    "name": "stripe_delivery_duration_distribution_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "complete",
      "basis": "supplied_disjoint_completed_delivery_duration_bands",
      "reviewAboveSeconds": 30,
      "bands": [
        {
          "upperInclusiveSeconds": 10,
          "count": null
        },
        {
          "upperInclusiveSeconds": 30,
          "count": null
        },
        {
          "upperInclusiveSeconds": 60,
          "count": null
        }
      ],
      "overflowCount": null
    },
    "expectedFindings": {
      "counts": {
        "knownBands": 0,
        "unknownBands": 4,
        "observedCompleted": 0
      },
      "overflowCount": null,
      "observedAboveReviewPercent": null
    }
  },
  {
    "name": "supabase_connection_utilization_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "measurementBasis": "client_connections",
      "selectionState": "complete",
      "reviewAtPercent": 80,
      "observations": [
        {
          "alias": "a",
          "observedConnections": 5,
          "capacity": 0
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "zeroCapacity": 1,
        "zeroCapacityWithConnections": 1
      },
      "observations": [
        {
          "alias": "a",
          "check": "zero_capacity_with_observed_connections",
          "utilizationPercent": null
        }
      ],
      "reviewSharePercent": null
    }
  },
  {
    "name": "supabase_build_repeat_size_snapshot",
    "args": {
      "scopeAlias": "sample",
      "comparisonKey": "same",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_matching_build_input_and_artifact_size_basis",
      "toleranceBytes": 10,
      "rows": [
        {
          "alias": "a",
          "first": {
            "state": "complete",
            "bytes": 100
          },
          "repeat": {
            "state": "unavailable",
            "bytes": null
          }
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomplete": 1
      },
      "rows": [
        {
          "alias": "a",
          "differenceBytes": null,
          "absoluteDifferenceBytes": null,
          "check": "incomplete"
        }
      ],
      "aboveToleranceSharePercent": null
    }
  },
  {
    "name": "supabase_project_charge_review_snapshot",
    "args": {
      "scopeAlias": "sample",
      "periodStart": 100,
      "periodEnd": 200,
      "currency": "USD",
      "basis": "nonnegative_gross_charges",
      "selectionState": "complete",
      "projects": [
        {
          "alias": "a",
          "chargeState": "partial",
          "observedGrossMinor": 1500,
          "observedAddonMinor": 400,
          "budgetMinor": 1000
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "complete": 0,
        "partial": 1,
        "comparable": 0,
        "observedPartialAboveBudget": 1
      },
      "projects": [
        {
          "alias": "a",
          "check": "partial_observed_above_budget",
          "budgetDifferenceMinor": null
        }
      ],
      "observedGrossMinor": 1500,
      "exactSelectedGrossMinor": null,
      "aboveBudgetPercent": null
    }
  },
  {
    "name": "supabase_recovery_window_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "basis": "reported_recoverable_intervals",
      "intervalState": "unavailable",
      "intervals": [],
      "targets": [
        {
          "alias": "a",
          "at": 100
        },
        {
          "alias": "b",
          "at": 250
        },
        {
          "alias": "c",
          "at": 350
        }
      ]
    },
    "expectedFindings": {
      "intervalState": "unavailable",
      "intervals": [],
      "counts": {
        "selected": 3,
        "comparable": 0,
        "unknown": 3
      },
      "observedInsidePercent": null
    }
  },
  {
    "name": "supabase_projected_connection_budget_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "matching_nonoverlapping_connection_budget",
      "rows": [
        {
          "alias": "a",
          "budget": 100,
          "observed": 80,
          "additional": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "unknown": 1
      },
      "rows": [
        {
          "alias": "a",
          "budget": 100,
          "observed": 80,
          "projected": null,
          "remaining": null,
          "check": "unknown"
        }
      ],
      "exceedSharePercent": null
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
          "state": "unknown"
        },
        {
          "alias": "a",
          "state": "unknown"
        },
        {
          "alias": "b",
          "state": "unknown"
        },
        {
          "alias": "c",
          "state": "unknown"
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 4,
        "known": 0,
        "unknown": 4,
        "knownAppliedPrefix": 0
      },
      "confirmedNotAppliedPercent": null
    }
  },
  {
    "name": "supabase_storage_volume_reconciliation_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_disjoint_comparable_object_count_and_logical_bytes",
      "rows": [
        {
          "alias": "a",
          "declared": {
            "state": "complete",
            "objects": 10,
            "logicalBytes": 100
          },
          "observed": {
            "state": "unavailable",
            "objects": null,
            "logicalBytes": null
          }
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomplete": 1
      },
      "rows": [
        {
          "alias": "a",
          "objectDifference": null,
          "byteDifference": null,
          "check": "incomplete"
        }
      ],
      "mismatchSharePercent": null
    }
  },
  {
    "name": "vercel_artifact_storage_snapshot",
    "args": {
      "scopeAlias": "sample",
      "cacheStatus": "unknown",
      "largeThresholdBytes": 100,
      "samples": [
        {
          "id": "a",
          "state": "size_unknown",
          "sizeBytes": null,
          "tag": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "measured": 0,
        "large": 0
      },
      "samples": [
        {
          "id": "a",
          "state": "size_unknown",
          "overThreshold": null
        }
      ],
      "observedTotalBytes": null,
      "largeSharePercent": null
    }
  },
  {
    "name": "vercel_build_duration_snapshot",
    "args": {
      "projectAlias": "sample",
      "comparisonKey": "same",
      "thresholdPercent": 130,
      "cacheStatus": "unknown",
      "current": {
        "id": "current",
        "completedAt": 500,
        "outcome": "success",
        "durationMs": 150
      },
      "baseline": [
        {
          "id": "base-0",
          "completedAt": 100,
          "outcome": "success",
          "durationMs": 90
        },
        {
          "id": "base-1",
          "completedAt": 101,
          "outcome": "success",
          "durationMs": 100
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selectedBaseline": 2,
        "assessableBaseline": 2,
        "fasterBaseline": null
      },
      "medianMs": null,
      "currentToMedianRatio": null,
      "thresholdExceeded": null,
      "baselineFasterPercent": null
    }
  },
  {
    "name": "vercel_canary_check_evidence_snapshot",
    "args": {
      "rolloutAlias": "sample",
      "capturedAt": 500,
      "stageState": "active",
      "deploymentState": "ready",
      "selectionState": "complete",
      "checks": [
        {
          "alias": "a",
          "state": "unknown"
        }
      ]
    },
    "expectedFindings": {
      "checks": [
        {
          "alias": "a",
          "state": "unknown"
        }
      ],
      "counts": {
        "selected": 1,
        "known": 0,
        "unknown": 1,
        "passed": 0
      },
      "observedPassedPercent": 0
    }
  },
  {
    "name": "vercel_check_duration_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_ordinary_ci_check_execution_times",
      "rows": [
        {
          "alias": "a",
          "state": "running",
          "startedAt": 100,
          "finishedAt": null,
          "budgetSeconds": 100
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "running": 1,
        "unknown": 0
      },
      "rows": [
        {
          "alias": "a",
          "durationSeconds": null,
          "excessSeconds": null,
          "check": "running"
        }
      ],
      "overBudgetSharePercent": null
    }
  },
  {
    "name": "vercel_deployment_outcome_snapshot",
    "args": {
      "scopeAlias": "sample",
      "windowStart": 100,
      "windowEnd": 200,
      "basis": "distinct_selected_deployment_attempts",
      "selectionState": "complete",
      "attempts": [
        {
          "alias": "a",
          "target": "production",
          "outcome": "pending"
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "pending": 1,
        "succeeded": 0,
        "failed": 0
      },
      "observedFailurePercent": null
    }
  },
  {
    "name": "vercel_release_flag_comparison_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "matching_nonsecurity_release_flags",
      "rows": [
        {
          "alias": "a",
          "expected": "enabled",
          "observed": "unknown"
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "unknown": 1
      },
      "rows": [
        {
          "alias": "a",
          "expected": "enabled",
          "observed": "unknown",
          "check": "unknown"
        }
      ],
      "differenceSharePercent": null
    }
  },
  {
    "name": "vercel_log_drain_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "drains": [
        {
          "alias": "a",
          "configState": "partial",
          "enabledState": "unknown",
          "sourceState": "unknown",
          "probeState": "not_tested"
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "unresolved": 1,
        "reviewFlags": 0
      },
      "drains": [
        {
          "alias": "a",
          "probeState": "not_tested",
          "review": "incomplete_evidence"
        }
      ],
      "reviewSharePercent": null
    }
  },
  {
    "name": "vercel_subscription_manifest_overlap_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_disjoint_ordinary_manifest_set_cardinalities",
      "rows": [
        {
          "alias": "a",
          "state": "unavailable",
          "expectedCount": null,
          "observedCount": null,
          "commonCount": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "incomplete": 1,
        "emptyMatch": 0
      },
      "rows": [
        {
          "alias": "a",
          "unionCount": null,
          "missingCount": null,
          "unexpectedCount": null,
          "check": "incomplete"
        }
      ],
      "observedMismatchSharePercent": null
    }
  },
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
  },
  {
    "name": "aws_cloudwatch_log_event_selection_snapshot",
    "args": {
      "scopeAlias": "selected_logs",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "partial",
      "basis": "supplied_normalized_log_events",
      "categoryFilter": "request",
      "minimumSeverity": "warning",
      "rows": [
        {
          "eventAlias": "event_u2",
          "occurredAt": null,
          "streamAlias": "stream_u2",
          "categoryAlias": "other",
          "severity": null
        },
        {
          "eventAlias": "event_u3",
          "occurredAt": 200,
          "streamAlias": "stream_u3",
          "categoryAlias": "request",
          "severity": "error"
        },
        {
          "eventAlias": "event_u1",
          "occurredAt": 150,
          "streamAlias": null,
          "categoryAlias": null,
          "severity": "critical"
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "selected_logs",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "partial",
      "basis": "supplied_normalized_log_events",
      "categoryFilter": "request",
      "minimumSeverity": "warning",
      "rows": [
        {
          "eventAlias": "event_u1",
          "occurredAt": 150,
          "streamAlias": null,
          "categoryAlias": null,
          "severity": "critical",
          "timeCheck": "match",
          "categoryCheck": "unknown",
          "severityCheck": "match",
          "selection": "indeterminate"
        },
        {
          "eventAlias": "event_u3",
          "occurredAt": 200,
          "streamAlias": "stream_u3",
          "categoryAlias": "request",
          "severity": "error",
          "timeCheck": "mismatch",
          "categoryCheck": "match",
          "severityCheck": "match",
          "selection": "excluded"
        },
        {
          "eventAlias": "event_u2",
          "occurredAt": null,
          "streamAlias": "stream_u2",
          "categoryAlias": "other",
          "severity": null,
          "timeCheck": "unknown",
          "categoryCheck": "mismatch",
          "severityCheck": "unknown",
          "selection": "excluded"
        }
      ],
      "counts": {
        "supplied": 3,
        "knownInWindow": 1,
        "knownOutsideWindow": 1,
        "unknownTime": 1,
        "matched": 0,
        "excluded": 2,
        "indeterminate": 1,
        "resolvedInWindow": 0,
        "inWindowExcluded": 0,
        "matchedKnownStream": 0,
        "matchedUnknownStream": 0,
        "matchedDistinctKnownStreams": 0
      },
      "matchedEventAliases": [],
      "indeterminateEventAliases": [
        "event_u1"
      ],
      "matchedStreamCounts": [],
      "queryYieldPercent": null,
      "selectionResolutionFraction": 0.6666666666666666
    }
  },
  {
    "name": "pd_change_window_association_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1767225600,
      "selectionState": "complete",
      "basis": "supplied_common_origin_change_offsets",
      "windowSeconds": 7200,
      "eventOffsetSeconds": null,
      "beforeSeconds": 600,
      "afterSeconds": 300,
      "changes": [
        {
          "alias": "late",
          "offsetSeconds": 3901
        },
        {
          "alias": "missing",
          "offsetSeconds": null
        },
        {
          "alias": "early",
          "offsetSeconds": 2999
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1767225600,
      "selectionState": "complete",
      "basis": "supplied_common_origin_change_offsets",
      "windowSeconds": 7200,
      "eventOffsetSeconds": null,
      "beforeSeconds": 600,
      "afterSeconds": 300,
      "reviewWindow": null,
      "changes": [
        {
          "alias": "early",
          "offsetSeconds": 2999,
          "signedDeltaSeconds": null,
          "check": "unknown_event_time"
        },
        {
          "alias": "late",
          "offsetSeconds": 3901,
          "signedDeltaSeconds": null,
          "check": "unknown_event_time"
        },
        {
          "alias": "missing",
          "offsetSeconds": null,
          "signedDeltaSeconds": null,
          "check": "unknown_both_times"
        }
      ],
      "counts": {
        "selected": 3,
        "knownChangeTimes": 2,
        "comparable": 0,
        "beforeWindow": 0,
        "withinBeforeEvent": 0,
        "atEvent": 0,
        "withinAfterEvent": 0,
        "afterWindow": 0,
        "unknownEventTime": 2,
        "unknownChangeTime": 0,
        "unknownBothTimes": 1,
        "withinWindow": 0,
        "outsideWindow": 0
      },
      "nearestBeforeInWindowAliases": [],
      "atEventAliases": [],
      "nearestAfterInWindowAliases": [],
      "coverage": {
        "state": "partial",
        "comparableChangeFraction": 0
      },
      "inWindowSharePercent": null
    }
  },
  {
    "name": "vercel_env_presence_transition_snapshot",
    "args": {
      "scopeAlias": "sample",
      "target": "production",
      "baselineAt": 1000,
      "currentAt": 2000,
      "selectionState": "complete",
      "basis": "supplied_same_scope_target_env_presence",
      "rows": [
        {
          "alias": "d",
          "expected": "unknown",
          "baseline": "unknown",
          "current": "unknown"
        },
        {
          "alias": "b",
          "expected": "absent",
          "baseline": "present",
          "current": "unknown"
        },
        {
          "alias": "a",
          "expected": "present",
          "baseline": "unknown",
          "current": "confirmed_absent"
        },
        {
          "alias": "c",
          "expected": "unknown",
          "baseline": "confirmed_absent",
          "current": "present"
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "target": "production",
      "baselineAt": 1000,
      "currentAt": 2000,
      "selectionState": "complete",
      "basis": "supplied_same_scope_target_env_presence",
      "rows": [
        {
          "alias": "a",
          "expected": "present",
          "baseline": "unknown",
          "current": "confirmed_absent",
          "baselineCheck": "unknown",
          "currentCheck": "mismatched",
          "presenceTransition": "unknown",
          "alignmentTransition": "incomplete"
        },
        {
          "alias": "b",
          "expected": "absent",
          "baseline": "present",
          "current": "unknown",
          "baselineCheck": "mismatched",
          "currentCheck": "unknown",
          "presenceTransition": "unknown",
          "alignmentTransition": "incomplete"
        },
        {
          "alias": "c",
          "expected": "unknown",
          "baseline": "confirmed_absent",
          "current": "present",
          "baselineCheck": "unknown",
          "currentCheck": "unknown",
          "presenceTransition": "became_present",
          "alignmentTransition": "incomplete"
        },
        {
          "alias": "d",
          "expected": "unknown",
          "baseline": "unknown",
          "current": "unknown",
          "baselineCheck": "unknown",
          "currentCheck": "unknown",
          "presenceTransition": "unknown",
          "alignmentTransition": "incomplete"
        }
      ],
      "counts": {
        "selected": 4,
        "baselineComparable": 1,
        "currentComparable": 1,
        "comparable": 0,
        "incomplete": 4,
        "baselineMatched": 0,
        "baselineMismatched": 1,
        "currentMatched": 0,
        "currentMismatched": 1,
        "sustainedMatch": 0,
        "newMatch": 0,
        "newMismatch": 0,
        "persistentMismatch": 0
      },
      "baselineMismatchSharePercent": null,
      "currentMismatchSharePercent": null
    }
  },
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
  },
  {
    "name": "aws_ec2_ingress_rule_match_snapshot",
    "args": {
      "scopeAlias": "selected_group",
      "capturedAt": 500,
      "basis": "supplied_selected_group_ingress_rules_and_ipv4_probes",
      "selectionState": "complete",
      "rulesState": "partial",
      "rules": [
        {
          "alias": "b_unknown_source",
          "protocol": "tcp",
          "fromPort": 443,
          "toPort": 443,
          "source": {
            "kind": "ipv4_cidr",
            "cidr": null
          }
        },
        {
          "alias": "a_excluded",
          "protocol": "tcp",
          "fromPort": 1000,
          "toPort": null,
          "source": {
            "kind": "ipv4_cidr",
            "cidr": "255.255.255.255/0"
          }
        }
      ],
      "probes": [
        {
          "alias": "b_unknown",
          "sourceIpv4": "255.255.255.255",
          "protocol": "tcp",
          "port": 443
        },
        {
          "alias": "a_unobserved_match",
          "sourceIpv4": "255.255.255.255",
          "protocol": "udp",
          "port": 65535
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "selected_group",
      "capturedAt": 500,
      "basis": "supplied_selected_group_ingress_rules_and_ipv4_probes",
      "selectionState": "complete",
      "rulesState": "partial",
      "rules": [
        {
          "alias": "a_excluded",
          "protocol": "tcp",
          "fromPort": 1000,
          "toPort": null,
          "source": {
            "kind": "ipv4_cidr",
            "cidr": "255.255.255.255/0"
          },
          "canonicalCidr": "0.0.0.0/0"
        },
        {
          "alias": "b_unknown_source",
          "protocol": "tcp",
          "fromPort": 443,
          "toPort": 443,
          "source": {
            "kind": "ipv4_cidr",
            "cidr": null
          },
          "canonicalCidr": null
        }
      ],
      "probes": [
        {
          "alias": "a_unobserved_match",
          "sourceIpv4": "255.255.255.255",
          "protocol": "udp",
          "port": 65535,
          "classification": "rule_match_unknown",
          "matchingRuleAliases": [],
          "unresolvedRuleAliases": []
        },
        {
          "alias": "b_unknown",
          "sourceIpv4": "255.255.255.255",
          "protocol": "tcp",
          "port": 443,
          "classification": "rule_match_unknown",
          "matchingRuleAliases": [],
          "unresolvedRuleAliases": [
            "b_unknown_source"
          ]
        }
      ],
      "counts": {
        "selected": 2,
        "suppliedRules": 2,
        "matched": 0,
        "noMatch": 0,
        "unknown": 2,
        "comparable": 0,
        "unresolvedPairs": 1
      },
      "matchSharePercent": null,
      "probeResolutionFraction": 0
    }
  },
  {
    "name": "stripe_capability_requirement_transition_snapshot",
    "args": {
      "scopeAlias": "unknown_sample",
      "basis": "supplied_same_account_capability_observations",
      "baselineAt": 100,
      "currentAt": 200,
      "selectionState": "partial",
      "capabilities": [
        {
          "alias": "card",
          "baseline": {
            "requested": false,
            "status": "unknown",
            "deadline": {
              "state": "known",
              "timestamp": 90
            },
            "requirements": {
              "currentlyDue": {
                "state": "complete",
                "aliases": [
                  "tax"
                ]
              },
              "pastDue": {
                "state": "partial",
                "aliases": []
              },
              "eventuallyDue": {
                "state": "unavailable",
                "aliases": []
              },
              "pendingVerification": {
                "state": "complete",
                "aliases": [
                  "review"
                ]
              }
            }
          },
          "current": {
            "requested": true,
            "status": "unknown",
            "deadline": {
              "state": "known",
              "timestamp": 200
            },
            "requirements": {
              "currentlyDue": {
                "state": "complete",
                "aliases": [
                  "new_tax"
                ]
              },
              "pastDue": {
                "state": "complete",
                "aliases": [
                  "tax"
                ]
              },
              "eventuallyDue": {
                "state": "partial",
                "aliases": [
                  "future"
                ]
              },
              "pendingVerification": {
                "state": "complete",
                "aliases": []
              }
            }
          }
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "unknown_sample",
      "basis": "supplied_same_account_capability_observations",
      "baselineAt": 100,
      "currentAt": 200,
      "selectionState": "partial",
      "capabilities": [
        {
          "alias": "card",
          "baseline": {
            "requested": false,
            "status": "unknown",
            "deadline": {
              "state": "known",
              "timestamp": 90
            },
            "requirements": {
              "currentlyDue": {
                "state": "complete",
                "aliases": [
                  "tax"
                ]
              },
              "pastDue": {
                "state": "partial",
                "aliases": []
              },
              "eventuallyDue": {
                "state": "unavailable",
                "aliases": []
              },
              "pendingVerification": {
                "state": "complete",
                "aliases": [
                  "review"
                ]
              }
            }
          },
          "current": {
            "requested": true,
            "status": "unknown",
            "deadline": {
              "state": "known",
              "timestamp": 200
            },
            "requirements": {
              "currentlyDue": {
                "state": "complete",
                "aliases": [
                  "new_tax"
                ]
              },
              "pastDue": {
                "state": "complete",
                "aliases": [
                  "tax"
                ]
              },
              "eventuallyDue": {
                "state": "partial",
                "aliases": [
                  "future"
                ]
              },
              "pendingVerification": {
                "state": "complete",
                "aliases": []
              }
            }
          },
          "statusComparison": "both_unknown",
          "requestedComparison": "requested",
          "activeTransition": "unknown",
          "baselineDeadline": {
            "relation": "before_capture",
            "secondsToDeadline": -10
          },
          "currentDeadline": {
            "relation": "at_capture",
            "secondsToDeadline": 0
          },
          "deadlineShiftSeconds": 110,
          "deadlineComparison": "moved_later",
          "requirementChanges": {
            "currentlyDue": {
              "comparable": true,
              "added": [
                "new_tax"
              ],
              "removed": [
                "tax"
              ],
              "observedIntersectionCount": 0
            },
            "pastDue": {
              "comparable": false,
              "added": null,
              "removed": null,
              "observedIntersectionCount": 0
            },
            "eventuallyDue": {
              "comparable": false,
              "added": null,
              "removed": null,
              "observedIntersectionCount": 0
            },
            "pendingVerification": {
              "comparable": true,
              "added": [],
              "removed": [
                "review"
              ],
              "observedIntersectionCount": 0
            }
          }
        }
      ],
      "counts": {
        "selectedCapabilities": 1,
        "comparableStatusPairs": 0,
        "changedStatusPairs": 0,
        "comparableRequestPairs": 1,
        "changedRequestPairs": 1,
        "unknownStatuses": 2,
        "unknownRequests": 0,
        "activeGains": 0,
        "activeLosses": 0,
        "completeRequirementPairs": 2,
        "incompleteRequirementPairs": 2,
        "observedRequirementMemberships": 5,
        "knownDeadlines": 2,
        "absentDeadlines": 0,
        "unknownDeadlines": 0,
        "comparableDeadlinePairs": 1,
        "changedDeadlinePairs": 1
      },
      "statusPairCoverageFraction": 0,
      "statusTransitionPercent": null,
      "hasIncompleteEvidence": true
    }
  },
  {
    "name": "aws_inspector_finding_selection_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "selectionState": "partial",
      "basis": "supplied_inspector_finding_observations",
      "criteria": {
        "statuses": [
          "ACTIVE"
        ],
        "severities": [
          "UNTRIAGED",
          "HIGH"
        ],
        "exploitAvailability": [
          "YES"
        ],
        "fixAvailability": [
          "PARTIAL",
          "YES"
        ]
      },
      "rows": [
        {
          "alias": "b_unknown",
          "status": null,
          "severity": null,
          "exploitAvailable": null,
          "fixAvailable": null
        },
        {
          "alias": "a_native",
          "status": "ACTIVE",
          "severity": "UNTRIAGED",
          "exploitAvailable": null,
          "fixAvailable": "PARTIAL"
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "selectionState": "partial",
      "basis": "supplied_inspector_finding_observations",
      "criteria": {
        "statuses": [
          "ACTIVE"
        ],
        "severities": [
          "HIGH",
          "UNTRIAGED"
        ],
        "exploitAvailability": [
          "YES"
        ],
        "fixAvailability": [
          "YES",
          "PARTIAL"
        ]
      },
      "rows": [
        {
          "alias": "a_native",
          "status": "ACTIVE",
          "severity": "UNTRIAGED",
          "exploitAvailable": null,
          "fixAvailable": "PARTIAL",
          "statusCheck": "matched",
          "severityCheck": "matched",
          "exploitAvailabilityCheck": "unknown",
          "fixAvailabilityCheck": "matched",
          "selectionCheck": "unknown"
        },
        {
          "alias": "b_unknown",
          "status": null,
          "severity": null,
          "exploitAvailable": null,
          "fixAvailable": null,
          "statusCheck": "unknown",
          "severityCheck": "unknown",
          "exploitAvailabilityCheck": "unknown",
          "fixAvailabilityCheck": "unknown",
          "selectionCheck": "unknown"
        }
      ],
      "counts": {
        "selected": 2,
        "determinate": 0,
        "matched": 0,
        "notMatched": 0,
        "unknown": 2,
        "fullyObserved": 0,
        "statusKnown": 1,
        "statusUnknown": 1,
        "severityKnown": 1,
        "severityUnknown": 1,
        "exploitAvailabilityKnown": 0,
        "exploitAvailabilityUnknown": 2,
        "fixAvailabilityKnown": 1,
        "fixAvailabilityUnknown": 1
      },
      "classificationCoverageFraction": 0,
      "matchingSharePercent": null
    }
  },
  {
    "name": "aws_lambda_function_url_posture_snapshot",
    "args": {
      "scopeAlias": "unscored_function_url",
      "capturedAt": 500,
      "selectionState": "complete",
      "functions": [
        {
          "functionAlias": "unknown",
          "authType": "unknown",
          "policyState": "unavailable",
          "statements": []
        }
      ]
    },
    "expectedFindings": {
      "functions": [
        {
          "functionAlias": "unknown",
          "authType": "unknown",
          "policyState": "unavailable",
          "statements": [],
          "status": "indeterminate"
        }
      ],
      "counts": {
        "selected": 1,
        "publicInvokeSupported": 0,
        "publicAllowOverriddenByDeny": 0,
        "iamAuthenticated": 0,
        "policyUnverified": 0,
        "noPublicAllowObserved": 0,
        "indeterminate": 1
      },
      "publicInvokeSharePercent": null
    }
  },
];

// Contrast with the same tools above: known empty vs unavailable manifest,
// flat baseline vs missing samples, and zero capacity vs unknown capacity.
export const unscoredDistinctionCases = [
  {
    "name": "vercel_subscription_manifest_overlap_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_disjoint_ordinary_manifest_set_cardinalities",
      "rows": [
        {
          "alias": "a",
          "state": "complete",
          "expectedCount": 0,
          "observedCount": 0,
          "commonCount": 0
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 1,
        "incomplete": 0,
        "emptyMatch": 1
      },
      "rows": [
        {
          "alias": "a",
          "unionCount": 0,
          "missingCount": 0,
          "unexpectedCount": 0,
          "check": "empty_match"
        }
      ],
      "totals": {
        "unionCount": 0
      },
      "observedMismatchSharePercent": null
    }
  },
  {
    "name": "aws_cloudwatch_metric_deviation_snapshot",
    "args": {
      "metricAlias": "metric",
      "unitAlias": "count",
      "comparisonKey": "same",
      "statistic": "bucket_average",
      "baselineStart": 100,
      "recentStart": 600,
      "windowEnd": 800,
      "periodSeconds": 100,
      "deviationThreshold": 2,
      "points": []
    },
    "expectedFindings": {
      "comparisonState": "insufficient_coverage",
      "baselineMissingStarts": [
        100,
        200,
        300,
        400,
        500
      ],
      "recentMissingStarts": [
        600,
        700
      ],
      "counts": {
        "baselineExpected": 5,
        "baselineObserved": 0,
        "recentExpected": 2,
        "recentObserved": 0
      },
      "baselineMean": null,
      "baselineSampleDeviation": null,
      "meanZ": null,
      "outsideBandPercent": null
    }
  },
  {
    "name": "aws_rds_storage_headroom_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "basis": "matching_usable_capacity_and_free_mib",
      "selectionState": "complete",
      "reviewBelowOrAtPercent": 20,
      "observations": [
        {
          "alias": "a",
          "capacityMiB": null,
          "freeMiB": null
        }
      ]
    },
    "expectedFindings": {
      "counts": {
        "selected": 1,
        "comparable": 0,
        "unknown": 1,
        "zeroCapacity": 0
      },
      "observations": [
        {
          "alias": "a",
          "check": "unknown",
          "freePercent": null
        }
      ],
      "reviewSharePercent": null
    }
  }
];

