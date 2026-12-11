import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";

const fixture=fileURLToPath(new URL("./event-change-environment-fixture-server.ts",import.meta.url));
const cases:SnapshotCase[]=[
  {
    "name": "aws_cloudwatch_log_event_selection_snapshot",
    "args": {
      "scopeAlias": "selected_logs",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "complete",
      "basis": "supplied_normalized_log_events",
      "categoryFilter": "request",
      "minimumSeverity": "warning",
      "rows": [
        {
          "eventAlias": "event_h",
          "occurredAt": null,
          "streamAlias": "stream_h",
          "categoryAlias": "other",
          "severity": null
        },
        {
          "eventAlias": "event_f",
          "occurredAt": 200,
          "streamAlias": "stream_f",
          "categoryAlias": "request",
          "severity": "critical"
        },
        {
          "eventAlias": "event_b",
          "occurredAt": 120,
          "streamAlias": null,
          "categoryAlias": "request",
          "severity": "critical"
        },
        {
          "eventAlias": "event_d",
          "occurredAt": 140,
          "streamAlias": "stream_d",
          "categoryAlias": null,
          "severity": "info"
        },
        {
          "eventAlias": "event_g",
          "occurredAt": null,
          "streamAlias": null,
          "categoryAlias": "request",
          "severity": "error"
        },
        {
          "eventAlias": "event_a",
          "occurredAt": 100,
          "streamAlias": "stream_a",
          "categoryAlias": "request",
          "severity": "warning"
        },
        {
          "eventAlias": "event_e",
          "occurredAt": 150,
          "streamAlias": null,
          "categoryAlias": "request",
          "severity": null
        },
        {
          "eventAlias": "event_c",
          "occurredAt": 130,
          "streamAlias": "stream_c",
          "categoryAlias": "other",
          "severity": "error"
        }
      ]
    },
    "expected": {
      "decision": {
        "verdict": "partial_log_event_selection",
        "headline": "2 / 4 resolved supplied in-window events match the requested selectors.",
        "score": 50,
        "score_semantics": "Matched / resolved supplied in-window events (%); query yield only, not error rate, log completeness or service health.",
        "confidence": 0.75,
        "counts": {
          "supplied": 8,
          "knownInWindow": 5,
          "knownOutsideWindow": 1,
          "unknownTime": 2,
          "matched": 2,
          "excluded": 4,
          "indeterminate": 2,
          "resolvedInWindow": 4,
          "inWindowExcluded": 2,
          "matchedKnownStream": 1,
          "matchedUnknownStream": 1,
          "matchedDistinctKnownStreams": 1
        },
        "rationale": [
          "The time window is half-open. Category matching is exact and case-sensitive; severity follows debug < info < warning < error < critical.",
          "A known mismatch excludes an event even when another criterion is unknown. Unknown values do not satisfy a requested selector; unrequested selectors do not require values.",
          "Query yield uses only known in-window rows with resolved selector decisions. Confidence is resolved selections / supplied rows, not source completeness or a statistical probability."
        ]
      },
      "findings": {
        "scopeAlias": "selected_logs",
        "windowStart": 100,
        "windowEnd": 200,
        "selectionState": "complete",
        "basis": "supplied_normalized_log_events",
        "categoryFilter": "request",
        "minimumSeverity": "warning",
        "rows": [
          {
            "eventAlias": "event_a",
            "occurredAt": 100,
            "streamAlias": "stream_a",
            "categoryAlias": "request",
            "severity": "warning",
            "timeCheck": "match",
            "categoryCheck": "match",
            "severityCheck": "match",
            "selection": "matched"
          },
          {
            "eventAlias": "event_b",
            "occurredAt": 120,
            "streamAlias": null,
            "categoryAlias": "request",
            "severity": "critical",
            "timeCheck": "match",
            "categoryCheck": "match",
            "severityCheck": "match",
            "selection": "matched"
          },
          {
            "eventAlias": "event_c",
            "occurredAt": 130,
            "streamAlias": "stream_c",
            "categoryAlias": "other",
            "severity": "error",
            "timeCheck": "match",
            "categoryCheck": "mismatch",
            "severityCheck": "match",
            "selection": "excluded"
          },
          {
            "eventAlias": "event_d",
            "occurredAt": 140,
            "streamAlias": "stream_d",
            "categoryAlias": null,
            "severity": "info",
            "timeCheck": "match",
            "categoryCheck": "unknown",
            "severityCheck": "mismatch",
            "selection": "excluded"
          },
          {
            "eventAlias": "event_e",
            "occurredAt": 150,
            "streamAlias": null,
            "categoryAlias": "request",
            "severity": null,
            "timeCheck": "match",
            "categoryCheck": "match",
            "severityCheck": "unknown",
            "selection": "indeterminate"
          },
          {
            "eventAlias": "event_f",
            "occurredAt": 200,
            "streamAlias": "stream_f",
            "categoryAlias": "request",
            "severity": "critical",
            "timeCheck": "mismatch",
            "categoryCheck": "match",
            "severityCheck": "match",
            "selection": "excluded"
          },
          {
            "eventAlias": "event_g",
            "occurredAt": null,
            "streamAlias": null,
            "categoryAlias": "request",
            "severity": "error",
            "timeCheck": "unknown",
            "categoryCheck": "match",
            "severityCheck": "match",
            "selection": "indeterminate"
          },
          {
            "eventAlias": "event_h",
            "occurredAt": null,
            "streamAlias": "stream_h",
            "categoryAlias": "other",
            "severity": null,
            "timeCheck": "unknown",
            "categoryCheck": "mismatch",
            "severityCheck": "unknown",
            "selection": "excluded"
          }
        ],
        "counts": {
          "supplied": 8,
          "knownInWindow": 5,
          "knownOutsideWindow": 1,
          "unknownTime": 2,
          "matched": 2,
          "excluded": 4,
          "indeterminate": 2,
          "resolvedInWindow": 4,
          "inWindowExcluded": 2,
          "matchedKnownStream": 1,
          "matchedUnknownStream": 1,
          "matchedDistinctKnownStreams": 1
        },
        "matchedEventAliases": [
          "event_a",
          "event_b"
        ],
        "indeterminateEventAliases": [
          "event_e",
          "event_g"
        ],
        "matchedStreamCounts": [
          {
            "streamAlias": "stream_a",
            "count": 1
          }
        ],
        "queryYieldPercent": 50,
        "selectionResolutionFraction": 0.75
      }
    }
  },
  {
    "name": "pd_change_window_association_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1767225600,
      "selectionState": "complete",
      "basis": "supplied_common_origin_change_offsets",
      "windowSeconds": 7200,
      "eventOffsetSeconds": 3600,
      "beforeSeconds": 600,
      "afterSeconds": 300,
      "changes": [
        {
          "alias": "late",
          "offsetSeconds": 3901
        },
        {
          "alias": "near_b",
          "offsetSeconds": 3540
        },
        {
          "alias": "missing",
          "offsetSeconds": null
        },
        {
          "alias": "left_edge",
          "offsetSeconds": 3000
        },
        {
          "alias": "same_time",
          "offsetSeconds": 3600
        },
        {
          "alias": "early",
          "offsetSeconds": 2999
        },
        {
          "alias": "right_edge",
          "offsetSeconds": 3900
        },
        {
          "alias": "near_a",
          "offsetSeconds": 3540
        }
      ]
    },
    "expected": {
      "decision": {
        "verdict": "partial_change_window_association",
        "headline": "5 / 7 comparable supplied changes fall inside the inclusive event review window.",
        "score": 71.43,
        "score_semantics": "Supplied changes inside the inclusive event review window / supplied changes with comparable known times (%). Descriptive temporal membership of the supplied selection; no cause, relevance, incident impact, health or completeness is established.",
        "confidence": 0.875,
        "counts": {
          "selected": 8,
          "knownChangeTimes": 7,
          "comparable": 7,
          "beforeWindow": 1,
          "withinBeforeEvent": 3,
          "atEvent": 1,
          "withinAfterEvent": 1,
          "afterWindow": 1,
          "unknownEventTime": 0,
          "unknownChangeTime": 1,
          "unknownBothTimes": 0,
          "withinWindow": 5,
          "outsideWindow": 2
        },
        "rationale": [
          "All offsets share one operator-attested origin and seconds unit. Signed delta is change offset minus event offset; both review bounds are inclusive and equality with the event is explicit.",
          "Nearest-before and nearest-after alias sets include all ties inside the review window only. Known change chronology is retained even when the event time is unknown.",
          "Confidence is comparable changes / selected changes, not a calibrated probability. Unknown times do not enter the score; a partial selection remains degraded even with full comparison coverage."
        ]
      },
      "findings": {
        "scopeAlias": "sample",
        "capturedAt": 1767225600,
        "selectionState": "complete",
        "basis": "supplied_common_origin_change_offsets",
        "windowSeconds": 7200,
        "eventOffsetSeconds": 3600,
        "beforeSeconds": 600,
        "afterSeconds": 300,
        "reviewWindow": {
          "startOffsetSeconds": 3000,
          "endOffsetSeconds": 3900
        },
        "changes": [
          {
            "alias": "early",
            "offsetSeconds": 2999,
            "signedDeltaSeconds": -601,
            "check": "before_window"
          },
          {
            "alias": "left_edge",
            "offsetSeconds": 3000,
            "signedDeltaSeconds": -600,
            "check": "within_before_event"
          },
          {
            "alias": "near_a",
            "offsetSeconds": 3540,
            "signedDeltaSeconds": -60,
            "check": "within_before_event"
          },
          {
            "alias": "near_b",
            "offsetSeconds": 3540,
            "signedDeltaSeconds": -60,
            "check": "within_before_event"
          },
          {
            "alias": "same_time",
            "offsetSeconds": 3600,
            "signedDeltaSeconds": 0,
            "check": "at_event"
          },
          {
            "alias": "right_edge",
            "offsetSeconds": 3900,
            "signedDeltaSeconds": 300,
            "check": "within_after_event"
          },
          {
            "alias": "late",
            "offsetSeconds": 3901,
            "signedDeltaSeconds": 301,
            "check": "after_window"
          },
          {
            "alias": "missing",
            "offsetSeconds": null,
            "signedDeltaSeconds": null,
            "check": "unknown_change_time"
          }
        ],
        "counts": {
          "selected": 8,
          "knownChangeTimes": 7,
          "comparable": 7,
          "beforeWindow": 1,
          "withinBeforeEvent": 3,
          "atEvent": 1,
          "withinAfterEvent": 1,
          "afterWindow": 1,
          "unknownEventTime": 0,
          "unknownChangeTime": 1,
          "unknownBothTimes": 0,
          "withinWindow": 5,
          "outsideWindow": 2
        },
        "nearestBeforeInWindowAliases": [
          "near_a",
          "near_b"
        ],
        "atEventAliases": [
          "same_time"
        ],
        "nearestAfterInWindowAliases": [
          "right_edge"
        ],
        "coverage": {
          "state": "partial",
          "comparableChangeFraction": 0.875
        },
        "inWindowSharePercent": 71.43
      }
    }
  },
  {
    "name": "vercel_env_presence_transition_snapshot",
    "args": {
      "scopeAlias": "sample",
      "target": "production",
      "baselineAt": 1000,
      "currentAt": 2000,
      "selectionState": "complete",
      "basis": "supplied_same_scope_target_env_presence",
      "rows": [
        {
          "alias": "d",
          "expected": "absent",
          "baseline": "present",
          "current": "present"
        },
        {
          "alias": "b",
          "expected": "present",
          "baseline": "confirmed_absent",
          "current": "present"
        },
        {
          "alias": "a",
          "expected": "absent",
          "baseline": "confirmed_absent",
          "current": "confirmed_absent"
        },
        {
          "alias": "c",
          "expected": "present",
          "baseline": "present",
          "current": "confirmed_absent"
        },
        {
          "alias": "e",
          "expected": "present",
          "baseline": "unknown",
          "current": "confirmed_absent"
        },
        {
          "alias": "f",
          "expected": "present",
          "baseline": "confirmed_absent",
          "current": "unknown"
        },
        {
          "alias": "g",
          "expected": "unknown",
          "baseline": "present",
          "current": "confirmed_absent"
        }
      ]
    },
    "expected": {
      "decision": {
        "verdict": "partial_env_presence_transitions",
        "headline": "2 / 4 comparable supplied environment presence rows mismatch at the current observation.",
        "score": 50,
        "score_semantics": "Current presence mismatches / selected rows with known expectation, baseline and current presence (%); a fixed-cohort mismatch share, not recovery success, value correctness or runtime readiness.",
        "confidence": 0.5714285714285714,
        "counts": {
          "selected": 7,
          "baselineComparable": 5,
          "currentComparable": 5,
          "comparable": 4,
          "incomplete": 3,
          "baselineMatched": 2,
          "baselineMismatched": 3,
          "currentMatched": 2,
          "currentMismatched": 3,
          "sustainedMatch": 1,
          "newMatch": 1,
          "newMismatch": 1,
          "persistentMismatch": 1
        },
        "rationale": [
          "Baseline and current mismatch shares use the same fully comparable rows. Independent checks retain known one-sided evidence. Confirmed absence is affirmative observation, never unknown."
        ]
      },
      "findings": {
        "scopeAlias": "sample",
        "target": "production",
        "baselineAt": 1000,
        "currentAt": 2000,
        "selectionState": "complete",
        "basis": "supplied_same_scope_target_env_presence",
        "rows": [
          {
            "alias": "a",
            "expected": "absent",
            "baseline": "confirmed_absent",
            "current": "confirmed_absent",
            "baselineCheck": "matched",
            "currentCheck": "matched",
            "presenceTransition": "remained_absent",
            "alignmentTransition": "sustained_match"
          },
          {
            "alias": "b",
            "expected": "present",
            "baseline": "confirmed_absent",
            "current": "present",
            "baselineCheck": "mismatched",
            "currentCheck": "matched",
            "presenceTransition": "became_present",
            "alignmentTransition": "new_match"
          },
          {
            "alias": "c",
            "expected": "present",
            "baseline": "present",
            "current": "confirmed_absent",
            "baselineCheck": "matched",
            "currentCheck": "mismatched",
            "presenceTransition": "became_absent",
            "alignmentTransition": "new_mismatch"
          },
          {
            "alias": "d",
            "expected": "absent",
            "baseline": "present",
            "current": "present",
            "baselineCheck": "mismatched",
            "currentCheck": "mismatched",
            "presenceTransition": "remained_present",
            "alignmentTransition": "persistent_mismatch"
          },
          {
            "alias": "e",
            "expected": "present",
            "baseline": "unknown",
            "current": "confirmed_absent",
            "baselineCheck": "unknown",
            "currentCheck": "mismatched",
            "presenceTransition": "unknown",
            "alignmentTransition": "incomplete"
          },
          {
            "alias": "f",
            "expected": "present",
            "baseline": "confirmed_absent",
            "current": "unknown",
            "baselineCheck": "mismatched",
            "currentCheck": "unknown",
            "presenceTransition": "unknown",
            "alignmentTransition": "incomplete"
          },
          {
            "alias": "g",
            "expected": "unknown",
            "baseline": "present",
            "current": "confirmed_absent",
            "baselineCheck": "unknown",
            "currentCheck": "unknown",
            "presenceTransition": "became_absent",
            "alignmentTransition": "incomplete"
          }
        ],
        "counts": {
          "selected": 7,
          "baselineComparable": 5,
          "currentComparable": 5,
          "comparable": 4,
          "incomplete": 3,
          "baselineMatched": 2,
          "baselineMismatched": 3,
          "currentMatched": 2,
          "currentMismatched": 3,
          "sustainedMatch": 1,
          "newMatch": 1,
          "newMismatch": 1,
          "persistentMismatch": 1
        },
        "baselineMismatchSharePercent": 50,
        "currentMismatchSharePercent": 50
      }
    }
  }
];
const unscoredCases=[
  {
    "name": "aws_cloudwatch_log_event_selection_snapshot",
    "args": {
      "scopeAlias": "selected_logs",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "partial",
      "basis": "supplied_normalized_log_events",
      "categoryFilter": "request",
      "minimumSeverity": "warning",
      "rows": [
        {
          "eventAlias": "event_u2",
          "occurredAt": null,
          "streamAlias": "stream_u2",
          "categoryAlias": "other",
          "severity": null
        },
        {
          "eventAlias": "event_u3",
          "occurredAt": 200,
          "streamAlias": "stream_u3",
          "categoryAlias": "request",
          "severity": "error"
        },
        {
          "eventAlias": "event_u1",
          "occurredAt": 150,
          "streamAlias": null,
          "categoryAlias": null,
          "severity": "critical"
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "selected_logs",
      "windowStart": 100,
      "windowEnd": 200,
      "selectionState": "partial",
      "basis": "supplied_normalized_log_events",
      "categoryFilter": "request",
      "minimumSeverity": "warning",
      "rows": [
        {
          "eventAlias": "event_u1",
          "occurredAt": 150,
          "streamAlias": null,
          "categoryAlias": null,
          "severity": "critical",
          "timeCheck": "match",
          "categoryCheck": "unknown",
          "severityCheck": "match",
          "selection": "indeterminate"
        },
        {
          "eventAlias": "event_u3",
          "occurredAt": 200,
          "streamAlias": "stream_u3",
          "categoryAlias": "request",
          "severity": "error",
          "timeCheck": "mismatch",
          "categoryCheck": "match",
          "severityCheck": "match",
          "selection": "excluded"
        },
        {
          "eventAlias": "event_u2",
          "occurredAt": null,
          "streamAlias": "stream_u2",
          "categoryAlias": "other",
          "severity": null,
          "timeCheck": "unknown",
          "categoryCheck": "mismatch",
          "severityCheck": "unknown",
          "selection": "excluded"
        }
      ],
      "counts": {
        "supplied": 3,
        "knownInWindow": 1,
        "knownOutsideWindow": 1,
        "unknownTime": 1,
        "matched": 0,
        "excluded": 2,
        "indeterminate": 1,
        "resolvedInWindow": 0,
        "inWindowExcluded": 0,
        "matchedKnownStream": 0,
        "matchedUnknownStream": 0,
        "matchedDistinctKnownStreams": 0
      },
      "matchedEventAliases": [],
      "indeterminateEventAliases": [
        "event_u1"
      ],
      "matchedStreamCounts": [],
      "queryYieldPercent": null,
      "selectionResolutionFraction": 0.6666666666666666
    }
  },
  {
    "name": "pd_change_window_association_snapshot",
    "args": {
      "scopeAlias": "sample",
      "capturedAt": 1767225600,
      "selectionState": "complete",
      "basis": "supplied_common_origin_change_offsets",
      "windowSeconds": 7200,
      "eventOffsetSeconds": null,
      "beforeSeconds": 600,
      "afterSeconds": 300,
      "changes": [
        {
          "alias": "late",
          "offsetSeconds": 3901
        },
        {
          "alias": "missing",
          "offsetSeconds": null
        },
        {
          "alias": "early",
          "offsetSeconds": 2999
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "capturedAt": 1767225600,
      "selectionState": "complete",
      "basis": "supplied_common_origin_change_offsets",
      "windowSeconds": 7200,
      "eventOffsetSeconds": null,
      "beforeSeconds": 600,
      "afterSeconds": 300,
      "reviewWindow": null,
      "changes": [
        {
          "alias": "early",
          "offsetSeconds": 2999,
          "signedDeltaSeconds": null,
          "check": "unknown_event_time"
        },
        {
          "alias": "late",
          "offsetSeconds": 3901,
          "signedDeltaSeconds": null,
          "check": "unknown_event_time"
        },
        {
          "alias": "missing",
          "offsetSeconds": null,
          "signedDeltaSeconds": null,
          "check": "unknown_both_times"
        }
      ],
      "counts": {
        "selected": 3,
        "knownChangeTimes": 2,
        "comparable": 0,
        "beforeWindow": 0,
        "withinBeforeEvent": 0,
        "atEvent": 0,
        "withinAfterEvent": 0,
        "afterWindow": 0,
        "unknownEventTime": 2,
        "unknownChangeTime": 0,
        "unknownBothTimes": 1,
        "withinWindow": 0,
        "outsideWindow": 0
      },
      "nearestBeforeInWindowAliases": [],
      "atEventAliases": [],
      "nearestAfterInWindowAliases": [],
      "coverage": {
        "state": "partial",
        "comparableChangeFraction": 0
      },
      "inWindowSharePercent": null
    }
  },
  {
    "name": "vercel_env_presence_transition_snapshot",
    "args": {
      "scopeAlias": "sample",
      "target": "production",
      "baselineAt": 1000,
      "currentAt": 2000,
      "selectionState": "complete",
      "basis": "supplied_same_scope_target_env_presence",
      "rows": [
        {
          "alias": "d",
          "expected": "unknown",
          "baseline": "unknown",
          "current": "unknown"
        },
        {
          "alias": "b",
          "expected": "absent",
          "baseline": "present",
          "current": "unknown"
        },
        {
          "alias": "a",
          "expected": "present",
          "baseline": "unknown",
          "current": "confirmed_absent"
        },
        {
          "alias": "c",
          "expected": "unknown",
          "baseline": "confirmed_absent",
          "current": "present"
        }
      ]
    },
    "expectedFindings": {
      "scopeAlias": "sample",
      "target": "production",
      "baselineAt": 1000,
      "currentAt": 2000,
      "selectionState": "complete",
      "basis": "supplied_same_scope_target_env_presence",
      "rows": [
        {
          "alias": "a",
          "expected": "present",
          "baseline": "unknown",
          "current": "confirmed_absent",
          "baselineCheck": "unknown",
          "currentCheck": "mismatched",
          "presenceTransition": "unknown",
          "alignmentTransition": "incomplete"
        },
        {
          "alias": "b",
          "expected": "absent",
          "baseline": "present",
          "current": "unknown",
          "baselineCheck": "mismatched",
          "currentCheck": "unknown",
          "presenceTransition": "unknown",
          "alignmentTransition": "incomplete"
        },
        {
          "alias": "c",
          "expected": "unknown",
          "baseline": "confirmed_absent",
          "current": "present",
          "baselineCheck": "unknown",
          "currentCheck": "unknown",
          "presenceTransition": "became_present",
          "alignmentTransition": "incomplete"
        },
        {
          "alias": "d",
          "expected": "unknown",
          "baseline": "unknown",
          "current": "unknown",
          "baselineCheck": "unknown",
          "currentCheck": "unknown",
          "presenceTransition": "unknown",
          "alignmentTransition": "incomplete"
        }
      ],
      "counts": {
        "selected": 4,
        "baselineComparable": 1,
        "currentComparable": 1,
        "comparable": 0,
        "incomplete": 4,
        "baselineMatched": 0,
        "baselineMismatched": 1,
        "currentMatched": 0,
        "currentMismatched": 1,
        "sustainedMatch": 0,
        "newMatch": 0,
        "newMismatch": 0,
        "persistentMismatch": 0
      },
      "baselineMismatchSharePercent": null,
      "currentMismatchSharePercent": null
    }
  }
];
const legacy=["aws_cloudwatch_filter_log_events","pd_deployment_rca","vercel_broken_env_recovery_check"];
const bytes=(value:unknown)=>Buffer.byteLength(JSON.stringify(value),"utf8");

describe("qualified offline log selection, change windows and environment presence",()=>{
 it("preserves canonical scored results in both real stdio modes",async()=>{
  await verifySnapshotTextParity(fixture,cases,"HUGR_EVENT_CHANGE_ENVIRONMENT_STDIO");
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
   console.info("HUGR_EVENT_CHANGE_ENVIRONMENT_UNSCORED "+JSON.stringify({tool:t.name,structuredBytes:bytes(full[i]!.structuredContent),findingsParity:true,textModes:2}));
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
