// Complete literal expectations authored independently from the frozen contract.
export const firewallScoredCase = {
  "name": "vercel_firewall_control_comparison_snapshot",
  "args": {
    "scopeAlias": "scope",
    "teamAlias": "team",
    "projectAlias": "project",
    "capturedAt": 1000,
    "basis": "supplied_firewall_control_expectations",
    "expectations": {
      "attackMode": "enabled",
      "firewall": "disabled",
      "managedRuleset": "enabled"
    },
    "attackMode": {
      "state": "partial",
      "outcome": "found",
      "returnedTeamAlias": "team",
      "returnedProjectAlias": "project",
      "enabled": false,
      "enabledAt": 1100,
      "disabledAt": null
    },
    "configuration": {
      "state": "complete",
      "outcome": "found",
      "returnedTeamAlias": "team",
      "returnedProjectAlias": "project",
      "configAlias": "config",
      "firewallEnabled": false,
      "managedRulesetEnabled": null,
      "updatedAt": 950
    },
    "rules": {
      "state": "partial",
      "teamAlias": "wrong_team",
      "projectAlias": null,
      "records": [
        {
          "alias": "f",
          "nameAlias": "name_f",
          "conditionAlias": "condition_f",
          "action": "log",
          "active": null
        },
        {
          "alias": "c",
          "nameAlias": null,
          "conditionAlias": null,
          "action": "unknown",
          "active": null
        },
        {
          "alias": "a",
          "nameAlias": "name_a",
          "conditionAlias": "condition_a",
          "action": "block",
          "active": true
        },
        {
          "alias": "e",
          "nameAlias": "name_e",
          "conditionAlias": "condition_e",
          "action": "challenge",
          "active": false
        },
        {
          "alias": "b",
          "nameAlias": "name_b",
          "conditionAlias": "condition_b",
          "action": "allow",
          "active": false
        },
        {
          "alias": "d",
          "nameAlias": "name_a",
          "conditionAlias": "condition_a",
          "action": "other",
          "active": true
        }
      ]
    },
    "bypasses": {
      "state": "partial",
      "teamAlias": "team",
      "projectAlias": "project",
      "records": [
        {
          "alias": "c",
          "targetAlias": null,
          "action": "log",
          "noteAlias": "note_c",
          "createdAt": null
        },
        {
          "alias": "f",
          "targetAlias": "target_f",
          "action": "challenge",
          "noteAlias": "note_f",
          "createdAt": 1200
        },
        {
          "alias": "b",
          "targetAlias": "same_target",
          "action": "unknown",
          "noteAlias": null,
          "createdAt": 1100
        },
        {
          "alias": "e",
          "targetAlias": "target_e",
          "action": "block",
          "noteAlias": "note_e",
          "createdAt": 900
        },
        {
          "alias": "a",
          "targetAlias": "same_target",
          "action": "allow",
          "noteAlias": "note_a",
          "createdAt": 100
        },
        {
          "alias": "d",
          "targetAlias": "target_d",
          "action": "other",
          "noteAlias": "note_d",
          "createdAt": 1000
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
      "teamAlias": "team",
      "projectAlias": "project",
      "capturedAt": 1000,
      "basis": "supplied_firewall_control_expectations",
      "expectations": {
        "attackMode": "enabled",
        "firewall": "disabled",
        "managedRuleset": "enabled"
      },
      "attackMode": {
        "state": "partial",
        "outcome": "found",
        "returnedTeamAlias": "team",
        "returnedProjectAlias": "project",
        "enabled": false,
        "enabledAt": 1100,
        "disabledAt": null,
        "teamIdentity": "matched",
        "projectIdentity": "matched",
        "enabledOffsetSeconds": 100,
        "disabledOffsetSeconds": null
      },
      "configuration": {
        "state": "complete",
        "outcome": "found",
        "returnedTeamAlias": "team",
        "returnedProjectAlias": "project",
        "configAlias": "config",
        "firewallEnabled": false,
        "managedRulesetEnabled": null,
        "updatedAt": 950,
        "teamIdentity": "matched",
        "projectIdentity": "matched",
        "updatedOffsetSeconds": -50
      },
      "rules": {
        "state": "partial",
        "teamAlias": "wrong_team",
        "projectAlias": null,
        "records": [
          {
            "alias": "a",
            "nameAlias": "name_a",
            "conditionAlias": "condition_a",
            "action": "block",
            "active": true
          },
          {
            "alias": "b",
            "nameAlias": "name_b",
            "conditionAlias": "condition_b",
            "action": "allow",
            "active": false
          },
          {
            "alias": "c",
            "nameAlias": null,
            "conditionAlias": null,
            "action": "unknown",
            "active": null
          },
          {
            "alias": "d",
            "nameAlias": "name_a",
            "conditionAlias": "condition_a",
            "action": "other",
            "active": true
          },
          {
            "alias": "e",
            "nameAlias": "name_e",
            "conditionAlias": "condition_e",
            "action": "challenge",
            "active": false
          },
          {
            "alias": "f",
            "nameAlias": "name_f",
            "conditionAlias": "condition_f",
            "action": "log",
            "active": null
          }
        ],
        "scopeIdentity": "mismatch"
      },
      "bypasses": {
        "state": "partial",
        "teamAlias": "team",
        "projectAlias": "project",
        "records": [
          {
            "alias": "a",
            "targetAlias": "same_target",
            "action": "allow",
            "noteAlias": "note_a",
            "createdAt": 100,
            "createdOffsetSeconds": -900
          },
          {
            "alias": "b",
            "targetAlias": "same_target",
            "action": "unknown",
            "noteAlias": null,
            "createdAt": 1100,
            "createdOffsetSeconds": 100
          },
          {
            "alias": "c",
            "targetAlias": null,
            "action": "log",
            "noteAlias": "note_c",
            "createdAt": null,
            "createdOffsetSeconds": null
          },
          {
            "alias": "d",
            "targetAlias": "target_d",
            "action": "other",
            "noteAlias": "note_d",
            "createdAt": 1000,
            "createdOffsetSeconds": 0
          },
          {
            "alias": "e",
            "targetAlias": "target_e",
            "action": "block",
            "noteAlias": "note_e",
            "createdAt": 900,
            "createdOffsetSeconds": -100
          },
          {
            "alias": "f",
            "targetAlias": "target_f",
            "action": "challenge",
            "noteAlias": "note_f",
            "createdAt": 1200,
            "createdOffsetSeconds": 200
          }
        ],
        "scopeIdentity": "matched"
      },
      "comparisons": {
        "attackMode": {
          "comparison": "mismatch",
          "reason": "comparable"
        },
        "firewall": {
          "comparison": "match",
          "reason": "comparable"
        },
        "managedRuleset": {
          "comparison": "unknown",
          "reason": "value_unknown"
        }
      },
      "summary": {
        "requestedControls": 3,
        "comparableControls": 2,
        "matchingControls": 1,
        "differentControls": 1,
        "unknownControls": 1,
        "notRequestedControls": 0,
        "rules": 6,
        "activeRules": 2,
        "inactiveRules": 2,
        "unknownRuleActivity": 2,
        "bypassEntries": 6
      },
      "deviationSharePercent": 50,
      "comparisonCoverage": 0.6666666666666666,
      "dataQuality": "partial"
    }
  }
};
export const firewallUnscoredCase = {
  "name": "vercel_firewall_control_comparison_snapshot",
  "args": {
    "scopeAlias": "scope",
    "teamAlias": "team",
    "projectAlias": "project",
    "capturedAt": 1000,
    "basis": "supplied_firewall_control_expectations",
    "expectations": {
      "attackMode": "enabled",
      "firewall": "disabled",
      "managedRuleset": "enabled"
    },
    "attackMode": {
      "state": "partial",
      "outcome": "found",
      "returnedTeamAlias": null,
      "returnedProjectAlias": "wrong_project",
      "enabled": false,
      "enabledAt": 1100,
      "disabledAt": null
    },
    "configuration": {
      "state": "complete",
      "outcome": "found",
      "returnedTeamAlias": "wrong_team",
      "returnedProjectAlias": null,
      "configAlias": "config",
      "firewallEnabled": false,
      "managedRulesetEnabled": null,
      "updatedAt": 950
    },
    "rules": {
      "state": "partial",
      "teamAlias": "wrong_team",
      "projectAlias": null,
      "records": [
        {
          "alias": "f",
          "nameAlias": "name_f",
          "conditionAlias": "condition_f",
          "action": "log",
          "active": null
        },
        {
          "alias": "c",
          "nameAlias": null,
          "conditionAlias": null,
          "action": "unknown",
          "active": null
        },
        {
          "alias": "a",
          "nameAlias": "name_a",
          "conditionAlias": "condition_a",
          "action": "block",
          "active": true
        },
        {
          "alias": "e",
          "nameAlias": "name_e",
          "conditionAlias": "condition_e",
          "action": "challenge",
          "active": false
        },
        {
          "alias": "b",
          "nameAlias": "name_b",
          "conditionAlias": "condition_b",
          "action": "allow",
          "active": false
        },
        {
          "alias": "d",
          "nameAlias": "name_a",
          "conditionAlias": "condition_a",
          "action": "other",
          "active": true
        }
      ]
    },
    "bypasses": {
      "state": "partial",
      "teamAlias": "team",
      "projectAlias": "project",
      "records": [
        {
          "alias": "c",
          "targetAlias": null,
          "action": "log",
          "noteAlias": "note_c",
          "createdAt": null
        },
        {
          "alias": "f",
          "targetAlias": "target_f",
          "action": "challenge",
          "noteAlias": "note_f",
          "createdAt": 1200
        },
        {
          "alias": "b",
          "targetAlias": "same_target",
          "action": "unknown",
          "noteAlias": null,
          "createdAt": 1100
        },
        {
          "alias": "e",
          "targetAlias": "target_e",
          "action": "block",
          "noteAlias": "note_e",
          "createdAt": 900
        },
        {
          "alias": "a",
          "targetAlias": "same_target",
          "action": "allow",
          "noteAlias": "note_a",
          "createdAt": 100
        },
        {
          "alias": "d",
          "targetAlias": "target_d",
          "action": "other",
          "noteAlias": "note_d",
          "createdAt": 1000
        }
      ]
    }
  },
  "expectedFindings": {
    "scopeAlias": "scope",
    "teamAlias": "team",
    "projectAlias": "project",
    "capturedAt": 1000,
    "basis": "supplied_firewall_control_expectations",
    "expectations": {
      "attackMode": "enabled",
      "firewall": "disabled",
      "managedRuleset": "enabled"
    },
    "attackMode": {
      "state": "partial",
      "outcome": "found",
      "returnedTeamAlias": null,
      "returnedProjectAlias": "wrong_project",
      "enabled": false,
      "enabledAt": 1100,
      "disabledAt": null,
      "teamIdentity": "unknown",
      "projectIdentity": "mismatch",
      "enabledOffsetSeconds": 100,
      "disabledOffsetSeconds": null
    },
    "configuration": {
      "state": "complete",
      "outcome": "found",
      "returnedTeamAlias": "wrong_team",
      "returnedProjectAlias": null,
      "configAlias": "config",
      "firewallEnabled": false,
      "managedRulesetEnabled": null,
      "updatedAt": 950,
      "teamIdentity": "mismatch",
      "projectIdentity": "unknown",
      "updatedOffsetSeconds": -50
    },
    "rules": {
      "state": "partial",
      "teamAlias": "wrong_team",
      "projectAlias": null,
      "records": [
        {
          "alias": "a",
          "nameAlias": "name_a",
          "conditionAlias": "condition_a",
          "action": "block",
          "active": true
        },
        {
          "alias": "b",
          "nameAlias": "name_b",
          "conditionAlias": "condition_b",
          "action": "allow",
          "active": false
        },
        {
          "alias": "c",
          "nameAlias": null,
          "conditionAlias": null,
          "action": "unknown",
          "active": null
        },
        {
          "alias": "d",
          "nameAlias": "name_a",
          "conditionAlias": "condition_a",
          "action": "other",
          "active": true
        },
        {
          "alias": "e",
          "nameAlias": "name_e",
          "conditionAlias": "condition_e",
          "action": "challenge",
          "active": false
        },
        {
          "alias": "f",
          "nameAlias": "name_f",
          "conditionAlias": "condition_f",
          "action": "log",
          "active": null
        }
      ],
      "scopeIdentity": "mismatch"
    },
    "bypasses": {
      "state": "partial",
      "teamAlias": "team",
      "projectAlias": "project",
      "records": [
        {
          "alias": "a",
          "targetAlias": "same_target",
          "action": "allow",
          "noteAlias": "note_a",
          "createdAt": 100,
          "createdOffsetSeconds": -900
        },
        {
          "alias": "b",
          "targetAlias": "same_target",
          "action": "unknown",
          "noteAlias": null,
          "createdAt": 1100,
          "createdOffsetSeconds": 100
        },
        {
          "alias": "c",
          "targetAlias": null,
          "action": "log",
          "noteAlias": "note_c",
          "createdAt": null,
          "createdOffsetSeconds": null
        },
        {
          "alias": "d",
          "targetAlias": "target_d",
          "action": "other",
          "noteAlias": "note_d",
          "createdAt": 1000,
          "createdOffsetSeconds": 0
        },
        {
          "alias": "e",
          "targetAlias": "target_e",
          "action": "block",
          "noteAlias": "note_e",
          "createdAt": 900,
          "createdOffsetSeconds": -100
        },
        {
          "alias": "f",
          "targetAlias": "target_f",
          "action": "challenge",
          "noteAlias": "note_f",
          "createdAt": 1200,
          "createdOffsetSeconds": 200
        }
      ],
      "scopeIdentity": "matched"
    },
    "comparisons": {
      "attackMode": {
        "comparison": "unknown",
        "reason": "project_identity_mismatch"
      },
      "firewall": {
        "comparison": "unknown",
        "reason": "team_identity_mismatch"
      },
      "managedRuleset": {
        "comparison": "unknown",
        "reason": "team_identity_mismatch"
      }
    },
    "summary": {
      "requestedControls": 3,
      "comparableControls": 0,
      "matchingControls": 0,
      "differentControls": 0,
      "unknownControls": 3,
      "notRequestedControls": 0,
      "rules": 6,
      "activeRules": 2,
      "inactiveRules": 2,
      "unknownRuleActivity": 2,
      "bypassEntries": 6
    },
    "deviationSharePercent": null,
    "comparisonCoverage": 0,
    "dataQuality": "partial"
  }
};
export const firewallLegacyName = "vercel_firewall_incident_state";

// Complete literal expectations authored independently from the frozen contract.
export const fleetScoredCase = {
  "name": "cf_fleet_interval_event_association_snapshot",
  "args": {
    "scopeAlias": "scope",
    "locationAlias": "loc",
    "capturedAt": 1000,
    "basis": "supplied_fleet_interval_change_events",
    "intervals": {
      "state": "complete",
      "records": [
        {
          "alias": "e",
          "locationAlias": null,
          "previous": {
            "observedAt": 500,
            "connectedCount": null,
            "disconnectedCount": 2
          },
          "current": {
            "observedAt": 700,
            "connectedCount": 20,
            "disconnectedCount": 4
          }
        },
        {
          "alias": "c",
          "locationAlias": "loc",
          "previous": {
            "observedAt": 400,
            "connectedCount": 5,
            "disconnectedCount": 4
          },
          "current": {
            "observedAt": 300,
            "connectedCount": null,
            "disconnectedCount": 2
          }
        },
        {
          "alias": "a",
          "locationAlias": "loc",
          "previous": {
            "observedAt": 100,
            "connectedCount": 10,
            "disconnectedCount": 1
          },
          "current": {
            "observedAt": 200,
            "connectedCount": 8,
            "disconnectedCount": 3
          }
        },
        {
          "alias": "f",
          "locationAlias": "loc",
          "previous": {
            "observedAt": 900,
            "connectedCount": 1,
            "disconnectedCount": 0
          },
          "current": {
            "observedAt": 1100,
            "connectedCount": 2,
            "disconnectedCount": 0
          }
        },
        {
          "alias": "d",
          "locationAlias": "other_loc",
          "previous": {
            "observedAt": null,
            "connectedCount": 10,
            "disconnectedCount": 5
          },
          "current": {
            "observedAt": 600,
            "connectedCount": 13,
            "disconnectedCount": null
          }
        },
        {
          "alias": "b",
          "locationAlias": "loc",
          "previous": {
            "observedAt": 200,
            "connectedCount": 8,
            "disconnectedCount": 3
          },
          "current": {
            "observedAt": 200,
            "connectedCount": 8,
            "disconnectedCount": 3
          }
        }
      ]
    },
    "events": {
      "state": "complete",
      "records": [
        {
          "alias": "f",
          "locationAlias": "loc",
          "occurredAt": null,
          "reportedType": "unknown",
          "deviceAlias": "device_f"
        },
        {
          "alias": "d",
          "locationAlias": null,
          "occurredAt": 200,
          "reportedType": "other",
          "deviceAlias": "device_d"
        },
        {
          "alias": "b",
          "locationAlias": "loc",
          "occurredAt": 600,
          "reportedType": "reauth",
          "deviceAlias": null
        },
        {
          "alias": "e",
          "locationAlias": "loc",
          "occurredAt": 1100,
          "reportedType": "disconnected",
          "deviceAlias": "device_e"
        },
        {
          "alias": "a",
          "locationAlias": "loc",
          "occurredAt": 200,
          "reportedType": "connected",
          "deviceAlias": "device_a"
        },
        {
          "alias": "c",
          "locationAlias": "other_loc",
          "occurredAt": null,
          "reportedType": "unknown",
          "deviceAlias": "device_c"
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
      "scopeAlias": "scope",
      "locationAlias": "loc",
      "capturedAt": 1000,
      "basis": "supplied_fleet_interval_change_events",
      "intervals": {
        "state": "complete",
        "records": [
          {
            "alias": "a",
            "locationAlias": "loc",
            "previous": {
              "observedAt": 100,
              "connectedCount": 10,
              "disconnectedCount": 1
            },
            "current": {
              "observedAt": 200,
              "connectedCount": 8,
              "disconnectedCount": 3
            },
            "locationIdentity": "matched",
            "previousOffsetSeconds": -900,
            "currentOffsetSeconds": -800,
            "elapsedSeconds": 100,
            "intervalOrder": "forward",
            "connectedDelta": -2,
            "disconnectedDelta": 2,
            "disconnectedComparison": "higher",
            "matchedEventIndexes": [
              0
            ],
            "unresolvedEventIndexes": [
              3,
              5
            ],
            "eventPresence": "observed_match"
          },
          {
            "alias": "b",
            "locationAlias": "loc",
            "previous": {
              "observedAt": 200,
              "connectedCount": 8,
              "disconnectedCount": 3
            },
            "current": {
              "observedAt": 200,
              "connectedCount": 8,
              "disconnectedCount": 3
            },
            "locationIdentity": "matched",
            "previousOffsetSeconds": -800,
            "currentOffsetSeconds": -800,
            "elapsedSeconds": 0,
            "intervalOrder": "same_time",
            "connectedDelta": 0,
            "disconnectedDelta": 0,
            "disconnectedComparison": "equal",
            "matchedEventIndexes": [
              0
            ],
            "unresolvedEventIndexes": [
              3,
              5
            ],
            "eventPresence": "observed_match"
          },
          {
            "alias": "c",
            "locationAlias": "loc",
            "previous": {
              "observedAt": 400,
              "connectedCount": 5,
              "disconnectedCount": 4
            },
            "current": {
              "observedAt": 300,
              "connectedCount": null,
              "disconnectedCount": 2
            },
            "locationIdentity": "matched",
            "previousOffsetSeconds": -600,
            "currentOffsetSeconds": -700,
            "elapsedSeconds": -100,
            "intervalOrder": "reversed",
            "connectedDelta": null,
            "disconnectedDelta": -2,
            "disconnectedComparison": "lower",
            "matchedEventIndexes": [],
            "unresolvedEventIndexes": [
              0,
              1,
              3,
              4,
              5
            ],
            "eventPresence": "unknown"
          },
          {
            "alias": "d",
            "locationAlias": "other_loc",
            "previous": {
              "observedAt": null,
              "connectedCount": 10,
              "disconnectedCount": 5
            },
            "current": {
              "observedAt": 600,
              "connectedCount": 13,
              "disconnectedCount": null
            },
            "locationIdentity": "mismatch",
            "previousOffsetSeconds": null,
            "currentOffsetSeconds": -400,
            "elapsedSeconds": null,
            "intervalOrder": "unknown",
            "connectedDelta": 3,
            "disconnectedDelta": null,
            "disconnectedComparison": "unknown",
            "matchedEventIndexes": [],
            "unresolvedEventIndexes": [],
            "eventPresence": "no_match_in_supplied_selection"
          },
          {
            "alias": "e",
            "locationAlias": null,
            "previous": {
              "observedAt": 500,
              "connectedCount": null,
              "disconnectedCount": 2
            },
            "current": {
              "observedAt": 700,
              "connectedCount": 20,
              "disconnectedCount": 4
            },
            "locationIdentity": "unknown",
            "previousOffsetSeconds": -500,
            "currentOffsetSeconds": -300,
            "elapsedSeconds": 200,
            "intervalOrder": "forward",
            "connectedDelta": null,
            "disconnectedDelta": 2,
            "disconnectedComparison": "higher",
            "matchedEventIndexes": [],
            "unresolvedEventIndexes": [
              1,
              5
            ],
            "eventPresence": "unknown"
          },
          {
            "alias": "f",
            "locationAlias": "loc",
            "previous": {
              "observedAt": 900,
              "connectedCount": 1,
              "disconnectedCount": 0
            },
            "current": {
              "observedAt": 1100,
              "connectedCount": 2,
              "disconnectedCount": 0
            },
            "locationIdentity": "matched",
            "previousOffsetSeconds": -100,
            "currentOffsetSeconds": 100,
            "elapsedSeconds": 200,
            "intervalOrder": "forward",
            "connectedDelta": 1,
            "disconnectedDelta": 0,
            "disconnectedComparison": "equal",
            "matchedEventIndexes": [
              4
            ],
            "unresolvedEventIndexes": [
              5
            ],
            "eventPresence": "observed_match"
          }
        ]
      },
      "events": {
        "state": "complete",
        "records": [
          {
            "alias": "a",
            "locationAlias": "loc",
            "occurredAt": 200,
            "reportedType": "connected",
            "deviceAlias": "device_a",
            "locationIdentity": "matched",
            "occurredOffsetSeconds": -800,
            "matchedIntervalIndexes": [
              0,
              1
            ],
            "unresolvedIntervalIndexes": [
              2
            ],
            "association": "matches"
          },
          {
            "alias": "b",
            "locationAlias": "loc",
            "occurredAt": 600,
            "reportedType": "reauth",
            "deviceAlias": null,
            "locationIdentity": "matched",
            "occurredOffsetSeconds": -400,
            "matchedIntervalIndexes": [],
            "unresolvedIntervalIndexes": [
              2,
              4
            ],
            "association": "unknown"
          },
          {
            "alias": "c",
            "locationAlias": "other_loc",
            "occurredAt": null,
            "reportedType": "unknown",
            "deviceAlias": "device_c",
            "locationIdentity": "mismatch",
            "occurredOffsetSeconds": null,
            "matchedIntervalIndexes": [],
            "unresolvedIntervalIndexes": [],
            "association": "does_not_match"
          },
          {
            "alias": "d",
            "locationAlias": null,
            "occurredAt": 200,
            "reportedType": "other",
            "deviceAlias": "device_d",
            "locationIdentity": "unknown",
            "occurredOffsetSeconds": -800,
            "matchedIntervalIndexes": [],
            "unresolvedIntervalIndexes": [
              0,
              1,
              2
            ],
            "association": "unknown"
          },
          {
            "alias": "e",
            "locationAlias": "loc",
            "occurredAt": 1100,
            "reportedType": "disconnected",
            "deviceAlias": "device_e",
            "locationIdentity": "matched",
            "occurredOffsetSeconds": 100,
            "matchedIntervalIndexes": [
              5
            ],
            "unresolvedIntervalIndexes": [
              2
            ],
            "association": "matches"
          },
          {
            "alias": "f",
            "locationAlias": "loc",
            "occurredAt": null,
            "reportedType": "unknown",
            "deviceAlias": "device_f",
            "locationIdentity": "matched",
            "occurredOffsetSeconds": null,
            "matchedIntervalIndexes": [],
            "unresolvedIntervalIndexes": [
              0,
              1,
              2,
              4,
              5
            ],
            "association": "unknown"
          }
        ]
      },
      "summary": {
        "intervals": 6,
        "knownConnectedDeltas": 4,
        "knownDisconnectedDeltas": 5,
        "higherDisconnectedPairs": 2,
        "equalDisconnectedPairs": 2,
        "lowerDisconnectedPairs": 1,
        "unknownDisconnectedPairs": 1,
        "forwardIntervals": 3,
        "sameTimeIntervals": 1,
        "reversedIntervals": 1,
        "unknownTimeIntervals": 1,
        "events": 6,
        "matchedEvents": 2,
        "nonmatchingEvents": 1,
        "unknownEvents": 3,
        "determinateEvents": 3,
        "matchedPairs": 3,
        "nonmatchingPairs": 21,
        "unresolvedPairs": 12
      },
      "associationSharePercent": 66.67,
      "associationCoverage": 0.5,
      "dataQuality": "partial"
    }
  }
};
export const fleetUnscoredCase = {
  "name": "cf_fleet_interval_event_association_snapshot",
  "args": {
    "scopeAlias": "scope",
    "locationAlias": "loc",
    "capturedAt": 1000,
    "basis": "supplied_fleet_interval_change_events",
    "intervals": {
      "state": "partial",
      "records": [
        {
          "alias": "e",
          "locationAlias": null,
          "previous": {
            "observedAt": 500,
            "connectedCount": null,
            "disconnectedCount": 2
          },
          "current": {
            "observedAt": 700,
            "connectedCount": 20,
            "disconnectedCount": 4
          }
        },
        {
          "alias": "c",
          "locationAlias": "loc",
          "previous": {
            "observedAt": 400,
            "connectedCount": 5,
            "disconnectedCount": 4
          },
          "current": {
            "observedAt": 300,
            "connectedCount": null,
            "disconnectedCount": 2
          }
        },
        {
          "alias": "a",
          "locationAlias": "loc",
          "previous": {
            "observedAt": 100,
            "connectedCount": 10,
            "disconnectedCount": 1
          },
          "current": {
            "observedAt": 200,
            "connectedCount": 8,
            "disconnectedCount": 3
          }
        },
        {
          "alias": "f",
          "locationAlias": "loc",
          "previous": {
            "observedAt": 900,
            "connectedCount": 1,
            "disconnectedCount": 0
          },
          "current": {
            "observedAt": 1100,
            "connectedCount": 2,
            "disconnectedCount": 0
          }
        },
        {
          "alias": "d",
          "locationAlias": "other_loc",
          "previous": {
            "observedAt": null,
            "connectedCount": 10,
            "disconnectedCount": 5
          },
          "current": {
            "observedAt": 600,
            "connectedCount": 13,
            "disconnectedCount": null
          }
        },
        {
          "alias": "b",
          "locationAlias": "loc",
          "previous": {
            "observedAt": 200,
            "connectedCount": 8,
            "disconnectedCount": 3
          },
          "current": {
            "observedAt": 200,
            "connectedCount": 8,
            "disconnectedCount": 3
          }
        }
      ]
    },
    "events": {
      "state": "complete",
      "records": [
        {
          "alias": "f",
          "locationAlias": "loc",
          "occurredAt": null,
          "reportedType": "unknown",
          "deviceAlias": "device_f"
        },
        {
          "alias": "d",
          "locationAlias": null,
          "occurredAt": 200,
          "reportedType": "other",
          "deviceAlias": "device_d"
        },
        {
          "alias": "b",
          "locationAlias": "loc",
          "occurredAt": 600,
          "reportedType": "reauth",
          "deviceAlias": null
        },
        {
          "alias": "e",
          "locationAlias": null,
          "occurredAt": 1100,
          "reportedType": "disconnected",
          "deviceAlias": "device_e"
        },
        {
          "alias": "a",
          "locationAlias": null,
          "occurredAt": 200,
          "reportedType": "connected",
          "deviceAlias": "device_a"
        },
        {
          "alias": "c",
          "locationAlias": null,
          "occurredAt": null,
          "reportedType": "unknown",
          "deviceAlias": "device_c"
        }
      ]
    }
  },
  "expectedFindings": {
    "scopeAlias": "scope",
    "locationAlias": "loc",
    "capturedAt": 1000,
    "basis": "supplied_fleet_interval_change_events",
    "intervals": {
      "state": "partial",
      "records": [
        {
          "alias": "a",
          "locationAlias": "loc",
          "previous": {
            "observedAt": 100,
            "connectedCount": 10,
            "disconnectedCount": 1
          },
          "current": {
            "observedAt": 200,
            "connectedCount": 8,
            "disconnectedCount": 3
          },
          "locationIdentity": "matched",
          "previousOffsetSeconds": -900,
          "currentOffsetSeconds": -800,
          "elapsedSeconds": 100,
          "intervalOrder": "forward",
          "connectedDelta": -2,
          "disconnectedDelta": 2,
          "disconnectedComparison": "higher",
          "matchedEventIndexes": [],
          "unresolvedEventIndexes": [
            0,
            2,
            3,
            5
          ],
          "eventPresence": "unknown"
        },
        {
          "alias": "b",
          "locationAlias": "loc",
          "previous": {
            "observedAt": 200,
            "connectedCount": 8,
            "disconnectedCount": 3
          },
          "current": {
            "observedAt": 200,
            "connectedCount": 8,
            "disconnectedCount": 3
          },
          "locationIdentity": "matched",
          "previousOffsetSeconds": -800,
          "currentOffsetSeconds": -800,
          "elapsedSeconds": 0,
          "intervalOrder": "same_time",
          "connectedDelta": 0,
          "disconnectedDelta": 0,
          "disconnectedComparison": "equal",
          "matchedEventIndexes": [],
          "unresolvedEventIndexes": [
            0,
            2,
            3,
            5
          ],
          "eventPresence": "unknown"
        },
        {
          "alias": "c",
          "locationAlias": "loc",
          "previous": {
            "observedAt": 400,
            "connectedCount": 5,
            "disconnectedCount": 4
          },
          "current": {
            "observedAt": 300,
            "connectedCount": null,
            "disconnectedCount": 2
          },
          "locationIdentity": "matched",
          "previousOffsetSeconds": -600,
          "currentOffsetSeconds": -700,
          "elapsedSeconds": -100,
          "intervalOrder": "reversed",
          "connectedDelta": null,
          "disconnectedDelta": -2,
          "disconnectedComparison": "lower",
          "matchedEventIndexes": [],
          "unresolvedEventIndexes": [
            0,
            1,
            2,
            3,
            4,
            5
          ],
          "eventPresence": "unknown"
        },
        {
          "alias": "d",
          "locationAlias": "other_loc",
          "previous": {
            "observedAt": null,
            "connectedCount": 10,
            "disconnectedCount": 5
          },
          "current": {
            "observedAt": 600,
            "connectedCount": 13,
            "disconnectedCount": null
          },
          "locationIdentity": "mismatch",
          "previousOffsetSeconds": null,
          "currentOffsetSeconds": -400,
          "elapsedSeconds": null,
          "intervalOrder": "unknown",
          "connectedDelta": 3,
          "disconnectedDelta": null,
          "disconnectedComparison": "unknown",
          "matchedEventIndexes": [],
          "unresolvedEventIndexes": [],
          "eventPresence": "no_match_in_supplied_selection"
        },
        {
          "alias": "e",
          "locationAlias": null,
          "previous": {
            "observedAt": 500,
            "connectedCount": null,
            "disconnectedCount": 2
          },
          "current": {
            "observedAt": 700,
            "connectedCount": 20,
            "disconnectedCount": 4
          },
          "locationIdentity": "unknown",
          "previousOffsetSeconds": -500,
          "currentOffsetSeconds": -300,
          "elapsedSeconds": 200,
          "intervalOrder": "forward",
          "connectedDelta": null,
          "disconnectedDelta": 2,
          "disconnectedComparison": "higher",
          "matchedEventIndexes": [],
          "unresolvedEventIndexes": [
            1,
            2,
            5
          ],
          "eventPresence": "unknown"
        },
        {
          "alias": "f",
          "locationAlias": "loc",
          "previous": {
            "observedAt": 900,
            "connectedCount": 1,
            "disconnectedCount": 0
          },
          "current": {
            "observedAt": 1100,
            "connectedCount": 2,
            "disconnectedCount": 0
          },
          "locationIdentity": "matched",
          "previousOffsetSeconds": -100,
          "currentOffsetSeconds": 100,
          "elapsedSeconds": 200,
          "intervalOrder": "forward",
          "connectedDelta": 1,
          "disconnectedDelta": 0,
          "disconnectedComparison": "equal",
          "matchedEventIndexes": [],
          "unresolvedEventIndexes": [
            2,
            4,
            5
          ],
          "eventPresence": "unknown"
        }
      ]
    },
    "events": {
      "state": "complete",
      "records": [
        {
          "alias": "a",
          "locationAlias": null,
          "occurredAt": 200,
          "reportedType": "connected",
          "deviceAlias": "device_a",
          "locationIdentity": "unknown",
          "occurredOffsetSeconds": -800,
          "matchedIntervalIndexes": [],
          "unresolvedIntervalIndexes": [
            0,
            1,
            2
          ],
          "association": "unknown"
        },
        {
          "alias": "b",
          "locationAlias": "loc",
          "occurredAt": 600,
          "reportedType": "reauth",
          "deviceAlias": null,
          "locationIdentity": "matched",
          "occurredOffsetSeconds": -400,
          "matchedIntervalIndexes": [],
          "unresolvedIntervalIndexes": [
            2,
            4
          ],
          "association": "unknown"
        },
        {
          "alias": "c",
          "locationAlias": null,
          "occurredAt": null,
          "reportedType": "unknown",
          "deviceAlias": "device_c",
          "locationIdentity": "unknown",
          "occurredOffsetSeconds": null,
          "matchedIntervalIndexes": [],
          "unresolvedIntervalIndexes": [
            0,
            1,
            2,
            4,
            5
          ],
          "association": "unknown"
        },
        {
          "alias": "d",
          "locationAlias": null,
          "occurredAt": 200,
          "reportedType": "other",
          "deviceAlias": "device_d",
          "locationIdentity": "unknown",
          "occurredOffsetSeconds": -800,
          "matchedIntervalIndexes": [],
          "unresolvedIntervalIndexes": [
            0,
            1,
            2
          ],
          "association": "unknown"
        },
        {
          "alias": "e",
          "locationAlias": null,
          "occurredAt": 1100,
          "reportedType": "disconnected",
          "deviceAlias": "device_e",
          "locationIdentity": "unknown",
          "occurredOffsetSeconds": 100,
          "matchedIntervalIndexes": [],
          "unresolvedIntervalIndexes": [
            2,
            5
          ],
          "association": "unknown"
        },
        {
          "alias": "f",
          "locationAlias": "loc",
          "occurredAt": null,
          "reportedType": "unknown",
          "deviceAlias": "device_f",
          "locationIdentity": "matched",
          "occurredOffsetSeconds": null,
          "matchedIntervalIndexes": [],
          "unresolvedIntervalIndexes": [
            0,
            1,
            2,
            4,
            5
          ],
          "association": "unknown"
        }
      ]
    },
    "summary": {
      "intervals": 6,
      "knownConnectedDeltas": 4,
      "knownDisconnectedDeltas": 5,
      "higherDisconnectedPairs": 2,
      "equalDisconnectedPairs": 2,
      "lowerDisconnectedPairs": 1,
      "unknownDisconnectedPairs": 1,
      "forwardIntervals": 3,
      "sameTimeIntervals": 1,
      "reversedIntervals": 1,
      "unknownTimeIntervals": 1,
      "events": 6,
      "matchedEvents": 0,
      "nonmatchingEvents": 0,
      "unknownEvents": 6,
      "determinateEvents": 0,
      "matchedPairs": 0,
      "nonmatchingPairs": 16,
      "unresolvedPairs": 20
    },
    "associationSharePercent": null,
    "associationCoverage": 0,
    "dataQuality": "partial"
  }
};
export const fleetLegacyName = "cf_connectivity_investigation";

// Complete literal expectations authored independently from the frozen contract.
export const dlpScoredCase = {
  "name": "cf_dlp_profile_configuration_snapshot",
  "args": {
    "scopeAlias": "scope",
    "profileAlias": "profile",
    "capturedAt": 1000,
    "basis": "supplied_dlp_profile_configuration",
    "profile": {
      "state": "partial",
      "outcome": "found",
      "returnedAlias": "profile",
      "type": "unknown"
    },
    "entries": {
      "state": "partial",
      "profileAlias": "profile",
      "records": [
        {
          "alias": "e",
          "type": "unknown",
          "enabled": null,
          "validation": "none"
        },
        {
          "alias": "c",
          "type": "other",
          "enabled": true,
          "validation": "unknown"
        },
        {
          "alias": "a",
          "type": "custom",
          "enabled": true,
          "validation": "configured"
        },
        {
          "alias": "f",
          "type": "custom",
          "enabled": true,
          "validation": "configured"
        },
        {
          "alias": "d",
          "type": "custom",
          "enabled": false,
          "validation": "configured"
        },
        {
          "alias": "b",
          "type": "predefined",
          "enabled": true,
          "validation": "none"
        }
      ]
    },
    "payloadLogging": {
      "state": "complete",
      "enabled": false,
      "publicKeyConfigured": true
    },
    "gatewayRules": {
      "state": "partial",
      "records": [
        {
          "alias": "h",
          "enabled": true,
          "httpFilter": true,
          "profileReferences": {
            "state": "partial",
            "aliases": [
              "other_z"
            ]
          },
          "action": "block",
          "precedence": 8
        },
        {
          "alias": "f",
          "enabled": null,
          "httpFilter": true,
          "profileReferences": {
            "state": "complete",
            "aliases": [
              "profile"
            ]
          },
          "action": "other",
          "precedence": 6
        },
        {
          "alias": "c",
          "enabled": false,
          "httpFilter": false,
          "profileReferences": {
            "state": "complete",
            "aliases": []
          },
          "action": "block",
          "precedence": 0
        },
        {
          "alias": "a",
          "enabled": true,
          "httpFilter": true,
          "profileReferences": {
            "state": "partial",
            "aliases": [
              "other_c",
              "profile",
              "other_a"
            ]
          },
          "action": "audit",
          "precedence": 100
        },
        {
          "alias": "g",
          "enabled": true,
          "httpFilter": null,
          "profileReferences": {
            "state": "complete",
            "aliases": [
              "profile",
              "other_x"
            ]
          },
          "action": "audit",
          "precedence": 7
        },
        {
          "alias": "d",
          "enabled": false,
          "httpFilter": null,
          "profileReferences": {
            "state": "partial",
            "aliases": [
              "other_a"
            ]
          },
          "action": "allow",
          "precedence": 4
        },
        {
          "alias": "b",
          "enabled": null,
          "httpFilter": null,
          "profileReferences": {
            "state": "complete",
            "aliases": [
              "other_b",
              "other_a"
            ]
          },
          "action": "unknown",
          "precedence": null
        },
        {
          "alias": "e",
          "enabled": true,
          "httpFilter": false,
          "profileReferences": {
            "state": "unavailable",
            "aliases": []
          },
          "action": "isolate",
          "precedence": 5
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
      "scopeAlias": "scope",
      "profileAlias": "profile",
      "capturedAt": 1000,
      "basis": "supplied_dlp_profile_configuration",
      "profile": {
        "state": "partial",
        "outcome": "found",
        "returnedAlias": "profile",
        "type": "unknown",
        "identity": "matched"
      },
      "entries": {
        "state": "partial",
        "profileAlias": "profile",
        "records": [
          {
            "alias": "a",
            "type": "custom",
            "enabled": true,
            "validation": "configured",
            "comparison": "configured",
            "comparisonReason": "comparable"
          },
          {
            "alias": "b",
            "type": "predefined",
            "enabled": true,
            "validation": "none",
            "comparison": "not_configured",
            "comparisonReason": "comparable"
          },
          {
            "alias": "c",
            "type": "other",
            "enabled": true,
            "validation": "unknown",
            "comparison": "unknown",
            "comparisonReason": "validation_unknown"
          },
          {
            "alias": "d",
            "type": "custom",
            "enabled": false,
            "validation": "configured",
            "comparison": "not_applicable",
            "comparisonReason": "entry_disabled"
          },
          {
            "alias": "e",
            "type": "unknown",
            "enabled": null,
            "validation": "none",
            "comparison": "unknown",
            "comparisonReason": "enabled_unknown"
          },
          {
            "alias": "f",
            "type": "custom",
            "enabled": true,
            "validation": "configured",
            "comparison": "configured",
            "comparisonReason": "comparable"
          }
        ],
        "scopeIdentity": "matched"
      },
      "payloadLogging": {
        "state": "complete",
        "enabled": false,
        "publicKeyConfigured": true
      },
      "gatewayRules": {
        "state": "partial",
        "records": [
          {
            "alias": "a",
            "enabled": true,
            "httpFilter": true,
            "profileReferences": {
              "state": "partial",
              "aliases": [
                "other_a",
                "other_c",
                "profile"
              ]
            },
            "action": "audit",
            "precedence": 100,
            "profileMembership": "focal_profile",
            "association": "matches",
            "associationReason": "focal_enabled_http"
          },
          {
            "alias": "b",
            "enabled": null,
            "httpFilter": null,
            "profileReferences": {
              "state": "complete",
              "aliases": [
                "other_a",
                "other_b"
              ]
            },
            "action": "unknown",
            "precedence": null,
            "profileMembership": "other_profiles",
            "association": "does_not_match",
            "associationReason": "other_profile_references"
          },
          {
            "alias": "c",
            "enabled": false,
            "httpFilter": false,
            "profileReferences": {
              "state": "complete",
              "aliases": []
            },
            "action": "block",
            "precedence": 0,
            "profileMembership": "reference_none",
            "association": "does_not_match",
            "associationReason": "no_profile_reference"
          },
          {
            "alias": "d",
            "enabled": false,
            "httpFilter": null,
            "profileReferences": {
              "state": "partial",
              "aliases": [
                "other_a"
              ]
            },
            "action": "allow",
            "precedence": 4,
            "profileMembership": "unknown",
            "association": "does_not_match",
            "associationReason": "rule_disabled"
          },
          {
            "alias": "e",
            "enabled": true,
            "httpFilter": false,
            "profileReferences": {
              "state": "unavailable",
              "aliases": []
            },
            "action": "isolate",
            "precedence": 5,
            "profileMembership": "unknown",
            "association": "does_not_match",
            "associationReason": "http_filter_absent"
          },
          {
            "alias": "f",
            "enabled": null,
            "httpFilter": true,
            "profileReferences": {
              "state": "complete",
              "aliases": [
                "profile"
              ]
            },
            "action": "other",
            "precedence": 6,
            "profileMembership": "focal_profile",
            "association": "unknown",
            "associationReason": "enabled_unknown"
          },
          {
            "alias": "g",
            "enabled": true,
            "httpFilter": null,
            "profileReferences": {
              "state": "complete",
              "aliases": [
                "other_x",
                "profile"
              ]
            },
            "action": "audit",
            "precedence": 7,
            "profileMembership": "focal_profile",
            "association": "unknown",
            "associationReason": "http_filter_unknown"
          },
          {
            "alias": "h",
            "enabled": true,
            "httpFilter": true,
            "profileReferences": {
              "state": "partial",
              "aliases": [
                "other_z"
              ]
            },
            "action": "block",
            "precedence": 8,
            "profileMembership": "unknown",
            "association": "unknown",
            "associationReason": "unknown_profile_references"
          }
        ]
      },
      "gatewayPresence": {
        "state": "observed_match",
        "reason": "matching_rule_observations",
        "matchingRuleIndexes": [
          0
        ],
        "unresolvedRuleIndexes": [
          5,
          6,
          7
        ]
      },
      "summary": {
        "entries": 6,
        "enabledEntries": 4,
        "disabledEntries": 1,
        "unknownEnabledEntries": 1,
        "validationConfiguredEntries": 3,
        "validationAbsentEntries": 2,
        "unknownValidationEntries": 1,
        "comparableEntries": 3,
        "comparableConfiguredEntries": 2,
        "comparableUnconfiguredEntries": 1,
        "gatewayRules": 8,
        "focalProfileReferences": 3,
        "otherProfileReferences": 1,
        "noProfileReferences": 1,
        "unknownProfileReferences": 3,
        "enabledHttpReferences": 1,
        "excludedHttpReferences": 4,
        "unknownHttpReferences": 3
      },
      "validationConfiguredSharePercent": 66.67,
      "entryComparisonCoverage": 0.5,
      "dataQuality": "partial"
    }
  }
};
export const dlpUnscoredCase = {
  "name": "cf_dlp_profile_configuration_snapshot",
  "args": {
    "scopeAlias": "scope",
    "profileAlias": "profile",
    "capturedAt": 1000,
    "basis": "supplied_dlp_profile_configuration",
    "profile": {
      "state": "partial",
      "outcome": "found",
      "returnedAlias": "wrong_profile",
      "type": "unknown"
    },
    "entries": {
      "state": "partial",
      "profileAlias": "profile",
      "records": [
        {
          "alias": "e",
          "type": "unknown",
          "enabled": null,
          "validation": "none"
        },
        {
          "alias": "c",
          "type": "other",
          "enabled": true,
          "validation": "unknown"
        },
        {
          "alias": "a",
          "type": "custom",
          "enabled": true,
          "validation": "configured"
        },
        {
          "alias": "f",
          "type": "custom",
          "enabled": true,
          "validation": "configured"
        },
        {
          "alias": "d",
          "type": "custom",
          "enabled": false,
          "validation": "configured"
        },
        {
          "alias": "b",
          "type": "predefined",
          "enabled": true,
          "validation": "none"
        }
      ]
    },
    "payloadLogging": {
      "state": "complete",
      "enabled": false,
      "publicKeyConfigured": true
    },
    "gatewayRules": {
      "state": "partial",
      "records": [
        {
          "alias": "h",
          "enabled": true,
          "httpFilter": true,
          "profileReferences": {
            "state": "partial",
            "aliases": [
              "other_z"
            ]
          },
          "action": "block",
          "precedence": 8
        },
        {
          "alias": "f",
          "enabled": null,
          "httpFilter": true,
          "profileReferences": {
            "state": "complete",
            "aliases": [
              "profile"
            ]
          },
          "action": "other",
          "precedence": 6
        },
        {
          "alias": "c",
          "enabled": false,
          "httpFilter": false,
          "profileReferences": {
            "state": "complete",
            "aliases": []
          },
          "action": "block",
          "precedence": 0
        },
        {
          "alias": "a",
          "enabled": true,
          "httpFilter": true,
          "profileReferences": {
            "state": "partial",
            "aliases": [
              "other_c",
              "profile",
              "other_a"
            ]
          },
          "action": "audit",
          "precedence": 100
        },
        {
          "alias": "g",
          "enabled": true,
          "httpFilter": null,
          "profileReferences": {
            "state": "complete",
            "aliases": [
              "profile",
              "other_x"
            ]
          },
          "action": "audit",
          "precedence": 7
        },
        {
          "alias": "d",
          "enabled": false,
          "httpFilter": null,
          "profileReferences": {
            "state": "partial",
            "aliases": [
              "other_a"
            ]
          },
          "action": "allow",
          "precedence": 4
        },
        {
          "alias": "b",
          "enabled": null,
          "httpFilter": null,
          "profileReferences": {
            "state": "complete",
            "aliases": [
              "other_b",
              "other_a"
            ]
          },
          "action": "unknown",
          "precedence": null
        },
        {
          "alias": "e",
          "enabled": true,
          "httpFilter": false,
          "profileReferences": {
            "state": "unavailable",
            "aliases": []
          },
          "action": "isolate",
          "precedence": 5
        }
      ]
    }
  },
  "expectedFindings": {
    "scopeAlias": "scope",
    "profileAlias": "profile",
    "capturedAt": 1000,
    "basis": "supplied_dlp_profile_configuration",
    "profile": {
      "state": "partial",
      "outcome": "found",
      "returnedAlias": "wrong_profile",
      "type": "unknown",
      "identity": "mismatch"
    },
    "entries": {
      "state": "partial",
      "profileAlias": "profile",
      "records": [
        {
          "alias": "a",
          "type": "custom",
          "enabled": true,
          "validation": "configured",
          "comparison": "unknown",
          "comparisonReason": "profile_identity_mismatch"
        },
        {
          "alias": "b",
          "type": "predefined",
          "enabled": true,
          "validation": "none",
          "comparison": "unknown",
          "comparisonReason": "profile_identity_mismatch"
        },
        {
          "alias": "c",
          "type": "other",
          "enabled": true,
          "validation": "unknown",
          "comparison": "unknown",
          "comparisonReason": "profile_identity_mismatch"
        },
        {
          "alias": "d",
          "type": "custom",
          "enabled": false,
          "validation": "configured",
          "comparison": "unknown",
          "comparisonReason": "profile_identity_mismatch"
        },
        {
          "alias": "e",
          "type": "unknown",
          "enabled": null,
          "validation": "none",
          "comparison": "unknown",
          "comparisonReason": "profile_identity_mismatch"
        },
        {
          "alias": "f",
          "type": "custom",
          "enabled": true,
          "validation": "configured",
          "comparison": "unknown",
          "comparisonReason": "profile_identity_mismatch"
        }
      ],
      "scopeIdentity": "matched"
    },
    "payloadLogging": {
      "state": "complete",
      "enabled": false,
      "publicKeyConfigured": true
    },
    "gatewayRules": {
      "state": "partial",
      "records": [
        {
          "alias": "a",
          "enabled": true,
          "httpFilter": true,
          "profileReferences": {
            "state": "partial",
            "aliases": [
              "other_a",
              "other_c",
              "profile"
            ]
          },
          "action": "audit",
          "precedence": 100,
          "profileMembership": "focal_profile",
          "association": "matches",
          "associationReason": "focal_enabled_http"
        },
        {
          "alias": "b",
          "enabled": null,
          "httpFilter": null,
          "profileReferences": {
            "state": "complete",
            "aliases": [
              "other_a",
              "other_b"
            ]
          },
          "action": "unknown",
          "precedence": null,
          "profileMembership": "other_profiles",
          "association": "does_not_match",
          "associationReason": "other_profile_references"
        },
        {
          "alias": "c",
          "enabled": false,
          "httpFilter": false,
          "profileReferences": {
            "state": "complete",
            "aliases": []
          },
          "action": "block",
          "precedence": 0,
          "profileMembership": "reference_none",
          "association": "does_not_match",
          "associationReason": "no_profile_reference"
        },
        {
          "alias": "d",
          "enabled": false,
          "httpFilter": null,
          "profileReferences": {
            "state": "partial",
            "aliases": [
              "other_a"
            ]
          },
          "action": "allow",
          "precedence": 4,
          "profileMembership": "unknown",
          "association": "does_not_match",
          "associationReason": "rule_disabled"
        },
        {
          "alias": "e",
          "enabled": true,
          "httpFilter": false,
          "profileReferences": {
            "state": "unavailable",
            "aliases": []
          },
          "action": "isolate",
          "precedence": 5,
          "profileMembership": "unknown",
          "association": "does_not_match",
          "associationReason": "http_filter_absent"
        },
        {
          "alias": "f",
          "enabled": null,
          "httpFilter": true,
          "profileReferences": {
            "state": "complete",
            "aliases": [
              "profile"
            ]
          },
          "action": "other",
          "precedence": 6,
          "profileMembership": "focal_profile",
          "association": "unknown",
          "associationReason": "enabled_unknown"
        },
        {
          "alias": "g",
          "enabled": true,
          "httpFilter": null,
          "profileReferences": {
            "state": "complete",
            "aliases": [
              "other_x",
              "profile"
            ]
          },
          "action": "audit",
          "precedence": 7,
          "profileMembership": "focal_profile",
          "association": "unknown",
          "associationReason": "http_filter_unknown"
        },
        {
          "alias": "h",
          "enabled": true,
          "httpFilter": true,
          "profileReferences": {
            "state": "partial",
            "aliases": [
              "other_z"
            ]
          },
          "action": "block",
          "precedence": 8,
          "profileMembership": "unknown",
          "association": "unknown",
          "associationReason": "unknown_profile_references"
        }
      ]
    },
    "gatewayPresence": {
      "state": "observed_match",
      "reason": "matching_rule_observations",
      "matchingRuleIndexes": [
        0
      ],
      "unresolvedRuleIndexes": [
        5,
        6,
        7
      ]
    },
    "summary": {
      "entries": 6,
      "enabledEntries": 4,
      "disabledEntries": 1,
      "unknownEnabledEntries": 1,
      "validationConfiguredEntries": 3,
      "validationAbsentEntries": 2,
      "unknownValidationEntries": 1,
      "comparableEntries": 0,
      "comparableConfiguredEntries": 0,
      "comparableUnconfiguredEntries": 0,
      "gatewayRules": 8,
      "focalProfileReferences": 3,
      "otherProfileReferences": 1,
      "noProfileReferences": 1,
      "unknownProfileReferences": 3,
      "enabledHttpReferences": 1,
      "excludedHttpReferences": 4,
      "unknownHttpReferences": 3
    },
    "validationConfiguredSharePercent": null,
    "entryComparisonCoverage": 0,
    "dataQuality": "partial"
  }
};
export const dlpLegacyName = "cf_dlp_violation_triage";

export const scoredCases = [firewallScoredCase, fleetScoredCase, dlpScoredCase];
export const unscoredCases = [firewallUnscoredCase, fleetUnscoredCase, dlpUnscoredCase];
export const legacyNames = [firewallLegacyName, fleetLegacyName, dlpLegacyName];
