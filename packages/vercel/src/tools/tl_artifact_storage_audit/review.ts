import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const limit = 50;
const bytes = z.int().nonnegative().max(1_000_000_000_000);
const hash = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{7,63}$/);
export const request = z.strictObject({ largeThresholdBytes: bytes.min(1) });
export const policy = z.strictObject({
  teamId: z.string().regex(/^team_[A-Za-z0-9_-]{1,100}$/),
  hashes: z.array(hash).min(1).max(limit).refine(ids => new Set(ids).size === ids.length),
});

// The metadata endpoint returns a hash map without a team echo. The host reader
// binds the team. Null values and missing keys have no documented absence semantics.
const entry = z.union([
  z.object({ size: bytes, taskDurationMs: z.int().nonnegative(), error: z.never().optional() }),
  z.object({ error: z.object({ message: z.string() }), size: z.never().optional(), taskDurationMs: z.never().optional() }),
]).nullable();
const wire = z.preprocess(v =>
  typeof v === "object" && v !== null && Object.prototype.toString.call(v) === "[object Object]" &&
  Object.keys(v).length <= limit ? v : null, z.record(hash, entry));
const row = z.union([
  z.strictObject({ hash, state: z.literal("measured"), size: bytes }),
  z.strictObject({ hash, state: z.enum(["null", "error", "omitted"]) }),
]);
const evidence = z.strictObject({
  scope: z.strictObject({ ...policy.shape, ...request.shape }),
  sample: z.union([
    z.strictObject({ state: z.literal("observed"), rows: z.array(row).min(1).max(limit) }),
    z.strictObject({ state: z.enum(["timeout", "unavailable", "not_found", "access_denied",
      "rate_limited", "malformed", "scope_mismatch"]) }),
  ]),
});

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const scope = { ...policy.parse(host), ...request.parse(args) };
  // Logical lookup only. artifactQuery maps to the read-only POST /v8/artifacts
  // with teamId in the query and hashes decoded into the request body.
  const result = await observe(reader, signal, wire, "artifactQuery", {
    teamId: scope.teamId, hashes: JSON.stringify(scope.hashes),
  });
  if (result.state !== "observed") return evidence.parse({ scope, sample: result });
  const map = result.value;
  if (Object.keys(map).some(key => !scope.hashes.includes(key))) {
    return evidence.parse({ scope, sample: { state: "scope_mismatch" } });
  }
  const rows = scope.hashes.map(hash => {
    if (!Object.hasOwn(map, hash)) return { hash, state: "omitted" };
    const item = map[hash];
    if (!item) return { hash, state: "null" };
    if (item.error) return { hash, state: "error" };
    return { hash, state: "measured", size: item.size };
  });
  return evidence.parse({ scope, sample: { state: "observed", rows } });
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const h = policy.safeParse(host), a = request.safeParse(args), e = evidence.safeParse(raw);
  if (!h.success || !a.success || !e.success) return null;
  const { scope, sample } = e.data;
  if (scope.teamId !== h.data.teamId || scope.largeThresholdBytes !== a.data.largeThresholdBytes ||
      scope.hashes.length !== h.data.hashes.length || scope.hashes.some((id, i) => id !== h.data.hashes[i])) return null;
  if (sample.state !== "observed") return { answer: "UNKNOWN/" + sample.state, reason: sample.state };
  const { rows } = sample;
  if (rows.length !== scope.hashes.length || rows.some((r, i) => r.hash !== scope.hashes[i])) return null;

  const sizes = rows.flatMap(r => r.state === "measured" ? [r.size] : []);
  const observedBytes = sizes.length ? sizes.reduce((a, b) => a + b, 0) : null;
  const above = sizes.length ? sizes.filter(size => size > scope.largeThresholdBytes).length : null;
  const nulls = rows.filter(r => r.state === "null").length;
  const errors = rows.filter(r => r.state === "error").length;
  const omitted = rows.filter(r => r.state === "omitted").length;
  return {
    answer: `SAMPLE ONLY measured=${sizes.length}/${rows.length} bytes=${observedBytes ?? "unknown"}` +
      ` above=${above ?? "unknown"} null=${nulls} errors=${errors} omitted=${omitted}`,
    selected: rows.length, measured: sizes.length, observedBytes, above, nulls, errors, omitted,
    largeThresholdBytes: scope.largeThresholdBytes,
  };
}
