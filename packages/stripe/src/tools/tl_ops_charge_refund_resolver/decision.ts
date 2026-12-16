import { z } from "zod";

export const description = "At a cutoff, how do confirmed and pending refunds compare with approved requests for one charge? Uses local account histories in minor units. Uncovered means neither confirmed nor pending. No settlement or execution.";

const alias = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const currency = z.string().length(3).regex(/^[a-z]{3}$/);
const time = z.number().int().min(0).max(4_102_444_799);
const minor = z.number().int().min(0).max(1_000_000_000_000);
const coverage = z.enum(["complete", "partial", "unavailable", "access_denied", "timeout", "rate_limited"]);
export const input = z.strictObject({
  chargeId: alias.describe("Charge alias in the host account"),
  asOf: time.describe("Inclusive cutoff in Unix seconds"),
});

const identity = { chargeId: alias, currency, at: time };
const event = { ...identity, id: alias, amountMinor: minor.nullable() };
const request = z.strictObject({ ...event, state: z.enum(["approved", "submitted", "declined", "withdrawn", "unknown"]) });
const refund = z.strictObject({ ...event, state: z.enum(["pending", "confirmed", "failed", "canceled", "requires_action", "unknown"]) });
export const source = z.strictObject({
  account: alias.describe("Single host-authorized account for all three collections"),
  through: time.describe("Common history cutoff in Unix seconds"),
  charges: z.strictObject({
    coverage, rows: z.array(z.strictObject({ ...identity, capturedMinor: minor })).max(8),
  }).describe("One immutable capture per charge, at capture time"),
  requests: z.strictObject({ coverage, rows: z.array(request).max(16) })
    .describe("State changes of distinct additive requests, at effective seconds"),
  refunds: z.strictObject({ coverage, rows: z.array(refund).max(32) })
    .describe("State changes per immutable refund ID and amount, at effective seconds"),
});

const issue = z.enum([
  "cutoff_not_covered", "capture_incomplete", "capture_missing", "capture_conflict",
  "requests_incomplete", "request_conflict", "approval_unknown", "no_approved_request",
  "refunds_incomplete", "refund_conflict", "refund_unknown", "requires_action", "exceeds_capture",
]);
type Issue = z.infer<typeof issue>;
const total = z.number().int().min(0).max(32_000_000_000_000).nullable();
const exposure = z.strictObject({
  afterPendingMinor: minor, afterPendingAndActionMinor: minor, remainingCaptureMinor: minor,
  aboveApprovalIfPendingMinor: minor.nullable(), aboveApprovalIfAllMinor: minor.nullable(),
  fewestToExceedApproval: z.array(alias).max(32).nullable(),
});

// Freeze confirmed refunds. Count the minimum number of unresolved IDs
// whose confirmation could exceed approval, with one reproducible witness.
function scenarios(captured: number, confirmed: number, approved: number | null,
  pending: number, action: number, unresolved: { id: string; amountMinor: number | null }[]) {
  const afterPendingMinor = confirmed + pending;
  const afterPendingAndActionMinor = afterPendingMinor + action;
  const above = (amount: number) => approved === null ? null : Math.max(0, amount - approved);
  let fewestToExceedApproval: string[] | null = null;
  if (approved !== null && afterPendingAndActionMinor > approved) {
    fewestToExceedApproval = [];
    let running = confirmed;
    for (const row of [...unresolved].sort((a, b) => b.amountMinor! - a.amountMinor! || (a.id < b.id ? -1 : 1))) {
      if (running > approved) break;
      fewestToExceedApproval.push(row.id);
      running += row.amountMinor!;
    }
  }
  return { afterPendingMinor, afterPendingAndActionMinor, remainingCaptureMinor: captured - afterPendingAndActionMinor,
    aboveApprovalIfPendingMinor: above(afterPendingMinor), aboveApprovalIfAllMinor: above(afterPendingAndActionMinor),
    fewestToExceedApproval };
}
export const answer = z.strictObject({
  exposure: exposure.optional(),
  decision: z.enum(["below", "matched", "above", "unknown"]),
  currency: currency.nullable(), capturedMinor: minor.nullable(),
  approvedMinor: total, confirmedMinor: total, pendingMinor: total,
  requiresActionMinor: total.optional(), requiresActionIds: z.array(alias).max(32).optional(),
  requiresActionRows: z.array(z.strictObject({ id: alias, amountMinor: minor.nullable() })).max(32).optional(),
  confirmedMinusApprovedMinor: z.number().int().min(-16_000_000_000_000).max(32_000_000_000_000).nullable(),
  uncoveredMinor: total,
  approvedIds: z.array(alias).max(16), confirmedIds: z.array(alias).max(32), pendingIds: z.array(alias).max(32),
  issues: z.array(issue).max(issue.options.length),
});

