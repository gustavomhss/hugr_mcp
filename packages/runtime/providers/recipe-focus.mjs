// The operator maps a logical workload to one resource per provider.
// Only local normalized FOCUS records enter the existing delivery collectors.
import { z } from "zod";
import { collectors } from "./candidates/02-delivery/index.mjs";
import { digest, MAX_BYTES, TIMEOUT } from "./candidates/01-data/cohort.mjs";
import { need } from "./candidates/01-data/composer.mjs";
import { parseUniqueJSON } from "./candidates/01-data/json.mjs";

const providerKey = z.enum(["aws", "azure"]);
const period = z.enum(["before", "after"]);
const label = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_:./-]{0,95}$/);
const time = z.int().min(0).max(4102444799);
const range = z.tuple([time, time]);
const currency = z.string().regex(/^[A-Z]{3}$/);
const selection = z.strictObject({
  account: label,
  resource: z.string().min(1).max(512),
  file: z.string().min(1).max(4096),
  coverage: z.enum(["complete", "partial"]),
  confirmedZero: z.array(period).max(2),
});
export const focusHost = z.strictObject({
  version: z.literal(1),
  profile: z.literal("focus"),
  synthetic: z.boolean(),
  scope: label,
  equivalentWorkloadAttested: z.literal(true),
  currency,
  before: range,
  after: range,
  sources: z.partialRecord(providerKey, selection),
  bindings: z.record(
    z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
    z.tuple([providerKey, period]),
  ),
});
const semantic = {
  capability: "cost.selected_resource_usage_billed.v1",
  unit: "microcurrency",
  grain: "selected_resource_usage_charge",
  timeBasis: "charge_period_utc",
  aggregation: "sum_billed_cost_usage",
};
export const focusCatalog = providerKey.options.map((provider) => {
  const id = "02-delivery/" + provider + "_focus";
  return { provider, id, name: collectors[id].name, ...semantic };
});
const bucket = z.strictObject({
  window: range,
  exportId: label,
  coverage: z.enum(["complete", "partial"]),
  records: z.array(z.unknown()).max(48),
});
const fileSchema = z.strictObject({
  account: label,
  resource: z.string().min(1).max(512),
  currency,
  provider: providerKey,
  focusVersion: z.literal("1.0"),
  basis: z.literal("BilledCost"),
  periods: z.partialRecord(period, bucket),
});
const observation = z.strictObject({
  window: range,
  value: z.int().nullable(),
  coverage: z.enum(["partial", "complete"]),
  evidence: z.array(z.string().regex(/^[a-f0-9]{64}$/)).length(1),
});
const answer = z.strictObject({
  observations: z.partialRecord(period, observation),
});
export function focusSource(provider, host, now) {
  const { scope, before, after, currency } = host;
  need(before[1] === after[0] && after[1] <= now, "window_mismatch");
  const { account, resource, coverage, confirmedZero } = host.sources[provider];
  const { id, name } = focusCatalog.find((row) => row.provider === provider);
  const original = collectors[id];
  const expected = { id, ...semantic, scope, currency };
  const decl = {
    name,
    ...expected,
    population: digest({
      profile: "focus",
      scope,
      currency,
      mapping: Object.fromEntries(
        Object.entries(host.sources).map(([p, s]) => [
          p,
          [s.account, s.resource],
        ]),
      ),
    }),
    cost: { requests: 1, bytes: MAX_BYTES, millis: TIMEOUT, chargeMinor: 0 },
  };
  const entry = {
    name,
    description: original.description,
    kind: "local",
    answer,
    async collect(options, { bytes }) {
      const parsed = fileSchema.safeParse(
        parseUniqueJSON(
          new TextDecoder("utf-8", { fatal: true }).decode(bytes),
        ),
      );
      need(parsed.success, "invalid_response");
      const { periods, focusVersion, basis } = parsed.data;
      need(
        parsed.data.provider === provider &&
          parsed.data.account === account &&
          parsed.data.resource === resource,
        "scope_mismatch",
      );
      need(parsed.data.currency === currency, "incompatible_currency");
      const observations = {},
        seen = new Set();
      for (const key of period.options) {
        const block = periods[key];
        if (!block) {
          need(
            !confirmedZero.includes(key) &&
              !Object.values(host.bindings).some(
                ([p, k]) => p === provider && k === key,
              ),
            "missing_period",
          );
          continue;
        }
        need(
          block.window.every((n, i) => n === host[key][i]),
          "window_mismatch",
        );
        const input = original.config.safeParse({
          ...options,
          focusVersion,
          basis,
          ...block,
          coverage: coverage === "complete" ? block.coverage : "partial",
          confirmedZero: confirmedZero.includes(key),
        });
        need(input.success, "invalid_response");
        for (const { recordId } of input.data.records) {
          need(!seen.has(recordId), "conflicting_evidence");
          seen.add(recordId);
        }
        const result = await original.collect(input.data);
        need(digest(result.catalog) === digest(expected), "semantic_mismatch");
        observations[key] = {
          ...result.observation,
          evidence: [digest(input.data)],
        };
      }
      return { observations };
    },
  };
  return {
    id,
    entry,
    options: { provider, scope, account, resource, currency },
    decl,
    input: (bytes) => ({ now, bytes }),
    project: ({ observations }) => ({
      observations,
      analysis: {
        tool: id,
        basis: "BilledCost",
        category: "Usage",
        equivalence: "host_attested",
      },
    }),
  };
}
