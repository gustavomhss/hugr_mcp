import { createHash } from "node:crypto";
import { z } from "zod";
import { CollectionFailure } from "./transport.mjs";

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

const chargeId = z.union([native("ch"), native("py")]);
const refundId = z.union([native("re"), native("pyr")]);
const refundScope = {
  account: alias, charge: alias, live: z.boolean(), capturedAt: time,
  requests: z.array(z.strictObject({
    id: alias, at: time, currency, amountMinor: amount.nullable(),
    state: z.enum(["approved", "submitted", "declined", "withdrawn", "unknown"]),
  })).max(16),
};

async function capturedCharge(o, io) {
  const fields = {
    object: z.literal("charge"), livemode: z.literal(o.live), amount_captured: amount, created: time, currency,
    refunded: z.boolean().optional(), amount_refunded: amount.optional(),
  };
  if (o.id) return read(io, "/v1/charges/" + o.id, {
    ...fields, id: z.literal(o.id), captured: z.literal(true),
    ...(o.mode === "refunds_only" ? { status: z.literal("succeeded") } : {}),
  });
  const attempts = await list(io, "/v1/charges", { payment_intent: o.paymentIntent }, {
    ...fields, id: chargeId, payment_intent: z.literal(o.paymentIntent),
    status: z.enum(["failed", "succeeded"]), captured: z.boolean(),
  }, 64);
  check(attempts.every(c => c.created <= io.now &&
    (c.status === "failed" ? c.amount_captured === 0 : c.captured && c.amount_captured > 0)));
  const successful = attempts.filter(c => c.status === "succeeded");
  check(successful.length === 1);
  return successful[0];
}

function refundState(status) {
  if (status === "succeeded") return "confirmed";
  return ["pending", "failed", "canceled", "requires_action"].includes(status) ? status : "unknown";
}

// The charge and refund pages are separate reads. For a complete list,
// allow unresolved refunds to contribute without presuming settlement.
function chargeConflict(charge, rows) {
  let confirmed = 0, possible = 0;
  for (const { state, amountMinor } of rows) {
    if (state === "confirmed") confirmed += amountMinor;
    if (state !== "failed" && state !== "canceled") possible += amountMinor;
  }
  const { amount_refunded: total, amount_captured: captured, refunded } = charge;
  return (total !== undefined && (total < confirmed || total > possible || total > captured)) ||
    (refunded === true && (possible < captured || (total !== undefined && total !== captured)));
}

const refundPage = z.object({
  object: z.literal("list"), url: z.literal("/v1/refunds"), has_more: z.boolean(),
  data: z.array(z.object({
    object: z.literal("refund"), id: refundId, charge: chargeId,
    currency, amount, created: time, status: z.string().min(1).nullable(),
  })).max(32),
});

// Only a validated prefix may be reported as partial. Malformed pages,
// duplicate IDs, authorization failures and scope changes abort the batch.
async function currentRefunds(charge, io) {
  check(charge.created <= io.now);
  const rows = [], seen = new Set();
  const observation = interruption => ({
    mode: "refunds_only", chargeId: label("c", charge.id), observedAt: io.now,
    capturedMinor: charge.amount_captured, currency: charge.currency, rows, interruption,
    ...(!interruption && chargeConflict(charge, rows) && { chargeConflict: true }),
  });
  let cursor;
  for (;;) {
    const limit = 32 - rows.length;
    let result;
    try {
      result = await io.get("/v1/refunds", {
        charge: charge.id, limit: String(limit), ...(cursor && { starting_after: cursor }),
      });
    } catch (err) {
      if (!rows.length || !(err instanceof CollectionFailure) ||
        !["rate_limited", "read_limit", "timeout", "upstream_failed"].includes(err.code)) throw err;
      return observation(err.code);
    }
    const page = refundPage.parse(result.body);
    check(page.data.length <= limit && (page.data.length || (!cursor && !page.has_more)));
    for (const r of page.data) {
      check(!seen.has(r.id) && r.charge === charge.id && r.currency === charge.currency &&
        r.created >= charge.created && r.created <= io.now);
      seen.add(r.id);
      const state = refundState(r.status);
      rows.push({ id: label("r", r.id), state, amountMinor: r.amount });
    }
    if (!page.has_more) return observation(null);
    if (rows.length === 32) return observation("row_limit");
    cursor = page.data.at(-1).id;
  }
}

