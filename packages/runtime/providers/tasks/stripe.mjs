import { createHash } from "node:crypto";
import { z } from "zod";

const obj = z.strictObject;
const rows = (fields, max = 64) => z.array(obj(fields)).max(max);
const alias = z.string().regex(/^[A-Za-z][A-Za-z0-9-]{0,23}$/);
const native = prefix => z.string().regex(new RegExp("^" + prefix + "_[a-zA-Z0-9_]{1,120}$"));
const token = value => "r" + createHash("sha256").update(value).digest("hex").slice(0, 16);
const time = z.int().min(0).max(4102444799);
const count = z.int().nonnegative();
const signed = z.int().min(-1e12).max(1e12);
const amount = z.int().min(0).max(1e12);
const flag = z.boolean();
const currency = z.string().regex(/^[a-z]{3}$/);
const money = { live: flag, currency };
const scope = o => ({ live: o.live, currency: o.currency });
const ratio = z.number().min(0).max(1).nullable();
const rate = (n, d) => d ? n / d : null;
const unique = a => [...new Set(a)].sort();
const sum = (items, fn) => items.reduce((n, item) => n + fn(item), 0);
function check(valid) {
  if (!valid) throw Error("stripe_inconsistent_evidence");
}
function distinct(a) {
  check(unique(a).length === a.length);
}
const period = (start, end) => ({ "created[gte]": String(start), "created[lt]": String(end) });

// Require a complete list for all financial calculations. Only the reader
// inventory can return a prefix, with absence classifications disabled.
async function list(io, o, path, query, fields, max, prefix = false) {
  const out = [], seen = new Set();
  const row = z.object({ ...fields, livemode: z.literal(o.live) });
  for (let page = 0; page < 32; page++) {
    const limit = Math.min(50, max - out.length);
    const cursor = out.length ? { starting_after: out.at(-1).id } : {};
    const { body } = await io.get(path, { ...query, ...cursor, limit: String(limit) });
    const { data, has_more } = z.object({
      object: z.literal("list"), url: z.literal(path), data: z.array(row).max(limit), has_more: flag,
    }).parse(body);
    check(data.length || (!has_more && !out.length));
    for (const r of data) {
      check(!seen.has(r.id));
      seen.add(r.id);
      out.push(r);
    }
    if (!has_more) return { out, partial: false };
    if (out.length === max) {
      check(prefix);
      return { out, partial: true };
    }
  }
  throw Error("stripe_page_limit");
}

const summary = obj({ attempts: count, declines: count, declineRate: ratio });
const networkBrand = z.enum(["amex", "cartes_bancaires", "diners", "discover", "eftpos_au", "jcb",
  "girocard", "mastercard", "unionpay", "visa"]);
