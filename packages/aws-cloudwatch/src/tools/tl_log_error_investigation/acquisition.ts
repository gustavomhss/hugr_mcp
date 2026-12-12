// One bounded page across both adjacent windows. The scoped reader enforces
// the group ARN and fixed filter, neither of which AWS echoes in the response.
import { createHash } from "node:crypto";
import { epochSeconds } from "@hugr-datadog/shared/protocol/snapshot";
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { policy as logPolicy } from "../tl_filter_log_events/review.js";
import { assessLogSignatureRecurrence } from "./snapshot.js";

const limit = 24, filterPattern = "PreviewRenderError";
export const request = z.strictObject({ windowMinutes: z.int().min(1).max(15) });
export const policy = z.strictObject({
  groupArn: logPolicy.shape.groupArn, stream: logPolicy.shape.stream, end: epochSeconds.gt(1800),
});
const input = z.object({ host: policy, args: request });
const failure = z.enum(["timeout", "rate_limited", "access_denied", "unavailable", "not_found", "malformed"]);

function schemas({ host: { groupArn, stream, end }, args: { windowMinutes } }: z.infer<typeof input>) {
  const scope = createHash("sha256").update(JSON.stringify([groupArn, stream, filterPattern])).digest("hex");
  const middle = end - windowMinutes * 60, start = middle - windowMinutes * 60;
  const timestamp = z.int().min(start * 1000).lt(end * 1000);
  const selection = z.strictObject({
    times: z.array(timestamp).max(limit).refine(ts => ts.every((t, i) => !i || t >= ts[i - 1]!)),
    partial: z.boolean(),
  });
  const page = z.object({
    events: z.array(z.object({
      timestamp, logStreamName: z.literal(stream), eventId: z.string().max(512).regex(/^\S+$/),
    })).max(limit).refine(events => new Set(events.map(e => e.eventId)).size === events.length),
    nextToken: z.string().max(2048).regex(/^\S+$/).optional(),
  }).transform(({ events, nextToken }) => ({
    times: events.map(e => e.timestamp), partial: !!nextToken,
  })).pipe(selection);
  const evidence = z.strictObject({
    scope: z.literal(scope), start: z.literal(start), middle: z.literal(middle), end: z.literal(end),
    observation: z.union([failure, selection]),
  });
  return { binding: { scope, start, middle, end }, page, evidence };
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const parsed = input.parse({ host, args });
  const { binding, page } = schemas(parsed);
  const result = await observe(reader, signal, page, "FilterLogEvents", {
    logGroupIdentifier: parsed.host.groupArn, logStreamNames: JSON.stringify([parsed.host.stream]),
    filterPattern, startTime: String(binding.start * 1000), endTime: String(binding.end * 1000 - 1),
    limit: String(limit),
  });
  return { ...binding, observation: result.state === "observed" ? result.value : result.state };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const parsed = input.safeParse({ host, args });
  if (!parsed.success) return null;
  const { evidence, binding } = schemas(parsed.data);
  const checked = evidence.safeParse(raw);
  if (!checked.success) return null;
  const { observation, start, middle, end } = checked.data;
  if (typeof observation === "string")
    return { ...binding, answer: filterPattern + " recurrence unknown (" + observation + ")" };

  // Boundaries are exact seconds, so flooring preserves half-open membership.
  const { times, partial } = observation;
  const rows = times.map((t, i) => ({
    eventAlias: "event" + i, occurredAt: Math.floor(t / 1000), signatureAlias: filterPattern, streamAlias: "renderer",
  }));
  function summarize(windowStart: number, windowEnd: number) {
    const report = assessLogSignatureRecurrence({
      rows, windowStart, windowEnd, selectionState: partial ? "partial" : "complete",
      scopeAlias: "previews", basis: "supplied_normalized_log_signatures",
    }, () => new Date(end * 1000));
    const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
    const count = findings.counts.knownInWindow;
    const suffix = partial || !count ? "" : findings.counts.recurrentSignatures ? " repeated" : " single";
    return { count, label: count + suffix };
  }
  const prior = summarize(start, middle), recent = summarize(middle, end);
  const delta = partial ? null : recent.count - prior.count;
  const answer = filterPattern + " prior " + prior.label + ", recent " + recent.label +
    (delta === null ? " observed, partial page, delta unknown" :
      ", delta " + (delta > 0 ? "+" : "") + delta + ", returned events only");
  return { ...binding, answer, prior: prior.count, recent: recent.count, partial, delta };
}