const statusScope = { mode: z.literal("refunds_only"), live: z.boolean() };
const refunds = {
  evidenceFields: ["requests", "capturedAt"],
  config: z.union([
    z.strictObject({ ...statusScope, id: chargeId }),
    z.strictObject({ ...statusScope, paymentIntent: native("pi") }),
    z.strictObject({ ...refundScope, id: chargeId }),
    z.strictObject({ ...refundScope, paymentIntent: native("pi") }),
  ]),
  scope: (o, now, data) => ({ chargeId: o.charge ?? data.chargeId, asOf: now }),
  async collect(o, io) {
    const charge = await capturedCharge(o, io);
    if (o.mode === "refunds_only") return currentRefunds(charge, io);
    check(charge.created <= o.capturedAt && o.capturedAt <= io.now && o.requests.every(r => r.at <= io.now));
    const rows = await list(io, "/v1/refunds", { charge: charge.id }, {
      object: z.literal("refund"), id: refundId, charge: z.literal(charge.id),
      currency: z.literal(charge.currency), amount, created: time, status: z.string().min(1).nullable(),
    }, 32);
    const identity = { chargeId: o.charge, currency: charge.currency };
    const observations = rows.map(r => {
      check(o.capturedAt <= r.created && r.created <= io.now);
      return { ...identity, id: label("r", r.id), at: io.now, amountMinor: r.amount, state: refundState(r.status) };
    });
    check(!chargeConflict(charge, observations));
    return {
      account: o.account, through: io.now,
      charges: complete([{ ...identity, at: o.capturedAt, capturedMinor: charge.amount_captured }]),
      requests: complete(o.requests.map(r => ({ ...r, chargeId: o.charge }))),
      refunds: complete(observations),
    };
  },
};

const intentFields = live => ({
  object: z.literal("payment_intent"), created: time, livemode: z.literal(live),
});