function summarize(a) {
  const declines = a.filter(x => x.declined).length;
  return { attempts: a.length, declines, declineRate: rate(declines, a.length) };
}
const windows = { baselineStart: time, duration: z.int().min(1).max(31536000) };
const cohorts = {
  name: "stripe_card_decline_mix", kind: "direct",
  description: "Did card network decline rates change within brands or did the mix shift? Counts only known network decisions.",
  config: obj({ ...money, ...windows }),
  answer: obj({ ...money, ...windows, baseline: summary, recent: summary, recentAtBaselineWeights: ratio,
    excludedCurrency: count, excludedDecisionOrBrand: count,
    groups: rows({ brand: networkBrand, presence: z.enum(["new", "missing", "both"]), baseline: summary, recent: summary }),
  }),
  async collect(o, io) {
    const { baselineStart, duration } = o, end = baselineStart + 2 * duration;
    check(end <= io.now);
    const { out } = await list(io, o, "/v1/charges", period(baselineStart, end), {
      object: z.literal("charge"), id: native("ch"), created: time, currency,
      outcome: z.object({ network_status: z.string().nullable() }).nullable(),
      payment_method_details: z.object({ type: z.string(), card: z.object({
        brand: z.string().min(1).max(64).nullable(),
      }).nullable().optional() }).nullable(),
    }, 500);
    const baseline = [], recent = [];
    let excludedCurrency = 0, excludedDecisionOrBrand = 0;
    for (const r of out) {
      check(r.created >= baselineStart && r.created < end);
      if (r.currency !== o.currency) { excludedCurrency++; continue; }
      const method = r.payment_method_details, status = r.outcome?.network_status;
      const brand = method?.type === "card" && method.card?.brand;
      if (!networkBrand.safeParse(brand).success || !["approved_by_network", "declined_by_network"].includes(status)) {
        excludedDecisionOrBrand++;
        continue;
      }
      (r.created < baselineStart + duration ? baseline : recent).push({ brand, declined: status === "declined_by_network" });
    }
    const groups = unique([...baseline, ...recent].map(x => x.brand)).map(brand => {
      const b = summarize(baseline.filter(x => x.brand === brand)), r = summarize(recent.filter(x => x.brand === brand));
      return { brand, presence: !b.attempts ? "new" : !r.attempts ? "missing" : "both", baseline: b, recent: r };
    });
    const recentAtBaselineWeights = !baseline.length || groups.some(g => g.presence === "missing") ? null
      : sum(groups, g => g.baseline.attempts * g.recent.declineRate) / baseline.length;
    return { ...o, baseline: summarize(baseline), recent: summarize(recent), recentAtBaselineWeights,
      excludedCurrency, excludedDecisionOrBrand, groups };
  },
};

const card = {
  name: "stripe_canceled_card_holds", kind: "hybrid", evidenceFields: ["history"],
  description: "Which pending Issuing authorizations predate or follow a recorded card cancellation? Ties and missing links remain unresolved.",
  config: obj({ ...money, card: native("ic"), since: time,
    history: rows({ card: native("ic"), at: time, state: z.enum(["active", "inactive", "canceled"]) }).min(1) }),
  answer: obj({ ...money, since: time, canceledAt: time.nullable(), excludedCurrency: count, notPending: count,
    pending: rows({ authorization: alias, at: time.nullable(), relation: z.enum(["before", "after", "unknown_time", "unlinked"]) }) }),
  async collect(o, io) {
    check(o.since <= io.now && o.history.every(h => h.card === o.card && h.at <= io.now));
    const first = o.history.filter(h => h.state === "canceled").sort((a,b) => a.at - b.at)[0];
    const canceledAt = first && !o.history.some(h => h.state !== "canceled" && h.at >= first.at) ? first.at : null;
    const { out } = await list(io, o, "/v1/issuing/authorizations", { card: o.card, ...period(o.since, io.now + 1) }, {
      object: z.literal("issuing.authorization"), id: native("iauth"), created: time.nullable(), currency,
      status: z.enum(["pending", "closed", "reversed", "expired"]),
      card: z.union([z.literal(o.card), z.object({ object: z.literal("issuing.card"), id: z.literal(o.card),
        livemode: z.literal(o.live) })]).nullable(),
    }, 64);
    const pending = [];
    let excludedCurrency = 0, notPending = 0;
    for (const r of out) {
      const at = r.created;
      check(at === null || (at >= o.since && at <= io.now));
      if (r.currency !== o.currency) excludedCurrency++;
      else if (r.status !== "pending") notPending++;
      else pending.push({ authorization: token(r.id), at, relation: !r.card ? "unlinked"
        : at === null || canceledAt === null || at === canceledAt ? "unknown_time" : at < canceledAt ? "before" : "after" });
    }
    return { ...scope(o), since: o.since, canceledAt, excludedCurrency, notPending, pending };
  },
};

