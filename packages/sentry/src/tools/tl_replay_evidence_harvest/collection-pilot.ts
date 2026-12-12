// Independent toy references and issue index at one capture time. The host attests selection and provenance.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { ReplayIssueAssociationInput as input, assessReplayIssueAssociation } from "./snapshot.js";

export const request = z.strictObject({ replayAlias: input.shape.replayAlias });
export const policy = z.strictObject({
  scopeAlias: input.shape.scopeAlias,
  replayAlias: input.shape.replayAlias,
  capturedAt: input.shape.capturedAt,
});
type Scope = z.output<typeof policy>;
const projection = z.strictObject({
  ...policy.shape, references: input.shape.references, associations: input.shape.associations,
  note: z.string().max(64).optional(),
});
const index = z.strictObject({ ...policy.shape, issues: input.shape.issues });
const evidence = z.union([
  z.strictObject({ scope: policy, snapshot: input }),
  z.strictObject({ scope: policy, failure: z.enum(["timeout", "not_found", "unavailable",
    "access_denied", "rate_limited", "malformed", "scope_mismatch"]) }),
]);

function matches(scope: Scope, capture: Scope) {
  return scope.scopeAlias === capture.scopeAlias &&
    scope.replayAlias === capture.replayAlias &&
    scope.capturedAt === capture.capturedAt;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown,
  signal: AbortSignal): Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).replayAlias !== scope.replayAlias) throw Error("Outside permitted selection");
  const query = Object.fromEntries(Object.entries(scope).map(([key, value]) => [key, String(value)]));
  const result = await observe(reader, signal, projection, "fixture:toy-references", query);
  if (result.state !== "observed") return { scope, failure: result.state };
  if (!matches(scope, result.value)) return { scope, failure: "scope_mismatch" };
  const { references, associations } = result.value;
  const initial = input.safeParse({ ...scope, references, associations,
    basis: "supplied_replay_error_issue_associations", issues: { state: "unavailable", records: [] } });
  if (!initial.success) return { scope, failure: "malformed" };

  // Only a selected, explicitly linked alias requires the independent index.
  const selected = new Set(references.errorAliases);
  if (!associations.records.some(r => selected.has(r.errorAlias) && r.outcome === "linked"))
    return { scope, snapshot: initial.data };
  const lookup = await observe(reader, signal, index, "fixture:toy-issue-index", query);
  if (lookup.state !== "observed") return { scope, failure: lookup.state };
  if (!matches(scope, lookup.value)) return { scope, failure: "scope_mismatch" };
  const joined = input.safeParse({ ...initial.data, issues: lookup.value.issues });
  return joined.success ? { scope, snapshot: joined.data } : { scope, failure: "malformed" };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success || !matches(p.data, e.data.scope) ||
    q.data.replayAlias !== p.data.replayAlias) return null;
  const prefix = "toy references only: ";
  if ("failure" in e.data) return { answer: prefix + "unavailable:" + e.data.failure, reason: e.data.failure };
  if (!matches(p.data, e.data.snapshot)) return null;
  const report = assessReplayIssueAssociation(e.data.snapshot, () => new Date(p.data.capturedAt * 1000));
  const f = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const c = f.counts;
  const answer = prefix + f.coverage.state + " coverage, present " + c.linkedIssuePresent +
    ", absent " + c.linkedIssueAbsent + ", unlinked " + c.confirmedUnlinked +
    ", unknown " + c.unresolvedReferences;
  return { answer, findings: f };
}
