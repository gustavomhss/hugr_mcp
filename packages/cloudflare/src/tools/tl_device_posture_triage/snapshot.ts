// Pure reconciliation of supplied posture results and independent contextual observations.
// No device discovery, integration credentials, provider calls or causal diagnosis.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_device_posture_evidence_snapshot";
const reference = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), alias: observationId }),
  z.strictObject({ state: z.literal("none") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const connection = z.enum(["connected", "disconnected", "other", "unknown"]);
const postureRow = z.strictObject({ deviceAlias: observationId, ruleAlias: observationId, passed: z.boolean().nullable() });
const fleetRow = z.strictObject({ deviceAlias: observationId, connection, observedAt: epochSeconds.nullable() });
const integrationRow = z.strictObject({ alias: observationId, configPresent: z.boolean().nullable() });
const context = {
  scopeAlias: observationId, capturedAt: epochSeconds, ruleAlias: observationId,
  basis: z.literal("supplied_device_posture_observations"),
  selectionState: sourceState, postureState: sourceState, fleetState: sourceState,
  ruleState: sourceState, integrationReference: reference, integrationsState: sourceState,
};
const postureKey = (r: { deviceAlias: string; ruleAlias: string }) => r.deviceAlias + "/" + r.ruleAlias;

export const DevicePostureEvidenceInput = z.strictObject({
  ...context,
  selectedDevices: z.array(observationId).max(12),
  posture: z.array(postureRow).max(16),
  fleet: z.array(fleetRow).max(12),
  integrations: z.array(integrationRow).max(6),
}).superRefine((s, ctx) => {
  for (const [path, values] of [
    ["selectedDevices", s.selectedDevices], ["posture", s.posture.map(postureKey)],
    ["fleet", s.fleet.map(r => r.deviceAlias)], ["integrations", s.integrations.map(r => r.alias)],
  ] as const) {
    if (new Set(values).size !== values.length) ctx.addIssue({ code: "custom", path: [path], message: "Duplicate observation identity" });
  }
  for (const [path, state, rows] of [
    ["selectedDevices", s.selectionState, s.selectedDevices], ["posture", s.postureState, s.posture],
    ["fleet", s.fleetState, s.fleet], ["integrations", s.integrationsState, s.integrations],
  ] as const) {
    if (state === "unavailable" && rows.length > 0) ctx.addIssue({ code: "custom", path: [path], message: "Unavailable source cannot carry observations" });
  }
  if (s.ruleState === "unavailable" && s.integrationReference.state !== "unknown") {
    ctx.addIssue({ code: "custom", path: ["integrationReference"], message: "Unavailable rule cannot establish its integration reference" });
  }
});
type Input = z.infer<typeof DevicePostureEvidenceInput>;
const deviceIndex = z.number().int().min(0).max(11).nullable();
const postureClassification = z.enum(["reported_pass", "reported_fail", "unknown"]);
const postureReason = z.enum(["reported_result", "result_unknown", "observation_not_supplied", "source_unavailable"]);
const fleetReason = z.enum(["reported_status", "status_unknown", "observation_not_supplied", "source_unavailable"]);
const integrationClassification = z.enum([
  "reference_absent", "reference_unknown", "referenced_observation", "not_in_complete_selection",
  "observation_not_supplied", "source_unavailable",
]);
const deviceFinding = z.strictObject({
  alias: observationId,
  postureIndex: z.number().int().min(0).max(15).nullable(), posture: postureClassification, postureReason,
  fleetIndex: z.number().int().min(0).max(11).nullable(), fleet: connection, fleetReason,
});
const count = z.number().int().min(0).max(16);
const fleetCounts = z.strictObject({ connected: count, disconnected: count, other: count, unknown: count });

function derive(s: Input) {
  const aliases = [...s.selectedDevices].sort(compare);
  const selected = new Map(aliases.map((alias, i) => [alias, i]));
  const posture = [...s.posture].sort((a, b) => compare(a.deviceAlias, b.deviceAlias) || compare(a.ruleAlias, b.ruleAlias))
    .map(r => ({ ...r, deviceIndex: r.ruleAlias === s.ruleAlias ? selected.get(r.deviceAlias) ?? null : null }));
  const fleet = [...s.fleet].sort((a, b) => compare(a.deviceAlias, b.deviceAlias))
    .map(r => ({ ...r, deviceIndex: selected.get(r.deviceAlias) ?? null }));
  const integrations = [...s.integrations].sort((a, b) => compare(a.alias, b.alias))
    .map(r => ({ ...r, referenced: s.integrationReference.state === "known" && s.integrationReference.alias === r.alias }));
  const postureIndexes = new Map(posture.map((r, i) => [postureKey(r), i]));
  const fleetIndexes = new Map(fleet.map((r, i) => [r.deviceAlias, i]));
  const devices: z.infer<typeof deviceFinding>[] = aliases.map(alias => {
    const pi = postureIndexes.get(postureKey({ deviceAlias: alias, ruleAlias: s.ruleAlias })) ?? null;
    const fi = fleetIndexes.get(alias) ?? null;
    const p = pi === null ? null : posture[pi]!;
    const f = fi === null ? null : fleet[fi]!;
    return {
      alias, postureIndex: pi,
      posture: p?.passed === true ? "reported_pass" : p?.passed === false ? "reported_fail" : "unknown",
      postureReason: !p ? s.postureState === "unavailable" ? "source_unavailable" : "observation_not_supplied"
        : p.passed === null ? "result_unknown" : "reported_result",
      fleetIndex: fi, fleet: f?.connection ?? "unknown",
      fleetReason: !f ? s.fleetState === "unavailable" ? "source_unavailable" : "observation_not_supplied"
        : f.connection === "unknown" ? "status_unknown" : "reported_status",
    };
  });
  const ii = integrations.findIndex(r => r.referenced);
  const integration: { integrationIndex: number | null; classification: z.infer<typeof integrationClassification> } = {
    integrationIndex: ii < 0 ? null : ii,
    classification: s.integrationReference.state === "none" ? "reference_absent"
      : s.integrationReference.state === "unknown" ? "reference_unknown"
      : ii >= 0 ? "referenced_observation"
      : s.integrationsState === "complete" ? "not_in_complete_selection"
      : s.integrationsState === "unavailable" ? "source_unavailable" : "observation_not_supplied",
  };
  const reportedPassDevices = devices.filter(d => d.posture === "reported_pass").length;
  const reportedFailDevices = devices.filter(d => d.posture === "reported_fail").length;
  const comparableDevices = reportedPassDevices + reportedFailDevices;
  const usedPostureObservations = posture.filter(r => r.deviceIndex !== null).length;
  const usedFleetObservations = fleet.filter(r => r.deviceIndex !== null).length;
  const usedIntegrationObservations = ii < 0 ? 0 : 1;
  const counts = {
    selectedDevices: devices.length, reportedPassDevices, reportedFailDevices,
    unknownPostureDevices: devices.length - comparableDevices, comparableDevices,
    connectedDevices: devices.filter(d => d.fleet === "connected").length,
    disconnectedDevices: devices.filter(d => d.fleet === "disconnected").length,
    otherFleetDevices: devices.filter(d => d.fleet === "other").length,
    unknownFleetDevices: devices.filter(d => d.fleet === "unknown").length,
    postureObservations: posture.length, usedPostureObservations, unusedPostureObservations: posture.length - usedPostureObservations,
    fleetObservations: fleet.length, usedFleetObservations, unusedFleetObservations: fleet.length - usedFleetObservations,
    integrationObservations: integrations.length, usedIntegrationObservations,
    unusedIntegrationObservations: integrations.length - usedIntegrationObservations,
  };
  const emptyFleetCounts = () => ({ connected: 0, disconnected: 0, other: 0, unknown: 0 });
  const postureByFleet = { reported_pass: emptyFleetCounts(), reported_fail: emptyFleetCounts(), unknown: emptyFleetCounts() };
  for (const d of devices) postureByFleet[d.posture][d.fleet]++;
  const partial = [s.selectionState, s.postureState, s.fleetState, s.ruleState, s.integrationsState].some(state => state !== "complete")
    || counts.unknownPostureDevices > 0 || counts.unknownFleetDevices > 0
    || posture.some(r => r.passed === null) || fleet.some(r => r.connection === "unknown" || r.observedAt === null)
    || integrations.some(r => r.configPresent === null)
    || (integration.classification !== "reference_absent" && integration.classification !== "referenced_observation");
  const { selectedDevices: _selectedDevices, ...retained } = s;
  return {
    ...retained, devices, posture, fleet, integrations, integration, counts, postureByFleet,
    coverage: { state: partial ? "partial" as const : "complete" as const,
      postureResolutionFraction: devices.length > 0 ? comparableDevices / devices.length : null },
    reportedFailureSharePercent: comparableDevices > 0 ? pct(reportedFailDevices, comparableDevices) : null,
  };
}

export const DevicePostureEvidenceFindings = z.strictObject({
  ...context,
  devices: z.array(deviceFinding).max(12),
  posture: z.array(postureRow.extend({ deviceIndex })).max(16),
  fleet: z.array(fleetRow.extend({ deviceIndex })).max(12),
  integrations: z.array(integrationRow.extend({ referenced: z.boolean() })).max(6),
  integration: z.strictObject({ integrationIndex: z.number().int().min(0).max(5).nullable(), classification: integrationClassification }),
  counts: z.strictObject({
    selectedDevices: count, reportedPassDevices: count, reportedFailDevices: count, unknownPostureDevices: count,
    comparableDevices: count, connectedDevices: count, disconnectedDevices: count, otherFleetDevices: count, unknownFleetDevices: count,
    postureObservations: count, usedPostureObservations: count, unusedPostureObservations: count,
    fleetObservations: count, usedFleetObservations: count, unusedFleetObservations: count,
    integrationObservations: count, usedIntegrationObservations: count, unusedIntegrationObservations: count,
  }),
  postureByFleet: z.strictObject({ reported_pass: fleetCounts, reported_fail: fleetCounts, unknown: fleetCounts }),
  coverage: z.strictObject({ state: z.enum(["complete", "partial"]), postureResolutionFraction: z.number().min(0).max(1).nullable() }),
  reportedFailureSharePercent: z.number().min(0).max(100).nullable(),
}).superRefine((f, ctx) => {
  const { devices, posture, fleet, integrations, integration: _integration, counts: _counts,
    postureByFleet: _postureByFleet, coverage: _coverage, reportedFailureSharePercent: _share, ...base } = f;
  const parsed = DevicePostureEvidenceInput.safeParse({
    ...base, selectedDevices: devices.map(d => d.alias),
    posture: posture.map(({ deviceIndex: _index, ...r }) => r),
    fleet: fleet.map(({ deviceIndex: _index, ...r }) => r),
    integrations: integrations.map(({ referenced: _referenced, ...r }) => r),
  });
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "Findings contain inconsistent source observations" });
    return;
  }
  const expected = derive(parsed.data);
  for (const key of ["devices", "posture", "fleet", "integrations", "integration", "counts", "postureByFleet", "coverage", "reportedFailureSharePercent"] as const) {
    if (JSON.stringify(f[key]) !== JSON.stringify(expected[key])) {
      ctx.addIssue({ code: "custom", path: [key], message: "Derived evidence does not match retained observations" });
    }
  }
});
type Findings = z.infer<typeof DevicePostureEvidenceFindings>;

