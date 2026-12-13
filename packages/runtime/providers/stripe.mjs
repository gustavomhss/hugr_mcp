import { createHash } from "node:crypto";
import { z } from "zod";

const alias = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,15}$/);
const time = z.int().min(0).max(4102444799);
const amount = z.int().min(0).max(1e12);
const currency = z.string().regex(/^[a-z]{3}$/);
const native = prefix => z.string().regex(new RegExp("^" + prefix + "_[A-Za-z0-9_]{1,128}$"));
const unique = (rows, key) => new Set(rows.map(r => r[key])).size === rows.length;
const selected = (schema, max) => z.array(schema).min(1).max(max)
  .refine(rows => unique(rows, "id") && unique(rows, "alias"));
const complete = rows => ({ coverage: "complete", rows });
function check(valid) {
  if (!valid) throw Error("stripe_inconsistent_observation");
}
function label(prefix, id) {
  return prefix + createHash("sha256").update(id).digest("hex").slice(0, 15);
}

async function read(io, path, schema) {
  return z.object(schema).parse((await io.get(path)).body);
}

async function list(io, path, query, fields, max) {
  const size = Math.min(50, max);
  const page = z.object({
    object: z.literal("list"), url: z.literal(path), has_more: z.boolean(),
    data: z.array(z.object(fields)).max(size),
  });
  const rows = [];
  for (;;) {
    const cursor = rows.length ? { starting_after: rows.at(-1).id } : {};
    const { body } = await io.get(path, { ...query, limit: String(size), ...cursor });
    const { data, has_more } = page.parse(body);
    check(data.length || (!has_more && !rows.length));
    rows.push(...data);
    check(rows.length <= max && unique(rows, "id"));
    if (!has_more) return rows;
    check(rows.length < max);
  }
}

const refunds = {
  evidenceFields: ["requests", "capturedAt"],
  config: z.strictObject({
    account: alias, charge: alias, id: native("ch"), live: z.boolean(), capturedAt: time,
    requests: z.array(z.strictObject({
      id: alias, at: time, currency, amountMinor: amount.nullable(),
      state: z.enum(["approved", "submitted", "declined", "withdrawn", "unknown"]),
    })).max(16),
  }),
  scope: (o, now) => ({ chargeId: o.charge, asOf: now }),
  async collect(o, io) {
    const charge = await read(io, "/v1/charges/" + o.id, {
      object: z.literal("charge"), id: z.literal(o.id), livemode: z.literal(o.live),
      captured: z.literal(true), amount_captured: amount, created: time, currency,
    });
    check(charge.created <= o.capturedAt && o.capturedAt <= io.now && o.requests.every(r => r.at <= io.now));
    const rows = await list(io, "/v1/refunds", { charge: o.id }, {
      object: z.literal("refund"), id: native("re"), charge: z.literal(o.id),
      currency: z.literal(charge.currency), amount, created: time, status: z.string().min(1),
    }, 32);
    const identity = { chargeId: o.charge, currency: charge.currency };
    return {
      account: o.account, through: io.now,
      charges: complete([{ ...identity, at: o.capturedAt, capturedMinor: charge.amount_captured }]),
      requests: complete(o.requests.map(r => ({ ...r, chargeId: o.charge }))),
      refunds: complete(rows.map(r => {
        check(o.capturedAt <= r.created && r.created <= io.now);
        const state = r.status === "succeeded" ? "confirmed"
          : ["pending", "failed", "canceled"].includes(r.status) ? r.status : "unknown";
        return { ...identity, id: label("r", r.id), at: io.now, amountMinor: r.amount, state };
      })),
    };
  },
};

const intentFields = live => ({
  object: z.literal("payment_intent"), created: time, livemode: z.literal(live),
});

async function orderIntents(o, io) {
  if (o.orders) {
    const intents = [];
    for (const { id, alias } of o.orders) {
      const intent = await read(io, "/v1/payment_intents/" + id, {
        ...intentFields(o.live), id: z.literal(id),
      });
      check(intent.created <= io.now);
      intents.push({ ...intent, alias });
    }
    return intents;
  }
  const { customer, windowStart, windowEnd } = o;
  check(windowEnd <= io.now);
  const intents = await list(io, "/v1/payment_intents", {
    customer, "created[gte]": String(windowStart), "created[lt]": String(windowEnd),
  }, { ...intentFields(o.live), id: native("pi"), customer: z.literal(customer) }, 15);
  check(intents.every(i => i.created >= windowStart && i.created < windowEnd));
  return intents.map(i => ({ ...i, alias: label("o", i.id) }));
}

