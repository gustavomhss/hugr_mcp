import { createHash } from "node:crypto";
import { z } from "zod";
import { CollectionFailure } from "../transport.mjs";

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
  // Balance transactions have no livemode. Their collector first verifies
  // GET /v1/balance using the same host connection.
  const mode = z.literal(o.live);
  const row = z.object({ ...fields, livemode: path === "/v1/balance_transactions" ? mode.optional() : mode });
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

// Event snapshots are dated observations. A missing event never establishes
// a transition or confirms that a customer opened or returned from a UI.
const stripeEvents = z.literal(true);
const eventsKind = o => o.stripeEvents ? "direct" : "hybrid";
async function snapshots(io, o, from, through, types, schema, max) {
  check(from <= through && through <= io.now && from > io.now - 30 * 86400);
  const { out } = await list(io, o, "/v1/events", { ...period(from, through + 1), "types[]": types }, {
    object: z.literal("event"), id: native("evt"), created: time, type: z.enum(types),
    data: z.object({ object: schema.extend({ livemode: z.literal(o.live) }),
      previous_attributes: z.object({ status: z.string().optional() }).optional() }),
  }, max);
  check(out.every(e => e.created >= from && e.created <= through));
  return out;
}

const summary = obj({ attempts: count, declines: count, declineRate: ratio });
const networkBrand = z.enum(["amex", "cartes_bancaires", "diners", "discover", "eftpos_au", "jcb",
  "link", "mastercard", "unionpay", "visa"]);
