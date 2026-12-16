import { describe, expect, it } from "vitest";
import { analyze, input, source } from "./decision.js";

const query = { chargeId: "ch1", asOf: 100 };
const key = { chargeId: "ch1", currency: "usd" };
const promise = { ...key, id: "ask1", at: 20, state: "approved", amountMinor: 100 };
const pending = { ...key, id: "r2", at: 50, state: "pending", amountMinor: 25 };
const confirmed = { ...key, id: "r1", at: 30, state: "confirmed", amountMinor: 60 };
const data = source.parse({
  account: "shop", through: 110,
  charges: { coverage: "complete", rows: [{ ...key, at: 10, capturedMinor: 150 }] },
  requests: { coverage: "complete", rows: [promise] },
  refunds: { coverage: "complete", rows: [confirmed, pending, { ...pending, at: 110, state: "confirmed" }] },
});

describe("charge commitments at an inclusive cutoff", () => {
  it("keeps pending separate until confirmation and counts each ID once", () => {
    expect(analyze(query, data)).toEqual({
      decision: "below", currency: "usd", capturedMinor: 150, approvedMinor: 100,
      confirmedMinor: 60, pendingMinor: 25, confirmedMinusApprovedMinor: -40, uncoveredMinor: 15,
      exposure: { afterPendingMinor: 85, afterPendingAndActionMinor: 85, remainingCaptureMinor: 65,
        aboveApprovalIfPendingMinor: 0, aboveApprovalIfAllMinor: 0, fewestToExceedApproval: null },
      approvedIds: ["ask1"], confirmedIds: ["r1"], pendingIds: ["r2"], issues: [],
    });
    expect(analyze({ ...query, asOf: 110 }, data)).toMatchObject({
      decision: "below", confirmedMinor: 85, pendingMinor: 0, confirmedMinusApprovedMinor: -15,
      uncoveredMinor: 15, confirmedIds: ["r1", "r2"], pendingIds: [],
    });
    const copy = structuredClone(data);
    copy.refunds.rows.reverse().push(copy.refunds.rows[0]!);
    copy.requests.rows.push(copy.requests.rows[0]!);
    expect(analyze(query, copy)).toEqual(analyze(query, data));
  });

  it("adds only distinct effective approvals and filters other charges", () => {
    const requests = source.shape.requests.parse({ coverage: "complete", rows: [
      promise, { ...promise, at: 22, state: "withdrawn" },
      { ...promise, id: "b", amountMinor: 25 }, { ...promise, id: "a", amountMinor: 35 },
      { ...promise, id: "c", chargeId: "other", currency: "eur" },
    ] });
    expect(analyze(query, { ...data, requests })).toMatchObject({
      approvedMinor: 60, approvedIds: ["a", "b"], decision: "matched", pendingMinor: 25, uncoveredMinor: 0,
    });
    expect(analyze({ ...query, asOf: 110 }, { ...data, requests })).toMatchObject({
      decision: "above", confirmedMinusApprovedMinor: 25, uncoveredMinor: 0,
    });
  });

  it("reports refund states independently of an absent or unknown approved amount", () => {
    for (const rows of [[], [{ ...promise, amountMinor: null }], [{ ...promise, state: "unknown" }]]) {
      const requests = source.shape.requests.parse({ coverage: "complete", rows });
      expect(analyze(query, { ...data, requests })).toMatchObject({
        decision: "unknown", approvedMinor: null, confirmedMinor: 60, pendingMinor: 25,
        confirmedMinusApprovedMinor: null, uncoveredMinor: null,
        issues: [rows.length ? "approval_unknown" : "no_approved_request"],
      });
    }
  });

  it.each(["partial", "access_denied", "timeout", "rate_limited", "unavailable"] as const)(
    "does not turn %s history into a zero", coverage => {
      expect(analyze(query, { ...data, refunds: { coverage, rows: [] } })).toMatchObject({
        decision: "unknown", confirmedMinor: null, pendingMinor: null, issues: ["refunds_incomplete"],
      });
      expect(analyze(query, { ...data, requests: { coverage, rows: [] } })).toMatchObject({
        decision: "unknown", approvedMinor: null, issues: ["requests_incomplete"],
      });
    },
  );

  it("requires the right capture and current coverage", () => {
    expect(analyze({ ...query, chargeId: "unrelated" }, data).issues).toEqual(["capture_missing"]);
    expect(analyze({ ...query, asOf: 111 }, data).issues).toEqual(["cutoff_not_covered"]);
    const copy = structuredClone(data);
    copy.charges.rows.push({ ...key, at: 10, capturedMinor: 80 });
    expect(analyze(query, copy).issues).toEqual(["capture_conflict"]);
    copy.charges.rows.shift();
    expect(analyze(query, copy)).toMatchObject({ decision: "unknown", uncoveredMinor: null, issues: ["exceeds_capture"] });
  });

  it.each([{ state: "confirmed" }, { chargeId: "other" }, { currency: "eur" }, { at: 1 }, { amountMinor: 26 }])(
    "does not silently resolve contradictory refund evidence %j", patch => {
      const refunds = source.shape.refunds.parse({ coverage: "complete", rows: [confirmed, pending, { ...pending, ...patch }] });
      const result = analyze(query, { ...data, refunds });
      expect(result).toMatchObject({ decision: "unknown", confirmedIds: ["r1"], issues: ["refund_conflict"], confirmedMinor: null });
      refunds.rows.reverse();
      expect(analyze(query, { ...data, refunds })).toEqual(result);
    },
  );

  it("isolates conflicting requests and unknown refund status", () => {
    const requests = source.shape.requests.parse({ coverage: "complete", rows: [promise, { ...promise, state: "declined" }] });
    expect(analyze(query, { ...data, requests })).toMatchObject({ approvedMinor: null, pendingMinor: 25, issues: ["request_conflict"] });
    const refunds = source.shape.refunds.parse({ coverage: "complete", rows: [{ ...pending, state: "unknown" }] });
    expect(analyze(query, { ...data, refunds })).toMatchObject({ decision: "unknown", issues: ["refund_unknown"] });
  });

  it("keeps failed refunds out of both totals and distinguishes a complete empty history", () => {
    for (const rows of [[], [pending, { ...pending, at: 60, state: "failed" }]]) {
      const refunds = source.shape.refunds.parse({ coverage: "complete", rows });
      expect(analyze(query, { ...data, refunds })).toMatchObject({ confirmedMinor: 0, pendingMinor: 0, uncoveredMinor: 100 });
    }
  });

  it("enforces bounds, alias syntax and integer minor units", () => {
    expect(input.safeParse({ ...query, chargeId: "../ch1" }).success).toBe(false);
    expect(input.safeParse({ ...query, account: "other" }).success).toBe(false);
    expect(input.safeParse({ ...query, asOf: -1 }).success).toBe(false);
    for (const rows of [Array(33).fill(pending), [{ ...pending, amountMinor: 0.1 }], [{ ...pending, amountMinor: 1e12 + 1 }]]) {
      expect(source.safeParse({ ...data, refunds: { coverage: "complete", rows } }).success).toBe(false);
    }
  });
});

