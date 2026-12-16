// Host-only billing selectors. No client-provided credentials, destinations or files.
import { createHash } from "node:crypto";
import { z } from "zod";
import { canonical } from "./history.mjs";
import { CollectionFailure, connectionSchema, prepareConnection } from "./transport.mjs";

const day = 86400;
const iso = seconds => new Date(seconds * 1000).toISOString();
const date = seconds => iso(seconds).slice(0, 10);
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
function requireThat(ok, reason = "invalid_response") {
  if (!ok) throw new CollectionFailure(reason);
}
const stripe = {
  currency: z.string().regex(/^[a-z]{3}$/), live: z.boolean(),
  connectedAccount: connectionSchema("stripe").shape.connectedAccount,
};
export const billingSchema = z.strictObject({
  stripe: z.union([
    z.strictObject({ ...stripe, customer: z.string().regex(/^cus_[A-Za-z0-9]{1,90}$/) }),
    z.strictObject({ ...stripe, accountWide: z.literal(true) }),
  ]).optional(),
  aws: connectionSchema("aws").extend({
    acceptCostExplorerCharges: z.literal(true),
    tag: z.strictObject({ key: z.string().min(1).max(128), value: z.string().min(1).max(256) }).optional(),
  }).optional(),
  vercel: z.strictObject({
    teamId: z.string().regex(/^team_[a-zA-Z0-9]{1,90}$/),
    confirmedZeroDays: z.array(z.iso.date()).max(364).optional(),
  }).optional(),
  supabase: z.strictObject({ ref: z.string().regex(/^[a-z]{20}$/) }).optional(),
});

const sources = {
  stripe: ["revenue", "stripe/charges"],
  aws: ["awsCost", "aws-ce/get_cost_and_usage"],
  vercel: ["vercelCost", "vercel/billing_charges"],
  supabase: ["addons", "supabase/project_addons"],
};

export function billingPlan(c) {
  const { start, end, environment, billing = {} } = c;
  const baseline = start - (end - start);
  const plan = [];
  for (const [name, options] of Object.entries(billing)) {
    const [role, id] = sources[name];
    if (name !== "supabase") requireThat(baseline >= 0, "invalid_config");
    if (name === "stripe") {
      if (["prod", "production"].includes(environment)) requireThat(options.live, "invalid_config");
      if (["test", "sandbox"].includes(environment)) requireThat(!options.live, "invalid_config");
    }
    if (name === "aws" || name === "vercel") {
      requireThat(start % day === 0 && end % day === 0 && end - baseline <= 364 * day, "invalid_config");
    }
    if (name === "vercel" && options.confirmedZeroDays) {
      const dates = options.confirmedZeroDays;
      requireThat(new Set(dates).size === dates.length &&
        dates.every(d => d >= date(baseline) && d < date(end)), "invalid_config");
    }
    plan.push({ name, id, role, options, baseline, start, end });
  }
  return plan;
}

function comparison(reason, currency, beforeMinor, afterMinor, more) {
  const deltaMinor = afterMinor - beforeMinor;
  requireThat([beforeMinor, afterMinor, deltaMinor].every(Number.isSafeInteger));
  const positive = reason === "gross_captured" ? deltaMinor < 0 : deltaMinor > 0;
  return { reason, state: positive ? "observed" : "not_observed",
    metrics: { currency, beforeMinor, afterMinor, deltaMinor, ...more } };
}

const charge = z.object({
  id: z.string().regex(/^(ch|py)_[a-zA-Z0-9]{1,100}$/), object: z.literal("charge"),
  created: z.int(), livemode: z.boolean(), customer: z.string().nullable(),
  amount_captured: z.int().nonnegative(), currency: z.string().regex(/^[a-z]{3}$/),
  status: z.enum(["succeeded", "pending", "failed"]),
});
const charges = z.object({
  object: z.literal("list"), url: z.literal("/v1/charges"), has_more: z.boolean(), data: z.array(charge).max(100),
});
// Use integer arithmetic for the display too. Stripe charge amounts retain
// two decimal places for ISK and UGX even on zero-decimal payment amounts.
function displayDelta(currency, minor) {
  if (!Intl.supportedValuesOf("currency").includes(currency)) return currency + " " + minor + " minor units";
  const digits = ["ISK", "UGX"].includes(currency) ? 2 :
    new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
  const value = String(Math.abs(minor)).padStart(digits + 1, "0");
  return currency + " " + (minor < 0 ? "-" : "") +
    (digits ? value.slice(0, -digits) + "." + value.slice(-digits) : value);
}