function summarize(a) {
  const declines = a.filter(x => x.declined).length;
  return { attempts: a.length, declines, declineRate: rate(declines, a.length) };
}
const windows = { baselineStart: time, duration: z.int().min(1).max(31536000) };
// Hold recent volume fixed. A positive excess means more declines than the
// historical brand-specific rates would predict on those same attempts.
// Restrict both sides to the common set, even when one period has new brands.
function declineAttribution(common) {
  if (!common.length) return null;
  const earlier = sum(common, g => g.baseline.attempts);
  const later = sum(common, g => g.recent.attempts);
  const expectedAtOldMix = later * sum(common, g => g.baseline.declines) / earlier;
  const rows = common.map(({ brand, baseline: b, recent: r }) => {
    const expected = r.attempts * b.declines / b.attempts;
    // Subtract integer cross-products before division to preserve equal rates.
    return { brand, expectedDeclines: expected,
      excessDeclines: (r.declines * b.attempts - r.attempts * b.declines) / b.attempts };
  }).sort((a, b) => b.excessDeclines - a.excessDeclines || a.brand.localeCompare(b.brand, "en"));
  const expectedAtRecentMix = sum(rows, r => r.expectedDeclines);
  return { recentAttempts: later, observedDeclines: sum(common, g => g.recent.declines),
    expectedAtOldMix, expectedAtRecentMix, mixEffect: expectedAtRecentMix - expectedAtOldMix,
    withinBrandEffect: sum(rows, r => r.excessDeclines), rows };
}
const cohorts = {
  name: "stripe_card_decline_mix", kind: "direct",
  description: "Did card network decline rates change within brands or did the mix shift? Split expected excess declines by brand at recent volume. Only known network decisions count.",
  config: obj({ ...money, ...windows }),
  answer: obj({ ...money, ...windows, baseline: summary, recent: summary, recentAtBaselineWeights: ratio,
    commonBrands: obj({ baselineCoverage: ratio, recentCoverage: ratio, baselineRate: ratio,
      recentAtBaselineWeights: ratio, deltaPercentagePoints: z.number().min(-100).max(100).nullable() }),
    commonAttribution: obj({ recentAttempts: count, observedDeclines: count,
      expectedAtOldMix: z.number(), expectedAtRecentMix: z.number(), mixEffect: z.number(), withinBrandEffect: z.number(),
      rows: rows({ brand: networkBrand, expectedDeclines: z.number(), excessDeclines: z.number() }, 10),
    }).nullable().optional(),
    excludedCurrency: count, excludedDecisionOrBrand: count,
    groups: rows({ brand: networkBrand, presence: z.enum(["new", "missing", "both"]), baseline: summary, recent: summary }),
  }),
  async collect(o, io) {
    const { baselineStart, duration } = o, end = baselineStart + 2 * duration;
    check(end <= io.now);
    const { out } = await list(io, o, "/v1/charges", period(baselineStart, end), {
      object: z.literal("charge"), id: z.union([native("ch"), native("py")]), created: time, currency,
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
    const common = groups.filter(g => g.presence === "both");
    const n = sum(common, g => g.baseline.attempts);
    const baselineRate = rate(sum(common, g => g.baseline.declines), n);
    const adjusted = rate(sum(common, g => g.baseline.attempts * g.recent.declineRate), n);
    const commonBrands = { baselineCoverage: rate(n, baseline.length),
      recentCoverage: rate(sum(common, g => g.recent.attempts), recent.length),
      baselineRate, recentAtBaselineWeights: adjusted,
      deltaPercentagePoints: n ? (adjusted - baselineRate) * 100 : null };
    return { ...o, baseline: summarize(baseline), recent: summarize(recent), recentAtBaselineWeights, commonBrands,
      commonAttribution: declineAttribution(common), excludedCurrency, excludedDecisionOrBrand, groups };
  },
};

const holdTotal = obj({ knownMinor: count, missingAmounts: count });
const cardState = z.enum(["active", "inactive", "canceled"]);
const cardScope = { ...money, card: native("ic"), since: time };
// Unlinked rows can widen the upper bound only if their timestamp also
// permits a post-cancellation hold. An unknown amount has no defensible cap.
function afterExposure(pending, canceledAt) {
  if (canceledAt === null) return null;
  const certain = pending.filter(r => r.relation === "after");
  const possible = pending.filter(r => r.at === null || r.at >= canceledAt);
  const missing = possible.filter(r => r.amountMinor === null);
  const first = certain.length ? Math.min(...certain.map(r => r.at)) : null;
  return { minCount: certain.length, maxCount: possible.length,
    minMinor: sum(certain, r => r.amountMinor ?? 0),
    maxMinor: missing.length ? null : sum(possible, r => r.amountMinor),
    firstCertainDelaySeconds: first === null ? null : first - canceledAt,
    checkAmount: missing.map(r => r.authorization).sort(),
    checkTimingOrLink: possible.filter(r => r.relation !== "after").map(r => r.authorization).sort() };
}
const card = {
  name: "stripe_canceled_card_holds", kind: "hybrid", evidenceFields: ["history"],
  description: "Which pending Issuing authorizations predate or follow a recorded card cancellation? Bound post-cancellation exposure and identify the amounts, timestamps or links to verify.",
  kinds: ["hybrid", "direct"], kindFor: eventsKind,
  config: z.union([obj({ ...cardScope, stripeEvents }),
    obj({ ...cardScope, history: rows({ card: native("ic"), at: time, state: cardState }).min(1) })]),
  answer: obj({ ...money, since: time, canceledAt: time.nullable(), excludedCurrency: count, notPending: count,
    afterExposure: obj({ minCount: count, maxCount: count, minMinor: count, maxMinor: count.nullable(),
      firstCertainDelaySeconds: time.nullable(), checkAmount: z.array(alias).max(64),
      checkTimingOrLink: z.array(alias).max(64) }).nullable().optional(),
    pendingAmounts: obj({ before: holdTotal, after: holdTotal, unknown_time: holdTotal, unlinked: holdTotal }),
    pending: rows({ authorization: alias, amountMinor: amount.nullable(), at: time.nullable(), relation: z.enum(["before", "after", "unknown_time", "unlinked"]) }) }),
  async collect(o, io) {
    if (o.stripeEvents) {
      const events = await snapshots(io, o, o.since, io.now, ["issuing_card.updated"],
        z.object({ object: z.literal("issuing.card"), id: native("ic"), status: cardState }), 64);
      const history = [];
      for (const { created, data } of events) {
        if (data.object.id !== o.card) continue;
        const state = data.object.status;
        // A metadata edit to an already canceled card is not a cancellation.
        if (state !== "canceled" || ["active", "inactive"].includes(data.previous_attributes?.status)) {
          history.push({ card: o.card, at: created, state });
        }
      }
      o = { ...o, history };
    }
    check(o.since <= io.now && o.history.every(h => h.card === o.card && h.at <= io.now));
    const first = o.history.filter(h => h.state === "canceled").sort((a,b) => a.at - b.at)[0];
    const canceledAt = first && !o.history.some(h => h.state !== "canceled" && h.at >= first.at) ? first.at : null;
    const { out } = await list(io, o, "/v1/issuing/authorizations", { card: o.card, ...period(o.since, io.now + 1) }, {
      object: z.literal("issuing.authorization"), id: native("iauth"), created: time.nullable(), currency, amount: amount.nullish(),
      status: z.enum(["pending", "closed", "reversed", "expired"]),
      // Issuing embeds the card. Preserve a null link as unresolved evidence only.
      card: z.object({ object: z.literal("issuing.card"), id: z.literal(o.card),
        livemode: z.literal(o.live) }).nullable(),
    }, 64);
    const pending = [];
    let excludedCurrency = 0, notPending = 0;
    for (const r of out) {
      const at = r.created;
      check(at === null || (at >= o.since && at <= io.now));
      if (r.currency !== o.currency) excludedCurrency++;
      else if (r.status !== "pending") notPending++;
      else pending.push({ authorization: token(r.id), amountMinor: r.amount ?? null, at, relation: !r.card ? "unlinked"
        : at === null || canceledAt === null || at === canceledAt ? "unknown_time" : at < canceledAt ? "before" : "after" });
    }
    const pendingAmounts = Object.fromEntries(["before", "after", "unknown_time", "unlinked"].map(relation => {
      const group = pending.filter(r => r.relation === relation);
      return [relation, { knownMinor: sum(group, r => r.amountMinor ?? 0),
        missingAmounts: group.filter(r => r.amountMinor === null).length }];
    }));
    return { ...scope(o), since: o.since, canceledAt, excludedCurrency, notPending, pending, pendingAmounts,
      afterExposure: afterExposure(pending, canceledAt) };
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
// Resolve every known open dispute at its dated amount, holding won and lost
// fixed. Largest first gives one minimum-cardinality witness for a strict majority.
function openScenarios(decisions, lost, decided) {
  const open = decisions.filter(d => d.result === "open")
    .sort((a, b) => b.amountMinor - a.amountMinor || (a.dispute < b.dispute ? -1 : 1));
  const openMinor = sum(open, d => d.amountMinor);
  const denominator = decided + openMinor;
  const excluded = decisions.filter(d => !["won", "lost", "open"].includes(d.result)).length;
  let majorityLossWitness = null;
  if (2 * (lost + openMinor) > denominator) {
    majorityLossWitness = [];
    let running = lost;
    for (const d of open) {
      if (2 * running > denominator) break;
      majorityLossWitness.push(d.dispute);
      running += d.amountMinor;
    }
  }
  return { excluded, denominatorMinor: denominator, lossShareIfAllWon: rate(lost, denominator),
    lossShareIfAllLost: rate(lost + openMinor, denominator), majorityLossWitness };
}
const portfolio = {
  name: "stripe_dispute_loss_share", kind: "hybrid", evidenceFields: ["revisions"],
  description: "What share of decided dispute value was lost? Historical cutoffs require dated evidence. Test whether known open cases could tip losses above half of classified value.",
  kinds: ["hybrid", "direct"], kindFor: eventsKind,
  config: z.union([obj({ ...money, since: time, cutoff: time, stripeEvents }),
    obj({ ...money, since: time, cutoff: time.optional(),
      revisions: rows({ dispute: native("du"), currency, at: time, amountMinor: amount, status: state }, 500).optional() })]),
  answer: obj({ ...money, since: time, cutoff: time, current: flag, excludedCurrency: count, ignoredLater: count,
    openScenarios: obj({ excluded: count, denominatorMinor: count, lossShareIfAllWon: ratio,
      lossShareIfAllLost: ratio, majorityLossWitness: z.array(alias).max(64).nullable() }).optional(),
    unmatchedRevisions: count, wonMinor: count, lostMinor: count, openMinor: count, decidedMinor: count, lossShare: ratio,
    coverage: obj({ selected: count, decided: count, decidedShare: ratio, open: count,
      noHistory: count, conflict: count, other: count }),
    decisions: rows({ dispute: alias, at: time.nullable(), amountMinor: amount.nullable(),
      result: z.enum(["won", "lost", "open", "conflict", "no_history", "other"]) }) }),
  async collect(o, io) {
    const cutoff = o.cutoff ?? io.now, current = o.cutoff === undefined;
    const batch = await disputes(o, io, cutoff, { amount, status: z.string().min(1) }, 64);
    const revisions = o.revisions ?? [];
    if (o.stripeEvents) {
      const events = await snapshots(io, o, o.since, cutoff,
        ["charge.dispute.created", "charge.dispute.updated", "charge.dispute.closed",
          "charge.dispute.funds_reinstated", "charge.dispute.funds_withdrawn"],
        z.object({ ...disputeFields, amount, status: z.string().min(1) }), 500);
      for (const { created, data: { object: d } } of events) {
        const listed = batch.find(r => r.id === d.id);
        check(d.created <= created && (!listed || (listed.currency === d.currency && listed.created === d.created)));
        if (d.currency === o.currency) revisions.push({ dispute: d.id, amountMinor: d.amount, at: created,
          currency: d.currency, status: state.safeParse(d.status).success ? d.status : "other" });
      }
    }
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
    const tally = status => decisions.filter(d => d.result === status).length;
    const decided = tally("won") + tally("lost");
    const coverage = { selected: selected.length, decided, decidedShare: rate(decided, selected.length),
      open: tally("open"), noHistory: tally("no_history"), conflict: tally("conflict"), other: tally("other") };
    const wonMinor = total("won"), lostMinor = total("lost"), decidedMinor = wonMinor + lostMinor;
    return { ...scope(o), since: o.since, cutoff, current, excludedCurrency: batch.length - selected.length,
      ignoredLater: revisions.filter(v => v.at > cutoff).length,
      unmatchedRevisions: revisions.filter(v => v.at <= cutoff && !selected.some(d => d.id === v.dispute)).length,
      openScenarios: openScenarios(decisions, lostMinor, decidedMinor),
      wonMinor, lostMinor, openMinor: total("open"), decidedMinor, lossShare: rate(lostMinor, decidedMinor), coverage, decisions };
  },
};

// A single warning can precede many disputes for the same charge.
// Count the opportunity only once at the first selected dispute, even if
// an additional warning would have qualified for a later dispute.
function reviewWindows(firstByCharge) {
  const leads = [...firstByCharge.values()].map(r => r.leadSeconds).filter(v => v !== null);
  const thresholds = [...new Set(leads)].sort((a, b) => b - a);
  return { charges: firstByCharge.size, withoutPrior: firstByCharge.size - leads.length,
    frontier: thresholds.map(seconds => ({ seconds, chargesAtLeast: leads.filter(v => v >= seconds).length })) };
}
const warnings = {
  name: "stripe_dispute_prior_warnings", kind: "direct",
  description: "Which disputes have an earlier Radar warning on the same charge? See review windows per distinct charge. Association cannot establish prevention.",
  config: obj({ ...money, since: time, minimumReviewSeconds: time.optional() }),
  answer: obj({ ...money, since: time, excludedCurrency: count, withPrior: count, observedShare: ratio,
    minimumReviewSeconds: time.optional(), withSufficientLead: count.nullable(), sufficientShare: ratio,
    firstDisputeWindows: obj({ charges: count, withoutPrior: count,
      frontier: rows({ seconds: time, chargesAtLeast: count }, 15) }).optional(),
    disputes: rows({ dispute: alias, opened: time, firstPrior: time.nullable(), leadSeconds: count.nullable(),
      before: count, simultaneous: count, after: count }, 15) }),
  async collect(o, io) {
    const batch = await disputes(o, io, io.now, { charge: native("ch") }, 15);
    const byCharge = new Map(), firstByCharge = new Map(), outcomes = [];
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
      const outcome = { dispute: token(d.id), opened: d.created, firstPrior,
        leadSeconds: firstPrior === null ? null : d.created - firstPrior, before: prior.length,
        simultaneous: times.filter(t => t === d.created).length, after: times.filter(t => t > d.created).length };
      outcomes.push(outcome);
      if (!firstByCharge.has(d.charge) || d.created < firstByCharge.get(d.charge).opened)
        firstByCharge.set(d.charge, outcome);
    }
    const withPrior = outcomes.filter(d => d.before).length;
    const withSufficientLead = o.minimumReviewSeconds === undefined ? null
      : outcomes.filter(d => d.leadSeconds !== null && d.leadSeconds >= o.minimumReviewSeconds).length;
    return { ...o, excludedCurrency: batch.length - outcomes.length, withPrior, withSufficientLead,
      sufficientShare: withSufficientLead === null ? null : rate(withSufficientLead, outcomes.length),
      firstDisputeWindows: reviewWindows(firstByCharge),
      observedShare: rate(withPrior, outcomes.length), disputes: outcomes };
  },
};

const stage = z.enum(["required", "opened", "returned", "succeeded", "failed"]);
const intentStatus = z.enum(["requires_payment_method", "requires_confirmation", "requires_action", "processing",
  "requires_capture", "canceled", "succeeded"]);
const actionLog = { returnsComplete: flag, events: rows({ attempt: native("ch"), at: time, stage }) };
const actionScope = { ...money, attempt: native("ch") };
const elapsed = obj({ minSeconds: time, maxSeconds: time }).nullable();
// Repeated observations of one stage are not separate charge attempts. Use
// their extrema to bound gaps instead of selecting an arbitrary pairing.
function handoffReview(events, chronologyConflict, statusComparison, latest, intent, returnsComplete, now) {
  const times = (...stages) => unique(events.filter(e => stages.includes(e.stage)).map(e => e.at));
  const required = times("required"), opened = times("opened"), returned = times("returned");
  const outcome = times("succeeded", "failed");
  const gap = (left, right) => chronologyConflict || !left.length || !right.length ? null : {
    minSeconds: Math.min(...right) - Math.max(...left), maxSeconds: Math.max(...right) - Math.min(...left) };
  const review = chronologyConflict || statusComparison?.conflict ? "reconcile_conflict"
    : outcome.length ? "outcome_recorded"
    : !latest ? "check_selected_attempt"
    : intent.status !== "requires_action" ? "check_intent_status"
    : !intent.next_action ? "check_missing_action"
    : returned.length ? "check_after_return"
    : !opened.length ? "check_action_launch"
    : returnsComplete ? "check_unrecorded_return" : "check_return_coverage";
  return { review, secondsSinceLastMilestone: events.length ? now - events.at(-1).at : null,
    requirementToOpen: gap(required, opened), openToReturn: gap(opened, returned),
    returnToOutcome: gap(returned, outcome) };
}
const action = {
  name: "stripe_payment_action_progress", kind: "hybrid", evidenceFields: ["events", "returnsComplete"],
  description: "Where did this charge attempt stop? Bound milestone gaps and locate the next check. Compare intent status only for the latest charge.",
  kinds: ["hybrid", "direct"], kindFor: o => o.events ? "hybrid" : "direct",
  config: z.union([obj({ ...actionScope, stripeEvents }), obj({ ...actionScope, ...actionLog, stripeEvents: stripeEvents.optional() })]),
  answer: obj({ ...money, latestAttempt: flag, currentStatus: intentStatus.nullable(),
    handoff: obj({ review: z.enum(["reconcile_conflict", "outcome_recorded", "check_selected_attempt",
      "check_intent_status", "check_missing_action", "check_after_return", "check_action_launch",
      "check_unrecorded_return", "check_return_coverage"]), secondsSinceLastMilestone: time.nullable(),
      requirementToOpen: elapsed, openToReturn: elapsed, returnToOutcome: elapsed }).optional(),
    milestones: rows({ source: z.enum(["application", "stripe"]), at: time, stage, statusConflict: flag.nullable() }),
    statusComparison: obj({ collectionStartedAt: time, conflict: flag, possibleReadSkew: z.literal(true) }).nullable(),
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
    if (o.stripeEvents) {
      const changes = await snapshots(io, o, charge.created, io.now,
        ["payment_intent.requires_action", "payment_intent.succeeded", "payment_intent.payment_failed"],
        z.object({ object: z.literal("payment_intent"), id: native("pi"), currency,
          latest_charge: native("ch").nullable() }), 64);
      const events = [...(o.events ?? [])];
      for (const { type, created, data: { object: pi } } of changes) {
        if (pi.latest_charge !== o.attempt) continue;
        check(pi.id === intent.id && pi.currency === o.currency);
        events.push({ source: "stripe", attempt: o.attempt, at: created, stage: type === "payment_intent.requires_action"
          ? "required" : type === "payment_intent.succeeded" ? "succeeded" : "failed" });
      }
      check(events.length <= 64);
      o = { ...o, events };
    }
    const events = o.events.filter(e => e.attempt === o.attempt).sort((a,b) => a.at - b.at);
    check(charge.created <= io.now && o.events.every(e => e.at <= io.now) && events.every(e => e.at >= charge.created));
    const lastAt = events.at(-1)?.at ?? null, first = s => events.find(e => e.stage === s)?.at ?? null;
    const openedAt = first("opened"), returnedAt = first("returned");
    const rank = { required: 0, opened: 1, returned: 2, succeeded: 3, failed: 3 };
    const milestones = events.map(({ source = "application", at, stage }) => {
      let statusConflict = null;
      if (latestAttempt && stage === "succeeded") statusConflict = intent.status !== "succeeded";
      if (latestAttempt && stage === "failed") statusConflict = !["requires_payment_method", "canceled"].includes(intent.status);
      return { source, at, stage, statusConflict };
    });
    const statusComparison = milestones.some(m => m.statusConflict !== null)
      ? { collectionStartedAt: io.now, possibleReadSkew: true, conflict: milestones.some(m => m.statusConflict) } : null;
    const chronologyConflict = (first("failed") !== null && first("succeeded") !== null)
      || events.some(e => events.some(f => f.at > e.at && rank[f.stage] < rank[e.stage]));
    return { ...scope(o), latestAttempt, milestones, statusComparison, currentStatus: latestAttempt ? intent.status : null,
      currentActionPresent: latestAttempt ? !!intent.next_action : null,
      excludedAttempts: o.events.length - events.length, lastAt,
      lastStages: unique(events.filter(e => e.at === lastAt).map(e => e.stage)), openedAt, returnedAt,
      returnEvidence: returnedAt !== null ? "observed" : o.returnsComplete ? "not_recorded" : "unknown",
      chronologyConflict, handoff: handoffReview(events, chronologyConflict, statusComparison,
        latestAttempt, intent, o.returnsComplete, io.now) };
  },
};

const roster = rows({ reader: native("tmr"), store: native("tml") }, 40).min(1);
// Each wrong registration can conceal one missing identity at that store.
// Aggregate deficits before offsetting stores against one another.
function storeBalance(readers, partial) {
  if (partial || readers.some(r => r.result === "duplicate_roster")) return null;
  const stores = unique(readers.flatMap(r => [...r.expectedStores, ...(r.observedStore ? [r.observedStore] : [])]));
  const short = [], surplus = [], balancedButWrong = [];
  let shortfall = 0, excess = 0, maskedMismatches = 0;
  for (const store of stores) {
    const expected = readers.filter(r => r.expectedStores[0] === store);
    const observed = readers.filter(r => r.observedStore === store);
    const matched = expected.filter(r => r.result === "matched").length;
    const masked = Math.min(expected.length, observed.length) - matched;
    maskedMismatches += masked;
    const delta = observed.length - expected.length;
    if (delta < 0) { short.push(store); shortfall -= delta; }
    else if (delta > 0) { surplus.push(store); excess += delta; }
    else if (masked) balancedButWrong.push(store);
  }
  return { short, surplus, balancedButWrong, shortfall, excess, maskedMismatches };
}
const fleet = {
  name: "stripe_reader_assignments", kind: "hybrid", evidenceFields: ["expected", "expectedAt"],
  description: "Which stores are short or have wrong reader identities hidden by matching registration counts? A partial scan cannot establish missing readers.",
  kinds: ["hybrid", "direct"], kindFor: o => o.comparePrevious && !o.expected ? "direct" : "hybrid",
  historyKey: o => o.comparePrevious ? (o.expected ? o : { live: o.live, basis: "previous-registration" }) : null,
  config: z.union([obj({ live: flag, expectedAt: time, expected: roster, comparePrevious: z.literal(true).optional() }),
    obj({ live: flag, comparePrevious: z.literal(true) })]),
  answer: obj({ live: flag, expectedAt: time, observedAt: time, partial: flag, missing: count.nullable(),
    storeBalance: obj({ short: z.array(alias).max(40), surplus: z.array(alias).max(40),
      balancedButWrong: z.array(alias).max(40), shortfall: count, excess: count, maskedMismatches: count }).nullable().optional(),
    previousAt: time.nullable().optional(), recentChanges: count.nullable().optional(),
    persistentMoves: count.optional(), confirmedDeviations: count.optional(),
    readers: rows({ reader: alias, previousStore: alias.nullable().optional(), persistentMove: flag.optional(), expectedStores: z.array(alias).max(40), observedStore: alias.nullable(),
      result: z.enum(["duplicate_roster", "unexpected", "unconfirmed", "missing", "unassigned", "moved", "matched"]) }, 80) }),
  async collect(o, io) {
    const pinned = o.comparePrevious && !!o.expected;
    if (o.comparePrevious) check(io.history);
    if (o.expected) check(o.expectedAt <= io.now);
    if (pinned) distinct(o.expected.map(r => r.reader));
    let previous;
    const { out, partial } = await list(io, o, "/v1/terminal/readers", {}, {
      object: z.literal("terminal.reader"), id: native("tmr"), location: native("tml").nullable(),
    }, 40, true);
    if (o.comparePrevious) {
      const prior = io.history.previous;
      // Never promote a prefix or unassigned roster to the reference.
      if (!partial && out.length && out.every(r => r.location)) {
        io.history.save(roster.parse(out.map(r => ({ reader: r.id, store: r.location }))));
        if (!prior && !pinned) return io.history.bootstrap();
      }
      if (prior) {
        check(prior.at < io.now);
        previous = roster.parse(prior.value);
        distinct(previous.map(r => r.reader));
      }
      if (!pinned) {
        check(prior);
        o = { ...o, expectedAt: prior.at, expected: previous };
      }
    }
    const readers = unique([...o.expected.map(e => e.reader), ...out.map(r => r.id)]).map(id => {
      const expected = o.expected.filter(e => e.reader === id), observed = out.find(r => r.id === id);
      const priorStore = pinned && previous?.find(r => r.reader === id)?.store;
      const persistentMove = !!priorStore && !!expected.length && priorStore !== expected[0].store
        && observed?.location === priorStore;
      return { reader: token(id),
        ...(pinned && { previousStore: priorStore ? token(priorStore) : null, persistentMove }),
        expectedStores: expected.map(e => token(e.store)).sort(),
        observedStore: observed?.location ? token(observed.location) : null,
        result: expected.length > 1 ? "duplicate_roster" : !expected.length ? "unexpected"
          : !observed ? (partial ? "unconfirmed" : "missing") : !observed.location ? "unassigned"
          : observed.location === expected[0].store ? "matched" : "moved" };
    });
    const recentChanges = !previous || partial ? null
      : out.filter(r => !previous.some(p => p.reader === r.id && p.store === r.location)).length
        + previous.filter(p => !out.some(r => r.id === p.reader)).length;
    return { live: o.live, expectedAt: o.expectedAt, observedAt: io.now, partial, readers,
      ...(pinned && { previousAt: io.history.previous?.at ?? null, recentChanges,
        persistentMoves: readers.filter(r => r.persistentMove).length,
        confirmedDeviations: readers.filter(r => !["matched", "unconfirmed"].includes(r.result)).length }),
      storeBalance: storeBalance(readers, partial),
      missing: partial ? null : readers.filter(r => r.result === "missing").length };
  },
};

const checkpoint = { at: time, balanceMinor: signed };
const statement = { ...money, opening: obj(checkpoint), checkpoints: rows(checkpoint).min(1) };
async function statementFromStripe(o, io) {
  const balances = z.array(z.object({ amount: signed, currency })).max(256);
  const current = z.object({ object: z.literal("balance"), livemode: z.literal(o.live),
    available: balances, pending: balances }).parse((await io.get("/v1/balance")).body);
  if (o.trackBalances) {
    check(io.history);
    const component = list => {
      const found = list.filter(r => r.currency === o.currency);
      check(found.length === 1);
      return found[0].amount;
    };
    const prior = io.history.previous;
    const points = prior ? rows(checkpoint).min(1).parse(prior.value) : [];
    check(!prior || (points.at(-1).at === prior.at && prior.at < io.now));
    points.push(obj(checkpoint).parse({ at: io.now, balanceMinor: component(current.available) + component(current.pending) }));
    io.history.save(points.slice(-o.trackBalances));
    if (!prior) return io.history.bootstrap();
    o = { ...o, opening: points[0], checkpoints: points.slice(1) };
  }
  const end = Math.max(...o.checkpoints.map(p => p.at));
  check(end <= io.now && o.opening.at < end);
  const { out } = await list(io, o, "/v1/balance_transactions",
    { currency: o.currency, ...period(o.opening.at + 1, end + 1) }, {
      object: z.literal("balance_transaction"), id: native("txn"), created: time, currency: z.literal(o.currency),
      balance_type: z.enum(["payments", "issuing", "refund_and_dispute_prefunding", "risk_reserved"]), net: signed,
    }, 500);
  check(out.every(t => t.created > o.opening.at && t.created <= end));
  return { ...o, entries: out.filter(t => t.balance_type === "payments")
    .map(t => ({ entry: token(t.id), at: t.created, netMinor: t.net })) };
}
// Track the residual against the original opening rather than resetting to
// each observed checkpoint. An offset can persist through locally clean rows.
function balanceExcursions(intervals) {
  let cumulative = 0, current;
  const episodes = [];
  for (const { at, differenceMinor } of intervals) {
    cumulative += differenceMinor;
    if (!current && cumulative) {
      current = { firstAt: at, peakAt: at, peakMinor: cumulative, reconciledAt: null };
      episodes.push(current);
    }
    if (current && Math.abs(cumulative) > Math.abs(current.peakMinor)) {
      current.peakMinor = cumulative;
      current.peakAt = at;
    }
    if (current && !cumulative) {
      current.reconciledAt = at;
      current = undefined;
    }
  }
  return episodes;
}
const balance = {
  name: "stripe_balance_first_difference", kind: "local", evidenceFields: ["opening", "checkpoints", "entries"],
  description: "Does the statement reconcile, and when did it first diverge? Trace peak discrepancies and returns to balance relative to the opening.",
  kinds: ["local", "hybrid", "direct"],
  kindFor: o => o.trackBalances ? "direct" : o.balanceTransactions ? "hybrid" : "local",
  historyKey: o => o.trackBalances ? { ...scope(o), trackBalances: o.trackBalances, basis: "payments" } : null,
  config: z.union([obj({ ...statement, entries: rows({ entry: alias, at: time, netMinor: signed }, 500) }),
    obj({ ...statement, balanceTransactions: z.literal(true) }),
    obj({ ...money, trackBalances: z.int().min(1).max(64) })]),
  answer: obj({ ...money, opening: obj(checkpoint), firstDifferenceAt: time.nullable(), overallDifferenceMinor: z.int(),
    boundaryHypotheses: rows({ at: time, nextAt: time, entry: alias, netMinor: signed }, 24),
    additionalHypotheses: count,
    excursions: rows({ firstAt: time, peakAt: time, peakMinor: z.int(), reconciledAt: time.nullable() }, 32).optional(),
    intervals: rows({ ...checkpoint, entries: count, netMinor: z.int(), differenceMinor: z.int() }) }),
  async collect(o, io) {
    if (o.trackBalances || o.balanceTransactions) o = await statementFromStripe(o, io);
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
    const candidates = intervals.slice(0, -1).flatMap(({ at, differenceMinor }, i) => {
      const next = intervals[i + 1];
      if (!differenceMinor || next.differenceMinor !== -differenceMinor) return [];
      return o.entries.filter(e => e.at === at && e.netMinor === -differenceMinor)
        .map(({ entry, netMinor }) => ({ at, nextAt: next.at, entry, netMinor }));
    });
    return { ...scope(o), opening: o.opening,
      boundaryHypotheses: candidates.slice(0, 24), additionalHypotheses: Math.max(candidates.length - 24, 0),
      firstDifferenceAt: intervals.find(p => p.differenceMinor)?.at ?? null,
      overallDifferenceMinor: sum(intervals, p => p.differenceMinor), excursions: balanceExcursions(intervals), intervals };
  },
};

const lineType = z.enum(["regular", "adjustment", "unknown"]);
const quantity = z.int().min(1).max(1000);
const lineRows = rows({ item: alias, line: alias, at: time, type: lineType, price: alias.nullable(), subtotalMinor: signed }, 96);
const scanState = obj({ through: time, cursor: native("in"), seen: z.array(alias).min(1).max(768),
  remaining: z.int().min(0).max(96), lines: lineRows });
async function billedLines(o, io) {
  check(o.changeAt <= io.now);
  distinct(o.expectedItems.map(i => i.item));
  // An older draft can finalize after the change. Do not filter on created.
  if (o.resumeInvoices) check(io.history);
  const prior = o.resumeInvoices && io.history.previous;
  const pageState = prior ? z.union([scanState, obj({ complete: z.literal(true) })]).parse(prior.value) : null;
  const scan = pageState?.complete ? null : pageState;
  const through = scan?.through ?? io.now;
  check(!prior || (prior.at < io.now && (!scan || (through >= o.changeAt && through <= prior.at
    && scan.seen.at(-1) === token(scan.cursor) && scan.lines.length <= 96 - scan.remaining))));
  const { out, partial } = await list(io, o, "/v1/invoices", { subscription: o.subscription,
    ...(scan && { starting_after: scan.cursor }) }, {
    object: z.literal("invoice"), id: native("in"), currency: z.literal(o.currency),
    parent: z.object({ type: z.literal("subscription_details"),
      subscription_details: z.object({ subscription: z.literal(o.subscription) }) }),
    status: z.enum(["draft", "open", "paid", "void", "uncollectible"]),
    status_transitions: z.object({ finalized_at: time.nullable() }),
  }, 24, !!o.resumeInvoices);
  check(!scan || out.length);
  const seen = [...(scan?.seen ?? []), ...out.map(i => token(i.id))];
  distinct(seen);
  check(seen.length <= 768 && (!partial || seen.length < 768));
  const lines = scan?.lines ?? [];
  let remaining = scan?.remaining ?? 96;
  for (const invoice of out) {
    if (["draft", "void"].includes(invoice.status)) continue;
    const at = invoice.status_transitions.finalized_at;
    check(at !== null && at <= io.now);
    if (at < o.changeAt || at > through) continue;
    check(remaining > 0);
    const page = await list(io, o, "/v1/invoices/" + invoice.id + "/lines", {}, {
      object: z.literal("line_item"), id: native("il"), invoice: z.literal(invoice.id),
      currency: z.literal(o.currency), subtotal: signed,
      parent: z.union([z.object({ type: z.literal("invoice_item_details") }),
        z.object({ type: z.literal("subscription_item_details"), subscription_item_details: z.object({
          subscription: z.literal(o.subscription), subscription_item: native("si"), proration: flag }) })]),
      pricing: z.object({ type: z.literal("price_details"),
        price_details: z.object({ price: native("price") }) }).nullable(),
    }, remaining);
    remaining -= page.out.length;
    for (const line of page.out) {
      const detail = line.parent.subscription_item_details;
      if (!detail || !o.expectedItems.some(i => i.item === detail.subscription_item)) continue;
      lines.push({ item: token(detail.subscription_item), line: token(line.id), at,
        type: detail.proration ? "adjustment" : "regular", subtotalMinor: line.subtotal,
        price: line.pricing ? token(line.pricing.price_details.price) : null });
    }
  }
  distinct(lines.map(l => l.line));
  if (o.resumeInvoices) {
    io.history.save(partial ? scanState.parse({ through, cursor: out.at(-1).id, seen, lines, remaining })
      : { complete: true });
  }
  return { ...o, price: token(o.targetPrice), lines,
    ...(o.resumeInvoices && { scan: { through, invoices: seen.length, complete: !partial } }),
    items: o.expectedItems.map(i => ({ item: token(i.item), quantity: i.quantity })) };
}
// Aggregate first regular lines independently. A tied first timestamp
// can still bound the subtotal even if no one line can be selected.
// Up to 32 x 1000 x 10^12 minor units can exceed JS safe integer range.
function migrationExposure(items, lines) {
  let bounded = 0, overMin = 0n, overMax = 0n, underMin = 0n, underMax = 0n;
  const byId = new Map(lines.map(l => [l.line, l]));
  for (const item of items) {
    const choices = item.candidates.map(id => byId.get(id));
    if (!choices.some(l => l.type === "regular")) continue;
    bounded++;
    const deltas = choices.map(l => l.subtotalMinor - item.expectedMinor);
    const low = Math.min(...deltas), high = Math.max(...deltas);
    overMin += BigInt(Math.max(low, 0));
    overMax += BigInt(Math.max(high, 0));
    underMin += BigInt(Math.max(-high, 0));
    underMax += BigInt(Math.max(-low, 0));
  }
  return { bounded, unbounded: items.length - bounded,
    overMinor: bounded ? { min: String(overMin), max: String(overMax) } : null,
    underMinor: bounded ? { min: String(underMin), max: String(underMax) } : null };
}
const totalRange = obj({ min: z.string().regex(/^[0-9]{1,17}$/), max: z.string().regex(/^[0-9]{1,17}$/) }).nullable();
const migration = {
  name: "stripe_first_regular_price", kind: "local", evidenceFields: ["items", "lines"],
  description: "Did each selected item use the target price and expected subtotal on its first regular line? Bound excess and shortfall separately even when candidate lines tie.",
  kinds: ["local", "hybrid"], kindFor: o => o.subscription ? "hybrid" : "local",
  historyKey: o => o.resumeInvoices ? o : null,
  config: z.union([obj({ ...money, changeAt: time, price: alias, unitMinor: amount,
    items: rows({ item: alias, quantity }, 32).min(1),
    lines: lineRows }),
    obj({ ...money, changeAt: time, subscription: native("sub"), targetPrice: native("price"), unitMinor: amount,
      resumeInvoices: z.literal(true).optional(), expectedItems: rows({ item: native("si"), quantity }, 32).min(1) })]),
  answer: obj({ ...money, changeAt: time, price: alias,
    scan: obj({ through: time, invoices: count, complete: flag }).optional(),
    subtotalExposure: obj({ bounded: count, unbounded: count, overMinor: totalRange, underMinor: totalRange }).optional(),
    items: rows({ item: alias, at: time.nullable(), candidates: z.array(alias).max(96), expectedMinor: count,
      observedPrice: alias.nullable(), differenceMinor: z.int().nullable(),
      result: z.enum(["missing", "ambiguous", "unknown_price", "wrong_price", "wrong_subtotal", "matched"]) }, 32),
    excluded: rows({ line: alias, reason: z.enum(["before_change", "adjustment", "later"]) }, 96) }),
  async collect(o, io) {
    if (o.subscription) o = await billedLines(o, io);
    const header = { ...scope(o), changeAt: o.changeAt, price: o.price, ...(o.scan && { scan: o.scan }) };
    if (o.scan && !o.scan.complete) return { ...header, items: [], excluded: [] };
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
    return { ...header, items, excluded, subtotalExposure: migrationExposure(items, o.lines) };
  },
};

const transient = ["timeout", "rate_limited", "upstream_failed"];
const lookup = { requested: alias, returned: alias.nullable() };
async function issuingLinks(o, io) {
  check(o.since <= io.now);
  const { out } = await list(io, o, "/v1/issuing/disputes", period(o.since, io.now + 1), {
    id: native("idp"), object: z.literal("issuing.dispute"), transaction: native("ipi"), created: time,
  }, 15);
  check(out.every(d => d.created >= o.since && d.created <= io.now));
  const disputes = out.map(d => ({ dispute: token(d.id), transaction: token(d.transaction) }));
  const transactions = [], authorizations = [], linked = new Set();
  const failures = new Map();
  async function read(kind, id, fields) {
    try {
      const { body } = await io.get("/v1/issuing/" + kind + "s/" + id);
      return z.object({ ...fields, object: z.literal("issuing." + kind), livemode: z.literal(o.live) }).parse(body);
    } catch (error) {
      if (error instanceof CollectionFailure && error.code === "not_found") return null;
      if (error instanceof CollectionFailure && transient.includes(error.code)) {
        failures.set(token(id), error.code);
        return null;
      }
      throw error;
    }
  }
  for (const id of unique(out.map(d => d.transaction))) {
    const tx = await read("transaction", id, { id: native("ipi"), authorization: native("iauth").nullable() });
    const auth = tx?.id === id && tx.authorization;
    if (auth) linked.add(auth);
    transactions.push({ requested: token(id), returned: tx && token(tx.id), authorization: auth ? token(auth) : null });
  }
  for (const id of linked) {
    const auth = await read("authorization", id, { id: native("iauth") });
    authorizations.push({ requested: token(id), returned: auth && token(auth.id) });
  }
  return { ...o, disputes, transactions, authorizations, failures };
}
const disputeCount = count.max(48);
const lookupImpact = obj({
  blockedDisputes: disputeCount, needTransactionEvidence: disputeCount,
  missingAuthorizationLink: disputeCount, oneAuthorizationAway: disputeCount,
  minimumAuthorizationLookupsForMajority: disputeCount.nullable(),
  priorities: rows({ kind: z.enum(["transaction", "authorization"]), reference: alias,
    disputes: disputeCount, transactions: disputeCount,
    nextCheck: z.enum(["collect_lookup", "check_identity", "inspect_transaction_link", "confirm_result", "retry_read"]),
  }, 8), omitted: disputeCount,
});
function reviewLookups(pending, disputes) {
  const transactionFor = new Map(disputes.map(d => [d.dispute, d.transaction]));
  const ranked = pending.map(p => ({
    kind: p.kind, reference: p.reference, disputes: p.disputes.length,
    transactions: new Set(p.disputes.map(d => transactionFor.get(d))).size,
    nextCheck: transient.includes(p.reason) ? "retry_read" : p.reason === "not_checked" ? "collect_lookup"
      : p.reason === "wrong_reference" ? "check_identity" : p.reason === "no_authorization_reference"
        ? "inspect_transaction_link" : "confirm_result",
  })).sort((a, b) => b.disputes - a.disputes || b.transactions - a.transactions ||
    (a.kind !== b.kind ? (a.kind === "authorization" ? -1 : 1) : a.reference < b.reference ? -1 : 1));
  // First blockers are disjoint. Only an exact authorization lookup could
  // finish the chain by itself, so never count a transaction as a closure.
  const blockedDisputes = sum(ranked, r => r.disputes);
  let oneAuthorizationAway = 0, lookups = 0, minimumAuthorizationLookupsForMajority = null;
  for (const r of ranked) {
    if (r.kind !== "authorization") continue;
    oneAuthorizationAway += r.disputes;
    lookups++;
    if (2 * oneAuthorizationAway > blockedDisputes) minimumAuthorizationLookupsForMajority ??= lookups;
  }
  return { blockedDisputes, oneAuthorizationAway, minimumAuthorizationLookupsForMajority,
    needTransactionEvidence: blockedDisputes - oneAuthorizationAway,
    missingAuthorizationLink: sum(ranked, r => r.nextCheck === "inspect_transaction_link" ? r.disputes : 0),
    priorities: ranked.slice(0, 8), omitted: Math.max(0, ranked.length - 8) };
}
const chain = {
  name: "stripe_issuing_blocked_references", kind: "local", evidenceFields: ["disputes", "transactions", "authorizations"],
  description: "Which Issuing disputes trace to an authorization? Group the first blocked lookups by requested reference.",
  kinds: ["local", "direct"], kindFor: o => o.since !== undefined ? "direct" : "local",
  config: z.union([obj({ live: flag, disputes: rows({ dispute: alias, transaction: alias }, 48),
    transactions: rows({ ...lookup, authorization: alias.nullable() }), authorizations: rows(lookup) }),
    obj({ live: flag, since: time })]),
  answer: obj({ live: flag, lookupImpact: lookupImpact.optional(), verified: rows({ dispute: alias, transaction: alias, authorization: alias }),
    pending: rows({ kind: z.enum(["transaction", "authorization"]), reference: alias, returned: alias.nullable(),
      reason: z.enum([...transient, "not_checked", "inconclusive", "wrong_reference", "no_authorization_reference"]),
      disputes: z.array(alias).max(48) }), unusedTransactions: count, unusedAuthorizations: count }),
  async collect(o, io) {
    if (o.since !== undefined) o = await issuingLinks(o, io);
    distinct(o.disputes.map(d => d.dispute));
    for (const records of [o.transactions, o.authorizations]) distinct(records.map(r => r.requested));
    const verified = [], blocked = new Map(), visited = new Set();
    for (const { dispute, transaction } of o.disputes) {
      function follow(kind, reference, records) {
        const key = kind + ":" + reference;
        const r = records.find(row => row.requested === reference);
        if (r) visited.add(key);
        const reason = !r ? "not_checked" : !r.returned ? (o.failures?.get(reference) ?? "inconclusive") : r.returned !== reference ? "wrong_reference"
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
    const pending = [...blocked.values()];
    return { live: o.live, verified, pending, lookupImpact: reviewLookups(pending, o.disputes),
      unusedTransactions: o.transactions.filter(t => !visited.has("transaction:" + t.requested)).length,
      unusedAuthorizations: o.authorizations.filter(a => !visited.has("authorization:" + a.requested)).length };
  },
};

const deliveryCount = count.max(1000);
const deadlineCohort = obj({
  onTime: deliveryCount, missed: deliveryCount, missedShare: ratio,
  noAttemptByDeadline: deliveryCount, attemptedWithoutSuccessByDeadline: deliveryCount,
});
const deadlineTrend = obj({
  result: z.enum(["higher_miss_rate", "lower_miss_rate", "equal", "partial", "empty_cohort"]),
  baseline: deadlineCohort.nullable(), recent: deadlineCohort.nullable(),
  excessMissesAtRecentVolume: z.number().min(-1000).max(1000).nullable(),
  delayShareMasksIncrease: flag.nullable(),
});
function compareDeadlines(complete, baseline, recent, before, after) {
  const out = { result: complete ? "empty_cohort" : "partial", baseline: before, recent: after,
    excessMissesAtRecentVolume: null, delayShareMasksIncrease: null };
  if (!complete || !baseline.deliveries || !recent.deliveries) return out;
  const delta = after.missed * baseline.deliveries - before.missed * recent.deliveries;
  out.result = delta > 0 ? "higher_miss_rate" : delta < 0 ? "lower_miss_rate" : "equal";
  out.excessMissesAtRecentVolume = delta / baseline.deliveries;
  if (baseline.completed && recent.completed) {
    out.delayShareMasksIncrease = delta > 0 &&
      recent.delayed * baseline.completed <= baseline.delayed * recent.completed;
  }
  return out;
}
const deliverySummary = obj({ deliveries: count, attempts: count, completed: count, delayed: count, delayedShare: ratio,
  pending: count.nullable(), unresolved: count,
  initialDelays: count.nullable(), retryDelays: count.nullable(), unattributedDelays: count,
  firstAttempts: rows({ delivery: alias, firstAt: time, firstDelaySeconds: time,
    firstHttpClasses: z.array(z.enum(["1xx", "2xx", "3xx", "4xx", "5xx"])).max(5),
    firstSuccessAt: time.nullable(), recoverySeconds: time.nullable() }, 24),
  additionalFirstAttempts: count });
const deliveryScope = { live: flag, destination: alias, duration: windows.duration, followUp: time,
  delayThreshold: time, completeThrough: time, complete: flag };
// Only the receiver can bind attempts to one destination. A Stripe Event
// supplies the creation timestamp, never the destination's delivery outcome.
const attemptSource = obj({ ...deliveryScope, endpointId: native("we"), attemptLog: obj({
  endpointId: native("we"), livemode: flag, rows: rows({
    event: native("evt"), attempt: count.positive(), at: time, status: z.int().min(100).max(599),
  }, 1000),
}) }).refine(o => {
  const { rows } = o.attemptLog;
  return o.endpointId === o.attemptLog.endpointId && o.live === o.attemptLog.livemode &&
    o.followUp > o.delayThreshold && o.completeThrough >= 2 * o.duration + o.followUp &&
    rows.every(r => r.at <= o.completeThrough) && unique(rows.map(r => r.event)).length <= 31 &&
    unique(rows.map(r => r.event + ":" + r.attempt)).length === rows.length;
});
async function receiverLog(o, io) {
  const from = o.completeThrough - o.followUp - 2 * o.duration;
  const oldest = io.now - 30 * 86400;
  check(o.completeThrough <= io.now && from > oldest);
  async function detail(path, id, object, fields = {}) {
    const { body, headers } = await io.get(path + id);
    check(!headers?.get?.("link") && !headers?.link);
    return z.object({ id: z.literal(id), object: z.literal(object), created: time,
      livemode: z.literal(o.live), has_more: z.never().optional(), ...fields }).parse(body);
  }
  const endpoint = await detail("/v1/webhook_endpoints/", o.endpointId, "webhook_endpoint");
  check(endpoint.created <= from);
  const created = new Map();
  for (const id of unique(o.attemptLog.rows.map(r => r.event))) {
    const event = await detail("/v1/events/", id, "event", {
      account: native("acct").nullish(), context: z.null().optional(),
    });
    check((!event.account || event.account === io.connectedAccount) &&
      event.created > oldest && event.created >= endpoint.created && event.created <= o.completeThrough);
    created.set(id, event.created);
  }
  return o.attemptLog.rows.map(({ event, at, status }) => ({
    destination: o.destination, event, created: created.get(event), at, status, livemode: o.live,
  }));
}
const lag = {
  name: "stripe_destination_delivery_trend", kind: "local",
  kinds: ["local", "hybrid"], kindFor: o => o.endpointId ? "hybrid" : "local",
  evidenceFields: ["attempts", "completeThrough", "complete", "httpLog", "attemptLog"],
  description: "How did webhook delay and open deliveries change at equal follow-up? Delayed share is conditional on observed completion.",
  config: z.union([obj({ ...deliveryScope, baselineStart: time, attempts: rows({
    destination: alias, delivery: alias, started: time, at: time, success: flag }, 1000) }),
    obj({ ...deliveryScope, httpLog: rows({ destination: alias, event: native("evt"), created: time,
      at: time, status: z.int().min(100).max(599), livemode: flag }, 1000) }), attemptSource]),
  answer: obj({ live: flag, destination: alias, ...windows, followUp: time, delayThreshold: time, complete: flag,
    baseline: deliverySummary, recent: deliverySummary, deadlineTrend: deadlineTrend.optional(), excludedOtherDestination: count, excludedOutside: count,
    excludedAfterFollowUp: count }),
  async collect(o, io) {
    if (o.endpointId) o = { ...o, httpLog: await receiverLog(o, io) };
    if (o.httpLog) {
      check(o.httpLog.every(r => r.livemode === o.live));
      o = { ...o, baselineStart: time.parse(o.completeThrough - o.followUp - 2 * o.duration),
        attempts: o.httpLog.map(r => ({ destination: r.destination, delivery: r.event, started: r.created,
          at: r.at, httpClass: Math.floor(r.status / 100) + "xx", success: r.status >= 200 && r.status < 300 })) };
    }
    const { live, destination, baselineStart, duration, followUp, delayThreshold, complete } = o;
    const end = baselineStart + 2 * duration;
    check(followUp > delayThreshold && end + followUp <= o.completeThrough && o.completeThrough <= io.now);
    const groups = new Map();
    let excludedOtherDestination = 0, excludedOutside = 0, excludedAfterFollowUp = 0;
    for (const a of o.attempts) {
      check(a.started <= a.at && a.at <= o.completeThrough);
      if (a.destination !== destination) { excludedOtherDestination++; continue; }
      if (!groups.has(a.delivery)) groups.set(a.delivery, {
        delivery: o.httpLog ? token(a.delivery) : a.delivery, started: a.started, attempts: 0, elapsed: null,
        firstAt: null, firstClasses: [], firstFailureAt: null,
      });
      const d = groups.get(a.delivery);
      check(d.started === a.started);
      if (a.started < baselineStart || a.started >= end) { excludedOutside++; continue; }
      const lag = a.at - d.started;
      if (lag > followUp) { excludedAfterFollowUp++; continue; }
      d.attempts++;
      if (d.firstAt === null || a.at < d.firstAt) {
        d.firstAt = a.at;
        d.firstClasses = [];
      }
      if (a.at === d.firstAt && a.httpClass) d.firstClasses.push(a.httpClass);
      if (!a.success && (d.firstFailureAt === null || a.at < d.firstFailureAt)) d.firstFailureAt = a.at;
      if (a.success && (d.elapsed === null || lag < d.elapsed)) d.elapsed = lag;
    }
    function report(start) {
      const all = [...groups.values()].filter(d => d.started >= start && d.started < start + duration);
      const completed = all.filter(d => d.elapsed !== null), delayed = completed.filter(d => d.elapsed > delayThreshold).length;
      const unresolved = all.length - completed.length;
      const late = completed.filter(d => d.elapsed > delayThreshold);
      const initialDelays = complete ? late.filter(d => d.firstAt - d.started > delayThreshold).length : null;
      const retryDelays = complete ? late.filter(d => d.firstAt - d.started <= delayThreshold).length : null;
      const observed = all.filter(d => d.firstAt !== null).sort((a,b) =>
        Number(b.elapsed > delayThreshold) - Number(a.elapsed > delayThreshold) || a.firstAt - b.firstAt ||
        (a.delivery < b.delivery ? -1 : a.delivery > b.delivery ? 1 : 0));
      const firstAttempts = observed.slice(0, 24).map(d => {
        const firstSuccessAt = d.elapsed === null ? null : d.started + d.elapsed;
        return { delivery: d.delivery, firstAt: d.firstAt, firstDelaySeconds: d.firstAt - d.started,
          firstHttpClasses: unique(d.firstClasses), firstSuccessAt,
          recoverySeconds: d.firstFailureAt !== null && firstSuccessAt !== null && d.firstFailureAt < firstSuccessAt
            ? firstSuccessAt - d.firstFailureAt : null };
      });
      // The completion-only denominator can make a deteriorating cohort look
      // faster. Include open deliveries and those first attempted after follow-up.
      const missed = delayed + unresolved;
      const noAttemptByDeadline = all.filter(d => d.firstAt === null || d.firstAt - d.started > delayThreshold).length;
      const deadline = complete ? { onTime: all.length - missed, missed, missedShare: rate(missed, all.length),
        noAttemptByDeadline, attemptedWithoutSuccessByDeadline: missed - noAttemptByDeadline } : null;
      const summary = { initialDelays, retryDelays, unattributedDelays: complete ? 0 : delayed,
        firstAttempts, additionalFirstAttempts: observed.length - firstAttempts.length,
        deliveries: all.length, attempts: sum(all, d => d.attempts), completed: completed.length, delayed,
        delayedShare: rate(delayed, completed.length), pending: complete ? unresolved : null, unresolved };
      return { summary, deadline };
    }
    const before = report(baselineStart), after = report(baselineStart + duration);
    const baseline = before.summary, recent = after.summary;
    return { live, destination, baselineStart, duration, followUp, delayThreshold, complete,
      baseline, recent, deadlineTrend: compareDeadlines(complete, baseline, recent, before.deadline, after.deadline),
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
