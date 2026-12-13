// Local toy event manifests. Event aliases are unique within each cohort.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { observationId, epochSeconds, sourceState } from "@hugr-datadog/shared/protocol/snapshot";
import { z } from "zod";
import { assessSubscriptionManifestOverlap } from "./snapshot.js";

const expectedPath = "fixture:vercel/expected-events";
const observedPath = "fixture:vercel/observed-subscriptions";
export const request = z.strictObject({ selectionAlias: observationId });
export const policy = z.strictObject({ ...request.shape, scopeAlias: observationId, capturedAt: epochSeconds });
type Scope = z.output<typeof policy>;
const unique = (ids: string[]) => new Set(ids).size === ids.length;
const byAlias = (rows: { alias: string }[]) => unique(rows.map(row => row.alias));
const binding = { ...policy.shape, source: z.string().max(100), selectionState: z.enum(["complete", "partial"]) };
const expected = z.strictObject({ ...binding, rows: z.array(z.strictObject({
  alias: observationId, events: z.array(observationId).max(24).refine(unique),
})).min(1).max(24).refine(byAlias) });
const membership = z.strictObject({ alias: observationId, status: z.enum(["present", "confirmed_absent", "unknown"]) });
const observed = z.strictObject({ ...binding, rows: z.array(z.strictObject({
  alias: observationId, state: sourceState, events: z.array(membership).max(24).refine(byAlias),
}).refine(row => row.state !== "unavailable" || !row.events.length)).max(24).refine(byAlias) });
const note = z.string().max(128).optional();
const failure = z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "scope_mismatch"]);
const evidence = z.union([
  z.strictObject({ scope: policy, source: z.literal(expectedPath), failure }),
  z.strictObject({ scope: policy, source: z.literal(observedPath), input: expected, failure }),
  z.strictObject({ scope: policy, source: z.literal(observedPath), input: expected, observations: observed }),
]);
type Evidence = z.output<typeof evidence>;
const matches = (a: Scope, b: Scope) => a.scopeAlias === b.scopeAlias &&
  a.selectionAlias === b.selectionAlias && a.capturedAt === b.capturedAt;
function validSecond(input: z.output<typeof expected>, data: z.output<typeof observed>) {
  return data.source === observedPath && matches(input, data) &&
    data.rows.every(row => input.rows.some(item => item.alias === row.alias));
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<Evidence> {
  const scope = policy.parse(host);
  if (request.parse(args).selectionAlias !== scope.selectionAlias) throw Error("Outside permitted manifest");
  const query = { ...scope, capturedAt: String(scope.capturedAt) };
  const first = await observe(reader, signal, expected.extend({ note }), expectedPath, query);
  if (first.state !== "observed") return { scope, source: expectedPath, failure: first.state };
  const { note: _note, ...input } = first.value;
  if (input.source !== expectedPath || !matches(scope, input))
    return { scope, source: expectedPath, failure: "scope_mismatch" };
  const second = await observe(reader, signal, observed, observedPath, query);
  if (second.state !== "observed") return { scope, source: observedPath, input, failure: second.state };
  if (!validSecond(input, second.value)) return { scope, source: observedPath, input, failure: "scope_mismatch" };
  return { scope, source: observedPath, input, observations: second.value };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const data = e.data;
  if (!matches(p.data, data.scope) || q.data.selectionAlias !== data.scope.selectionAlias) return null;
  if ("input" in data && (!matches(data.scope, data.input) || data.input.source !== expectedPath)) return null;
  if ("failure" in data) return { answer: `unavailable:${data.failure}, supplied sets only`, ...data };
  const { input, observations } = data;
  if (!validSecond(input, observations)) return null;
  const rows = input.rows.map(({ alias, events }) => {
    const row = observations.rows.find(item => item.alias === alias);
    const members = new Map(row?.events.map(event => [event.alias, event.status] as const));
    // Even a complete selection cannot turn an omitted point observation into confirmed absence.
    const complete = row?.state === "complete" && !row.events.some(event => event.status === "unknown")
      && events.every(event => members.has(event));
    return { alias, state: complete ? "complete" : "partial", expectedCount: events.length,
      observedCount: complete ? row.events.filter(event => event.status === "present").length : null,
      commonCount: complete ? events.filter(event => members.get(event) === "present").length : null };
  });
  const selectionState = input.selectionState === "partial" || observations.selectionState === "partial" ? "partial" : "complete";
  const report = assessSubscriptionManifestOverlap({
    scopeAlias: input.scopeAlias, capturedAt: input.capturedAt, selectionState,
    basis: "supplied_disjoint_ordinary_manifest_set_cardinalities", rows,
  });
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { counts, totals } = findings;
  const prefix = `${selectionState} selection, ${counts.comparable}/${counts.selected} comparable, `;
  const ratio = totals.unionCount ? `${totals.mismatchCount}/${totals.unionCount} mismatched` : "mismatch rate unknown";
  const detail = counts.comparable ? `${totals.commonCount} shared, ${totals.missingCount} missing, ` +
    `${totals.unexpectedCount} unexpected, ${ratio}` : "overlap unknown";
  return { answer: prefix + detail + ", supplied sets only", findings, input, observations };
}
