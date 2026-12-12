// Complete literal oracles frozen before their authors read the candidate implementations.
// No analyzer output capture or expected-finding derivation at runtime.
export const scoredCases = [
  {
    "name": "cf_alert_notification_association_snapshot",
    "args": {
      "scopeAlias": "notification-review",
      "capturedAt": 1000,
      "basis": "supplied_alert_notification_associations",
      "policyAlias": "policy-main",
      "window": {
        "startAt": 100,
        "endAt": 900
      },
      "policy": {
        "state": "complete",
        "observation": {
          "outcome": "found",
          "returnedAlias": "policy-main",
          "enabled": true,
          "alertTypeAlias": "latency"
        }
      },
      "notifications": {
        "state": "partial",
        "records": [
          {
            "alias": "h",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": "errors",
            "sentAt": null
          },
          {
            "alias": "c",
            "policyRef": {
              "state": "known",
              "alias": "policy-other"
            },
            "alertTypeAlias": "latency",
            "sentAt": null
          },
          {
            "alias": "j",
            "policyRef": {
              "state": "known",
              "alias": "policy-other"
            },
            "alertTypeAlias": "errors",
            "sentAt": 200
          },
          {
            "alias": "a",
            "policyRef": {
              "state": "known",
              "alias": "policy-main"
            },
            "alertTypeAlias": "latency",
            "sentAt": 100
          },
          {
            "alias": "f",
            "policyRef": {
              "state": "known",
              "alias": "policy-main"
            },
            "alertTypeAlias": "latency",
            "sentAt": null
          },
          {
            "alias": "d",
            "policyRef": {
              "state": "none"
            },
            "alertTypeAlias": "errors",
            "sentAt": 1100
          },
          {
            "alias": "b",
            "policyRef": {
              "state": "known",
              "alias": "policy-main"
            },
            "alertTypeAlias": "errors",
            "sentAt": 900
          },
          {
            "alias": "i",
            "policyRef": {
              "state": "known",
              "alias": "policy-main"
            },
            "alertTypeAlias": null,
            "sentAt": 950
          },
          {
            "alias": "g",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": null,
            "sentAt": 500
          },
          {
            "alias": "e",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": "latency",
            "sentAt": 50
          }
        ]
      },
      "logpush": {
        "state": "partial",
        "records": [
          {
            "alias": "z",
            "enabled": true,
            "errorPresent": true,
            "lastCompleteAt": 1000
          },
          {
            "alias": "b",
            "enabled": false,
            "errorPresent": true,
            "lastCompleteAt": 100
          },
          {
            "alias": "a",
            "enabled": true,
            "errorPresent": false,
            "lastCompleteAt": 1200
          },
          {
            "alias": "c",
            "enabled": null,
            "errorPresent": null,
            "lastCompleteAt": null
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 28.57,
        "confidence": 0.7
      },
      "findings": {
        "scopeAlias": "notification-review",
        "capturedAt": 1000,
        "basis": "supplied_alert_notification_associations",
        "policyAlias": "policy-main",
        "window": {
          "startAt": 100,
          "endAt": 900
        },
        "policy": {
          "state": "complete",
          "observation": {
            "outcome": "found",
            "returnedAlias": "policy-main",
            "enabled": true,
            "alertTypeAlias": "latency"
          }
        },
        "notifications": {
          "state": "partial",
          "records": [
            {
              "alias": "a",
              "policyRef": {
                "state": "known",
                "alias": "policy-main"
              },
              "alertTypeAlias": "latency",
              "sentAt": 100,
              "membership": "focal_policy",
              "windowPosition": "in_window",
              "typeComparison": "same",
              "association": "matches",
              "reason": "focal_in_window",
              "sentOffsetSeconds": -900
            },
            {
              "alias": "b",
              "policyRef": {
                "state": "known",
                "alias": "policy-main"
              },
              "alertTypeAlias": "errors",
              "sentAt": 900,
              "membership": "focal_policy",
              "windowPosition": "in_window",
              "typeComparison": "different",
              "association": "matches",
              "reason": "focal_in_window",
              "sentOffsetSeconds": -100
            },
            {
              "alias": "c",
              "policyRef": {
                "state": "known",
                "alias": "policy-other"
              },
              "alertTypeAlias": "latency",
              "sentAt": null,
              "membership": "other_policy",
              "windowPosition": "unknown",
              "typeComparison": "same",
              "association": "does_not_match",
              "reason": "other_policy_reference",
              "sentOffsetSeconds": null
            },
            {
              "alias": "d",
              "policyRef": {
                "state": "none"
              },
              "alertTypeAlias": "errors",
              "sentAt": 1100,
              "membership": "reference_none",
              "windowPosition": "after_window",
              "typeComparison": "different",
              "association": "does_not_match",
              "reason": "no_policy_reference",
              "sentOffsetSeconds": 100
            },
            {
              "alias": "e",
              "policyRef": {
                "state": "unknown"
              },
              "alertTypeAlias": "latency",
              "sentAt": 50,
              "membership": "unknown",
              "windowPosition": "before_window",
              "typeComparison": "same",
              "association": "does_not_match",
              "reason": "outside_window",
              "sentOffsetSeconds": -950
            },
            {
              "alias": "f",
              "policyRef": {
                "state": "known",
                "alias": "policy-main"
              },
              "alertTypeAlias": "latency",
              "sentAt": null,
              "membership": "focal_policy",
              "windowPosition": "unknown",
              "typeComparison": "same",
              "association": "unknown",
              "reason": "unknown_sent_at",
              "sentOffsetSeconds": null
            },
            {
              "alias": "g",
              "policyRef": {
                "state": "unknown"
              },
              "alertTypeAlias": null,
              "sentAt": 500,
              "membership": "unknown",
              "windowPosition": "in_window",
              "typeComparison": "unknown",
              "association": "unknown",
              "reason": "unknown_policy_reference",
              "sentOffsetSeconds": -500
            },
            {
              "alias": "h",
              "policyRef": {
                "state": "unknown"
              },
              "alertTypeAlias": "errors",
              "sentAt": null,
              "membership": "unknown",
              "windowPosition": "unknown",
              "typeComparison": "different",
              "association": "unknown",
              "reason": "unknown_policy_and_time",
              "sentOffsetSeconds": null
            },
            {
              "alias": "i",
              "policyRef": {
                "state": "known",
                "alias": "policy-main"
              },
              "alertTypeAlias": null,
              "sentAt": 950,
              "membership": "focal_policy",
              "windowPosition": "after_window",
              "typeComparison": "unknown",
              "association": "does_not_match",
              "reason": "outside_window",
              "sentOffsetSeconds": -50
            },
            {
              "alias": "j",
              "policyRef": {
                "state": "known",
                "alias": "policy-other"
              },
              "alertTypeAlias": "errors",
              "sentAt": 200,
              "membership": "other_policy",
              "windowPosition": "in_window",
              "typeComparison": "different",
              "association": "does_not_match",
              "reason": "other_policy_reference",
              "sentOffsetSeconds": -800
            }
          ]
        },
        "logpush": {
          "state": "partial",
          "records": [
            {
              "alias": "a",
              "enabled": true,
              "errorPresent": false,
              "lastCompleteAt": 1200,
              "lastCompleteOffsetSeconds": 200
            },
            {
              "alias": "b",
              "enabled": false,
              "errorPresent": true,
              "lastCompleteAt": 100,
              "lastCompleteOffsetSeconds": -900
            },
            {
              "alias": "c",
              "enabled": null,
              "errorPresent": null,
              "lastCompleteAt": null,
              "lastCompleteOffsetSeconds": null
            },
            {
              "alias": "z",
              "enabled": true,
              "errorPresent": true,
              "lastCompleteAt": 1000,
              "lastCompleteOffsetSeconds": 0
            }
          ]
        },
        "policyEvidence": {
          "identity": "matched",
          "enabled": true,
          "alertTypeAlias": "latency",
          "notificationIndexes": [
            0,
            1,
            5,
            8
          ]
        },
        "presence": {
          "state": "observed_match",
          "reason": "matching_notifications",
          "matchedIndexes": [
            0,
            1
          ],
          "unresolvedIndexes": [
            5,
            6,
            7
          ]
        },
        "counts": {
          "notifications": 10,
          "matches": 2,
          "nonmatches": 5,
          "unknown": 3,
          "determinate": 7,
          "logpushJobs": 4,
          "logpushEnabled": 2,
          "logpushDisabled": 1,
          "logpushEnabledUnknown": 1,
          "logpushErrorReported": 2,
          "logpushNoErrorReported": 1,
          "logpushErrorUnknown": 1
        },
        "coverage": {
          "state": "partial",
          "determinateNotificationFraction": 0.7
        },
        "associationSharePercent": 28.57
      }
    }
  },
  {
    "name": "vercel_sso_access_evidence_snapshot",
    "args": {
      "scopeAlias": "access-review",
      "capturedAt": 1000,
      "basis": "supplied_sso_access_evidence",
      "selections": {
        "state": "partial",
        "userAliases": [
          "f",
          "c",
          "a",
          "e",
          "d",
          "b"
        ]
      },
      "team": {
        "requestedAlias": "team-main",
        "outcome": "found",
        "returnedAlias": "wrong-team",
        "samlEnforced": true,
        "connectionStatus": "active"
      },
      "memberships": {
        "state": "complete",
        "records": [
          {
            "requestedAlias": "z",
            "outcome": "unknown",
            "returnedAlias": null,
            "confirmed": null,
            "roleAlias": null,
            "joinedAt": null
          },
          {
            "requestedAlias": "b",
            "outcome": "found",
            "returnedAlias": "b",
            "confirmed": false,
            "roleAlias": "reader",
            "joinedAt": 1100
          },
          {
            "requestedAlias": "y",
            "outcome": "found",
            "returnedAlias": "y",
            "confirmed": null,
            "roleAlias": null,
            "joinedAt": null
          },
          {
            "requestedAlias": "c",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "confirmed": null,
            "roleAlias": null,
            "joinedAt": null
          },
          {
            "requestedAlias": "a",
            "outcome": "found",
            "returnedAlias": "a",
            "confirmed": true,
            "roleAlias": "admin",
            "joinedAt": 100
          },
          {
            "requestedAlias": "d",
            "outcome": "found",
            "returnedAlias": "wrong-d",
            "confirmed": true,
            "roleAlias": "editor",
            "joinedAt": 500
          }
        ]
      },
      "invitations": {
        "state": "partial",
        "records": [
          {
            "requestedAlias": "e",
            "outcome": "found",
            "returnedAlias": "e",
            "status": "unknown",
            "roleAlias": "admin",
            "createdAt": null
          },
          {
            "requestedAlias": "z",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "status": "unknown",
            "roleAlias": null,
            "createdAt": null
          },
          {
            "requestedAlias": "d",
            "outcome": "found",
            "returnedAlias": "wrong-d",
            "status": "pending",
            "roleAlias": "editor",
            "createdAt": 1100
          },
          {
            "requestedAlias": "a",
            "outcome": "found",
            "returnedAlias": "a",
            "status": "accepted",
            "roleAlias": "member",
            "createdAt": 50
          },
          {
            "requestedAlias": "y",
            "outcome": "found",
            "returnedAlias": "y",
            "status": "revoked",
            "roleAlias": "guest",
            "createdAt": 700
          },
          {
            "requestedAlias": "c",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "status": "unknown",
            "roleAlias": null,
            "createdAt": null
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 66.67,
        "confidence": 0.5
      },
      "findings": {
        "scopeAlias": "access-review",
        "capturedAt": 1000,
        "basis": "supplied_sso_access_evidence",
        "selections": {
          "state": "partial",
          "userAliases": [
            "a",
            "b",
            "c",
            "d",
            "e",
            "f"
          ]
        },
        "team": {
          "requestedAlias": "team-main",
          "outcome": "found",
          "returnedAlias": "wrong-team",
          "samlEnforced": true,
          "connectionStatus": "active",
          "identityResolution": "identity_mismatch",
          "configurationState": "unresolved_team"
        },
        "memberships": {
          "state": "complete",
          "records": [
            {
              "requestedAlias": "a",
              "outcome": "found",
              "returnedAlias": "a",
              "confirmed": true,
              "roleAlias": "admin",
              "joinedAt": 100,
              "selectionIndex": 0,
              "joinedOffsetSeconds": -900
            },
            {
              "requestedAlias": "b",
              "outcome": "found",
              "returnedAlias": "b",
              "confirmed": false,
              "roleAlias": "reader",
              "joinedAt": 1100,
              "selectionIndex": 1,
              "joinedOffsetSeconds": 100
            },
            {
              "requestedAlias": "c",
              "outcome": "confirmed_absent",
              "returnedAlias": null,
              "confirmed": null,
              "roleAlias": null,
              "joinedAt": null,
              "selectionIndex": 2,
              "joinedOffsetSeconds": null
            },
            {
              "requestedAlias": "d",
              "outcome": "found",
              "returnedAlias": "wrong-d",
              "confirmed": true,
              "roleAlias": "editor",
              "joinedAt": 500,
              "selectionIndex": 3,
              "joinedOffsetSeconds": -500
            },
            {
              "requestedAlias": "y",
              "outcome": "found",
              "returnedAlias": "y",
              "confirmed": null,
              "roleAlias": null,
              "joinedAt": null,
              "selectionIndex": null,
              "joinedOffsetSeconds": null
            },
            {
              "requestedAlias": "z",
              "outcome": "unknown",
              "returnedAlias": null,
              "confirmed": null,
              "roleAlias": null,
              "joinedAt": null,
              "selectionIndex": null,
              "joinedOffsetSeconds": null
            }
          ]
        },
        "invitations": {
          "state": "partial",
          "records": [
            {
              "requestedAlias": "a",
              "outcome": "found",
              "returnedAlias": "a",
              "status": "accepted",
              "roleAlias": "member",
              "createdAt": 50,
              "selectionIndex": 0,
              "createdOffsetSeconds": -950
            },
            {
              "requestedAlias": "c",
              "outcome": "confirmed_absent",
              "returnedAlias": null,
              "status": "unknown",
              "roleAlias": null,
              "createdAt": null,
              "selectionIndex": 2,
              "createdOffsetSeconds": null
            },
            {
              "requestedAlias": "d",
              "outcome": "found",
              "returnedAlias": "wrong-d",
              "status": "pending",
              "roleAlias": "editor",
              "createdAt": 1100,
              "selectionIndex": 3,
              "createdOffsetSeconds": 100
            },
            {
              "requestedAlias": "e",
              "outcome": "found",
              "returnedAlias": "e",
              "status": "unknown",
              "roleAlias": "admin",
              "createdAt": null,
              "selectionIndex": 4,
              "createdOffsetSeconds": null
            },
            {
              "requestedAlias": "y",
              "outcome": "found",
              "returnedAlias": "y",
              "status": "revoked",
              "roleAlias": "guest",
              "createdAt": 700,
              "selectionIndex": null,
              "createdOffsetSeconds": -300
            },
            {
              "requestedAlias": "z",
              "outcome": "confirmed_absent",
              "returnedAlias": null,
              "status": "unknown",
              "roleAlias": null,
              "createdAt": null,
              "selectionIndex": null,
              "createdOffsetSeconds": null
            }
          ]
        },
        "users": [
          {
            "userAlias": "a",
            "membershipIndex": 0,
            "membershipResolution": "identity_matched",
            "invitationIndex": 0,
            "invitationResolution": "identity_matched",
            "confirmation": "confirmed",
            "confirmationReason": "confirmed_member",
            "invitationObservation": "accepted"
          },
          {
            "userAlias": "b",
            "membershipIndex": 1,
            "membershipResolution": "identity_matched",
            "invitationIndex": null,
            "invitationResolution": "lookup_not_supplied",
            "confirmation": "not_confirmed",
            "confirmationReason": "unconfirmed_member",
            "invitationObservation": "unresolved"
          },
          {
            "userAlias": "c",
            "membershipIndex": 2,
            "membershipResolution": "confirmed_absent",
            "invitationIndex": 1,
            "invitationResolution": "confirmed_absent",
            "confirmation": "not_confirmed",
            "confirmationReason": "confirmed_membership_absence",
            "invitationObservation": "absent"
          },
          {
            "userAlias": "d",
            "membershipIndex": 3,
            "membershipResolution": "identity_mismatch",
            "invitationIndex": 2,
            "invitationResolution": "identity_mismatch",
            "confirmation": "unknown",
            "confirmationReason": "unresolved_membership",
            "invitationObservation": "unresolved"
          },
          {
            "userAlias": "e",
            "membershipIndex": null,
            "membershipResolution": "lookup_not_supplied",
            "invitationIndex": 3,
            "invitationResolution": "identity_matched",
            "confirmation": "unknown",
            "confirmationReason": "unresolved_membership",
            "invitationObservation": "unknown"
          },
          {
            "userAlias": "f",
            "membershipIndex": null,
            "membershipResolution": "lookup_not_supplied",
            "invitationIndex": null,
            "invitationResolution": "lookup_not_supplied",
            "confirmation": "unknown",
            "confirmationReason": "unresolved_membership",
            "invitationObservation": "unresolved"
          }
        ],
        "counts": {
          "selected": 6,
          "confirmed": 1,
          "notConfirmed": 2,
          "unknown": 3,
          "determinate": 3,
          "memberships": 6,
          "usedMemberships": 4,
          "unusedMemberships": 2,
          "invitations": 6,
          "usedInvitations": 4,
          "unusedInvitations": 2
        },
        "coverage": {
          "state": "partial",
          "confirmationFraction": 0.5
        },
        "unconfirmedMembershipSharePercent": 66.67
      }
    }
  },
  {
    "name": "supabase_network_address_membership_snapshot",
    "args": {
      "scopeAlias": "supplied_network",
      "capturedAt": 1000,
      "basis": "supplied_ipv4_network_membership",
      "family": "ipv4",
      "configuration": {
        "state": "partial",
        "reportedStatus": "not_applied"
      },
      "addresses": {
        "state": "partial",
        "records": [
          {
            "alias": "f",
            "address": "203.0.113.128"
          },
          {
            "alias": "e",
            "address": null
          },
          {
            "alias": "d",
            "address": "203.0.113.127"
          },
          {
            "alias": "c",
            "address": "198.51.100.10"
          },
          {
            "alias": "b",
            "address": "192.0.2.255"
          },
          {
            "alias": "a",
            "address": "192.0.2.0"
          }
        ]
      },
      "ranges": {
        "state": "complete",
        "records": [
          {
            "alias": "d",
            "cidr": "0.0.0.0/32"
          },
          {
            "alias": "c",
            "cidr": "203.0.113.5/25"
          },
          {
            "alias": "b",
            "cidr": "198.51.100.9/32"
          },
          {
            "alias": "a",
            "cidr": "192.0.2.17/24"
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 60,
        "confidence": 0.8333333333333334
      },
      "findings": {
        "scopeAlias": "supplied_network",
        "capturedAt": 1000,
        "basis": "supplied_ipv4_network_membership",
        "family": "ipv4",
        "configuration": {
          "state": "partial",
          "reportedStatus": "not_applied"
        },
        "addresses": {
          "state": "partial",
          "records": [
            {
              "alias": "a",
              "address": "192.0.2.0",
              "matchedRangeIndexes": [
                0
              ],
              "nonmatchingRangeIndexes": [
                1,
                2,
                3
              ],
              "unknownRangeIndexes": [],
              "comparison": "member",
              "reason": "observed_match"
            },
            {
              "alias": "b",
              "address": "192.0.2.255",
              "matchedRangeIndexes": [
                0
              ],
              "nonmatchingRangeIndexes": [
                1,
                2,
                3
              ],
              "unknownRangeIndexes": [],
              "comparison": "member",
              "reason": "observed_match"
            },
            {
              "alias": "c",
              "address": "198.51.100.10",
              "matchedRangeIndexes": [],
              "nonmatchingRangeIndexes": [
                0,
                1,
                2,
                3
              ],
              "unknownRangeIndexes": [],
              "comparison": "nonmember",
              "reason": "complete_no_match"
            },
            {
              "alias": "d",
              "address": "203.0.113.127",
              "matchedRangeIndexes": [
                2
              ],
              "nonmatchingRangeIndexes": [
                0,
                1,
                3
              ],
              "unknownRangeIndexes": [],
              "comparison": "member",
              "reason": "observed_match"
            },
            {
              "alias": "e",
              "address": null,
              "matchedRangeIndexes": [],
              "nonmatchingRangeIndexes": [],
              "unknownRangeIndexes": [
                0,
                1,
                2,
                3
              ],
              "comparison": "unknown",
              "reason": "address_unknown"
            },
            {
              "alias": "f",
              "address": "203.0.113.128",
              "matchedRangeIndexes": [],
              "nonmatchingRangeIndexes": [
                0,
                1,
                2,
                3
              ],
              "unknownRangeIndexes": [],
              "comparison": "nonmember",
              "reason": "complete_no_match"
            }
          ]
        },
        "ranges": {
          "state": "complete",
          "records": [
            {
              "alias": "a",
              "cidr": "192.0.2.17/24",
              "normalizedCidr": "192.0.2.0/24",
              "networkAddress": "192.0.2.0",
              "lastAddress": "192.0.2.255",
              "prefixLength": 24,
              "hostBitsPresent": true,
              "matchingAddressIndexes": [
                0,
                1
              ],
              "nonmatchingAddressIndexes": [
                2,
                3,
                5
              ],
              "unknownAddressIndexes": [
                4
              ]
            },
            {
              "alias": "b",
              "cidr": "198.51.100.9/32",
              "normalizedCidr": "198.51.100.9/32",
              "networkAddress": "198.51.100.9",
              "lastAddress": "198.51.100.9",
              "prefixLength": 32,
              "hostBitsPresent": false,
              "matchingAddressIndexes": [],
              "nonmatchingAddressIndexes": [
                0,
                1,
                2,
                3,
                5
              ],
              "unknownAddressIndexes": [
                4
              ]
            },
            {
              "alias": "c",
              "cidr": "203.0.113.5/25",
              "normalizedCidr": "203.0.113.0/25",
              "networkAddress": "203.0.113.0",
              "lastAddress": "203.0.113.127",
              "prefixLength": 25,
              "hostBitsPresent": true,
              "matchingAddressIndexes": [
                3
              ],
              "nonmatchingAddressIndexes": [
                0,
                1,
                2,
                5
              ],
              "unknownAddressIndexes": [
                4
              ]
            },
            {
              "alias": "d",
              "cidr": "0.0.0.0/32",
              "normalizedCidr": "0.0.0.0/32",
              "networkAddress": "0.0.0.0",
              "lastAddress": "0.0.0.0",
              "prefixLength": 32,
              "hostBitsPresent": false,
              "matchingAddressIndexes": [],
              "nonmatchingAddressIndexes": [
                0,
                1,
                2,
                3,
                5
              ],
              "unknownAddressIndexes": [
                4
              ]
            }
          ]
        },
        "summary": {
          "selectedAddresses": 6,
          "knownAddresses": 5,
          "unknownAddresses": 1,
          "selectedRanges": 4,
          "knownRanges": 4,
          "unknownRanges": 0,
          "comparableAddresses": 5,
          "members": 3,
          "nonmembers": 2,
          "unresolvedAddresses": 1,
          "matchedPairs": 3,
          "nonmatchingPairs": 17,
          "unknownPairs": 4
        },
        "membershipSharePercent": 60,
        "comparisonCoverage": 0.8333333333333334,
        "dataQuality": "partial"
      }
    }
  }
];

export const unscoredCases = [
  {
    "name": "cf_alert_notification_association_snapshot",
    "args": {
      "scopeAlias": "notification-review",
      "capturedAt": 1000,
      "basis": "supplied_alert_notification_associations",
      "policyAlias": "policy-main",
      "window": {
        "startAt": 100,
        "endAt": 900
      },
      "policy": {
        "state": "complete",
        "observation": {
          "outcome": "found",
          "returnedAlias": "wrong-policy",
          "enabled": false,
          "alertTypeAlias": "errors"
        }
      },
      "notifications": {
        "state": "partial",
        "records": [
          {
            "alias": "i",
            "policyRef": {
              "state": "known",
              "alias": "policy-main"
            },
            "alertTypeAlias": null,
            "sentAt": null
          },
          {
            "alias": "c",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": "latency",
            "sentAt": null
          },
          {
            "alias": "g",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": null,
            "sentAt": 500
          },
          {
            "alias": "a",
            "policyRef": {
              "state": "known",
              "alias": "policy-main"
            },
            "alertTypeAlias": "latency",
            "sentAt": null
          },
          {
            "alias": "j",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": "errors",
            "sentAt": 200
          },
          {
            "alias": "d",
            "policyRef": {
              "state": "known",
              "alias": "policy-main"
            },
            "alertTypeAlias": "errors",
            "sentAt": null
          },
          {
            "alias": "h",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": "errors",
            "sentAt": null
          },
          {
            "alias": "b",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": "errors",
            "sentAt": 900
          },
          {
            "alias": "f",
            "policyRef": {
              "state": "known",
              "alias": "policy-main"
            },
            "alertTypeAlias": "latency",
            "sentAt": null
          },
          {
            "alias": "e",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": "latency",
            "sentAt": 500
          }
        ]
      },
      "logpush": {
        "state": "partial",
        "records": [
          {
            "alias": "z",
            "enabled": true,
            "errorPresent": true,
            "lastCompleteAt": 1000
          },
          {
            "alias": "b",
            "enabled": false,
            "errorPresent": true,
            "lastCompleteAt": 100
          },
          {
            "alias": "a",
            "enabled": true,
            "errorPresent": false,
            "lastCompleteAt": 1200
          },
          {
            "alias": "c",
            "enabled": null,
            "errorPresent": null,
            "lastCompleteAt": null
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "notification-review",
      "capturedAt": 1000,
      "basis": "supplied_alert_notification_associations",
      "policyAlias": "policy-main",
      "window": {
        "startAt": 100,
        "endAt": 900
      },
      "policy": {
        "state": "complete",
        "observation": {
          "outcome": "found",
          "returnedAlias": "wrong-policy",
          "enabled": false,
          "alertTypeAlias": "errors"
        }
      },
      "notifications": {
        "state": "partial",
        "records": [
          {
            "alias": "a",
            "policyRef": {
              "state": "known",
              "alias": "policy-main"
            },
            "alertTypeAlias": "latency",
            "sentAt": null,
            "membership": "focal_policy",
            "windowPosition": "unknown",
            "typeComparison": "unknown",
            "association": "unknown",
            "reason": "unknown_sent_at",
            "sentOffsetSeconds": null
          },
          {
            "alias": "b",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": "errors",
            "sentAt": 900,
            "membership": "unknown",
            "windowPosition": "in_window",
            "typeComparison": "unknown",
            "association": "unknown",
            "reason": "unknown_policy_reference",
            "sentOffsetSeconds": -100
          },
          {
            "alias": "c",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": "latency",
            "sentAt": null,
            "membership": "unknown",
            "windowPosition": "unknown",
            "typeComparison": "unknown",
            "association": "unknown",
            "reason": "unknown_policy_and_time",
            "sentOffsetSeconds": null
          },
          {
            "alias": "d",
            "policyRef": {
              "state": "known",
              "alias": "policy-main"
            },
            "alertTypeAlias": "errors",
            "sentAt": null,
            "membership": "focal_policy",
            "windowPosition": "unknown",
            "typeComparison": "unknown",
            "association": "unknown",
            "reason": "unknown_sent_at",
            "sentOffsetSeconds": null
          },
          {
            "alias": "e",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": "latency",
            "sentAt": 500,
            "membership": "unknown",
            "windowPosition": "in_window",
            "typeComparison": "unknown",
            "association": "unknown",
            "reason": "unknown_policy_reference",
            "sentOffsetSeconds": -500
          },
          {
            "alias": "f",
            "policyRef": {
              "state": "known",
              "alias": "policy-main"
            },
            "alertTypeAlias": "latency",
            "sentAt": null,
            "membership": "focal_policy",
            "windowPosition": "unknown",
            "typeComparison": "unknown",
            "association": "unknown",
            "reason": "unknown_sent_at",
            "sentOffsetSeconds": null
          },
          {
            "alias": "g",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": null,
            "sentAt": 500,
            "membership": "unknown",
            "windowPosition": "in_window",
            "typeComparison": "unknown",
            "association": "unknown",
            "reason": "unknown_policy_reference",
            "sentOffsetSeconds": -500
          },
          {
            "alias": "h",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": "errors",
            "sentAt": null,
            "membership": "unknown",
            "windowPosition": "unknown",
            "typeComparison": "unknown",
            "association": "unknown",
            "reason": "unknown_policy_and_time",
            "sentOffsetSeconds": null
          },
          {
            "alias": "i",
            "policyRef": {
              "state": "known",
              "alias": "policy-main"
            },
            "alertTypeAlias": null,
            "sentAt": null,
            "membership": "focal_policy",
            "windowPosition": "unknown",
            "typeComparison": "unknown",
            "association": "unknown",
            "reason": "unknown_sent_at",
            "sentOffsetSeconds": null
          },
          {
            "alias": "j",
            "policyRef": {
              "state": "unknown"
            },
            "alertTypeAlias": "errors",
            "sentAt": 200,
            "membership": "unknown",
            "windowPosition": "in_window",
            "typeComparison": "unknown",
            "association": "unknown",
            "reason": "unknown_policy_reference",
            "sentOffsetSeconds": -800
          }
        ]
      },
      "logpush": {
        "state": "partial",
        "records": [
          {
            "alias": "a",
            "enabled": true,
            "errorPresent": false,
            "lastCompleteAt": 1200,
            "lastCompleteOffsetSeconds": 200
          },
          {
            "alias": "b",
            "enabled": false,
            "errorPresent": true,
            "lastCompleteAt": 100,
            "lastCompleteOffsetSeconds": -900
          },
          {
            "alias": "c",
            "enabled": null,
            "errorPresent": null,
            "lastCompleteAt": null,
            "lastCompleteOffsetSeconds": null
          },
          {
            "alias": "z",
            "enabled": true,
            "errorPresent": true,
            "lastCompleteAt": 1000,
            "lastCompleteOffsetSeconds": 0
          }
        ]
      },
      "policyEvidence": {
        "identity": "identity_mismatch",
        "enabled": null,
        "alertTypeAlias": null,
        "notificationIndexes": [
          0,
          3,
          5,
          8
        ]
      },
      "presence": {
        "state": "unknown",
        "reason": "incomplete_selection_and_unresolved_candidates",
        "matchedIndexes": [],
        "unresolvedIndexes": [
          0,
          1,
          2,
          3,
          4,
          5,
          6,
          7,
          8,
          9
        ]
      },
      "counts": {
        "notifications": 10,
        "matches": 0,
        "nonmatches": 0,
        "unknown": 10,
        "determinate": 0,
        "logpushJobs": 4,
        "logpushEnabled": 2,
        "logpushDisabled": 1,
        "logpushEnabledUnknown": 1,
        "logpushErrorReported": 2,
        "logpushNoErrorReported": 1,
        "logpushErrorUnknown": 1
      },
      "coverage": {
        "state": "partial",
        "determinateNotificationFraction": 0
      },
      "associationSharePercent": null
    }
  },
  {
    "name": "vercel_sso_access_evidence_snapshot",
    "args": {
      "scopeAlias": "access-review",
      "capturedAt": 1000,
      "basis": "supplied_sso_access_evidence",
      "selections": {
        "state": "partial",
        "userAliases": [
          "f",
          "c",
          "a",
          "e",
          "d",
          "b"
        ]
      },
      "team": {
        "requestedAlias": "team-main",
        "outcome": "found",
        "returnedAlias": "team-main",
        "samlEnforced": true,
        "connectionStatus": "unknown"
      },
      "memberships": {
        "state": "complete",
        "records": [
          {
            "requestedAlias": "y",
            "outcome": "found",
            "returnedAlias": "y",
            "confirmed": null,
            "roleAlias": null,
            "joinedAt": null
          },
          {
            "requestedAlias": "c",
            "outcome": "unknown",
            "returnedAlias": null,
            "confirmed": null,
            "roleAlias": null,
            "joinedAt": null
          },
          {
            "requestedAlias": "a",
            "outcome": "found",
            "returnedAlias": "a",
            "confirmed": null,
            "roleAlias": "admin",
            "joinedAt": 100
          },
          {
            "requestedAlias": "z",
            "outcome": "unknown",
            "returnedAlias": null,
            "confirmed": null,
            "roleAlias": null,
            "joinedAt": null
          },
          {
            "requestedAlias": "d",
            "outcome": "found",
            "returnedAlias": "wrong-d",
            "confirmed": true,
            "roleAlias": "editor",
            "joinedAt": 500
          },
          {
            "requestedAlias": "b",
            "outcome": "unknown",
            "returnedAlias": null,
            "confirmed": null,
            "roleAlias": null,
            "joinedAt": null
          }
        ]
      },
      "invitations": {
        "state": "partial",
        "records": [
          {
            "requestedAlias": "e",
            "outcome": "found",
            "returnedAlias": "e",
            "status": "unknown",
            "roleAlias": "admin",
            "createdAt": null
          },
          {
            "requestedAlias": "z",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "status": "unknown",
            "roleAlias": null,
            "createdAt": null
          },
          {
            "requestedAlias": "d",
            "outcome": "found",
            "returnedAlias": "wrong-d",
            "status": "pending",
            "roleAlias": "editor",
            "createdAt": 1100
          },
          {
            "requestedAlias": "a",
            "outcome": "found",
            "returnedAlias": "a",
            "status": "accepted",
            "roleAlias": "member",
            "createdAt": 50
          },
          {
            "requestedAlias": "y",
            "outcome": "found",
            "returnedAlias": "y",
            "status": "revoked",
            "roleAlias": "guest",
            "createdAt": 700
          },
          {
            "requestedAlias": "c",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "status": "unknown",
            "roleAlias": null,
            "createdAt": null
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "access-review",
      "capturedAt": 1000,
      "basis": "supplied_sso_access_evidence",
      "selections": {
        "state": "partial",
        "userAliases": [
          "a",
          "b",
          "c",
          "d",
          "e",
          "f"
        ]
      },
      "team": {
        "requestedAlias": "team-main",
        "outcome": "found",
        "returnedAlias": "team-main",
        "samlEnforced": true,
        "connectionStatus": "unknown",
        "identityResolution": "identity_matched",
        "configurationState": "enforced_connection_unknown"
      },
      "memberships": {
        "state": "complete",
        "records": [
          {
            "requestedAlias": "a",
            "outcome": "found",
            "returnedAlias": "a",
            "confirmed": null,
            "roleAlias": "admin",
            "joinedAt": 100,
            "selectionIndex": 0,
            "joinedOffsetSeconds": -900
          },
          {
            "requestedAlias": "b",
            "outcome": "unknown",
            "returnedAlias": null,
            "confirmed": null,
            "roleAlias": null,
            "joinedAt": null,
            "selectionIndex": 1,
            "joinedOffsetSeconds": null
          },
          {
            "requestedAlias": "c",
            "outcome": "unknown",
            "returnedAlias": null,
            "confirmed": null,
            "roleAlias": null,
            "joinedAt": null,
            "selectionIndex": 2,
            "joinedOffsetSeconds": null
          },
          {
            "requestedAlias": "d",
            "outcome": "found",
            "returnedAlias": "wrong-d",
            "confirmed": true,
            "roleAlias": "editor",
            "joinedAt": 500,
            "selectionIndex": 3,
            "joinedOffsetSeconds": -500
          },
          {
            "requestedAlias": "y",
            "outcome": "found",
            "returnedAlias": "y",
            "confirmed": null,
            "roleAlias": null,
            "joinedAt": null,
            "selectionIndex": null,
            "joinedOffsetSeconds": null
          },
          {
            "requestedAlias": "z",
            "outcome": "unknown",
            "returnedAlias": null,
            "confirmed": null,
            "roleAlias": null,
            "joinedAt": null,
            "selectionIndex": null,
            "joinedOffsetSeconds": null
          }
        ]
      },
      "invitations": {
        "state": "partial",
        "records": [
          {
            "requestedAlias": "a",
            "outcome": "found",
            "returnedAlias": "a",
            "status": "accepted",
            "roleAlias": "member",
            "createdAt": 50,
            "selectionIndex": 0,
            "createdOffsetSeconds": -950
          },
          {
            "requestedAlias": "c",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "status": "unknown",
            "roleAlias": null,
            "createdAt": null,
            "selectionIndex": 2,
            "createdOffsetSeconds": null
          },
          {
            "requestedAlias": "d",
            "outcome": "found",
            "returnedAlias": "wrong-d",
            "status": "pending",
            "roleAlias": "editor",
            "createdAt": 1100,
            "selectionIndex": 3,
            "createdOffsetSeconds": 100
          },
          {
            "requestedAlias": "e",
            "outcome": "found",
            "returnedAlias": "e",
            "status": "unknown",
            "roleAlias": "admin",
            "createdAt": null,
            "selectionIndex": 4,
            "createdOffsetSeconds": null
          },
          {
            "requestedAlias": "y",
            "outcome": "found",
            "returnedAlias": "y",
            "status": "revoked",
            "roleAlias": "guest",
            "createdAt": 700,
            "selectionIndex": null,
            "createdOffsetSeconds": -300
          },
          {
            "requestedAlias": "z",
            "outcome": "confirmed_absent",
            "returnedAlias": null,
            "status": "unknown",
            "roleAlias": null,
            "createdAt": null,
            "selectionIndex": null,
            "createdOffsetSeconds": null
          }
        ]
      },
      "users": [
        {
          "userAlias": "a",
          "membershipIndex": 0,
          "membershipResolution": "identity_matched",
          "invitationIndex": 0,
          "invitationResolution": "identity_matched",
          "confirmation": "unknown",
          "confirmationReason": "unknown_confirmation",
          "invitationObservation": "accepted"
        },
        {
          "userAlias": "b",
          "membershipIndex": 1,
          "membershipResolution": "lookup_unknown",
          "invitationIndex": null,
          "invitationResolution": "lookup_not_supplied",
          "confirmation": "unknown",
          "confirmationReason": "unresolved_membership",
          "invitationObservation": "unresolved"
        },
        {
          "userAlias": "c",
          "membershipIndex": 2,
          "membershipResolution": "lookup_unknown",
          "invitationIndex": 1,
          "invitationResolution": "confirmed_absent",
          "confirmation": "unknown",
          "confirmationReason": "unresolved_membership",
          "invitationObservation": "absent"
        },
        {
          "userAlias": "d",
          "membershipIndex": 3,
          "membershipResolution": "identity_mismatch",
          "invitationIndex": 2,
          "invitationResolution": "identity_mismatch",
          "confirmation": "unknown",
          "confirmationReason": "unresolved_membership",
          "invitationObservation": "unresolved"
        },
        {
          "userAlias": "e",
          "membershipIndex": null,
          "membershipResolution": "lookup_not_supplied",
          "invitationIndex": 3,
          "invitationResolution": "identity_matched",
          "confirmation": "unknown",
          "confirmationReason": "unresolved_membership",
          "invitationObservation": "unknown"
        },
        {
          "userAlias": "f",
          "membershipIndex": null,
          "membershipResolution": "lookup_not_supplied",
          "invitationIndex": null,
          "invitationResolution": "lookup_not_supplied",
          "confirmation": "unknown",
          "confirmationReason": "unresolved_membership",
          "invitationObservation": "unresolved"
        }
      ],
      "counts": {
        "selected": 6,
        "confirmed": 0,
        "notConfirmed": 0,
        "unknown": 6,
        "determinate": 0,
        "memberships": 6,
        "usedMemberships": 4,
        "unusedMemberships": 2,
        "invitations": 6,
        "usedInvitations": 4,
        "unusedInvitations": 2
      },
      "coverage": {
        "state": "partial",
        "confirmationFraction": 0
      },
      "unconfirmedMembershipSharePercent": null
    }
  },
  {
    "name": "supabase_network_address_membership_snapshot",
    "args": {
      "scopeAlias": "supplied_network",
      "capturedAt": 1000,
      "basis": "supplied_ipv4_network_membership",
      "family": "ipv4",
      "configuration": {
        "state": "partial",
        "reportedStatus": "not_applied"
      },
      "addresses": {
        "state": "partial",
        "records": [
          {
            "alias": "f",
            "address": "203.0.113.128"
          },
          {
            "alias": "e",
            "address": null
          },
          {
            "alias": "d",
            "address": null
          },
          {
            "alias": "c",
            "address": "198.51.100.10"
          },
          {
            "alias": "b",
            "address": null
          },
          {
            "alias": "a",
            "address": null
          }
        ]
      },
      "ranges": {
        "state": "partial",
        "records": [
          {
            "alias": "d",
            "cidr": "0.0.0.0/32"
          },
          {
            "alias": "c",
            "cidr": "203.0.113.5/25"
          },
          {
            "alias": "b",
            "cidr": "198.51.100.9/32"
          },
          {
            "alias": "a",
            "cidr": "192.0.2.17/24"
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "supplied_network",
      "capturedAt": 1000,
      "basis": "supplied_ipv4_network_membership",
      "family": "ipv4",
      "configuration": {
        "state": "partial",
        "reportedStatus": "not_applied"
      },
      "addresses": {
        "state": "partial",
        "records": [
          {
            "alias": "a",
            "address": null,
            "matchedRangeIndexes": [],
            "nonmatchingRangeIndexes": [],
            "unknownRangeIndexes": [
              0,
              1,
              2,
              3
            ],
            "comparison": "unknown",
            "reason": "address_unknown"
          },
          {
            "alias": "b",
            "address": null,
            "matchedRangeIndexes": [],
            "nonmatchingRangeIndexes": [],
            "unknownRangeIndexes": [
              0,
              1,
              2,
              3
            ],
            "comparison": "unknown",
            "reason": "address_unknown"
          },
          {
            "alias": "c",
            "address": "198.51.100.10",
            "matchedRangeIndexes": [],
            "nonmatchingRangeIndexes": [
              0,
              1,
              2,
              3
            ],
            "unknownRangeIndexes": [],
            "comparison": "unknown",
            "reason": "ranges_incomplete"
          },
          {
            "alias": "d",
            "address": null,
            "matchedRangeIndexes": [],
            "nonmatchingRangeIndexes": [],
            "unknownRangeIndexes": [
              0,
              1,
              2,
              3
            ],
            "comparison": "unknown",
            "reason": "address_unknown"
          },
          {
            "alias": "e",
            "address": null,
            "matchedRangeIndexes": [],
            "nonmatchingRangeIndexes": [],
            "unknownRangeIndexes": [
              0,
              1,
              2,
              3
            ],
            "comparison": "unknown",
            "reason": "address_unknown"
          },
          {
            "alias": "f",
            "address": "203.0.113.128",
            "matchedRangeIndexes": [],
            "nonmatchingRangeIndexes": [
              0,
              1,
              2,
              3
            ],
            "unknownRangeIndexes": [],
            "comparison": "unknown",
            "reason": "ranges_incomplete"
          }
        ]
      },
      "ranges": {
        "state": "partial",
        "records": [
          {
            "alias": "a",
            "cidr": "192.0.2.17/24",
            "normalizedCidr": "192.0.2.0/24",
            "networkAddress": "192.0.2.0",
            "lastAddress": "192.0.2.255",
            "prefixLength": 24,
            "hostBitsPresent": true,
            "matchingAddressIndexes": [],
            "nonmatchingAddressIndexes": [
              2,
              5
            ],
            "unknownAddressIndexes": [
              0,
              1,
              3,
              4
            ]
          },
          {
            "alias": "b",
            "cidr": "198.51.100.9/32",
            "normalizedCidr": "198.51.100.9/32",
            "networkAddress": "198.51.100.9",
            "lastAddress": "198.51.100.9",
            "prefixLength": 32,
            "hostBitsPresent": false,
            "matchingAddressIndexes": [],
            "nonmatchingAddressIndexes": [
              2,
              5
            ],
            "unknownAddressIndexes": [
              0,
              1,
              3,
              4
            ]
          },
          {
            "alias": "c",
            "cidr": "203.0.113.5/25",
            "normalizedCidr": "203.0.113.0/25",
            "networkAddress": "203.0.113.0",
            "lastAddress": "203.0.113.127",
            "prefixLength": 25,
            "hostBitsPresent": true,
            "matchingAddressIndexes": [],
            "nonmatchingAddressIndexes": [
              2,
              5
            ],
            "unknownAddressIndexes": [
              0,
              1,
              3,
              4
            ]
          },
          {
            "alias": "d",
            "cidr": "0.0.0.0/32",
            "normalizedCidr": "0.0.0.0/32",
            "networkAddress": "0.0.0.0",
            "lastAddress": "0.0.0.0",
            "prefixLength": 32,
            "hostBitsPresent": false,
            "matchingAddressIndexes": [],
            "nonmatchingAddressIndexes": [
              2,
              5
            ],
            "unknownAddressIndexes": [
              0,
              1,
              3,
              4
            ]
          }
        ]
      },
      "summary": {
        "selectedAddresses": 6,
        "knownAddresses": 2,
        "unknownAddresses": 4,
        "selectedRanges": 4,
        "knownRanges": 4,
        "unknownRanges": 0,
        "comparableAddresses": 0,
        "members": 0,
        "nonmembers": 0,
        "unresolvedAddresses": 6,
        "matchedPairs": 0,
        "nonmatchingPairs": 8,
        "unknownPairs": 16
      },
      "membershipSharePercent": null,
      "comparisonCoverage": 0,
      "dataQuality": "partial"
    }
  }
];

export const legacyNames = [
  "cf_sre_alert_investigation",
  "vercel_sso_lockout_diagnosis",
  "supabase_network_threat_view"
];
