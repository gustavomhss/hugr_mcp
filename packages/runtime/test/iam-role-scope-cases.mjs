// Complete literal expectations calculated from the documented contract; no analyzer output capture.
export const scoredCases = [
  {
    "name": "aws_iam_role_permission_scope_snapshot",
    "args": {
      "roleAlias": "role_evidence",
      "capturedAt": 1000,
      "basis": "supplied_normalized_role_statements",
      "policySetState": "complete",
      "trustPolicyState": "complete",
      "permissionStatements": [
        {
          "policyAlias": "e",
          "statementAlias": "ea",
          "policyKind": "inline",
          "effect": "allow",
          "actionScope": "specific",
          "resourceScope": "all",
          "conditionState": "present"
        },
        {
          "policyAlias": "d",
          "statementAlias": "da",
          "policyKind": "managed",
          "effect": "allow",
          "actionScope": "all",
          "resourceScope": "specific",
          "conditionState": "none"
        },
        {
          "policyAlias": "c",
          "statementAlias": "ca",
          "policyKind": "inline",
          "effect": "deny",
          "actionScope": "all",
          "resourceScope": "all",
          "conditionState": "none"
        },
        {
          "policyAlias": "b",
          "statementAlias": "ba",
          "policyKind": "inline",
          "effect": "allow",
          "actionScope": "service_wildcard",
          "resourceScope": "specific",
          "conditionState": "present"
        },
        {
          "policyAlias": "a",
          "statementAlias": "ab",
          "policyKind": "managed",
          "effect": "allow",
          "actionScope": "specific",
          "resourceScope": "specific",
          "conditionState": "present"
        },
        {
          "policyAlias": "a",
          "statementAlias": "aa",
          "policyKind": "managed",
          "effect": "allow",
          "actionScope": "all",
          "resourceScope": "all",
          "conditionState": "none"
        }
      ],
      "trustStatements": [
        {
          "statementAlias": "t3",
          "effect": "allow",
          "principalClass": "wildcard",
          "conditionState": "unknown",
          "actionClass": "assume_role"
        },
        {
          "statementAlias": "t2",
          "effect": "allow",
          "principalClass": "service",
          "conditionState": "present",
          "actionClass": "assume_role"
        },
        {
          "statementAlias": "t1",
          "effect": "deny",
          "principalClass": "wildcard",
          "conditionState": "none",
          "actionClass": "assume_role"
        },
        {
          "statementAlias": "t0",
          "effect": "allow",
          "principalClass": "wildcard",
          "conditionState": "none",
          "actionClass": "assume_role"
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 80,
        "confidence": 1,
        "verdict": "partial_role_permission_scope"
      },
      "findings": {
        "roleAlias": "role_evidence",
        "capturedAt": 1000,
        "basis": "supplied_normalized_role_statements",
        "policySetState": "complete",
        "trustPolicyState": "complete",
        "permissionStatements": [
          {
            "policyAlias": "a",
            "statementAlias": "aa",
            "policyKind": "managed",
            "effect": "allow",
            "actionScope": "all",
            "resourceScope": "all",
            "conditionState": "none",
            "classification": "unrestricted_admin_scope"
          },
          {
            "policyAlias": "a",
            "statementAlias": "ab",
            "policyKind": "managed",
            "effect": "allow",
            "actionScope": "specific",
            "resourceScope": "specific",
            "conditionState": "present",
            "classification": "specific_or_conditioned_allow"
          },
          {
            "policyAlias": "b",
            "statementAlias": "ba",
            "policyKind": "inline",
            "effect": "allow",
            "actionScope": "service_wildcard",
            "resourceScope": "specific",
            "conditionState": "present",
            "classification": "conditional_service_action_scope"
          },
          {
            "policyAlias": "c",
            "statementAlias": "ca",
            "policyKind": "inline",
            "effect": "deny",
            "actionScope": "all",
            "resourceScope": "all",
            "conditionState": "none",
            "classification": "deny_observation"
          },
          {
            "policyAlias": "d",
            "statementAlias": "da",
            "policyKind": "managed",
            "effect": "allow",
            "actionScope": "all",
            "resourceScope": "specific",
            "conditionState": "none",
            "classification": "broad_action_scope"
          },
          {
            "policyAlias": "e",
            "statementAlias": "ea",
            "policyKind": "inline",
            "effect": "allow",
            "actionScope": "specific",
            "resourceScope": "all",
            "conditionState": "present",
            "classification": "conditional_wildcard_resource"
          }
        ],
        "trustStatements": [
          {
            "statementAlias": "t0",
            "effect": "allow",
            "principalClass": "wildcard",
            "conditionState": "none",
            "actionClass": "assume_role",
            "classification": "unrestricted_wildcard_trust"
          },
          {
            "statementAlias": "t1",
            "effect": "deny",
            "principalClass": "wildcard",
            "conditionState": "none",
            "actionClass": "assume_role",
            "classification": "deny_observation"
          },
          {
            "statementAlias": "t2",
            "effect": "allow",
            "principalClass": "service",
            "conditionState": "present",
            "actionClass": "assume_role",
            "classification": "scoped_trust"
          },
          {
            "statementAlias": "t3",
            "effect": "allow",
            "principalClass": "wildcard",
            "conditionState": "unknown",
            "actionClass": "assume_role",
            "classification": "unverified"
          }
        ],
        "counts": {
          "permissionStatementCount": 6,
          "allowStatementCount": 5,
          "denyStatementCount": 1,
          "unknownEffectStatementCount": 0,
          "comparableAllowStatementCount": 5,
          "broadAllowStatementCount": 4,
          "unrestrictedAdminAllowCount": 1,
          "conditionalAdminAllowCount": 0,
          "serviceWildcardAllowCount": 1,
          "wildcardResourceAllowCount": 1,
          "unverifiedPermissionCount": 0,
          "trustStatementCount": 4,
          "unrestrictedWildcardTrustCount": 1,
          "conditionalWildcardTrustCount": 0,
          "denyTrustStatementCount": 1,
          "unverifiedTrustCount": 1
        },
        "broadAllowSharePercent": 80,
        "permissionObservationCoverage": 1,
        "scoreStatus": "scorable",
        "dataQuality": "partial"
      }
    }
  }
];

export const unscoredCases = [
  {
    "name": "aws_iam_role_permission_scope_snapshot",
    "args": {
      "roleAlias": "role_evidence",
      "capturedAt": 1000,
      "basis": "supplied_normalized_role_statements",
      "policySetState": "complete",
      "trustPolicyState": "complete",
      "permissionStatements": [
        {
          "policyAlias": "e",
          "statementAlias": "ea",
          "policyKind": "inline",
          "effect": "allow",
          "actionScope": "specific",
          "resourceScope": "all",
          "conditionState": "present"
        },
        {
          "policyAlias": "d",
          "statementAlias": "da",
          "policyKind": "managed",
          "effect": "allow",
          "actionScope": "all",
          "resourceScope": "specific",
          "conditionState": "none"
        },
        {
          "policyAlias": "c",
          "statementAlias": "ca",
          "policyKind": "inline",
          "effect": "deny",
          "actionScope": "all",
          "resourceScope": "all",
          "conditionState": "none"
        },
        {
          "policyAlias": "b",
          "statementAlias": "ba",
          "policyKind": "inline",
          "effect": "allow",
          "actionScope": "unknown",
          "resourceScope": "specific",
          "conditionState": "present"
        },
        {
          "policyAlias": "a",
          "statementAlias": "ab",
          "policyKind": "managed",
          "effect": "allow",
          "actionScope": "specific",
          "resourceScope": "specific",
          "conditionState": "present"
        },
        {
          "policyAlias": "a",
          "statementAlias": "aa",
          "policyKind": "managed",
          "effect": "allow",
          "actionScope": "all",
          "resourceScope": "all",
          "conditionState": "none"
        }
      ],
      "trustStatements": [
        {
          "statementAlias": "t3",
          "effect": "allow",
          "principalClass": "wildcard",
          "conditionState": "unknown",
          "actionClass": "assume_role"
        },
        {
          "statementAlias": "t2",
          "effect": "allow",
          "principalClass": "service",
          "conditionState": "present",
          "actionClass": "assume_role"
        },
        {
          "statementAlias": "t1",
          "effect": "deny",
          "principalClass": "wildcard",
          "conditionState": "none",
          "actionClass": "assume_role"
        },
        {
          "statementAlias": "t0",
          "effect": "allow",
          "principalClass": "wildcard",
          "conditionState": "none",
          "actionClass": "assume_role"
        }
      ]
    },
    "expectedFindings": {
      "roleAlias": "role_evidence",
      "capturedAt": 1000,
      "basis": "supplied_normalized_role_statements",
      "policySetState": "complete",
      "trustPolicyState": "complete",
      "permissionStatements": [
        {
          "policyAlias": "a",
          "statementAlias": "aa",
          "policyKind": "managed",
          "effect": "allow",
          "actionScope": "all",
          "resourceScope": "all",
          "conditionState": "none",
          "classification": "unrestricted_admin_scope"
        },
        {
          "policyAlias": "a",
          "statementAlias": "ab",
          "policyKind": "managed",
          "effect": "allow",
          "actionScope": "specific",
          "resourceScope": "specific",
          "conditionState": "present",
          "classification": "specific_or_conditioned_allow"
        },
        {
          "policyAlias": "b",
          "statementAlias": "ba",
          "policyKind": "inline",
          "effect": "allow",
          "actionScope": "unknown",
          "resourceScope": "specific",
          "conditionState": "present",
          "classification": "unverified"
        },
        {
          "policyAlias": "c",
          "statementAlias": "ca",
          "policyKind": "inline",
          "effect": "deny",
          "actionScope": "all",
          "resourceScope": "all",
          "conditionState": "none",
          "classification": "deny_observation"
        },
        {
          "policyAlias": "d",
          "statementAlias": "da",
          "policyKind": "managed",
          "effect": "allow",
          "actionScope": "all",
          "resourceScope": "specific",
          "conditionState": "none",
          "classification": "broad_action_scope"
        },
        {
          "policyAlias": "e",
          "statementAlias": "ea",
          "policyKind": "inline",
          "effect": "allow",
          "actionScope": "specific",
          "resourceScope": "all",
          "conditionState": "present",
          "classification": "conditional_wildcard_resource"
        }
      ],
      "trustStatements": [
        {
          "statementAlias": "t0",
          "effect": "allow",
          "principalClass": "wildcard",
          "conditionState": "none",
          "actionClass": "assume_role",
          "classification": "unrestricted_wildcard_trust"
        },
        {
          "statementAlias": "t1",
          "effect": "deny",
          "principalClass": "wildcard",
          "conditionState": "none",
          "actionClass": "assume_role",
          "classification": "deny_observation"
        },
        {
          "statementAlias": "t2",
          "effect": "allow",
          "principalClass": "service",
          "conditionState": "present",
          "actionClass": "assume_role",
          "classification": "scoped_trust"
        },
        {
          "statementAlias": "t3",
          "effect": "allow",
          "principalClass": "wildcard",
          "conditionState": "unknown",
          "actionClass": "assume_role",
          "classification": "unverified"
        }
      ],
      "counts": {
        "permissionStatementCount": 6,
        "allowStatementCount": 5,
        "denyStatementCount": 1,
        "unknownEffectStatementCount": 0,
        "comparableAllowStatementCount": 4,
        "broadAllowStatementCount": 3,
        "unrestrictedAdminAllowCount": 1,
        "conditionalAdminAllowCount": 0,
        "serviceWildcardAllowCount": 0,
        "wildcardResourceAllowCount": 1,
        "unverifiedPermissionCount": 1,
        "trustStatementCount": 4,
        "unrestrictedWildcardTrustCount": 1,
        "conditionalWildcardTrustCount": 0,
        "denyTrustStatementCount": 1,
        "unverifiedTrustCount": 1
      },
      "broadAllowSharePercent": 75,
      "permissionObservationCoverage": 0.8333333333333334,
      "scoreStatus": "unknown_permission_facts",
      "dataQuality": "partial"
    }
  }
];

export const legacyNames = ["aws_iam_role_permission_blast_radius"];
