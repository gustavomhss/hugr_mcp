// Synthetic error telemetry only. The host supplies the issue and ordered event selection.
// Point reads cannot establish issue-wide coverage or the cause of a crash.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const id = z.string().regex(/^[1-9][0-9]{0,24}$/);
const eventID = z.string().regex(/^[a-f0-9]{32}$/);
const limit = 4;
const boundary = z.iso.datetime({ precision: 0 });
export const policy = z.strictObject({
  organizationId: id, projectId: id, issueId: id, start: boundary, end: boundary,
  eventIds: z.array(eventID).min(1).max(limit).refine(ids => new Set(ids).size === ids.length),
}).refine(p => {
  const duration = Date.parse(p.end) - Date.parse(p.start);
  return duration > 0 && duration <= 86_400_000;
});
export const request = z.strictObject({ sampleSize: z.int().min(1).max(limit) });
const status = z.enum(["unresolved", "resolved", "ignored", "reprocessing"]);
const issue = z.object({ id, status, project: z.object({ id }) });
const dateCreated = z.iso.datetime().max(32);
const detail = z.object({
  eventID, id: eventID.optional(), groupID: id, type: z.literal("error"), dateCreated,
  entries: z.array(z.object({ type: z.string().min(1).max(64) })).max(64).nullish(),
});
const reason = z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "scope_mismatch"]);
const row = z.union([
  z.strictObject({ eventID, state: reason.or(z.enum(["outside_window", "skipped"])) }),
  z.strictObject({ eventID, state: z.literal("observed"), groupID: id, dateCreated, exceptionEntry: z.boolean().nullable() }),
]);
const evidence = z.strictObject({
  scope: policy, request, result: z.union([
    z.strictObject({ state: reason }),
    z.strictObject({ state: z.literal("observed"), issueId: id, projectId: id, status, rows: z.array(row).min(1).max(limit) }),
  ]),
});
type Evidence = z.output<typeof evidence>;
type Row = z.output<typeof row>;
const inWindow = (scope: Evidence["scope"], time: string) =>
  Date.parse(scope.start) <= Date.parse(time) && Date.parse(time) < Date.parse(scope.end);
const halt = (state: Row["state"]) => ["access_denied", "rate_limited", "scope_mismatch", "skipped"].includes(state);

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<Evidence> {
  const scope = policy.parse(host), input = request.parse(args);
  if (input.sampleSize > scope.eventIds.length) throw Error("Selection exceeds authorized events");
  const binding = { scope, request: input };
  const path = `/api/0/organizations/${scope.organizationId}/issues/${scope.issueId}/`;
  const parent = await observe(reader, signal, issue, path);
  if (parent.state !== "observed") return { ...binding, result: parent };
  const { id: issueId, project: { id: projectId }, status } = parent.value;
  if (issueId !== scope.issueId || projectId !== scope.projectId) return { ...binding, result: { state: "scope_mismatch" } };

  const rows: Row[] = [];
  for (const eventID of scope.eventIds.slice(0, input.sampleSize)) {
    const last = rows.at(-1);
    if (last && halt(last.state)) {
      rows.push({ eventID, state: "skipped" });
      continue;
    }
    const sample = await observe(reader, signal, detail, path + "events/" + eventID + "/", {
      start: scope.start, end: scope.end, collapse: "adjacentEvents",
    });
    if (sample.state !== "observed") {
      rows.push({ eventID, state: sample.state });
      continue;
    }
    const { id, groupID, dateCreated, entries } = sample.value;
    if (sample.value.eventID !== eventID || (id !== undefined && id !== eventID) || groupID !== issueId) {
      rows.push({ eventID, state: "scope_mismatch" });
    } else if (!inWindow(scope, dateCreated)) rows.push({ eventID, state: "outside_window" });
    else rows.push({ eventID, state: "observed", groupID, dateCreated,
      exceptionEntry: entries?.some(e => e.type === "exception") ?? null });
  }
  return { ...binding, result: { state: "observed", issueId, projectId, status, rows } };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, request: { sampleSize }, result } = e.data;
  if (JSON.stringify(p.data) !== JSON.stringify(scope) || q.data.sampleSize !== sampleSize || sampleSize > scope.eventIds.length) return null;
  if (result.state !== "observed") {
    return { answer: `issue:unavailable(${result.state}) details:unknown selected_events_only`, reason: result.state };
  }
  const { issueId, projectId, status, rows } = result;
  if (issueId !== scope.issueId || projectId !== scope.projectId || rows.length !== sampleSize) return null;
  const unknown: string[] = [];
  let matched = 0, withException = 0, withEntriesField = 0, stopped = false;
  for (const [i, r] of rows.entries()) {
    if (r.eventID !== scope.eventIds[i] || (r.state === "skipped") !== stopped) return null;
    stopped = halt(r.state);
    if (r.state !== "observed") {
      unknown.push(`${i + 1}=${r.state}`);
      continue;
    }
    if (r.groupID !== issueId || !inWindow(scope, r.dateCreated)) return null;
    matched++;
    if (r.exceptionEntry === null) unknown.push(`${i + 1}=entries_missing`);
    else {
      withEntriesField++;
      if (r.exceptionEntry) withException++;
    }
  }
  const ratio = withEntriesField ? `${withException}/${withEntriesField}` : "unknown";
  const answer = `issue:${status} matched:${matched}/${sampleSize} exception_entries:${ratio} unknown:${unknown.join(",") || "none"} selected_events_only`;
  return { answer, matched, withException, withEntriesField, unknown };
}