const payments = {
  config: z.union([
    z.strictObject({
      live: z.boolean(),
      orders: selected(z.strictObject({ id: native("pi"), alias }), 15),
    }),
    z.strictObject({
      live: z.boolean(), customer: native("cus"),
      windowStart: time.describe("Inclusive creation time in Unix seconds for one customer's PaymentIntents"),
      windowEnd: time.describe("Exclusive creation time, no later than collection"),
    }).refine(o => o.windowStart < o.windowEnd),
  ]),
  scope: (o, now) => o.orders ? { cutoff: now }
    : { windowStart: o.windowStart, windowEnd: o.windowEnd, cutoff: now },
  async collect(o, io) {
    const orders = [], events = [];
    const intents = await orderIntents(o, io);
    check(unique(intents, "alias"));
    for (const intent of intents) {
      const { id, alias: order } = intent;
      orders.push({ order, createdAt: intent.created });
      const charges = await list(io, "/v1/charges", { payment_intent: id }, {
        object: z.literal("charge"), id: native("ch"), payment_intent: z.literal(id),
        ...(o.customer ? { customer: z.literal(o.customer) } : {}),
        created: time, status: z.enum(["failed", "pending", "succeeded"]), livemode: z.literal(o.live),
      }, 64);
      for (const c of charges) {
        check(c.created >= intent.created && c.created <= io.now && events.length < 64);
        events.push({ order, attempt: label("a", c.id), event: label("e", c.id), at: c.created, state: c.status });
      }
    }
    check(unique(events, "attempt"));
    return { coveredFrom: o.windowStart ?? 0, coveredThrough: io.now, ordersComplete: true, eventsComplete: true, orders, events };
  },
};

const dueKeys = z.array(z.string().min(1).max(255)).max(5);
const capabilityId = { id: z.string().regex(/^[a-z][a-z0-9_]{0,100}$/), alias };
const previousFields = { previousDue: dueKeys, previousDeadline: time.nullable() };
const accountScope = { account: alias, id: native("acct") };
const capabilitiesScope = { ...accountScope, capabilities: selected(z.strictObject(capabilityId), 6) };
const storedCapabilities = z.array(z.strictObject({
  capability: alias, coverage: z.literal("complete"), deadline: time.nullable(),
  requirements: z.array(z.string().regex(/^q[a-f0-9]{15}$/)).max(5),
})).min(1).max(6);

function requirementRow(capability, due, deadline) {
  return { capability, coverage: "complete", requirements: due.map(d => label("q", d)), deadline };
}

function priorCapabilities(o, io) {
  if (o.automatic) {
    check(io.history);
    const prior = io.history.previous;
    if (prior === null) return null;
    return { at: time.parse(prior.at), rows: storedCapabilities.parse(prior.value) };
  }
  const at = o.previousCapture?.at ?? o.baselineAt;
  const rows = (o.previousCapture?.rows ?? o.capabilities)
    .map(c => requirementRow(c.alias, c.previousDue, c.previousDeadline));
  return { at, rows };
}

const capabilities = {
  evidenceFields: ["previousCapture"],
  config: z.union([
    z.strictObject({
      ...accountScope, baselineAt: time,
      capabilities: selected(z.strictObject({ ...capabilityId, ...previousFields }), 6),
    }),
    z.strictObject({ ...capabilitiesScope, automatic: z.literal(true) }),
    z.strictObject({
      ...capabilitiesScope, previousCapture: z.strictObject({
        at: time, rows: z.array(z.strictObject({ alias, ...previousFields })).min(1).max(6),
      }),
    }),
  ]),
  historyKey: o => !o.automatic ? null : ({
    account: o.account, id: o.id,
    capabilities: o.capabilities.map(({ id, alias }) => ({ id, alias })).sort((a, b) => a.id < b.id ? -1 : 1),
  }),
  scope: o => ({ account: o.account }),
  async collect(o, io) {
    const previous = priorCapabilities(o, io);
    if (previous) {
      check(previous.at < io.now && previous.rows.length === o.capabilities.length &&
        o.capabilities.every(c => previous.rows.some(r => r.capability === c.alias)));
    }
    const current = [];
    for (const c of o.capabilities) {
      const { requirements } = await read(io, "/v1/accounts/" + o.id + "/capabilities/" + c.id, {
        object: z.literal("capability"), id: z.literal(c.id), account: z.literal(o.id),
        requirements: z.object({ currently_due: dueKeys, current_deadline: time.nullable() }),
      });
      current.push(requirementRow(c.alias, requirements.currently_due, requirements.current_deadline));
    }
    if (o.automatic) io.history.save(current);
    if (!previous) return io.history.bootstrap();
    return { captures: [
      { account: o.account, at: previous.at, ...complete(previous.rows) },
      { account: o.account, at: io.now, ...complete(current) },
    ] };
  },
};