it("finds a smallest over-approval witness including tied and action-required amounts", () => {
  const rows: unknown[] = [confirmed, { ...pending, id: "B", amountMinor: 20 }, { ...pending, id: "A", amountMinor: 20 },
    { ...pending, id: "C", state: "requires_action", amountMinor: 30 }];
  const audit = () => analyze(query, { ...data, refunds: source.shape.refunds.parse({ coverage: "complete", rows }) });
  const expected = { afterPendingMinor: 100, afterPendingAndActionMinor: 130, remainingCaptureMinor: 20,
    aboveApprovalIfPendingMinor: 0, aboveApprovalIfAllMinor: 30, fewestToExceedApproval: ["C", "A"] };
  expect(audit()).toMatchObject({ decision: "unknown", uncoveredMinor: null, exposure: expected });
  rows.reverse();
  expect(audit().exposure).toEqual(expected);
  rows.push({ ...pending, id: "X", amountMinor: 21 });
  expect(audit().exposure).toBeUndefined();
  rows.pop();
  rows[0] = { ...pending, id: "C", state: "requires_action", amountMinor: null };
  expect(audit().exposure).toBeUndefined();
  expect(analyze(query, { ...data, refunds: { ...data.refunds, coverage: "partial" } }).exposure).toBeUndefined();
});
