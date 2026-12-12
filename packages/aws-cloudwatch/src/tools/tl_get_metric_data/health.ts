// The injected reader enforces account and region. An echoed query label binds
// the result to a function but does not independently establish AWS identity.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { assessPairedCountSeries } from "./snapshot.js";

const slots = 4;
const period = 300;
const functionName = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export const request = z.strictObject({ leftFunction: functionName, rightFunction: functionName });
export const policy = z.strictObject({
  ...request.shape,
  accountId: z.string().regex(/^\d{12}$/),
  region: z.string().regex(/^[a-z]{2}-[a-z]{2,16}-[1-9][0-9]?$/),
  end: z.int().min(period * (slots + 1)).max(4_102_444_800).multipleOf(period),
}).refine(scope => scope.leftFunction !== scope.rightFunction);
const binding = z.strictObject({ host: policy, args: request }).refine(({ host, args }) =>
  host.leftFunction === args.leftFunction && host.rightFunction === args.rightFunction);
const status = z.enum(["Complete", "PartialData", "Forbidden", "InternalError"]);
const failure = z.enum(["timeout", "access_denied", "not_found", "rate_limited", "unavailable", "malformed"]);
const messages = z.array(z.object({})).max(20).optional();

function contract(scope: z.infer<typeof policy>) {
  const { accountId, region, leftFunction, rightFunction, end } = scope;
  const start = end - period * slots;
  const query = (Id: string, Value: string) => ({
    Id, AccountId: accountId, Label: `arn:aws:lambda:${region}:${accountId}:function:${Value}`,
    MetricStat: {
      Metric: { Namespace: "AWS/Lambda", MetricName: "Invocations", Dimensions: [{ Name: "FunctionName", Value }] },
      Period: period, Stat: "Sum", Unit: "Count",
    },
  });
  const left = query("left", leftFunction);
  const right = query("right", rightFunction);
  const timestamps = z.array(z.int().min(start).lt(end).multipleOf(period)).max(slots)
    .refine(list => list.every((time, i) => !i || list[i - 1]! < time));
  const values = z.array(z.int().nonnegative().max(1_000_000_000)).max(slots);
  const series = z.object({
    Id: z.enum(["left", "right"]), Label: z.string().optional(), StatusCode: status,
    Timestamps: timestamps.optional(), Values: values.optional(), Messages: messages,
  }).refine(row => {
    const label = row.Id === "left" ? left.Label : right.Label;
    const failed = row.StatusCode === "Forbidden" || row.StatusCode === "InternalError";
    return (row.Label === label || (failed && row.Label === undefined)) &&
      row.Timestamps?.length === row.Values?.length && (failed || row.Timestamps !== undefined);
  });
  const page = z.object({
    MetricDataResults: z.array(series).length(2).refine(rows => rows[0]?.Id !== rows[1]?.Id),
    NextToken: z.string().min(1).optional(), Messages: messages,
  });
  const sample = z.strictObject({ status, timestamps, values, warning: z.boolean() })
    .refine(row => row.timestamps.length === row.values.length);
  const evidence = z.strictObject({
    accountId: z.literal(accountId), region: z.literal(region), end: z.literal(end),
    leftFunction: z.literal(leftFunction), rightFunction: z.literal(rightFunction),
    observation: z.union([failure, z.strictObject({
      left: sample, right: sample, truncated: z.boolean(), warning: z.boolean(),
    })]),
  });
  return { start, page, evidence, queries: [left, right] };
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const { host: scope } = binding.parse({ host, args });
  const { start, page, queries } = contract(scope);
  const result = await observe(reader, signal, page, "GetMetricData", {
    StartTime: String(start), EndTime: String(scope.end), ScanBy: "TimestampAscending",
    MaxDatapoints: String(slots * 2), MetricDataQueries: JSON.stringify(queries),
  });
  if (result.state !== "observed") return { ...scope, observation: result.state };
  const { MetricDataResults, NextToken, Messages } = result.value;
  function sample(id: "left" | "right") {
    const row = MetricDataResults.find(item => item.Id === id)!;
    return {
      status: row.StatusCode, timestamps: row.Timestamps ?? [], values: row.Values ?? [],
      warning: !!row.Messages?.length,
    };
  }
  return { ...scope, observation: {
    left: sample("left"), right: sample("right"), truncated: !!NextToken, warning: !!Messages?.length,
  } };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const input = binding.safeParse({ host, args });
  if (!input.success) return null;
  const { start, evidence } = contract(input.data.host);
  const parsed = evidence.safeParse(raw);
  if (!parsed.success) return null;
  const { observation, end } = parsed.data;
  const unknown = (reason: string) => ({ answer: "invocations unknown, " + reason, ...parsed.data });
  if (typeof observation === "string") return unknown(observation);
  const { left, right, truncated, warning } = observation;
  const issues = [];
  if (truncated) issues.push("truncated");
  if (warning || left.warning || right.warning) issues.push("provider message");
  if (left.status !== "Complete") issues.push("left " + left.status);
  if (right.status !== "Complete") issues.push("right " + right.status);
  if (issues.length) return unknown(issues.join(", "));

  const rows = Array.from({ length: slots }, (_, i) => {
    const at = start + i * period;
    return {
      start: at, left: left.values[left.timestamps.indexOf(at)] ?? null,
      right: right.values[right.timestamps.indexOf(at)] ?? null,
    };
  });
  // Reuse the qualified comparison for matched totals and directional gaps.
  const report = assessPairedCountSeries({
    scopeAlias: "lambda", comparisonKey: "invocations", basis: "matching_distinct_count_measurements",
    windowStart: start, windowEnd: end, periodSeconds: period, selectionState: "complete",
    reviewAbsoluteDifference: 1, rows,
  });
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { counts, comparableTotals: totals } = findings;
  const paired = `paired ${counts.comparable}/${slots}, invocations `;
  const combined = counts.comparable ? totals.left + totals.right : null;
  const answer = paired + (combined === null ? "unknown" :
    `left ${totals.left}, right ${totals.right}, combined ${combined}, unequal ${counts.atOrAboveDifference}/${counts.comparable}`);
  return { answer, ...parsed.data, rows: findings.rows, counts, totals: combined === null ? null : totals, combined };
}
