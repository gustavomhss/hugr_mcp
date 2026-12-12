// Complete expectations authored independently from the frozen contracts before analyzer review.
export const scoredCases = [
  {
    "name": "sentry_prevent_repository_context_snapshot",
    "args": {
      "scopeAlias": "scope",
      "ownerAlias": "owner",
      "repositoryAlias": "repo",
      "providerAlias": "github",
      "capturedAt": 1000,
      "basis": "supplied_prevent_repository_findings",
      "repository": {
        "state": "complete",
        "outcome": "found",
        "returnedOwnerAlias": "other_owner",
        "returnedRepositoryAlias": "repo",
        "reportedStatus": "active",
        "scanEnabled": false,
        "visibility": "public",
        "lastSyncAt": 1100
      },
      "findings": {
        "state": "partial",
        "ownerAlias": "owner",
        "repositoryAlias": "repo",
        "records": [
          {
            "alias": "d",
            "typeAlias": "config",
            "severity": "other",
            "reportedStatus": "resolved",
            "createdAt": 1100,
            "exposureAlias": "reported_other",
            "commitAlias": null,
            "pathAlias": "path_d"
          },
          {
            "alias": "a",
            "typeAlias": "api_key",
            "severity": "critical",
            "reportedStatus": "resolved",
            "createdAt": 100,
            "exposureAlias": "reported_public",
            "commitAlias": "commit_a",
            "pathAlias": "path_a"
          },
          {
            "alias": "f",
            "typeAlias": "token",
            "severity": "info",
            "reportedStatus": "unknown",
            "createdAt": 500,
            "exposureAlias": "reported_private",
            "commitAlias": "commit_f",
            "pathAlias": "path_f"
          },
          {
            "alias": "c",
            "typeAlias": "password",
            "severity": "low",
            "reportedStatus": "unresolved",
            "createdAt": null,
            "exposureAlias": null,
            "commitAlias": "commit_c",
            "pathAlias": null
          },
          {
            "alias": "b",
            "typeAlias": "token",
            "severity": "high",
            "reportedStatus": "unresolved",
            "createdAt": 200,
            "exposureAlias": "reported_private",
            "commitAlias": "commit_b",
            "pathAlias": "path_b"
          },
          {
            "alias": "e",
            "typeAlias": null,
            "severity": "unknown",
            "reportedStatus": "other",
            "createdAt": 400,
            "exposureAlias": null,
            "commitAlias": "commit_e",
            "pathAlias": "path_e"
          }
        ]
      },
      "integrations": {
        "state": "complete",
        "records": [
          {
            "alias": "e",
            "providerAlias": null,
            "reportedStatus": "inactive",
            "createdAt": 400
          },
          {
            "alias": "c",
            "providerAlias": "github",
            "reportedStatus": "other",
            "createdAt": null
          },
          {
            "alias": "f",
            "providerAlias": "gitlab",
            "reportedStatus": "unknown",
            "createdAt": 1200
          },
          {
            "alias": "a",
            "providerAlias": "github",
            "reportedStatus": "active",
            "createdAt": 100
          },
          {
            "alias": "d",
            "providerAlias": "GitHub",
            "reportedStatus": "active",
            "createdAt": 300
          },
          {
            "alias": "b",
            "providerAlias": "github",
            "reportedStatus": "inactive",
            "createdAt": 200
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
        "scopeAlias": "scope",
        "ownerAlias": "owner",
        "repositoryAlias": "repo",
        "providerAlias": "github",
        "capturedAt": 1000,
        "basis": "supplied_prevent_repository_findings",
        "repository": {
          "state": "complete",
          "outcome": "found",
          "returnedOwnerAlias": "other_owner",
          "returnedRepositoryAlias": "repo",
          "reportedStatus": "active",
          "scanEnabled": false,
          "visibility": "public",
          "lastSyncAt": 1100,
          "identity": "mismatch",
          "lastSyncOffsetSeconds": 100
        },
        "findings": {
          "state": "partial",
          "ownerAlias": "owner",
          "repositoryAlias": "repo",
          "scopeIdentity": "matched",
          "records": [
            {
              "alias": "a",
              "typeAlias": "api_key",
              "severity": "critical",
              "reportedStatus": "resolved",
              "createdAt": 100,
              "exposureAlias": "reported_public",
              "commitAlias": "commit_a",
              "pathAlias": "path_a",
              "resolution": "resolved",
              "createdOffsetSeconds": -900
            },
            {
              "alias": "b",
              "typeAlias": "token",
              "severity": "high",
              "reportedStatus": "unresolved",
              "createdAt": 200,
              "exposureAlias": "reported_private",
              "commitAlias": "commit_b",
              "pathAlias": "path_b",
              "resolution": "unresolved",
              "createdOffsetSeconds": -800
            },
            {
              "alias": "c",
              "typeAlias": "password",
              "severity": "low",
              "reportedStatus": "unresolved",
              "createdAt": null,
              "exposureAlias": null,
              "commitAlias": "commit_c",
              "pathAlias": null,
              "resolution": "unresolved",
              "createdOffsetSeconds": null
            },
            {
              "alias": "d",
              "typeAlias": "config",
              "severity": "other",
              "reportedStatus": "resolved",
              "createdAt": 1100,
              "exposureAlias": "reported_other",
              "commitAlias": null,
              "pathAlias": "path_d",
              "resolution": "resolved",
              "createdOffsetSeconds": 100
            },
            {
              "alias": "e",
              "typeAlias": null,
              "severity": "unknown",
              "reportedStatus": "other",
              "createdAt": 400,
              "exposureAlias": null,
              "commitAlias": "commit_e",
              "pathAlias": "path_e",
              "resolution": "unknown",
              "createdOffsetSeconds": -600
            },
            {
              "alias": "f",
              "typeAlias": "token",
              "severity": "info",
              "reportedStatus": "unknown",
              "createdAt": 500,
              "exposureAlias": "reported_private",
              "commitAlias": "commit_f",
              "pathAlias": "path_f",
              "resolution": "unknown",
              "createdOffsetSeconds": -500
            }
          ]
        },
        "integrations": {
          "state": "complete",
          "records": [
            {
              "alias": "a",
              "providerAlias": "github",
              "reportedStatus": "active",
              "createdAt": 100,
              "providerComparison": "matched",
              "activity": "active",
              "createdOffsetSeconds": -900
            },
            {
              "alias": "b",
              "providerAlias": "github",
              "reportedStatus": "inactive",
              "createdAt": 200,
              "providerComparison": "matched",
              "activity": "inactive",
              "createdOffsetSeconds": -800
            },
            {
              "alias": "c",
              "providerAlias": "github",
              "reportedStatus": "other",
              "createdAt": null,
              "providerComparison": "matched",
              "activity": "unknown",
              "createdOffsetSeconds": null
            },
            {
              "alias": "d",
              "providerAlias": "GitHub",
              "reportedStatus": "active",
              "createdAt": 300,
              "providerComparison": "different",
              "activity": "active",
              "createdOffsetSeconds": -700
            },
            {
              "alias": "e",
              "providerAlias": null,
              "reportedStatus": "inactive",
              "createdAt": 400,
              "providerComparison": "unknown",
              "activity": "inactive",
              "createdOffsetSeconds": -600
            },
            {
              "alias": "f",
              "providerAlias": "gitlab",
              "reportedStatus": "unknown",
              "createdAt": 1200,
              "providerComparison": "different",
              "activity": "unknown",
              "createdOffsetSeconds": 200
            }
          ]
        },
        "summary": {
          "findings": 6,
          "knownResolutionFindings": 4,
          "unresolvedFindings": 2,
          "resolvedFindings": 2,
          "unknownResolutionFindings": 2,
          "comparableFindings": 4,
          "knownUnresolvedDates": 1,
          "earliestKnownUnresolvedCreatedAt": 200,
          "severityCounts": {
            "critical": 1,
            "high": 1,
            "medium": 0,
            "low": 1,
            "info": 1,
            "other": 1,
            "unknown": 1
          },
          "integrations": 6,
          "matchingProviderIntegrations": 3,
          "differentProviderIntegrations": 2,
          "unknownProviderIntegrations": 1,
          "matchingProviderActive": 1,
          "matchingProviderInactive": 1,
          "matchingProviderUnknownStatus": 1
        },
        "unresolvedSharePercent": 50,
        "resolutionCoverage": 0.6666666666666666,
        "dataQuality": "partial"
      }
    }
  },
  {
    "name": "supabase_auth_identity_chronology_snapshot",
    "args": {
      "scopeAlias": "scope",
      "userAlias": "user",
      "capturedAt": 1000,
      "basis": "supplied_profile_identity_signin_observations",
      "profile": {
        "state": "complete",
        "outcome": "found",
        "returnedAlias": "user",
        "roleAlias": "operator",
        "createdAt": 100,
        "updatedAt": 950,
        "lastSignInAt": 800,
        "confirmedAt": 200,
        "emailConfirmedAt": null
      },
      "identities": {
        "state": "partial",
        "records": [
          {
            "alias": "e",
            "userAlias": null,
            "providerAlias": "gamma",
            "createdAt": null,
            "lastSignInAt": 850
          },
          {
            "alias": "b",
            "userAlias": "user",
            "providerAlias": "alpha",
            "createdAt": 120,
            "lastSignInAt": 800
          },
          {
            "alias": "f",
            "userAlias": "user",
            "providerAlias": null,
            "createdAt": 160,
            "lastSignInAt": null
          },
          {
            "alias": "a",
            "userAlias": "user",
            "providerAlias": "alpha",
            "createdAt": 110,
            "lastSignInAt": 750
          },
          {
            "alias": "d",
            "userAlias": "other_user",
            "providerAlias": "beta",
            "createdAt": 140,
            "lastSignInAt": 900
          },
          {
            "alias": "c",
            "userAlias": "user",
            "providerAlias": "beta",
            "createdAt": 130,
            "lastSignInAt": 1100
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 33.33,
        "confidence": 0.5
      },
      "findings": {
        "scopeAlias": "scope",
        "userAlias": "user",
        "capturedAt": 1000,
        "basis": "supplied_profile_identity_signin_observations",
        "profile": {
          "state": "complete",
          "outcome": "found",
          "returnedAlias": "user",
          "roleAlias": "operator",
          "createdAt": 100,
          "updatedAt": 950,
          "lastSignInAt": 800,
          "confirmedAt": 200,
          "emailConfirmedAt": null,
          "identity": "matched",
          "createdOffsetSeconds": -900,
          "updatedOffsetSeconds": -50,
          "lastSignInOffsetSeconds": -200,
          "confirmedOffsetSeconds": -800,
          "emailConfirmedOffsetSeconds": null
        },
        "identities": {
          "state": "partial",
          "records": [
            {
              "alias": "a",
              "userAlias": "user",
              "providerAlias": "alpha",
              "createdAt": 110,
              "lastSignInAt": 750,
              "owner": "matched",
              "providerIndex": 0,
              "createdOffsetSeconds": -890,
              "lastSignInOffsetSeconds": -250,
              "signInRelation": "before_profile",
              "comparisonReason": "comparable",
              "signInDeltaSeconds": -50
            },
            {
              "alias": "b",
              "userAlias": "user",
              "providerAlias": "alpha",
              "createdAt": 120,
              "lastSignInAt": 800,
              "owner": "matched",
              "providerIndex": 0,
              "createdOffsetSeconds": -880,
              "lastSignInOffsetSeconds": -200,
              "signInRelation": "same_time",
              "comparisonReason": "comparable",
              "signInDeltaSeconds": 0
            },
            {
              "alias": "c",
              "userAlias": "user",
              "providerAlias": "beta",
              "createdAt": 130,
              "lastSignInAt": 1100,
              "owner": "matched",
              "providerIndex": 1,
              "createdOffsetSeconds": -870,
              "lastSignInOffsetSeconds": 100,
              "signInRelation": "after_profile",
              "comparisonReason": "comparable",
              "signInDeltaSeconds": 300
            },
            {
              "alias": "d",
              "userAlias": "other_user",
              "providerAlias": "beta",
              "createdAt": 140,
              "lastSignInAt": 900,
              "owner": "mismatch",
              "providerIndex": 1,
              "createdOffsetSeconds": -860,
              "lastSignInOffsetSeconds": -100,
              "signInRelation": "unknown",
              "comparisonReason": "owner_mismatch",
              "signInDeltaSeconds": null
            },
            {
              "alias": "e",
              "userAlias": null,
              "providerAlias": "gamma",
              "createdAt": null,
              "lastSignInAt": 850,
              "owner": "unknown",
              "providerIndex": 2,
              "createdOffsetSeconds": null,
              "lastSignInOffsetSeconds": -150,
              "signInRelation": "unknown",
              "comparisonReason": "owner_unknown",
              "signInDeltaSeconds": null
            },
            {
              "alias": "f",
              "userAlias": "user",
              "providerAlias": null,
              "createdAt": 160,
              "lastSignInAt": null,
              "owner": "matched",
              "providerIndex": null,
              "createdOffsetSeconds": -840,
              "lastSignInOffsetSeconds": null,
              "signInRelation": "unknown",
              "comparisonReason": "identity_time_unknown",
              "signInDeltaSeconds": null
            }
          ]
        },
        "providerGroups": [
          {
            "providerAlias": "alpha",
            "identityIndexes": [
              0,
              1
            ]
          },
          {
            "providerAlias": "beta",
            "identityIndexes": [
              2,
              3
            ]
          },
          {
            "providerAlias": "gamma",
            "identityIndexes": [
              4
            ]
          }
        ],
        "summary": {
          "identities": 6,
          "ownerMatched": 4,
          "ownerMismatched": 1,
          "ownerUnknown": 1,
          "comparableIdentities": 3,
          "beforeProfile": 1,
          "sameTime": 1,
          "afterProfile": 1,
          "unknownComparisons": 3,
          "providerGroups": 3,
          "unknownProviderIdentities": 1
        },
        "identityAfterProfileSharePercent": 33.33,
        "comparisonCoverage": 0.5,
        "dataQuality": "partial"
      }
    }
  },
  {
    "name": "vercel_route_configuration_comparison_snapshot",
    "args": {
      "scopeAlias": "scope",
      "capturedAt": 1000,
      "basis": "supplied_route_configuration_expectations",
      "expectations": {
        "state": "partial",
        "records": [
          {
            "projectAlias": "q",
            "routeAlias": "r4",
            "type": {
              "state": "not_requested"
            },
            "destination": {
              "state": "not_requested"
            },
            "methods": {
              "state": "specified",
              "values": [
                "GET"
              ]
            }
          },
          {
            "projectAlias": "a_b",
            "routeAlias": "c",
            "type": {
              "state": "specified",
              "value": "redirect"
            },
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "specified",
              "values": [
                "HEAD",
                "GET"
              ]
            }
          },
          {
            "projectAlias": "p",
            "routeAlias": "r2",
            "type": {
              "state": "specified",
              "value": "rewrite"
            },
            "destination": {
              "state": "not_requested"
            },
            "methods": {
              "state": "specified",
              "values": []
            }
          },
          {
            "projectAlias": "a",
            "routeAlias": "b_c",
            "type": {
              "state": "specified",
              "value": "rewrite"
            },
            "destination": {
              "state": "alias",
              "alias": "dest_a"
            },
            "methods": {
              "state": "specified",
              "values": [
                "POST",
                "GET"
              ]
            }
          },
          {
            "projectAlias": "q",
            "routeAlias": "r3",
            "type": {
              "state": "specified",
              "value": "other"
            },
            "destination": {
              "state": "not_requested"
            },
            "methods": {
              "state": "not_requested"
            }
          },
          {
            "projectAlias": "p",
            "routeAlias": "r0",
            "type": {
              "state": "not_requested"
            },
            "destination": {
              "state": "alias",
              "alias": "dest_c"
            },
            "methods": {
              "state": "not_requested"
            }
          },
          {
            "projectAlias": "q",
            "routeAlias": "r2",
            "type": {
              "state": "not_requested"
            },
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "not_requested"
            }
          },
          {
            "projectAlias": "p",
            "routeAlias": "r1",
            "type": {
              "state": "specified",
              "value": "header"
            },
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "not_requested"
            }
          }
        ]
      },
      "lookups": {
        "state": "complete",
        "records": [
          {
            "requestedProjectAlias": "u",
            "requestedRouteAlias": "unused",
            "outcome": "unknown",
            "returnedProjectAlias": null,
            "returnedRouteAlias": null,
            "type": "unknown",
            "destination": {
              "state": "unknown"
            },
            "methods": {
              "state": "unknown"
            },
            "headers": {
              "state": "unavailable",
              "names": []
            }
          },
          {
            "requestedProjectAlias": "p",
            "requestedRouteAlias": "r0",
            "outcome": "found",
            "returnedProjectAlias": "p",
            "returnedRouteAlias": "r0",
            "type": "unknown",
            "destination": {
              "state": "alias",
              "alias": "dest_wrong"
            },
            "methods": {
              "state": "unknown"
            },
            "headers": {
              "state": "partial",
              "names": [
                "x-api-key"
              ]
            }
          },
          {
            "requestedProjectAlias": "a",
            "requestedRouteAlias": "b_c",
            "outcome": "found",
            "returnedProjectAlias": "a",
            "returnedRouteAlias": "b_c",
            "type": "rewrite",
            "destination": {
              "state": "alias",
              "alias": "dest_a"
            },
            "methods": {
              "state": "known",
              "values": [
                "POST",
                "GET"
              ]
            },
            "headers": {
              "state": "complete",
              "names": [
                "x-token",
                "authorization"
              ]
            }
          },
          {
            "requestedProjectAlias": "z",
            "requestedRouteAlias": "unused",
            "outcome": "found",
            "returnedProjectAlias": "z_wrong",
            "returnedRouteAlias": "unused",
            "type": "other",
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "known",
              "values": []
            },
            "headers": {
              "state": "complete",
              "names": [
                "x-token",
                "content-type"
              ]
            }
          },
          {
            "requestedProjectAlias": "p",
            "requestedRouteAlias": "r2",
            "outcome": "found",
            "returnedProjectAlias": "p",
            "returnedRouteAlias": "r1",
            "type": "rewrite",
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "known",
              "values": []
            },
            "headers": {
              "state": "complete",
              "names": []
            }
          },
          {
            "requestedProjectAlias": "p",
            "requestedRouteAlias": "r1",
            "outcome": "confirmed_absent",
            "returnedProjectAlias": null,
            "returnedRouteAlias": null,
            "type": "unknown",
            "destination": {
              "state": "unknown"
            },
            "methods": {
              "state": "unknown"
            },
            "headers": {
              "state": "unavailable",
              "names": []
            }
          },
          {
            "requestedProjectAlias": "a_b",
            "requestedRouteAlias": "c",
            "outcome": "found",
            "returnedProjectAlias": "a_b",
            "returnedRouteAlias": "c",
            "type": "rewrite",
            "destination": {
              "state": "unknown"
            },
            "methods": {
              "state": "known",
              "values": [
                "POST",
                "GET"
              ]
            },
            "headers": {
              "state": "complete",
              "names": []
            }
          },
          {
            "requestedProjectAlias": "q",
            "requestedRouteAlias": "r2",
            "outcome": "found",
            "returnedProjectAlias": null,
            "returnedRouteAlias": "r2",
            "type": "header",
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "known",
              "values": [
                "GET"
              ]
            },
            "headers": {
              "state": "complete",
              "names": [
                "x-auth"
              ]
            }
          }
        ]
      }
    },
    "expected": {
      "decision": {
        "score": 75,
        "confidence": 0.5
      },
      "findings": {
        "scopeAlias": "scope",
        "capturedAt": 1000,
        "basis": "supplied_route_configuration_expectations",
        "expectations": {
          "state": "partial",
          "records": [
            {
              "projectAlias": "a",
              "routeAlias": "b_c",
              "type": {
                "state": "specified",
                "value": "rewrite"
              },
              "destination": {
                "state": "alias",
                "alias": "dest_a"
              },
              "methods": {
                "state": "specified",
                "values": [
                  "GET",
                  "POST"
                ]
              },
              "lookupIndex": 0,
              "lookupResolution": "matched",
              "typeComparison": "match",
              "destinationComparison": "match",
              "methodsComparison": "match",
              "missingMethods": [],
              "unexpectedMethods": [],
              "configurationState": "matches"
            },
            {
              "projectAlias": "a_b",
              "routeAlias": "c",
              "type": {
                "state": "specified",
                "value": "redirect"
              },
              "destination": {
                "state": "none"
              },
              "methods": {
                "state": "specified",
                "values": [
                  "GET",
                  "HEAD"
                ]
              },
              "lookupIndex": 1,
              "lookupResolution": "matched",
              "typeComparison": "mismatch",
              "destinationComparison": "unknown",
              "methodsComparison": "mismatch",
              "missingMethods": [
                "HEAD"
              ],
              "unexpectedMethods": [
                "POST"
              ],
              "configurationState": "differs"
            },
            {
              "projectAlias": "p",
              "routeAlias": "r0",
              "type": {
                "state": "not_requested"
              },
              "destination": {
                "state": "alias",
                "alias": "dest_c"
              },
              "methods": {
                "state": "not_requested"
              },
              "lookupIndex": 2,
              "lookupResolution": "matched",
              "typeComparison": "not_requested",
              "destinationComparison": "mismatch",
              "methodsComparison": "not_requested",
              "missingMethods": null,
              "unexpectedMethods": null,
              "configurationState": "differs"
            },
            {
              "projectAlias": "p",
              "routeAlias": "r1",
              "type": {
                "state": "specified",
                "value": "header"
              },
              "destination": {
                "state": "none"
              },
              "methods": {
                "state": "not_requested"
              },
              "lookupIndex": 3,
              "lookupResolution": "confirmed_absent",
              "typeComparison": "unknown",
              "destinationComparison": "unknown",
              "methodsComparison": "not_requested",
              "missingMethods": null,
              "unexpectedMethods": null,
              "configurationState": "confirmed_absent"
            },
            {
              "projectAlias": "p",
              "routeAlias": "r2",
              "type": {
                "state": "specified",
                "value": "rewrite"
              },
              "destination": {
                "state": "not_requested"
              },
              "methods": {
                "state": "specified",
                "values": []
              },
              "lookupIndex": 4,
              "lookupResolution": "route_identity_mismatch",
              "typeComparison": "unknown",
              "destinationComparison": "not_requested",
              "methodsComparison": "unknown",
              "missingMethods": null,
              "unexpectedMethods": null,
              "configurationState": "unknown"
            },
            {
              "projectAlias": "q",
              "routeAlias": "r2",
              "type": {
                "state": "not_requested"
              },
              "destination": {
                "state": "none"
              },
              "methods": {
                "state": "not_requested"
              },
              "lookupIndex": 5,
              "lookupResolution": "project_identity_unknown",
              "typeComparison": "not_requested",
              "destinationComparison": "unknown",
              "methodsComparison": "not_requested",
              "missingMethods": null,
              "unexpectedMethods": null,
              "configurationState": "unknown"
            },
            {
              "projectAlias": "q",
              "routeAlias": "r3",
              "type": {
                "state": "specified",
                "value": "other"
              },
              "destination": {
                "state": "not_requested"
              },
              "methods": {
                "state": "not_requested"
              },
              "lookupIndex": null,
              "lookupResolution": "not_supplied",
              "typeComparison": "unknown",
              "destinationComparison": "not_requested",
              "methodsComparison": "not_requested",
              "missingMethods": null,
              "unexpectedMethods": null,
              "configurationState": "unknown"
            },
            {
              "projectAlias": "q",
              "routeAlias": "r4",
              "type": {
                "state": "not_requested"
              },
              "destination": {
                "state": "not_requested"
              },
              "methods": {
                "state": "specified",
                "values": [
                  "GET"
                ]
              },
              "lookupIndex": null,
              "lookupResolution": "not_supplied",
              "typeComparison": "not_requested",
              "destinationComparison": "not_requested",
              "methodsComparison": "unknown",
              "missingMethods": null,
              "unexpectedMethods": null,
              "configurationState": "unknown"
            }
          ]
        },
        "lookups": {
          "state": "complete",
          "records": [
            {
              "requestedProjectAlias": "a",
              "requestedRouteAlias": "b_c",
              "outcome": "found",
              "returnedProjectAlias": "a",
              "returnedRouteAlias": "b_c",
              "type": "rewrite",
              "destination": {
                "state": "alias",
                "alias": "dest_a"
              },
              "methods": {
                "state": "known",
                "values": [
                  "GET",
                  "POST"
                ]
              },
              "headers": {
                "state": "complete",
                "names": [
                  "authorization",
                  "x-token"
                ]
              },
              "expectationIndex": 0,
              "routeIdentity": "matched",
              "projectIdentity": "matched"
            },
            {
              "requestedProjectAlias": "a_b",
              "requestedRouteAlias": "c",
              "outcome": "found",
              "returnedProjectAlias": "a_b",
              "returnedRouteAlias": "c",
              "type": "rewrite",
              "destination": {
                "state": "unknown"
              },
              "methods": {
                "state": "known",
                "values": [
                  "GET",
                  "POST"
                ]
              },
              "headers": {
                "state": "complete",
                "names": []
              },
              "expectationIndex": 1,
              "routeIdentity": "matched",
              "projectIdentity": "matched"
            },
            {
              "requestedProjectAlias": "p",
              "requestedRouteAlias": "r0",
              "outcome": "found",
              "returnedProjectAlias": "p",
              "returnedRouteAlias": "r0",
              "type": "unknown",
              "destination": {
                "state": "alias",
                "alias": "dest_wrong"
              },
              "methods": {
                "state": "unknown"
              },
              "headers": {
                "state": "partial",
                "names": [
                  "x-api-key"
                ]
              },
              "expectationIndex": 2,
              "routeIdentity": "matched",
              "projectIdentity": "matched"
            },
            {
              "requestedProjectAlias": "p",
              "requestedRouteAlias": "r1",
              "outcome": "confirmed_absent",
              "returnedProjectAlias": null,
              "returnedRouteAlias": null,
              "type": "unknown",
              "destination": {
                "state": "unknown"
              },
              "methods": {
                "state": "unknown"
              },
              "headers": {
                "state": "unavailable",
                "names": []
              },
              "expectationIndex": 3,
              "routeIdentity": "not_applicable",
              "projectIdentity": "not_applicable"
            },
            {
              "requestedProjectAlias": "p",
              "requestedRouteAlias": "r2",
              "outcome": "found",
              "returnedProjectAlias": "p",
              "returnedRouteAlias": "r1",
              "type": "rewrite",
              "destination": {
                "state": "none"
              },
              "methods": {
                "state": "known",
                "values": []
              },
              "headers": {
                "state": "complete",
                "names": []
              },
              "expectationIndex": 4,
              "routeIdentity": "mismatch",
              "projectIdentity": "matched"
            },
            {
              "requestedProjectAlias": "q",
              "requestedRouteAlias": "r2",
              "outcome": "found",
              "returnedProjectAlias": null,
              "returnedRouteAlias": "r2",
              "type": "header",
              "destination": {
                "state": "none"
              },
              "methods": {
                "state": "known",
                "values": [
                  "GET"
                ]
              },
              "headers": {
                "state": "complete",
                "names": [
                  "x-auth"
                ]
              },
              "expectationIndex": 5,
              "routeIdentity": "matched",
              "projectIdentity": "unknown"
            },
            {
              "requestedProjectAlias": "u",
              "requestedRouteAlias": "unused",
              "outcome": "unknown",
              "returnedProjectAlias": null,
              "returnedRouteAlias": null,
              "type": "unknown",
              "destination": {
                "state": "unknown"
              },
              "methods": {
                "state": "unknown"
              },
              "headers": {
                "state": "unavailable",
                "names": []
              },
              "expectationIndex": null,
              "routeIdentity": "not_applicable",
              "projectIdentity": "not_applicable"
            },
            {
              "requestedProjectAlias": "z",
              "requestedRouteAlias": "unused",
              "outcome": "found",
              "returnedProjectAlias": "z_wrong",
              "returnedRouteAlias": "unused",
              "type": "other",
              "destination": {
                "state": "none"
              },
              "methods": {
                "state": "known",
                "values": []
              },
              "headers": {
                "state": "complete",
                "names": [
                  "content-type",
                  "x-token"
                ]
              },
              "expectationIndex": null,
              "routeIdentity": "matched",
              "projectIdentity": "mismatch"
            }
          ]
        },
        "summary": {
          "expectedRoutes": 8,
          "matchedRoutes": 1,
          "differentRoutes": 2,
          "absentRoutes": 1,
          "unknownRoutes": 4,
          "determinateRoutes": 4,
          "suppliedLookups": 8,
          "usedLookups": 6,
          "unusedLookups": 2
        },
        "deviationSharePercent": 75,
        "comparisonCoverage": 0.5,
        "dataQuality": "partial"
      }
    }
  }
];