const disputeFields = { object: z.literal("dispute"), id: native("du"), currency, created: time };
async function disputes(o, io, cutoff, fields, max) {
  check(o.since <= cutoff && cutoff <= io.now);
  const { out } = await list(io, o, "/v1/disputes", period(o.since, cutoff + 1), { ...disputeFields, ...fields }, max);
  check(out.every(r => r.created >= o.since && r.created <= cutoff));
  return out;
}
const state = z.enum(["won", "lost", "needs_response", "under_review", "other"]);
const portfolio = {
  name: "stripe_dispute_loss_share", kind: "hybrid", evidenceFields: ["revisions"],
  description: "What share of decided dispute value was lost? Historical cutoffs require dated evidence. Unknown or conflicting outcomes stay separate.",
  config: obj({ ...money, since: time, cutoff: time.optional(),
    revisions: rows({ dispute: native("du"), currency, at: time, amountMinor: amount, status: state }, 500).optional() }),
  answer: obj({ ...money, since: time, cutoff: time, current: flag, excludedCurrency: count, ignoredLater: count,
    unmatchedRevisions: count, wonMinor: count, lostMinor: count, openMinor: count, decidedMinor: count, lossShare: ratio,
    decisions: rows({ dispute: alias, at: time.nullable(), amountMinor: amount.nullable(),
      result: z.enum(["won", "lost", "open", "conflict", "no_history", "other"]) }) }),
  async collect(o, io) {
    const cutoff = o.cutoff ?? io.now, current = o.cutoff === undefined;
    const batch = await disputes(o, io, cutoff, { amount, status: z.string().min(1) }, 64);
    const revisions = o.revisions ?? [];
    check(revisions.every(v => v.at <= io.now && v.currency === o.currency));
    const selected = batch.filter(d => d.currency === o.currency);
    const decisions = selected.map(d => {
      const history = revisions.filter(v => v.dispute === d.id && v.at <= cutoff);
      check(history.every(v => v.at >= d.created));
      if (current) history.push({ at: io.now, amountMinor: d.amount, status: state.safeParse(d.status).success ? d.status : "other" });
      const at = history.length ? Math.max(...history.map(h => h.at)) : null;
      const last = history.filter(v => v.at === at), ref = last[0];
      const conflict = last.some(v => v.amountMinor !== ref.amountMinor || v.status !== ref.status);
      return { dispute: token(d.id), at, amountMinor: conflict || !ref ? null : ref.amountMinor,
        result: conflict ? "conflict" : !ref ? "no_history"
          : ["needs_response", "under_review"].includes(ref.status) ? "open" : ref.status };
    });
    const total = outcome => sum(decisions.filter(d => d.result === outcome), d => d.amountMinor);
    const wonMinor = total("won"), lostMinor = total("lost"), decidedMinor = wonMinor + lostMinor;
    return { ...scope(o), since: o.since, cutoff, current, excludedCurrency: batch.length - selected.length,
      ignoredLater: revisions.filter(v => v.at > cutoff).length,
      unmatchedRevisions: revisions.filter(v => v.at <= cutoff && !selected.some(d => d.id === v.dispute)).length,
      wonMinor, lostMinor, openMinor: total("open"), decidedMinor, lossShare: rate(lostMinor, decidedMinor), decisions };
  },
};