async function stripeCharges(io, { options, baseline, start, end }) {
  const { currency, customer, live } = options;
  const seen = new Set();
  const before = { minor: 0, captures: 0, pending: 0 }, after = { ...before };
  const adverse = [];
  let cursor, previous = end, excluded = 0;
  do {
    const { body } = await io.get("/v1/charges", {
      "created[gte]": String(baseline), "created[lt]": String(end), limit: "100",
      ...(customer && { customer }), ...(cursor && { starting_after: cursor }),
    });
    const page = charges.parse(body);
    requireThat(page.data.length || (!cursor && !page.has_more));
    for (const row of page.data) {
      requireThat(row.livemode === live && (!customer || row.customer === customer), "scope_mismatch");
      requireThat(!seen.has(row.id) && row.created >= baseline && row.created < end && row.created <= previous);
      previous = row.created;
      seen.add(row.id);
      if (row.currency !== currency) { excluded++; continue; }
      const period = row.created < start ? before : after;
      if (row.status === "pending") period.pending++;
      if (row.status !== "succeeded") { requireThat(!row.amount_captured); continue; }
      if (row.amount_captured > 0) {
        if (period === before) adverse.push(row.amount_captured);
        period.captures++;
        period.minor += row.amount_captured;
      }
    }
    cursor = page.has_more ? page.data.at(-1).id : null;
  } while (cursor);
  requireThat(seen.size > excluded, "no_data");
  const code = currency.toUpperCase();
  const observed = comparison("gross_captured", code, before.minor, after.minor, {
    charges: seen.size - excluded, excludedCurrency: excluded, live, scope: customer ? "customer" : "account",
    pending: before.pending + after.pending, beforePending: before.pending, afterPending: after.pending,
    beforeCaptures: before.captures, afterCaptures: after.captures,
    beforeAverageMinor: before.captures ? before.minor / before.captures : null,
    afterAverageMinor: after.captures ? after.minor / after.captures : null,
    deltaDisplay: displayDelta(code, after.minor - before.minor),
  });
  return { ...observed, support:{ adverse } };
}

// Accumulate decimal USD at fixed high precision. Round only each complete
// window to cents, so many sub-cent line items do not disappear.
const scale = 10n ** 32n;
function dollars(value) {
  const match = /^(-?)(\d{1,14})(?:\.(\d{1,32}))?(?:[eE]([+-]?\d{1,2}))?$/.exec(String(value));
  requireThat(match);
  const [, sign, whole, fraction = "", exponent = "0"] = match;
  const shift = 32 + Number(exponent) - fraction.length;
  requireThat(shift >= 0 && shift <= 46);
  return (sign ? -1n : 1n) * BigInt(whole + fraction) * 10n ** BigInt(shift);
}
function cents(value) {
  const signed = value < 0n ? -1n : 1n;
  return Number(signed * ((signed * value * 100n + scale / 2n) / scale));
}

async function awsCosts(io, { options, baseline, start, end }) {
  const dimension = (Key, value) => ({ Dimensions: { Key, Values: [value] } });
  const filters = [dimension("LINKED_ACCOUNT", io.accountId), dimension("REGION", io.region)];
  if (options.tag) filters.push({ Tags: { Key: options.tag.key, Values: [options.tag.value],
    MatchOptions: ["EQUALS", "CASE_SENSITIVE"] } });
  const periods = new Map();
  for (let t = baseline; t < end; t += day) periods.set(date(t), t);
  const cursors = new Set();
  let cursor, before = 0n, after = 0n;
  do {
    const response = await io.aws("ce", "get-cost-and-usage", {
      TimePeriod: { Start: date(baseline), End: date(end) }, Granularity: "DAILY",
      Metrics: ["UnblendedCost"], Filter: { And: filters }, ...(cursor && { NextPageToken: cursor }),
    });
    requireThat(Array.isArray(response.ResultsByTime));
    for (const row of response.ResultsByTime) {
      const at = periods.get(row.TimePeriod?.Start), amount = row.Total?.UnblendedCost;
      requireThat(at !== undefined && row.TimePeriod.End === date(at + day));
      requireThat(row.Estimated === false, row.Estimated === true ? "estimated_cost" : "invalid_response");
      requireThat(amount?.Unit === "USD" && typeof amount.Amount === "string");
      periods.delete(row.TimePeriod.Start);
      if (at < start) before += dollars(amount.Amount);
      else after += dollars(amount.Amount);
    }
    cursor = response.NextPageToken;
    if (cursor !== undefined) {
      requireThat(typeof cursor === "string" && cursor.length && !cursors.has(cursor));
      cursors.add(cursor);
    }
  } while (cursor);
  requireThat(!periods.size, "incomplete_period");
  return comparison("unblended_cost", "USD", cents(before), cents(after),
    { calendar: "UTC", scope: options.tag ? "region_tag" : "region" });
}