export const unscoredCases = [
  {
    "name": "sentry_prevent_repository_context_snapshot",
    "args": {
      "scopeAlias": "scope",
      "ownerAlias": "owner",
      "repositoryAlias": "repo",
      "providerAlias": "github",
      "capturedAt": 1000,
      "basis": "supplied_prevent_repository_findings",
      "repository": {
        "state": "complete",
        "outcome": "found",
        "returnedOwnerAlias": "other_owner",
        "returnedRepositoryAlias": "repo",
        "reportedStatus": "active",
        "scanEnabled": false,
        "visibility": "public",
        "lastSyncAt": 1100
      },
      "findings": {
        "state": "partial",
        "ownerAlias": "other_owner",
        "repositoryAlias": null,
        "records": [
          {
            "alias": "d",
            "typeAlias": "config",
            "severity": "other",
            "reportedStatus": "resolved",
            "createdAt": 1100,
            "exposureAlias": "reported_other",
            "commitAlias": null,
            "pathAlias": "path_d"
          },
          {
            "alias": "a",
            "typeAlias": "api_key",
            "severity": "critical",
            "reportedStatus": "resolved",
            "createdAt": 100,
            "exposureAlias": "reported_public",
            "commitAlias": "commit_a",
            "pathAlias": "path_a"
          },
          {
            "alias": "f",
            "typeAlias": "token",
            "severity": "info",
            "reportedStatus": "unknown",
            "createdAt": 500,
            "exposureAlias": "reported_private",
            "commitAlias": "commit_f",
            "pathAlias": "path_f"
          },
          {
            "alias": "c",
            "typeAlias": "password",
            "severity": "low",
            "reportedStatus": "unresolved",
            "createdAt": null,
            "exposureAlias": null,
            "commitAlias": "commit_c",
            "pathAlias": null
          },
          {
            "alias": "b",
            "typeAlias": "token",
            "severity": "high",
            "reportedStatus": "unresolved",
            "createdAt": 200,
            "exposureAlias": "reported_private",
            "commitAlias": "commit_b",
            "pathAlias": "path_b"
          },
          {
            "alias": "e",
            "typeAlias": null,
            "severity": "unknown",
            "reportedStatus": "other",
            "createdAt": 400,
            "exposureAlias": null,
            "commitAlias": "commit_e",
            "pathAlias": "path_e"
          }
        ]
      },
      "integrations": {
        "state": "complete",
        "records": [
          {
            "alias": "e",
            "providerAlias": null,
            "reportedStatus": "inactive",
            "createdAt": 400
          },
          {
            "alias": "c",
            "providerAlias": "github",
            "reportedStatus": "other",
            "createdAt": null
          },
          {
            "alias": "f",
            "providerAlias": "gitlab",
            "reportedStatus": "unknown",
            "createdAt": 1200
          },
          {
            "alias": "a",
            "providerAlias": "github",
            "reportedStatus": "active",
            "createdAt": 100
          },
          {
            "alias": "d",
            "providerAlias": "GitHub",
            "reportedStatus": "active",
            "createdAt": 300
          },
          {
            "alias": "b",
            "providerAlias": "github",
            "reportedStatus": "inactive",
            "createdAt": 200
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "scope",
      "ownerAlias": "owner",
      "repositoryAlias": "repo",
      "providerAlias": "github",
      "capturedAt": 1000,
      "basis": "supplied_prevent_repository_findings",
      "repository": {
        "state": "complete",
        "outcome": "found",
        "returnedOwnerAlias": "other_owner",
        "returnedRepositoryAlias": "repo",
        "reportedStatus": "active",
        "scanEnabled": false,
        "visibility": "public",
        "lastSyncAt": 1100,
        "identity": "mismatch",
        "lastSyncOffsetSeconds": 100
      },
      "findings": {
        "state": "partial",
        "ownerAlias": "other_owner",
        "repositoryAlias": null,
        "scopeIdentity": "mismatch",
        "records": [
          {
            "alias": "a",
            "typeAlias": "api_key",
            "severity": "critical",
            "reportedStatus": "resolved",
            "createdAt": 100,
            "exposureAlias": "reported_public",
            "commitAlias": "commit_a",
            "pathAlias": "path_a",
            "resolution": "resolved",
            "createdOffsetSeconds": -900
          },
          {
            "alias": "b",
            "typeAlias": "token",
            "severity": "high",
            "reportedStatus": "unresolved",
            "createdAt": 200,
            "exposureAlias": "reported_private",
            "commitAlias": "commit_b",
            "pathAlias": "path_b",
            "resolution": "unresolved",
            "createdOffsetSeconds": -800
          },
          {
            "alias": "c",
            "typeAlias": "password",
            "severity": "low",
            "reportedStatus": "unresolved",
            "createdAt": null,
            "exposureAlias": null,
            "commitAlias": "commit_c",
            "pathAlias": null,
            "resolution": "unresolved",
            "createdOffsetSeconds": null
          },
          {
            "alias": "d",
            "typeAlias": "config",
            "severity": "other",
            "reportedStatus": "resolved",
            "createdAt": 1100,
            "exposureAlias": "reported_other",
            "commitAlias": null,
            "pathAlias": "path_d",
            "resolution": "resolved",
            "createdOffsetSeconds": 100
          },
          {
            "alias": "e",
            "typeAlias": null,
            "severity": "unknown",
            "reportedStatus": "other",
            "createdAt": 400,
            "exposureAlias": null,
            "commitAlias": "commit_e",
            "pathAlias": "path_e",
            "resolution": "unknown",
            "createdOffsetSeconds": -600
          },
          {
            "alias": "f",
            "typeAlias": "token",
            "severity": "info",
            "reportedStatus": "unknown",
            "createdAt": 500,
            "exposureAlias": "reported_private",
            "commitAlias": "commit_f",
            "pathAlias": "path_f",
            "resolution": "unknown",
            "createdOffsetSeconds": -500
          }
        ]
      },
      "integrations": {
        "state": "complete",
        "records": [
          {
            "alias": "a",
            "providerAlias": "github",
            "reportedStatus": "active",
            "createdAt": 100,
            "providerComparison": "matched",
            "activity": "active",
            "createdOffsetSeconds": -900
          },
          {
            "alias": "b",
            "providerAlias": "github",
            "reportedStatus": "inactive",
            "createdAt": 200,
            "providerComparison": "matched",
            "activity": "inactive",
            "createdOffsetSeconds": -800
          },
          {
            "alias": "c",
            "providerAlias": "github",
            "reportedStatus": "other",
            "createdAt": null,
            "providerComparison": "matched",
            "activity": "unknown",
            "createdOffsetSeconds": null
          },
          {
            "alias": "d",
            "providerAlias": "GitHub",
            "reportedStatus": "active",
            "createdAt": 300,
            "providerComparison": "different",
            "activity": "active",
            "createdOffsetSeconds": -700
          },
          {
            "alias": "e",
            "providerAlias": null,
            "reportedStatus": "inactive",
            "createdAt": 400,
            "providerComparison": "unknown",
            "activity": "inactive",
            "createdOffsetSeconds": -600
          },
          {
            "alias": "f",
            "providerAlias": "gitlab",
            "reportedStatus": "unknown",
            "createdAt": 1200,
            "providerComparison": "different",
            "activity": "unknown",
            "createdOffsetSeconds": 200
          }
        ]
      },
      "summary": {
        "findings": 6,
        "knownResolutionFindings": 4,
        "unresolvedFindings": 2,
        "resolvedFindings": 2,
        "unknownResolutionFindings": 2,
        "comparableFindings": 0,
        "knownUnresolvedDates": 1,
        "earliestKnownUnresolvedCreatedAt": 200,
        "severityCounts": {
          "critical": 1,
          "high": 1,
          "medium": 0,
          "low": 1,
          "info": 1,
          "other": 1,
          "unknown": 1
        },
        "integrations": 6,
        "matchingProviderIntegrations": 3,
        "differentProviderIntegrations": 2,
        "unknownProviderIntegrations": 1,
        "matchingProviderActive": 1,
        "matchingProviderInactive": 1,
        "matchingProviderUnknownStatus": 1
      },
      "unresolvedSharePercent": null,
      "resolutionCoverage": 0,
      "dataQuality": "partial"
    }
  },
  {
    "name": "supabase_auth_identity_chronology_snapshot",
    "args": {
      "scopeAlias": "scope",
      "userAlias": "user",
      "capturedAt": 1000,
      "basis": "supplied_profile_identity_signin_observations",
      "profile": {
        "state": "complete",
        "outcome": "found",
        "returnedAlias": "wrong_user",
        "roleAlias": "operator",
        "createdAt": 100,
        "updatedAt": 950,
        "lastSignInAt": 800,
        "confirmedAt": 200,
        "emailConfirmedAt": null
      },
      "identities": {
        "state": "partial",
        "records": [
          {
            "alias": "e",
            "userAlias": null,
            "providerAlias": "gamma",
            "createdAt": null,
            "lastSignInAt": 850
          },
          {
            "alias": "b",
            "userAlias": "user",
            "providerAlias": "alpha",
            "createdAt": 120,
            "lastSignInAt": 800
          },
          {
            "alias": "f",
            "userAlias": "user",
            "providerAlias": null,
            "createdAt": 160,
            "lastSignInAt": null
          },
          {
            "alias": "a",
            "userAlias": "user",
            "providerAlias": "alpha",
            "createdAt": 110,
            "lastSignInAt": 750
          },
          {
            "alias": "d",
            "userAlias": "other_user",
            "providerAlias": "beta",
            "createdAt": 140,
            "lastSignInAt": 900
          },
          {
            "alias": "c",
            "userAlias": "user",
            "providerAlias": "beta",
            "createdAt": 130,
            "lastSignInAt": 1100
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "scope",
      "userAlias": "user",
      "capturedAt": 1000,
      "basis": "supplied_profile_identity_signin_observations",
      "profile": {
        "state": "complete",
        "outcome": "found",
        "returnedAlias": "wrong_user",
        "roleAlias": "operator",
        "createdAt": 100,
        "updatedAt": 950,
        "lastSignInAt": 800,
        "confirmedAt": 200,
        "emailConfirmedAt": null,
        "identity": "mismatch",
        "createdOffsetSeconds": -900,
        "updatedOffsetSeconds": -50,
        "lastSignInOffsetSeconds": -200,
        "confirmedOffsetSeconds": -800,
        "emailConfirmedOffsetSeconds": null
      },
      "identities": {
        "state": "partial",
        "records": [
          {
            "alias": "a",
            "userAlias": "user",
            "providerAlias": "alpha",
            "createdAt": 110,
            "lastSignInAt": 750,
            "owner": "matched",
            "providerIndex": 0,
            "createdOffsetSeconds": -890,
            "lastSignInOffsetSeconds": -250,
            "signInRelation": "unknown",
            "comparisonReason": "profile_identity_mismatch",
            "signInDeltaSeconds": null
          },
          {
            "alias": "b",
            "userAlias": "user",
            "providerAlias": "alpha",
            "createdAt": 120,
            "lastSignInAt": 800,
            "owner": "matched",
            "providerIndex": 0,
            "createdOffsetSeconds": -880,
            "lastSignInOffsetSeconds": -200,
            "signInRelation": "unknown",
            "comparisonReason": "profile_identity_mismatch",
            "signInDeltaSeconds": null
          },
          {
            "alias": "c",
            "userAlias": "user",
            "providerAlias": "beta",
            "createdAt": 130,
            "lastSignInAt": 1100,
            "owner": "matched",
            "providerIndex": 1,
            "createdOffsetSeconds": -870,
            "lastSignInOffsetSeconds": 100,
            "signInRelation": "unknown",
            "comparisonReason": "profile_identity_mismatch",
            "signInDeltaSeconds": null
          },
          {
            "alias": "d",
            "userAlias": "other_user",
            "providerAlias": "beta",
            "createdAt": 140,
            "lastSignInAt": 900,
            "owner": "mismatch",
            "providerIndex": 1,
            "createdOffsetSeconds": -860,
            "lastSignInOffsetSeconds": -100,
            "signInRelation": "unknown",
            "comparisonReason": "owner_mismatch",
            "signInDeltaSeconds": null
          },
          {
            "alias": "e",
            "userAlias": null,
            "providerAlias": "gamma",
            "createdAt": null,
            "lastSignInAt": 850,
            "owner": "unknown",
            "providerIndex": 2,
            "createdOffsetSeconds": null,
            "lastSignInOffsetSeconds": -150,
            "signInRelation": "unknown",
            "comparisonReason": "owner_unknown",
            "signInDeltaSeconds": null
          },
          {
            "alias": "f",
            "userAlias": "user",
            "providerAlias": null,
            "createdAt": 160,
            "lastSignInAt": null,
            "owner": "matched",
            "providerIndex": null,
            "createdOffsetSeconds": -840,
            "lastSignInOffsetSeconds": null,
            "signInRelation": "unknown",
            "comparisonReason": "profile_identity_mismatch",
            "signInDeltaSeconds": null
          }
        ]
      },
      "providerGroups": [
        {
          "providerAlias": "alpha",
          "identityIndexes": [
            0,
            1
          ]
        },
        {
          "providerAlias": "beta",
          "identityIndexes": [
            2,
            3
          ]
        },
        {
          "providerAlias": "gamma",
          "identityIndexes": [
            4
          ]
        }
      ],
      "summary": {
        "identities": 6,
        "ownerMatched": 4,
        "ownerMismatched": 1,
        "ownerUnknown": 1,
        "comparableIdentities": 0,
        "beforeProfile": 0,
        "sameTime": 0,
        "afterProfile": 0,
        "unknownComparisons": 6,
        "providerGroups": 3,
        "unknownProviderIdentities": 1
      },
      "identityAfterProfileSharePercent": null,
      "comparisonCoverage": 0,
      "dataQuality": "partial"
    }
  },
  {
    "name": "vercel_route_configuration_comparison_snapshot",
    "args": {
      "scopeAlias": "scope",
      "capturedAt": 1000,
      "basis": "supplied_route_configuration_expectations",
      "expectations": {
        "state": "partial",
        "records": [
          {
            "projectAlias": "q",
            "routeAlias": "r4",
            "type": {
              "state": "not_requested"
            },
            "destination": {
              "state": "not_requested"
            },
            "methods": {
              "state": "specified",
              "values": [
                "GET"
              ]
            }
          },
          {
            "projectAlias": "a_b",
            "routeAlias": "c",
            "type": {
              "state": "specified",
              "value": "redirect"
            },
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "specified",
              "values": [
                "HEAD",
                "GET"
              ]
            }
          },
          {
            "projectAlias": "p",
            "routeAlias": "r2",
            "type": {
              "state": "specified",
              "value": "rewrite"
            },
            "destination": {
              "state": "not_requested"
            },
            "methods": {
              "state": "specified",
              "values": []
            }
          },
          {
            "projectAlias": "a",
            "routeAlias": "b_c",
            "type": {
              "state": "specified",
              "value": "rewrite"
            },
            "destination": {
              "state": "alias",
              "alias": "dest_a"
            },
            "methods": {
              "state": "specified",
              "values": [
                "POST",
                "GET"
              ]
            }
          },
          {
            "projectAlias": "q",
            "routeAlias": "r3",
            "type": {
              "state": "specified",
              "value": "other"
            },
            "destination": {
              "state": "not_requested"
            },
            "methods": {
              "state": "not_requested"
            }
          },
          {
            "projectAlias": "p",
            "routeAlias": "r0",
            "type": {
              "state": "not_requested"
            },
            "destination": {
              "state": "alias",
              "alias": "dest_c"
            },
            "methods": {
              "state": "not_requested"
            }
          },
          {
            "projectAlias": "q",
            "routeAlias": "r2",
            "type": {
              "state": "not_requested"
            },
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "not_requested"
            }
          },
          {
            "projectAlias": "p",
            "routeAlias": "r1",
            "type": {
              "state": "specified",
              "value": "header"
            },
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "not_requested"
            }
          }
        ]
      },
      "lookups": {
        "state": "complete",
        "records": [
          {
            "requestedProjectAlias": "u",
            "requestedRouteAlias": "unused",
            "outcome": "unknown",
            "returnedProjectAlias": null,
            "returnedRouteAlias": null,
            "type": "unknown",
            "destination": {
              "state": "unknown"
            },
            "methods": {
              "state": "unknown"
            },
            "headers": {
              "state": "unavailable",
              "names": []
            }
          },
          {
            "requestedProjectAlias": "p",
            "requestedRouteAlias": "r0",
            "outcome": "found",
            "returnedProjectAlias": "p",
            "returnedRouteAlias": "r0",
            "type": "unknown",
            "destination": {
              "state": "unknown"
            },
            "methods": {
              "state": "unknown"
            },
            "headers": {
              "state": "partial",
              "names": [
                "x-api-key"
              ]
            }
          },
          {
            "requestedProjectAlias": "a",
            "requestedRouteAlias": "b_c",
            "outcome": "found",
            "returnedProjectAlias": "wrong_a",
            "returnedRouteAlias": "b_c",
            "type": "rewrite",
            "destination": {
              "state": "alias",
              "alias": "dest_a"
            },
            "methods": {
              "state": "known",
              "values": [
                "POST",
                "GET"
              ]
            },
            "headers": {
              "state": "complete",
              "names": [
                "x-token",
                "authorization"
              ]
            }
          },
          {
            "requestedProjectAlias": "z",
            "requestedRouteAlias": "unused",
            "outcome": "found",
            "returnedProjectAlias": "z_wrong",
            "returnedRouteAlias": "unused",
            "type": "other",
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "known",
              "values": []
            },
            "headers": {
              "state": "complete",
              "names": [
                "x-token",
                "content-type"
              ]
            }
          },
          {
            "requestedProjectAlias": "p",
            "requestedRouteAlias": "r2",
            "outcome": "found",
            "returnedProjectAlias": "p",
            "returnedRouteAlias": "r1",
            "type": "rewrite",
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "known",
              "values": []
            },
            "headers": {
              "state": "complete",
              "names": []
            }
          },
          {
            "requestedProjectAlias": "p",
            "requestedRouteAlias": "r1",
            "outcome": "unknown",
            "returnedProjectAlias": null,
            "returnedRouteAlias": null,
            "type": "unknown",
            "destination": {
              "state": "unknown"
            },
            "methods": {
              "state": "unknown"
            },
            "headers": {
              "state": "unavailable",
              "names": []
            }
          },
          {
            "requestedProjectAlias": "a_b",
            "requestedRouteAlias": "c",
            "outcome": "found",
            "returnedProjectAlias": "a_b",
            "returnedRouteAlias": "wrong_c",
            "type": "rewrite",
            "destination": {
              "state": "unknown"
            },
            "methods": {
              "state": "known",
              "values": [
                "POST",
                "GET"
              ]
            },
            "headers": {
              "state": "complete",
              "names": []
            }
          },
          {
            "requestedProjectAlias": "q",
            "requestedRouteAlias": "r2",
            "outcome": "found",
            "returnedProjectAlias": null,
            "returnedRouteAlias": "r2",
            "type": "header",
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "known",
              "values": [
                "GET"
              ]
            },
            "headers": {
              "state": "complete",
              "names": [
                "x-auth"
              ]
            }
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "scope",
      "capturedAt": 1000,
      "basis": "supplied_route_configuration_expectations",
      "expectations": {
        "state": "partial",
        "records": [
          {
            "projectAlias": "a",
            "routeAlias": "b_c",
            "type": {
              "state": "specified",
              "value": "rewrite"
            },
            "destination": {
              "state": "alias",
              "alias": "dest_a"
            },
            "methods": {
              "state": "specified",
              "values": [
                "GET",
                "POST"
              ]
            },
            "lookupIndex": 0,
            "lookupResolution": "project_identity_mismatch",
            "typeComparison": "unknown",
            "destinationComparison": "unknown",
            "methodsComparison": "unknown",
            "missingMethods": null,
            "unexpectedMethods": null,
            "configurationState": "unknown"
          },
          {
            "projectAlias": "a_b",
            "routeAlias": "c",
            "type": {
              "state": "specified",
              "value": "redirect"
            },
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "specified",
              "values": [
                "GET",
                "HEAD"
              ]
            },
            "lookupIndex": 1,
            "lookupResolution": "route_identity_mismatch",
            "typeComparison": "unknown",
            "destinationComparison": "unknown",
            "methodsComparison": "unknown",
            "missingMethods": null,
            "unexpectedMethods": null,
            "configurationState": "unknown"
          },
          {
            "projectAlias": "p",
            "routeAlias": "r0",
            "type": {
              "state": "not_requested"
            },
            "destination": {
              "state": "alias",
              "alias": "dest_c"
            },
            "methods": {
              "state": "not_requested"
            },
            "lookupIndex": 2,
            "lookupResolution": "matched",
            "typeComparison": "not_requested",
            "destinationComparison": "unknown",
            "methodsComparison": "not_requested",
            "missingMethods": null,
            "unexpectedMethods": null,
            "configurationState": "unknown"
          },
          {
            "projectAlias": "p",
            "routeAlias": "r1",
            "type": {
              "state": "specified",
              "value": "header"
            },
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "not_requested"
            },
            "lookupIndex": 3,
            "lookupResolution": "lookup_unknown",
            "typeComparison": "unknown",
            "destinationComparison": "unknown",
            "methodsComparison": "not_requested",
            "missingMethods": null,
            "unexpectedMethods": null,
            "configurationState": "unknown"
          },
          {
            "projectAlias": "p",
            "routeAlias": "r2",
            "type": {
              "state": "specified",
              "value": "rewrite"
            },
            "destination": {
              "state": "not_requested"
            },
            "methods": {
              "state": "specified",
              "values": []
            },
            "lookupIndex": 4,
            "lookupResolution": "route_identity_mismatch",
            "typeComparison": "unknown",
            "destinationComparison": "not_requested",
            "methodsComparison": "unknown",
            "missingMethods": null,
            "unexpectedMethods": null,
            "configurationState": "unknown"
          },
          {
            "projectAlias": "q",
            "routeAlias": "r2",
            "type": {
              "state": "not_requested"
            },
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "not_requested"
            },
            "lookupIndex": 5,
            "lookupResolution": "project_identity_unknown",
            "typeComparison": "not_requested",
            "destinationComparison": "unknown",
            "methodsComparison": "not_requested",
            "missingMethods": null,
            "unexpectedMethods": null,
            "configurationState": "unknown"
          },
          {
            "projectAlias": "q",
            "routeAlias": "r3",
            "type": {
              "state": "specified",
              "value": "other"
            },
            "destination": {
              "state": "not_requested"
            },
            "methods": {
              "state": "not_requested"
            },
            "lookupIndex": null,
            "lookupResolution": "not_supplied",
            "typeComparison": "unknown",
            "destinationComparison": "not_requested",
            "methodsComparison": "not_requested",
            "missingMethods": null,
            "unexpectedMethods": null,
            "configurationState": "unknown"
          },
          {
            "projectAlias": "q",
            "routeAlias": "r4",
            "type": {
              "state": "not_requested"
            },
            "destination": {
              "state": "not_requested"
            },
            "methods": {
              "state": "specified",
              "values": [
                "GET"
              ]
            },
            "lookupIndex": null,
            "lookupResolution": "not_supplied",
            "typeComparison": "not_requested",
            "destinationComparison": "not_requested",
            "methodsComparison": "unknown",
            "missingMethods": null,
            "unexpectedMethods": null,
            "configurationState": "unknown"
          }
        ]
      },
      "lookups": {
        "state": "complete",
        "records": [
          {
            "requestedProjectAlias": "a",
            "requestedRouteAlias": "b_c",
            "outcome": "found",
            "returnedProjectAlias": "wrong_a",
            "returnedRouteAlias": "b_c",
            "type": "rewrite",
            "destination": {
              "state": "alias",
              "alias": "dest_a"
            },
            "methods": {
              "state": "known",
              "values": [
                "GET",
                "POST"
              ]
            },
            "headers": {
              "state": "complete",
              "names": [
                "authorization",
                "x-token"
              ]
            },
            "expectationIndex": 0,
            "routeIdentity": "matched",
            "projectIdentity": "mismatch"
          },
          {
            "requestedProjectAlias": "a_b",
            "requestedRouteAlias": "c",
            "outcome": "found",
            "returnedProjectAlias": "a_b",
            "returnedRouteAlias": "wrong_c",
            "type": "rewrite",
            "destination": {
              "state": "unknown"
            },
            "methods": {
              "state": "known",
              "values": [
                "GET",
                "POST"
              ]
            },
            "headers": {
              "state": "complete",
              "names": []
            },
            "expectationIndex": 1,
            "routeIdentity": "mismatch",
            "projectIdentity": "matched"
          },
          {
            "requestedProjectAlias": "p",
            "requestedRouteAlias": "r0",
            "outcome": "found",
            "returnedProjectAlias": "p",
            "returnedRouteAlias": "r0",
            "type": "unknown",
            "destination": {
              "state": "unknown"
            },
            "methods": {
              "state": "unknown"
            },
            "headers": {
              "state": "partial",
              "names": [
                "x-api-key"
              ]
            },
            "expectationIndex": 2,
            "routeIdentity": "matched",
            "projectIdentity": "matched"
          },
          {
            "requestedProjectAlias": "p",
            "requestedRouteAlias": "r1",
            "outcome": "unknown",
            "returnedProjectAlias": null,
            "returnedRouteAlias": null,
            "type": "unknown",
            "destination": {
              "state": "unknown"
            },
            "methods": {
              "state": "unknown"
            },
            "headers": {
              "state": "unavailable",
              "names": []
            },
            "expectationIndex": 3,
            "routeIdentity": "not_applicable",
            "projectIdentity": "not_applicable"
          },
          {
            "requestedProjectAlias": "p",
            "requestedRouteAlias": "r2",
            "outcome": "found",
            "returnedProjectAlias": "p",
            "returnedRouteAlias": "r1",
            "type": "rewrite",
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "known",
              "values": []
            },
            "headers": {
              "state": "complete",
              "names": []
            },
            "expectationIndex": 4,
            "routeIdentity": "mismatch",
            "projectIdentity": "matched"
          },
          {
            "requestedProjectAlias": "q",
            "requestedRouteAlias": "r2",
            "outcome": "found",
            "returnedProjectAlias": null,
            "returnedRouteAlias": "r2",
            "type": "header",
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "known",
              "values": [
                "GET"
              ]
            },
            "headers": {
              "state": "complete",
              "names": [
                "x-auth"
              ]
            },
            "expectationIndex": 5,
            "routeIdentity": "matched",
            "projectIdentity": "unknown"
          },
          {
            "requestedProjectAlias": "u",
            "requestedRouteAlias": "unused",
            "outcome": "unknown",
            "returnedProjectAlias": null,
            "returnedRouteAlias": null,
            "type": "unknown",
            "destination": {
              "state": "unknown"
            },
            "methods": {
              "state": "unknown"
            },
            "headers": {
              "state": "unavailable",
              "names": []
            },
            "expectationIndex": null,
            "routeIdentity": "not_applicable",
            "projectIdentity": "not_applicable"
          },
          {
            "requestedProjectAlias": "z",
            "requestedRouteAlias": "unused",
            "outcome": "found",
            "returnedProjectAlias": "z_wrong",
            "returnedRouteAlias": "unused",
            "type": "other",
            "destination": {
              "state": "none"
            },
            "methods": {
              "state": "known",
              "values": []
            },
            "headers": {
              "state": "complete",
              "names": [
                "content-type",
                "x-token"
              ]
            },
            "expectationIndex": null,
            "routeIdentity": "matched",
            "projectIdentity": "mismatch"
          }
        ]
      },
      "summary": {
        "expectedRoutes": 8,
        "matchedRoutes": 0,
        "differentRoutes": 0,
        "absentRoutes": 0,
        "unknownRoutes": 8,
        "determinateRoutes": 0,
        "suppliedLookups": 8,
        "usedLookups": 6,
        "unusedLookups": 2
      },
      "deviationSharePercent": null,
      "comparisonCoverage": 0,
      "dataQuality": "partial"
    }
  }
];

export const legacyNames = [
  "sentry_prevent_security_context",
  "supabase_session_compromise_assessment",
  "vercel_route_exposure_audit"
];