export function assessDevicePostureEvidence(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = DevicePostureEvidenceInput.parse(raw);
  const findings = DevicePostureEvidenceFindings.parse(derive(s));
  if (findings.reportedFailureSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const coverage = findings.coverage.postureResolutionFraction!;
  const partial = findings.coverage.state === "partial";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied normalized device posture and contextual observations" },
    decision: {
      verdict: partial ? "partial_device_posture_evidence" : findings.counts.reportedFailDevices > 0 ? "reported_posture_failures" : "reported_posture_passes",
      headline: findings.counts.reportedFailDevices + " / " + findings.counts.comparableDevices + " comparable selected devices report false for the focal posture rule.",
      score: findings.reportedFailureSharePercent,
      score_semantics: "Reported false / (reported true + reported false) focal-rule observations among selected devices (%). Supplied results only, not actual compliance, authentication, cause or risk.",
      confidence: coverage, counts: findings.counts,
      rationale: [
        "Posture joins use both the selected device alias and focal rule alias. Unknown results, omitted observations and other rules cannot become a pass or failure.",
        "Confidence is known focal posture results / selected devices. Fleet status, timestamps and integration observations never expand that denominator.",
        "The posture-by-fleet table describes only supplied associations. Configuration presence, a connection category or a large group does not establish integration health, contemporaneous events, causation or authorization.",
      ],
    },
    sources: [
      { source: "supplied_device_selection", status: s.selectionState === "complete" ? "ok" : "degraded", records: s.selectedDevices.length },
      { source: "supplied_posture_observations", status: s.postureState === "complete" && findings.counts.unknownPostureDevices === 0 && !s.posture.some(r => r.passed === null) ? "ok" : "degraded", records: s.posture.length },
      { source: "supplied_fleet_observations", status: s.fleetState === "complete" && findings.counts.unknownFleetDevices === 0 && !s.fleet.some(r => r.observedAt === null || r.connection === "unknown") ? "ok" : "degraded", records: s.fleet.length },
      { source: "supplied_rule_reference", status: s.ruleState === "complete" && s.integrationReference.state !== "unknown" ? "ok" : "degraded", records: s.ruleState === "unavailable" ? 0 : 1 },
      { source: "supplied_integration_observations", status: s.integrationsState === "complete" && !s.integrations.some(r => r.configPresent === null) && (s.integrationReference.state !== "known" || findings.integration.integrationIndex !== null) ? "ok" : "degraded", records: s.integrations.length },
    ],
    degraded: partial ? [{ source: s.basis, code: "partial_data", reason: "Incomplete sources, unknown fields or unresolved selected relationships remain visible.",
      impact: "No inference is made about omitted devices, rules, results, integration health or events outside the supplied observations.", confidence_penalty: 1 - coverage }] : [],
    affected: [],
    impact: "Reported posture results and contextual associations only; no actual device compliance, authentication outcome, integration failure, root cause or remediation is established.",
    skillPath: "packages/cloudflare/src/tools/tl_device_posture_triage/MIGRATION.md",
    rules: [
      "Supply at most 12 selected devices, 16 posture observations, 12 fleet observations and 6 integration observations. Declared completeness covers only the supplied selection; unavailable collections must be empty.",
      "An explicit absent rule reference differs from an unknown reference, a reference missing from the supplied integration selection and an unavailable source. Configuration presence is not credential validity or integration health.",
      "No real device/user/account IDs, names, addresses, raw rule criteria, integration configs, credentials, provider calls or operational actions. Alias syntax alone cannot establish anonymization or provenance; timestamps do not establish freshness or time alignment.",
    ], findings,
  }, now);
}