// A Vercel day starts at Pacific midnight. Find the actual boundary for
// each date independently, including the two daylight-saving transitions.
const pacific = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", hourCycle: "h23" });
function midnight(t) {
  const utc = [t + 7 * 3600, t + 8 * 3600].find(s => pacific.format(s * 1000) === "00");
  requireThat(utc !== undefined, "invalid_config");
  return utc;
}
const focus = z.object({
  SubAccountId: z.string(), ChargePeriodStart: z.iso.datetime(), ChargePeriodEnd: z.iso.datetime(),
  BillingCurrency: z.literal("USD"), BilledCost: z.number(),
});
async function vercelCosts(io, { options, baseline, start, end }) {
  const from = midnight(baseline), split = midnight(start), to = midnight(end);
  requireThat(to <= io.now, "open_period");
  const { body } = await io.get("/v1/billing/charges", { teamId: options.teamId, from: iso(from), to: iso(to) });
  requireThat(Array.isArray(body));
  const confirmed = new Set(options.confirmedZeroDays);
  requireThat(body.length || confirmed.size, "no_data");
  const days = new Map();
  for (let t = baseline; t < end; t += day) days.set(midnight(t), { end: midnight(t + day), date: date(t) });
  const covered = new Set();
  let before = 0n, after = 0n;
  const seen = new Set();
  for (const raw of body) {
    const row = focus.parse(raw);
    requireThat(row.SubAccountId === options.teamId, "scope_mismatch");
    const at = Date.parse(row.ChargePeriodStart) / 1000;
    const period = days.get(at);
    requireThat(period && period.end === Date.parse(row.ChargePeriodEnd) / 1000);
    requireThat(!confirmed.has(period.date), "conflicting_zero_day");
    covered.add(at);
    // Retain SKU, tags and other dimensions outside the parsed cost fields.
    const key = hash(canonical(raw));
    requireThat(!seen.has(key), "duplicate_charge");
    seen.add(key);
    if (at < split) before += dollars(row.BilledCost);
    else after += dollars(row.BilledCost);
  }
  requireThat(covered.size + confirmed.size === days.size, "incomplete_period");
  return comparison("billed_cost", "USD", cents(before), cents(after), {
    daysWithRows: covered.size, confirmedZeroDays: confirmed.size,
    calendar: "America/Los_Angeles", baselineStart: from, currentStart: split, currentEnd: to, scope: "team",
  });
}

async function addons(io, { options }) {
  const { body } = await io.get("/v1/projects/" + options.ref + "/billing/addons");
  const price = z.object({ type: z.enum(["usage", "fixed"]), interval: z.enum(["monthly", "hourly"]), amount: z.number() });
  const variant = z.object({ id: z.string().regex(/^[a-z0-9_]{1,64}$/), price });
  const rows = z.array(z.object({ variant })).max(12).parse(body.selected_addons);
  const metrics = { selected: rows.length, historicalBill: false };
  for (const { variant: v } of rows) {
    requireThat(!Object.hasOwn(metrics, v.id));
    metrics[v.id] = v.price.amount;
  }
  return { state: "context", reason: "current_addon_prices", metrics,
    labels: rows.map(({ variant: v }) => [v.id, v.price.type, v.price.interval].join("/")) };
}

const readers = { stripe: stripeCharges, aws: awsCosts, vercel: vercelCosts, supabase: addons };
export async function billingObservation(entry, dependencies, signal) {
  const { name, options, id, baseline, start, end } = entry;
  const now = Math.floor((dependencies.clock ?? Date.now)() / 1000);
  const connection = name === "aws" ? { region: options.region, accountId: options.accountId }
    : name === "stripe" && options.connectedAccount ? { connectedAccount: options.connectedAccount } : {};
  try {
    if (name !== "supabase") requireThat(end <= now, "open_period");
    const open = prepareConnection(id, connection, dependencies);
    const result = await readers[name](await open(now, signal), entry);
    const query = name === "supabase" ? { asOf: now } : { baseline, start, end };
    return { ...result, mode: "direct", labels: result.labels ?? [], query, querySha256: hash(entry),
      sourceSha256: hash({ entry, result, now }),
      ranges: name === "supabase" || name === "vercel" ? [] : [{ start, end }] };
  } catch (error) {
    if (signal.aborted) throw new CollectionFailure("timeout");
    return { failure: error instanceof CollectionFailure ? error.code : "invalid_response" };
  }
}
