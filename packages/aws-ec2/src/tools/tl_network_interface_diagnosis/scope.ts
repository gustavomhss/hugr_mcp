// A single local fixture supplies two synthetic ledgers at the same revision.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

export const request = z.strictObject({ book: z.string().regex(/^toy-[a-z]{1,24}$/) });
export const policy = request.extend({ revision: z.int().min(1).max(9999) });

const flag = z.boolean().nullable();
const flags = z.strictObject({ red: flag, blue: flag, gold: flag });
const ledger = policy.extend({ flags: flags.partial(), note: z.string().max(128).optional() });
const pair = z.strictObject({ declared: ledger, recorded: ledger });
const evidence = z.discriminatedUnion("source", [
  policy.extend({ source: z.literal("observed"), declared: flags, recorded: flags }),
  policy.extend({ source: z.enum(["timeout", "not_found", "unavailable", "access_denied",
    "rate_limited", "malformed", "scope_mismatch"]) }),
]);

function sameScope(a: z.output<typeof policy>, b: z.output<typeof policy>) {
  return a.book === b.book && a.revision === b.revision;
}

function project({ flags }: z.output<typeof ledger>) {
  return { red: flags.red ?? null, blue: flags.blue ?? null, gold: flags.gold ?? null };
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal)
  : Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).book !== scope.book) throw new Error("Book outside host scope");
  const result = await observe(reader, signal, pair, "fixture:ledger-pair");
  if (result.state !== "observed") return { ...scope, source: result.state };
  const { declared, recorded } = result.value;
  if (!sameScope(scope, declared) || !sameScope(scope, recorded)) {
    return { ...scope, source: "scope_mismatch" };
  }
  return { ...scope, source: "observed", declared: project(declared), recorded: project(recorded) };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const scope = policy.safeParse(host);
  const target = request.safeParse(args);
  const parsed = evidence.safeParse(raw);
  if (!scope.success || !target.success || !parsed.success) return null;
  const e = parsed.data;
  if (!sameScope(scope.data, e) || e.book !== target.data.book) return null;
  if (e.source !== "observed") {
    return { source: e.source, answer: `Comparison unavailable (${e.source}). Toy ledgers only.` };
  }
  const counts = { both: 0, declaredOnly: 0, recordedOnly: 0, neither: 0, unknown: 0 };
  for (const alias of ["red", "blue", "gold"] as const) {
    const left = e.declared[alias];
    const right = e.recorded[alias];
    if (left === null || right === null) counts.unknown++;
    else if (left && right) counts.both++;
    else if (left) counts.declaredOnly++;
    else if (right) counts.recordedOnly++;
    else counts.neither++;
  }
  const answer = `${counts.both} in both, ${counts.declaredOnly} declared only, ${counts.recordedOnly} recorded only, ` +
    `${counts.neither} in neither, ${counts.unknown} unknown. Toy ledgers only.`;
  return { source: e.source, counts, answer };
}
