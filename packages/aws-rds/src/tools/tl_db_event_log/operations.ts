// Isolated DescribeEvents pilot. The host pins the replay clock and the reader's account and region.
import { createHash } from "node:crypto";
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const limit = 20, maxPages = 3;
const utc = z.iso.datetime({ precision: 3 });
export const request = z.strictObject({ minutes: z.int().min(1).max(1440) });
export const policy = z.strictObject({
  instanceArn: z.string().max(128).regex(/^arn:aws:rds:[a-z]{2}-[a-z]+-[0-9]:[0-9]{12}:db:(?!.*--)[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/),
  asOf: utc.refine(value => value >= "2000-01-01T00:00:00.000Z"),
});

const category = z.enum(["availability", "backup", "configuration change", "creation", "deletion",
  "failover", "failure", "low storage", "maintenance", "notification", "read replica", "recovery",
  "restoration", "security"]);
const categories = z.array(category).min(1).max(14).refine(list => new Set(list).size === list.length);
const page = z.object({
  Marker: z.string().min(1).max(2048).regex(/^\S+$/).optional(),
  Events: z.array(z.object({
    SourceIdentifier: z.string().max(63), SourceArn: z.string().max(128), SourceType: z.string().max(64),
    Date: utc, EventCategories: categories,
  })).max(limit),
});
const row = z.strictObject({ at: utc, categories });
const gap = z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed",
  "wrong_source", "outside_window", "pagination", "page_limit"]);
const evidence = z.strictObject({
  scope: z.string().length(64), start: utc, end: utc,
  pages: z.array(z.strictObject({ more: z.boolean(), rows: z.array(row).max(limit) })).max(maxPages),
  gap: gap.nullable(),
});

function binding({ instanceArn, asOf }: z.infer<typeof policy>, { minutes }: z.infer<typeof request>) {
  const scope = createHash("sha256").update(instanceArn).digest("hex");
  return { scope, start: new Date(Date.parse(asOf) - minutes * 60_000).toISOString(), end: asOf };
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const config = policy.parse(host);
  const window = binding(config, request.parse(args));
  const query = {
    SourceType: "db-instance", SourceIdentifier: config.instanceArn.split(":").at(-1)!,
    StartTime: window.start, EndTime: window.end, MaxRecords: String(limit),
  };
  const pages: z.infer<typeof evidence>["pages"] = [];
  const finish = (gap: z.infer<typeof evidence>["gap"]) => ({ ...window, pages, gap });
  const seen = new Set<string>();
  let cursor: string | undefined;
  while (pages.length < maxPages) {
    const result = await observe(reader, signal, page, "DescribeEvents", cursor ? { ...query, Marker: cursor } : { ...query });
    if (result.state !== "observed") return finish(result.state);
    const { Events, Marker } = result.value;
    if ((Marker && seen.has(Marker)) || (!Events.length && (cursor || Marker))) return finish("pagination");
    if (Events.some(e => e.SourceArn !== config.instanceArn || e.SourceIdentifier !== query.SourceIdentifier ||
      e.SourceType !== query.SourceType)) return finish("wrong_source");
    if (Events.some(e => e.Date < window.start || e.Date > window.end)) return finish("outside_window");
    pages.push({ more: !!Marker, rows: Events.map(e => ({ at: e.Date, categories: e.EventCategories })) });
    if (!Marker) return finish(null);
    seen.add(Marker);
    cursor = Marker;
  }
  return finish("page_limit");
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const config = policy.safeParse(host), input = request.safeParse(args), result = evidence.safeParse(raw);
  if (!config.success || !input.success || !result.success) return null;
  const window = binding(config.data, input.data);
  const { scope, start, end, pages, gap } = result.data;
  if (scope !== window.scope || start !== window.start || end !== window.end) return null;
  if ((!pages.length && !gap) || (gap === "page_limit" && pages.length !== maxPages) ||
      (gap && gap !== "page_limit" && pages.length === maxPages)) return null;
  for (const [index, p] of pages.entries()) {
    if (p.more !== (index < pages.length - 1 || !!gap) || (!p.rows.length && (index || p.more))) return null;
    if (p.rows.some(r => r.at < start || r.at > end)) return null;
  }
  // RDS supplies no unique event key. Count returned rows, including ties, never distinct incidents.
  const timeline = pages.flatMap(p => p.rows).sort((a, b) => a.at.localeCompare(b.at));
  const tagged = timeline.filter(r => r.categories.includes("failover"));
  const observed = "RDS rows " + timeline.length + ", failover category " + tagged.length;
  const answer = !pages.length ? "RDS history " + gap : gap ? observed + ", partial " + gap : observed;
  return { answer, start, end, timeline, gap, failoverRowsObserved: pages.length ? tagged.length : null,
    firstObservedFailoverAt: tagged[0]?.at ?? null, lastObservedFailoverAt: tagged.at(-1)?.at ?? null };
}
