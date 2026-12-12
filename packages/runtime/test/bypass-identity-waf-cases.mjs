// Independently calculated from frozen batch45 contracts before analyzer review.
// Literal expected findings: no analyzer import or output capture.
export const scoredCases = [
  {
    "name": "vercel_firewall_exception_reference_snapshot",
    "args": {
      "scopeAlias": "review",
      "teamAlias": "team",
      "projectAlias": "project",
      "capturedAt": 1000,
      "basis": "supplied_literal_address_references",
      "bypasses": {
        "state": "complete",
        "teamAlias": "team",
        "projectAlias": "project",
        "records": [
          {
            "alias": "c",
            "targetAlias": "gamma",
            "action": "allow",
            "noteAlias": "note_c",
            "createdAt": 1100
          },
          {
            "alias": "a",
            "targetAlias": "alpha",
            "action": "allow",
            "noteAlias": "note_a",
            "createdAt": 900
          },
          {
            "alias": "d",
            "targetAlias": null,
            "action": "unknown",
            "noteAlias": null,
            "createdAt": null
          },
          {
            "alias": "b",
            "targetAlias": "beta",
            "action": "log",
            "noteAlias": "note_b",
            "createdAt": 1000
          }
        ]
      },
      "rules": {
        "state": "complete",
        "teamAlias": "team",
        "projectAlias": "project",
        "records": [
          {
            "alias": "r_d",
            "nameAlias": "rule_d",
            "active": null,
            "action": "block",
            "updatedAt": 950,
            "conditions": {
              "state": "complete",
              "records": []
            }
          },
          {
            "alias": "r_b",
            "nameAlias": null,
            "active": false,
            "action": "unknown",
            "updatedAt": 1100,
            "conditions": {
              "state": "partial",
              "records": [
                {
                  "alias": "c_a",
                  "kind": "address",
                  "targetAlias": "beta",
                  "operator": "in",
                  "negated": false
                }
              ]
            }
          },
          {
            "alias": "r_a",
            "nameAlias": "rule_a",
            "active": true,
            "action": "block",
            "updatedAt": 900,
            "conditions": {
              "state": "complete",
              "records": [
                {
                  "alias": "c_b",
                  "kind": "other",
                  "targetAlias": "beta",
                  "operator": "unknown",
                  "negated": null
                },
                {
                  "alias": "c_a",
                  "kind": "address",
                  "targetAlias": "alpha",
                  "operator": "neq",
                  "negated": true
                }
              ]
            }
          },
          {
            "alias": "r_c",
            "nameAlias": "rule_c",
            "active": true,
            "action": "allow",
            "updatedAt": null,
            "conditions": {
              "state": "unavailable",
              "records": []
            }
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 33.33,
        "confidence": 0.75
      },
      "findings": {
        "scopeAlias": "review",
        "teamAlias": "team",
        "projectAlias": "project",
        "capturedAt": 1000,
        "basis": "supplied_literal_address_references",
        "bypasses": {
          "state": "complete",
          "teamAlias": "team",
          "projectAlias": "project",
          "scopeIdentity": "matched",
          "records": [
            {
              "alias": "a",
              "targetAlias": "alpha",
              "action": "allow",
              "noteAlias": "note_a",
              "createdAt": 900,
              "createdOffsetSeconds": -100,
              "referencingRuleIndexes": [
                0
              ],
              "unknownRuleIndexes": [],
              "reference": "referenced",
              "reason": "known_reference"
            },
            {
              "alias": "b",
              "targetAlias": "beta",
              "action": "log",
              "noteAlias": "note_b",
              "createdAt": 1000,
              "createdOffsetSeconds": 0,
              "referencingRuleIndexes": [],
              "unknownRuleIndexes": [],
              "reference": "not_referenced",
              "reason": "complete_no_reference"
            },
            {
              "alias": "c",
              "targetAlias": "gamma",
              "action": "allow",
              "noteAlias": "note_c",
              "createdAt": 1100,
              "createdOffsetSeconds": 100,
              "referencingRuleIndexes": [],
              "unknownRuleIndexes": [],
              "reference": "not_referenced",
              "reason": "complete_no_reference"
            },
            {
              "alias": "d",
              "targetAlias": null,
              "action": "unknown",
              "noteAlias": null,
              "createdAt": null,
              "createdOffsetSeconds": null,
              "referencingRuleIndexes": [],
              "unknownRuleIndexes": [
                0
              ],
              "reference": "unknown",
              "reason": "unresolved_rule_pairs"
            }
          ]
        },
        "rules": {
          "state": "complete",
          "teamAlias": "team",
          "projectAlias": "project",
          "scopeIdentity": "matched",
          "records": [
            {
              "alias": "r_a",
              "nameAlias": "rule_a",
              "active": true,
              "action": "block",
              "updatedAt": 900,
              "conditions": {
                "state": "complete",
                "records": [
                  {
                    "alias": "c_a",
                    "kind": "address",
                    "targetAlias": "alpha",
                    "operator": "neq",
                    "negated": true,
                    "equalBypassIndexes": [
                      0
                    ],
                    "unknownBypassIndexes": [
                      3
                    ]
                  },
                  {
                    "alias": "c_b",
                    "kind": "other",
                    "targetAlias": "beta",
                    "operator": "unknown",
                    "negated": null,
                    "equalBypassIndexes": [],
                    "unknownBypassIndexes": []
                  }
                ]
              },
              "updatedOffsetSeconds": -100,
              "activity": "active_blocking",
              "referencingBypassIndexes": [
                0
              ],
              "unknownBypassIndexes": [
                3
              ]
            },
            {
              "alias": "r_b",
              "nameAlias": null,
              "active": false,
              "action": "unknown",
              "updatedAt": 1100,
              "conditions": {
                "state": "partial",
                "records": [
                  {
                    "alias": "c_a",
                    "kind": "address",
                    "targetAlias": "beta",
                    "operator": "in",
                    "negated": false,
                    "equalBypassIndexes": [
                      1
                    ],
                    "unknownBypassIndexes": [
                      3
                    ]
                  }
                ]
              },
              "updatedOffsetSeconds": 100,
              "activity": "not_active_blocking",
              "referencingBypassIndexes": [],
              "unknownBypassIndexes": []
            },
            {
              "alias": "r_c",
              "nameAlias": "rule_c",
              "active": true,
              "action": "allow",
              "updatedAt": null,
              "conditions": {
                "state": "unavailable",
                "records": []
              },
              "updatedOffsetSeconds": null,
              "activity": "not_active_blocking",
              "referencingBypassIndexes": [],
              "unknownBypassIndexes": []
            },
            {
              "alias": "r_d",
              "nameAlias": "rule_d",
              "active": null,
              "action": "block",
              "updatedAt": 950,
              "conditions": {
                "state": "complete",
                "records": []
              },
              "updatedOffsetSeconds": -50,
              "activity": "unknown",
              "referencingBypassIndexes": [],
              "unknownBypassIndexes": []
            }
          ]
        },
        "summary": {
          "bypasses": 4,
          "referencedBypasses": 1,
          "unreferencedBypasses": 2,
          "unresolvedBypasses": 1,
          "rules": 4,
          "activeBlockingRules": 1,
          "inactiveOrNonblockingRules": 2,
          "unknownRuleActivity": 1,
          "conditions": 3,
          "equalConditionPairs": 2,
          "unknownConditionPairs": 2
        },
        "referenceSharePercent": 33.33,
        "comparisonCoverage": 0.75,
        "dataQuality": "partial"
      }
    }
  },
  {
    "name": "cf_identity_provider_application_snapshot",
    "args": {
      "scopeAlias": "review",
      "accountAlias": "acct",
      "capturedAt": 1000,
      "basis": "supplied_identity_provider_application_references",
      "applications": {
        "state": "complete",
        "accountAlias": "acct",
        "records": [
          {
            "alias": "app_c",
            "providerReferences": {
              "state": "unavailable",
              "aliases": []
            }
          },
          {
            "alias": "app_b",
            "providerReferences": {
              "state": "partial",
              "aliases": [
                "provider_d",
                "provider_a"
              ]
            }
          },
          {
            "alias": "app_d",
            "providerReferences": {
              "state": "complete",
              "aliases": []
            }
          },
          {
            "alias": "app_a",
            "providerReferences": {
              "state": "complete",
              "aliases": [
                "provider_c",
                "provider_b",
                "provider_a"
              ]
            }
          }
        ]
      },
      "identityProviders": {
        "state": "complete",
        "lookups": [
          {
            "requestedAccountAlias": "other_acct",
            "requestedProviderAlias": "provider_a",
            "outcome": "found",
            "returnedAccountAlias": "other_acct",
            "returnedProviderAlias": "provider_a",
            "typeAlias": "github",
            "scimConfiguration": "present",
            "scimEnabled": true,
            "remoteIdpInitiated": false
          },
          {
            "requestedAccountAlias": "acct",
            "requestedProviderAlias": "provider_c",
            "outcome": "found",
            "returnedAccountAlias": "different_acct",
            "returnedProviderAlias": null,
            "typeAlias": "saml",
            "scimConfiguration": "present",
            "scimEnabled": true,
            "remoteIdpInitiated": null
          },
          {
            "requestedAccountAlias": "acct",
            "requestedProviderAlias": "provider_b",
            "outcome": "confirmed_absent",
            "returnedAccountAlias": null,
            "returnedProviderAlias": null,
            "typeAlias": null,
            "scimConfiguration": "unknown",
            "scimEnabled": null,
            "remoteIdpInitiated": null
          },
          {
            "requestedAccountAlias": "acct",
            "requestedProviderAlias": "provider_e",
            "outcome": "found",
            "returnedAccountAlias": "acct",
            "returnedProviderAlias": "provider_e",
            "typeAlias": null,
            "scimConfiguration": "confirmed_absent",
            "scimEnabled": null,
            "remoteIdpInitiated": null
          },
          {
            "requestedAccountAlias": "acct",
            "requestedProviderAlias": "provider_a",
            "outcome": "found",
            "returnedAccountAlias": "acct",
            "returnedProviderAlias": "provider_a",
            "typeAlias": "okta",
            "scimConfiguration": "present",
            "scimEnabled": false,
            "remoteIdpInitiated": true
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 66.67,
        "confidence": 0.6
      },
      "findings": {
        "scopeAlias": "review",
        "accountAlias": "acct",
        "capturedAt": 1000,
        "basis": "supplied_identity_provider_application_references",
        "applications": {
          "state": "complete",
          "accountAlias": "acct",
          "scopeIdentity": "matched",
          "records": [
            {
              "alias": "app_a",
              "providerReferences": {
                "state": "complete",
                "aliases": [
                  "provider_a",
                  "provider_b",
                  "provider_c"
                ]
              },
              "referenceResults": [
                {
                  "providerAlias": "provider_a",
                  "lookupIndex": 0,
                  "resolution": "present",
                  "reason": "identity_matched"
                },
                {
                  "providerAlias": "provider_b",
                  "lookupIndex": 1,
                  "resolution": "confirmed_absent",
                  "reason": "lookup_confirmed_absent"
                },
                {
                  "providerAlias": "provider_c",
                  "lookupIndex": 2,
                  "resolution": "unknown",
                  "reason": "returned_account_mismatch"
                }
              ],
              "presentReferences": 1,
              "absentReferences": 1,
              "unresolvedReferences": 1
            },
            {
              "alias": "app_b",
              "providerReferences": {
                "state": "partial",
                "aliases": [
                  "provider_a",
                  "provider_d"
                ]
              },
              "referenceResults": [
                {
                  "providerAlias": "provider_a",
                  "lookupIndex": 0,
                  "resolution": "present",
                  "reason": "identity_matched"
                },
                {
                  "providerAlias": "provider_d",
                  "lookupIndex": null,
                  "resolution": "unknown",
                  "reason": "lookup_not_supplied"
                }
              ],
              "presentReferences": 1,
              "absentReferences": 0,
              "unresolvedReferences": 1
            },
            {
              "alias": "app_c",
              "providerReferences": {
                "state": "unavailable",
                "aliases": []
              },
              "referenceResults": [],
              "presentReferences": 0,
              "absentReferences": 0,
              "unresolvedReferences": 0
            },
            {
              "alias": "app_d",
              "providerReferences": {
                "state": "complete",
                "aliases": []
              },
              "referenceResults": [],
              "presentReferences": 0,
              "absentReferences": 0,
              "unresolvedReferences": 0
            }
          ]
        },
        "identityProviders": {
          "state": "complete",
          "lookups": [
            {
              "requestedAccountAlias": "acct",
              "requestedProviderAlias": "provider_a",
              "outcome": "found",
              "returnedAccountAlias": "acct",
              "returnedProviderAlias": "provider_a",
              "typeAlias": "okta",
              "scimConfiguration": "present",
              "scimEnabled": false,
              "remoteIdpInitiated": true,
              "returnedAccountIdentity": "matched",
              "returnedProviderIdentity": "matched",
              "referencedBy": [
                {
                  "applicationIndex": 0,
                  "referenceIndex": 0
                },
                {
                  "applicationIndex": 1,
                  "referenceIndex": 0
                }
              ]
            },
            {
              "requestedAccountAlias": "acct",
              "requestedProviderAlias": "provider_b",
              "outcome": "confirmed_absent",
              "returnedAccountAlias": null,
              "returnedProviderAlias": null,
              "typeAlias": null,
              "scimConfiguration": "unknown",
              "scimEnabled": null,
              "remoteIdpInitiated": null,
              "returnedAccountIdentity": "not_returned",
              "returnedProviderIdentity": "not_returned",
              "referencedBy": [
                {
                  "applicationIndex": 0,
                  "referenceIndex": 1
                }
              ]
            },
            {
              "requestedAccountAlias": "acct",
              "requestedProviderAlias": "provider_c",
              "outcome": "found",
              "returnedAccountAlias": "different_acct",
              "returnedProviderAlias": null,
              "typeAlias": "saml",
              "scimConfiguration": "present",
              "scimEnabled": true,
              "remoteIdpInitiated": null,
              "returnedAccountIdentity": "mismatch",
              "returnedProviderIdentity": "unknown",
              "referencedBy": [
                {
                  "applicationIndex": 0,
                  "referenceIndex": 2
                }
              ]
            },
            {
              "requestedAccountAlias": "acct",
              "requestedProviderAlias": "provider_e",
              "outcome": "found",
              "returnedAccountAlias": "acct",
              "returnedProviderAlias": "provider_e",
              "typeAlias": null,
              "scimConfiguration": "confirmed_absent",
              "scimEnabled": null,
              "remoteIdpInitiated": null,
              "returnedAccountIdentity": "matched",
              "returnedProviderIdentity": "matched",
              "referencedBy": []
            },
            {
              "requestedAccountAlias": "other_acct",
              "requestedProviderAlias": "provider_a",
              "outcome": "found",
              "returnedAccountAlias": "other_acct",
              "returnedProviderAlias": "provider_a",
              "typeAlias": "github",
              "scimConfiguration": "present",
              "scimEnabled": true,
              "remoteIdpInitiated": false,
              "returnedAccountIdentity": "matched",
              "returnedProviderIdentity": "matched",
              "referencedBy": []
            }
          ]
        },
        "unusedLookupIndexes": [
          3,
          4
        ],
        "summary": {
          "applications": 4,
          "suppliedReferences": 5,
          "presentReferences": 2,
          "absentReferences": 1,
          "unresolvedReferences": 2,
          "providerLookups": 5,
          "usedProviderLookups": 3,
          "unusedProviderLookups": 2,
          "foundLookups": 4,
          "confirmedAbsentLookups": 1,
          "unknownOutcomeLookups": 0,
          "matchedLookupIdentities": 3,
          "scimEnabledLookups": 2,
          "scimDisabledLookups": 1
        },
        "presentReferenceSharePercent": 66.67,
        "referenceResolutionCoverage": 0.6,
        "dataQuality": "partial"
      }
    }
  },
  {
    "name": "cf_waf_group_configuration_snapshot",
    "args": {
      "scopeAlias": "review",
      "zoneAlias": "zone",
      "packageAlias": "pkg",
      "capturedAt": 1000,
      "basis": "supplied_waf_group_configuration",
      "packageLookup": {
        "state": "partial",
        "outcome": "found",
        "returnedZoneAlias": "zone",
        "returnedPackageAlias": "pkg",
        "actionMode": "block",
        "detectionMode": "traditional",
        "sensitivity": "high",
        "modifiedAt": 900
      },
      "groups": {
        "state": "complete",
        "zoneAlias": "zone",
        "packageAlias": "pkg",
        "records": [
          {
            "alias": "g_f",
            "packageAlias": "pkg",
            "mode": "other",
            "reportedRuleCount": 3,
            "modifiedAt": 1050
          },
          {
            "alias": "g_b",
            "packageAlias": "pkg",
            "mode": "off",
            "reportedRuleCount": 8,
            "modifiedAt": 900
          },
          {
            "alias": "g_d",
            "packageAlias": "different_pkg",
            "mode": "off",
            "reportedRuleCount": 5,
            "modifiedAt": null
          },
          {
            "alias": "g_a",
            "packageAlias": "pkg",
            "mode": "on",
            "reportedRuleCount": 0,
            "modifiedAt": 1000
          },
          {
            "alias": "g_e",
            "packageAlias": null,
            "mode": "unknown",
            "reportedRuleCount": 2,
            "modifiedAt": 950
          },
          {
            "alias": "g_c",
            "packageAlias": "pkg",
            "mode": "default_off",
            "reportedRuleCount": null,
            "modifiedAt": 1100
          }
        ]
      },
      "rulesets": {
        "state": "complete",
        "zoneAlias": "different_zone",
        "records": [
          {
            "alias": "rs_c",
            "kind": "other",
            "phase": "managed_firewall",
            "versionAlias": null,
            "updatedAt": 1100
          },
          {
            "alias": "rs_a",
            "kind": "managed",
            "phase": "managed_firewall",
            "versionAlias": "v1",
            "updatedAt": 900
          },
          {
            "alias": "rs_d",
            "kind": "unknown",
            "phase": "other",
            "versionAlias": "v4",
            "updatedAt": null
          },
          {
            "alias": "rs_b",
            "kind": "custom",
            "phase": "custom_firewall",
            "versionAlias": "v2",
            "updatedAt": 1000
          }
        ]
      },
      "overrides": {
        "state": "partial",
        "zoneAlias": null,
        "records": [
          {
            "alias": "ov_c",
            "paused": null,
            "urlPatternCount": 1,
            "overriddenRuleCount": null,
            "rewrittenActionCount": 0
          },
          {
            "alias": "ov_a",
            "paused": false,
            "urlPatternCount": 0,
            "overriddenRuleCount": 0,
            "rewrittenActionCount": 0
          },
          {
            "alias": "ov_b",
            "paused": true,
            "urlPatternCount": 2,
            "overriddenRuleCount": 3,
            "rewrittenActionCount": 1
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
        "scopeAlias": "review",
        "zoneAlias": "zone",
        "packageAlias": "pkg",
        "capturedAt": 1000,
        "basis": "supplied_waf_group_configuration",
        "packageLookup": {
          "state": "partial",
          "outcome": "found",
          "returnedZoneAlias": "zone",
          "returnedPackageAlias": "pkg",
          "actionMode": "block",
          "detectionMode": "traditional",
          "sensitivity": "high",
          "modifiedAt": 900,
          "zoneIdentity": "matched",
          "packageIdentity": "matched",
          "modifiedOffsetSeconds": -100
        },
        "groups": {
          "state": "complete",
          "zoneAlias": "zone",
          "packageAlias": "pkg",
          "zoneIdentity": "matched",
          "packageIdentity": "matched",
          "records": [
            {
              "alias": "g_a",
              "packageAlias": "pkg",
              "mode": "on",
              "reportedRuleCount": 0,
              "modifiedAt": 1000,
              "packageMembership": "focal_package",
              "modifiedOffsetSeconds": 0,
              "comparison": "reported_on",
              "comparisonReason": "comparable"
            },
            {
              "alias": "g_b",
              "packageAlias": "pkg",
              "mode": "off",
              "reportedRuleCount": 8,
              "modifiedAt": 900,
              "packageMembership": "focal_package",
              "modifiedOffsetSeconds": -100,
              "comparison": "reported_off",
              "comparisonReason": "comparable"
            },
            {
              "alias": "g_c",
              "packageAlias": "pkg",
              "mode": "default_off",
              "reportedRuleCount": null,
              "modifiedAt": 1100,
              "packageMembership": "focal_package",
              "modifiedOffsetSeconds": 100,
              "comparison": "reported_default_off",
              "comparisonReason": "comparable"
            },
            {
              "alias": "g_d",
              "packageAlias": "different_pkg",
              "mode": "off",
              "reportedRuleCount": 5,
              "modifiedAt": null,
              "packageMembership": "other_package",
              "modifiedOffsetSeconds": null,
              "comparison": "unknown",
              "comparisonReason": "group_package_mismatch"
            },
            {
              "alias": "g_e",
              "packageAlias": null,
              "mode": "unknown",
              "reportedRuleCount": 2,
              "modifiedAt": 950,
              "packageMembership": "unknown",
              "modifiedOffsetSeconds": -50,
              "comparison": "unknown",
              "comparisonReason": "group_package_unknown"
            },
            {
              "alias": "g_f",
              "packageAlias": "pkg",
              "mode": "other",
              "reportedRuleCount": 3,
              "modifiedAt": 1050,
              "packageMembership": "focal_package",
              "modifiedOffsetSeconds": 50,
              "comparison": "unknown",
              "comparisonReason": "group_mode_other"
            }
          ]
        },
        "rulesets": {
          "state": "complete",
          "zoneAlias": "different_zone",
          "zoneIdentity": "mismatch",
          "records": [
            {
              "alias": "rs_a",
              "kind": "managed",
              "phase": "managed_firewall",
              "versionAlias": "v1",
              "updatedAt": 900,
              "updatedOffsetSeconds": -100
            },
            {
              "alias": "rs_b",
              "kind": "custom",
              "phase": "custom_firewall",
              "versionAlias": "v2",
              "updatedAt": 1000,
              "updatedOffsetSeconds": 0
            },
            {
              "alias": "rs_c",
              "kind": "other",
              "phase": "managed_firewall",
              "versionAlias": null,
              "updatedAt": 1100,
              "updatedOffsetSeconds": 100
            },
            {
              "alias": "rs_d",
              "kind": "unknown",
              "phase": "other",
              "versionAlias": "v4",
              "updatedAt": null,
              "updatedOffsetSeconds": null
            }
          ]
        },
        "overrides": {
          "state": "partial",
          "zoneAlias": null,
          "zoneIdentity": "unknown",
          "records": [
            {
              "alias": "ov_a",
              "paused": false,
              "urlPatternCount": 0,
              "overriddenRuleCount": 0,
              "rewrittenActionCount": 0
            },
            {
              "alias": "ov_b",
              "paused": true,
              "urlPatternCount": 2,
              "overriddenRuleCount": 3,
              "rewrittenActionCount": 1
            },
            {
              "alias": "ov_c",
              "paused": null,
              "urlPatternCount": 1,
              "overriddenRuleCount": null,
              "rewrittenActionCount": 0
            }
          ]
        },
        "summary": {
          "groups": 6,
          "rawOnGroups": 1,
          "rawOffGroups": 2,
          "rawDefaultOffGroups": 1,
          "rawOtherModeGroups": 1,
          "rawUnknownModeGroups": 1,
          "focalPackageGroups": 4,
          "otherPackageGroups": 1,
          "unknownPackageGroups": 1,
          "comparableGroups": 3,
          "comparableOnGroups": 1,
          "comparableOffGroups": 1,
          "comparableDefaultOffGroups": 1,
          "unresolvedGroups": 3,
          "rulesets": 4,
          "managedKindRulesets": 1,
          "customKindRulesets": 1,
          "otherKindRulesets": 1,
          "unknownKindRulesets": 1,
          "managedPhaseRulesets": 2,
          "customPhaseRulesets": 1,
          "otherPhaseRulesets": 1,
          "unknownPhaseRulesets": 0,
          "overrides": 3,
          "pausedOverrides": 1,
          "unpausedOverrides": 1,
          "unknownPausedOverrides": 1
        },
        "disabledModeSharePercent": 66.67,
        "groupComparisonCoverage": 0.5,
        "dataQuality": "partial"
      }
    }
  }
];

export const unscoredCases = [
  {
    "name": "vercel_firewall_exception_reference_snapshot",
    "args": {
      "scopeAlias": "review",
      "teamAlias": "team",
      "projectAlias": "project",
      "capturedAt": 1000,
      "basis": "supplied_literal_address_references",
      "bypasses": {
        "state": "complete",
        "teamAlias": "different_team",
        "projectAlias": null,
        "records": [
          {
            "alias": "c",
            "targetAlias": "gamma",
            "action": "allow",
            "noteAlias": "note_c",
            "createdAt": 1100
          },
          {
            "alias": "a",
            "targetAlias": "alpha",
            "action": "allow",
            "noteAlias": "note_a",
            "createdAt": 900
          },
          {
            "alias": "d",
            "targetAlias": null,
            "action": "unknown",
            "noteAlias": null,
            "createdAt": null
          },
          {
            "alias": "b",
            "targetAlias": "beta",
            "action": "log",
            "noteAlias": "note_b",
            "createdAt": 1000
          }
        ]
      },
      "rules": {
        "state": "partial",
        "teamAlias": "team",
        "projectAlias": "project",
        "records": [
          {
            "alias": "r_d",
            "nameAlias": "rule_d",
            "active": null,
            "action": "block",
            "updatedAt": 950,
            "conditions": {
              "state": "complete",
              "records": []
            }
          },
          {
            "alias": "r_b",
            "nameAlias": null,
            "active": false,
            "action": "unknown",
            "updatedAt": 1100,
            "conditions": {
              "state": "partial",
              "records": [
                {
                  "alias": "c_a",
                  "kind": "address",
                  "targetAlias": "beta",
                  "operator": "in",
                  "negated": false
                }
              ]
            }
          },
          {
            "alias": "r_a",
            "nameAlias": "rule_a",
            "active": true,
            "action": "block",
            "updatedAt": 900,
            "conditions": {
              "state": "complete",
              "records": [
                {
                  "alias": "c_b",
                  "kind": "other",
                  "targetAlias": "beta",
                  "operator": "unknown",
                  "negated": null
                },
                {
                  "alias": "c_a",
                  "kind": "address",
                  "targetAlias": "alpha",
                  "operator": "neq",
                  "negated": true
                }
              ]
            }
          },
          {
            "alias": "r_c",
            "nameAlias": "rule_c",
            "active": true,
            "action": "allow",
            "updatedAt": null,
            "conditions": {
              "state": "unavailable",
              "records": []
            }
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "review",
      "teamAlias": "team",
      "projectAlias": "project",
      "capturedAt": 1000,
      "basis": "supplied_literal_address_references",
      "bypasses": {
        "state": "complete",
        "teamAlias": "different_team",
        "projectAlias": null,
        "scopeIdentity": "mismatch",
        "records": [
          {
            "alias": "a",
            "targetAlias": "alpha",
            "action": "allow",
            "noteAlias": "note_a",
            "createdAt": 900,
            "createdOffsetSeconds": -100,
            "referencingRuleIndexes": [],
            "unknownRuleIndexes": [
              0,
              1,
              2,
              3
            ],
            "reference": "unknown",
            "reason": "bypass_scope_mismatch"
          },
          {
            "alias": "b",
            "targetAlias": "beta",
            "action": "log",
            "noteAlias": "note_b",
            "createdAt": 1000,
            "createdOffsetSeconds": 0,
            "referencingRuleIndexes": [],
            "unknownRuleIndexes": [
              0,
              1,
              2,
              3
            ],
            "reference": "unknown",
            "reason": "bypass_scope_mismatch"
          },
          {
            "alias": "c",
            "targetAlias": "gamma",
            "action": "allow",
            "noteAlias": "note_c",
            "createdAt": 1100,
            "createdOffsetSeconds": 100,
            "referencingRuleIndexes": [],
            "unknownRuleIndexes": [
              0,
              1,
              2,
              3
            ],
            "reference": "unknown",
            "reason": "bypass_scope_mismatch"
          },
          {
            "alias": "d",
            "targetAlias": null,
            "action": "unknown",
            "noteAlias": null,
            "createdAt": null,
            "createdOffsetSeconds": null,
            "referencingRuleIndexes": [],
            "unknownRuleIndexes": [
              0,
              1,
              2,
              3
            ],
            "reference": "unknown",
            "reason": "bypass_scope_mismatch"
          }
        ]
      },
      "rules": {
        "state": "partial",
        "teamAlias": "team",
        "projectAlias": "project",
        "scopeIdentity": "matched",
        "records": [
          {
            "alias": "r_a",
            "nameAlias": "rule_a",
            "active": true,
            "action": "block",
            "updatedAt": 900,
            "conditions": {
              "state": "complete",
              "records": [
                {
                  "alias": "c_a",
                  "kind": "address",
                  "targetAlias": "alpha",
                  "operator": "neq",
                  "negated": true,
                  "equalBypassIndexes": [
                    0
                  ],
                  "unknownBypassIndexes": [
                    3
                  ]
                },
                {
                  "alias": "c_b",
                  "kind": "other",
                  "targetAlias": "beta",
                  "operator": "unknown",
                  "negated": null,
                  "equalBypassIndexes": [],
                  "unknownBypassIndexes": []
                }
              ]
            },
            "updatedOffsetSeconds": -100,
            "activity": "active_blocking",
            "referencingBypassIndexes": [],
            "unknownBypassIndexes": [
              0,
              1,
              2,
              3
            ]
          },
          {
            "alias": "r_b",
            "nameAlias": null,
            "active": false,
            "action": "unknown",
            "updatedAt": 1100,
            "conditions": {
              "state": "partial",
              "records": [
                {
                  "alias": "c_a",
                  "kind": "address",
                  "targetAlias": "beta",
                  "operator": "in",
                  "negated": false,
                  "equalBypassIndexes": [
                    1
                  ],
                  "unknownBypassIndexes": [
                    3
                  ]
                }
              ]
            },
            "updatedOffsetSeconds": 100,
            "activity": "not_active_blocking",
            "referencingBypassIndexes": [],
            "unknownBypassIndexes": [
              0,
              1,
              2,
              3
            ]
          },
          {
            "alias": "r_c",
            "nameAlias": "rule_c",
            "active": true,
            "action": "allow",
            "updatedAt": null,
            "conditions": {
              "state": "unavailable",
              "records": []
            },
            "updatedOffsetSeconds": null,
            "activity": "not_active_blocking",
            "referencingBypassIndexes": [],
            "unknownBypassIndexes": [
              0,
              1,
              2,
              3
            ]
          },
          {
            "alias": "r_d",
            "nameAlias": "rule_d",
            "active": null,
            "action": "block",
            "updatedAt": 950,
            "conditions": {
              "state": "complete",
              "records": []
            },
            "updatedOffsetSeconds": -50,
            "activity": "unknown",
            "referencingBypassIndexes": [],
            "unknownBypassIndexes": [
              0,
              1,
              2,
              3
            ]
          }
        ]
      },
      "summary": {
        "bypasses": 4,
        "referencedBypasses": 0,
        "unreferencedBypasses": 0,
        "unresolvedBypasses": 4,
        "rules": 4,
        "activeBlockingRules": 1,
        "inactiveOrNonblockingRules": 2,
        "unknownRuleActivity": 1,
        "conditions": 3,
        "equalConditionPairs": 2,
        "unknownConditionPairs": 2
      },
      "referenceSharePercent": null,
      "comparisonCoverage": 0,
      "dataQuality": "partial"
    }
  },
  {
    "name": "cf_identity_provider_application_snapshot",
    "args": {
      "scopeAlias": "review",
      "accountAlias": "acct",
      "capturedAt": 1000,
      "basis": "supplied_identity_provider_application_references",
      "applications": {
        "state": "complete",
        "accountAlias": "different_acct",
        "records": [
          {
            "alias": "app_c",
            "providerReferences": {
              "state": "unavailable",
              "aliases": []
            }
          },
          {
            "alias": "app_b",
            "providerReferences": {
              "state": "partial",
              "aliases": [
                "provider_d",
                "provider_a"
              ]
            }
          },
          {
            "alias": "app_d",
            "providerReferences": {
              "state": "complete",
              "aliases": []
            }
          },
          {
            "alias": "app_a",
            "providerReferences": {
              "state": "complete",
              "aliases": [
                "provider_c",
                "provider_b",
                "provider_a"
              ]
            }
          }
        ]
      },
      "identityProviders": {
        "state": "complete",
        "lookups": [
          {
            "requestedAccountAlias": "other_acct",
            "requestedProviderAlias": "provider_a",
            "outcome": "found",
            "returnedAccountAlias": "other_acct",
            "returnedProviderAlias": "provider_a",
            "typeAlias": "github",
            "scimConfiguration": "present",
            "scimEnabled": true,
            "remoteIdpInitiated": false
          },
          {
            "requestedAccountAlias": "acct",
            "requestedProviderAlias": "provider_c",
            "outcome": "found",
            "returnedAccountAlias": "different_acct",
            "returnedProviderAlias": null,
            "typeAlias": "saml",
            "scimConfiguration": "present",
            "scimEnabled": true,
            "remoteIdpInitiated": null
          },
          {
            "requestedAccountAlias": "acct",
            "requestedProviderAlias": "provider_b",
            "outcome": "confirmed_absent",
            "returnedAccountAlias": null,
            "returnedProviderAlias": null,
            "typeAlias": null,
            "scimConfiguration": "unknown",
            "scimEnabled": null,
            "remoteIdpInitiated": null
          },
          {
            "requestedAccountAlias": "acct",
            "requestedProviderAlias": "provider_e",
            "outcome": "found",
            "returnedAccountAlias": "acct",
            "returnedProviderAlias": "provider_e",
            "typeAlias": null,
            "scimConfiguration": "confirmed_absent",
            "scimEnabled": null,
            "remoteIdpInitiated": null
          },
          {
            "requestedAccountAlias": "acct",
            "requestedProviderAlias": "provider_a",
            "outcome": "found",
            "returnedAccountAlias": "acct",
            "returnedProviderAlias": "provider_a",
            "typeAlias": "okta",
            "scimConfiguration": "present",
            "scimEnabled": false,
            "remoteIdpInitiated": true
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "review",
      "accountAlias": "acct",
      "capturedAt": 1000,
      "basis": "supplied_identity_provider_application_references",
      "applications": {
        "state": "complete",
        "accountAlias": "different_acct",
        "scopeIdentity": "mismatch",
        "records": [
          {
            "alias": "app_a",
            "providerReferences": {
              "state": "complete",
              "aliases": [
                "provider_a",
                "provider_b",
                "provider_c"
              ]
            },
            "referenceResults": [
              {
                "providerAlias": "provider_a",
                "lookupIndex": 0,
                "resolution": "unknown",
                "reason": "application_scope_mismatch"
              },
              {
                "providerAlias": "provider_b",
                "lookupIndex": 1,
                "resolution": "unknown",
                "reason": "application_scope_mismatch"
              },
              {
                "providerAlias": "provider_c",
                "lookupIndex": 2,
                "resolution": "unknown",
                "reason": "application_scope_mismatch"
              }
            ],
            "presentReferences": 0,
            "absentReferences": 0,
            "unresolvedReferences": 3
          },
          {
            "alias": "app_b",
            "providerReferences": {
              "state": "partial",
              "aliases": [
                "provider_a",
                "provider_d"
              ]
            },
            "referenceResults": [
              {
                "providerAlias": "provider_a",
                "lookupIndex": 0,
                "resolution": "unknown",
                "reason": "application_scope_mismatch"
              },
              {
                "providerAlias": "provider_d",
                "lookupIndex": null,
                "resolution": "unknown",
                "reason": "application_scope_mismatch"
              }
            ],
            "presentReferences": 0,
            "absentReferences": 0,
            "unresolvedReferences": 2
          },
          {
            "alias": "app_c",
            "providerReferences": {
              "state": "unavailable",
              "aliases": []
            },
            "referenceResults": [],
            "presentReferences": 0,
            "absentReferences": 0,
            "unresolvedReferences": 0
          },
          {
            "alias": "app_d",
            "providerReferences": {
              "state": "complete",
              "aliases": []
            },
            "referenceResults": [],
            "presentReferences": 0,
            "absentReferences": 0,
            "unresolvedReferences": 0
          }
        ]
      },
      "identityProviders": {
        "state": "complete",
        "lookups": [
          {
            "requestedAccountAlias": "acct",
            "requestedProviderAlias": "provider_a",
            "outcome": "found",
            "returnedAccountAlias": "acct",
            "returnedProviderAlias": "provider_a",
            "typeAlias": "okta",
            "scimConfiguration": "present",
            "scimEnabled": false,
            "remoteIdpInitiated": true,
            "returnedAccountIdentity": "matched",
            "returnedProviderIdentity": "matched",
            "referencedBy": [
              {
                "applicationIndex": 0,
                "referenceIndex": 0
              },
              {
                "applicationIndex": 1,
                "referenceIndex": 0
              }
            ]
          },
          {
            "requestedAccountAlias": "acct",
            "requestedProviderAlias": "provider_b",
            "outcome": "confirmed_absent",
            "returnedAccountAlias": null,
            "returnedProviderAlias": null,
            "typeAlias": null,
            "scimConfiguration": "unknown",
            "scimEnabled": null,
            "remoteIdpInitiated": null,
            "returnedAccountIdentity": "not_returned",
            "returnedProviderIdentity": "not_returned",
            "referencedBy": [
              {
                "applicationIndex": 0,
                "referenceIndex": 1
              }
            ]
          },
          {
            "requestedAccountAlias": "acct",
            "requestedProviderAlias": "provider_c",
            "outcome": "found",
            "returnedAccountAlias": "different_acct",
            "returnedProviderAlias": null,
            "typeAlias": "saml",
            "scimConfiguration": "present",
            "scimEnabled": true,
            "remoteIdpInitiated": null,
            "returnedAccountIdentity": "mismatch",
            "returnedProviderIdentity": "unknown",
            "referencedBy": [
              {
                "applicationIndex": 0,
                "referenceIndex": 2
              }
            ]
          },
          {
            "requestedAccountAlias": "acct",
            "requestedProviderAlias": "provider_e",
            "outcome": "found",
            "returnedAccountAlias": "acct",
            "returnedProviderAlias": "provider_e",
            "typeAlias": null,
            "scimConfiguration": "confirmed_absent",
            "scimEnabled": null,
            "remoteIdpInitiated": null,
            "returnedAccountIdentity": "matched",
            "returnedProviderIdentity": "matched",
            "referencedBy": []
          },
          {
            "requestedAccountAlias": "other_acct",
            "requestedProviderAlias": "provider_a",
            "outcome": "found",
            "returnedAccountAlias": "other_acct",
            "returnedProviderAlias": "provider_a",
            "typeAlias": "github",
            "scimConfiguration": "present",
            "scimEnabled": true,
            "remoteIdpInitiated": false,
            "returnedAccountIdentity": "matched",
            "returnedProviderIdentity": "matched",
            "referencedBy": []
          }
        ]
      },
      "unusedLookupIndexes": [
        3,
        4
      ],
      "summary": {
        "applications": 4,
        "suppliedReferences": 5,
        "presentReferences": 0,
        "absentReferences": 0,
        "unresolvedReferences": 5,
        "providerLookups": 5,
        "usedProviderLookups": 3,
        "unusedProviderLookups": 2,
        "foundLookups": 4,
        "confirmedAbsentLookups": 1,
        "unknownOutcomeLookups": 0,
        "matchedLookupIdentities": 3,
        "scimEnabledLookups": 2,
        "scimDisabledLookups": 1
      },
      "presentReferenceSharePercent": null,
      "referenceResolutionCoverage": 0,
      "dataQuality": "partial"
    }
  },
  {
    "name": "cf_waf_group_configuration_snapshot",
    "args": {
      "scopeAlias": "review",
      "zoneAlias": "zone",
      "packageAlias": "pkg",
      "capturedAt": 1000,
      "basis": "supplied_waf_group_configuration",
      "packageLookup": {
        "state": "partial",
        "outcome": "found",
        "returnedZoneAlias": "different_zone",
        "returnedPackageAlias": null,
        "actionMode": "block",
        "detectionMode": "traditional",
        "sensitivity": "high",
        "modifiedAt": 900
      },
      "groups": {
        "state": "complete",
        "zoneAlias": "zone",
        "packageAlias": "pkg",
        "records": [
          {
            "alias": "g_f",
            "packageAlias": "pkg",
            "mode": "other",
            "reportedRuleCount": 3,
            "modifiedAt": 1050
          },
          {
            "alias": "g_b",
            "packageAlias": "pkg",
            "mode": "off",
            "reportedRuleCount": 8,
            "modifiedAt": 900
          },
          {
            "alias": "g_d",
            "packageAlias": "different_pkg",
            "mode": "off",
            "reportedRuleCount": 5,
            "modifiedAt": null
          },
          {
            "alias": "g_a",
            "packageAlias": "pkg",
            "mode": "on",
            "reportedRuleCount": 0,
            "modifiedAt": 1000
          },
          {
            "alias": "g_e",
            "packageAlias": null,
            "mode": "unknown",
            "reportedRuleCount": 2,
            "modifiedAt": 950
          },
          {
            "alias": "g_c",
            "packageAlias": "pkg",
            "mode": "default_off",
            "reportedRuleCount": null,
            "modifiedAt": 1100
          }
        ]
      },
      "rulesets": {
        "state": "complete",
        "zoneAlias": "different_zone",
        "records": [
          {
            "alias": "rs_c",
            "kind": "other",
            "phase": "managed_firewall",
            "versionAlias": null,
            "updatedAt": 1100
          },
          {
            "alias": "rs_a",
            "kind": "managed",
            "phase": "managed_firewall",
            "versionAlias": "v1",
            "updatedAt": 900
          },
          {
            "alias": "rs_d",
            "kind": "unknown",
            "phase": "other",
            "versionAlias": "v4",
            "updatedAt": null
          },
          {
            "alias": "rs_b",
            "kind": "custom",
            "phase": "custom_firewall",
            "versionAlias": "v2",
            "updatedAt": 1000
          }
        ]
      },
      "overrides": {
        "state": "partial",
        "zoneAlias": null,
        "records": [
          {
            "alias": "ov_c",
            "paused": null,
            "urlPatternCount": 1,
            "overriddenRuleCount": null,
            "rewrittenActionCount": 0
          },
          {
            "alias": "ov_a",
            "paused": false,
            "urlPatternCount": 0,
            "overriddenRuleCount": 0,
            "rewrittenActionCount": 0
          },
          {
            "alias": "ov_b",
            "paused": true,
            "urlPatternCount": 2,
            "overriddenRuleCount": 3,
            "rewrittenActionCount": 1
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "review",
      "zoneAlias": "zone",
      "packageAlias": "pkg",
      "capturedAt": 1000,
      "basis": "supplied_waf_group_configuration",
      "packageLookup": {
        "state": "partial",
        "outcome": "found",
        "returnedZoneAlias": "different_zone",
        "returnedPackageAlias": null,
        "actionMode": "block",
        "detectionMode": "traditional",
        "sensitivity": "high",
        "modifiedAt": 900,
        "zoneIdentity": "mismatch",
        "packageIdentity": "unknown",
        "modifiedOffsetSeconds": -100
      },
      "groups": {
        "state": "complete",
        "zoneAlias": "zone",
        "packageAlias": "pkg",
        "zoneIdentity": "matched",
        "packageIdentity": "matched",
        "records": [
          {
            "alias": "g_a",
            "packageAlias": "pkg",
            "mode": "on",
            "reportedRuleCount": 0,
            "modifiedAt": 1000,
            "packageMembership": "focal_package",
            "modifiedOffsetSeconds": 0,
            "comparison": "unknown",
            "comparisonReason": "package_zone_mismatch"
          },
          {
            "alias": "g_b",
            "packageAlias": "pkg",
            "mode": "off",
            "reportedRuleCount": 8,
            "modifiedAt": 900,
            "packageMembership": "focal_package",
            "modifiedOffsetSeconds": -100,
            "comparison": "unknown",
            "comparisonReason": "package_zone_mismatch"
          },
          {
            "alias": "g_c",
            "packageAlias": "pkg",
            "mode": "default_off",
            "reportedRuleCount": null,
            "modifiedAt": 1100,
            "packageMembership": "focal_package",
            "modifiedOffsetSeconds": 100,
            "comparison": "unknown",
            "comparisonReason": "package_zone_mismatch"
          },
          {
            "alias": "g_d",
            "packageAlias": "different_pkg",
            "mode": "off",
            "reportedRuleCount": 5,
            "modifiedAt": null,
            "packageMembership": "other_package",
            "modifiedOffsetSeconds": null,
            "comparison": "unknown",
            "comparisonReason": "package_zone_mismatch"
          },
          {
            "alias": "g_e",
            "packageAlias": null,
            "mode": "unknown",
            "reportedRuleCount": 2,
            "modifiedAt": 950,
            "packageMembership": "unknown",
            "modifiedOffsetSeconds": -50,
            "comparison": "unknown",
            "comparisonReason": "package_zone_mismatch"
          },
          {
            "alias": "g_f",
            "packageAlias": "pkg",
            "mode": "other",
            "reportedRuleCount": 3,
            "modifiedAt": 1050,
            "packageMembership": "focal_package",
            "modifiedOffsetSeconds": 50,
            "comparison": "unknown",
            "comparisonReason": "package_zone_mismatch"
          }
        ]
      },
      "rulesets": {
        "state": "complete",
        "zoneAlias": "different_zone",
        "zoneIdentity": "mismatch",
        "records": [
          {
            "alias": "rs_a",
            "kind": "managed",
            "phase": "managed_firewall",
            "versionAlias": "v1",
            "updatedAt": 900,
            "updatedOffsetSeconds": -100
          },
          {
            "alias": "rs_b",
            "kind": "custom",
            "phase": "custom_firewall",
            "versionAlias": "v2",
            "updatedAt": 1000,
            "updatedOffsetSeconds": 0
          },
          {
            "alias": "rs_c",
            "kind": "other",
            "phase": "managed_firewall",
            "versionAlias": null,
            "updatedAt": 1100,
            "updatedOffsetSeconds": 100
          },
          {
            "alias": "rs_d",
            "kind": "unknown",
            "phase": "other",
            "versionAlias": "v4",
            "updatedAt": null,
            "updatedOffsetSeconds": null
          }
        ]
      },
      "overrides": {
        "state": "partial",
        "zoneAlias": null,
        "zoneIdentity": "unknown",
        "records": [
          {
            "alias": "ov_a",
            "paused": false,
            "urlPatternCount": 0,
            "overriddenRuleCount": 0,
            "rewrittenActionCount": 0
          },
          {
            "alias": "ov_b",
            "paused": true,
            "urlPatternCount": 2,
            "overriddenRuleCount": 3,
            "rewrittenActionCount": 1
          },
          {
            "alias": "ov_c",
            "paused": null,
            "urlPatternCount": 1,
            "overriddenRuleCount": null,
            "rewrittenActionCount": 0
          }
        ]
      },
      "summary": {
        "groups": 6,
        "rawOnGroups": 1,
        "rawOffGroups": 2,
        "rawDefaultOffGroups": 1,
        "rawOtherModeGroups": 1,
        "rawUnknownModeGroups": 1,
        "focalPackageGroups": 4,
        "otherPackageGroups": 1,
        "unknownPackageGroups": 1,
        "comparableGroups": 0,
        "comparableOnGroups": 0,
        "comparableOffGroups": 0,
        "comparableDefaultOffGroups": 0,
        "unresolvedGroups": 6,
        "rulesets": 4,
        "managedKindRulesets": 1,
        "customKindRulesets": 1,
        "otherKindRulesets": 1,
        "unknownKindRulesets": 1,
        "managedPhaseRulesets": 2,
        "customPhaseRulesets": 1,
        "otherPhaseRulesets": 1,
        "unknownPhaseRulesets": 0,
        "overrides": 3,
        "pausedOverrides": 1,
        "unpausedOverrides": 1,
        "unknownPausedOverrides": 1
      },
      "disabledModeSharePercent": null,
      "groupComparisonCoverage": 0,
      "dataQuality": "partial"
    }
  }
];

export const legacyNames = [
  "vercel_firewall_bypass_audit",
  "cf_identity_incident_triage",
  "cf_waf_rule_investigation"
];
