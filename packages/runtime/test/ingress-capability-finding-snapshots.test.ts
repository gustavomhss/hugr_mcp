import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";

const fixture=fileURLToPath(new URL("./ingress-capability-finding-fixture-server.ts",import.meta.url));
const cases:SnapshotCase[]=[
  {
    "name": "aws_ec2_ingress_rule_match_snapshot",
    "args": {
      "scopeAlias": "selected_group",
      "capturedAt": 500,
      "basis": "supplied_selected_group_ingress_rules_and_ipv4_probes",
      "selectionState": "partial",
      "rulesState": "complete",
      "rules": [
        {
          "alias": "z_reference",
          "protocol": "tcp",
          "fromPort": 443,
          "toPort": 443,
          "source": {
            "kind": "security_group",
            "alias": "caller_group"
          }
        },
        {
          "alias": "b_web",
          "protocol": "tcp",
          "fromPort": 443,
          "toPort": 443,
          "source": {
            "kind": "ipv4_cidr",
            "cidr": "203.0.113.87/24"
          }
        },
        {
          "alias": "a_ssh",
          "protocol": "tcp",
          "fromPort": 22,
          "toPort": 22,
          "source": {
            "kind": "ipv4_cidr",
            "cidr": "198.51.100.9/32"
          }
        }
      ],
      "probes": [
        {
          "alias": "d_unknown",
          "sourceIpv4": "192.0.2.2",
          "protocol": "tcp",
          "port": 443
        },
        {
          "alias": "c_no_match",
          "sourceIpv4": "198.51.100.9",
          "protocol": "udp",
          "port": 22
        },
        {
          "alias": "b_web_match",
          "sourceIpv4": "203.0.113.255",
          "protocol": "tcp",
          "port": 443
        },
        {
          "alias": "a_ssh_match",
          "sourceIpv4": "198.51.100.9",
          "protocol": "tcp",
          "port": 22
        }
      ]
    },
    "expected": {
      "decision": {
        "verdict": "partial_ingress_rule_match_observations",
        "headline": "2 / 3 comparable selected IPv4 probes match at least one supplied ingress rule.",
        "score": 66.67,
        "score_semantics": "Matched / comparable selected IPv4 TCP/UDP probes (%); supplied rule matching, not risk or reachability.",
        "confidence": 0.75,
        "counts": {
          "selected": 4,
          "suppliedRules": 3,
          "matched": 2,
          "noMatch": 1,
          "unknown": 1,
          "comparable": 3,
          "unresolvedPairs": 2
        },
        "rationale": [
          "A known witness survives missing evidence. No-match requires a complete rule collection and no unresolved rule; incomplete probe selection does not change that result."
        ]
      },
      "findings": {
        "scopeAlias": "selected_group",
        "capturedAt": 500,
        "basis": "supplied_selected_group_ingress_rules_and_ipv4_probes",
        "selectionState": "partial",
        "rulesState": "complete",
        "rules": [
          {
            "alias": "a_ssh",
            "protocol": "tcp",
            "fromPort": 22,
            "toPort": 22,
            "source": {
              "kind": "ipv4_cidr",
              "cidr": "198.51.100.9/32"
            },
            "canonicalCidr": "198.51.100.9/32"
          },
          {
            "alias": "b_web",
            "protocol": "tcp",
            "fromPort": 443,
            "toPort": 443,
            "source": {
              "kind": "ipv4_cidr",
              "cidr": "203.0.113.87/24"
            },
            "canonicalCidr": "203.0.113.0/24"
          },
          {
            "alias": "z_reference",
            "protocol": "tcp",
            "fromPort": 443,
            "toPort": 443,
            "source": {
              "kind": "security_group",
              "alias": "caller_group"
            },
            "canonicalCidr": null
          }
        ],
        "probes": [
          {
            "alias": "a_ssh_match",
            "sourceIpv4": "198.51.100.9",
            "protocol": "tcp",
            "port": 22,
            "classification": "observed_rule_match",
            "matchingRuleAliases": [
              "a_ssh"
            ],
            "unresolvedRuleAliases": []
          },
          {
            "alias": "b_web_match",
            "sourceIpv4": "203.0.113.255",
            "protocol": "tcp",
            "port": 443,
            "classification": "observed_rule_match",
            "matchingRuleAliases": [
              "b_web"
            ],
            "unresolvedRuleAliases": [
              "z_reference"
            ]
          },
          {
            "alias": "c_no_match",
            "sourceIpv4": "198.51.100.9",
            "protocol": "udp",
            "port": 22,
            "classification": "no_rule_match_in_complete_snapshot",
            "matchingRuleAliases": [],
            "unresolvedRuleAliases": []
          },
          {
            "alias": "d_unknown",
            "sourceIpv4": "192.0.2.2",
            "protocol": "tcp",
            "port": 443,
            "classification": "rule_match_unknown",
            "matchingRuleAliases": [],
            "unresolvedRuleAliases": [
              "z_reference"
            ]
          }
        ],
        "counts": {
          "selected": 4,
          "suppliedRules": 3,
          "matched": 2,
          "noMatch": 1,
          "unknown": 1,
          "comparable": 3,
          "unresolvedPairs": 2
        },
        "matchSharePercent": 66.67,
        "probeResolutionFraction": 0.75
      }
    }
  },
  {
    "name": "stripe_capability_requirement_transition_snapshot",
    "args": {
      "scopeAlias": "sample",
      "basis": "supplied_same_account_capability_observations",
      "baselineAt": 100,
      "currentAt": 200,
      "selectionState": "complete",
      "capabilities": [
        {
          "alias": "transfers",
          "baseline": {
            "requested": false,
            "status": "unrequested",
            "deadline": {
              "state": "none"
            },
            "requirements": {
              "currentlyDue": {
                "state": "complete",
                "aliases": []
              },
              "pastDue": {
                "state": "complete",
                "aliases": []
              },
              "eventuallyDue": {
                "state": "complete",
                "aliases": []
              },
              "pendingVerification": {
                "state": "complete",
                "aliases": []
              }
            }
          },
          "current": {
            "requested": true,
            "status": "unrequested",
            "deadline": {
              "state": "none"
            },
            "requirements": {
              "currentlyDue": {
                "state": "complete",
                "aliases": []
              },
              "pastDue": {
                "state": "complete",
                "aliases": []
              },
              "eventuallyDue": {
                "state": "complete",
                "aliases": []
              },
              "pendingVerification": {
                "state": "complete",
                "aliases": []
              }
            }
          }
        },
        {
          "alias": "card",
          "baseline": {
            "requested": true,
            "status": "active",
            "deadline": {
              "state": "known",
              "timestamp": 150
            },
            "requirements": {
              "currentlyDue": {
                "state": "complete",
                "aliases": [
                  "shared",
                  "old"
                ]
              },
              "pastDue": {
                "state": "complete",
                "aliases": []
              },
              "eventuallyDue": {
                "state": "complete",
                "aliases": [
                  "shared"
                ]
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
            "status": "inactive",
            "deadline": {
              "state": "known",
              "timestamp": 250
            },
            "requirements": {
              "currentlyDue": {
                "state": "complete",
                "aliases": [
                  "shared",
                  "new"
                ]
              },
              "pastDue": {
                "state": "complete",
                "aliases": [
                  "shared"
                ]
              },
              "eventuallyDue": {
                "state": "complete",
                "aliases": [
                  "shared"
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
    "expected": {
      "decision": {
        "verdict": "observed_capability_status_change",
        "headline": "1 / 2 comparable supplied capability status pairs changed.",
        "score": 50,
        "score_semantics": "Changed / comparable known status pairs (%); descriptive change prevalence, not risk, readiness or payment availability.",
        "confidence": 1,
        "counts": {
          "selectedCapabilities": 2,
          "comparableStatusPairs": 2,
          "changedStatusPairs": 1,
          "comparableRequestPairs": 2,
          "changedRequestPairs": 1,
          "unknownStatuses": 0,
          "unknownRequests": 0,
          "activeGains": 0,
          "activeLosses": 1,
          "completeRequirementPairs": 8,
          "incompleteRequirementPairs": 0,
          "observedRequirementMemberships": 8,
          "knownDeadlines": 2,
          "absentDeadlines": 2,
          "unknownDeadlines": 0,
          "comparableDeadlinePairs": 1,
          "changedDeadlinePairs": 1
        },
        "rationale": [
          "Statuses are compared independently of requested flags, requirement evidence and deadlines.",
          "Confidence is observed status-pair coverage, not statistical certainty; supplied completeness and provenance are unverified."
        ]
      },
      "findings": {
        "scopeAlias": "sample",
        "basis": "supplied_same_account_capability_observations",
        "baselineAt": 100,
        "currentAt": 200,
        "selectionState": "complete",
        "capabilities": [
          {
            "alias": "card",
            "baseline": {
              "requested": true,
              "status": "active",
              "deadline": {
                "state": "known",
                "timestamp": 150
              },
              "requirements": {
                "currentlyDue": {
                  "state": "complete",
                  "aliases": [
                    "old",
                    "shared"
                  ]
                },
                "pastDue": {
                  "state": "complete",
                  "aliases": []
                },
                "eventuallyDue": {
                  "state": "complete",
                  "aliases": [
                    "shared"
                  ]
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
              "status": "inactive",
              "deadline": {
                "state": "known",
                "timestamp": 250
              },
              "requirements": {
                "currentlyDue": {
                  "state": "complete",
                  "aliases": [
                    "new",
                    "shared"
                  ]
                },
                "pastDue": {
                  "state": "complete",
                  "aliases": [
                    "shared"
                  ]
                },
                "eventuallyDue": {
                  "state": "complete",
                  "aliases": [
                    "shared"
                  ]
                },
                "pendingVerification": {
                  "state": "complete",
                  "aliases": []
                }
              }
            },
            "statusComparison": "changed",
            "requestedComparison": "unchanged",
            "activeTransition": "lost_active",
            "baselineDeadline": {
              "relation": "after_capture",
              "secondsToDeadline": 50
            },
            "currentDeadline": {
              "relation": "after_capture",
              "secondsToDeadline": 50
            },
            "deadlineShiftSeconds": 100,
            "deadlineComparison": "moved_later",
            "requirementChanges": {
              "currentlyDue": {
                "comparable": true,
                "added": [
                  "new"
                ],
                "removed": [
                  "old"
                ],
                "observedIntersectionCount": 1
              },
              "pastDue": {
                "comparable": true,
                "added": [
                  "shared"
                ],
                "removed": [],
                "observedIntersectionCount": 0
              },
              "eventuallyDue": {
                "comparable": true,
                "added": [],
                "removed": [],
                "observedIntersectionCount": 1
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
          },
          {
            "alias": "transfers",
            "baseline": {
              "requested": false,
              "status": "unrequested",
              "deadline": {
                "state": "none"
              },
              "requirements": {
                "currentlyDue": {
                  "state": "complete",
                  "aliases": []
                },
                "pastDue": {
                  "state": "complete",
                  "aliases": []
                },
                "eventuallyDue": {
                  "state": "complete",
                  "aliases": []
                },
                "pendingVerification": {
                  "state": "complete",
                  "aliases": []
                }
              }
            },
            "current": {
              "requested": true,
              "status": "unrequested",
              "deadline": {
                "state": "none"
              },
              "requirements": {
                "currentlyDue": {
                  "state": "complete",
                  "aliases": []
                },
                "pastDue": {
                  "state": "complete",
                  "aliases": []
                },
                "eventuallyDue": {
                  "state": "complete",
                  "aliases": []
                },
                "pendingVerification": {
                  "state": "complete",
                  "aliases": []
                }
              }
            },
            "statusComparison": "unchanged",
            "requestedComparison": "requested",
            "activeTransition": "neither_active",
            "baselineDeadline": {
              "relation": "none",
              "secondsToDeadline": null
            },
            "currentDeadline": {
              "relation": "none",
              "secondsToDeadline": null
            },
            "deadlineShiftSeconds": null,
            "deadlineComparison": "not_comparable",
            "requirementChanges": {
              "currentlyDue": {
                "comparable": true,
                "added": [],
                "removed": [],
                "observedIntersectionCount": 0
              },
              "pastDue": {
                "comparable": true,
                "added": [],
                "removed": [],
                "observedIntersectionCount": 0
              },
              "eventuallyDue": {
                "comparable": true,
                "added": [],
                "removed": [],
                "observedIntersectionCount": 0
              },
              "pendingVerification": {
                "comparable": true,
                "added": [],
                "removed": [],
                "observedIntersectionCount": 0
              }
            }
          }
        ],
        "counts": {
          "selectedCapabilities": 2,
          "comparableStatusPairs": 2,
          "changedStatusPairs": 1,
          "comparableRequestPairs": 2,
          "changedRequestPairs": 1,
          "unknownStatuses": 0,
          "unknownRequests": 0,
          "activeGains": 0,
          "activeLosses": 1,
          "completeRequirementPairs": 8,
          "incompleteRequirementPairs": 0,
          "observedRequirementMemberships": 8,
          "knownDeadlines": 2,
          "absentDeadlines": 2,
          "unknownDeadlines": 0,
          "comparableDeadlinePairs": 1,
          "changedDeadlinePairs": 1
        },
        "statusPairCoverageFraction": 1,
        "statusTransitionPercent": 50,
        "hasIncompleteEvidence": false
      }
    }
  },
  {
    "name": "aws_inspector_finding_selection_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "selectionState": "complete",
      "basis": "supplied_inspector_finding_observations",
      "criteria": {
        "statuses": [
          "SUPPRESSED",
          "ACTIVE"
        ],
        "severities": [
          "CRITICAL",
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
          "alias": "d_unknown",
          "status": "ACTIVE",
          "severity": "HIGH",
          "exploitAvailable": null,
          "fixAvailable": "PARTIAL"
        },
        {
          "alias": "c_excluded",
          "status": "CLOSED",
          "severity": null,
          "exploitAvailable": null,
          "fixAvailable": null
        },
        {
          "alias": "b_match",
          "status": "SUPPRESSED",
          "severity": "HIGH",
          "exploitAvailable": "YES",
          "fixAvailable": "PARTIAL"
        },
        {
          "alias": "a_match",
          "status": "ACTIVE",
          "severity": "CRITICAL",
          "exploitAvailable": "YES",
          "fixAvailable": "YES"
        }
      ]
    },
    "expected": {
      "decision": {
        "verdict": "partial_finding_selection",
        "headline": "2 / 3 determinate supplied findings match every criterion.",
        "score": 66.67,
        "score_semantics": "Matched / determinate supplied findings (%); explicit selection share only, not risk, exploitability or remediation priority.",
        "confidence": 0.75,
        "counts": {
          "selected": 4,
          "determinate": 3,
          "matched": 2,
          "notMatched": 1,
          "unknown": 1,
          "fullyObserved": 2,
          "statusKnown": 4,
          "statusUnknown": 0,
          "severityKnown": 3,
          "severityUnknown": 1,
          "exploitAvailabilityKnown": 2,
          "exploitAvailabilityUnknown": 2,
          "fixAvailabilityKnown": 3,
          "fixAvailabilityUnknown": 1
        },
        "rationale": [
          "Each field is checked independently. A known exclusion determines not_matched even when other fields are unknown.",
          "Only matched and not_matched rows enter the share. Coverage is determinate / supplied rows; partial selection is not extrapolated."
        ]
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 1000,
        "selectionState": "complete",
        "basis": "supplied_inspector_finding_observations",
        "criteria": {
          "statuses": [
            "ACTIVE",
            "SUPPRESSED"
          ],
          "severities": [
            "HIGH",
            "CRITICAL"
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
            "alias": "a_match",
            "status": "ACTIVE",
            "severity": "CRITICAL",
            "exploitAvailable": "YES",
            "fixAvailable": "YES",
            "statusCheck": "matched",
            "severityCheck": "matched",
            "exploitAvailabilityCheck": "matched",
            "fixAvailabilityCheck": "matched",
            "selectionCheck": "matched"
          },
          {
            "alias": "b_match",
            "status": "SUPPRESSED",
            "severity": "HIGH",
            "exploitAvailable": "YES",
            "fixAvailable": "PARTIAL",
            "statusCheck": "matched",
            "severityCheck": "matched",
            "exploitAvailabilityCheck": "matched",
            "fixAvailabilityCheck": "matched",
            "selectionCheck": "matched"
          },
          {
            "alias": "c_excluded",
            "status": "CLOSED",
            "severity": null,
            "exploitAvailable": null,
            "fixAvailable": null,
            "statusCheck": "not_matched",
            "severityCheck": "unknown",
            "exploitAvailabilityCheck": "unknown",
            "fixAvailabilityCheck": "unknown",
            "selectionCheck": "not_matched"
          },
          {
            "alias": "d_unknown",
            "status": "ACTIVE",
            "severity": "HIGH",
            "exploitAvailable": null,
            "fixAvailable": "PARTIAL",
            "statusCheck": "matched",
            "severityCheck": "matched",
            "exploitAvailabilityCheck": "unknown",
            "fixAvailabilityCheck": "matched",
            "selectionCheck": "unknown"
          }
        ],
        "counts": {
          "selected": 4,
          "determinate": 3,
          "matched": 2,
          "notMatched": 1,
          "unknown": 1,
          "fullyObserved": 2,
          "statusKnown": 4,
          "statusUnknown": 0,
          "severityKnown": 3,
          "severityUnknown": 1,
          "exploitAvailabilityKnown": 2,
          "exploitAvailabilityUnknown": 2,
          "fixAvailabilityKnown": 3,
          "fixAvailabilityUnknown": 1
        },
        "classificationCoverageFraction": 0.75,
        "matchingSharePercent": 66.67
      }
    }
  }
];
const unscoredCases=[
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
  }
];
const legacy=["aws_ec2_security_group_audit","stripe_account_capability_inspector","aws_security_vulnerability_triage"];
const bytes=(value:unknown)=>Buffer.byteLength(JSON.stringify(value),"utf8");

describe("offline ingress rules, capability transitions and finding selection",()=>{
 it("preserves canonical scored results in both real stdio modes",async()=>{
  await verifySnapshotTextParity(fixture,cases,"HUGR_INGRESS_CAPABILITY_FINDING_STDIO");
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
   console.info("HUGR_INGRESS_CAPABILITY_FINDING_UNSCORED "+JSON.stringify({tool:t.name,structuredBytes:bytes(full[i]!.structuredContent),findingsParity:true,textModes:2}));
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
