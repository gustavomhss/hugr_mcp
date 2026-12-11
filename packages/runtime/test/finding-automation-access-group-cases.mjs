// Hand-computed synthetic observations and expected results, shared by the
// candidate transport tests and final production installation matrix.
// Expected findings are literals; no analyzer is imported to construct them.
export const scoredCases = [
  {
    "name": "aws_guardduty_finding_detail_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "sourceState": "partial",
      "basis": "supplied_guardduty_finding_details",
      "minimumSeverity": 7,
      "rows": [
        {
          "alias": "unknown",
          "severity": null,
          "typeAlias": "activity",
          "resourceTypeAlias": null,
          "updatedAt": null
        },
        {
          "alias": "low",
          "severity": 3,
          "typeAlias": "low_type",
          "resourceTypeAlias": "compute",
          "updatedAt": 1000
        },
        {
          "alias": "high",
          "severity": 8,
          "typeAlias": "activity",
          "resourceTypeAlias": "compute",
          "updatedAt": 900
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
        "sourceState": "partial",
        "basis": "supplied_guardduty_finding_details",
        "minimumSeverity": 7,
        "rows": [
          {
            "alias": "high",
            "severity": 8,
            "typeAlias": "activity",
            "resourceTypeAlias": "compute",
            "updatedAt": 900,
            "thresholdCheck": "at_or_above",
            "updateAgeSeconds": 100
          },
          {
            "alias": "low",
            "severity": 3,
            "typeAlias": "low_type",
            "resourceTypeAlias": "compute",
            "updatedAt": 1000,
            "thresholdCheck": "below",
            "updateAgeSeconds": 0
          },
          {
            "alias": "unknown",
            "severity": null,
            "typeAlias": "activity",
            "resourceTypeAlias": null,
            "updatedAt": null,
            "thresholdCheck": "unknown",
            "updateAgeSeconds": null
          }
        ],
        "counts": {
          "selected": 3,
          "severityKnown": 2,
          "atOrAboveThreshold": 1,
          "belowThreshold": 1,
          "severityUnknown": 1,
          "typeKnown": 3,
          "typeUnknown": 0,
          "resourceTypeKnown": 2,
          "resourceTypeUnknown": 1,
          "updatedAtKnown": 2,
          "updatedAtUnknown": 1,
          "fullyObserved": 2
        },
        "typeGroups": [
          {
            "alias": "activity",
            "selected": 2,
            "atOrAboveThreshold": 1,
            "belowThreshold": 0,
            "severityUnknown": 1
          },
          {
            "alias": "low_type",
            "selected": 1,
            "atOrAboveThreshold": 0,
            "belowThreshold": 1,
            "severityUnknown": 0
          }
        ],
        "resourceTypeGroups": [
          {
            "alias": "compute",
            "selected": 2,
            "atOrAboveThreshold": 1,
            "belowThreshold": 1,
            "severityUnknown": 0
          }
        ],
        "severityCoverageFraction": 0.6666666666666666,
        "thresholdSharePercent": 50
      }
    }
  },
  {
    "name": "pd_incident_automation_definition_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_explicit_service_associations",
      "incidentAlias": "incident_a",
      "incidentServiceAlias": "service_a",
      "incidentSourceState": "complete",
      "actionSourceState": "partial",
      "workflowSourceState": "complete",
      "recencyThresholdSeconds": 100,
      "actions": [
        {
          "alias": "unknown_action",
          "serviceAliases": null,
          "kind": "script",
          "runnerAssignment": "unknown",
          "lastRunAt": null
        },
        {
          "alias": "matched_action",
          "serviceAliases": [
            "service_b",
            "service_a"
          ],
          "kind": "process_automation",
          "runnerAssignment": "assigned",
          "lastRunAt": 900
        }
      ],
      "workflows": [
        {
          "alias": "other_workflow",
          "serviceAliases": [
            "service_b"
          ],
          "updatedAt": 800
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
        "basis": "supplied_explicit_service_associations",
        "incidentAlias": "incident_a",
        "incidentServiceAlias": "service_a",
        "incidentSourceState": "complete",
        "actionSourceState": "partial",
        "workflowSourceState": "complete",
        "recencyThresholdSeconds": 100,
        "actions": [
          {
            "alias": "matched_action",
            "serviceAliases": [
              "service_a",
              "service_b"
            ],
            "kind": "process_automation",
            "runnerAssignment": "assigned",
            "lastRunAt": 900,
            "association": "matches",
            "lastRunAgeSeconds": 100,
            "recordedRunRecency": "within_threshold"
          },
          {
            "alias": "unknown_action",
            "serviceAliases": null,
            "kind": "script",
            "runnerAssignment": "unknown",
            "lastRunAt": null,
            "association": "unknown",
            "lastRunAgeSeconds": null,
            "recordedRunRecency": "unknown"
          }
        ],
        "workflows": [
          {
            "alias": "other_workflow",
            "serviceAliases": [
              "service_b"
            ],
            "updatedAt": 800,
            "association": "other",
            "updateAgeSeconds": 200,
            "definitionUpdateRecency": "older"
          }
        ],
        "counts": {
          "selectedDefinitions": 3,
          "comparableDefinitions": 2,
          "matchingDefinitions": 1,
          "otherDefinitions": 1,
          "unknownAssociationDefinitions": 1,
          "matchingActions": 1,
          "matchingWorkflows": 0,
          "matchingActionsRunnerAssigned": 1,
          "matchingActionsRunnerUnassigned": 0,
          "matchingActionsRunnerUnknown": 0,
          "knownActionRunTimes": 1,
          "knownWorkflowUpdateTimes": 1
        },
        "coverage": {
          "state": "partial",
          "comparableDefinitionFraction": 0.6666666666666666
        },
        "matchedDefinitionSharePercent": 50
      }
    }
  },
  {
    "name": "vercel_access_group_assignment_comparison_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_same_team_access_group_assignments",
      "sourceGroupAlias": "source_group",
      "targetGroupAlias": "target_group",
      "source": {
        "members": {
          "state": "complete",
          "records": [
            {
              "alias": "member_source",
              "roleAlias": null
            },
            {
              "alias": "member_same",
              "roleAlias": "role_a"
            },
            {
              "alias": "member_change",
              "roleAlias": "role_a"
            }
          ]
        },
        "projects": {
          "state": "partial",
          "records": [
            {
              "alias": "project_source",
              "roleAlias": null
            }
          ]
        }
      },
      "target": {
        "members": {
          "state": "partial",
          "records": [
            {
              "alias": "member_target",
              "roleAlias": "role_c"
            },
            {
              "alias": "member_same",
              "roleAlias": "role_a"
            },
            {
              "alias": "member_change",
              "roleAlias": "role_b"
            }
          ]
        },
        "projects": {
          "state": "complete",
          "records": []
        }
      }
    },
    "expected": {
      "decision": {
        "score": 75,
        "confidence": 0.8
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 1000,
        "basis": "supplied_same_team_access_group_assignments",
        "sourceGroupAlias": "source_group",
        "targetGroupAlias": "target_group",
        "source": {
          "members": {
            "state": "complete",
            "records": [
              {
                "alias": "member_change",
                "roleAlias": "role_a"
              },
              {
                "alias": "member_same",
                "roleAlias": "role_a"
              },
              {
                "alias": "member_source",
                "roleAlias": null
              }
            ]
          },
          "projects": {
            "state": "partial",
            "records": [
              {
                "alias": "project_source",
                "roleAlias": null
              }
            ]
          }
        },
        "target": {
          "members": {
            "state": "partial",
            "records": [
              {
                "alias": "member_change",
                "roleAlias": "role_b"
              },
              {
                "alias": "member_same",
                "roleAlias": "role_a"
              },
              {
                "alias": "member_target",
                "roleAlias": "role_c"
              }
            ]
          },
          "projects": {
            "state": "complete",
            "records": []
          }
        },
        "comparisons": {
          "members": [
            {
              "alias": "member_change",
              "sourcePresence": "present",
              "targetPresence": "present",
              "sourceRoleAlias": "role_a",
              "targetRoleAlias": "role_b",
              "relation": "different_role",
              "reason": "known_role_labels"
            },
            {
              "alias": "member_same",
              "sourcePresence": "present",
              "targetPresence": "present",
              "sourceRoleAlias": "role_a",
              "targetRoleAlias": "role_a",
              "relation": "same_role",
              "reason": "known_role_labels"
            },
            {
              "alias": "member_source",
              "sourcePresence": "present",
              "targetPresence": "unknown",
              "sourceRoleAlias": null,
              "targetRoleAlias": null,
              "relation": "inconclusive",
              "reason": "missing_membership_observation"
            },
            {
              "alias": "member_target",
              "sourcePresence": "absent",
              "targetPresence": "present",
              "sourceRoleAlias": null,
              "targetRoleAlias": "role_c",
              "relation": "target_only",
              "reason": "absent_from_complete_source"
            }
          ],
          "projects": [
            {
              "alias": "project_source",
              "sourcePresence": "present",
              "targetPresence": "absent",
              "sourceRoleAlias": null,
              "targetRoleAlias": null,
              "relation": "source_only",
              "reason": "absent_from_complete_target"
            }
          ]
        },
        "counts": {
          "memberRows": 4,
          "projectRows": 1,
          "observedRows": 5,
          "comparable": 4,
          "sameRole": 1,
          "differentRole": 1,
          "sourceOnly": 1,
          "targetOnly": 1,
          "inconclusive": 1
        },
        "differenceSharePercent": 75,
        "comparisonFraction": 0.8
      }
    }
  }
];
export const unscoredCases = [
  {
    "name": "aws_guardduty_finding_detail_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "sourceState": "partial",
      "basis": "supplied_guardduty_finding_details",
      "minimumSeverity": 7,
      "rows": [
        {
          "alias": "unknown",
          "severity": null,
          "typeAlias": "activity",
          "resourceTypeAlias": "compute",
          "updatedAt": 900
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "sourceState": "partial",
      "basis": "supplied_guardduty_finding_details",
      "minimumSeverity": 7,
      "rows": [
        {
          "alias": "unknown",
          "severity": null,
          "typeAlias": "activity",
          "resourceTypeAlias": "compute",
          "updatedAt": 900,
          "thresholdCheck": "unknown",
          "updateAgeSeconds": 100
        }
      ],
      "counts": {
        "selected": 1,
        "severityKnown": 0,
        "atOrAboveThreshold": 0,
        "belowThreshold": 0,
        "severityUnknown": 1,
        "typeKnown": 1,
        "typeUnknown": 0,
        "resourceTypeKnown": 1,
        "resourceTypeUnknown": 0,
        "updatedAtKnown": 1,
        "updatedAtUnknown": 0,
        "fullyObserved": 0
      },
      "typeGroups": [
        {
          "alias": "activity",
          "selected": 1,
          "atOrAboveThreshold": 0,
          "belowThreshold": 0,
          "severityUnknown": 1
        }
      ],
      "resourceTypeGroups": [
        {
          "alias": "compute",
          "selected": 1,
          "atOrAboveThreshold": 0,
          "belowThreshold": 0,
          "severityUnknown": 1
        }
      ],
      "severityCoverageFraction": 0,
      "thresholdSharePercent": null
    }
  },
  {
    "name": "pd_incident_automation_definition_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_explicit_service_associations",
      "incidentAlias": "incident_a",
      "incidentServiceAlias": null,
      "incidentSourceState": "unavailable",
      "actionSourceState": "partial",
      "workflowSourceState": "complete",
      "recencyThresholdSeconds": 100,
      "actions": [
        {
          "alias": "unknown_action",
          "serviceAliases": null,
          "kind": "script",
          "runnerAssignment": "unknown",
          "lastRunAt": null
        },
        {
          "alias": "matched_action",
          "serviceAliases": [
            "service_b",
            "service_a"
          ],
          "kind": "process_automation",
          "runnerAssignment": "assigned",
          "lastRunAt": 900
        }
      ],
      "workflows": [
        {
          "alias": "other_workflow",
          "serviceAliases": [
            "service_b"
          ],
          "updatedAt": 800
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_explicit_service_associations",
      "incidentAlias": "incident_a",
      "incidentServiceAlias": null,
      "incidentSourceState": "unavailable",
      "actionSourceState": "partial",
      "workflowSourceState": "complete",
      "recencyThresholdSeconds": 100,
      "actions": [
        {
          "alias": "matched_action",
          "serviceAliases": [
            "service_a",
            "service_b"
          ],
          "kind": "process_automation",
          "runnerAssignment": "assigned",
          "lastRunAt": 900,
          "association": "unknown",
          "lastRunAgeSeconds": 100,
          "recordedRunRecency": "within_threshold"
        },
        {
          "alias": "unknown_action",
          "serviceAliases": null,
          "kind": "script",
          "runnerAssignment": "unknown",
          "lastRunAt": null,
          "association": "unknown",
          "lastRunAgeSeconds": null,
          "recordedRunRecency": "unknown"
        }
      ],
      "workflows": [
        {
          "alias": "other_workflow",
          "serviceAliases": [
            "service_b"
          ],
          "updatedAt": 800,
          "association": "unknown",
          "updateAgeSeconds": 200,
          "definitionUpdateRecency": "older"
        }
      ],
      "counts": {
        "selectedDefinitions": 3,
        "comparableDefinitions": 0,
        "matchingDefinitions": 0,
        "otherDefinitions": 0,
        "unknownAssociationDefinitions": 3,
        "matchingActions": 0,
        "matchingWorkflows": 0,
        "matchingActionsRunnerAssigned": 0,
        "matchingActionsRunnerUnassigned": 0,
        "matchingActionsRunnerUnknown": 0,
        "knownActionRunTimes": 1,
        "knownWorkflowUpdateTimes": 1
      },
      "coverage": {
        "state": "partial",
        "comparableDefinitionFraction": 0
      },
      "matchedDefinitionSharePercent": null
    }
  },
  {
    "name": "vercel_access_group_assignment_comparison_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_same_team_access_group_assignments",
      "sourceGroupAlias": "source_group",
      "targetGroupAlias": "target_group",
      "source": {
        "members": {
          "state": "partial",
          "records": [
            {
              "alias": "member",
              "roleAlias": "role_a"
            }
          ]
        },
        "projects": {
          "state": "complete",
          "records": []
        }
      },
      "target": {
        "members": {
          "state": "unavailable",
          "records": []
        },
        "projects": {
          "state": "complete",
          "records": []
        }
      }
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "basis": "supplied_same_team_access_group_assignments",
      "sourceGroupAlias": "source_group",
      "targetGroupAlias": "target_group",
      "source": {
        "members": {
          "state": "partial",
          "records": [
            {
              "alias": "member",
              "roleAlias": "role_a"
            }
          ]
        },
        "projects": {
          "state": "complete",
          "records": []
        }
      },
      "target": {
        "members": {
          "state": "unavailable",
          "records": []
        },
        "projects": {
          "state": "complete",
          "records": []
        }
      },
      "comparisons": {
        "members": [
          {
            "alias": "member",
            "sourcePresence": "present",
            "targetPresence": "unknown",
            "sourceRoleAlias": "role_a",
            "targetRoleAlias": null,
            "relation": "inconclusive",
            "reason": "missing_membership_observation"
          }
        ],
        "projects": []
      },
      "counts": {
        "memberRows": 1,
        "projectRows": 0,
        "observedRows": 1,
        "comparable": 0,
        "sameRole": 0,
        "differentRole": 0,
        "sourceOnly": 0,
        "targetOnly": 0,
        "inconclusive": 1
      },
      "differenceSharePercent": null,
      "comparisonFraction": 0
    }
  }
];
export const legacyNames = [
  "aws_security_guardduty_finding_details",
  "pd_incident_automation_triage",
  "vercel_access_group_restructure_audit"
];
