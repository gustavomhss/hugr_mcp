// Accounts v1 capabilities do not attest test mode. The host binds the reader
// to a synthetic test account. Both sets describe the same point lookup.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const account = z.string().regex(/^acct_[A-Za-z0-9]{1,64}$/);
const capability = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/);
export const request = z.strictObject({ capability });
export const policy = z.strictObject({ account, capability, livemode: z.literal(false) });

const categories = ["currently_due", "past_due", "eventually_due", "pending_verification"] as const;
const fields = z.array(z.string().max(128).regex(/^[A-Za-z0-9_.-]+$/)).max(12)
  .refine(list => new Set(list).size === list.length).nullish();
const requirements = z.object({
  currently_due: fields, past_due: fields, eventually_due: fields, pending_verification: fields,
}).nullish();
const identity = {
  account, id: capability, status: z.enum(["active", "inactive", "pending", "unrequested"]),
};
const response = z.object({
  ...identity, object: z.literal("capability"), livemode: z.literal(false).optional(),
  requirements, future_requirements: requirements,
});

// Bind identical fields across the two lists of one category only. Names and
// provider error details never leave the reader boundary.
const aliases = z.array(z.int().min(1).max(24)).max(12)
  .refine(list => new Set(list).size === list.length).nullable();
const pair = z.strictObject({ current: aliases, future: aliases }).refine(({ current, future }) => {
  const seen = new Set([...(current ?? []), ...(future ?? [])]);
  return [...seen].every((alias, index) => alias === index + 1);
});
const observation = z.strictObject({ ...identity, lists: z.record(z.enum(categories), pair) });
const evidence = z.union([
  z.strictObject({ scope: policy, observation, failure: z.null() }),
  z.strictObject({ scope: policy, observation: z.null(), failure: z.enum([
    "timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "scope_mismatch",
  ]) }),
]);

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).capability !== scope.capability) throw Error("Capability outside permitted scope");
  const result = await observe(reader, signal, response, `/v1/accounts/${scope.account}/capabilities/${scope.capability}`);
  if (result.state !== "observed") return { scope, observation: null, failure: result.state };
  const { id, account, status, requirements, future_requirements } = result.value;
  if (id !== scope.capability || account !== scope.account)
    return { scope, observation: null, failure: "scope_mismatch" };
  const lists = Object.fromEntries(categories.map(key => {
    const names = new Map<string, number>();
    function alias(name: string) {
      if (!names.has(name)) names.set(name, names.size + 1);
      return names.get(name)!;
    }
    return [key, {
      current: requirements?.[key]?.map(alias) ?? null,
      future: future_requirements?.[key]?.map(alias) ?? null,
    }];
  }));
  return { scope, observation: observation.parse({ id, account, status, lists }), failure: null };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, observation, failure } = e.data;
  if (p.data.account !== scope.account || p.data.capability !== scope.capability ||
      q.data.capability !== scope.capability) return null;
  if (!observation) return { answer: "unavailable:" + failure, failure };
  if (observation.id !== scope.capability || observation.account !== scope.account) return null;
  const counts = categories.map(category => {
    const { current, future } = observation.lists[category];
    const shared = current && future ? current.filter(alias => future.includes(alias)).length : null;
    return { category, current: current?.length ?? null, future: future?.length ?? null, shared };
  });
  const summary = counts.map(c => `${c.category}:${c.current ?? "?"}/${c.future ?? "?"}/${c.shared ?? "?"}`).join(" ");
  const incomplete = counts.some(c => c.shared === null);
  const answer = `${observation.status} current/future/shared ${summary} snapshot only` + (incomplete ? ", ? unknown" : "");
  return { answer, status: observation.status, counts, incomplete };
}
