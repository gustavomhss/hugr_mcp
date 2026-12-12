// One project-scoped metadata lookup. No function body, invocation or deployment.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const slug = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/);
const milliseconds = z.int().min(1_000_000_000_000).max(9_999_999_999_999);
export const request = z.strictObject({ slug, expectedVersion: z.int().positive() });
export const policy = z.strictObject({
  projectRef: z.string().regex(/^[a-z0-9]{20}$/),
  functionId: z.uuid(), allowedSlug: slug,
  asOfMs: milliseconds,
});

const fields = {
  id: policy.shape.functionId, slug,
  status: z.enum(["ACTIVE", "REMOVED", "THROTTLED"]),
  version: z.int().nonnegative(),
  created_at: milliseconds, updated_at: milliseconds,
  verify_jwt: z.boolean().optional(), import_map: z.boolean().optional(),
};
const metadata = z.strictObject(fields);
const detail = z.object({ ...fields, name: z.string().min(1).max(256) }).transform(({ name, ...row }) => row);
const evidence = z.strictObject({
  scope: policy, target: request,
  result: z.union([
    z.strictObject({ state: z.literal("observed"), value: metadata }),
    z.strictObject({ state: z.enum([
      "access_denied", "not_found", "unavailable", "timeout", "rate_limited", "malformed",
      "identity_mismatch", "invalid_chronology",
    ]) }),
  ]),
});

function gap(scope: z.infer<typeof policy>, target: z.infer<typeof request>, row: z.infer<typeof metadata>) {
  if (row.id !== scope.functionId || row.slug !== target.slug) return "identity_mismatch";
  if (row.created_at > row.updated_at || row.updated_at > scope.asOfMs) return "invalid_chronology";
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const scope = policy.parse(host);
  const target = request.parse(args);
  if (target.slug !== scope.allowedSlug) throw Error("Function outside host scope");
  const result = await observe(reader, signal, detail, `/v1/projects/${scope.projectRef}/functions/${target.slug}`);
  const reason = result.state === "observed" && gap(scope, target, result.value);
  return evidence.parse({ scope, target, result: reason ? { state: reason } : result });
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const config = policy.safeParse(host);
  const input = request.safeParse(args);
  const parsed = evidence.safeParse(raw);
  if (!config.success || !input.success || !parsed.success) return null;
  const { scope, target, result } = parsed.data;
  if (scope.allowedSlug !== config.data.allowedSlug || scope.allowedSlug !== target.slug ||
      scope.projectRef !== config.data.projectRef || scope.functionId !== config.data.functionId ||
      scope.asOfMs !== config.data.asOfMs || target.slug !== input.data.slug ||
      target.expectedVersion !== input.data.expectedVersion) return null;

  if (result.state !== "observed") return { answer: `unknown:${result.state}`, scope, target };
  const row = result.value;
  if (gap(scope, target, row)) return null;
  const comparison = row.version === target.expectedVersion ? "match" :
    row.version < target.expectedVersion ? "below" : "above";
  return {
    answer: `${row.status}:v${row.version}:${comparison}:import_map=${row.import_map ?? "unknown"}:verify_jwt=${row.verify_jwt ?? "unknown"}`,
    scope, target, metadata: row, versionDelta: row.version - target.expectedVersion,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}