async function orderIntents(o, io) {
  if (o.orders || o.paymentIntent) {
    const intents = [];
    const selected = o.orders ?? [{ id: o.paymentIntent, alias: label("o", o.paymentIntent) }];
    for (const { id, alias } of selected) {
      const intent = await read(io, "/v1/payment_intents/" + id, {
        ...intentFields(o.live), id: z.literal(id),
      });
      // The order window ends exclusively and cannot exceed the cutoff.
      check(o.paymentIntent ? intent.created < io.now : intent.created <= io.now);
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

// Independent order ledger. Never use its IDs to select resources.
const orderLinks = z.array(z.strictObject({
  paymentIntent: native("pi"), commercialOrder: alias,
})).min(1).max(15).refine(rows => unique(rows, "paymentIntent")).optional();

const payments = {
  config: z.union([
    z.strictObject({ live: z.boolean(), paymentIntent: native("pi"), orderLinks }),
    z.strictObject({
      live: z.boolean(),
      orders: selected(z.strictObject({ id: native("pi"), alias }), 15), orderLinks,
    }),
    z.strictObject({
      live: z.boolean(), customer: native("cus"), orderLinks,
      windowStart: time.describe("Inclusive creation time in Unix seconds for one customer's PaymentIntents"),
      windowEnd: time.describe("Exclusive creation time, no later than collection"),
    }).refine(o => o.windowStart < o.windowEnd),
  ]),
  scope: (o, now, data) => {
    if (o.paymentIntent) return { windowStart: data.orders[0].createdAt, windowEnd: now, cutoff: now };
    return o.orders ? { cutoff: now } : { windowStart: o.windowStart, windowEnd: o.windowEnd, cutoff: now };
  },
  async collect(o, io) {
    const orders = [], events = [];
    const intents = await orderIntents(o, io);
    check(unique(intents, "alias"));
    const links = new Map(o.orderLinks?.map(r => [r.paymentIntent, r.commercialOrder]));
    for (const id of links.keys()) check(intents.some(i => i.id === id));
    for (const intent of intents) {
      const { id, alias: order } = intent;
      orders.push({ order, createdAt: intent.created, commercialOrder: links.get(id) ?? null });
      const charges = await list(io, "/v1/charges", { payment_intent: id }, {
        object: z.literal("charge"), id: chargeId, payment_intent: z.literal(id),
        ...(o.customer ? { customer: z.literal(o.customer) } : {}),
        created: time, status: z.enum(["failed", "pending", "succeeded"]), livemode: z.literal(o.live),
      }, 64);
      for (const c of charges) {
        check(c.created >= intent.created && c.created <= io.now && events.length < 64);
        events.push({ order, attempt: label("a", c.id), event: label("e", c.id), at: c.created, state: c.status });
      }
    }
    check(unique(events, "attempt"));
    const coveredFrom = o.paymentIntent ? orders[0].createdAt : o.windowStart ?? 0;
    return { coveredFrom, coveredThrough: io.now, ordersComplete: true, eventsComplete: true, orders, events };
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

async function requestedCapabilities(o, io) {
  // Stripe documents no pagination parameters here. Require a complete response.
  const path = "/v1/accounts/" + o.id + "/capabilities";
  const { data } = await read(io, path, {
    object: z.literal("list"), url: z.literal(path), has_more: z.literal(false),
    data: z.array(z.object({
      object: z.literal("capability"), id: capabilityId.id, account: z.literal(o.id),
      requested: z.boolean(), requirements: z.unknown(),
    })).max(100),
  });
  check(unique(data, "id"));
  const current = data.filter(c => c.requested).map(c => {
    const due = dueKeys.parse(c.requirements?.currently_due);
    check(new Set(due).size === due.length);
    return requirementRow(label("c", c.id), due, time.nullable().parse(c.requirements?.current_deadline));
  });
  check((o.mode === "current_due" || current.length >= 1) && current.length <= 6 && unique(current, "capability"));
  return current.sort((a, b) => a.capability < b.capability ? -1 : 1);
}

const capabilities = {
  evidenceFields: ["previousCapture"],
  config: z.union([
    z.strictObject({ mode: z.literal("current_due"), id: native("acct"), capabilities: z.literal("requested") }),
    z.strictObject({
      ...accountScope, baselineAt: time,
      capabilities: selected(z.strictObject({ ...capabilityId, ...previousFields }), 6),
    }),
    z.strictObject({ ...capabilitiesScope, automatic: z.literal(true) }),
    z.strictObject({ ...accountScope, automatic: z.literal(true), capabilities: z.literal("requested") }),
    z.strictObject({
      ...capabilitiesScope, previousCapture: z.strictObject({
        at: time, rows: z.array(z.strictObject({ alias, ...previousFields })).min(1).max(6),
      }),
    }),
  ]),
  historyKey: o => !o.automatic ? null : ({
    account: o.account, id: o.id,
    capabilities: o.capabilities === "requested" ? "requested" : o.capabilities.map(({ id, alias }) => ({ id, alias })).sort((a, b) => a.id < b.id ? -1 : 1),
  }),
  scope: o => ({ account: o.account ?? label("a", o.id) }),
  async collect(o, io) {
    if (o.mode === "current_due") {
      const rows = await requestedCapabilities(o, io);
      return { mode: o.mode, captures: [{ account: label("a", o.id), at: io.now, ...complete(rows) }] };
    }
    const previous = priorCapabilities(o, io);
    const discover = o.capabilities === "requested";
    const current = discover ? await requestedCapabilities(o, io) : [];
    if (previous) {
      check(previous.at < io.now);
      if (discover) {
        check(unique(previous.rows, "capability") &&
          previous.rows.every(r => /^c[a-f0-9]{15}$/.test(r.capability)));
      } else {
        check(previous.rows.length === o.capabilities.length &&
          o.capabilities.every(c => previous.rows.some(r => r.capability === c.alias)));
      }
    }
    if (!discover) {
      for (const c of o.capabilities) {
        const { requirements } = await read(io, "/v1/accounts/" + o.id + "/capabilities/" + c.id, {
          object: z.literal("capability"), id: z.literal(c.id), account: z.literal(o.id),
          requirements: z.object({ currently_due: dueKeys, current_deadline: time.nullable() }),
        });
        current.push(requirementRow(c.alias, requirements.currently_due, requirements.current_deadline));
      }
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
      object: z.literal("list"), url: z.string().min(1), has_more: z.literal(false),
      data: z.array(z.object({
        object: z.literal("subscription_item"), id: native("si"), subscription: native("sub"),
        price: z.object({ object: z.literal("price"), livemode: z.literal(o.live),
          id: z.literal(o.price), product: native("prod") }),
      })).length(1),
    }),
    ...(filter.customer ? { customer: z.literal(filter.customer) }
      : { test_clock: z.null().optional(), ...(filter.status === "active" && { customer: native("cus") }) }),
  }, max);
  for (const r of rows) {
    check(r.items.data[0].subscription === r.id);
    check(r.start_date <= io.now && (r.ended_at !== null) === ["canceled", "incomplete_expired"].includes(r.status));
    check(r.ended_at === null || (r.start_date <= r.ended_at && r.ended_at <= io.now));
  }
  return rows;
}

const priceHistory = z.strictObject({
  through: time, coverage: z.enum(["complete", "partial", "unavailable"]),
  rows: z.array(z.strictObject({
    subscription: native("sub"), price: native("price"), from: time, until: time.nullable(),
  })).max(512),
});
const cancellations = {
  evidenceFields: ["priceHistory"],
  config: z.union([
    z.strictObject({ ...planScope, additionalPrices: z.array(native("price")).max(7), priceHistory }),
    z.strictObject({
      account: alias, live: z.boolean(), price: native("price"), fixedLifetimePrice: z.literal(true),
      rolling: z.strictObject({
        duration: z.int().min(1).max(31_622_400), minimumPopulation: z.int().min(1).max(128),
        thresholdBps: z.int().min(1).max(10000),
      }),
    }),
    z.strictObject({ ...planScope, fixedLifetimePrice: z.literal(true) }),
    z.strictObject({
      account: alias, live: z.boolean(), plan: alias, fixedLifetimePrice: z.literal(true),
      priceLookupKey: z.string().regex(/^[A-Za-z0-9_.-]{1,128}$/),
    }),
  ]),
  scope: (o, now) => o.rolling ? {
    plan: label("p", o.price), ...o.rolling,
    baselineStart: now - 2 * o.rolling.duration, recentStart: now - o.rolling.duration,
  } : { plan: o.plan },
  async collect(o, io) {
    if (o.rolling) check(io.now >= 2 * o.rolling.duration);
    let price = o.price;
    if (o.priceLookupKey) {
      const prices = await list(io, "/v1/prices", {
        "lookup_keys[]": o.priceLookupKey, active: "true", type: "recurring",
      }, {
        object: z.literal("price"), id: native("price"), livemode: z.literal(o.live),
        lookup_key: z.literal(o.priceLookupKey), active: z.literal(true), type: z.literal("recurring"),
      }, 1);
      check(prices.length === 1);
      price = prices[0].id;
    }
    const plan = o.plan ?? label("p", price);
    const prices = [price, ...(o.additionalPrices ?? [])];
    const plans = new Map(prices.map(p => [p, p === price ? plan : label("p", p)]));
    check(plans.size === prices.length && new Set(plans.values()).size === prices.length);
    const history = o.priceHistory;
    if (history) check(history.through <= io.now && history.rows.every(r => plans.has(r.price)
      && r.from <= history.through && (r.until === null || r.until <= history.through)));
    const rows = [];
    for (const selectedPrice of prices) {
      rows.push(...await subscriptions({ ...o, price: selectedPrice }, io, { status: "all" }, 128));
      check(rows.length <= 128);
    }
    const starts = rows.map(r => ({ id: label("s", r.id), plan: plans.get(r.items.data[0].price.id), startedAt: r.start_date }));
    check(unique(starts, "id"));
    return {
      account: o.account, through: io.now, subscriptions: complete(starts),
      ...(history && { priceHistory: { through: history.through, coverage: history.coverage,
        rows: history.rows.map(r => ({ subscription: label("s", r.subscription),
          plan: plans.get(r.price), from: r.from, until: r.until })) } }),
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

const entitlementCustomers = z.union([
  selected(z.strictObject({ id: native("cus"), alias }), 14),
  z.literal("active_for_price").describe("All active subscribers to the selected price outside test clocks, up to 14 customers"),
]);
const entitlements = {
  config: z.union([
    z.strictObject({
      ...planScope, product: native("prod"), feature: alias, featureId: native("feat"), customers: entitlementCustomers,
    }),
    z.strictObject({
      account: alias, live: z.boolean(), price: native("price"), product: z.literal("from_price"),
      featureId: native("feat"), customers: z.union([native("cus"), entitlementCustomers]),
    }),
  ]),
  scope: (o, now) => ({ feature: o.feature ?? label("f", o.featureId), asOf: now }),
  async collect(options, io) {
    const mode = z.literal(options.live);
    const derive = options.product === "from_price";
    const { product } = await read(io, "/v1/prices/" + options.price, {
      object: z.literal("price"), id: z.literal(options.price), livemode: mode,
      product: derive ? native("prod") : z.literal(options.product),
    });
    const o = derive ? {
      ...options, product, plan: label("p", options.price), feature: label("f", options.featureId),
      customers: typeof options.customers === "string" && options.customers !== "active_for_price"
        ? [{ id: options.customers, alias: label("c", options.customers) }] : options.customers,
    } : options;
    const grants = await list(io, "/v1/products/" + o.product + "/features", {}, {
      object: z.literal("product_feature"), id: native("prodft"), livemode: mode,
      entitlement_feature: z.object({ object: z.literal("entitlements.feature"), id: native("feat"), livemode: mode }),
    }, 100);
    check(grants.filter(g => g.entitlement_feature.id === o.featureId).length === 1);
    const interval = { start: io.now, end: null, plan: o.plan };
    const rows = [], observations = [];
    let coverage = "complete";
    for (const { id: customer, alias: recipient, active } of await eligibleCustomers(o, io)) {
      for (const s of active) {
        check(rows.length < 64);
        rows.push({ id: label("s", s.id), recipient, ...interval });
      }
      let result;
      try {
        const entries = await list(io, "/v1/entitlements/active_entitlements", { customer }, {
          object: z.literal("entitlements.active_entitlement"), id: native("ent"), feature: native("feat"), livemode: mode,
          customer: z.literal(customer).optional(),
        }, 100);
        result = entries.some(e => e.feature === o.featureId) ? "present" : "confirmed_absent";
      } catch (error) {
        // A failed page invalidates this recipient's entire lookup, including any prefix.
        if (!(error instanceof CollectionFailure) ||
          !["timeout", "rate_limited", "upstream_failed"].includes(error.code)) throw error;
        coverage = "partial";
        result = error.code;
      }
      observations.push({ at: io.now, recipient, feature: o.feature, result });
    }
    check(unique(rows, "id"));
    return {
      account: o.account, through: io.now, grants: complete([{ ...interval, id: "grant", feature: o.feature }]),
      subscriptions: complete(rows), observations: { coverage, rows: observations },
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
