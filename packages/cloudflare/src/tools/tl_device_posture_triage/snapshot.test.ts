import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, DevicePostureEvidenceInput, DevicePostureEvidenceFindings, assessDevicePostureEvidence } from "./snapshot.js";

// Handwritten inputs and complete expected findings. No analyzer produced these literals.
const fixtures = {
  "tool": "cf_device_posture_evidence_snapshot",
  "scored": {
    "input": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "ruleAlias": "focus",
      "basis": "supplied_device_posture_observations",
      "selectionState": "complete",
      "postureState": "complete",
      "fleetState": "complete",
      "ruleState": "complete",
      "integrationReference": {
        "state": "known",
        "alias": "integration_used"
      },
      "integrationsState": "complete",
      "selectedDevices": [
        "c",
        "b",
        "a"
      ],
      "posture": [
        {
          "deviceAlias": "z",
          "ruleAlias": "focus",
          "passed": false
        },
        {
          "deviceAlias": "c",
          "ruleAlias": "other",
          "passed": false
        },
        {
          "deviceAlias": "b",
          "ruleAlias": "focus",
          "passed": false
        },
        {
          "deviceAlias": "a",
          "ruleAlias": "focus",
          "passed": true
        }
      ],
      "fleet": [
        {
          "deviceAlias": "z",
          "connection": "connected",
          "observedAt": 900
        },
        {
          "deviceAlias": "b",
          "connection": "disconnected",
          "observedAt": 950
        },
        {
          "deviceAlias": "a",
          "connection": "connected",
          "observedAt": 900
        }
      ],
      "integrations": [
        {
          "alias": "integration_used",
          "configPresent": false
        },
        {
          "alias": "integration_unused",
          "configPresent": true
        }
      ]
    },
    "findings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "ruleAlias": "focus",
      "basis": "supplied_device_posture_observations",
      "selectionState": "complete",
      "postureState": "complete",
      "fleetState": "complete",
      "ruleState": "complete",
      "integrationReference": {
        "state": "known",
        "alias": "integration_used"
      },
      "integrationsState": "complete",
      "devices": [
        {
          "alias": "a",
          "postureIndex": 0,
          "posture": "reported_pass",
          "postureReason": "reported_result",
          "fleetIndex": 0,
          "fleet": "connected",
          "fleetReason": "reported_status"
        },
        {
          "alias": "b",
          "postureIndex": 1,
          "posture": "reported_fail",
          "postureReason": "reported_result",
          "fleetIndex": 1,
          "fleet": "disconnected",
          "fleetReason": "reported_status"
        },
        {
          "alias": "c",
          "postureIndex": null,
          "posture": "unknown",
          "postureReason": "observation_not_supplied",
          "fleetIndex": null,
          "fleet": "unknown",
          "fleetReason": "observation_not_supplied"
        }
      ],
      "posture": [
        {
          "deviceAlias": "a",
          "ruleAlias": "focus",
          "passed": true,
          "deviceIndex": 0
        },
        {
          "deviceAlias": "b",
          "ruleAlias": "focus",
          "passed": false,
          "deviceIndex": 1
        },
        {
          "deviceAlias": "c",
          "ruleAlias": "other",
          "passed": false,
          "deviceIndex": null
        },
        {
          "deviceAlias": "z",
          "ruleAlias": "focus",
          "passed": false,
          "deviceIndex": null
        }
      ],
      "fleet": [
        {
          "deviceAlias": "a",
          "connection": "connected",
          "observedAt": 900,
          "deviceIndex": 0
        },
        {
          "deviceAlias": "b",
          "connection": "disconnected",
          "observedAt": 950,
          "deviceIndex": 1
        },
        {
          "deviceAlias": "z",
          "connection": "connected",
          "observedAt": 900,
          "deviceIndex": null
        }
      ],
      "integrations": [
        {
          "alias": "integration_unused",
          "configPresent": true,
          "referenced": false
        },
        {
          "alias": "integration_used",
          "configPresent": false,
          "referenced": true
        }
      ],
      "integration": {
        "integrationIndex": 1,
        "classification": "referenced_observation"
      },
      "counts": {
        "selectedDevices": 3,
        "reportedPassDevices": 1,
        "reportedFailDevices": 1,
        "unknownPostureDevices": 1,
        "comparableDevices": 2,
        "connectedDevices": 1,
        "disconnectedDevices": 1,
        "otherFleetDevices": 0,
        "unknownFleetDevices": 1,
        "postureObservations": 4,
        "usedPostureObservations": 2,
        "unusedPostureObservations": 2,
        "fleetObservations": 3,
        "usedFleetObservations": 2,
        "unusedFleetObservations": 1,
        "integrationObservations": 2,
        "usedIntegrationObservations": 1,
        "unusedIntegrationObservations": 1
      },
      "postureByFleet": {
        "reported_pass": {
          "connected": 1,
          "disconnected": 0,
          "other": 0,
          "unknown": 0
        },
        "reported_fail": {
          "connected": 0,
          "disconnected": 1,
          "other": 0,
          "unknown": 0
        },
        "unknown": {
          "connected": 0,
          "disconnected": 0,
          "other": 0,
          "unknown": 1
        }
      },
      "coverage": {
        "state": "partial",
        "postureResolutionFraction": 0.6666666666666666
      },
      "reportedFailureSharePercent": 50
    },
    "score": 50,
    "confidence": 0.6666666666666666
  },
  "unscored": {
    "input": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "ruleAlias": "focus",
      "basis": "supplied_device_posture_observations",
      "selectionState": "complete",
      "postureState": "partial",
      "fleetState": "complete",
      "ruleState": "complete",
      "integrationReference": {
        "state": "known",
        "alias": "integration_used"
      },
      "integrationsState": "complete",
      "selectedDevices": [
        "c",
        "b",
        "a"
      ],
      "posture": [
        {
          "deviceAlias": "z",
          "ruleAlias": "focus",
          "passed": true
        },
        {
          "deviceAlias": "c",
          "ruleAlias": "other",
          "passed": false
        },
        {
          "deviceAlias": "a",
          "ruleAlias": "focus",
          "passed": null
        }
      ],
      "fleet": [
        {
          "deviceAlias": "z",
          "connection": "connected",
          "observedAt": 900
        },
        {
          "deviceAlias": "b",
          "connection": "disconnected",
          "observedAt": 950
        },
        {
          "deviceAlias": "a",
          "connection": "connected",
          "observedAt": 900
        }
      ],
      "integrations": [
        {
          "alias": "integration_used",
          "configPresent": false
        },
        {
          "alias": "integration_unused",
          "configPresent": true
        }
      ]
    },
    "findings": {
      "scopeAlias": "sample",
      "capturedAt": 1000,
      "ruleAlias": "focus",
      "basis": "supplied_device_posture_observations",
      "selectionState": "complete",
      "postureState": "partial",
      "fleetState": "complete",
      "ruleState": "complete",
      "integrationReference": {
        "state": "known",
        "alias": "integration_used"
      },
      "integrationsState": "complete",
      "devices": [
        {
          "alias": "a",
          "postureIndex": 0,
          "posture": "unknown",
          "postureReason": "result_unknown",
          "fleetIndex": 0,
          "fleet": "connected",
          "fleetReason": "reported_status"
        },
        {
          "alias": "b",
          "postureIndex": null,
          "posture": "unknown",
          "postureReason": "observation_not_supplied",
          "fleetIndex": 1,
          "fleet": "disconnected",
          "fleetReason": "reported_status"
        },
        {
          "alias": "c",
          "postureIndex": null,
          "posture": "unknown",
          "postureReason": "observation_not_supplied",
          "fleetIndex": null,
          "fleet": "unknown",
          "fleetReason": "observation_not_supplied"
        }
      ],
      "posture": [
        {
          "deviceAlias": "a",
          "ruleAlias": "focus",
          "passed": null,
          "deviceIndex": 0
        },
        {
          "deviceAlias": "c",
          "ruleAlias": "other",
          "passed": false,
          "deviceIndex": null
        },
        {
          "deviceAlias": "z",
          "ruleAlias": "focus",
          "passed": true,
          "deviceIndex": null
        }
      ],
      "fleet": [
        {
          "deviceAlias": "a",
          "connection": "connected",
          "observedAt": 900,
          "deviceIndex": 0
        },
        {
          "deviceAlias": "b",
          "connection": "disconnected",
          "observedAt": 950,
          "deviceIndex": 1
        },
        {
          "deviceAlias": "z",
          "connection": "connected",
          "observedAt": 900,
          "deviceIndex": null
        }
      ],
      "integrations": [
        {
          "alias": "integration_unused",
          "configPresent": true,
          "referenced": false
        },
        {
          "alias": "integration_used",
          "configPresent": false,
          "referenced": true
        }
      ],
      "integration": {
        "integrationIndex": 1,
        "classification": "referenced_observation"
      },
      "counts": {
        "selectedDevices": 3,
        "reportedPassDevices": 0,
        "reportedFailDevices": 0,
        "unknownPostureDevices": 3,
        "comparableDevices": 0,
        "connectedDevices": 1,
        "disconnectedDevices": 1,
        "otherFleetDevices": 0,
        "unknownFleetDevices": 1,
        "postureObservations": 3,
        "usedPostureObservations": 1,
        "unusedPostureObservations": 2,
        "fleetObservations": 3,
        "usedFleetObservations": 2,
        "unusedFleetObservations": 1,
        "integrationObservations": 2,
        "usedIntegrationObservations": 1,
        "unusedIntegrationObservations": 1
      },
      "postureByFleet": {
        "reported_pass": {
          "connected": 0,
          "disconnected": 0,
          "other": 0,
          "unknown": 0
        },
        "reported_fail": {
          "connected": 0,
          "disconnected": 0,
          "other": 0,
          "unknown": 0
        },
        "unknown": {
          "connected": 1,
          "disconnected": 1,
          "other": 0,
          "unknown": 1
        }
      },
      "coverage": {
        "state": "partial",
        "postureResolutionFraction": 0
      },
      "reportedFailureSharePercent": null
    },
    "reason": "insufficient_evidence",
    "score": null,
    "confidence": null
  }
};
const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => DevicePostureEvidenceInput.parse(fixtures.scored.input);
function scored(raw: unknown = base()) {
  const result = assessDevicePostureEvidence(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected comparable posture observations");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, DevicePostureEvidenceFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
}
function unscored(raw: unknown) {
  const result = assessDevicePostureEvidence(raw, now);
  if (result.kind !== "not_scored") throw Error("Expected unresolved posture denominator");
  expect(DevicePostureEvidenceFindings.safeParse(result.findings).success).toBe(true);
  return result;
}
const one = () => ({ ...base(), selectedDevices: ["a"],
  posture: [{ deviceAlias: "a", ruleAlias: "focus", passed: true }],
  fleet: [{ deviceAlias: "a", connection: "connected", observedAt: 900 }],
  integrationReference: { state: "none" }, integrations: [] });

describe(TOOL, () => {
  it("retains full independently calculated joins, unused evidence and descriptive shares", () => {
    const e = scored();
    expect(e.findings).toEqual(fixtures.scored.findings);
    expect(e.decision).toMatchObject({ score: 50, confidence: 2 / 3, verdict: "partial_device_posture_evidence", counts: fixtures.scored.findings.counts });
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.next_actions).toEqual([]);
    expect(e.onset.detected).toBe(false);
    expect(e.memory.persisted).toBe(false);
  });

  it("retains all contextual and unrelated known evidence when no posture denominator exists", () => {
    expect(unscored(fixtures.unscored.input)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: fixtures.unscored.findings });
  });

  it("joins both device and rule, leaving other-rule failures and unselected-device results unused", () => {
    const e = scored({ ...one(), posture: [
      { deviceAlias: "a", ruleAlias: "other", passed: false },
      { deviceAlias: "z", ruleAlias: "focus", passed: false },
      { deviceAlias: "a", ruleAlias: "focus", passed: true },
    ] });
    expect(e.findings.posture.map(r => [r.deviceAlias, r.ruleAlias, r.deviceIndex])).toEqual([["a", "focus", 0], ["a", "other", null], ["z", "focus", null]]);
    expect(e.findings.devices[0]).toMatchObject({ posture: "reported_pass", postureIndex: 0 });
    expect(e.findings.counts).toMatchObject({ comparableDevices: 1, usedPostureObservations: 1, unusedPostureObservations: 2 });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    const missing = unscored({ ...one(), posture: [{ deviceAlias: "a", ruleAlias: "other", passed: false }] });
    expect(missing.findings.devices[0]).toMatchObject({ posture: "unknown", postureIndex: null, postureReason: "observation_not_supplied" });
    expect(missing.findings.posture[0]?.deviceIndex).toBeNull();
  });

  it("keeps known pass, known failure and explicit unknown results distinct", () => {
    for (const [passed, score] of [[true, 0], [false, 100]] as const) {
      const e = scored({ ...one(), posture: [{ deviceAlias: "a", ruleAlias: "focus", passed }] });
      expect(e.decision).toMatchObject({ score, confidence: 1 });
      expect(e.findings.devices[0]?.postureReason).toBe("reported_result");
    }
    const result = unscored({ ...one(), posture: [{ deviceAlias: "a", ruleAlias: "focus", passed: null }] });
    expect(result.findings.devices[0]).toMatchObject({ posture: "unknown", postureIndex: 0, postureReason: "result_unknown" });
    expect(result.findings.coverage.postureResolutionFraction).toBe(0);
  });

  it.each(["complete", "partial", "unavailable"] as const)("keeps omitted focal results unknown under a %s posture source", postureState => {
    const result = unscored({ ...base(), postureState, posture: [] });
    expect(result.findings.devices.map(r => [r.posture, r.postureIndex, r.postureReason])).toEqual(Array.from({ length: 3 }, () => ["unknown", null, postureState === "unavailable" ? "source_unavailable" : "observation_not_supplied"]));
    expect(result.findings.counts).toMatchObject({ reportedPassDevices: 0, reportedFailDevices: 0, unknownPostureDevices: 3 });
    expect(result.findings.fleet).toEqual(fixtures.scored.findings.fleet);
    expect(result.findings.integrations).toEqual(fixtures.scored.findings.integrations);
    expect(result.findings.coverage.postureResolutionFraction).toBe(0);
    expect(result.findings.postureState).toBe(postureState);
  });

  it.each(["complete", "partial", "unavailable"] as const)("keeps missing fleet evidence separate under a %s fleet source", fleetState => {
    const e = scored({ ...base(), fleetState, fleet: [] });
    expect(e.decision).toMatchObject({ score: 50, confidence: 2 / 3 });
    expect(e.findings.devices.map(d => [d.fleet, d.fleetReason])).toEqual(Array.from({ length: 3 }, () => ["unknown", fleetState === "unavailable" ? "source_unavailable" : "observation_not_supplied"]));
    expect(e.findings.postureByFleet).toEqual({
      reported_pass: { connected: 0, disconnected: 0, other: 0, unknown: 1 },
      reported_fail: { connected: 0, disconnected: 0, other: 0, unknown: 1 },
      unknown: { connected: 0, disconnected: 0, other: 0, unknown: 1 },
    });
  });

  it("does not turn an 80-percent connection pattern into a cause or alter posture metrics", () => {
    const selectedDevices = ["a", "b", "c", "d", "e"];
    const raw = { ...one(), selectedDevices, posture: selectedDevices.map(deviceAlias => ({ deviceAlias, ruleAlias: "focus", passed: false })) };
    const connected = scored({ ...raw, fleet: selectedDevices.map((deviceAlias, i) => ({ deviceAlias, connection: i < 4 ? "connected" : "disconnected", observedAt: 900 })) });
    const disconnected = scored({ ...raw, fleet: selectedDevices.map((deviceAlias, i) => ({ deviceAlias, connection: i < 4 ? "disconnected" : "connected", observedAt: 900 })) });
    for (const e of [connected, disconnected]) {
      expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "reported_posture_failures" });
      expect(e.next_actions).toEqual([]);
      expect(e.impact.blast_radius.operational_impact_known).toBe(false);
      expect(e.findings.counts.comparableDevices).toBe(5);
    }
    expect(connected.findings.postureByFleet.reported_fail.connected).toBe(4);
    expect(disconnected.findings.postureByFleet.reported_fail.disconnected).toBe(4);
  });

  it("retains independent fleet timestamps and other/unknown statuses without inventing temporal alignment", () => {
    for (const observedAt of [1, 4_102_444_800, null]) {
      const e = scored({ ...one(), fleet: [{ deviceAlias: "a", connection: "other", observedAt }] });
      expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
      expect(e.findings.fleet[0]?.observedAt).toBe(observedAt);
      expect(e.findings.devices[0]).toMatchObject({ fleet: "other", fleetReason: "reported_status" });
      expect(e.findings.coverage.state).toBe(observedAt === null ? "partial" : "complete");
    }
    const e = scored({ ...one(), fleet: [{ deviceAlias: "a", connection: "unknown", observedAt: 900 }] });
    expect(e.findings.devices[0]).toMatchObject({ fleet: "unknown", fleetReason: "status_unknown", fleetIndex: 0 });
    expect(e.decision.confidence).toBe(1);
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("distinguishes absent/unknown references, missing selections and unavailable integration evidence", () => {
    const cases = [
      { integrationReference: { state: "none" }, integrationsState: "complete", classification: "reference_absent" },
      { integrationReference: { state: "unknown" }, integrationsState: "complete", classification: "reference_unknown" },
      { integrationReference: { state: "known", alias: "missing" }, integrationsState: "complete", classification: "not_in_complete_selection" },
      { integrationReference: { state: "known", alias: "missing" }, integrationsState: "partial", classification: "observation_not_supplied" },
      { integrationReference: { state: "known", alias: "missing" }, integrationsState: "unavailable", classification: "source_unavailable" },
    ];
    for (const { classification, ...fields } of cases) {
      const e = scored({ ...one(), ...fields });
      expect(e.findings.integration).toEqual({ integrationIndex: null, classification });
      expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    }
  });

  it("retains configuration presence independently from posture, including false and unknown", () => {
    for (const configPresent of [true, false, null]) {
      const e = scored({ ...one(), integrationReference: { state: "known", alias: "used" },
        integrations: [{ alias: "unused", configPresent: true }, { alias: "used", configPresent }] });
      expect(e.findings.integration).toEqual({ integrationIndex: 1, classification: "referenced_observation" });
      expect(e.findings.integrations).toEqual([{ alias: "unused", configPresent: true, referenced: false }, { alias: "used", configPresent, referenced: true }]);
      expect(e.findings.coverage.state).toBe(configPresent === null ? "partial" : "complete");
      expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    }
  });

  it("preserves known observations from partial sources without changing the posture-only denominator", () => {
    const e = scored({ ...one(), selectionState: "partial", postureState: "partial", fleetState: "partial", ruleState: "partial", integrationsState: "partial" });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_device_posture_evidence" });
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
    expect(e.findings.coverage).toEqual({ state: "partial", postureResolutionFraction: 1 });
    const unrelatedUnknown = scored({ ...one(), posture: [...one().posture, { deviceAlias: "unused", ruleAlias: "other", passed: null }] });
    expect(unrelatedUnknown.findings.coverage).toEqual({ state: "partial", postureResolutionFraction: 1 });
    expect(unrelatedUnknown.findings.posture[1]?.deviceIndex).toBeNull();
  });

  it.each(["complete", "partial", "unavailable"] as const)("retains other families with an empty %s device selection", selectionState => {
    const result = unscored({ ...base(), selectionState, selectedDevices: [] });
    expect(result.findings.selectionState).toBe(selectionState);
    expect(result.findings.coverage.postureResolutionFraction).toBeNull();
    expect(result.findings.reportedFailureSharePercent).toBeNull();
    expect(result.findings.devices).toEqual([]);
    expect(result.findings.posture).toHaveLength(4);
    expect(result.findings.posture.every(r => r.deviceIndex === null)).toBe(true);
    expect(result.findings.fleet.every(r => r.deviceIndex === null)).toBe(true);
    expect(result.findings.integration).toEqual({ integrationIndex: 1, classification: "referenced_observation" });
  });

  it("retains complete empty versus unavailable sources without inventing an empty-population score", () => {
    const empty = { ...one(), selectedDevices: [], posture: [], fleet: [] };
    const complete = unscored(empty);
    expect(complete.findings.coverage).toEqual({ state: "complete", postureResolutionFraction: null });
    const unavailable = unscored({ ...empty, selectionState: "unavailable", postureState: "unavailable", fleetState: "unavailable",
      ruleState: "unavailable", integrationReference: { state: "unknown" }, integrationsState: "unavailable" });
    expect(unavailable.findings.coverage).toEqual({ state: "partial", postureResolutionFraction: null });
    expect(unavailable.findings.integration.classification).toBe("reference_unknown");
    expect(unavailable.findings.ruleState).toBe("unavailable");
  });

  it("rejects ambiguous duplicate joins, inconsistent unavailable sources and unavailable known references", () => {
    const s = base();
    for (const value of [
      { ...s, selectedDevices: ["a", "a"] },
      { ...s, posture: [{ deviceAlias: "a", ruleAlias: "focus", passed: true }, { deviceAlias: "a", ruleAlias: "focus", passed: false }] },
      { ...s, fleet: [s.fleet[0], s.fleet[0]] }, { ...s, integrations: [s.integrations[0], s.integrations[0]] },
      { ...s, selectionState: "unavailable" }, { ...s, postureState: "unavailable" }, { ...s, fleetState: "unavailable" },
      { ...s, integrationsState: "unavailable" }, { ...s, ruleState: "unavailable" },
      { ...s, ruleState: "unavailable", integrationReference: { state: "none" } },
    ]) expect(DevicePostureEvidenceInput.safeParse(value).success).toBe(false);
  });

  it("rejects raw or cross-variant fields, missing observations and malformed categories", () => {
    const s = base();
    for (const raw of [
      { ...s, userEmail: "unsupported" }, { ...s, rawDevice: {} }, { ...s, basis: "live_posture" },
      { ...s, posture: [{ ...s.posture[0], deviceName: "unsupported" }] },
      { ...s, posture: [{ ...s.posture[0], passed: "false" }] }, { ...s, posture: [{ ...s.posture[0], passed: undefined }] },
      { ...s, fleet: [{ ...s.fleet[0], ip: "unsupported" }] }, { ...s, fleet: [{ ...s.fleet[0], connection: "healthy" }] },
      { ...s, fleet: [{ ...s.fleet[0], observedAt: undefined }] },
      { ...s, integrations: [{ ...s.integrations[0], config: { secret: "unsupported" } }] },
      { ...s, integrations: [{ ...s.integrations[0], configPresent: undefined }] },
      { ...s, integrationReference: { state: "none", alias: "hidden" } },
      { ...s, integrationReference: { state: "unknown", alias: "hidden" } },
      { ...s, integrationReference: { state: "known" } }, { ...s, integrationReference: { state: "known", alias: "x", config: {} } },
    ]) expect(DevicePostureEvidenceInput.safeParse(raw).success).toBe(false);
  });

  it("enforces shared alias and epoch bounds plus every collection cardinality", () => {
    const s = base();
    for (const alias of ["", "a".repeat(49), "raw/id", "a.b", "a b", "é", undefined]) {
      expect(DevicePostureEvidenceInput.safeParse({ ...s, selectedDevices: [alias] }).success).toBe(false);
      expect(DevicePostureEvidenceInput.safeParse({ ...s, posture: [{ ...s.posture[0], ruleAlias: alias }] }).success).toBe(false);
      expect(DevicePostureEvidenceInput.safeParse({ ...s, integrationReference: { state: "known", alias } }).success).toBe(false);
    }
    for (const capturedAt of [0, -1, 1.5, 4_102_444_801, Infinity, Number.NaN, "1000"]) {
      expect(DevicePostureEvidenceInput.safeParse({ ...s, capturedAt }).success).toBe(false);
      expect(DevicePostureEvidenceInput.safeParse({ ...s, fleet: [{ ...s.fleet[0], observedAt: capturedAt }] }).success).toBe(false);
    }
    for (const raw of [
      { ...s, selectedDevices: Array.from({ length: 13 }, (_, i) => "d" + i) },
      { ...s, posture: Array.from({ length: 17 }, (_, i) => ({ deviceAlias: "d" + i, ruleAlias: "focus", passed: false })) },
      { ...s, fleet: Array.from({ length: 13 }, (_, i) => ({ deviceAlias: "d" + i, connection: "connected", observedAt: 900 })) },
      { ...s, integrations: Array.from({ length: 7 }, (_, i) => ({ alias: "i" + i, configPresent: false })) },
    ]) expect(DevicePostureEvidenceInput.safeParse(raw).success).toBe(false);
  });

  it("rejects fabricated classifications, reverse witnesses, cross-tabs, counts, ratios and order", () => {
    const f = fixtures.scored.findings;
    for (const value of [
      { ...f, devices: [{ ...f.devices[0], posture: "reported_fail" }, ...f.devices.slice(1)] },
      { ...f, devices: [{ ...f.devices[0], postureIndex: 1 }, ...f.devices.slice(1)] },
      { ...f, devices: [{ ...f.devices[0], fleetIndex: 1 }, ...f.devices.slice(1)] },
      { ...f, devices: [{ ...f.devices[0], postureReason: "result_unknown" }, ...f.devices.slice(1)] },
      { ...f, devices: [...f.devices].reverse() },
      { ...f, posture: [f.posture[0], f.posture[1], { ...f.posture[2], deviceIndex: 2 }, f.posture[3]] },
      { ...f, posture: [...f.posture].reverse() },
      { ...f, fleet: [{ ...f.fleet[0], deviceIndex: 1 }, ...f.fleet.slice(1)] },
      { ...f, fleet: [...f.fleet].reverse() },
      { ...f, integrations: [{ ...f.integrations[0], referenced: true }, f.integrations[1]] },
      { ...f, integration: { integrationIndex: 0, classification: "referenced_observation" } },
      { ...f, integration: { integrationIndex: null, classification: "reference_absent" } },
      { ...f, counts: { ...f.counts, reportedFailDevices: 2 } },
      { ...f, counts: { ...f.counts, usedPostureObservations: 4 } },
      { ...f, postureByFleet: { ...f.postureByFleet, reported_fail: { connected: 1, disconnected: 0, other: 0, unknown: 0 } } },
      { ...f, coverage: { state: "complete", postureResolutionFraction: 1 } },
      { ...f, reportedFailureSharePercent: 100 }, { ...f, postureState: "unavailable" },
      { ...f, integrationReference: { state: "known", alias: "different" } },
      { ...f, extra: "unsupported" }, { ...f, fleet: [{ ...f.fleet[0], rawPayload: {} }, ...f.fleet.slice(1)] },
    ]) expect(DevicePostureEvidenceFindings.safeParse(value).success).toBe(false);
  });

  it("is deterministic across all input orderings and reporting clocks without mutating observations", () => {
    const input = base(), before = JSON.stringify(input), e = scored(input);
    expect(scored({ ...input, selectedDevices: [...input.selectedDevices].reverse(), posture: [...input.posture].reverse(),
      fleet: [...input.fleet].reverse(), integrations: [...input.integrations].reverse() })).toEqual(e);
    expect(JSON.stringify(input)).toBe(before);
    const later = assessDevicePostureEvidence(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored observations");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains maximum evidence, longest missing witnesses and whole scored/unscored records within 20 KB", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const selectedDevices = Array.from({ length: 12 }, (_, i) => alias("d", i));
    const raw = { ...base(), scopeAlias: "s".repeat(48), ruleAlias: "r".repeat(48), capturedAt: 4_102_444_800,
      selectedDevices, integrationReference: { state: "known", alias: "i".repeat(48) },
      posture: Array.from({ length: 16 }, (_, i) => ({ deviceAlias: i === 0 ? selectedDevices[0] : alias("p", i), ruleAlias: "r".repeat(48), passed: false })),
      fleet: Array.from({ length: 12 }, (_, i) => ({ deviceAlias: alias("f", i), connection: "disconnected", observedAt: 4_102_444_800 })),
      integrations: Array.from({ length: 6 }, (_, i) => ({ alias: alias("j", i), configPresent: false })),
    };
    const e = scored(raw);
    const matched = scored({ ...raw, posture: raw.posture.map((r, i) => ({ ...r, deviceAlias: i < 12 ? selectedDevices[i] : r.deviceAlias })),
      fleet: raw.fleet.map((r, i) => ({ ...r, deviceAlias: selectedDevices[i] })) });
    const noFocal = unscored({ ...raw, posture: raw.posture.map((r, i) => ({ ...r, deviceAlias: alias("p", i) })) });
    const record = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: noFocal.findings };
    const envelopeBytes = Math.max(Buffer.byteLength(JSON.stringify(e)), Buffer.byteLength(JSON.stringify(matched)));
    const unscoredBytes = Buffer.byteLength(JSON.stringify(record));
    console.info("HUGR_DEVICE_POSTURE_EVIDENCE_BOUND " + JSON.stringify({ tool: TOOL, devices: 12, posture: 16, fleet: 12, integrations: 6,
      inputBytes: Buffer.byteLength(JSON.stringify(raw)), envelopeBytes, unscoredBytes, providerCalls: 0, providerCallBasis: "source_review_only" }));
    expect(envelopeBytes).toBeLessThanOrEqual(20_000);
    expect(unscoredBytes).toBeLessThanOrEqual(20_000);
    for (const f of [e.findings, matched.findings, noFocal.findings]) {
      expect(f.devices).toHaveLength(12);
      expect(f.posture).toHaveLength(16);
      expect(f.fleet).toHaveLength(12);
      expect(f.integrations).toHaveLength(6);
      expect(f.integration).toEqual({ integrationIndex: null, classification: "not_in_complete_selection" });
    }
    expect(e.findings.counts).toMatchObject({ comparableDevices: 1, unknownPostureDevices: 11, unusedPostureObservations: 15, unusedFleetObservations: 12, unusedIntegrationObservations: 6 });
    expect(noFocal.findings.posture.every(r => r.deviceIndex === null)).toBe(true);
    expect(noFocal.findings.fleet.every(r => r.deviceIndex === null)).toBe(true);
    expect(noFocal.findings.integrations.every(r => r.referenced === false)).toBe(true);
  });
});