const warnings = {
  name: "stripe_dispute_prior_warnings", kind: "direct",
  description: "Which disputes have an earlier Radar warning on the same charge? Association cannot establish prevention.",
  config: obj({ ...money, since: time }),
  answer: obj({ ...money, since: time, excludedCurrency: count, withPrior: count, observedShare: ratio,
    disputes: rows({ dispute: alias, opened: time, firstPrior: time.nullable(), leadSeconds: count.nullable(),
      before: count, simultaneous: count, after: count }, 15) }),
  async collect(o, io) {
    const batch = await disputes(o, io, io.now, { charge: native("ch") }, 15);
    const byCharge = new Map(), outcomes = [];
    for (const d of batch.filter(d => d.currency === o.currency)) {
      if (!byCharge.has(d.charge)) {
        const { out } = await list(io, o, "/v1/radar/early_fraud_warnings", { charge: d.charge }, {
          object: z.literal("radar.early_fraud_warning"), id: native("issfr"), charge: z.literal(d.charge), created: time,
        }, 32);
        check(out.every(w => w.created <= io.now));
        byCharge.set(d.charge, out.map(w => w.created));
      }
      const times = byCharge.get(d.charge), prior = times.filter(t => t < d.created);
      const firstPrior = prior.length ? Math.min(...prior) : null;
      outcomes.push({ dispute: token(d.id), opened: d.created, firstPrior,
        leadSeconds: firstPrior === null ? null : d.created - firstPrior, before: prior.length,
        simultaneous: times.filter(t => t === d.created).length, after: times.filter(t => t > d.created).length });
    }
    const withPrior = outcomes.filter(d => d.before).length;
    return { ...o, excludedCurrency: batch.length - outcomes.length, withPrior,
      observedShare: rate(withPrior, outcomes.length), disputes: outcomes };
  },
};

const stage = z.enum(["required", "opened", "returned", "succeeded", "failed"]);
const intentStatus = z.enum(["requires_payment_method", "requires_confirmation", "requires_action", "processing",
  "requires_capture", "canceled", "succeeded"]);
const action = {
  name: "stripe_payment_action_progress", kind: "hybrid", evidenceFields: ["events", "returnsComplete"],
  description: "Where did this charge attempt stop? Compare observed application milestones with the current PaymentIntent only if its latest charge matches.",
  config: obj({ ...money, attempt: native("ch"), returnsComplete: flag,
    events: rows({ attempt: native("ch"), at: time, stage }) }),
  answer: obj({ ...money, latestAttempt: flag, currentStatus: intentStatus.nullable(),
    currentActionPresent: flag.nullable(), excludedAttempts: count, lastAt: time.nullable(),
    lastStages: z.array(stage).max(5), openedAt: time.nullable(), returnedAt: time.nullable(),
    returnEvidence: z.enum(["observed", "not_recorded", "unknown"]), chronologyConflict: flag }),
  async collect(o, io) {
    const charge = z.object({ id: z.literal(o.attempt), object: z.literal("charge"), livemode: z.literal(o.live),
      currency: z.literal(o.currency), payment_intent: native("pi"), created: time }).parse((await io.get("/v1/charges/" + o.attempt)).body);
    const intent = z.object({ object: z.literal("payment_intent"), id: z.literal(charge.payment_intent),
      livemode: z.literal(o.live), currency: z.literal(o.currency), latest_charge: native("ch").nullable(),
      status: intentStatus, next_action: z.object({ type: z.string().min(1) }).nullable(),
    }).parse((await io.get("/v1/payment_intents/" + charge.payment_intent)).body);
    const latestAttempt = intent.latest_charge === o.attempt;
    const events = o.events.filter(e => e.attempt === o.attempt).sort((a,b) => a.at - b.at);
    check(charge.created <= io.now && o.events.every(e => e.at <= io.now) && events.every(e => e.at >= charge.created));
    const lastAt = events.at(-1)?.at ?? null, first = s => events.find(e => e.stage === s)?.at ?? null;
    const openedAt = first("opened"), returnedAt = first("returned");
    const rank = { required: 0, opened: 1, returned: 2, succeeded: 3, failed: 3 };
    return { ...scope(o), latestAttempt, currentStatus: latestAttempt ? intent.status : null,
      currentActionPresent: latestAttempt ? !!intent.next_action : null,
      excludedAttempts: o.events.length - events.length, lastAt,
      lastStages: unique(events.filter(e => e.at === lastAt).map(e => e.stage)), openedAt, returnedAt,
      returnEvidence: returnedAt !== null ? "observed" : o.returnsComplete ? "not_recorded" : "unknown",
      chronologyConflict: (first("failed") !== null && first("succeeded") !== null)
        || events.some(e => events.some(f => f.at > e.at && rank[f.stage] < rank[e.stage])) };
  },
};

