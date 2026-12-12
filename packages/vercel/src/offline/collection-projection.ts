// One atomic local capture per selection. Only the host chooses the source and time.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { observationId, epochSeconds, type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
import { z } from "zod";

const request = z.strictObject({ selectionAlias: observationId });
const policy = z.strictObject({ ...request.shape, scopeAlias: observationId, capturedAt: epochSeconds });
type Scope = z.output<typeof policy>;
const failure = z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "scope_mismatch"]);
const capture = z.strictObject({ source: z.string().max(128), input: z.unknown(), note: z.string().max(128).optional() });

export function projection<I extends { scopeAlias: string }, F>(
  path: `fixture:${string}`, schema: z.ZodType<I>, assess: (input: I) => SnapshotReport<F>,
  limitation: string, describe: (findings: F) => string, selectAlias: (input: I) => string,
  timeOf: (input: I) => number,
) {
  const binding = { scope: policy, source: z.literal(path) };
  const evidence = z.union([
    z.strictObject({ ...binding, input: z.unknown() }),
    z.strictObject({ ...binding, failure }),
  ]);
  function matches(scope: Scope, input: I) {
    return scope.scopeAlias === input.scopeAlias && scope.capturedAt === timeOf(input)
      && scope.selectionAlias === selectAlias(input);
  }
  async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
    const scope = policy.parse(host);
    if (request.parse(args).selectionAlias !== scope.selectionAlias) throw Error("Outside permitted selection");
    const base = { source: path, scope };
    const result = await observe(reader, signal, capture, path, { ...scope, capturedAt: String(scope.capturedAt) });
    if (result.state !== "observed") return { ...base, failure: result.state };
    const parsed = schema.safeParse(result.value.input);
    if (!parsed.success) return { ...base, failure: "malformed" as const };
    if (result.value.source !== path || !matches(scope, parsed.data)) return { ...base, failure: "scope_mismatch" as const };
    return { ...base, input: parsed.data };
  }
  function review(host: unknown, args: unknown, raw: unknown) {
    const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
    if (!p.success || !q.success || !e.success) return null;
    const { scope } = e.data;
    if (q.data.selectionAlias !== scope.selectionAlias || p.data.selectionAlias !== scope.selectionAlias ||
        p.data.capturedAt !== scope.capturedAt || p.data.scopeAlias !== scope.scopeAlias) return null;
    if ("failure" in e.data) return { answer: `unavailable:${e.data.failure}, ${limitation}`, reason: e.data.failure };
    const input = schema.safeParse(e.data.input);
    if (!input.success || !matches(scope, input.data)) return null;
    const report = assess(input.data);
    const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
    return { answer: `${describe(findings)}, ${limitation}`, findings };
  }
  return { request, policy, read, review };
}
