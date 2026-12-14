// A host binds an explicit order population, currency and common observation
// cutoff. The shared recipe has no paths, vendor IDs, accounts or order keys.
import { z } from "zod";
import {
  collectors,
  portabilityConfig,
} from "./candidates/03-commerce/index.mjs";
import { validateSelection } from "./candidates/03-commerce/core.mjs";
import { need } from "./candidates/01-data/composer.mjs";
import { digest, MAX_BYTES } from "./candidates/01-data/cohort.mjs";
import { parseUniqueJSON } from "./candidates/01-data/adapters.mjs";

const providerKey = z.enum(["stripe", "abacatepay"]);
const semantic = {
  capability: "commerce.order.fully_paid_face_value.v1",
  unit: "minor",
  grain: "commercial_order",
  timeBasis: "created_at",
  aggregation: "sum",
  currency: "BRL",
};
export const paymentCatalog = providerKey.options.map((provider) => {
  const id = "03-commerce/" + provider + "_fully_paid";
  return { provider, id, name: collectors[id].name, ...semantic };
});
const time = z.int().nonnegative();
const label = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/);
export const paymentHost = z.strictObject({
  version: z.literal(1),
  profile: z.literal("payments"),
  synthetic: z.boolean(),
  scope: label,
  before: z.tuple([time, time]),
  after: z.tuple([time, time]),
  asOf: time,
  live: z.boolean(),
  brlAttested: z.boolean(),
  oneTimeAttested: z.boolean(),
  noAdjustmentsAttested: z.boolean(),
  orders: z
    .array(
      z.strictObject({
        alias: label,
        created: time,
        expectedMinor: time.positive(),
        reference: z.enum(["paid", "unpaid", "unknown"]),
        ids: z.partialRecord(providerKey, label),
      }),
    )
    .min(1)
    .max(64),
  sources: z.partialRecord(
    providerKey,
    z.strictObject({
      file: z.string().min(1).max(4096),
      coverage: z.enum(["complete", "partial"]),
    }),
  ),
  bindings: z.record(
    z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
    z.tuple([providerKey, z.enum(["before", "after", "all"])]),
  ),
});

export function paymentSource(provider, host, now) {
  const {
    scope,
    asOf,
    before,
    after,
    live,
    brlAttested,
    oneTimeAttested,
    noAdjustmentsAttested,
  } = host;
  need(before[1] === after[0], "window_mismatch");
  const { provider: ignored, ...fields } = paymentCatalog.find(
    (row) => row.provider === provider,
  );
  const { id } = fields;
  const options = portabilityConfig.parse({
    scope,
    asOf,
    start: before[0],
    split: after[0],
    end: after[1],
    live,
    brlAttested,
    oneTimeAttested,
    noAdjustmentsAttested,
    source: "local",
    coverageAttested: host.sources[provider].coverage === "complete",
    units: host.orders.map(
      ({ alias, created, reference, expectedMinor, ids }) => ({
        alias,
        created,
        reference,
        expectedMinor,
        segment: "selected",
        ids: [ids[provider]],
      }),
    ),
  });
  validateSelection(options, now);
  return {
    id,
    entry: collectors[id],
    options,
    decl: {
      ...fields,
      scope,
      // Provider object IDs can differ. The common commercial population,
      // order values, observation cutoff and environment must agree.
      population: digest({
        scope,
        asOf,
        live,
        orders: options.units
          .map(({ alias, created, expectedMinor, reference }) => ({
            alias,
            created,
            expectedMinor,
            reference,
          }))
          .sort((a, b) => (a.alias < b.alias ? -1 : a.alias > b.alias ? 1 : 0)),
      }),
      cost: { requests: 1, bytes: MAX_BYTES, millis: 10000, chargeMinor: 0 },
    },
    input(bytes) {
      const snapshot = z
        .strictObject({
          provider: z.literal(provider),
          scope: z.literal(scope),
          asOf: z.literal(asOf),
          coverage: z.enum(["complete", "partial", "absent"]),
          rows: z.array(z.unknown()).max(128),
        })
        .parse(
          parseUniqueJSON(
            new TextDecoder("utf-8", { fatal: true }).decode(bytes),
          ),
        );
      return { now, scope, provider, snapshot };
    },
    project(a) {
      // The adapter first proves every selected order matched its full face
      // value. A single unproved order prevents claims for either subwindow.
      const complete = a.coverage === "complete" && a.decision === "comparable";
      const observed = (window) => {
        const subset = options.units.filter(
          (u) => u.created >= window[0] && u.created < window[1],
        );
        const known = complete && subset.length > 0;
        return {
          window,
          coverage: known ? "complete" : subset.length ? "partial" : "absent",
          value: known
            ? subset.reduce((sum, u) => sum + u.expectedMinor, 0)
            : null,
          evidence: [digest({ id, options, window, answer: a })],
        };
      };
      return {
        observations: {
          before: observed(before),
          after: observed(after),
          all: observed(a.window),
        },
        analysis: { tool: id, asOf, decision: a.decision },
      };
    },
  };
}