const fleet = {
  name: "stripe_reader_assignments", kind: "hybrid", evidenceFields: ["expected", "expectedAt"],
  description: "Which Terminal reader assignments differ from the deployment roster? A partial scan cannot establish missing readers.",
  config: obj({ live: flag, expectedAt: time, expected: rows({ reader: native("tmr"), store: native("tml") }, 40).min(1) }),
  answer: obj({ live: flag, expectedAt: time, observedAt: time, partial: flag, missing: count.nullable(),
    readers: rows({ reader: alias, expectedStores: z.array(alias).max(40), observedStore: alias.nullable(),
      result: z.enum(["duplicate_roster", "unexpected", "unconfirmed", "missing", "unassigned", "moved", "matched"]) }, 80) }),
  async collect(o, io) {
    check(o.expectedAt <= io.now);
    const { out, partial } = await list(io, o, "/v1/terminal/readers", {}, {
      object: z.literal("terminal.reader"), id: native("tmr"), location: native("tml").nullable(),
    }, 40, true);
    const readers = unique([...o.expected.map(e => e.reader), ...out.map(r => r.id)]).map(id => {
      const expected = o.expected.filter(e => e.reader === id), observed = out.find(r => r.id === id);
      return { reader: token(id), expectedStores: expected.map(e => token(e.store)).sort(),
        observedStore: observed?.location ? token(observed.location) : null,
        result: expected.length > 1 ? "duplicate_roster" : !expected.length ? "unexpected"
          : !observed ? (partial ? "unconfirmed" : "missing") : !observed.location ? "unassigned"
          : observed.location === expected[0].store ? "matched" : "moved" };
    });
    return { live: o.live, expectedAt: o.expectedAt, observedAt: io.now, partial, readers,
      missing: partial ? null : readers.filter(r => r.result === "missing").length };
  },
};

const checkpoint = { at: time, balanceMinor: signed };
const balance = {
  name: "stripe_balance_first_difference", kind: "local", evidenceFields: ["opening", "checkpoints", "entries"],
  description: "Does the statement reconcile, and when did it first diverge? Each interval starts at the prior observed balance.",
  config: obj({ ...money, opening: obj(checkpoint), checkpoints: rows(checkpoint).min(1),
    entries: rows({ entry: alias, at: time, netMinor: signed }, 500) }),
  answer: obj({ ...money, opening: obj(checkpoint), firstDifferenceAt: time.nullable(), overallDifferenceMinor: z.int(),
    intervals: rows({ ...checkpoint, entries: count, netMinor: z.int(), differenceMinor: z.int() }) }),
  async collect(o, io) {
    const points = [...o.checkpoints].sort((a,b) => a.at - b.at);
    let prev = o.opening;
    distinct(o.entries.map(e => e.entry));
    check(points.at(-1).at <= io.now && o.entries.every(e => e.at > o.opening.at && e.at <= points.at(-1).at));
    const intervals = points.map(p => {
      check(p.at > prev.at);
      const entries = o.entries.filter(e => e.at > prev.at && e.at <= p.at);
      const netMinor = sum(entries, e => e.netMinor), differenceMinor = p.balanceMinor - prev.balanceMinor - netMinor;
      prev = p;
      return { ...p, entries: entries.length, netMinor, differenceMinor };
    });
    return { ...scope(o), opening: o.opening, firstDifferenceAt: intervals.find(p => p.differenceMinor)?.at ?? null,
      overallDifferenceMinor: sum(intervals, p => p.differenceMinor), intervals };
  },
};

