import { expect, it, vi } from "vitest";
import { buildRdsCostReport } from "@hugr/aws-rds/cost-review/report";
import { createRdsEvidenceCandidate } from "../src/candidates/rds-cost-evidence.js";
import { createRdsCostCandidate } from "../src/candidates/rds-cost.js";
import { errorResult } from "../src/registry.js";

function report(complete: boolean) {
  return buildRdsCostReport({
    region: "us-east-1", instanceIds: ["selected"], includeReservations: false,
  }, {
    region: async () => "us-east-1",
    instance: async () => ({ DBInstances: complete ? [{
      DBInstanceIdentifier: "selected", StorageType: "gp2", AllocatedStorage: 10, DBInstanceClass: "db.m5.large",
    }] : [] }),
    reservations: async () => { throw Error("unexpected reservation read"); },
  }, new AbortController().signal, () => new Date("2026-01-01T00:00:00Z"));
}

it("uses the original scored result unchanged", async () => {
  const session = { readReport: () => report(true), close() {} };
  const signal = new AbortController().signal;
  const result = await createRdsEvidenceCandidate(session).invoke({}, signal);
  expect(result.structuredContent?.decision).toMatchObject({ score: 100, confidence: 1 });
  expect(result).toEqual(await createRdsCostCandidate(session).invoke({}, signal));
});

it("does not publish evidence for invalid input, missing scope, aborted calls or exceptions", async () => {
  const readReport = vi.fn(async () => { throw Error("private detail"); });
  const candidate = createRdsEvidenceCandidate({ readReport, close() {} });
  const signal = new AbortController().signal;
  expect(await createRdsEvidenceCandidate(null).invoke({}, signal)).toEqual(errorResult("not_configured"));
  expect(await candidate.invoke({ region: "other" }, signal)).toEqual(errorResult("invalid_arguments"));
  expect(await candidate.invoke({}, AbortSignal.abort())).toEqual(errorResult("cancelled"));
  expect(readReport).not.toHaveBeenCalled();
  expect(await candidate.invoke({}, signal)).toEqual(errorResult("tool_failed"));
  expect(readReport).toHaveBeenCalledTimes(1);
});

it("rejects inconsistent, malformed and oversized evidence without emitting partial data", async () => {
  const result = await report(false);
  if (result.kind !== "not_scored") throw Error("expected unscored fixture");
  const candidate = createRdsEvidenceCandidate({ readReport: async () => result, close() {} });
  const signal = new AbortController().signal;
  result.findings.assessment.reviewSharePercent = 0;
  expect(await candidate.invoke({}, signal)).toEqual(errorResult("invalid_envelope"));
  result.findings.assessment.reviewSharePercent = null;
  result.findings.gaps[0]!.instanceId = "other";
  expect(await candidate.invoke({}, signal)).toEqual(errorResult("invalid_envelope"));
  result.findings.gaps[0]!.instanceId = "selected";
  result.findings.instances.state = "complete";
  expect(await candidate.invoke({}, signal)).toEqual(errorResult("invalid_envelope"));
  result.findings.instances.state = "unavailable";
  result.findings.reservationContext.observedActiveRecords = 1;
  expect(await candidate.invoke({}, signal)).toEqual(errorResult("invalid_envelope"));
  result.findings.reservationContext.observedActiveRecords = 0;
  result.findings.assessment.limitations.push("x".repeat(20001));
  expect(await candidate.invoke({}, signal)).toEqual(errorResult("payload_too_large"));
});
