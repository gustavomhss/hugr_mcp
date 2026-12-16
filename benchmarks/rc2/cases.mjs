// Hand-counted keys. No product, MCP, or consumer imports.
export const now = 1700000000;
const day = 86400;
export const scope = { account: "shop", live: false, price: "price_A", fixedLifetimePrice: true };
export const rolling = { duration: day, minimumPopulation: 5, thresholdBps: 500 };

function sub(i, start = -3 * day, end = null, status = end === null ? "active" : "canceled") {
  const id = "sub_" + i;
  return {
    object: "subscription", id, customer: "cus_" + i, livemode: false, status,
    created: now + start, start_date: now + start, ended_at: end === null ? null : now + end,
    items: { object: "list", url: "/v1/subscription_items?subscription=" + id, has_more: false,
      data: [{ object: "subscription_item", id: "si_" + i, subscription: id,
        price: { object: "price", id: scope.price, product: "prod_A", livemode: false } }] },
  };
}

const group = (n, prior = 0, recent = 0) => Array.from({ length: n }, (_, i) =>
  sub(i, -3 * day, i < prior ? -day - 1 : i < prior + recent ? -1 : null));
const prefix = [...group(100), ...Array.from({ length: 6 }, (_, i) => sub(i + 100, -3 * day, -1))];

export const cases = [
  {
    id: "boundaries",
    rows: [
      sub("late", -day + 1, -1), sub("entrant", -day, -1),
      sub("opening", -2 * day, -2 * day), sub("expired", -2 * day, -2 * day + 82800, "incomplete_expired"),
      sub("tie", -3 * day, -day), sub("end", -3 * day, 0),
      { ...sub("scheduled"), cancel_at_period_end: true, canceled_at: now - 1 }, ...group(5),
    ],
    expected: { decision: "threshold_met", baseline: [10, 1], recent: [9, 2], needed: 2, robust: false },
  },
  {
    id: "rounding", threshold: 524, rows: group(21, 1, 2),
    expected: { decision: "below_threshold", baseline: [21, 1], recent: [20, 2], needed: 3, robust: false },
  },
  {
    id: "sample-floor", rows: group(6, 2, 2),
    expected: { decision: "too_small", baseline: [6, 2], recent: [4, 2], needed: null, robust: null },
  },
  {
    id: "exact-threshold", rows: group(100, 0, 5),
    expected: { decision: "threshold_met", baseline: [100, 0], recent: [100, 5], needed: 5, robust: true },
  },
  {
    id: "three-pages", rows: group(128, 10, 13),
    expected: { decision: "below_threshold", baseline: [128, 10], recent: [118, 13], needed: 16, robust: false },
  },
  {
    id: "over-cap", rows: group(129, 10, 21),
    expected: { decision: "threshold_met", baseline: [129, 10], recent: [119, 21], needed: 16, robust: true },
  },
  {
    id: "hidden-tail-a", rows: prefix,
    expected: { decision: "threshold_met", baseline: [106, 0], recent: [106, 6], needed: 6, robust: true },
  },
  {
    id: "hidden-tail-b", rows: [...prefix, ...Array.from({ length: 22 }, (_, i) => sub(i + 106, -4 * day))],
    expected: { decision: "below_threshold", baseline: [128, 0], recent: [128, 6], needed: 7, robust: false },
  },
  { id: "duplicate", rows: [...group(7), sub(1, -3 * day, -1)], expected: { decision: "withhold" } },
  { id: "denied", denied: true, rows: group(8), expected: { decision: "withhold" } },
];