type Data = z.infer<typeof source>;
type Capture = Data["charges"]["rows"][number];
type Event = z.infer<typeof request> | z.infer<typeof refund>;

// A reused ID or contradictory timestamp poisons that ID only. Never break ties by input order.
function latest<T extends Event>(rows: T[], capture: Capture, cutoff: number, conflicts: () => void): T[] {
  const eligible = rows.filter(r => r.at <= cutoff);
  const ids = new Set(eligible.filter(r => r.chargeId === capture.chargeId).map(r => r.id));
  const result: T[] = [];
  for (const id of [...ids].sort()) {
    const versions = eligible.filter(r => r.id === id).sort((a, b) => a.at - b.at);
    const amounts = new Set(versions.map(r => r.amountMinor).filter(v => v !== null));
    if (amounts.size > 1 || versions.some((r, i) =>
      r.chargeId !== capture.chargeId || r.currency !== capture.currency || r.at < capture.at ||
      (versions[i - 1]?.at === r.at && (versions[i - 1]?.state !== r.state || versions[i - 1]?.amountMinor !== r.amountMinor)))) {
      conflicts();
      continue;
    }
    result.push(versions[versions.length - 1]!);
  }
  return result;
}

export function analyze(query: z.infer<typeof input>, data: Data): z.infer<typeof answer> {
  const { chargeId, asOf } = input.parse(query);
  const { through, charges, requests, refunds } = source.parse(data);
  const issues = new Set<Issue>();
  const cutoff = Math.min(through, asOf);
  if (through < asOf) issues.add("cutoff_not_covered");
  if (charges.coverage !== "complete") issues.add("capture_incomplete");
  const matches = charges.rows.filter(r => r.chargeId === chargeId && r.at <= cutoff);
  const first = matches[0];
  if (!first) issues.add("capture_missing");
  else if (matches.some(r => r.at !== first.at || r.currency !== first.currency || r.capturedMinor !== first.capturedMinor))
    issues.add("capture_conflict");
  const capture = issues.has("capture_conflict") ? undefined : first;
  if (requests.coverage !== "complete") issues.add("requests_incomplete");
  if (refunds.coverage !== "complete") issues.add("refunds_incomplete");

  const commitments = capture ? latest(requests.rows, capture, cutoff, () => issues.add("request_conflict")) : [];
  const states = capture ? latest(refunds.rows, capture, cutoff, () => issues.add("refund_conflict")) : [];
  const approved = commitments.filter(r => r.state === "approved");
  const confirmed = states.filter(r => r.state === "confirmed");
  const pending = states.filter(r => r.state === "pending");
  const action = states.filter(r => r.state === "requires_action");
  if (action.length) issues.add("requires_action");
  if (commitments.some(r => r.state === "unknown") || approved.some(r => r.amountMinor === null))
    issues.add("approval_unknown");
  if (states.some(r => r.state === "unknown") || [...confirmed, ...pending].some(r => r.amountMinor === null))
    issues.add("refund_unknown");

  const anchored = capture && charges.coverage === "complete" && through >= asOf;
  const requestsKnown = anchored && requests.coverage === "complete" &&
    !issues.has("request_conflict") && !issues.has("approval_unknown");
  if (requestsKnown && !approved.length) issues.add("no_approved_request");
  const refundsKnown = anchored && refunds.coverage === "complete" &&
    !issues.has("refund_conflict") && !issues.has("refund_unknown");
  const sum = (rows: Event[]) => rows.reduce((n, r) => n + r.amountMinor!, 0);
  const approvedMinor = requestsKnown && approved.length ? sum(approved) : null;
  const confirmedMinor = refundsKnown ? sum(confirmed) : null;
  const pendingMinor = refundsKnown ? sum(pending) : null;
  const requiresActionMinor = refundsKnown && action.every(r => r.amountMinor !== null) ? sum(action) : null;
  if (capture && ((approvedMinor !== null && approvedMinor > capture.capturedMinor) ||
    (confirmedMinor !== null && pendingMinor !== null && confirmedMinor + pendingMinor + (requiresActionMinor ?? 0) > capture.capturedMinor)))
    issues.add("exceeds_capture");

  const delta = issues.size === 0 && approvedMinor !== null && confirmedMinor !== null
    ? confirmedMinor - approvedMinor : null;
  return answer.parse({
    ...(capture && confirmedMinor !== null && pendingMinor !== null && requiresActionMinor !== null &&
      !issues.has("exceeds_capture") && { exposure: scenarios(capture.capturedMinor, confirmedMinor, approvedMinor,
        pendingMinor, requiresActionMinor, [...pending, ...action]) }),
    decision: delta === null ? "unknown" : delta < 0 ? "below" : delta > 0 ? "above" : "matched",
    currency: capture?.currency ?? null, capturedMinor: capture?.capturedMinor ?? null,
    approvedMinor, confirmedMinor, pendingMinor, confirmedMinusApprovedMinor: delta,
    ...(action.length ? {
      requiresActionMinor, requiresActionIds: action.map(r => r.id),
      requiresActionRows: action.map(({ id, amountMinor }) => ({ id, amountMinor })),
    } : {}),
    uncoveredMinor: delta === null || pendingMinor === null ? null : Math.max(0, -delta - pendingMinor),
    approvedIds: approved.map(r => r.id), confirmedIds: confirmed.map(r => r.id), pendingIds: pending.map(r => r.id),
    issues: [...issues],
  });
}

