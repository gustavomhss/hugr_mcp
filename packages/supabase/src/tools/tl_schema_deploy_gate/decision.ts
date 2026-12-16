import { z } from "zod";

export const description = "Compare a revision's ordered migration manifest with local application records. Report the verified prefix, first observed SHA-256 mismatch, explicit gaps and extra applications. No execution order or deployment approval.";

const alias = z.string().min(1).max(40).regex(/^[A-Za-z0-9_-]+$/);
const coverage = z.enum(["complete", "partial"]);
const hash = z.strictObject({
  basis: z.enum(["bytes", "lf"]).describe("Original file bytes, or bytes with CRLF replaced by LF only"),
  sha256: z.string().length(64).regex(/^[0-9a-f]{64}$/),
}).nullable();

export const input = z.strictObject({
  revision: alias.describe("Planned revision alias"),
  environment: alias.describe("Authorized target environment alias"),
});

const file = z.strictObject({ id: alias, hash });
const application = z.enum(["applied", "confirmed_not_applied"]);
export const source = z.strictObject({
  manifest: z.strictObject({
    revision: alias, coverage,
    files: z.array(file).max(24).describe("Migration files in planned order with stable migration IDs"),
  }),
  history: z.strictObject({
    environment: alias, coverage,
    capturedAt: z.number().int().min(1).max(4102444800).describe("Unix seconds"),
    confirmedAbsent: z.array(alias).min(1).max(24).optional(),
    records: z.array(file.extend({ state: application })).max(24)
      .describe("One current application record per ID. Only explicit negative records establish gaps. Hash refers to applied file."),
  }),
});

const ids = z.array(alias).max(24);
const count = z.number().int().min(0).max(24).nullable();
const entry = z.strictObject({
  id: alias,
  application: application.or(z.literal("unknown")),
  content: z.enum(["match", "mismatch", "missing_manifest_hash", "missing_history_hash",
    "missing_both_hashes", "different_basis", "not_comparable"]),
  afterGap: z.boolean(), afterUnknown: z.boolean(),
});
export const answer = z.strictObject({
  result: z.enum(["aligned", "divergence", "inconclusive"]),
  coverage,
  applied: count.describe("Applied IDs in the supplied plan"),
  matching: count,
  appliedPrefix: count,
  verifiedPrefix: count,
  firstObservedMismatch: alias.nullable(),
  extras: ids, unresolvedExtras: ids,
  conflicts: z.array(alias).max(48),
  plan: z.array(entry).max(24),
  prefixReview: z.strictObject({
    possiblePrefix: count,
    evidenceNeeded: ids,
    firstBarrier: alias.nullable(),
    appliedBeyondBarrier: ids,
    verifiedPendingTail: ids.nullable(),
  }).nullable().optional(),
});

function compare(planned: z.infer<typeof hash>, recorded: z.infer<typeof hash>): z.infer<typeof entry>["content"] {
  if (!planned) return recorded ? "missing_manifest_hash" : "missing_both_hashes";
  if (!recorded) return "missing_history_hash";
  if (planned.basis !== recorded.basis) return "different_basis";
  return planned.sha256 === recorded.sha256 ? "match" : "mismatch";
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const { revision, environment } = input.parse(query);
  const { manifest, history } = source.parse(data);
  if (revision !== manifest.revision || environment !== history.environment) {
    throw new Error("Migration selector outside supplied scope");
  }

  for (const id of history.confirmedAbsent ?? []) {
    if (!manifest.files.some(file => file.id === id)) throw new Error("Negative version outside plan");
    history.records.push({ id, state: "confirmed_not_applied", hash: null });
  }
  // Do not resolve competing identities by array position or last write.
  const conflicts = new Set<string>();
  for (const collection of [manifest.files, history.records]) {
    const seen = new Set<string>();
    for (const { id } of collection) {
      if (seen.has(id)) conflicts.add(id);
      seen.add(id);
    }
  }
  for (const r of history.records) {
    if (r.state === "confirmed_not_applied" && r.hash) conflicts.add(r.id);
  }
  if (conflicts.size) return answer.parse({
    result: "inconclusive", coverage: "partial", applied: null, matching: null,
    appliedPrefix: null, verifiedPrefix: null, firstObservedMismatch: null,
    prefixReview: null, extras: [], unresolvedExtras: [], conflicts: [...conflicts].sort(), plan: [],
  });

  const applications = new Map(history.records.map(r => [r.id, r]));
  const planned = new Set(manifest.files.map(f => f.id));
  const unmatched = history.records.filter(r => r.state === "applied" && !planned.has(r.id)).map(r => r.id).sort();
  const fullPlan = manifest.coverage === "complete";
  const extras = fullPlan ? unmatched : [];
  let gap = false, unknown = false, appliedPrefix = 0, verifiedPrefix = 0;
  const plan = manifest.files.map<z.infer<typeof entry>>((f, index) => {
    const record = applications.get(f.id);
    const application = record?.state ?? "unknown";
    const applied = application === "applied";
    const content = record?.state === "applied" ? compare(f.hash, record.hash) : "not_comparable";
    const row: z.infer<typeof entry> = { id: f.id, application, content, afterGap: applied && gap, afterUnknown: applied && unknown };
    if (applied && appliedPrefix === index) appliedPrefix++;
    if (content === "match" && verifiedPrefix === index) verifiedPrefix++;
    gap ||= application === "confirmed_not_applied";
    unknown ||= application === "unknown";
    return row;
  });
  const firstObservedMismatch = plan.find(r => r.content === "mismatch")?.id ?? null;
  const complete = fullPlan && history.coverage === "complete" && !unknown &&
    plan.every(r => r.application !== "applied" || r.content === "match" || r.content === "mismatch");
  // Resolve unknowns only as far as the first hard stop. Later matches cannot extend this prefix.
  const barrier = plan.findIndex(r => r.application === "confirmed_not_applied" || r.content === "mismatch");
  const possiblePrefix = barrier < 0 ? plan.length : barrier;
  const tail = plan.slice(verifiedPrefix);
  const prefixReview = !fullPlan || !plan.length ? null : {
    possiblePrefix, firstBarrier: plan[possiblePrefix]?.id ?? null,
    evidenceNeeded: plan.slice(0, possiblePrefix).filter(r => r.content !== "match").map(r => r.id),
    appliedBeyondBarrier: plan.slice(possiblePrefix + 1).filter(r => r.application === "applied").map(r => r.id),
    verifiedPendingTail: complete && !extras.length && tail.every(r => r.application === "confirmed_not_applied")
      ? tail.map(r => r.id) : null,
  };
  const divergent = gap || extras.length > 0 || firstObservedMismatch !== null;
  return answer.parse({
    result: divergent ? "divergence" : complete && plan.length ? "aligned" : "inconclusive",
    coverage: complete ? "complete" : "partial",
    applied: plan.filter(r => r.application === "applied").length,
    matching: plan.filter(r => r.content === "match").length,
    appliedPrefix: fullPlan ? appliedPrefix : null,
    verifiedPrefix: fullPlan ? verifiedPrefix : null,
    prefixReview, firstObservedMismatch, extras, unresolvedExtras: fullPlan ? [] : unmatched, conflicts: [], plan,
  });
}
