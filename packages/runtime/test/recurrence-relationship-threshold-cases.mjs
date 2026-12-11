// Fixed synthetic inputs and independently calculated expected findings.
// Shared only by stdio and production-install tests; no analyzer import.
export const scoredCases = [
  {
    "name": "aws_cloudwatch_log_signature_recurrence_snapshot",
    "args": {
      "scopeAlias": "sample_logs",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "partial",
      "basis": "supplied_normalized_log_signatures",
      "rows": [
        {
          "eventAlias": "late",
          "occurredAt": null,
          "signatureAlias": "failure",
          "streamAlias": null
        },
        {
          "eventAlias": "second",
          "occurredAt": 150,
          "signatureAlias": "failure",
          "streamAlias": "stream_b"
        },
        {
          "eventAlias": "first",
          "occurredAt": 100,
          "signatureAlias": "failure",
          "streamAlias": "stream_a"
        },
        {
          "eventAlias": "outside",
          "occurredAt": 200,
          "signatureAlias": "noise",
          "streamAlias": "stream_c"
        },
        {
          "eventAlias": "unclassified",
          "occurredAt": 175,
          "signatureAlias": null,
          "streamAlias": null
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 100,
        "confidence": 0.6
      },
      "findings": {
        "scopeAlias": "sample_logs",
        "windowStart": 100,
        "windowEnd": 200,
        "selectionState": "partial",
        "basis": "supplied_normalized_log_signatures",
        "rows": [
          {
            "eventAlias": "first",
            "occurredAt": 100,
            "signatureAlias": "failure",
            "streamAlias": "stream_a",
            "timeMembership": "in_window"
          },
          {
            "eventAlias": "second",
            "occurredAt": 150,
            "signatureAlias": "failure",
            "streamAlias": "stream_b",
            "timeMembership": "in_window"
          },
          {
            "eventAlias": "unclassified",
            "occurredAt": 175,
            "signatureAlias": null,
            "streamAlias": null,
            "timeMembership": "in_window"
          },
          {
            "eventAlias": "outside",
            "occurredAt": 200,
            "signatureAlias": "noise",
            "streamAlias": "stream_c",
            "timeMembership": "outside_window"
          },
          {
            "eventAlias": "late",
            "occurredAt": null,
            "signatureAlias": "failure",
            "streamAlias": null,
            "timeMembership": "unknown"
          }
        ],
        "groups": [
          {
            "signatureAlias": "failure",
            "eventIndexes": [
              0,
              1,
              4
            ],
            "inWindowCount": 2,
            "outsideWindowCount": 0,
            "unknownTimeCount": 1,
            "firstInWindow": 100,
            "lastInWindow": 150,
            "spanSeconds": 50,
            "knownStreamCount": 2,
            "unknownStreamEvents": 0,
            "recurrence": "repeated_observed"
          },
          {
            "signatureAlias": "noise",
            "eventIndexes": [
              3
            ],
            "inWindowCount": 0,
            "outsideWindowCount": 1,
            "unknownTimeCount": 0,
            "firstInWindow": null,
            "lastInWindow": null,
            "spanSeconds": null,
            "knownStreamCount": 0,
            "unknownStreamEvents": 0,
            "recurrence": "none_observed"
          }
        ],
        "counts": {
          "supplied": 5,
          "knownInWindow": 3,
          "knownOutsideWindow": 1,
          "unknownTime": 1,
          "inWindowKnownSignature": 2,
          "inWindowUnknownSignature": 1,
          "distinctInWindowSignatures": 1,
          "recurrentSignatures": 1,
          "recurrentEvents": 2,
          "inWindowUnknownStream": 1
        },
        "recurrenceSharePercent": 100,
        "recurrenceResolutionFraction": 0.6
      }
    }
  },
  {
    "name": "aws_ec2_interface_relationship_snapshot",
    "args": {
      "scopeAlias": "selected_scope",
      "capturedAt": 500,
      "basis": "supplied_selected_interface_relationship_expectations",
      "selectionState": "complete",
      "interfacesState": "complete",
      "interfaces": [
        {
          "alias": "interface_a",
          "vpcAlias": "vpc_a",
          "subnetAlias": "subnet_a",
          "attachmentState": "attached",
          "instanceAlias": "instance_a"
        },
        {
          "alias": "interface_b",
          "vpcAlias": "vpc_a",
          "subnetAlias": "subnet_b",
          "attachmentState": "attached",
          "instanceAlias": "instance_b"
        },
        {
          "alias": "interface_c",
          "vpcAlias": null,
          "subnetAlias": null,
          "attachmentState": "unknown",
          "instanceAlias": null
        }
      ],
      "checks": [
        {
          "alias": "a_vpc",
          "leftAlias": "interface_a",
          "rightAlias": "interface_b",
          "dimension": "vpc",
          "expectedRelation": "same"
        },
        {
          "alias": "b_subnet",
          "leftAlias": "interface_a",
          "rightAlias": "interface_b",
          "dimension": "subnet",
          "expectedRelation": "same"
        },
        {
          "alias": "c_instance",
          "leftAlias": "interface_a",
          "rightAlias": "interface_c",
          "dimension": "attached_instance",
          "expectedRelation": "different"
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 0.6666666666666666
      },
      "findings": {
        "scopeAlias": "selected_scope",
        "capturedAt": 500,
        "basis": "supplied_selected_interface_relationship_expectations",
        "selectionState": "complete",
        "interfacesState": "complete",
        "interfaces": [
          {
            "alias": "interface_a",
            "vpcAlias": "vpc_a",
            "subnetAlias": "subnet_a",
            "attachmentState": "attached",
            "instanceAlias": "instance_a"
          },
          {
            "alias": "interface_b",
            "vpcAlias": "vpc_a",
            "subnetAlias": "subnet_b",
            "attachmentState": "attached",
            "instanceAlias": "instance_b"
          },
          {
            "alias": "interface_c",
            "vpcAlias": null,
            "subnetAlias": null,
            "attachmentState": "unknown",
            "instanceAlias": null
          }
        ],
        "checks": [
          {
            "alias": "a_vpc",
            "leftAlias": "interface_a",
            "rightAlias": "interface_b",
            "dimension": "vpc",
            "expectedRelation": "same",
            "leftObservation": "supplied",
            "rightObservation": "supplied",
            "observedRelation": "same",
            "classification": "matches_expectation",
            "reason": "known_alias_comparison"
          },
          {
            "alias": "b_subnet",
            "leftAlias": "interface_a",
            "rightAlias": "interface_b",
            "dimension": "subnet",
            "expectedRelation": "same",
            "leftObservation": "supplied",
            "rightObservation": "supplied",
            "observedRelation": "different",
            "classification": "differs_from_expectation",
            "reason": "known_alias_comparison"
          },
          {
            "alias": "c_instance",
            "leftAlias": "interface_a",
            "rightAlias": "interface_c",
            "dimension": "attached_instance",
            "expectedRelation": "different",
            "leftObservation": "supplied",
            "rightObservation": "supplied",
            "observedRelation": "unknown",
            "classification": "inconclusive",
            "reason": "missing_relation_attribute"
          }
        ],
        "counts": {
          "selectedInterfaces": 3,
          "selectedChecks": 3,
          "matched": 1,
          "mismatched": 1,
          "inconclusive": 1,
          "notApplicable": 0,
          "comparable": 2
        },
        "mismatchSharePercent": 50,
        "comparisonFraction": 0.6666666666666666
      }
    }
  },
  {
    "name": "aws_macie_bucket_finding_threshold_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_bucket_finding_observations",
      "findingsState": "complete",
      "minSeverity": "medium",
      "buckets": [
        {
          "alias": "a",
          "threshold": 1
        }
      ],
      "findings": [
        {
          "alias": "f1",
          "bucketAlias": "a",
          "severity": "high"
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 100,
        "confidence": 1
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 500,
        "selectionState": "complete",
        "basis": "supplied_selected_bucket_finding_observations",
        "findingsState": "complete",
        "minSeverity": "medium",
        "findings": [
          {
            "alias": "f1",
            "bucketAlias": "a",
            "severity": "high",
            "attribution": "selected_bucket",
            "severityCheck": "meets"
          }
        ],
        "buckets": [
          {
            "alias": "a",
            "threshold": 1,
            "knownMatchingFindings": 1,
            "possibleAdditionalSuppliedFindings": 0,
            "maximumMatchingFindings": 1,
            "thresholdState": "reached"
          }
        ],
        "coverage": {
          "state": "complete",
          "determinateBucketFraction": 1
        },
        "counts": {
          "selectedBuckets": 1,
          "suppliedFindings": 1,
          "selectedBucketAttributedFindings": 1,
          "outsideSelectionFindings": 0,
          "unknownBucketFindings": 0,
          "knownSeverityFindings": 1,
          "unknownSeverityFindings": 0,
          "observedQualifyingFindings": 1,
          "determinateBuckets": 1,
          "reachedThresholdBuckets": 1,
          "belowThresholdBuckets": 0,
          "indeterminateBuckets": 0
        },
        "reachedThresholdSharePercent": 100
      }
    }
  }
];
export const unscoredCases = [
  {
    "name": "aws_cloudwatch_log_signature_recurrence_snapshot",
    "args": {
      "scopeAlias": "sample_logs",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "partial",
      "basis": "supplied_normalized_log_signatures",
      "rows": [
        {
          "eventAlias": "unknown",
          "occurredAt": null,
          "signatureAlias": "failure",
          "streamAlias": "stream_a"
        },
        {
          "eventAlias": "outside",
          "occurredAt": 200,
          "signatureAlias": "failure",
          "streamAlias": null
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample_logs",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "partial",
      "basis": "supplied_normalized_log_signatures",
      "rows": [
        {
          "eventAlias": "outside",
          "occurredAt": 200,
          "signatureAlias": "failure",
          "streamAlias": null,
          "timeMembership": "outside_window"
        },
        {
          "eventAlias": "unknown",
          "occurredAt": null,
          "signatureAlias": "failure",
          "streamAlias": "stream_a",
          "timeMembership": "unknown"
        }
      ],
      "groups": [
        {
          "signatureAlias": "failure",
          "eventIndexes": [
            0,
            1
          ],
          "inWindowCount": 0,
          "outsideWindowCount": 1,
          "unknownTimeCount": 1,
          "firstInWindow": null,
          "lastInWindow": null,
          "spanSeconds": null,
          "knownStreamCount": 0,
          "unknownStreamEvents": 0,
          "recurrence": "none_observed"
        }
      ],
      "counts": {
        "supplied": 2,
        "knownInWindow": 0,
        "knownOutsideWindow": 1,
        "unknownTime": 1,
        "inWindowKnownSignature": 0,
        "inWindowUnknownSignature": 0,
        "distinctInWindowSignatures": 0,
        "recurrentSignatures": 0,
        "recurrentEvents": 0,
        "inWindowUnknownStream": 0
      },
      "recurrenceSharePercent": null,
      "recurrenceResolutionFraction": 0.5
    }
  },
  {
    "name": "aws_ec2_interface_relationship_snapshot",
    "args": {
      "scopeAlias": "selected_scope",
      "capturedAt": 500,
      "basis": "supplied_selected_interface_relationship_expectations",
      "selectionState": "complete",
      "interfacesState": "complete",
      "interfaces": [
        {
          "alias": "interface_a",
          "vpcAlias": "vpc_a",
          "subnetAlias": "subnet_a",
          "attachmentState": "attached",
          "instanceAlias": "instance_a"
        },
        {
          "alias": "interface_b",
          "vpcAlias": "vpc_a",
          "subnetAlias": "subnet_b",
          "attachmentState": "attached",
          "instanceAlias": "instance_b"
        },
        {
          "alias": "interface_c",
          "vpcAlias": null,
          "subnetAlias": null,
          "attachmentState": "unknown",
          "instanceAlias": null
        }
      ],
      "checks": [
        {
          "alias": "c_instance",
          "leftAlias": "interface_a",
          "rightAlias": "interface_c",
          "dimension": "attached_instance",
          "expectedRelation": "different"
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "selected_scope",
      "capturedAt": 500,
      "basis": "supplied_selected_interface_relationship_expectations",
      "selectionState": "complete",
      "interfacesState": "complete",
      "interfaces": [
        {
          "alias": "interface_a",
          "vpcAlias": "vpc_a",
          "subnetAlias": "subnet_a",
          "attachmentState": "attached",
          "instanceAlias": "instance_a"
        },
        {
          "alias": "interface_b",
          "vpcAlias": "vpc_a",
          "subnetAlias": "subnet_b",
          "attachmentState": "attached",
          "instanceAlias": "instance_b"
        },
        {
          "alias": "interface_c",
          "vpcAlias": null,
          "subnetAlias": null,
          "attachmentState": "unknown",
          "instanceAlias": null
        }
      ],
      "checks": [
        {
          "alias": "c_instance",
          "leftAlias": "interface_a",
          "rightAlias": "interface_c",
          "dimension": "attached_instance",
          "expectedRelation": "different",
          "leftObservation": "supplied",
          "rightObservation": "supplied",
          "observedRelation": "unknown",
          "classification": "inconclusive",
          "reason": "missing_relation_attribute"
        }
      ],
      "counts": {
        "selectedInterfaces": 3,
        "selectedChecks": 1,
        "matched": 0,
        "mismatched": 0,
        "inconclusive": 1,
        "notApplicable": 0,
        "comparable": 0
      },
      "mismatchSharePercent": null,
      "comparisonFraction": 0
    }
  },
  {
    "name": "aws_macie_bucket_finding_threshold_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_bucket_finding_observations",
      "findingsState": "complete",
      "minSeverity": "medium",
      "buckets": [
        {
          "alias": "a",
          "threshold": 1
        }
      ],
      "findings": [
        {
          "alias": "f1",
          "bucketAlias": null,
          "severity": "high"
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 500,
      "selectionState": "complete",
      "basis": "supplied_selected_bucket_finding_observations",
      "findingsState": "complete",
      "minSeverity": "medium",
      "findings": [
        {
          "alias": "f1",
          "bucketAlias": null,
          "severity": "high",
          "attribution": "unknown",
          "severityCheck": "meets"
        }
      ],
      "buckets": [
        {
          "alias": "a",
          "threshold": 1,
          "knownMatchingFindings": 0,
          "possibleAdditionalSuppliedFindings": 1,
          "maximumMatchingFindings": 1,
          "thresholdState": "indeterminate"
        }
      ],
      "coverage": {
        "state": "partial",
        "determinateBucketFraction": 0
      },
      "counts": {
        "selectedBuckets": 1,
        "suppliedFindings": 1,
        "selectedBucketAttributedFindings": 0,
        "outsideSelectionFindings": 0,
        "unknownBucketFindings": 1,
        "knownSeverityFindings": 1,
        "unknownSeverityFindings": 0,
        "observedQualifyingFindings": 1,
        "determinateBuckets": 0,
        "reachedThresholdBuckets": 0,
        "belowThresholdBuckets": 0,
        "indeterminateBuckets": 1
      },
      "reachedThresholdSharePercent": null
    }
  }
];
export const legacyNames = [
  "aws_cloudwatch_log_error_investigation",
  "aws_ec2_network_interface_diagnosis",
  "aws_security_ext_macie_finding_summary"
];