const planScope = { account: alias, live: z.boolean(), price: native("price"), plan: alias };
async function subscriptions(o, io, filter, max) {
  const rows = await list(io, "/v1/subscriptions", { price: o.price, ...filter }, {
    object: z.literal("subscription"), id: native("sub"), livemode: z.literal(o.live),
    start_date: time, ended_at: time.nullable(),
    status: z.enum(["canceled", "incomplete_expired", "active", "trialing", "incomplete", "past_due", "paused", "unpaid"]),
    items: z.object({
      object: z.literal("list"), has_more: z.literal(false),
      data: z.array(z.object({ price: z.object({ id: z.literal(o.price), product: native("prod") }) })).length(1),
    }),
    ...(filter.customer ? { customer: z.literal(filter.customer) }
      : filter.status === "active" ? { customer: native("cus"), test_clock: z.null().optional() } : {}),
  }, max);
  for (const r of rows) {
    check(r.start_date <= io.now && (r.ended_at !== null) === ["canceled", "incomplete_expired"].includes(r.status));
    check(r.ended_at === null || (r.start_date <= r.ended_at && r.ended_at <= io.now));
  }
  return rows;
}

const cancellations = {
  config: z.strictObject({ ...planScope, fixedLifetimePrice: z.literal(true) }),
  scope: o => ({ plan: o.plan }),
  async collect(o, io) {
    const rows = await subscriptions(o, io, { status: "all" }, 128);
    const starts = rows.map(r => ({ id: label("s", r.id), plan: o.plan, startedAt: r.start_date }));
    check(unique(starts, "id"));
    return {
      account: o.account, through: io.now, subscriptions: complete(starts),
      terminations: complete(rows.filter(r => r.ended_at !== null).map(r => ({
        event: label("e", r.id), subscription: label("s", r.id), at: r.ended_at,
        reason: r.status === "canceled" ? "cancelled" : "expired",
      }))),
    };
  },
};

async function eligibleCustomers(o, io) {
  const groups = new Map();
  const selected = o.customers !== "active_for_price";
  // In discovery mode fetch the price cohort once, then check a recipient
  // only once even if it owns multiple qualifying subscriptions.
  for (const item of selected ? o.customers : [null]) {
    const filter = item ? { customer: item.id, status: "active" } : { status: "active" };
    for (const sub of await subscriptions(o, io, filter, 64)) {
      check(sub.status === "active" && sub.items.data[0].price.product === o.product);
      const id = sub.customer;
      if (!groups.has(id)) {
        check(groups.size < 14);
        groups.set(id, { id, alias: item?.alias ?? label("c", id), active: [] });
      }
      groups.get(id).active.push(sub);
    }
  }
  const recipients = [...groups.values()];
  check(unique(recipients, "alias"));
  return recipients;
}

const entitlements = {
  config: z.strictObject({
    ...planScope, product: native("prod"), feature: alias, featureId: native("feat"),
    customers: z.union([
      selected(z.strictObject({ id: native("cus"), alias }), 14),
      z.literal("active_for_price").describe("All active subscribers to the selected price outside test clocks, up to 14 customers"),
    ]),
  }),
  scope: (o, now) => ({ feature: o.feature, asOf: now }),
  async collect(o, io) {
    const mode = z.literal(o.live);
    await read(io, "/v1/prices/" + o.price, {
      object: z.literal("price"), id: z.literal(o.price), product: z.literal(o.product), livemode: mode,
    });
    const grants = await list(io, "/v1/products/" + o.product + "/features", {}, {
      object: z.literal("product_feature"), id: native("prodft"), livemode: mode,
      entitlement_feature: z.object({ object: z.literal("entitlements.feature"), id: native("feat"), livemode: mode }),
    }, 100);
    check(grants.filter(g => g.entitlement_feature.id === o.featureId).length === 1);
    const interval = { start: io.now, end: null, plan: o.plan };
    const rows = [], observations = [];
    for (const { id: customer, alias: recipient, active } of await eligibleCustomers(o, io)) {
      for (const s of active) {
        check(rows.length < 64);
        rows.push({ id: label("s", s.id), recipient, ...interval });
      }
      const entries = await list(io, "/v1/entitlements/active_entitlements", { customer }, {
        object: z.literal("entitlements.active_entitlement"), id: native("ent"), feature: native("feat"), livemode: mode,
      }, 100);
      observations.push({ at: io.now, recipient, feature: o.feature,
        result: entries.some(e => e.feature === o.featureId) ? "present" : "confirmed_absent" });
    }
    check(unique(rows, "id"));
    return {
      account: o.account, through: io.now, grants: complete([{ ...interval, id: "grant", feature: o.feature }]),
      subscriptions: complete(rows), observations: complete(observations),
    };
  },
};

export const collectors = {
  "stripe/account_capability_inspector": capabilities,
  "stripe/cancellation_spike_analysis": cancellations,
  "stripe/entitlement_rollout_verifier": entitlements,
  "stripe/ops_charge_refund_resolver": refunds,
  "stripe/payment_failure_triage": payments,
};
