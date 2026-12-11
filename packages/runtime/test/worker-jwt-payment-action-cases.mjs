// Hand-computed synthetic observations and expected results, shared by the
// candidate transport tests and final production installation matrix.
// Expected findings are literals; no analyzer is imported to construct them.
export const scoredCases = [
  {
    "name": "cf_worker_binding_target_snapshot",
    "args": {
      "scopeAlias": "sample",
      "workerAlias": "worker",
      "capturedAt": 1000,
      "basis": "supplied_worker_binding_target_observations",
      "bindingsState": "complete",
      "lookupsState": "complete",
      "bindings": [
        {
          "alias": "c",
          "kind": "kv_namespace",
          "reference": {
            "state": "known",
            "alias": "kv_missing"
          }
        },
        {
          "alias": "b",
          "kind": "d1",
          "reference": {
            "state": "known",
            "alias": "db_b"
          }
        },
        {
          "alias": "a",
          "kind": "d1",
          "reference": {
            "state": "known",
            "alias": "db_a"
          }
        }
      ],
      "lookups": [
        {
          "alias": "unused",
          "kind": "kv_namespace",
          "requestedTargetAlias": "kv_other",
          "outcome": "found",
          "returnedKind": "kv_namespace",
          "returnedTargetAlias": "kv_other"
        },
        {
          "alias": "lookup_b",
          "kind": "d1",
          "requestedTargetAlias": "db_b",
          "outcome": "not_found",
          "returnedKind": null,
          "returnedTargetAlias": null
        },
        {
          "alias": "lookup_a",
          "kind": "d1",
          "requestedTargetAlias": "db_a",
          "outcome": "found",
          "returnedKind": "d1",
          "returnedTargetAlias": "db_a"
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 0.6666666666666666
      },
      "findings": {
        "scopeAlias": "sample",
        "workerAlias": "worker",
        "capturedAt": 1000,
        "basis": "supplied_worker_binding_target_observations",
        "bindingsState": "complete",
        "lookupsState": "complete",
        "bindings": [
          {
            "alias": "a",
            "kind": "d1",
            "reference": {
              "state": "known",
              "alias": "db_a"
            },
            "lookupAlias": "lookup_a",
            "classification": "matched",
            "reason": "matching_observation"
          },
          {
            "alias": "b",
            "kind": "d1",
            "reference": {
              "state": "known",
              "alias": "db_b"
            },
            "lookupAlias": "lookup_b",
            "classification": "target_not_found",
            "reason": "reported_not_found"
          },
          {
            "alias": "c",
            "kind": "kv_namespace",
            "reference": {
              "state": "known",
              "alias": "kv_missing"
            },
            "lookupAlias": null,
            "classification": "inconclusive",
            "reason": "lookup_not_supplied"
          }
        ],
        "lookups": [
          {
            "alias": "lookup_a",
            "kind": "d1",
            "requestedTargetAlias": "db_a",
            "outcome": "found",
            "returnedKind": "d1",
            "returnedTargetAlias": "db_a",
            "bindingIndexes": [
              0
            ]
          },
          {
            "alias": "lookup_b",
            "kind": "d1",
            "requestedTargetAlias": "db_b",
            "outcome": "not_found",
            "returnedKind": null,
            "returnedTargetAlias": null,
            "bindingIndexes": [
              1
            ]
          },
          {
            "alias": "unused",
            "kind": "kv_namespace",
            "requestedTargetAlias": "kv_other",
            "outcome": "found",
            "returnedKind": "kv_namespace",
            "returnedTargetAlias": "kv_other",
            "bindingIndexes": []
          }
        ],
        "counts": {
          "selectedBindings": 3,
          "supportedBindings": 3,
          "notApplicableBindings": 0,
          "unknownKindBindings": 0,
          "matchedBindings": 1,
          "missingReferenceBindings": 0,
          "notFoundBindings": 1,
          "mismatchedBindings": 0,
          "inconclusiveBindings": 1,
          "determinateBindings": 2,
          "discrepancyBindings": 1,
          "suppliedLookups": 3,
          "usedLookups": 2,
          "unusedLookups": 1
        },
        "comparisonFraction": 0.6666666666666666,
        "discrepancySharePercent": 50
      }
    }
  },
  {
    "name": "supabase_jwt_configuration_inventory_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_jwt_configuration_inventory",
      "postgrest": {
        "state": "complete",
        "legacySecretConfigured": false,
        "signingKeyReference": "present"
      },
      "functions": {
        "state": "partial",
        "records": [
          {
            "alias": "c_unknown",
            "verifyJwt": null
          },
          {
            "alias": "b_disabled",
            "verifyJwt": false
          },
          {
            "alias": "a_enabled",
            "verifyJwt": true
          }
        ]
      },
      "secrets": {
        "state": "complete",
        "nameRuleAlias": "jwt_name_rule",
        "records": [
          {
            "alias": "c_unknown",
            "nameMatchesRule": null
          },
          {
            "alias": "b_other",
            "nameMatchesRule": false
          },
          {
            "alias": "a_match",
            "nameMatchesRule": true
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
        "capturedAt": 1000,
        "basis": "supplied_jwt_configuration_inventory",
        "postgrest": {
          "state": "complete",
          "legacySecretConfigured": false,
          "signingKeyReference": "present"
        },
        "functions": {
          "state": "partial",
          "records": [
            {
              "alias": "a_enabled",
              "verifyJwt": true
            },
            {
              "alias": "b_disabled",
              "verifyJwt": false
            },
            {
              "alias": "c_unknown",
              "verifyJwt": null
            }
          ]
        },
        "secrets": {
          "state": "complete",
          "nameRuleAlias": "jwt_name_rule",
          "records": [
            {
              "alias": "a_match",
              "nameMatchesRule": true
            },
            {
              "alias": "b_other",
              "nameMatchesRule": false
            },
            {
              "alias": "c_unknown",
              "nameMatchesRule": null
            }
          ]
        },
        "counts": {
          "selectedFunctions": 3,
          "knownVerificationFlags": 2,
          "verificationEnabled": 1,
          "verificationDisabled": 1,
          "verificationUnknown": 1,
          "selectedSecrets": 3,
          "knownNameClassifications": 2,
          "nameRuleMatches": 1,
          "nameRuleNonmatches": 1,
          "nameClassificationUnknown": 1
        },
        "coverage": {
          "state": "partial",
          "knownFunctionFlagFraction": 0.6666666666666666
        },
        "functionVerificationSharePercent": 50
      }
    }
  },
  {
    "name": "stripe_payment_action_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "selectionState": "partial",
      "basis": "supplied_payment_action_observations",
      "rows": [
        {
          "alias": "c_unknown",
          "status": "requires_action",
          "nextAction": {
            "kind": "unknown"
          },
          "paymentMethod": {
            "kind": "unknown"
          }
        },
        {
          "alias": "b_sdk",
          "status": "requires_action",
          "nextAction": {
            "kind": "use_stripe_sdk",
            "sdkPayload": "absent"
          },
          "paymentMethod": {
            "kind": "card",
            "threeDsSupported": false
          }
        },
        {
          "alias": "a_redirect",
          "status": "requires_action",
          "nextAction": {
            "kind": "redirect_to_url",
            "redirectUrl": "present",
            "returnUrl": "absent"
          },
          "paymentMethod": {
            "kind": "card",
            "threeDsSupported": true
          }
        }
      ]
    },
    "expected": {
      "decision": {
        "score": 50,
        "confidence": 0.6666666666666666
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 1000,
        "selectionState": "partial",
        "basis": "supplied_payment_action_observations",
        "rows": [
          {
            "alias": "a_redirect",
            "status": "requires_action",
            "nextAction": {
              "kind": "redirect_to_url",
              "redirectUrl": "present",
              "returnUrl": "absent"
            },
            "paymentMethod": {
              "kind": "card",
              "threeDsSupported": true
            },
            "actionEvidence": "present",
            "reason": "redirect_url_presence"
          },
          {
            "alias": "b_sdk",
            "status": "requires_action",
            "nextAction": {
              "kind": "use_stripe_sdk",
              "sdkPayload": "absent"
            },
            "paymentMethod": {
              "kind": "card",
              "threeDsSupported": false
            },
            "actionEvidence": "absent",
            "reason": "sdk_payload_presence"
          },
          {
            "alias": "c_unknown",
            "status": "requires_action",
            "nextAction": {
              "kind": "unknown"
            },
            "paymentMethod": {
              "kind": "unknown"
            },
            "actionEvidence": "unknown",
            "reason": "unknown_action_type"
          }
        ],
        "counts": {
          "selectedIntents": 3,
          "requiresAction": 3,
          "otherStatus": 0,
          "unknownStatus": 0,
          "presentActionMaterial": 1,
          "absentActionMaterial": 1,
          "unknownActionMaterial": 1,
          "notApplicable": 0,
          "comparableActionMaterial": 2,
          "eligibleOrUnknown": 3,
          "cardSupported": 1,
          "cardUnsupported": 1,
          "cardSupportUnknown": 0,
          "nonCardMethods": 0,
          "noPaymentMethod": 0,
          "unknownPaymentMethod": 1
        },
        "coverage": {
          "state": "partial",
          "actionResolutionFraction": 0.6666666666666666
        },
        "missingActionMaterialSharePercent": 50
      }
    }
  }
];
export const unscoredCases = [
  {
    "name": "cf_worker_binding_target_snapshot",
    "args": {
      "scopeAlias": "sample",
      "workerAlias": "worker",
      "capturedAt": 1000,
      "basis": "supplied_worker_binding_target_observations",
      "bindingsState": "complete",
      "lookupsState": "partial",
      "bindings": [
        {
          "alias": "c",
          "kind": "kv_namespace",
          "reference": {
            "state": "known",
            "alias": "kv_missing"
          }
        },
        {
          "alias": "b",
          "kind": "d1",
          "reference": {
            "state": "known",
            "alias": "db_b"
          }
        },
        {
          "alias": "a",
          "kind": "d1",
          "reference": {
            "state": "known",
            "alias": "db_a"
          }
        }
      ],
      "lookups": [
        {
          "alias": "unused",
          "kind": "kv_namespace",
          "requestedTargetAlias": "kv_other",
          "outcome": "found",
          "returnedKind": "kv_namespace",
          "returnedTargetAlias": "kv_other"
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "workerAlias": "worker",
      "capturedAt": 1000,
      "basis": "supplied_worker_binding_target_observations",
      "bindingsState": "complete",
      "lookupsState": "partial",
      "bindings": [
        {
          "alias": "a",
          "kind": "d1",
          "reference": {
            "state": "known",
            "alias": "db_a"
          },
          "lookupAlias": null,
          "classification": "inconclusive",
          "reason": "lookup_not_supplied"
        },
        {
          "alias": "b",
          "kind": "d1",
          "reference": {
            "state": "known",
            "alias": "db_b"
          },
          "lookupAlias": null,
          "classification": "inconclusive",
          "reason": "lookup_not_supplied"
        },
        {
          "alias": "c",
          "kind": "kv_namespace",
          "reference": {
            "state": "known",
            "alias": "kv_missing"
          },
          "lookupAlias": null,
          "classification": "inconclusive",
          "reason": "lookup_not_supplied"
        }
      ],
      "lookups": [
        {
          "alias": "unused",
          "kind": "kv_namespace",
          "requestedTargetAlias": "kv_other",
          "outcome": "found",
          "returnedKind": "kv_namespace",
          "returnedTargetAlias": "kv_other",
          "bindingIndexes": []
        }
      ],
      "counts": {
        "selectedBindings": 3,
        "supportedBindings": 3,
        "notApplicableBindings": 0,
        "unknownKindBindings": 0,
        "matchedBindings": 0,
        "missingReferenceBindings": 0,
        "notFoundBindings": 0,
        "mismatchedBindings": 0,
        "inconclusiveBindings": 3,
        "determinateBindings": 0,
        "discrepancyBindings": 0,
        "suppliedLookups": 1,
        "usedLookups": 0,
        "unusedLookups": 1
      },
      "comparisonFraction": 0,
      "discrepancySharePercent": null
    }
  },
  {
    "name": "supabase_jwt_configuration_inventory_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_jwt_configuration_inventory",
      "postgrest": {
        "state": "complete",
        "legacySecretConfigured": false,
        "signingKeyReference": "present"
      },
      "functions": {
        "state": "partial",
        "records": [
          {
            "alias": "c_unknown",
            "verifyJwt": null
          }
        ]
      },
      "secrets": {
        "state": "complete",
        "nameRuleAlias": "jwt_name_rule",
        "records": [
          {
            "alias": "c_unknown",
            "nameMatchesRule": null
          },
          {
            "alias": "b_other",
            "nameMatchesRule": false
          },
          {
            "alias": "a_match",
            "nameMatchesRule": true
          }
        ]
      }
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_jwt_configuration_inventory",
      "postgrest": {
        "state": "complete",
        "legacySecretConfigured": false,
        "signingKeyReference": "present"
      },
      "functions": {
        "state": "partial",
        "records": [
          {
            "alias": "c_unknown",
            "verifyJwt": null
          }
        ]
      },
      "secrets": {
        "state": "complete",
        "nameRuleAlias": "jwt_name_rule",
        "records": [
          {
            "alias": "a_match",
            "nameMatchesRule": true
          },
          {
            "alias": "b_other",
            "nameMatchesRule": false
          },
          {
            "alias": "c_unknown",
            "nameMatchesRule": null
          }
        ]
      },
      "counts": {
        "selectedFunctions": 1,
        "knownVerificationFlags": 0,
        "verificationEnabled": 0,
        "verificationDisabled": 0,
        "verificationUnknown": 1,
        "selectedSecrets": 3,
        "knownNameClassifications": 2,
        "nameRuleMatches": 1,
        "nameRuleNonmatches": 1,
        "nameClassificationUnknown": 1
      },
      "coverage": {
        "state": "partial",
        "knownFunctionFlagFraction": 0
      },
      "functionVerificationSharePercent": null
    }
  },
  {
    "name": "stripe_payment_action_evidence_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "selectionState": "partial",
      "basis": "supplied_payment_action_observations",
      "rows": [
        {
          "alias": "unknown_action",
          "status": "requires_action",
          "nextAction": {
            "kind": "redirect_to_url",
            "redirectUrl": "unknown",
            "returnUrl": "present"
          },
          "paymentMethod": {
            "kind": "card",
            "threeDsSupported": false
          }
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "selectionState": "partial",
      "basis": "supplied_payment_action_observations",
      "rows": [
        {
          "alias": "unknown_action",
          "status": "requires_action",
          "nextAction": {
            "kind": "redirect_to_url",
            "redirectUrl": "unknown",
            "returnUrl": "present"
          },
          "paymentMethod": {
            "kind": "card",
            "threeDsSupported": false
          },
          "actionEvidence": "unknown",
          "reason": "redirect_url_presence"
        }
      ],
      "counts": {
        "selectedIntents": 1,
        "requiresAction": 1,
        "otherStatus": 0,
        "unknownStatus": 0,
        "presentActionMaterial": 0,
        "absentActionMaterial": 0,
        "unknownActionMaterial": 1,
        "notApplicable": 0,
        "comparableActionMaterial": 0,
        "eligibleOrUnknown": 1,
        "cardSupported": 0,
        "cardUnsupported": 1,
        "cardSupportUnknown": 0,
        "nonCardMethods": 0,
        "noPaymentMethod": 0,
        "unknownPaymentMethod": 0
      },
      "coverage": {
        "state": "partial",
        "actionResolutionFraction": 0
      },
      "missingActionMaterialSharePercent": null
    }
  }
];
export const legacyNames = [
  "cf_worker_dependency_diagnosis",
  "supabase_jwt_rotation_scope",
  "stripe_payment_3ds_diagnosis"
];
