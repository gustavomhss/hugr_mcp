import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial"]);

export const description = "Which policy triggers have destination receipts? Splits first receipt time into wait for the confirming send and transit, including retries. No human acknowledgement.";
export const input = z.strictObject({
  policy: alias.describe("Notification policy alias"), start: time.describe("Inclusive trigger start in Unix seconds"),
  end: time.describe("Inclusive trigger end in Unix seconds"),
});
const trigger = z.strictObject({ id: alias, policy: alias, at: time, destinations: z.array(alias).min(1).max(4) });
const attempt = z.strictObject({ id: alias, trigger: alias, destination: alias, at: time });
const receipt = z.strictObject({ id: alias, attempt: alias, destination: alias, at: time });
export const source = z.strictObject({
  account: alias, deadlineSeconds: z.int().min(0).max(31536000).optional(), through: time.describe("Inclusive export cutoff for triggers, attempts and receipts in Unix seconds"),
  triggers: z.strictObject({ coverage, rows: z.array(trigger).max(8) }),
  attempts: z.strictObject({ coverage, rows: z.array(attempt).max(32) }),
  receipts: z.strictObject({ coverage, rows: z.array(receipt).max(48) }),
}).refine(d => [...d.triggers.rows, ...d.attempts.rows, ...d.receipts.rows].every(r => r.at <= d.through),
  "Event after export cutoff");

const confirmation = z.strictObject({ attempt: alias, receipt: alias, latencySeconds: time });
const trace = z.strictObject({
  trigger: alias, destination: alias, stage: z.enum(["triggered", "attempted", "received"]),
  firstSendSeconds: time.nullable(), firstReceiptSeconds: time.nullable(),
  firstConfirmation: z.strictObject({
    attempt: alias, earlierSends: z.int().min(0).max(31), sendSeconds: time, transitSeconds: time,
  }).nullable().optional(),
  deadlineStage: z.enum(["met", "before_first_send", "before_confirming_send", "after_confirming_send",
    "window_open", "elapsed_unconfirmed", "unknown"]).optional(),
  deadline: z.strictObject({ seconds: time, state: z.enum(["met", "late", "unknown"]),
    overBySeconds: time.nullable() }).optional(),
  attempts: z.array(alias).max(32), confirmations: z.array(confirmation).max(32),
});
export const answer = z.strictObject({
  decision: z.enum(["all_confirmed", "some_confirmed", "unconfirmed", "no_triggers", "inconclusive"]),
  through: time, confirmedDestinations: z.int().min(0).max(32), traces: z.array(trace).max(32),
  issues: z.array(z.enum(["partial_triggers", "partial_attempts", "partial_receipts", "trigger_conflict",
    "attempt_conflict", "receipt_conflict", "invalid_attempt", "invalid_receipt"])).max(8),
});

