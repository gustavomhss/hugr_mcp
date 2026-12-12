// Frozen complete expected findings. Four pairs authored by root from approved contracts;
// WAF and Radar pairs authored independently by a non-owner agent and reviewed by root.
// No analyzer imports or derived expectations at execution time.

export const scoredCases = [
  {
    "name": "cf_account_actor_reference_snapshot",
    "args": {
      "scopeAlias": "account_review",
      "accountAlias": "acct_a",
      "capturedAt": 1000,
      "basis": "supplied_account_actor_references",
      "windowStart": 900,
      "windowEnd": 1100,
      "audit": {
        "state": "complete",
        "accountAlias": "acct_a",
        "observedAt": 990,
        "records": [
          {
            "alias": "evt_f",
            "actorKind": "unknown",
            "actorAlias": "actor_a",
            "occurredAt": 900,
            "actionAlias": "unknown_actor_action",
            "actionResult": "failure"
          },
          {
            "alias": "evt_d",
            "actorKind": "token",
            "actorAlias": "actor_missing",
            "occurredAt": null,
            "actionAlias": null,
            "actionResult": "unknown"
          },
          {
            "alias": "evt_b",
            "actorKind": "member",
            "actorAlias": "actor_missing",
            "occurredAt": 850,
            "actionAlias": "write",
            "actionResult": "failure"
          },
          {
            "alias": "evt_e",
            "actorKind": "other",
            "actorAlias": "actor_a",
            "occurredAt": 1100,
            "actionAlias": "other_action",
            "actionResult": "success"
          },
          {
            "alias": "evt_c",
            "actorKind": "token",
            "actorAlias": "actor_t",
            "occurredAt": 1200,
            "actionAlias": "token_check",
            "actionResult": "other"
          },
          {
            "alias": "evt_a",
            "actorKind": "member",
            "actorAlias": "actor_a",
            "occurredAt": 1000,
            "actionAlias": "read",
            "actionResult": "success"
          }
        ]
      },
      "members": {
        "state": "complete",
        "accountAlias": "acct_a",
        "observedAt": 1010,
        "records": [
          {
            "alias": "member_c",
            "actorAlias": "actor_b",
            "status": "other",
            "twoFactorEnabled": true
          },
          {
            "alias": "member_a",
            "actorAlias": "actor_a",
            "status": "accepted",
            "twoFactorEnabled": true
          },
          {
            "alias": "member_b",
            "actorAlias": "actor_a",
            "status": "pending",
            "twoFactorEnabled": false
          }
        ]
      },
      "tokens": {
        "state": "partial",
        "accountAlias": "acct_a",
        "observedAt": 980,
        "records": [
          {
            "alias": "token_b",
            "actorAlias": "actor_x",
            "status": "expired"
          },
          {
            "alias": "token_c",
            "actorAlias": null,
            "status": "unknown"
          },
          {
            "alias": "token_a",
            "actorAlias": "actor_t",
            "status": "active"
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 66.67,
        "confidence": 0.5,
        "verdict": "partial_account_actor_references"
      },
      "findings": {
        "scopeAlias": "account_review",
        "accountAlias": "acct_a",
        "capturedAt": 1000,
        "basis": "supplied_account_actor_references",
        "windowStart": 900,
        "windowEnd": 1100,
        "audit": {
          "state": "complete",
          "accountAlias": "acct_a",
          "observedAt": 990,
          "records": [
            {
              "alias": "evt_a",
              "actorKind": "member",
              "actorAlias": "actor_a",
              "occurredAt": 1000,
              "actionAlias": "read",
              "actionResult": "success",
              "captureOffsetSeconds": 0,
              "windowMembership": "inside",
              "rawMemberIndexes": [
                0,
                1
              ],
              "rawTokenIndexes": [],
              "reference": "present",
              "reason": "matching_actor_alias"
            },
            {
              "alias": "evt_b",
              "actorKind": "member",
              "actorAlias": "actor_missing",
              "occurredAt": 850,
              "actionAlias": "write",
              "actionResult": "failure",
              "captureOffsetSeconds": 150,
              "windowMembership": "outside",
              "rawMemberIndexes": [],
              "rawTokenIndexes": [],
              "reference": "not_observed",
              "reason": "complete_inventory_no_match"
            },
            {
              "alias": "evt_c",
              "actorKind": "token",
              "actorAlias": "actor_t",
              "occurredAt": 1200,
              "actionAlias": "token_check",
              "actionResult": "other",
              "captureOffsetSeconds": -200,
              "windowMembership": "outside",
              "rawMemberIndexes": [],
              "rawTokenIndexes": [
                0
              ],
              "reference": "present",
              "reason": "matching_actor_alias"
            },
            {
              "alias": "evt_d",
              "actorKind": "token",
              "actorAlias": "actor_missing",
              "occurredAt": null,
              "actionAlias": null,
              "actionResult": "unknown",
              "captureOffsetSeconds": null,
              "windowMembership": "unknown",
              "rawMemberIndexes": [],
              "rawTokenIndexes": [],
              "reference": "unknown",
              "reason": "inventory_actor_alias_unknown"
            },
            {
              "alias": "evt_e",
              "actorKind": "other",
              "actorAlias": "actor_a",
              "occurredAt": 1100,
              "actionAlias": "other_action",
              "actionResult": "success",
              "captureOffsetSeconds": -100,
              "windowMembership": "inside",
              "rawMemberIndexes": [],
              "rawTokenIndexes": [],
              "reference": "not_applicable",
              "reason": "other_actor_kind"
            },
            {
              "alias": "evt_f",
              "actorKind": "unknown",
              "actorAlias": "actor_a",
              "occurredAt": 900,
              "actionAlias": "unknown_actor_action",
              "actionResult": "failure",
              "captureOffsetSeconds": 100,
              "windowMembership": "inside",
              "rawMemberIndexes": [],
              "rawTokenIndexes": [],
              "reference": "unknown",
              "reason": "actor_kind_unknown"
            }
          ],
          "scopeIdentity": "matched",
          "captureOffsetSeconds": 10
        },
        "members": {
          "state": "complete",
          "accountAlias": "acct_a",
          "observedAt": 1010,
          "records": [
            {
              "alias": "member_a",
              "actorAlias": "actor_a",
              "status": "accepted",
              "twoFactorEnabled": true,
              "rawEventIndexes": [
                0
              ]
            },
            {
              "alias": "member_b",
              "actorAlias": "actor_a",
              "status": "pending",
              "twoFactorEnabled": false,
              "rawEventIndexes": [
                0
              ]
            },
            {
              "alias": "member_c",
              "actorAlias": "actor_b",
              "status": "other",
              "twoFactorEnabled": true,
              "rawEventIndexes": []
            }
          ],
          "scopeIdentity": "matched",
          "captureOffsetSeconds": -10
        },
        "tokens": {
          "state": "partial",
          "accountAlias": "acct_a",
          "observedAt": 980,
          "records": [
            {
              "alias": "token_a",
              "actorAlias": "actor_t",
              "status": "active",
              "rawEventIndexes": [
                2
              ]
            },
            {
              "alias": "token_b",
              "actorAlias": "actor_x",
              "status": "expired",
              "rawEventIndexes": []
            },
            {
              "alias": "token_c",
              "actorAlias": null,
              "status": "unknown",
              "rawEventIndexes": []
            }
          ],
          "scopeIdentity": "matched",
          "captureOffsetSeconds": 20
        },
        "unusedMemberIndexes": [
          2
        ],
        "unusedTokenIndexes": [
          1,
          2
        ],
        "summary": {
          "auditEvents": 6,
          "memberRecords": 3,
          "tokenRecords": 3,
          "presentReferences": 2,
          "notObservedReferences": 1,
          "unresolvedReferences": 2,
          "notApplicableEvents": 1,
          "insideWindowEvents": 3,
          "outsideWindowEvents": 2,
          "unknownTimeEvents": 1,
          "successfulActions": 2,
          "failedActions": 2,
          "otherActions": 1,
          "unknownActions": 1,
          "memberAliasMatches": 2,
          "tokenAliasMatches": 1,
          "referencedMemberRecords": 2,
          "referencedTokenRecords": 1,
          "twoFactorEnabledMembers": 2,
          "twoFactorDisabledMembers": 1,
          "unknownTwoFactorMembers": 0,
          "activeTokens": 1,
          "disabledTokens": 0,
          "expiredTokens": 1,
          "otherStatusTokens": 0,
          "unknownStatusTokens": 1
        },
        "presentReferenceSharePercent": 66.67,
        "referenceComparisonCoverage": 0.5,
        "dataQuality": "partial"
      }
    }
  },
  {
    "name": "cf_campaign_indicator_issue_snapshot",
    "args": {
      "scopeAlias": "campaign_review",
      "accountAlias": "acct_a",
      "datasetAlias": "dataset_a",
      "eventAlias": "event_a",
      "capturedAt": 1000,
      "basis": "supplied_campaign_indicator_issue_references",
      "indicators": {
        "state": "complete",
        "accountAlias": "acct_a",
        "records": [
          {
            "alias": "indicator_e",
            "kind": "unknown",
            "valueAlias": "unclassified_value",
            "eventReferences": {
              "state": "partial",
              "records": []
            },
            "updatedAt": 800
          },
          {
            "alias": "indicator_d",
            "kind": "domain",
            "valueAlias": "domain_a",
            "eventReferences": {
              "state": "complete",
              "records": [
                {
                  "datasetAlias": "dataset_other",
                  "eventAlias": "event_a"
                }
              ]
            },
            "updatedAt": null
          },
          {
            "alias": "indicator_b",
            "kind": "address",
            "valueAlias": "address_b",
            "eventReferences": {
              "state": "complete",
              "records": [
                {
                  "datasetAlias": "dataset_a",
                  "eventAlias": "event_a"
                }
              ]
            },
            "updatedAt": 900
          },
          {
            "alias": "indicator_c",
            "kind": "domain",
            "valueAlias": "domain_missing",
            "eventReferences": {
              "state": "complete",
              "records": [
                {
                  "datasetAlias": "dataset_a",
                  "eventAlias": "event_a"
                }
              ]
            },
            "updatedAt": 1000
          },
          {
            "alias": "indicator_a",
            "kind": "domain",
            "valueAlias": "domain_a",
            "eventReferences": {
              "state": "partial",
              "records": [
                {
                  "datasetAlias": "dataset_other",
                  "eventAlias": "event_a"
                },
                {
                  "datasetAlias": "dataset_a",
                  "eventAlias": "event_a"
                }
              ]
            },
            "updatedAt": 1100
          }
        ]
      },
      "issues": {
        "state": "complete",
        "accountAlias": "acct_a",
        "records": [
          {
            "alias": "issue_c",
            "domainReference": {
              "state": "present",
              "alias": "domain_c"
            },
            "addressReference": {
              "state": "unknown",
              "alias": null
            },
            "severity": "unknown",
            "resolution": "other",
            "observedAt": null
          },
          {
            "alias": "issue_a",
            "domainReference": {
              "state": "present",
              "alias": "domain_a"
            },
            "addressReference": {
              "state": "confirmed_absent",
              "alias": null
            },
            "severity": "high",
            "resolution": "open",
            "observedAt": 990
          },
          {
            "alias": "issue_b",
            "domainReference": {
              "state": "confirmed_absent",
              "alias": null
            },
            "addressReference": {
              "state": "present",
              "alias": "address_b"
            },
            "severity": "low",
            "resolution": "resolved",
            "observedAt": 1100
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 66.67,
        "confidence": 0.75,
        "verdict": "partial_campaign_indicator_associations"
      },
      "findings": {
        "scopeAlias": "campaign_review",
        "accountAlias": "acct_a",
        "datasetAlias": "dataset_a",
        "eventAlias": "event_a",
        "capturedAt": 1000,
        "basis": "supplied_campaign_indicator_issue_references",
        "indicators": {
          "state": "complete",
          "accountAlias": "acct_a",
          "records": [
            {
              "alias": "indicator_a",
              "kind": "domain",
              "valueAlias": "domain_a",
              "eventReferences": {
                "state": "partial",
                "records": [
                  {
                    "datasetAlias": "dataset_a",
                    "eventAlias": "event_a"
                  },
                  {
                    "datasetAlias": "dataset_other",
                    "eventAlias": "event_a"
                  }
                ]
              },
              "updatedAt": 1100,
              "updatedAgeSeconds": -100,
              "campaignMembership": "referenced",
              "campaignReason": "explicit_reference",
              "matchingIssueIndexes": [
                0
              ],
              "unresolvedIssueIndexes": [],
              "association": "matched",
              "reason": "literal_reference"
            },
            {
              "alias": "indicator_b",
              "kind": "address",
              "valueAlias": "address_b",
              "eventReferences": {
                "state": "complete",
                "records": [
                  {
                    "datasetAlias": "dataset_a",
                    "eventAlias": "event_a"
                  }
                ]
              },
              "updatedAt": 900,
              "updatedAgeSeconds": 100,
              "campaignMembership": "referenced",
              "campaignReason": "explicit_reference",
              "matchingIssueIndexes": [
                1
              ],
              "unresolvedIssueIndexes": [
                2
              ],
              "association": "matched",
              "reason": "literal_reference"
            },
            {
              "alias": "indicator_c",
              "kind": "domain",
              "valueAlias": "domain_missing",
              "eventReferences": {
                "state": "complete",
                "records": [
                  {
                    "datasetAlias": "dataset_a",
                    "eventAlias": "event_a"
                  }
                ]
              },
              "updatedAt": 1000,
              "updatedAgeSeconds": 0,
              "campaignMembership": "referenced",
              "campaignReason": "explicit_reference",
              "matchingIssueIndexes": [],
              "unresolvedIssueIndexes": [],
              "association": "unmatched",
              "reason": "complete_without_reference"
            },
            {
              "alias": "indicator_d",
              "kind": "domain",
              "valueAlias": "domain_a",
              "eventReferences": {
                "state": "complete",
                "records": [
                  {
                    "datasetAlias": "dataset_other",
                    "eventAlias": "event_a"
                  }
                ]
              },
              "updatedAt": null,
              "updatedAgeSeconds": null,
              "campaignMembership": "not_referenced",
              "campaignReason": "complete_without_reference",
              "matchingIssueIndexes": [
                0
              ],
              "unresolvedIssueIndexes": [],
              "association": "not_in_campaign",
              "reason": "outside_selected_campaign"
            },
            {
              "alias": "indicator_e",
              "kind": "unknown",
              "valueAlias": "unclassified_value",
              "eventReferences": {
                "state": "partial",
                "records": []
              },
              "updatedAt": 800,
              "updatedAgeSeconds": 200,
              "campaignMembership": "unknown",
              "campaignReason": "references_partial",
              "matchingIssueIndexes": [],
              "unresolvedIssueIndexes": [
                0,
                1,
                2
              ],
              "association": "unknown",
              "reason": "campaign_membership_unknown"
            }
          ],
          "scopeIdentity": "matched"
        },
        "issues": {
          "state": "complete",
          "accountAlias": "acct_a",
          "records": [
            {
              "alias": "issue_a",
              "domainReference": {
                "state": "present",
                "alias": "domain_a"
              },
              "addressReference": {
                "state": "confirmed_absent",
                "alias": null
              },
              "severity": "high",
              "resolution": "open",
              "observedAt": 990,
              "observedAgeSeconds": 10,
              "matchingIndicatorIndexes": [
                0,
                3
              ],
              "unresolvedIndicatorIndexes": [
                4
              ]
            },
            {
              "alias": "issue_b",
              "domainReference": {
                "state": "confirmed_absent",
                "alias": null
              },
              "addressReference": {
                "state": "present",
                "alias": "address_b"
              },
              "severity": "low",
              "resolution": "resolved",
              "observedAt": 1100,
              "observedAgeSeconds": -100,
              "matchingIndicatorIndexes": [
                1
              ],
              "unresolvedIndicatorIndexes": [
                4
              ]
            },
            {
              "alias": "issue_c",
              "domainReference": {
                "state": "present",
                "alias": "domain_c"
              },
              "addressReference": {
                "state": "unknown",
                "alias": null
              },
              "severity": "unknown",
              "resolution": "other",
              "observedAt": null,
              "observedAgeSeconds": null,
              "matchingIndicatorIndexes": [],
              "unresolvedIndicatorIndexes": [
                1,
                4
              ]
            }
          ],
          "scopeIdentity": "matched"
        },
        "summary": {
          "indicators": 5,
          "campaignReferencedIndicators": 3,
          "campaignUnreferencedIndicators": 1,
          "campaignUnknownIndicators": 1,
          "matchedIndicators": 2,
          "unmatchedIndicators": 1,
          "unresolvedIndicators": 1,
          "excludedIndicators": 1,
          "issues": 3,
          "rawMatchingPairs": 3,
          "rawUnresolvedPairs": 4,
          "rawNonmatchingPairs": 8,
          "issuesWithLiteralMatches": 2,
          "severityCounts": {
            "critical": 0,
            "high": 1,
            "medium": 0,
            "low": 1,
            "other": 0,
            "unknown": 1
          },
          "resolutionCounts": {
            "open": 1,
            "resolved": 1,
            "other": 1,
            "unknown": 0
          }
        },
        "matchingIndicatorSharePercent": 66.67,
        "associationCoverage": 0.75,
        "dataQuality": "partial"
      }
    }
  },
  {
    "name": "cf_route_tunnel_reference_snapshot",
    "args": {
      "scopeAlias": "network_review",
      "accountAlias": "acct_a",
      "capturedAt": 1000,
      "basis": "supplied_route_tunnel_references",
      "tunnels": {
        "state": "complete",
        "accountAlias": "acct_a",
        "observedAt": 1015,
        "records": [
          {
            "alias": "tun_c",
            "kind": "other",
            "cloudflareEndpointAlias": "ep_c",
            "customerEndpointAlias": "ep_d",
            "healthCheckEnabled": false
          },
          {
            "alias": "tun_b",
            "kind": "ipsec",
            "cloudflareEndpointAlias": "ep_a",
            "customerEndpointAlias": "ep_a",
            "healthCheckEnabled": false
          },
          {
            "alias": "tun_d",
            "kind": "unknown",
            "cloudflareEndpointAlias": "ep_e",
            "customerEndpointAlias": "ep_f",
            "healthCheckEnabled": null
          },
          {
            "alias": "tun_a",
            "kind": "gre",
            "cloudflareEndpointAlias": "ep_a",
            "customerEndpointAlias": "ep_b",
            "healthCheckEnabled": true
          }
        ]
      },
      "routes": {
        "state": "partial",
        "accountAlias": "acct_a",
        "observedAt": 970,
        "records": [
          {
            "alias": "route_d",
            "prefixAlias": "prefix_d",
            "nextHopAlias": null,
            "priority": 5,
            "weight": 1
          },
          {
            "alias": "route_b",
            "prefixAlias": "prefix_b",
            "nextHopAlias": "ep_c",
            "priority": 100,
            "weight": null
          },
          {
            "alias": "route_c",
            "prefixAlias": null,
            "nextHopAlias": "ep_missing",
            "priority": null,
            "weight": 2
          },
          {
            "alias": "route_a",
            "prefixAlias": "prefix_a",
            "nextHopAlias": "ep_a",
            "priority": 0,
            "weight": 0
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 66.67,
        "confidence": 0.75,
        "verdict": "partial_route_tunnel_references"
      },
      "findings": {
        "scopeAlias": "network_review",
        "accountAlias": "acct_a",
        "capturedAt": 1000,
        "basis": "supplied_route_tunnel_references",
        "tunnels": {
          "state": "complete",
          "accountAlias": "acct_a",
          "observedAt": 1015,
          "records": [
            {
              "alias": "tun_a",
              "kind": "gre",
              "cloudflareEndpointAlias": "ep_a",
              "customerEndpointAlias": "ep_b",
              "healthCheckEnabled": true,
              "matchingRouteIndexes": [
                0
              ],
              "unresolvedRouteIndexes": [
                3
              ]
            },
            {
              "alias": "tun_b",
              "kind": "ipsec",
              "cloudflareEndpointAlias": "ep_a",
              "customerEndpointAlias": "ep_a",
              "healthCheckEnabled": false,
              "matchingRouteIndexes": [
                0
              ],
              "unresolvedRouteIndexes": [
                3
              ]
            },
            {
              "alias": "tun_c",
              "kind": "other",
              "cloudflareEndpointAlias": "ep_c",
              "customerEndpointAlias": "ep_d",
              "healthCheckEnabled": false,
              "matchingRouteIndexes": [
                1
              ],
              "unresolvedRouteIndexes": [
                3
              ]
            },
            {
              "alias": "tun_d",
              "kind": "unknown",
              "cloudflareEndpointAlias": "ep_e",
              "customerEndpointAlias": "ep_f",
              "healthCheckEnabled": null,
              "matchingRouteIndexes": [],
              "unresolvedRouteIndexes": [
                3
              ]
            }
          ],
          "scopeIdentity": "matched",
          "captureOffsetSeconds": -15
        },
        "routes": {
          "state": "partial",
          "accountAlias": "acct_a",
          "observedAt": 970,
          "records": [
            {
              "alias": "route_a",
              "prefixAlias": "prefix_a",
              "nextHopAlias": "ep_a",
              "priority": 0,
              "weight": 0,
              "matchingTunnels": [
                {
                  "tunnelIndex": 0,
                  "matchingEndpoints": [
                    "cloudflare"
                  ]
                },
                {
                  "tunnelIndex": 1,
                  "matchingEndpoints": [
                    "cloudflare",
                    "customer"
                  ]
                }
              ],
              "unresolvedTunnelIndexes": [],
              "reference": "present",
              "reason": "matching_endpoint_alias"
            },
            {
              "alias": "route_b",
              "prefixAlias": "prefix_b",
              "nextHopAlias": "ep_c",
              "priority": 100,
              "weight": null,
              "matchingTunnels": [
                {
                  "tunnelIndex": 2,
                  "matchingEndpoints": [
                    "cloudflare"
                  ]
                }
              ],
              "unresolvedTunnelIndexes": [],
              "reference": "present",
              "reason": "matching_endpoint_alias"
            },
            {
              "alias": "route_c",
              "prefixAlias": null,
              "nextHopAlias": "ep_missing",
              "priority": null,
              "weight": 2,
              "matchingTunnels": [],
              "unresolvedTunnelIndexes": [],
              "reference": "not_observed",
              "reason": "complete_tunnels_no_match"
            },
            {
              "alias": "route_d",
              "prefixAlias": "prefix_d",
              "nextHopAlias": null,
              "priority": 5,
              "weight": 1,
              "matchingTunnels": [],
              "unresolvedTunnelIndexes": [
                0,
                1,
                2,
                3
              ],
              "reference": "unknown",
              "reason": "next_hop_unknown"
            }
          ],
          "scopeIdentity": "matched",
          "captureOffsetSeconds": 30
        },
        "unreferencedTunnelIndexes": [
          3
        ],
        "summary": {
          "tunnels": 4,
          "routes": 4,
          "presentReferences": 2,
          "notObservedReferences": 1,
          "unresolvedReferences": 1,
          "matchingPairs": 3,
          "unresolvedPairs": 4,
          "nonMatchingPairs": 9,
          "referencedTunnels": 3,
          "unreferencedTunnels": 1,
          "healthChecksEnabled": 1,
          "healthChecksDisabled": 2,
          "unknownHealthChecks": 1,
          "greTunnels": 1,
          "ipsecTunnels": 1,
          "otherKindTunnels": 1,
          "unknownKindTunnels": 1,
          "routesWithKnownPriority": 3,
          "routesWithKnownWeight": 3
        },
        "presentReferenceSharePercent": 66.67,
        "referenceComparisonCoverage": 0.75,
        "dataQuality": "partial"
      }
    }
  },
  {
    "name": "cf_email_url_verdict_snapshot",
    "args": {
      "scopeAlias": "email_review",
      "accountAlias": "acct_a",
      "messageAlias": "message_a",
      "capturedAt": 1000,
      "basis": "supplied_email_url_scan_observations",
      "message": {
        "outcome": "found",
        "returnedAccountAlias": "acct_a",
        "returnedMessageAlias": "message_a",
        "sentAt": 950,
        "disposition": "MALICIOUS"
      },
      "detections": {
        "state": "partial",
        "accountAlias": "acct_a",
        "messageAlias": "message_a",
        "records": [
          {
            "alias": "finding_g",
            "urlAlias": null,
            "verdict": "SPAM",
            "categoryAlias": "category_g"
          },
          {
            "alias": "finding_e",
            "urlAlias": "url_d",
            "verdict": "OTHER",
            "categoryAlias": null
          },
          {
            "alias": "finding_c",
            "urlAlias": "url_a",
            "verdict": "SUSPICIOUS",
            "categoryAlias": "category_c"
          },
          {
            "alias": "finding_a",
            "urlAlias": "url_a",
            "verdict": "MALICIOUS",
            "categoryAlias": "category_a"
          },
          {
            "alias": "finding_f",
            "urlAlias": "url_missing",
            "verdict": "UNKNOWN",
            "categoryAlias": "category_f"
          },
          {
            "alias": "finding_b",
            "urlAlias": "url_b",
            "verdict": "NONE",
            "categoryAlias": "category_b"
          },
          {
            "alias": "finding_d",
            "urlAlias": "url_c",
            "verdict": "MALICIOUS-BEC",
            "categoryAlias": "category_d"
          }
        ]
      },
      "scans": {
        "state": "complete",
        "lookups": [
          {
            "requestedAccountAlias": "acct_other",
            "requestedUrlAlias": "url_a",
            "outcome": "found",
            "returnedAccountAlias": "acct_other",
            "returnedUrlAlias": "url_a",
            "scanAlias": "scan_foreign",
            "hasVerdicts": null,
            "malicious": true,
            "scannedAt": 1300
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_d",
            "outcome": "confirmed_absent",
            "returnedAccountAlias": null,
            "returnedUrlAlias": null,
            "scanAlias": null,
            "hasVerdicts": null,
            "malicious": null,
            "scannedAt": null
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_b",
            "outcome": "found",
            "returnedAccountAlias": "acct_a",
            "returnedUrlAlias": "url_b",
            "scanAlias": "scan_b",
            "hasVerdicts": true,
            "malicious": false,
            "scannedAt": 1050
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_unused",
            "outcome": "found",
            "returnedAccountAlias": "acct_other",
            "returnedUrlAlias": "url_unused",
            "scanAlias": "scan_unused",
            "hasVerdicts": true,
            "malicious": false,
            "scannedAt": null
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_c",
            "outcome": "found",
            "returnedAccountAlias": "acct_a",
            "returnedUrlAlias": "url_c",
            "scanAlias": "scan_c",
            "hasVerdicts": false,
            "malicious": true,
            "scannedAt": 975
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_a",
            "outcome": "found",
            "returnedAccountAlias": "acct_a",
            "returnedUrlAlias": "url_a",
            "scanAlias": "scan_a",
            "hasVerdicts": true,
            "malicious": true,
            "scannedAt": 900
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 66.67,
        "confidence": 0.42857142857142855,
        "verdict": "partial_email_url_verdict_observations"
      },
      "findings": {
        "scopeAlias": "email_review",
        "accountAlias": "acct_a",
        "messageAlias": "message_a",
        "capturedAt": 1000,
        "basis": "supplied_email_url_scan_observations",
        "message": {
          "outcome": "found",
          "returnedAccountAlias": "acct_a",
          "returnedMessageAlias": "message_a",
          "sentAt": 950,
          "disposition": "MALICIOUS",
          "accountIdentity": "matched",
          "messageIdentity": "matched",
          "sentAgeSeconds": 50
        },
        "detections": {
          "state": "partial",
          "accountAlias": "acct_a",
          "messageAlias": "message_a",
          "records": [
            {
              "alias": "finding_a",
              "urlAlias": "url_a",
              "verdict": "MALICIOUS",
              "categoryAlias": "category_a",
              "lookupIndex": 0,
              "referenceStatus": "matched",
              "referenceReason": "identity_matched",
              "verdictStatus": "malicious",
              "verdictReason": "reported_true",
              "scanOffsetFromMessageSeconds": -50
            },
            {
              "alias": "finding_b",
              "urlAlias": "url_b",
              "verdict": "NONE",
              "categoryAlias": "category_b",
              "lookupIndex": 1,
              "referenceStatus": "matched",
              "referenceReason": "identity_matched",
              "verdictStatus": "not_malicious",
              "verdictReason": "reported_false",
              "scanOffsetFromMessageSeconds": 100
            },
            {
              "alias": "finding_c",
              "urlAlias": "url_a",
              "verdict": "SUSPICIOUS",
              "categoryAlias": "category_c",
              "lookupIndex": 0,
              "referenceStatus": "matched",
              "referenceReason": "identity_matched",
              "verdictStatus": "malicious",
              "verdictReason": "reported_true",
              "scanOffsetFromMessageSeconds": -50
            },
            {
              "alias": "finding_d",
              "urlAlias": "url_c",
              "verdict": "MALICIOUS-BEC",
              "categoryAlias": "category_d",
              "lookupIndex": 2,
              "referenceStatus": "matched",
              "referenceReason": "identity_matched",
              "verdictStatus": "unavailable",
              "verdictReason": "scan_has_no_verdicts",
              "scanOffsetFromMessageSeconds": 25
            },
            {
              "alias": "finding_e",
              "urlAlias": "url_d",
              "verdict": "OTHER",
              "categoryAlias": null,
              "lookupIndex": 3,
              "referenceStatus": "confirmed_absent",
              "referenceReason": "lookup_confirmed_absent",
              "verdictStatus": "unknown",
              "verdictReason": "lookup_absent",
              "scanOffsetFromMessageSeconds": null
            },
            {
              "alias": "finding_f",
              "urlAlias": "url_missing",
              "verdict": "UNKNOWN",
              "categoryAlias": "category_f",
              "lookupIndex": null,
              "referenceStatus": "unknown",
              "referenceReason": "lookup_not_supplied",
              "verdictStatus": "unknown",
              "verdictReason": "reference_unresolved",
              "scanOffsetFromMessageSeconds": null
            },
            {
              "alias": "finding_g",
              "urlAlias": null,
              "verdict": "SPAM",
              "categoryAlias": "category_g",
              "lookupIndex": null,
              "referenceStatus": "unknown",
              "referenceReason": "url_reference_unknown",
              "verdictStatus": "unknown",
              "verdictReason": "reference_unresolved",
              "scanOffsetFromMessageSeconds": null
            }
          ],
          "accountIdentity": "matched",
          "messageIdentity": "matched"
        },
        "scans": {
          "state": "complete",
          "lookups": [
            {
              "requestedAccountAlias": "acct_a",
              "requestedUrlAlias": "url_a",
              "outcome": "found",
              "returnedAccountAlias": "acct_a",
              "returnedUrlAlias": "url_a",
              "scanAlias": "scan_a",
              "hasVerdicts": true,
              "malicious": true,
              "scannedAt": 900,
              "returnedAccountIdentity": "matched",
              "returnedUrlIdentity": "matched",
              "scannedAgeSeconds": 100,
              "referencedBy": [
                0,
                2
              ]
            },
            {
              "requestedAccountAlias": "acct_a",
              "requestedUrlAlias": "url_b",
              "outcome": "found",
              "returnedAccountAlias": "acct_a",
              "returnedUrlAlias": "url_b",
              "scanAlias": "scan_b",
              "hasVerdicts": true,
              "malicious": false,
              "scannedAt": 1050,
              "returnedAccountIdentity": "matched",
              "returnedUrlIdentity": "matched",
              "scannedAgeSeconds": -50,
              "referencedBy": [
                1
              ]
            },
            {
              "requestedAccountAlias": "acct_a",
              "requestedUrlAlias": "url_c",
              "outcome": "found",
              "returnedAccountAlias": "acct_a",
              "returnedUrlAlias": "url_c",
              "scanAlias": "scan_c",
              "hasVerdicts": false,
              "malicious": true,
              "scannedAt": 975,
              "returnedAccountIdentity": "matched",
              "returnedUrlIdentity": "matched",
              "scannedAgeSeconds": 25,
              "referencedBy": [
                3
              ]
            },
            {
              "requestedAccountAlias": "acct_a",
              "requestedUrlAlias": "url_d",
              "outcome": "confirmed_absent",
              "returnedAccountAlias": null,
              "returnedUrlAlias": null,
              "scanAlias": null,
              "hasVerdicts": null,
              "malicious": null,
              "scannedAt": null,
              "returnedAccountIdentity": "not_returned",
              "returnedUrlIdentity": "not_returned",
              "scannedAgeSeconds": null,
              "referencedBy": [
                4
              ]
            },
            {
              "requestedAccountAlias": "acct_a",
              "requestedUrlAlias": "url_unused",
              "outcome": "found",
              "returnedAccountAlias": "acct_other",
              "returnedUrlAlias": "url_unused",
              "scanAlias": "scan_unused",
              "hasVerdicts": true,
              "malicious": false,
              "scannedAt": null,
              "returnedAccountIdentity": "mismatch",
              "returnedUrlIdentity": "matched",
              "scannedAgeSeconds": null,
              "referencedBy": []
            },
            {
              "requestedAccountAlias": "acct_other",
              "requestedUrlAlias": "url_a",
              "outcome": "found",
              "returnedAccountAlias": "acct_other",
              "returnedUrlAlias": "url_a",
              "scanAlias": "scan_foreign",
              "hasVerdicts": null,
              "malicious": true,
              "scannedAt": 1300,
              "returnedAccountIdentity": "matched",
              "returnedUrlIdentity": "matched",
              "scannedAgeSeconds": -300,
              "referencedBy": []
            }
          ]
        },
        "unusedLookupIndexes": [
          4,
          5
        ],
        "summary": {
          "detectionRows": 7,
          "referencedUrlRows": 6,
          "matchedReferences": 4,
          "absentReferences": 1,
          "unresolvedReferences": 2,
          "maliciousVerdicts": 2,
          "nonMaliciousVerdicts": 1,
          "unavailableVerdicts": 1,
          "unknownVerdicts": 3,
          "lookups": 6,
          "usedLookups": 4,
          "unusedLookups": 2,
          "foundLookups": 5,
          "absentLookups": 1,
          "unknownOutcomeLookups": 0,
          "rawHasVerdictsTrue": 3,
          "rawHasVerdictsFalse": 1,
          "rawMaliciousTrue": 3,
          "rawMaliciousFalse": 2,
          "emailMaliciousFindingRows": 2
        },
        "maliciousVerdictSharePercent": 66.67,
        "referenceResolutionCoverage": 0.7142857142857143,
        "verdictCoverage": 0.42857142857142855,
        "dataQuality": "partial"
      }
    }
  },
  {
    "name": "cf_waf_custom_rule_state_snapshot",
    "args": {
      "scopeAlias": "waf_scope",
      "accountAlias": "acct",
      "zoneAlias": "zone_a",
      "capturedAt": 2000,
      "basis": "supplied_waf_custom_rule_states",
      "rulesets": {
        "state": "complete",
        "zoneAlias": "zone_a",
        "observedAt": 2010,
        "records": [
          {
            "alias": "rs_z",
            "zoneAlias": "zone_a",
            "kind": "managed",
            "phase": "managed_firewall",
            "versionAlias": null,
            "updatedAt": 2100
          },
          {
            "alias": "rs_c",
            "zoneAlias": "zone_other",
            "kind": "root",
            "phase": "other",
            "versionAlias": "v_c",
            "updatedAt": 1955
          },
          {
            "alias": "rs_a",
            "zoneAlias": "zone_a",
            "kind": "zone",
            "phase": "custom_firewall",
            "versionAlias": "v_a",
            "updatedAt": 1900
          },
          {
            "alias": "rs_e",
            "zoneAlias": null,
            "kind": "custom",
            "phase": "other",
            "versionAlias": "v_e",
            "updatedAt": 2000
          },
          {
            "alias": "rs_b",
            "zoneAlias": "zone_a",
            "kind": "custom",
            "phase": "custom_firewall",
            "versionAlias": "v_b",
            "updatedAt": 1950
          },
          {
            "alias": "rs_d",
            "zoneAlias": "zone_a",
            "kind": "unknown",
            "phase": "unknown",
            "versionAlias": "v_d",
            "updatedAt": null
          }
        ]
      },
      "rules": {
        "state": "complete",
        "zoneAlias": "zone_a",
        "observedAt": 1995,
        "records": [
          {
            "alias": "r_h",
            "zoneAlias": "zone_other",
            "rulesetAlias": "rs_d",
            "enabled": false,
            "action": "execute",
            "position": 8,
            "updatedAt": 2020
          },
          {
            "alias": "r_d",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_c",
            "enabled": true,
            "action": "challenge",
            "position": 4,
            "updatedAt": 1980
          },
          {
            "alias": "r_a",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_b",
            "enabled": false,
            "action": "block",
            "position": 1,
            "updatedAt": 1990
          },
          {
            "alias": "r_g",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_b",
            "enabled": null,
            "action": "managed_challenge",
            "position": 7,
            "updatedAt": 2000
          },
          {
            "alias": "r_c",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_a",
            "enabled": false,
            "action": "log",
            "position": 3,
            "updatedAt": null
          },
          {
            "alias": "r_f",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_missing",
            "enabled": true,
            "action": "other",
            "position": 6,
            "updatedAt": 1900
          },
          {
            "alias": "r_b",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_a",
            "enabled": true,
            "action": "skip",
            "position": null,
            "updatedAt": 2010
          },
          {
            "alias": "r_e",
            "zoneAlias": "zone_a",
            "rulesetAlias": null,
            "enabled": false,
            "action": "unknown",
            "position": 5,
            "updatedAt": 1999
          }
        ]
      },
      "ipAccess": {
        "state": "partial",
        "zoneAlias": "zone_wrong",
        "observedAt": 2050,
        "records": [
          {
            "alias": "ip_d",
            "scopeKind": "account",
            "scopeAlias": null,
            "mode": "unknown",
            "targetKind": "unknown",
            "targetAlias": null
          },
          {
            "alias": "ip_b",
            "scopeKind": "account",
            "scopeAlias": "acct",
            "mode": "js_challenge",
            "targetKind": "asn",
            "targetAlias": "asn_1"
          },
          {
            "alias": "ip_a",
            "scopeKind": "zone",
            "scopeAlias": "zone_a",
            "mode": "block",
            "targetKind": "ip",
            "targetAlias": "host_1"
          },
          {
            "alias": "ip_c",
            "scopeKind": "zone",
            "scopeAlias": "zone_other",
            "mode": "whitelist",
            "targetKind": "country",
            "targetAlias": "country_1"
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 66.67,
        "confidence": 0.375,
        "verdict": "partial_waf_custom_rule_states"
      },
      "findings": {
        "scopeAlias": "waf_scope",
        "accountAlias": "acct",
        "zoneAlias": "zone_a",
        "capturedAt": 2000,
        "basis": "supplied_waf_custom_rule_states",
        "rulesets": {
          "state": "complete",
          "zoneAlias": "zone_a",
          "observedAt": 2010,
          "records": [
            {
              "alias": "rs_a",
              "zoneAlias": "zone_a",
              "kind": "zone",
              "phase": "custom_firewall",
              "versionAlias": "v_a",
              "updatedAt": 1900,
              "zoneIdentity": "matched",
              "updatedOffsetSeconds": -100,
              "referencingRuleIndexes": [
                1,
                2
              ]
            },
            {
              "alias": "rs_b",
              "zoneAlias": "zone_a",
              "kind": "custom",
              "phase": "custom_firewall",
              "versionAlias": "v_b",
              "updatedAt": 1950,
              "zoneIdentity": "matched",
              "updatedOffsetSeconds": -50,
              "referencingRuleIndexes": [
                0,
                6
              ]
            },
            {
              "alias": "rs_c",
              "zoneAlias": "zone_other",
              "kind": "root",
              "phase": "other",
              "versionAlias": "v_c",
              "updatedAt": 1955,
              "zoneIdentity": "mismatch",
              "updatedOffsetSeconds": -45,
              "referencingRuleIndexes": [
                3
              ]
            },
            {
              "alias": "rs_d",
              "zoneAlias": "zone_a",
              "kind": "unknown",
              "phase": "unknown",
              "versionAlias": "v_d",
              "updatedAt": null,
              "zoneIdentity": "matched",
              "updatedOffsetSeconds": null,
              "referencingRuleIndexes": [
                7
              ]
            },
            {
              "alias": "rs_e",
              "zoneAlias": null,
              "kind": "custom",
              "phase": "other",
              "versionAlias": "v_e",
              "updatedAt": 2000,
              "zoneIdentity": "unknown",
              "updatedOffsetSeconds": 0,
              "referencingRuleIndexes": []
            },
            {
              "alias": "rs_z",
              "zoneAlias": "zone_a",
              "kind": "managed",
              "phase": "managed_firewall",
              "versionAlias": null,
              "updatedAt": 2100,
              "zoneIdentity": "matched",
              "updatedOffsetSeconds": 100,
              "referencingRuleIndexes": []
            }
          ],
          "zoneIdentity": "matched",
          "observedOffsetSeconds": 10
        },
        "rules": {
          "state": "complete",
          "zoneAlias": "zone_a",
          "observedAt": 1995,
          "records": [
            {
              "alias": "r_a",
              "zoneAlias": "zone_a",
              "rulesetAlias": "rs_b",
              "enabled": false,
              "action": "block",
              "position": 1,
              "updatedAt": 1990,
              "zoneIdentity": "matched",
              "updatedOffsetSeconds": -10,
              "rulesetIndex": 1,
              "rulesetReference": "supplied",
              "comparison": "disabled",
              "comparisonReason": "comparable"
            },
            {
              "alias": "r_b",
              "zoneAlias": "zone_a",
              "rulesetAlias": "rs_a",
              "enabled": true,
              "action": "skip",
              "position": null,
              "updatedAt": 2010,
              "zoneIdentity": "matched",
              "updatedOffsetSeconds": 10,
              "rulesetIndex": 0,
              "rulesetReference": "supplied",
              "comparison": "enabled",
              "comparisonReason": "comparable"
            },
            {
              "alias": "r_c",
              "zoneAlias": "zone_a",
              "rulesetAlias": "rs_a",
              "enabled": false,
              "action": "log",
              "position": 3,
              "updatedAt": null,
              "zoneIdentity": "matched",
              "updatedOffsetSeconds": null,
              "rulesetIndex": 0,
              "rulesetReference": "supplied",
              "comparison": "disabled",
              "comparisonReason": "comparable"
            },
            {
              "alias": "r_d",
              "zoneAlias": "zone_a",
              "rulesetAlias": "rs_c",
              "enabled": true,
              "action": "challenge",
              "position": 4,
              "updatedAt": 1980,
              "zoneIdentity": "matched",
              "updatedOffsetSeconds": -20,
              "rulesetIndex": 2,
              "rulesetReference": "supplied",
              "comparison": "unknown",
              "comparisonReason": "referenced_ruleset_zone_mismatch"
            },
            {
              "alias": "r_e",
              "zoneAlias": "zone_a",
              "rulesetAlias": null,
              "enabled": false,
              "action": "unknown",
              "position": 5,
              "updatedAt": 1999,
              "zoneIdentity": "matched",
              "updatedOffsetSeconds": -1,
              "rulesetIndex": null,
              "rulesetReference": "unknown",
              "comparison": "unknown",
              "comparisonReason": "ruleset_reference_unknown"
            },
            {
              "alias": "r_f",
              "zoneAlias": "zone_a",
              "rulesetAlias": "rs_missing",
              "enabled": true,
              "action": "other",
              "position": 6,
              "updatedAt": 1900,
              "zoneIdentity": "matched",
              "updatedOffsetSeconds": -100,
              "rulesetIndex": null,
              "rulesetReference": "not_supplied",
              "comparison": "unknown",
              "comparisonReason": "ruleset_not_supplied"
            },
            {
              "alias": "r_g",
              "zoneAlias": "zone_a",
              "rulesetAlias": "rs_b",
              "enabled": null,
              "action": "managed_challenge",
              "position": 7,
              "updatedAt": 2000,
              "zoneIdentity": "matched",
              "updatedOffsetSeconds": 0,
              "rulesetIndex": 1,
              "rulesetReference": "supplied",
              "comparison": "unknown",
              "comparisonReason": "enabled_unknown"
            },
            {
              "alias": "r_h",
              "zoneAlias": "zone_other",
              "rulesetAlias": "rs_d",
              "enabled": false,
              "action": "execute",
              "position": 8,
              "updatedAt": 2020,
              "zoneIdentity": "mismatch",
              "updatedOffsetSeconds": 20,
              "rulesetIndex": 3,
              "rulesetReference": "supplied",
              "comparison": "unknown",
              "comparisonReason": "rule_zone_mismatch"
            }
          ],
          "zoneIdentity": "matched",
          "observedOffsetSeconds": -5
        },
        "ipAccess": {
          "state": "partial",
          "zoneAlias": "zone_wrong",
          "observedAt": 2050,
          "records": [
            {
              "alias": "ip_a",
              "scopeKind": "zone",
              "scopeAlias": "zone_a",
              "mode": "block",
              "targetKind": "ip",
              "targetAlias": "host_1",
              "focalScope": "zone"
            },
            {
              "alias": "ip_b",
              "scopeKind": "account",
              "scopeAlias": "acct",
              "mode": "js_challenge",
              "targetKind": "asn",
              "targetAlias": "asn_1",
              "focalScope": "account"
            },
            {
              "alias": "ip_c",
              "scopeKind": "zone",
              "scopeAlias": "zone_other",
              "mode": "whitelist",
              "targetKind": "country",
              "targetAlias": "country_1",
              "focalScope": "other"
            },
            {
              "alias": "ip_d",
              "scopeKind": "account",
              "scopeAlias": null,
              "mode": "unknown",
              "targetKind": "unknown",
              "targetAlias": null,
              "focalScope": "unknown"
            }
          ],
          "zoneIdentity": "mismatch",
          "observedOffsetSeconds": 50
        },
        "summary": {
          "rules": 8,
          "rulesets": 6,
          "ipAccessRules": 4,
          "rawEnabledRules": 3,
          "rawDisabledRules": 4,
          "rawUnknownEnabledRules": 1,
          "comparableRules": 3,
          "enabledRules": 1,
          "disabledRules": 2,
          "unresolvedRules": 5,
          "suppliedRulesetReferences": 6,
          "missingRulesetReferences": 1,
          "unknownRulesetReferences": 1,
          "referencedRulesets": 4,
          "unusedRulesets": 2,
          "zoneKindRulesets": 1,
          "customKindRulesets": 2,
          "otherKindRulesets": 2,
          "unknownKindRulesets": 1,
          "customPhaseRulesets": 2,
          "managedPhaseRulesets": 1,
          "otherPhaseRulesets": 2,
          "unknownPhaseRulesets": 1,
          "zoneIpAccessRules": 1,
          "accountIpAccessRules": 1,
          "otherIpAccessRules": 1,
          "unknownIpAccessRules": 1,
          "blockIpAccessRules": 1,
          "challengeIpAccessRules": 1,
          "whitelistIpAccessRules": 1,
          "otherModeIpAccessRules": 0,
          "unknownModeIpAccessRules": 1
        },
        "disabledRuleSharePercent": 66.67,
        "ruleComparisonCoverage": 0.375,
        "dataQuality": "partial"
      }
    }
  },
  {
    "name": "cf_radar_period_comparison_snapshot",
    "args": {
      "scopeAlias": "radar_scope",
      "capturedAt": 1000,
      "basis": "supplied_radar_period_comparisons",
      "previousPeriod": {
        "start": 100,
        "end": 200
      },
      "currentPeriod": {
        "start": 300,
        "end": 500
      },
      "series": [
        {
          "alias": "radar_l7",
          "dimension": "l7_http_method",
          "filterAlias": "global_l7",
          "unitAlias": "requests",
          "previous": {
            "state": "complete",
            "seriesAlias": "radar_l7",
            "dimension": "l7_http_method",
            "filterAlias": "global_l7",
            "unitAlias": "requests",
            "normalization": "percentage",
            "observedAt": null,
            "windowStart": 100,
            "windowEnd": 200,
            "records": [
              {
                "alias": "cat_prev",
                "valueMicrounits": 7500000
              },
              {
                "alias": "cat_b",
                "valueMicrounits": 42500000
              },
              {
                "alias": "cat_a",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_c",
                "valueMicrounits": null
              }
            ]
          },
          "current": {
            "state": "complete",
            "seriesAlias": "radar_l7",
            "dimension": "l7_http_method",
            "filterAlias": "global_l7",
            "unitAlias": "requests",
            "normalization": "percentage",
            "observedAt": 975,
            "windowStart": 300,
            "windowEnd": 500,
            "records": [
              {
                "alias": "cat_c",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_next",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_b",
                "valueMicrounits": 42500001
              },
              {
                "alias": "cat_a",
                "valueMicrounits": 1000000
              }
            ]
          }
        },
        {
          "alias": "radar_l3",
          "dimension": "l3_vector",
          "filterAlias": "global_l3",
          "unitAlias": "bytes",
          "previous": {
            "state": "complete",
            "seriesAlias": "radar_l3",
            "dimension": "l3_vector",
            "filterAlias": "global_l3",
            "unitAlias": "bytes",
            "normalization": "percentage",
            "observedAt": 900,
            "windowStart": 100,
            "windowEnd": 200,
            "records": [
              {
                "alias": "cat_c",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_a",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_d",
                "valueMicrounits": 12345678
              },
              {
                "alias": "cat_b",
                "valueMicrounits": 50168733
              }
            ]
          },
          "current": {
            "state": "partial",
            "seriesAlias": "radar_l3",
            "dimension": "l3_vector",
            "filterAlias": "global_l3",
            "unitAlias": "bytes",
            "normalization": "percentage",
            "observedAt": 1025,
            "windowStart": 300,
            "windowEnd": 500,
            "records": [
              {
                "alias": "cat_d",
                "valueMicrounits": 50168733
              },
              {
                "alias": "cat_b",
                "valueMicrounits": 25123456
              },
              {
                "alias": "cat_c",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_a",
                "valueMicrounits": 1
              }
            ]
          }
        }
      ],
      "events": {
        "state": "complete",
        "scopeAlias": "outside_scope",
        "observedAt": 1100,
        "records": [
          {
            "alias": "event_f",
            "family": "outage",
            "startedAt": 1200,
            "endedAt": 1200
          },
          {
            "alias": "event_b",
            "family": "bgp_leak",
            "startedAt": 200,
            "endedAt": 199
          },
          {
            "alias": "event_e",
            "family": "unknown",
            "startedAt": null,
            "endedAt": 1001
          },
          {
            "alias": "event_c",
            "family": "outage",
            "startedAt": 300,
            "endedAt": null
          },
          {
            "alias": "event_a",
            "family": "bgp_hijack",
            "startedAt": 100,
            "endedAt": 150
          },
          {
            "alias": "event_d",
            "family": "other",
            "startedAt": 500,
            "endedAt": 505
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 66.67,
        "confidence": 0.6666666666666666,
        "verdict": "partial_radar_period_comparisons"
      },
      "findings": {
        "scopeAlias": "radar_scope",
        "capturedAt": 1000,
        "basis": "supplied_radar_period_comparisons",
        "previousPeriod": {
          "start": 100,
          "end": 200
        },
        "currentPeriod": {
          "start": 300,
          "end": 500
        },
        "series": [
          {
            "alias": "radar_l3",
            "dimension": "l3_vector",
            "filterAlias": "global_l3",
            "unitAlias": "bytes",
            "previous": {
              "state": "complete",
              "seriesAlias": "radar_l3",
              "dimension": "l3_vector",
              "filterAlias": "global_l3",
              "unitAlias": "bytes",
              "normalization": "percentage",
              "observedAt": 900,
              "windowStart": 100,
              "windowEnd": 200,
              "records": [
                {
                  "alias": "cat_a",
                  "valueMicrounits": 0
                },
                {
                  "alias": "cat_b",
                  "valueMicrounits": 50168733
                },
                {
                  "alias": "cat_c",
                  "valueMicrounits": 0
                },
                {
                  "alias": "cat_d",
                  "valueMicrounits": 12345678
                }
              ],
              "seriesIdentity": "matched",
              "dimensionIdentity": "matched",
              "filterIdentity": "matched",
              "unitIdentity": "matched",
              "windowIdentity": "matched",
              "observedOffsetSeconds": -100,
              "windowStartOffsetSeconds": -900,
              "windowEndOffsetSeconds": -800,
              "windowDurationSeconds": 100
            },
            "current": {
              "state": "partial",
              "seriesAlias": "radar_l3",
              "dimension": "l3_vector",
              "filterAlias": "global_l3",
              "unitAlias": "bytes",
              "normalization": "percentage",
              "observedAt": 1025,
              "windowStart": 300,
              "windowEnd": 500,
              "records": [
                {
                  "alias": "cat_a",
                  "valueMicrounits": 1
                },
                {
                  "alias": "cat_b",
                  "valueMicrounits": 25123456
                },
                {
                  "alias": "cat_c",
                  "valueMicrounits": 0
                },
                {
                  "alias": "cat_d",
                  "valueMicrounits": 50168733
                }
              ],
              "seriesIdentity": "matched",
              "dimensionIdentity": "matched",
              "filterIdentity": "matched",
              "unitIdentity": "matched",
              "windowIdentity": "matched",
              "observedOffsetSeconds": 25,
              "windowStartOffsetSeconds": -700,
              "windowEndOffsetSeconds": -500,
              "windowDurationSeconds": 200
            },
            "categories": [
              {
                "alias": "cat_a",
                "previousIndex": 0,
                "currentIndex": 0,
                "direction": "increased",
                "comparisonReason": "comparable",
                "deltaMicrounits": 1,
                "deltaPercentagePoints": 1e-06
              },
              {
                "alias": "cat_b",
                "previousIndex": 1,
                "currentIndex": 1,
                "direction": "decreased",
                "comparisonReason": "comparable",
                "deltaMicrounits": -25045277,
                "deltaPercentagePoints": -25.045277
              },
              {
                "alias": "cat_c",
                "previousIndex": 2,
                "currentIndex": 2,
                "direction": "unchanged",
                "comparisonReason": "comparable",
                "deltaMicrounits": 0,
                "deltaPercentagePoints": 0
              },
              {
                "alias": "cat_d",
                "previousIndex": 3,
                "currentIndex": 3,
                "direction": "increased",
                "comparisonReason": "comparable",
                "deltaMicrounits": 37823055,
                "deltaPercentagePoints": 37.823055
              }
            ],
            "summary": {
              "previousRecords": 4,
              "currentRecords": 4,
              "previousKnownValues": 4,
              "currentKnownValues": 4,
              "categories": 4,
              "comparableCategories": 4,
              "increasedCategories": 2,
              "decreasedCategories": 1,
              "unchangedCategories": 1,
              "unresolvedCategories": 0
            },
            "increasedCategorySharePercent": 50,
            "comparisonCoverage": 1
          },
          {
            "alias": "radar_l7",
            "dimension": "l7_http_method",
            "filterAlias": "global_l7",
            "unitAlias": "requests",
            "previous": {
              "state": "complete",
              "seriesAlias": "radar_l7",
              "dimension": "l7_http_method",
              "filterAlias": "global_l7",
              "unitAlias": "requests",
              "normalization": "percentage",
              "observedAt": null,
              "windowStart": 100,
              "windowEnd": 200,
              "records": [
                {
                  "alias": "cat_a",
                  "valueMicrounits": 0
                },
                {
                  "alias": "cat_b",
                  "valueMicrounits": 42500000
                },
                {
                  "alias": "cat_c",
                  "valueMicrounits": null
                },
                {
                  "alias": "cat_prev",
                  "valueMicrounits": 7500000
                }
              ],
              "seriesIdentity": "matched",
              "dimensionIdentity": "matched",
              "filterIdentity": "matched",
              "unitIdentity": "matched",
              "windowIdentity": "matched",
              "observedOffsetSeconds": null,
              "windowStartOffsetSeconds": -900,
              "windowEndOffsetSeconds": -800,
              "windowDurationSeconds": 100
            },
            "current": {
              "state": "complete",
              "seriesAlias": "radar_l7",
              "dimension": "l7_http_method",
              "filterAlias": "global_l7",
              "unitAlias": "requests",
              "normalization": "percentage",
              "observedAt": 975,
              "windowStart": 300,
              "windowEnd": 500,
              "records": [
                {
                  "alias": "cat_a",
                  "valueMicrounits": 1000000
                },
                {
                  "alias": "cat_b",
                  "valueMicrounits": 42500001
                },
                {
                  "alias": "cat_c",
                  "valueMicrounits": 0
                },
                {
                  "alias": "cat_next",
                  "valueMicrounits": 0
                }
              ],
              "seriesIdentity": "matched",
              "dimensionIdentity": "matched",
              "filterIdentity": "matched",
              "unitIdentity": "matched",
              "windowIdentity": "matched",
              "observedOffsetSeconds": -25,
              "windowStartOffsetSeconds": -700,
              "windowEndOffsetSeconds": -500,
              "windowDurationSeconds": 200
            },
            "categories": [
              {
                "alias": "cat_a",
                "previousIndex": 0,
                "currentIndex": 0,
                "direction": "increased",
                "comparisonReason": "comparable",
                "deltaMicrounits": 1000000,
                "deltaPercentagePoints": 1
              },
              {
                "alias": "cat_b",
                "previousIndex": 1,
                "currentIndex": 1,
                "direction": "increased",
                "comparisonReason": "comparable",
                "deltaMicrounits": 1,
                "deltaPercentagePoints": 1e-06
              },
              {
                "alias": "cat_c",
                "previousIndex": 2,
                "currentIndex": 2,
                "direction": "unknown",
                "comparisonReason": "previous_value_unknown",
                "deltaMicrounits": null,
                "deltaPercentagePoints": null
              },
              {
                "alias": "cat_next",
                "previousIndex": null,
                "currentIndex": 3,
                "direction": "unknown",
                "comparisonReason": "previous_category_not_supplied",
                "deltaMicrounits": null,
                "deltaPercentagePoints": null
              },
              {
                "alias": "cat_prev",
                "previousIndex": 3,
                "currentIndex": null,
                "direction": "unknown",
                "comparisonReason": "current_category_not_supplied",
                "deltaMicrounits": null,
                "deltaPercentagePoints": null
              }
            ],
            "summary": {
              "previousRecords": 4,
              "currentRecords": 4,
              "previousKnownValues": 3,
              "currentKnownValues": 4,
              "categories": 5,
              "comparableCategories": 2,
              "increasedCategories": 2,
              "decreasedCategories": 0,
              "unchangedCategories": 0,
              "unresolvedCategories": 3
            },
            "increasedCategorySharePercent": 100,
            "comparisonCoverage": 0.4
          }
        ],
        "events": {
          "state": "complete",
          "scopeAlias": "outside_scope",
          "observedAt": 1100,
          "records": [
            {
              "alias": "event_a",
              "family": "bgp_hijack",
              "startedAt": 100,
              "endedAt": 150,
              "startedOffsetSeconds": -900,
              "endedOffsetSeconds": -850,
              "durationSeconds": 50,
              "chronology": "ordered",
              "startPeriod": "previous"
            },
            {
              "alias": "event_b",
              "family": "bgp_leak",
              "startedAt": 200,
              "endedAt": 199,
              "startedOffsetSeconds": -800,
              "endedOffsetSeconds": -801,
              "durationSeconds": -1,
              "chronology": "reversed",
              "startPeriod": "gap"
            },
            {
              "alias": "event_c",
              "family": "outage",
              "startedAt": 300,
              "endedAt": null,
              "startedOffsetSeconds": -700,
              "endedOffsetSeconds": null,
              "durationSeconds": null,
              "chronology": "end_unknown",
              "startPeriod": "current"
            },
            {
              "alias": "event_d",
              "family": "other",
              "startedAt": 500,
              "endedAt": 505,
              "startedOffsetSeconds": -500,
              "endedOffsetSeconds": -495,
              "durationSeconds": 5,
              "chronology": "ordered",
              "startPeriod": "outside"
            },
            {
              "alias": "event_e",
              "family": "unknown",
              "startedAt": null,
              "endedAt": 1001,
              "startedOffsetSeconds": null,
              "endedOffsetSeconds": 1,
              "durationSeconds": null,
              "chronology": "start_unknown",
              "startPeriod": "unknown"
            },
            {
              "alias": "event_f",
              "family": "outage",
              "startedAt": 1200,
              "endedAt": 1200,
              "startedOffsetSeconds": 200,
              "endedOffsetSeconds": 200,
              "durationSeconds": 0,
              "chronology": "ordered",
              "startPeriod": "outside"
            }
          ],
          "scopeIdentity": "mismatch",
          "observedOffsetSeconds": 100
        },
        "previousDurationSeconds": 100,
        "currentDurationSeconds": 200,
        "periodGapSeconds": 100,
        "equalPeriodDurations": false,
        "summary": {
          "series": 2,
          "previousRecords": 8,
          "currentRecords": 8,
          "previousKnownValues": 7,
          "currentKnownValues": 8,
          "categories": 9,
          "comparableCategories": 6,
          "increasedCategories": 4,
          "decreasedCategories": 1,
          "unchangedCategories": 1,
          "unresolvedCategories": 3,
          "events": 6,
          "bgpHijackEvents": 1,
          "bgpLeakEvents": 1,
          "outageEvents": 2,
          "otherEvents": 1,
          "unknownFamilyEvents": 1,
          "rawPreviousStartEvents": 1,
          "rawCurrentStartEvents": 1,
          "rawGapStartEvents": 1,
          "rawOutsideStartEvents": 2,
          "unknownStartEvents": 1,
          "orderedChronologyEvents": 3,
          "reversedChronologyEvents": 1,
          "unknownEndEvents": 1
        },
        "increasedCategorySharePercent": 66.67,
        "categoryComparisonCoverage": 0.6666666666666666,
        "dataQuality": "partial"
      }
    }
  }
];

export const unscoredCases = [
  {
    "name": "cf_account_actor_reference_snapshot",
    "args": {
      "scopeAlias": "account_review",
      "accountAlias": "acct_a",
      "capturedAt": 1000,
      "basis": "supplied_account_actor_references",
      "windowStart": 900,
      "windowEnd": 1100,
      "audit": {
        "state": "complete",
        "accountAlias": "acct_other",
        "observedAt": 990,
        "records": [
          {
            "alias": "evt_f",
            "actorKind": "unknown",
            "actorAlias": "actor_a",
            "occurredAt": 900,
            "actionAlias": "unknown_actor_action",
            "actionResult": "failure"
          },
          {
            "alias": "evt_d",
            "actorKind": "token",
            "actorAlias": "actor_missing",
            "occurredAt": null,
            "actionAlias": null,
            "actionResult": "unknown"
          },
          {
            "alias": "evt_b",
            "actorKind": "member",
            "actorAlias": "actor_missing",
            "occurredAt": 850,
            "actionAlias": "write",
            "actionResult": "failure"
          },
          {
            "alias": "evt_e",
            "actorKind": "other",
            "actorAlias": "actor_a",
            "occurredAt": 1100,
            "actionAlias": "other_action",
            "actionResult": "success"
          },
          {
            "alias": "evt_c",
            "actorKind": "token",
            "actorAlias": "actor_t",
            "occurredAt": 1200,
            "actionAlias": "token_check",
            "actionResult": "other"
          },
          {
            "alias": "evt_a",
            "actorKind": "member",
            "actorAlias": "actor_a",
            "occurredAt": 1000,
            "actionAlias": "read",
            "actionResult": "success"
          }
        ]
      },
      "members": {
        "state": "complete",
        "accountAlias": "acct_a",
        "observedAt": 1010,
        "records": [
          {
            "alias": "member_c",
            "actorAlias": "actor_b",
            "status": "other",
            "twoFactorEnabled": true
          },
          {
            "alias": "member_a",
            "actorAlias": "actor_a",
            "status": "accepted",
            "twoFactorEnabled": true
          },
          {
            "alias": "member_b",
            "actorAlias": "actor_a",
            "status": "pending",
            "twoFactorEnabled": false
          }
        ]
      },
      "tokens": {
        "state": "partial",
        "accountAlias": "acct_a",
        "observedAt": 980,
        "records": [
          {
            "alias": "token_b",
            "actorAlias": "actor_x",
            "status": "expired"
          },
          {
            "alias": "token_c",
            "actorAlias": null,
            "status": "unknown"
          },
          {
            "alias": "token_a",
            "actorAlias": "actor_t",
            "status": "active"
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "account_review",
      "accountAlias": "acct_a",
      "capturedAt": 1000,
      "basis": "supplied_account_actor_references",
      "windowStart": 900,
      "windowEnd": 1100,
      "audit": {
        "state": "complete",
        "accountAlias": "acct_other",
        "observedAt": 990,
        "records": [
          {
            "alias": "evt_a",
            "actorKind": "member",
            "actorAlias": "actor_a",
            "occurredAt": 1000,
            "actionAlias": "read",
            "actionResult": "success",
            "captureOffsetSeconds": 0,
            "windowMembership": "inside",
            "rawMemberIndexes": [
              0,
              1
            ],
            "rawTokenIndexes": [],
            "reference": "unknown",
            "reason": "audit_scope_mismatch"
          },
          {
            "alias": "evt_b",
            "actorKind": "member",
            "actorAlias": "actor_missing",
            "occurredAt": 850,
            "actionAlias": "write",
            "actionResult": "failure",
            "captureOffsetSeconds": 150,
            "windowMembership": "outside",
            "rawMemberIndexes": [],
            "rawTokenIndexes": [],
            "reference": "unknown",
            "reason": "audit_scope_mismatch"
          },
          {
            "alias": "evt_c",
            "actorKind": "token",
            "actorAlias": "actor_t",
            "occurredAt": 1200,
            "actionAlias": "token_check",
            "actionResult": "other",
            "captureOffsetSeconds": -200,
            "windowMembership": "outside",
            "rawMemberIndexes": [],
            "rawTokenIndexes": [
              0
            ],
            "reference": "unknown",
            "reason": "audit_scope_mismatch"
          },
          {
            "alias": "evt_d",
            "actorKind": "token",
            "actorAlias": "actor_missing",
            "occurredAt": null,
            "actionAlias": null,
            "actionResult": "unknown",
            "captureOffsetSeconds": null,
            "windowMembership": "unknown",
            "rawMemberIndexes": [],
            "rawTokenIndexes": [],
            "reference": "unknown",
            "reason": "audit_scope_mismatch"
          },
          {
            "alias": "evt_e",
            "actorKind": "other",
            "actorAlias": "actor_a",
            "occurredAt": 1100,
            "actionAlias": "other_action",
            "actionResult": "success",
            "captureOffsetSeconds": -100,
            "windowMembership": "inside",
            "rawMemberIndexes": [],
            "rawTokenIndexes": [],
            "reference": "not_applicable",
            "reason": "other_actor_kind"
          },
          {
            "alias": "evt_f",
            "actorKind": "unknown",
            "actorAlias": "actor_a",
            "occurredAt": 900,
            "actionAlias": "unknown_actor_action",
            "actionResult": "failure",
            "captureOffsetSeconds": 100,
            "windowMembership": "inside",
            "rawMemberIndexes": [],
            "rawTokenIndexes": [],
            "reference": "unknown",
            "reason": "audit_scope_mismatch"
          }
        ],
        "scopeIdentity": "mismatch",
        "captureOffsetSeconds": 10
      },
      "members": {
        "state": "complete",
        "accountAlias": "acct_a",
        "observedAt": 1010,
        "records": [
          {
            "alias": "member_a",
            "actorAlias": "actor_a",
            "status": "accepted",
            "twoFactorEnabled": true,
            "rawEventIndexes": [
              0
            ]
          },
          {
            "alias": "member_b",
            "actorAlias": "actor_a",
            "status": "pending",
            "twoFactorEnabled": false,
            "rawEventIndexes": [
              0
            ]
          },
          {
            "alias": "member_c",
            "actorAlias": "actor_b",
            "status": "other",
            "twoFactorEnabled": true,
            "rawEventIndexes": []
          }
        ],
        "scopeIdentity": "matched",
        "captureOffsetSeconds": -10
      },
      "tokens": {
        "state": "partial",
        "accountAlias": "acct_a",
        "observedAt": 980,
        "records": [
          {
            "alias": "token_a",
            "actorAlias": "actor_t",
            "status": "active",
            "rawEventIndexes": [
              2
            ]
          },
          {
            "alias": "token_b",
            "actorAlias": "actor_x",
            "status": "expired",
            "rawEventIndexes": []
          },
          {
            "alias": "token_c",
            "actorAlias": null,
            "status": "unknown",
            "rawEventIndexes": []
          }
        ],
        "scopeIdentity": "matched",
        "captureOffsetSeconds": 20
      },
      "unusedMemberIndexes": [
        2
      ],
      "unusedTokenIndexes": [
        1,
        2
      ],
      "summary": {
        "auditEvents": 6,
        "memberRecords": 3,
        "tokenRecords": 3,
        "presentReferences": 0,
        "notObservedReferences": 0,
        "unresolvedReferences": 5,
        "notApplicableEvents": 1,
        "insideWindowEvents": 3,
        "outsideWindowEvents": 2,
        "unknownTimeEvents": 1,
        "successfulActions": 2,
        "failedActions": 2,
        "otherActions": 1,
        "unknownActions": 1,
        "memberAliasMatches": 2,
        "tokenAliasMatches": 1,
        "referencedMemberRecords": 2,
        "referencedTokenRecords": 1,
        "twoFactorEnabledMembers": 2,
        "twoFactorDisabledMembers": 1,
        "unknownTwoFactorMembers": 0,
        "activeTokens": 1,
        "disabledTokens": 0,
        "expiredTokens": 1,
        "otherStatusTokens": 0,
        "unknownStatusTokens": 1
      },
      "presentReferenceSharePercent": null,
      "referenceComparisonCoverage": 0,
      "dataQuality": "partial"
    }
  },
  {
    "name": "cf_campaign_indicator_issue_snapshot",
    "args": {
      "scopeAlias": "campaign_review",
      "accountAlias": "acct_a",
      "datasetAlias": "dataset_a",
      "eventAlias": "event_a",
      "capturedAt": 1000,
      "basis": "supplied_campaign_indicator_issue_references",
      "indicators": {
        "state": "complete",
        "accountAlias": "acct_other",
        "records": [
          {
            "alias": "indicator_e",
            "kind": "unknown",
            "valueAlias": "unclassified_value",
            "eventReferences": {
              "state": "partial",
              "records": []
            },
            "updatedAt": 800
          },
          {
            "alias": "indicator_d",
            "kind": "domain",
            "valueAlias": "domain_a",
            "eventReferences": {
              "state": "complete",
              "records": [
                {
                  "datasetAlias": "dataset_other",
                  "eventAlias": "event_a"
                }
              ]
            },
            "updatedAt": null
          },
          {
            "alias": "indicator_b",
            "kind": "address",
            "valueAlias": "address_b",
            "eventReferences": {
              "state": "complete",
              "records": [
                {
                  "datasetAlias": "dataset_a",
                  "eventAlias": "event_a"
                }
              ]
            },
            "updatedAt": 900
          },
          {
            "alias": "indicator_c",
            "kind": "domain",
            "valueAlias": "domain_missing",
            "eventReferences": {
              "state": "complete",
              "records": [
                {
                  "datasetAlias": "dataset_a",
                  "eventAlias": "event_a"
                }
              ]
            },
            "updatedAt": 1000
          },
          {
            "alias": "indicator_a",
            "kind": "domain",
            "valueAlias": "domain_a",
            "eventReferences": {
              "state": "partial",
              "records": [
                {
                  "datasetAlias": "dataset_other",
                  "eventAlias": "event_a"
                },
                {
                  "datasetAlias": "dataset_a",
                  "eventAlias": "event_a"
                }
              ]
            },
            "updatedAt": 1100
          }
        ]
      },
      "issues": {
        "state": "complete",
        "accountAlias": "acct_a",
        "records": [
          {
            "alias": "issue_c",
            "domainReference": {
              "state": "present",
              "alias": "domain_c"
            },
            "addressReference": {
              "state": "unknown",
              "alias": null
            },
            "severity": "unknown",
            "resolution": "other",
            "observedAt": null
          },
          {
            "alias": "issue_a",
            "domainReference": {
              "state": "present",
              "alias": "domain_a"
            },
            "addressReference": {
              "state": "confirmed_absent",
              "alias": null
            },
            "severity": "high",
            "resolution": "open",
            "observedAt": 990
          },
          {
            "alias": "issue_b",
            "domainReference": {
              "state": "confirmed_absent",
              "alias": null
            },
            "addressReference": {
              "state": "present",
              "alias": "address_b"
            },
            "severity": "low",
            "resolution": "resolved",
            "observedAt": 1100
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "campaign_review",
      "accountAlias": "acct_a",
      "datasetAlias": "dataset_a",
      "eventAlias": "event_a",
      "capturedAt": 1000,
      "basis": "supplied_campaign_indicator_issue_references",
      "indicators": {
        "state": "complete",
        "accountAlias": "acct_other",
        "records": [
          {
            "alias": "indicator_a",
            "kind": "domain",
            "valueAlias": "domain_a",
            "eventReferences": {
              "state": "partial",
              "records": [
                {
                  "datasetAlias": "dataset_a",
                  "eventAlias": "event_a"
                },
                {
                  "datasetAlias": "dataset_other",
                  "eventAlias": "event_a"
                }
              ]
            },
            "updatedAt": 1100,
            "updatedAgeSeconds": -100,
            "campaignMembership": "referenced",
            "campaignReason": "explicit_reference",
            "matchingIssueIndexes": [
              0
            ],
            "unresolvedIssueIndexes": [],
            "association": "unknown",
            "reason": "indicator_scope_mismatch"
          },
          {
            "alias": "indicator_b",
            "kind": "address",
            "valueAlias": "address_b",
            "eventReferences": {
              "state": "complete",
              "records": [
                {
                  "datasetAlias": "dataset_a",
                  "eventAlias": "event_a"
                }
              ]
            },
            "updatedAt": 900,
            "updatedAgeSeconds": 100,
            "campaignMembership": "referenced",
            "campaignReason": "explicit_reference",
            "matchingIssueIndexes": [
              1
            ],
            "unresolvedIssueIndexes": [
              2
            ],
            "association": "unknown",
            "reason": "indicator_scope_mismatch"
          },
          {
            "alias": "indicator_c",
            "kind": "domain",
            "valueAlias": "domain_missing",
            "eventReferences": {
              "state": "complete",
              "records": [
                {
                  "datasetAlias": "dataset_a",
                  "eventAlias": "event_a"
                }
              ]
            },
            "updatedAt": 1000,
            "updatedAgeSeconds": 0,
            "campaignMembership": "referenced",
            "campaignReason": "explicit_reference",
            "matchingIssueIndexes": [],
            "unresolvedIssueIndexes": [],
            "association": "unknown",
            "reason": "indicator_scope_mismatch"
          },
          {
            "alias": "indicator_d",
            "kind": "domain",
            "valueAlias": "domain_a",
            "eventReferences": {
              "state": "complete",
              "records": [
                {
                  "datasetAlias": "dataset_other",
                  "eventAlias": "event_a"
                }
              ]
            },
            "updatedAt": null,
            "updatedAgeSeconds": null,
            "campaignMembership": "not_referenced",
            "campaignReason": "complete_without_reference",
            "matchingIssueIndexes": [
              0
            ],
            "unresolvedIssueIndexes": [],
            "association": "unknown",
            "reason": "indicator_scope_mismatch"
          },
          {
            "alias": "indicator_e",
            "kind": "unknown",
            "valueAlias": "unclassified_value",
            "eventReferences": {
              "state": "partial",
              "records": []
            },
            "updatedAt": 800,
            "updatedAgeSeconds": 200,
            "campaignMembership": "unknown",
            "campaignReason": "references_partial",
            "matchingIssueIndexes": [],
            "unresolvedIssueIndexes": [
              0,
              1,
              2
            ],
            "association": "unknown",
            "reason": "indicator_scope_mismatch"
          }
        ],
        "scopeIdentity": "mismatch"
      },
      "issues": {
        "state": "complete",
        "accountAlias": "acct_a",
        "records": [
          {
            "alias": "issue_a",
            "domainReference": {
              "state": "present",
              "alias": "domain_a"
            },
            "addressReference": {
              "state": "confirmed_absent",
              "alias": null
            },
            "severity": "high",
            "resolution": "open",
            "observedAt": 990,
            "observedAgeSeconds": 10,
            "matchingIndicatorIndexes": [
              0,
              3
            ],
            "unresolvedIndicatorIndexes": [
              4
            ]
          },
          {
            "alias": "issue_b",
            "domainReference": {
              "state": "confirmed_absent",
              "alias": null
            },
            "addressReference": {
              "state": "present",
              "alias": "address_b"
            },
            "severity": "low",
            "resolution": "resolved",
            "observedAt": 1100,
            "observedAgeSeconds": -100,
            "matchingIndicatorIndexes": [
              1
            ],
            "unresolvedIndicatorIndexes": [
              4
            ]
          },
          {
            "alias": "issue_c",
            "domainReference": {
              "state": "present",
              "alias": "domain_c"
            },
            "addressReference": {
              "state": "unknown",
              "alias": null
            },
            "severity": "unknown",
            "resolution": "other",
            "observedAt": null,
            "observedAgeSeconds": null,
            "matchingIndicatorIndexes": [],
            "unresolvedIndicatorIndexes": [
              1,
              4
            ]
          }
        ],
        "scopeIdentity": "matched"
      },
      "summary": {
        "indicators": 5,
        "campaignReferencedIndicators": 3,
        "campaignUnreferencedIndicators": 1,
        "campaignUnknownIndicators": 1,
        "matchedIndicators": 0,
        "unmatchedIndicators": 0,
        "unresolvedIndicators": 5,
        "excludedIndicators": 0,
        "issues": 3,
        "rawMatchingPairs": 3,
        "rawUnresolvedPairs": 4,
        "rawNonmatchingPairs": 8,
        "issuesWithLiteralMatches": 2,
        "severityCounts": {
          "critical": 0,
          "high": 1,
          "medium": 0,
          "low": 1,
          "other": 0,
          "unknown": 1
        },
        "resolutionCounts": {
          "open": 1,
          "resolved": 1,
          "other": 1,
          "unknown": 0
        }
      },
      "matchingIndicatorSharePercent": null,
      "associationCoverage": 0,
      "dataQuality": "partial"
    }
  },
  {
    "name": "cf_route_tunnel_reference_snapshot",
    "args": {
      "scopeAlias": "network_review",
      "accountAlias": "acct_a",
      "capturedAt": 1000,
      "basis": "supplied_route_tunnel_references",
      "tunnels": {
        "state": "complete",
        "accountAlias": "acct_a",
        "observedAt": 1015,
        "records": [
          {
            "alias": "tun_c",
            "kind": "other",
            "cloudflareEndpointAlias": "ep_c",
            "customerEndpointAlias": "ep_d",
            "healthCheckEnabled": false
          },
          {
            "alias": "tun_b",
            "kind": "ipsec",
            "cloudflareEndpointAlias": "ep_a",
            "customerEndpointAlias": "ep_a",
            "healthCheckEnabled": false
          },
          {
            "alias": "tun_d",
            "kind": "unknown",
            "cloudflareEndpointAlias": "ep_e",
            "customerEndpointAlias": "ep_f",
            "healthCheckEnabled": null
          },
          {
            "alias": "tun_a",
            "kind": "gre",
            "cloudflareEndpointAlias": "ep_a",
            "customerEndpointAlias": "ep_b",
            "healthCheckEnabled": true
          }
        ]
      },
      "routes": {
        "state": "partial",
        "accountAlias": "acct_other",
        "observedAt": 970,
        "records": [
          {
            "alias": "route_d",
            "prefixAlias": "prefix_d",
            "nextHopAlias": null,
            "priority": 5,
            "weight": 1
          },
          {
            "alias": "route_b",
            "prefixAlias": "prefix_b",
            "nextHopAlias": "ep_c",
            "priority": 100,
            "weight": null
          },
          {
            "alias": "route_c",
            "prefixAlias": null,
            "nextHopAlias": "ep_missing",
            "priority": null,
            "weight": 2
          },
          {
            "alias": "route_a",
            "prefixAlias": "prefix_a",
            "nextHopAlias": "ep_a",
            "priority": 0,
            "weight": 0
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "network_review",
      "accountAlias": "acct_a",
      "capturedAt": 1000,
      "basis": "supplied_route_tunnel_references",
      "tunnels": {
        "state": "complete",
        "accountAlias": "acct_a",
        "observedAt": 1015,
        "records": [
          {
            "alias": "tun_a",
            "kind": "gre",
            "cloudflareEndpointAlias": "ep_a",
            "customerEndpointAlias": "ep_b",
            "healthCheckEnabled": true,
            "matchingRouteIndexes": [
              0
            ],
            "unresolvedRouteIndexes": [
              3
            ]
          },
          {
            "alias": "tun_b",
            "kind": "ipsec",
            "cloudflareEndpointAlias": "ep_a",
            "customerEndpointAlias": "ep_a",
            "healthCheckEnabled": false,
            "matchingRouteIndexes": [
              0
            ],
            "unresolvedRouteIndexes": [
              3
            ]
          },
          {
            "alias": "tun_c",
            "kind": "other",
            "cloudflareEndpointAlias": "ep_c",
            "customerEndpointAlias": "ep_d",
            "healthCheckEnabled": false,
            "matchingRouteIndexes": [
              1
            ],
            "unresolvedRouteIndexes": [
              3
            ]
          },
          {
            "alias": "tun_d",
            "kind": "unknown",
            "cloudflareEndpointAlias": "ep_e",
            "customerEndpointAlias": "ep_f",
            "healthCheckEnabled": null,
            "matchingRouteIndexes": [],
            "unresolvedRouteIndexes": [
              3
            ]
          }
        ],
        "scopeIdentity": "matched",
        "captureOffsetSeconds": -15
      },
      "routes": {
        "state": "partial",
        "accountAlias": "acct_other",
        "observedAt": 970,
        "records": [
          {
            "alias": "route_a",
            "prefixAlias": "prefix_a",
            "nextHopAlias": "ep_a",
            "priority": 0,
            "weight": 0,
            "matchingTunnels": [
              {
                "tunnelIndex": 0,
                "matchingEndpoints": [
                  "cloudflare"
                ]
              },
              {
                "tunnelIndex": 1,
                "matchingEndpoints": [
                  "cloudflare",
                  "customer"
                ]
              }
            ],
            "unresolvedTunnelIndexes": [],
            "reference": "unknown",
            "reason": "route_scope_mismatch"
          },
          {
            "alias": "route_b",
            "prefixAlias": "prefix_b",
            "nextHopAlias": "ep_c",
            "priority": 100,
            "weight": null,
            "matchingTunnels": [
              {
                "tunnelIndex": 2,
                "matchingEndpoints": [
                  "cloudflare"
                ]
              }
            ],
            "unresolvedTunnelIndexes": [],
            "reference": "unknown",
            "reason": "route_scope_mismatch"
          },
          {
            "alias": "route_c",
            "prefixAlias": null,
            "nextHopAlias": "ep_missing",
            "priority": null,
            "weight": 2,
            "matchingTunnels": [],
            "unresolvedTunnelIndexes": [],
            "reference": "unknown",
            "reason": "route_scope_mismatch"
          },
          {
            "alias": "route_d",
            "prefixAlias": "prefix_d",
            "nextHopAlias": null,
            "priority": 5,
            "weight": 1,
            "matchingTunnels": [],
            "unresolvedTunnelIndexes": [
              0,
              1,
              2,
              3
            ],
            "reference": "unknown",
            "reason": "route_scope_mismatch"
          }
        ],
        "scopeIdentity": "mismatch",
        "captureOffsetSeconds": 30
      },
      "unreferencedTunnelIndexes": [
        3
      ],
      "summary": {
        "tunnels": 4,
        "routes": 4,
        "presentReferences": 0,
        "notObservedReferences": 0,
        "unresolvedReferences": 4,
        "matchingPairs": 3,
        "unresolvedPairs": 4,
        "nonMatchingPairs": 9,
        "referencedTunnels": 3,
        "unreferencedTunnels": 1,
        "healthChecksEnabled": 1,
        "healthChecksDisabled": 2,
        "unknownHealthChecks": 1,
        "greTunnels": 1,
        "ipsecTunnels": 1,
        "otherKindTunnels": 1,
        "unknownKindTunnels": 1,
        "routesWithKnownPriority": 3,
        "routesWithKnownWeight": 3
      },
      "presentReferenceSharePercent": null,
      "referenceComparisonCoverage": 0,
      "dataQuality": "partial"
    }
  },
  {
    "name": "cf_email_url_verdict_snapshot",
    "args": {
      "scopeAlias": "email_review",
      "accountAlias": "acct_a",
      "messageAlias": "message_a",
      "capturedAt": 1000,
      "basis": "supplied_email_url_scan_observations",
      "message": {
        "outcome": "found",
        "returnedAccountAlias": "acct_a",
        "returnedMessageAlias": "message_a",
        "sentAt": 950,
        "disposition": "MALICIOUS"
      },
      "detections": {
        "state": "partial",
        "accountAlias": "acct_a",
        "messageAlias": "message_other",
        "records": [
          {
            "alias": "finding_g",
            "urlAlias": null,
            "verdict": "SPAM",
            "categoryAlias": "category_g"
          },
          {
            "alias": "finding_e",
            "urlAlias": "url_d",
            "verdict": "OTHER",
            "categoryAlias": null
          },
          {
            "alias": "finding_c",
            "urlAlias": "url_a",
            "verdict": "SUSPICIOUS",
            "categoryAlias": "category_c"
          },
          {
            "alias": "finding_a",
            "urlAlias": "url_a",
            "verdict": "MALICIOUS",
            "categoryAlias": "category_a"
          },
          {
            "alias": "finding_f",
            "urlAlias": "url_missing",
            "verdict": "UNKNOWN",
            "categoryAlias": "category_f"
          },
          {
            "alias": "finding_b",
            "urlAlias": "url_b",
            "verdict": "NONE",
            "categoryAlias": "category_b"
          },
          {
            "alias": "finding_d",
            "urlAlias": "url_c",
            "verdict": "MALICIOUS-BEC",
            "categoryAlias": "category_d"
          }
        ]
      },
      "scans": {
        "state": "complete",
        "lookups": [
          {
            "requestedAccountAlias": "acct_other",
            "requestedUrlAlias": "url_a",
            "outcome": "found",
            "returnedAccountAlias": "acct_other",
            "returnedUrlAlias": "url_a",
            "scanAlias": "scan_foreign",
            "hasVerdicts": null,
            "malicious": true,
            "scannedAt": 1300
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_d",
            "outcome": "confirmed_absent",
            "returnedAccountAlias": null,
            "returnedUrlAlias": null,
            "scanAlias": null,
            "hasVerdicts": null,
            "malicious": null,
            "scannedAt": null
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_b",
            "outcome": "found",
            "returnedAccountAlias": "acct_a",
            "returnedUrlAlias": "url_b",
            "scanAlias": "scan_b",
            "hasVerdicts": true,
            "malicious": false,
            "scannedAt": 1050
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_unused",
            "outcome": "found",
            "returnedAccountAlias": "acct_other",
            "returnedUrlAlias": "url_unused",
            "scanAlias": "scan_unused",
            "hasVerdicts": true,
            "malicious": false,
            "scannedAt": null
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_c",
            "outcome": "found",
            "returnedAccountAlias": "acct_a",
            "returnedUrlAlias": "url_c",
            "scanAlias": "scan_c",
            "hasVerdicts": false,
            "malicious": true,
            "scannedAt": 975
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_a",
            "outcome": "found",
            "returnedAccountAlias": "acct_a",
            "returnedUrlAlias": "url_a",
            "scanAlias": "scan_a",
            "hasVerdicts": true,
            "malicious": true,
            "scannedAt": 900
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "email_review",
      "accountAlias": "acct_a",
      "messageAlias": "message_a",
      "capturedAt": 1000,
      "basis": "supplied_email_url_scan_observations",
      "message": {
        "outcome": "found",
        "returnedAccountAlias": "acct_a",
        "returnedMessageAlias": "message_a",
        "sentAt": 950,
        "disposition": "MALICIOUS",
        "accountIdentity": "matched",
        "messageIdentity": "matched",
        "sentAgeSeconds": 50
      },
      "detections": {
        "state": "partial",
        "accountAlias": "acct_a",
        "messageAlias": "message_other",
        "records": [
          {
            "alias": "finding_a",
            "urlAlias": "url_a",
            "verdict": "MALICIOUS",
            "categoryAlias": "category_a",
            "lookupIndex": 0,
            "referenceStatus": "unknown",
            "referenceReason": "detection_message_mismatch",
            "verdictStatus": "unknown",
            "verdictReason": "reference_unresolved",
            "scanOffsetFromMessageSeconds": -50
          },
          {
            "alias": "finding_b",
            "urlAlias": "url_b",
            "verdict": "NONE",
            "categoryAlias": "category_b",
            "lookupIndex": 1,
            "referenceStatus": "unknown",
            "referenceReason": "detection_message_mismatch",
            "verdictStatus": "unknown",
            "verdictReason": "reference_unresolved",
            "scanOffsetFromMessageSeconds": 100
          },
          {
            "alias": "finding_c",
            "urlAlias": "url_a",
            "verdict": "SUSPICIOUS",
            "categoryAlias": "category_c",
            "lookupIndex": 0,
            "referenceStatus": "unknown",
            "referenceReason": "detection_message_mismatch",
            "verdictStatus": "unknown",
            "verdictReason": "reference_unresolved",
            "scanOffsetFromMessageSeconds": -50
          },
          {
            "alias": "finding_d",
            "urlAlias": "url_c",
            "verdict": "MALICIOUS-BEC",
            "categoryAlias": "category_d",
            "lookupIndex": 2,
            "referenceStatus": "unknown",
            "referenceReason": "detection_message_mismatch",
            "verdictStatus": "unknown",
            "verdictReason": "reference_unresolved",
            "scanOffsetFromMessageSeconds": 25
          },
          {
            "alias": "finding_e",
            "urlAlias": "url_d",
            "verdict": "OTHER",
            "categoryAlias": null,
            "lookupIndex": 3,
            "referenceStatus": "unknown",
            "referenceReason": "detection_message_mismatch",
            "verdictStatus": "unknown",
            "verdictReason": "reference_unresolved",
            "scanOffsetFromMessageSeconds": null
          },
          {
            "alias": "finding_f",
            "urlAlias": "url_missing",
            "verdict": "UNKNOWN",
            "categoryAlias": "category_f",
            "lookupIndex": null,
            "referenceStatus": "unknown",
            "referenceReason": "detection_message_mismatch",
            "verdictStatus": "unknown",
            "verdictReason": "reference_unresolved",
            "scanOffsetFromMessageSeconds": null
          },
          {
            "alias": "finding_g",
            "urlAlias": null,
            "verdict": "SPAM",
            "categoryAlias": "category_g",
            "lookupIndex": null,
            "referenceStatus": "unknown",
            "referenceReason": "detection_message_mismatch",
            "verdictStatus": "unknown",
            "verdictReason": "reference_unresolved",
            "scanOffsetFromMessageSeconds": null
          }
        ],
        "accountIdentity": "matched",
        "messageIdentity": "mismatch"
      },
      "scans": {
        "state": "complete",
        "lookups": [
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_a",
            "outcome": "found",
            "returnedAccountAlias": "acct_a",
            "returnedUrlAlias": "url_a",
            "scanAlias": "scan_a",
            "hasVerdicts": true,
            "malicious": true,
            "scannedAt": 900,
            "returnedAccountIdentity": "matched",
            "returnedUrlIdentity": "matched",
            "scannedAgeSeconds": 100,
            "referencedBy": [
              0,
              2
            ]
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_b",
            "outcome": "found",
            "returnedAccountAlias": "acct_a",
            "returnedUrlAlias": "url_b",
            "scanAlias": "scan_b",
            "hasVerdicts": true,
            "malicious": false,
            "scannedAt": 1050,
            "returnedAccountIdentity": "matched",
            "returnedUrlIdentity": "matched",
            "scannedAgeSeconds": -50,
            "referencedBy": [
              1
            ]
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_c",
            "outcome": "found",
            "returnedAccountAlias": "acct_a",
            "returnedUrlAlias": "url_c",
            "scanAlias": "scan_c",
            "hasVerdicts": false,
            "malicious": true,
            "scannedAt": 975,
            "returnedAccountIdentity": "matched",
            "returnedUrlIdentity": "matched",
            "scannedAgeSeconds": 25,
            "referencedBy": [
              3
            ]
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_d",
            "outcome": "confirmed_absent",
            "returnedAccountAlias": null,
            "returnedUrlAlias": null,
            "scanAlias": null,
            "hasVerdicts": null,
            "malicious": null,
            "scannedAt": null,
            "returnedAccountIdentity": "not_returned",
            "returnedUrlIdentity": "not_returned",
            "scannedAgeSeconds": null,
            "referencedBy": [
              4
            ]
          },
          {
            "requestedAccountAlias": "acct_a",
            "requestedUrlAlias": "url_unused",
            "outcome": "found",
            "returnedAccountAlias": "acct_other",
            "returnedUrlAlias": "url_unused",
            "scanAlias": "scan_unused",
            "hasVerdicts": true,
            "malicious": false,
            "scannedAt": null,
            "returnedAccountIdentity": "mismatch",
            "returnedUrlIdentity": "matched",
            "scannedAgeSeconds": null,
            "referencedBy": []
          },
          {
            "requestedAccountAlias": "acct_other",
            "requestedUrlAlias": "url_a",
            "outcome": "found",
            "returnedAccountAlias": "acct_other",
            "returnedUrlAlias": "url_a",
            "scanAlias": "scan_foreign",
            "hasVerdicts": null,
            "malicious": true,
            "scannedAt": 1300,
            "returnedAccountIdentity": "matched",
            "returnedUrlIdentity": "matched",
            "scannedAgeSeconds": -300,
            "referencedBy": []
          }
        ]
      },
      "unusedLookupIndexes": [
        4,
        5
      ],
      "summary": {
        "detectionRows": 7,
        "referencedUrlRows": 6,
        "matchedReferences": 0,
        "absentReferences": 0,
        "unresolvedReferences": 7,
        "maliciousVerdicts": 0,
        "nonMaliciousVerdicts": 0,
        "unavailableVerdicts": 0,
        "unknownVerdicts": 7,
        "lookups": 6,
        "usedLookups": 4,
        "unusedLookups": 2,
        "foundLookups": 5,
        "absentLookups": 1,
        "unknownOutcomeLookups": 0,
        "rawHasVerdictsTrue": 3,
        "rawHasVerdictsFalse": 1,
        "rawMaliciousTrue": 3,
        "rawMaliciousFalse": 2,
        "emailMaliciousFindingRows": 2
      },
      "maliciousVerdictSharePercent": null,
      "referenceResolutionCoverage": 0,
      "verdictCoverage": 0,
      "dataQuality": "partial"
    }
  },
  {
    "name": "cf_waf_custom_rule_state_snapshot",
    "args": {
      "scopeAlias": "waf_scope",
      "accountAlias": "acct",
      "zoneAlias": "zone_a",
      "capturedAt": 2000,
      "basis": "supplied_waf_custom_rule_states",
      "rulesets": {
        "state": "complete",
        "zoneAlias": "zone_a",
        "observedAt": 2010,
        "records": [
          {
            "alias": "rs_z",
            "zoneAlias": "zone_a",
            "kind": "managed",
            "phase": "managed_firewall",
            "versionAlias": null,
            "updatedAt": 2100
          },
          {
            "alias": "rs_c",
            "zoneAlias": "zone_other",
            "kind": "root",
            "phase": "other",
            "versionAlias": "v_c",
            "updatedAt": 1955
          },
          {
            "alias": "rs_a",
            "zoneAlias": "zone_a",
            "kind": "zone",
            "phase": "custom_firewall",
            "versionAlias": "v_a",
            "updatedAt": 1900
          },
          {
            "alias": "rs_e",
            "zoneAlias": null,
            "kind": "custom",
            "phase": "other",
            "versionAlias": "v_e",
            "updatedAt": 2000
          },
          {
            "alias": "rs_b",
            "zoneAlias": "zone_a",
            "kind": "custom",
            "phase": "custom_firewall",
            "versionAlias": "v_b",
            "updatedAt": 1950
          },
          {
            "alias": "rs_d",
            "zoneAlias": "zone_a",
            "kind": "unknown",
            "phase": "unknown",
            "versionAlias": "v_d",
            "updatedAt": null
          }
        ]
      },
      "rules": {
        "state": "complete",
        "zoneAlias": "zone_wrong",
        "observedAt": 1995,
        "records": [
          {
            "alias": "r_h",
            "zoneAlias": "zone_other",
            "rulesetAlias": "rs_d",
            "enabled": false,
            "action": "execute",
            "position": 8,
            "updatedAt": 2020
          },
          {
            "alias": "r_d",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_c",
            "enabled": true,
            "action": "challenge",
            "position": 4,
            "updatedAt": 1980
          },
          {
            "alias": "r_a",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_b",
            "enabled": false,
            "action": "block",
            "position": 1,
            "updatedAt": 1990
          },
          {
            "alias": "r_g",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_b",
            "enabled": null,
            "action": "managed_challenge",
            "position": 7,
            "updatedAt": 2000
          },
          {
            "alias": "r_c",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_a",
            "enabled": false,
            "action": "log",
            "position": 3,
            "updatedAt": null
          },
          {
            "alias": "r_f",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_missing",
            "enabled": true,
            "action": "other",
            "position": 6,
            "updatedAt": 1900
          },
          {
            "alias": "r_b",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_a",
            "enabled": true,
            "action": "skip",
            "position": null,
            "updatedAt": 2010
          },
          {
            "alias": "r_e",
            "zoneAlias": "zone_a",
            "rulesetAlias": null,
            "enabled": false,
            "action": "unknown",
            "position": 5,
            "updatedAt": 1999
          }
        ]
      },
      "ipAccess": {
        "state": "partial",
        "zoneAlias": "zone_wrong",
        "observedAt": 2050,
        "records": [
          {
            "alias": "ip_d",
            "scopeKind": "account",
            "scopeAlias": null,
            "mode": "unknown",
            "targetKind": "unknown",
            "targetAlias": null
          },
          {
            "alias": "ip_b",
            "scopeKind": "account",
            "scopeAlias": "acct",
            "mode": "js_challenge",
            "targetKind": "asn",
            "targetAlias": "asn_1"
          },
          {
            "alias": "ip_a",
            "scopeKind": "zone",
            "scopeAlias": "zone_a",
            "mode": "block",
            "targetKind": "ip",
            "targetAlias": "host_1"
          },
          {
            "alias": "ip_c",
            "scopeKind": "zone",
            "scopeAlias": "zone_other",
            "mode": "whitelist",
            "targetKind": "country",
            "targetAlias": "country_1"
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "waf_scope",
      "accountAlias": "acct",
      "zoneAlias": "zone_a",
      "capturedAt": 2000,
      "basis": "supplied_waf_custom_rule_states",
      "rulesets": {
        "state": "complete",
        "zoneAlias": "zone_a",
        "observedAt": 2010,
        "records": [
          {
            "alias": "rs_a",
            "zoneAlias": "zone_a",
            "kind": "zone",
            "phase": "custom_firewall",
            "versionAlias": "v_a",
            "updatedAt": 1900,
            "zoneIdentity": "matched",
            "updatedOffsetSeconds": -100,
            "referencingRuleIndexes": [
              1,
              2
            ]
          },
          {
            "alias": "rs_b",
            "zoneAlias": "zone_a",
            "kind": "custom",
            "phase": "custom_firewall",
            "versionAlias": "v_b",
            "updatedAt": 1950,
            "zoneIdentity": "matched",
            "updatedOffsetSeconds": -50,
            "referencingRuleIndexes": [
              0,
              6
            ]
          },
          {
            "alias": "rs_c",
            "zoneAlias": "zone_other",
            "kind": "root",
            "phase": "other",
            "versionAlias": "v_c",
            "updatedAt": 1955,
            "zoneIdentity": "mismatch",
            "updatedOffsetSeconds": -45,
            "referencingRuleIndexes": [
              3
            ]
          },
          {
            "alias": "rs_d",
            "zoneAlias": "zone_a",
            "kind": "unknown",
            "phase": "unknown",
            "versionAlias": "v_d",
            "updatedAt": null,
            "zoneIdentity": "matched",
            "updatedOffsetSeconds": null,
            "referencingRuleIndexes": [
              7
            ]
          },
          {
            "alias": "rs_e",
            "zoneAlias": null,
            "kind": "custom",
            "phase": "other",
            "versionAlias": "v_e",
            "updatedAt": 2000,
            "zoneIdentity": "unknown",
            "updatedOffsetSeconds": 0,
            "referencingRuleIndexes": []
          },
          {
            "alias": "rs_z",
            "zoneAlias": "zone_a",
            "kind": "managed",
            "phase": "managed_firewall",
            "versionAlias": null,
            "updatedAt": 2100,
            "zoneIdentity": "matched",
            "updatedOffsetSeconds": 100,
            "referencingRuleIndexes": []
          }
        ],
        "zoneIdentity": "matched",
        "observedOffsetSeconds": 10
      },
      "rules": {
        "state": "complete",
        "zoneAlias": "zone_wrong",
        "observedAt": 1995,
        "records": [
          {
            "alias": "r_a",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_b",
            "enabled": false,
            "action": "block",
            "position": 1,
            "updatedAt": 1990,
            "zoneIdentity": "matched",
            "updatedOffsetSeconds": -10,
            "rulesetIndex": 1,
            "rulesetReference": "supplied",
            "comparison": "unknown",
            "comparisonReason": "rule_collection_zone_mismatch"
          },
          {
            "alias": "r_b",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_a",
            "enabled": true,
            "action": "skip",
            "position": null,
            "updatedAt": 2010,
            "zoneIdentity": "matched",
            "updatedOffsetSeconds": 10,
            "rulesetIndex": 0,
            "rulesetReference": "supplied",
            "comparison": "unknown",
            "comparisonReason": "rule_collection_zone_mismatch"
          },
          {
            "alias": "r_c",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_a",
            "enabled": false,
            "action": "log",
            "position": 3,
            "updatedAt": null,
            "zoneIdentity": "matched",
            "updatedOffsetSeconds": null,
            "rulesetIndex": 0,
            "rulesetReference": "supplied",
            "comparison": "unknown",
            "comparisonReason": "rule_collection_zone_mismatch"
          },
          {
            "alias": "r_d",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_c",
            "enabled": true,
            "action": "challenge",
            "position": 4,
            "updatedAt": 1980,
            "zoneIdentity": "matched",
            "updatedOffsetSeconds": -20,
            "rulesetIndex": 2,
            "rulesetReference": "supplied",
            "comparison": "unknown",
            "comparisonReason": "rule_collection_zone_mismatch"
          },
          {
            "alias": "r_e",
            "zoneAlias": "zone_a",
            "rulesetAlias": null,
            "enabled": false,
            "action": "unknown",
            "position": 5,
            "updatedAt": 1999,
            "zoneIdentity": "matched",
            "updatedOffsetSeconds": -1,
            "rulesetIndex": null,
            "rulesetReference": "unknown",
            "comparison": "unknown",
            "comparisonReason": "rule_collection_zone_mismatch"
          },
          {
            "alias": "r_f",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_missing",
            "enabled": true,
            "action": "other",
            "position": 6,
            "updatedAt": 1900,
            "zoneIdentity": "matched",
            "updatedOffsetSeconds": -100,
            "rulesetIndex": null,
            "rulesetReference": "not_supplied",
            "comparison": "unknown",
            "comparisonReason": "rule_collection_zone_mismatch"
          },
          {
            "alias": "r_g",
            "zoneAlias": "zone_a",
            "rulesetAlias": "rs_b",
            "enabled": null,
            "action": "managed_challenge",
            "position": 7,
            "updatedAt": 2000,
            "zoneIdentity": "matched",
            "updatedOffsetSeconds": 0,
            "rulesetIndex": 1,
            "rulesetReference": "supplied",
            "comparison": "unknown",
            "comparisonReason": "rule_collection_zone_mismatch"
          },
          {
            "alias": "r_h",
            "zoneAlias": "zone_other",
            "rulesetAlias": "rs_d",
            "enabled": false,
            "action": "execute",
            "position": 8,
            "updatedAt": 2020,
            "zoneIdentity": "mismatch",
            "updatedOffsetSeconds": 20,
            "rulesetIndex": 3,
            "rulesetReference": "supplied",
            "comparison": "unknown",
            "comparisonReason": "rule_collection_zone_mismatch"
          }
        ],
        "zoneIdentity": "mismatch",
        "observedOffsetSeconds": -5
      },
      "ipAccess": {
        "state": "partial",
        "zoneAlias": "zone_wrong",
        "observedAt": 2050,
        "records": [
          {
            "alias": "ip_a",
            "scopeKind": "zone",
            "scopeAlias": "zone_a",
            "mode": "block",
            "targetKind": "ip",
            "targetAlias": "host_1",
            "focalScope": "zone"
          },
          {
            "alias": "ip_b",
            "scopeKind": "account",
            "scopeAlias": "acct",
            "mode": "js_challenge",
            "targetKind": "asn",
            "targetAlias": "asn_1",
            "focalScope": "account"
          },
          {
            "alias": "ip_c",
            "scopeKind": "zone",
            "scopeAlias": "zone_other",
            "mode": "whitelist",
            "targetKind": "country",
            "targetAlias": "country_1",
            "focalScope": "other"
          },
          {
            "alias": "ip_d",
            "scopeKind": "account",
            "scopeAlias": null,
            "mode": "unknown",
            "targetKind": "unknown",
            "targetAlias": null,
            "focalScope": "unknown"
          }
        ],
        "zoneIdentity": "mismatch",
        "observedOffsetSeconds": 50
      },
      "summary": {
        "rules": 8,
        "rulesets": 6,
        "ipAccessRules": 4,
        "rawEnabledRules": 3,
        "rawDisabledRules": 4,
        "rawUnknownEnabledRules": 1,
        "comparableRules": 0,
        "enabledRules": 0,
        "disabledRules": 0,
        "unresolvedRules": 8,
        "suppliedRulesetReferences": 6,
        "missingRulesetReferences": 1,
        "unknownRulesetReferences": 1,
        "referencedRulesets": 4,
        "unusedRulesets": 2,
        "zoneKindRulesets": 1,
        "customKindRulesets": 2,
        "otherKindRulesets": 2,
        "unknownKindRulesets": 1,
        "customPhaseRulesets": 2,
        "managedPhaseRulesets": 1,
        "otherPhaseRulesets": 2,
        "unknownPhaseRulesets": 1,
        "zoneIpAccessRules": 1,
        "accountIpAccessRules": 1,
        "otherIpAccessRules": 1,
        "unknownIpAccessRules": 1,
        "blockIpAccessRules": 1,
        "challengeIpAccessRules": 1,
        "whitelistIpAccessRules": 1,
        "otherModeIpAccessRules": 0,
        "unknownModeIpAccessRules": 1
      },
      "disabledRuleSharePercent": null,
      "ruleComparisonCoverage": 0,
      "dataQuality": "partial"
    }
  },
  {
    "name": "cf_radar_period_comparison_snapshot",
    "args": {
      "scopeAlias": "radar_scope",
      "capturedAt": 1000,
      "basis": "supplied_radar_period_comparisons",
      "previousPeriod": {
        "start": 100,
        "end": 200
      },
      "currentPeriod": {
        "start": 300,
        "end": 500
      },
      "series": [
        {
          "alias": "radar_l7",
          "dimension": "l7_http_method",
          "filterAlias": "global_l7",
          "unitAlias": "requests",
          "previous": {
            "state": "complete",
            "seriesAlias": "radar_l7",
            "dimension": "l7_http_method",
            "filterAlias": "global_l7",
            "unitAlias": "requests",
            "normalization": "min0_max",
            "observedAt": null,
            "windowStart": 100,
            "windowEnd": 200,
            "records": [
              {
                "alias": "cat_prev",
                "valueMicrounits": 7500000
              },
              {
                "alias": "cat_b",
                "valueMicrounits": 999999999999
              },
              {
                "alias": "cat_a",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_c",
                "valueMicrounits": null
              }
            ]
          },
          "current": {
            "state": "complete",
            "seriesAlias": "radar_l7",
            "dimension": "l7_http_method",
            "filterAlias": "global_l7",
            "unitAlias": "requests",
            "normalization": "unknown",
            "observedAt": 975,
            "windowStart": 300,
            "windowEnd": 500,
            "records": [
              {
                "alias": "cat_c",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_next",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_b",
                "valueMicrounits": 42500001
              },
              {
                "alias": "cat_a",
                "valueMicrounits": 1000000
              }
            ]
          }
        },
        {
          "alias": "radar_l3",
          "dimension": "l3_vector",
          "filterAlias": "global_l3",
          "unitAlias": "bytes",
          "previous": {
            "state": "complete",
            "seriesAlias": null,
            "dimension": "unknown",
            "filterAlias": null,
            "unitAlias": "bytes",
            "normalization": "percentage",
            "observedAt": 900,
            "windowStart": 100,
            "windowEnd": 200,
            "records": [
              {
                "alias": "cat_c",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_a",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_d",
                "valueMicrounits": 12345678
              },
              {
                "alias": "cat_b",
                "valueMicrounits": 50168733
              }
            ]
          },
          "current": {
            "state": "partial",
            "seriesAlias": "radar_l3",
            "dimension": "l3_vector",
            "filterAlias": "global_l3",
            "unitAlias": "bytes",
            "normalization": "percentage",
            "observedAt": null,
            "windowStart": 301,
            "windowEnd": null,
            "records": [
              {
                "alias": "cat_d",
                "valueMicrounits": 50168733
              },
              {
                "alias": "cat_b",
                "valueMicrounits": 25123456
              },
              {
                "alias": "cat_c",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_a",
                "valueMicrounits": 1
              }
            ]
          }
        }
      ],
      "events": {
        "state": "complete",
        "scopeAlias": "outside_scope",
        "observedAt": 1100,
        "records": [
          {
            "alias": "event_f",
            "family": "outage",
            "startedAt": 1200,
            "endedAt": 1200
          },
          {
            "alias": "event_b",
            "family": "bgp_leak",
            "startedAt": 200,
            "endedAt": 199
          },
          {
            "alias": "event_e",
            "family": "unknown",
            "startedAt": null,
            "endedAt": 1001
          },
          {
            "alias": "event_c",
            "family": "outage",
            "startedAt": 300,
            "endedAt": null
          },
          {
            "alias": "event_a",
            "family": "bgp_hijack",
            "startedAt": 100,
            "endedAt": 150
          },
          {
            "alias": "event_d",
            "family": "other",
            "startedAt": 500,
            "endedAt": 505
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "radar_scope",
      "capturedAt": 1000,
      "basis": "supplied_radar_period_comparisons",
      "previousPeriod": {
        "start": 100,
        "end": 200
      },
      "currentPeriod": {
        "start": 300,
        "end": 500
      },
      "series": [
        {
          "alias": "radar_l3",
          "dimension": "l3_vector",
          "filterAlias": "global_l3",
          "unitAlias": "bytes",
          "previous": {
            "state": "complete",
            "seriesAlias": null,
            "dimension": "unknown",
            "filterAlias": null,
            "unitAlias": "bytes",
            "normalization": "percentage",
            "observedAt": 900,
            "windowStart": 100,
            "windowEnd": 200,
            "records": [
              {
                "alias": "cat_a",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_b",
                "valueMicrounits": 50168733
              },
              {
                "alias": "cat_c",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_d",
                "valueMicrounits": 12345678
              }
            ],
            "seriesIdentity": "unknown",
            "dimensionIdentity": "unknown",
            "filterIdentity": "unknown",
            "unitIdentity": "matched",
            "windowIdentity": "matched",
            "observedOffsetSeconds": -100,
            "windowStartOffsetSeconds": -900,
            "windowEndOffsetSeconds": -800,
            "windowDurationSeconds": 100
          },
          "current": {
            "state": "partial",
            "seriesAlias": "radar_l3",
            "dimension": "l3_vector",
            "filterAlias": "global_l3",
            "unitAlias": "bytes",
            "normalization": "percentage",
            "observedAt": null,
            "windowStart": 301,
            "windowEnd": null,
            "records": [
              {
                "alias": "cat_a",
                "valueMicrounits": 1
              },
              {
                "alias": "cat_b",
                "valueMicrounits": 25123456
              },
              {
                "alias": "cat_c",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_d",
                "valueMicrounits": 50168733
              }
            ],
            "seriesIdentity": "matched",
            "dimensionIdentity": "matched",
            "filterIdentity": "matched",
            "unitIdentity": "matched",
            "windowIdentity": "mismatch",
            "observedOffsetSeconds": null,
            "windowStartOffsetSeconds": -699,
            "windowEndOffsetSeconds": null,
            "windowDurationSeconds": null
          },
          "categories": [
            {
              "alias": "cat_a",
              "previousIndex": 0,
              "currentIndex": 0,
              "direction": "unknown",
              "comparisonReason": "current_window_mismatch",
              "deltaMicrounits": null,
              "deltaPercentagePoints": null
            },
            {
              "alias": "cat_b",
              "previousIndex": 1,
              "currentIndex": 1,
              "direction": "unknown",
              "comparisonReason": "current_window_mismatch",
              "deltaMicrounits": null,
              "deltaPercentagePoints": null
            },
            {
              "alias": "cat_c",
              "previousIndex": 2,
              "currentIndex": 2,
              "direction": "unknown",
              "comparisonReason": "current_window_mismatch",
              "deltaMicrounits": null,
              "deltaPercentagePoints": null
            },
            {
              "alias": "cat_d",
              "previousIndex": 3,
              "currentIndex": 3,
              "direction": "unknown",
              "comparisonReason": "current_window_mismatch",
              "deltaMicrounits": null,
              "deltaPercentagePoints": null
            }
          ],
          "summary": {
            "previousRecords": 4,
            "currentRecords": 4,
            "previousKnownValues": 4,
            "currentKnownValues": 4,
            "categories": 4,
            "comparableCategories": 0,
            "increasedCategories": 0,
            "decreasedCategories": 0,
            "unchangedCategories": 0,
            "unresolvedCategories": 4
          },
          "increasedCategorySharePercent": null,
          "comparisonCoverage": 0
        },
        {
          "alias": "radar_l7",
          "dimension": "l7_http_method",
          "filterAlias": "global_l7",
          "unitAlias": "requests",
          "previous": {
            "state": "complete",
            "seriesAlias": "radar_l7",
            "dimension": "l7_http_method",
            "filterAlias": "global_l7",
            "unitAlias": "requests",
            "normalization": "min0_max",
            "observedAt": null,
            "windowStart": 100,
            "windowEnd": 200,
            "records": [
              {
                "alias": "cat_a",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_b",
                "valueMicrounits": 999999999999
              },
              {
                "alias": "cat_c",
                "valueMicrounits": null
              },
              {
                "alias": "cat_prev",
                "valueMicrounits": 7500000
              }
            ],
            "seriesIdentity": "matched",
            "dimensionIdentity": "matched",
            "filterIdentity": "matched",
            "unitIdentity": "matched",
            "windowIdentity": "matched",
            "observedOffsetSeconds": null,
            "windowStartOffsetSeconds": -900,
            "windowEndOffsetSeconds": -800,
            "windowDurationSeconds": 100
          },
          "current": {
            "state": "complete",
            "seriesAlias": "radar_l7",
            "dimension": "l7_http_method",
            "filterAlias": "global_l7",
            "unitAlias": "requests",
            "normalization": "unknown",
            "observedAt": 975,
            "windowStart": 300,
            "windowEnd": 500,
            "records": [
              {
                "alias": "cat_a",
                "valueMicrounits": 1000000
              },
              {
                "alias": "cat_b",
                "valueMicrounits": 42500001
              },
              {
                "alias": "cat_c",
                "valueMicrounits": 0
              },
              {
                "alias": "cat_next",
                "valueMicrounits": 0
              }
            ],
            "seriesIdentity": "matched",
            "dimensionIdentity": "matched",
            "filterIdentity": "matched",
            "unitIdentity": "matched",
            "windowIdentity": "matched",
            "observedOffsetSeconds": -25,
            "windowStartOffsetSeconds": -700,
            "windowEndOffsetSeconds": -500,
            "windowDurationSeconds": 200
          },
          "categories": [
            {
              "alias": "cat_a",
              "previousIndex": 0,
              "currentIndex": 0,
              "direction": "unknown",
              "comparisonReason": "previous_normalization_other",
              "deltaMicrounits": null,
              "deltaPercentagePoints": null
            },
            {
              "alias": "cat_b",
              "previousIndex": 1,
              "currentIndex": 1,
              "direction": "unknown",
              "comparisonReason": "previous_normalization_other",
              "deltaMicrounits": null,
              "deltaPercentagePoints": null
            },
            {
              "alias": "cat_c",
              "previousIndex": 2,
              "currentIndex": 2,
              "direction": "unknown",
              "comparisonReason": "previous_normalization_other",
              "deltaMicrounits": null,
              "deltaPercentagePoints": null
            },
            {
              "alias": "cat_next",
              "previousIndex": null,
              "currentIndex": 3,
              "direction": "unknown",
              "comparisonReason": "previous_normalization_other",
              "deltaMicrounits": null,
              "deltaPercentagePoints": null
            },
            {
              "alias": "cat_prev",
              "previousIndex": 3,
              "currentIndex": null,
              "direction": "unknown",
              "comparisonReason": "previous_normalization_other",
              "deltaMicrounits": null,
              "deltaPercentagePoints": null
            }
          ],
          "summary": {
            "previousRecords": 4,
            "currentRecords": 4,
            "previousKnownValues": 3,
            "currentKnownValues": 4,
            "categories": 5,
            "comparableCategories": 0,
            "increasedCategories": 0,
            "decreasedCategories": 0,
            "unchangedCategories": 0,
            "unresolvedCategories": 5
          },
          "increasedCategorySharePercent": null,
          "comparisonCoverage": 0
        }
      ],
      "events": {
        "state": "complete",
        "scopeAlias": "outside_scope",
        "observedAt": 1100,
        "records": [
          {
            "alias": "event_a",
            "family": "bgp_hijack",
            "startedAt": 100,
            "endedAt": 150,
            "startedOffsetSeconds": -900,
            "endedOffsetSeconds": -850,
            "durationSeconds": 50,
            "chronology": "ordered",
            "startPeriod": "previous"
          },
          {
            "alias": "event_b",
            "family": "bgp_leak",
            "startedAt": 200,
            "endedAt": 199,
            "startedOffsetSeconds": -800,
            "endedOffsetSeconds": -801,
            "durationSeconds": -1,
            "chronology": "reversed",
            "startPeriod": "gap"
          },
          {
            "alias": "event_c",
            "family": "outage",
            "startedAt": 300,
            "endedAt": null,
            "startedOffsetSeconds": -700,
            "endedOffsetSeconds": null,
            "durationSeconds": null,
            "chronology": "end_unknown",
            "startPeriod": "current"
          },
          {
            "alias": "event_d",
            "family": "other",
            "startedAt": 500,
            "endedAt": 505,
            "startedOffsetSeconds": -500,
            "endedOffsetSeconds": -495,
            "durationSeconds": 5,
            "chronology": "ordered",
            "startPeriod": "outside"
          },
          {
            "alias": "event_e",
            "family": "unknown",
            "startedAt": null,
            "endedAt": 1001,
            "startedOffsetSeconds": null,
            "endedOffsetSeconds": 1,
            "durationSeconds": null,
            "chronology": "start_unknown",
            "startPeriod": "unknown"
          },
          {
            "alias": "event_f",
            "family": "outage",
            "startedAt": 1200,
            "endedAt": 1200,
            "startedOffsetSeconds": 200,
            "endedOffsetSeconds": 200,
            "durationSeconds": 0,
            "chronology": "ordered",
            "startPeriod": "outside"
          }
        ],
        "scopeIdentity": "mismatch",
        "observedOffsetSeconds": 100
      },
      "previousDurationSeconds": 100,
      "currentDurationSeconds": 200,
      "periodGapSeconds": 100,
      "equalPeriodDurations": false,
      "summary": {
        "series": 2,
        "previousRecords": 8,
        "currentRecords": 8,
        "previousKnownValues": 7,
        "currentKnownValues": 8,
        "categories": 9,
        "comparableCategories": 0,
        "increasedCategories": 0,
        "decreasedCategories": 0,
        "unchangedCategories": 0,
        "unresolvedCategories": 9,
        "events": 6,
        "bgpHijackEvents": 1,
        "bgpLeakEvents": 1,
        "outageEvents": 2,
        "otherEvents": 1,
        "unknownFamilyEvents": 1,
        "rawPreviousStartEvents": 1,
        "rawCurrentStartEvents": 1,
        "rawGapStartEvents": 1,
        "rawOutsideStartEvents": 2,
        "unknownStartEvents": 1,
        "orderedChronologyEvents": 3,
        "reversedChronologyEvents": 1,
        "unknownEndEvents": 1
      },
      "increasedCategorySharePercent": null,
      "categoryComparisonCoverage": 0,
      "dataQuality": "partial"
    }
  }
];

export const legacyNames = [
  "cf_account_security_investigation",
  "cf_campaign_ioc_investigation",
  "cf_emergency_network_triage",
  "cf_threat_triage",
  "cf_waf_incident_triage",
  "cf_weekly_threat_landscape"
];
