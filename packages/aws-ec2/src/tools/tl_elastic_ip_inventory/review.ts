// One offline sample. The injected reader owns account and region scoping.
// Only fixed test aliases can reach the logical read.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const selection = z.string().regex(/^test-[a-z0-9-]{1,32}$/);
const aliases = ["test-alpha", "test-beta", "test-gamma"] as const;
export const request = z.strictObject({ selection });
export const policy = z.strictObject({
  accountAlias: z.string().regex(/^test-[a-z0-9-]{1,32}$/),
  region: z.string().max(32).regex(/^[a-z]{2}(?:-[a-z]+){1,3}-[1-9]\d?$/),
  selection,
  allocations: z.tuple([z.literal(aliases[0]), z.literal(aliases[1]), z.literal(aliases[2])]),
});

const response = z.object({
  addressesSet: z.array(z.object({
    allocationId: z.string().min(1).max(48),
    associationId: z.string().max(48).nullish(),
  })).max(6),
  nextToken: z.never().optional(),
});
const observation = z.strictObject({
  allocationId: z.enum(aliases),
  bindingIdReported: z.boolean().nullable(),
});
const evidence = z.discriminatedUnion("source", [
  policy.extend({ source: z.literal("observed"), rows: z.array(observation).max(6) }),
  policy.extend({ source: z.enum(["timeout", "not_found", "unavailable", "access_denied",
    "rate_limited", "malformed", "identity_mismatch"]) }),
]);

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal)
  : Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).selection !== scope.selection) throw new Error("Selection outside host scope");
  const query = Object.fromEntries(scope.allocations.map((alias, i) => [`AllocationId.${i + 1}`, alias]));
  const result = await observe(reader, signal, response, "DescribeAddresses", query);
  if (result.state !== "observed") return { ...scope, source: result.state };

  const rows: z.output<typeof observation>[] = [];
  const records = result.value.addressesSet;
  for (const { allocationId, associationId } of records) {
    const alias = scope.allocations.find(id => id === allocationId);
    if (!alias) return { ...scope, source: "identity_mismatch" };
    // Omission means only that this row reports no ID. Null, unusable or
    // repeated IDs cannot establish a unique binding observation.
    const bindingIdReported = associationId === undefined ? false
      : associationId && /^test-binding-[a-z]$/.test(associationId) &&
        records.filter(r => r.associationId === associationId).length === 1 ? true : null;
    rows.push({ allocationId: alias, bindingIdReported });
  }
  return { ...scope, source: "observed", rows };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const scope = policy.safeParse(host);
  const target = request.safeParse(args);
  const parsed = evidence.safeParse(raw);
  if (!scope.success || !target.success || !parsed.success) return null;
  const e = parsed.data;
  // Both schemas require exactly the same ordered tuple of test aliases.
  if (e.accountAlias !== scope.data.accountAlias || e.region !== scope.data.region ||
      e.selection !== scope.data.selection || e.selection !== target.data.selection) return null;
  if (e.source !== "observed") {
    return { source: e.source, answer: `Counts unavailable (${e.source}). Spare capacity unknown.` };
  }
  const counts = { selected: e.allocations.length, withId: 0, withoutId: 0, missing: 0, ambiguous: 0 };
  for (const alias of e.allocations) {
    const matches = e.rows.filter(row => row.allocationId === alias);
    const [row] = matches;
    if (!row) counts.missing++;
    else if (matches.length > 1 || row.bindingIdReported === null) counts.ambiguous++;
    else if (row.bindingIdReported) counts.withId++;
    else counts.withoutId++;
  }
  const answer = `${counts.selected} selected, ${counts.withId} with binding ID, ${counts.withoutId} without ID, ` +
    `${counts.missing} missing, ${counts.ambiguous} ambiguous. Spare capacity unknown.`;
  return { source: e.source, counts, answer };
}