type Report = z.infer<typeof answer>;
function distinct<T extends { id: string }>(rows: T[], equal: (a: T, b: T) => boolean, conflict: () => void) {
  const result: T[] = [];
  for (const id of [...new Set(rows.map(r => r.id))].sort()) {
    const matches = rows.filter(r => r.id === id);
    const first = matches[0]!;
    if (matches.every(r => equal(first, r))) result.push(first);
    else conflict();
  }
  return result;
}
const targets = (t: z.infer<typeof trigger>) => [...new Set(t.destinations)].sort();
export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Report {
  const { policy, start, end } = input.parse(query);
  const d = source.parse(data);
  if (start > end || end > d.through) throw Error("Invalid trigger window");
  const issues = new Set<Report["issues"][number]>();
  if (d.triggers.coverage === "partial") issues.add("partial_triggers");
  if (d.attempts.coverage === "partial") issues.add("partial_attempts");
  if (d.receipts.coverage === "partial") issues.add("partial_receipts");
  // Include all copies of selected identities so a conflicting out-of-scope copy cannot be ignored.
  const triggerIds = new Set(d.triggers.rows.filter(t => t.policy === policy && t.at >= start && t.at <= end).map(t => t.id));
  const triggers = distinct(d.triggers.rows.filter(t => triggerIds.has(t.id)),
    (a, b) => a.at === b.at && a.policy === b.policy && targets(a).join() === targets(b).join(),
    () => issues.add("trigger_conflict"));
  const attemptIds = new Set(d.attempts.rows.filter(a => triggerIds.has(a.trigger)).map(a => a.id));
  const attempts = distinct(d.attempts.rows.filter(a => attemptIds.has(a.id)),
    (a, b) => a.at === b.at && a.trigger === b.trigger && a.destination === b.destination,
    () => issues.add("attempt_conflict")).filter(a => {
      const valid = triggers.some(t => t.id === a.trigger && t.at <= a.at && t.destinations.includes(a.destination));
      if (!valid) issues.add("invalid_attempt");
      return valid;
    });
  const receiptIds = new Set(d.receipts.rows.filter(r => attemptIds.has(r.attempt)).map(r => r.id));
  const receipts = distinct(d.receipts.rows.filter(r => receiptIds.has(r.id)),
    (a, b) => a.at === b.at && a.attempt === b.attempt && a.destination === b.destination,
    () => issues.add("receipt_conflict")).filter(r => {
      const valid = attempts.some(a => a.id === r.attempt && a.at <= r.at && a.destination === r.destination);
      if (!valid) issues.add("invalid_receipt");
      return valid;
    });
  // Stable ID order breaks ties for simultaneous sends or repeated receipts.
  receipts.sort((a, b) => a.at - b.at);
  attempts.sort((a, b) => a.at - b.at);
  const traces: Report["traces"] = [];
  for (const t of triggers) for (const destination of targets(t)) {
    const sends = attempts.filter(a => a.trigger === t.id && a.destination === destination);
    const confirmations = sends.flatMap(a => {
      const r = receipts.find(r => r.attempt === a.id);
      return r ? [{ attempt: a.id, receipt: r.id, latencySeconds: r.at - a.at }] : [];
    });
    const first = receipts.find(r => sends.some(a => a.id === r.attempt));
    const firstReceiptSeconds = first ? first.at - t.at : null;
    const winner = sends.find(a => a.id === first?.attempt);
    const firstConfirmation = first && winner ? {
      attempt: winner.id, earlierSends: sends.filter(a => a.at < winner.at).length,
      sendSeconds: winner.at - t.at, transitSeconds: first.at - winner.at,
    } : null;
    const seconds = d.deadlineSeconds;
    const deadline: z.infer<typeof trace>["deadline"] = seconds === undefined ? undefined
      : firstReceiptSeconds === null || issues.size ? { seconds, state: "unknown", overBySeconds: null }
      : { seconds, state: firstReceiptSeconds <= seconds ? "met" : "late",
        overBySeconds: Math.max(0, firstReceiptSeconds - seconds) };
    const deadlineStage: z.infer<typeof trace>["deadlineStage"] = seconds === undefined ? undefined
      : issues.size ? "unknown"
      : !firstConfirmation ? d.through - t.at < seconds ? "window_open" : "elapsed_unconfirmed"
      : firstReceiptSeconds! <= seconds ? "met"
      : sends[0]!.at - t.at > seconds ? "before_first_send"
      : firstConfirmation.sendSeconds > seconds ? "before_confirming_send" : "after_confirming_send";
    traces.push({ trigger: t.id, destination, firstConfirmation,
      ...(deadlineStage ? { deadlineStage } : {}),
      firstSendSeconds: sends.length ? sends[0]!.at - t.at : null, firstReceiptSeconds,
      ...(deadline ? { deadline } : {}),
      stage: confirmations.length ? "received" : sends.length ? "attempted" : "triggered",
      attempts: sends.map(a => a.id), confirmations });
  }
  const confirmedDestinations = traces.filter(t => t.stage === "received").length;
  return { decision: issues.size ? "inconclusive" : !traces.length ? "no_triggers"
    : confirmedDestinations === traces.length ? "all_confirmed" : confirmedDestinations ? "some_confirmed" : "unconfirmed",
    through: d.through, confirmedDestinations, traces, issues: [...issues].sort() };
}