const lineType = z.enum(["regular", "adjustment", "unknown"]);
const migration = {
  name: "stripe_first_regular_price", kind: "local", evidenceFields: ["items", "lines"],
  description: "Did each selected item use the target price and expected subtotal on its first regular line? Equal-time candidates stay ambiguous.",
  config: obj({ ...money, changeAt: time, price: alias, unitMinor: amount,
    items: rows({ item: alias, quantity: z.int().min(1).max(1000) }, 32).min(1),
    lines: rows({ item: alias, line: alias, at: time, type: lineType, price: alias.nullable(), subtotalMinor: signed }, 96) }),
  answer: obj({ ...money, changeAt: time, price: alias,
    items: rows({ item: alias, at: time.nullable(), candidates: z.array(alias).max(96), expectedMinor: count,
      observedPrice: alias.nullable(), differenceMinor: z.int().nullable(),
      result: z.enum(["missing", "ambiguous", "unknown_price", "wrong_price", "wrong_subtotal", "matched"]) }, 32),
    excluded: rows({ line: alias, reason: z.enum(["before_change", "adjustment", "later"]) }, 96) }),
  async collect(o, io) {
    distinct(o.items.map(i => i.item));
    distinct(o.lines.map(l => l.line));
    check(o.changeAt <= io.now && o.lines.every(l => l.at <= io.now && o.items.some(i => i.item === l.item)));
    const excluded = [];
    const items = o.items.map(({ item, quantity }) => {
      const lines = o.lines.filter(l => l.item === item).sort((a,b) => a.at - b.at);
      const first = lines.find(l => l.at >= o.changeAt && l.type === "regular");
      const candidates = [];
      for (const l of lines) {
        const reason = l.at < o.changeAt ? "before_change" : l.type === "adjustment" ? "adjustment"
          : first && l.at > first.at ? "later" : null;
        if (reason) excluded.push({ line: l.line, reason });
        else candidates.push(l.line);
      }
      const target = candidates.length === 1 && first ? first : null, expectedMinor = o.unitMinor * quantity;
      const differenceMinor = target ? target.subtotalMinor - expectedMinor : null;
      return { item, at: target?.at ?? null, candidates: candidates.sort(), expectedMinor,
        observedPrice: target?.price ?? null, differenceMinor,
        result: !candidates.length ? "missing" : !target ? "ambiguous" : !target.price ? "unknown_price"
          : target.price !== o.price ? "wrong_price" : differenceMinor ? "wrong_subtotal" : "matched" };
    });
    return { ...scope(o), changeAt: o.changeAt, price: o.price, items, excluded };
  },
};

const lookup = { requested: alias, returned: alias.nullable() };
const chain = {
  name: "stripe_issuing_blocked_references", kind: "local", evidenceFields: ["disputes", "transactions", "authorizations"],
  description: "Which Issuing disputes trace to an authorization? Group the first blocked lookups by requested reference.",
  config: obj({ live: flag, disputes: rows({ dispute: alias, transaction: alias }, 48),
    transactions: rows({ ...lookup, authorization: alias.nullable() }), authorizations: rows(lookup) }),
  answer: obj({ live: flag, verified: rows({ dispute: alias, transaction: alias, authorization: alias }),
    pending: rows({ kind: z.enum(["transaction", "authorization"]), reference: alias, returned: alias.nullable(),
      reason: z.enum(["not_checked", "inconclusive", "wrong_reference", "no_authorization_reference"]),
      disputes: z.array(alias).max(48) }), unusedTransactions: count, unusedAuthorizations: count }),
  async collect(o) {
    distinct(o.disputes.map(d => d.dispute));
    for (const records of [o.transactions, o.authorizations]) distinct(records.map(r => r.requested));
    const verified = [], blocked = new Map(), visited = new Set();
    for (const { dispute, transaction } of o.disputes) {
      function follow(kind, reference, records) {
        const key = kind + ":" + reference;
        const r = records.find(row => row.requested === reference);
        if (r) visited.add(key);
        const reason = !r ? "not_checked" : !r.returned ? "inconclusive" : r.returned !== reference ? "wrong_reference"
          : kind === "transaction" && !r.authorization ? "no_authorization_reference" : null;
        if (!reason) return r;
        if (!blocked.has(key)) blocked.set(key, { kind, reference, reason, returned: r?.returned ?? null, disputes: [] });
        blocked.get(key).disputes.push(dispute);
      }
      const tx = follow("transaction", transaction, o.transactions);
      if (tx && follow("authorization", tx.authorization, o.authorizations)) {
        verified.push({ dispute, transaction, authorization: tx.authorization });
      }
    }
    return { live: o.live, verified, pending: [...blocked.values()],
      unusedTransactions: o.transactions.filter(t => !visited.has("transaction:" + t.requested)).length,
      unusedAuthorizations: o.authorizations.filter(a => !visited.has("authorization:" + a.requested)).length };
  },
};

