// Isolated pilot. AWS applies the fixed filter and does not echo the group ARN.
// The host reader must be bound to that group and region. Never parse log text.
import { createHash } from "node:crypto";
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const limit = 12, maxPages = 2, filterPattern = "BatchCompleted";
export const request = z.strictObject({ minutes: z.int().min(1).max(15) });
export const policy = z.strictObject({
  groupArn: z.string().max(600).regex(/^arn:aws:logs:[a-z]{2}-[a-z]+-\d:\d{12}:log-group:[A-Za-z0-9_./#-]{1,512}$/),
  stream: z.string().regex(/^[A-Za-z0-9_./#-]{1,512}$/),
  endMs: z.int().min(900_000).max(253402300799999),
});
const input = z.object({ host: policy, args: request });
const evidence = z.strictObject({
  scope: z.string().length(64), startMs: z.int(), endMs: z.int(),
  pages: z.array(z.strictObject({ times: z.array(z.int()).max(limit), more: z.boolean() })).max(maxPages),
  gap: z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "page limit"]).nullable(),
});

function binding({ host: { groupArn, stream, endMs }, args: { minutes } }: z.infer<typeof input>) {
  const scope = createHash("sha256").update(JSON.stringify([groupArn, stream, filterPattern])).digest("hex");
  return { scope, startMs: endMs - minutes * 60_000, endMs };
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const parsed = input.parse({ host, args });
  const { groupArn, stream } = parsed.host;
  const window = binding(parsed);
  const query = {
    logGroupIdentifier: groupArn, logStreamNames: JSON.stringify([stream]), filterPattern,
    startTime: String(window.startMs), endTime: String(window.endMs - 1), limit: String(limit),
  };
  const page = z.object({
    events: z.array(z.object({
      logStreamName: z.literal(stream), eventId: z.string().min(1).max(512).regex(/^\S+$/),
      timestamp: z.int().min(window.startMs).lt(window.endMs),
    })).max(limit),
    nextToken: z.string().min(1).max(2048).regex(/^\S+$/).optional(),
  });
  const pages: z.infer<typeof evidence>["pages"] = [];
  const finish = (gap: z.infer<typeof evidence>["gap"]) => ({ ...window, pages, gap });
  const seen = new Set<string>();
  let cursor: string | undefined;
  let last = window.startMs;
  while (pages.length < maxPages) {
    const result = await observe(reader, signal, page, "FilterLogEvents",
      cursor ? { ...query, nextToken: cursor } : { ...query });
    if (result.state !== "observed") return finish(result.state);
    const { events, nextToken } = result.value;
    if (nextToken && nextToken === cursor) return finish("malformed");
    for (const { eventId, timestamp } of events) {
      if (seen.has(eventId) || timestamp < last) return finish("malformed");
      seen.add(eventId);
      last = timestamp;
    }
    pages.push({ times: events.map(event => event.timestamp), more: !!nextToken });
    if (!nextToken) return finish(null);
    cursor = nextToken;
  }
  return finish("page limit");
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const parsed = input.safeParse({ host, args });
  const checked = evidence.safeParse(raw);
  if (!parsed.success || !checked.success) return null;
  const window = binding(parsed.data);
  const { scope, startMs, endMs, pages, gap } = checked.data;
  if (scope !== window.scope || startMs !== window.startMs || endMs !== window.endMs) return null;
  if (!pages.length && !gap) return null;
  if (gap && (gap === "page limit") !== (pages.length === maxPages)) return null;
  if (pages.some((p, i) => p.more !== (i + 1 < pages.length || gap !== null))) return null;
  const times = pages.flatMap(p => p.times);
  if (times.some((at, i) => at < (times[i - 1] ?? startMs) || at >= endMs)) return null;

  const label = filterPattern + " matches ";
  if (!pages.length) return { ...window, answer: label + "unknown (" + gap + ")", gap, count: null };
  const firstMs = times[0] ?? null, lastMs = times.at(-1) ?? null;
  const spanMs = firstMs === null || lastMs === null ? null : lastMs - firstMs;
  const answer = label + times.length + (spanMs === null ? ", no observed span" : ", span " + spanMs + " ms") +
    (gap ? ", partial (" + gap + "), total unknown" : ", returned logs only");
  return { ...window, answer, gap, count: times.length, firstMs, lastMs, spanMs };
}