// A provider observation has no effective capture timestamp or approval history.
// Keep it distinct from the time-indexed reconciliation contract above.
const currentRows = z.array(z.strictObject({
  id: alias, amountMinor: minor,
  state: z.enum(["confirmed", "pending", "requires_action", "failed", "canceled", "unknown"]),
})).max(32);
const interruption = z.enum(["row_limit", "read_limit", "rate_limited", "timeout", "upstream_failed"]);
const currentSource = z.strictObject({
  mode: z.literal("refunds_only"), chargeId: alias, observedAt: time,
  currency, capturedMinor: minor, rows: currentRows, interruption: interruption.nullable(),
  chargeConflict: z.literal(true).optional(),
}).refine(s => new Set(s.rows.map(r => r.id)).size === s.rows.length &&
  (!s.interruption || s.rows.length > 0) && (s.interruption !== "row_limit" || s.rows.length === 32));

const currentAnswer = z.strictObject({
  exposure: exposure.optional(),
  mode: z.literal("refunds_only"), currency, capturedMinor: minor,
  coverage: z.enum(["complete", "partial", "inconsistent"]),
  interruption: interruption.nullable(),
  confirmedMinor: total, pendingMinor: total,
  observedConfirmedMinor: total.unwrap(), observedPendingMinor: total.unwrap(),
  requiresActionIds: z.array(alias).max(32), unknownIds: z.array(alias).max(32),
  rows: currentRows,
});

function currentIssue(query: z.infer<typeof input>, data: z.infer<typeof currentSource>) {
  if (query.chargeId !== data.chargeId) return { field: "chargeId",
    hint: "Use the charge alias in this refunds_only export. A different charge requires its own authorized export." };
  if (query.asOf !== data.observedAt) return { field: "asOf",
    hint: "Set asOf to the exact observedAt Unix second in this refunds_only export." };
}

function summarizeCurrent(query: z.infer<typeof input>, data: z.infer<typeof currentSource>) {
  if (currentIssue(query, data)) {
    throw Error("outside_observation");
  }
  const rows = [...data.rows].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const sum = (state: "confirmed" | "pending" | "requires_action") =>
    rows.reduce((n, row) => row.state === state ? n + row.amountMinor : n, 0);
  const observedConfirmedMinor = sum("confirmed"), observedPendingMinor = sum("pending");
  const unknownIds = rows.filter(r => r.state === "unknown").map(r => r.id);
  const requiresActionIds = rows.filter(r => r.state === "requires_action").map(r => r.id);
  const coverage = data.chargeConflict ||
    observedConfirmedMinor + observedPendingMinor + sum("requires_action") > data.capturedMinor ? "inconsistent"
    : data.interruption || unknownIds.length ? "partial" : "complete";
  return currentAnswer.parse({
    ...(coverage === "complete" && { exposure: scenarios(data.capturedMinor, observedConfirmedMinor,
      null, observedPendingMinor, sum("requires_action"), []) }),
    mode: data.mode, currency: data.currency, capturedMinor: data.capturedMinor, coverage,
    interruption: data.interruption, observedConfirmedMinor, observedPendingMinor,
    confirmedMinor: coverage === "complete" ? observedConfirmedMinor : null,
    pendingMinor: coverage === "complete" ? observedPendingMinor : null,
    unknownIds, requiresActionIds, rows,
  });
}

const supportedSource = z.union([source, currentSource]);
export const diagnostic = {
  description: "Report confirmed and pending refunds for one charge in minor units. In refunds_only mode, check coverage before using totals. Observed subtotals include only the listed states. Compare possible confirmations against capture and, with a ledger, identify the fewest refunds that could exceed approval. No settlement or execution.",
  input, source: supportedSource, answer: z.union([answer, currentAnswer]),
  queryIssue(query: z.infer<typeof input>, data: z.infer<typeof supportedSource>) {
    return "mode" in data ? currentIssue(query, data) : undefined;
  },
  analyze(query: z.infer<typeof input>, data: z.infer<typeof supportedSource>) {
    return "mode" in data ? summarizeCurrent(query, data) : analyze(query, data);
  },
};