const deliverySummary = obj({ deliveries: count, attempts: count, completed: count, delayed: count, delayedShare: ratio,
  pending: count.nullable(), unresolved: count });
const lag = {
  name: "stripe_destination_delivery_trend", kind: "local", evidenceFields: ["attempts", "completeThrough", "complete"],
  description: "How did webhook delay and open deliveries change at equal follow-up? Delayed share is conditional on observed completion.",
  config: obj({ live: flag, destination: alias, ...windows, followUp: time, delayThreshold: time,
    completeThrough: time, complete: flag, attempts: rows({ destination: alias, delivery: alias, started: time,
      at: time, success: flag }, 1000) }),
  answer: obj({ live: flag, destination: alias, ...windows, followUp: time, delayThreshold: time, complete: flag,
    baseline: deliverySummary, recent: deliverySummary, excludedOtherDestination: count, excludedOutside: count,
    excludedAfterFollowUp: count }),
  async collect(o, io) {
    const { live, destination, baselineStart, duration, followUp, delayThreshold, complete } = o;
    const end = baselineStart + 2 * duration;
    check(followUp > delayThreshold && end + followUp <= o.completeThrough && o.completeThrough <= io.now);
    const groups = new Map();
    let excludedOtherDestination = 0, excludedOutside = 0, excludedAfterFollowUp = 0;
    for (const a of o.attempts) {
      check(a.started <= a.at && a.at <= o.completeThrough);
      if (a.destination !== destination) { excludedOtherDestination++; continue; }
      if (a.started < baselineStart || a.started >= end) { excludedOutside++; continue; }
      if (!groups.has(a.delivery)) groups.set(a.delivery, { started: a.started, attempts: 0, elapsed: null });
      const d = groups.get(a.delivery);
      check(d.started === a.started);
      const lag = a.at - d.started;
      if (lag > followUp) { excludedAfterFollowUp++; continue; }
      d.attempts++;
      if (a.success && (d.elapsed === null || lag < d.elapsed)) d.elapsed = lag;
    }
    function report(start) {
      const all = [...groups.values()].filter(d => d.started >= start && d.started < start + duration);
      const completed = all.filter(d => d.elapsed !== null), delayed = completed.filter(d => d.elapsed > delayThreshold).length;
      const unresolved = all.length - completed.length;
      return { deliveries: all.length, attempts: sum(all, d => d.attempts), completed: completed.length, delayed,
        delayedShare: rate(delayed, completed.length), pending: complete ? unresolved : null, unresolved };
    }
    return { live, destination, baselineStart, duration, followUp, delayThreshold, complete,
      baseline: report(baselineStart), recent: report(baselineStart + duration),
      excludedOtherDestination, excludedOutside, excludedAfterFollowUp };
  },
};

export const collectors = {
  "stripe/authorization_pattern_analysis": cohorts,
  "stripe/balance_fund_flow_reconciliation": balance,
  "stripe/card_cancellation_verifier": card,
  "stripe/dispute_portfolio_review": portfolio,
  "stripe/fraud_coverage_gap_analysis": warnings,
  "stripe/payment_3ds_diagnosis": action,
  "stripe/price_migration_verifier": migration,
  "stripe/terminal_fleet_audit": fleet,
  "stripe/transaction_dispute_evidence_chain": chain,
  "stripe/webhook_delivery_lag_vs_edge": lag,
};
