import { z } from "zod";

const alias = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable", "access_denied", "timeout", "rate_limited"]);

export const description = "What membership evidence was effective at the recorded SSO attempt? Later changes are separate. This local timeline establishes neither effective access nor a cause of failure.";
const subject = { team: alias.describe("Authorized team alias"), user: alias.describe("Anonymous member alias") };
export const input = z.strictObject({ ...subject, at: time.describe("Exact attempt timestamp in Unix seconds") });
const identity = { ...subject, id: alias, at: time };
const outcome = z.enum(["success", "failure", "unknown"]);
const state = z.enum(["confirmed", "unconfirmed", "absent", "unknown"]);
const authentication = z.strictObject({ ...identity, outcome });
const membership = z.strictObject({ ...identity, state });
export const source = z.strictObject({
  team: alias, from: time, through: time,
  attempts: z.strictObject({ coverage, rows: z.array(authentication).max(32) }),
  changes: z.strictObject({ coverage, rows: z.array(membership).max(32) }),
}).describe("Immutable event IDs within each team ledger. Membership changes apply from their effective Unix second inclusive.")
  .refine(d => d.from <= d.through && [...d.attempts.rows, ...d.changes.rows].every(r => r.at >= d.from && r.at <= d.through));

const change = z.strictObject({ id: alias, at: time, state });
const historyCoverage = z.strictObject({
  elapsedSeconds: time, confirmedSeconds: time, unconfirmedSeconds: time, absentSeconds: time, unknownSeconds: time,
  firstSupportedConfirmationInSeconds: time.nullable(), endingConfirmedSeconds: time.nullable(),
  interruptedConfirmations: z.int().min(0).max(32),
}).describe("Elapsed time from a recorded attempt to the window end, split by supported membership state. Unknown intervals break continuity.");
export const answer = z.strictObject({
  attempt: z.enum(["recorded", "not_found", "unknown", "ambiguous", "wrong_team", "outside_window"]),
  attemptIds: z.array(alias).max(32), outcome: outcome.nullable(),
  membershipAtAttempt: state,
  basis: z.enum(["no_unique_attempt", "partial_history", "no_prior_record", "conflict", "effective_record"]),
  effectiveAt: time.nullable(), firstLaterConfirmation: time.nullable(),
  timeline: z.array(change).max(32), conflictingChanges: z.array(alias).max(32),
  historyCoverage: historyCoverage.optional(),
});

function coverageAfterAttempt(q: z.infer<typeof input>, d: z.infer<typeof source>, out: z.infer<typeof answer>) {
  const seconds = { confirmed: 0, unconfirmed: 0, absent: 0, unknown: 0 };
  let current = out.membershipAtAttempt;
  let since = q.at;
  let first = current === "confirmed" ? 0 : null;
  let interruptedConfirmations = 0;
  if (d.changes.coverage === "complete") {
    // Include every selected occurrence of a disputed ID, even if the
    // canonical timeline omitted it. No ordering is assumed within a second.
    const later = d.changes.rows.filter(r => r.team === q.team && r.user === q.user && r.at > q.at);
    for (const at of [...new Set(later.map(r => r.at))].sort((a, b) => a - b)) {
      const rows = later.filter(r => r.at === at);
      const next = rows.some(r => out.conflictingChanges.includes(r.id)) ? "unknown" : rows[0]!.state;
      if (current === next) continue;
      seconds[current] += at - since;
      if (current === "confirmed") interruptedConfirmations++;
      if (next === "confirmed") first ??= at - q.at;
      current = next;
      since = at;
    }
  }
  seconds[current] += d.through - since;
  return { elapsedSeconds: d.through - q.at, confirmedSeconds: seconds.confirmed,
    unconfirmedSeconds: seconds.unconfirmed, absentSeconds: seconds.absent, unknownSeconds: seconds.unknown,
    firstSupportedConfirmationInSeconds: first, interruptedConfirmations,
    endingConfirmedSeconds: current === "confirmed" ? d.through - since : null };
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const q = input.parse(query);
  const d = source.parse(data);
  const out: z.infer<typeof answer> = {
    attempt: "unknown", attemptIds: [], outcome: null, membershipAtAttempt: "unknown",
    basis: "no_unique_attempt", effectiveAt: null, firstLaterConfirmation: null, timeline: [], conflictingChanges: [],
  };
  if (d.team !== q.team) return { ...out, attempt: "wrong_team" };
  if (q.at < d.from || q.at > d.through) return { ...out, attempt: "outside_window" };
  const auth = d.attempts.rows.filter(r => r.team === q.team);
  const matches = auth.filter(r => r.user === q.user && r.at === q.at);
  const first = matches[0];
  out.attemptIds = [...new Set(matches.map(r => r.id))].sort();
  if (!first) out.attempt = d.attempts.coverage === "complete" ? "not_found" : "unknown";
  else if (out.attemptIds.length !== 1 || auth.some(r => r.id === first.id &&
    (r.user !== q.user || r.at !== q.at || r.outcome !== first.outcome))) out.attempt = "ambiguous";
  else if (d.attempts.coverage === "complete") {
    out.attempt = "recorded";
    out.outcome = first.outcome;
  }

  const changes = d.changes.rows.filter(r => r.team === q.team);
  const ids = new Set(changes.filter(r => r.user === q.user).map(r => r.id));
  const disputedTimes = new Set<number>();
  for (const id of [...ids].sort()) {
    const rows = changes.filter(r => r.id === id);
    const { at, state } = rows[0]!;
    if (rows.some(r => r.user !== q.user || r.at !== at || r.state !== state)) {
      out.conflictingChanges.push(id);
      for (const r of rows) if (r.user === q.user) disputedTimes.add(r.at);
    } else out.timeline.push({ id, at, state });
  }
  out.timeline.sort((a, b) => a.at - b.at);
  for (const r of out.timeline) {
    if (out.timeline.some(other => other.at === r.at && other.state !== r.state)) {
      disputedTimes.add(r.at);
      out.conflictingChanges.push(r.id);
    } else if (!disputedTimes.has(r.at) && r.at > q.at && r.state === "confirmed" && out.firstLaterConfirmation === null) {
      out.firstLaterConfirmation = r.at;
    }
  }
  out.conflictingChanges.sort();
  if (out.attempt !== "recorded") return out;
  const prior = out.timeline.filter(r => r.at <= q.at).at(-1);
  // A clear effective record supersedes strictly earlier disputes, never a simultaneous one.
  if ([...disputedTimes].some(at => at <= q.at && (!prior || at >= prior.at))) out.basis = "conflict";
  else if (d.changes.coverage !== "complete") out.basis = "partial_history";
  else if (!prior) out.basis = "no_prior_record";
  else {
    out.membershipAtAttempt = prior.state;
    out.effectiveAt = prior.at;
    out.basis = "effective_record";
  }
  out.historyCoverage = coverageAfterAttempt(q, d, out);
  return out;
}
