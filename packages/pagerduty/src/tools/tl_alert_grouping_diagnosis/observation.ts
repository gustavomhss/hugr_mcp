// Isolated observation contract. The original session retains its collection
// limits; the MCP publisher separately admits or rejects the complete report.
import { z } from "zod";
import { id } from "./rest.js";
import { createPagerDutyGroupingSession, type PagerDutyGroupingSession } from "./session.js";

const name = z.string().min(1).max(256).refine(value => value.trim() === value);
const scopeSchema = z.strictObject({
  id,
  name: name.refine(value => !/[\x00-\x1f\x7f]/.test(value)),
});
const service = z.strictObject({ id, name });
const failure = z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed"]);
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
const strategy = z.enum(["time", "intelligent", "content_based", "content_based_intelligent"]);
const timeout = z.union([z.literal(0), z.number().int().min(60).max(86400)]);
const config = z.strictObject({ timeout: timeout.optional() });
const sortedIds = (values: string[]) => values.every((value, i) => i === 0 || values[i - 1]! < value);
const reference = z.strictObject({
  id,
  type: strategy,
  services: z.array(id).min(1).max(1000).refine(sortedIds),
  config: config.optional(),
}).refine(value => value.type !== "content_based_intelligent" || value.services.length === 1);
const detail = reference.safeExtend({ config })
  .refine(value => value.type !== "time" || value.config.timeout !== undefined);
const settings = z.strictObject({
  alert_grouping_settings: z.array(reference).max(100),
  total: z.number().int().nonnegative().nullable().optional(),
  afterFingerprint: fingerprint.nullish(),
  beforeFingerprint: fingerprint.nullish(),
});
const captured = <T extends z.ZodType>(value: T) => z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("observed"), value }),
  z.strictObject({ state: failure }),
]);
const observation = z.discriminatedUnion("resource", [
  z.strictObject({ resource: z.literal("service"), serviceId: id, outcome: captured(service) }),
  z.strictObject({
    resource: z.literal("settings"), serviceId: id, page: z.number().int().min(1).max(4),
    requestedAfterFingerprint: fingerprint.optional(), outcome: captured(settings),
  }),
  z.strictObject({ resource: z.literal("setting"), settingId: id, outcome: captured(detail) }),
]);
const listReason = z.enum([
  ...failure.options, "pagination_mismatch", "duplicate", "coverage_unknown", "page_limit",
]);
const settingIds = z.array(id).max(400).refine(sortedIds);
const link = { serviceId: id, settingId: id };
const answerSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("service_unavailable"), reason: failure }),
  z.strictObject({ state: z.literal("service_mismatch") }),
  z.strictObject({ state: z.literal("list_unavailable"), serviceId: id, reason: failure }),
  z.strictObject({ state: z.literal("reference_mismatch"), serviceId: id }),
  z.strictObject({ state: z.literal("list_incomplete"), serviceId: id, settingIds, reason: listReason }),
  z.strictObject({ state: z.literal("absent"), serviceId: id }),
  z.strictObject({ state: z.literal("multiple_settings"), serviceId: id, settingIds: settingIds.min(2) }),
  z.strictObject({ state: z.literal("detail_unavailable"), ...link, reason: failure }),
  z.strictObject({ state: z.literal("detail_mismatch"), ...link }),
  z.strictObject({
    state: z.literal("strategy_only"), ...link,
    strategy: z.enum(["intelligent", "content_based", "content_based_intelligent"]),
  }),
  z.strictObject({ state: z.literal("until_resolved"), ...link, strategy: z.literal("time") }),
  z.strictObject({
    state: z.literal("configured"), ...link, strategy: z.literal("time"),
    windowSeconds: z.number().int().min(60).max(86400),
  }),
]);
type Observation = z.output<typeof observation>;
type Answer = z.output<typeof answerSchema>;

// Recompute the inspector's REST decision from the accepted projections.
// A page stays whole even if its decision stops at an earlier row. Fingerprints
// preserve the cursor equality and request linkage needed by this replay.
function derive(scope: z.output<typeof scopeSchema>, observations: Observation[]): Answer | undefined {
  let next = 0;
  const finish = (answer: Answer) => next === observations.length ? answer : undefined;
  const first = observations[next++];
  if (first?.resource !== "service" || first.serviceId !== scope.id) return undefined;
  if (first.outcome.state !== "observed") {
    return finish({ state: "service_unavailable", reason: first.outcome.state });
  }
  if (first.outcome.value.id !== scope.id || first.outcome.value.name !== scope.name) {
    return finish({ state: "service_mismatch" });
  }

  const records: z.output<typeof reference>[] = [];
  const seen = new Set<string>();
  const cursors = new Set<string>();
  let requestedAfter: string | undefined;
  let total: number | undefined;
  let complete = false;
  const ids = () => records.map(row => row.id).sort();
  const incomplete = (reason: z.output<typeof listReason>) => finish({
    state: "list_incomplete", serviceId: scope.id, settingIds: ids(), reason,
  });
  for (let pageNumber = 1; pageNumber <= 4; pageNumber++) {
    const current = observations[next++];
    if (current?.resource !== "settings" || current.serviceId !== scope.id || current.page !== pageNumber
        || current.requestedAfterFingerprint !== requestedAfter) return undefined;
    if (current.outcome.state !== "observed") {
      return pageNumber === 1
        ? finish({ state: "list_unavailable", serviceId: scope.id, reason: current.outcome.state })
        : incomplete(current.outcome.state);
    }
    const page = current.outcome.value;
    if ((pageNumber === 1 && page.beforeFingerprint != null)
        || (page.total != null && total !== undefined && total !== page.total)) {
      return incomplete("pagination_mismatch");
    }
    total ??= page.total ?? undefined;
    const rows = page.alert_grouping_settings;
    if (pageNumber > 1 && !rows.length) return incomplete("pagination_mismatch");
    for (const row of rows) {
      if (!row.services.includes(scope.id)) return finish({ state: "reference_mismatch", serviceId: scope.id });
      if (seen.has(row.id)) return incomplete("duplicate");
      seen.add(row.id);
      records.push(row);
    }
    if (page.afterFingerprint == null) {
      if (total === undefined || total !== records.length) return incomplete("coverage_unknown");
      complete = true;
      break;
    }
    if (!rows.length || (total !== undefined && records.length >= total) || cursors.has(page.afterFingerprint)) {
      return incomplete("pagination_mismatch");
    }
    cursors.add(page.afterFingerprint);
    requestedAfter = page.afterFingerprint;
  }
  if (!complete) return incomplete("page_limit");
  if (!records.length) return finish({ state: "absent", serviceId: scope.id });
  if (records.length > 1) return finish({ state: "multiple_settings", serviceId: scope.id, settingIds: ids() });

  const ref = records[0]!;
  const current = observations[next++];
  if (current?.resource !== "setting" || current.settingId !== ref.id) return undefined;
  const selected = { serviceId: scope.id, settingId: ref.id };
  if (current.outcome.state !== "observed") {
    return finish({ state: "detail_unavailable", ...selected, reason: current.outcome.state });
  }
  const row = current.outcome.value;
  if (row.id !== ref.id || row.type !== ref.type || row.services.length !== ref.services.length
      || row.services.some((member, i) => member !== ref.services[i])) {
    return finish({ state: "detail_mismatch", ...selected });
  }
  if (row.type !== "time") return finish({ state: "strategy_only", ...selected, strategy: row.type });
  const seconds = row.config.timeout;
  if (seconds === undefined || (ref.config?.timeout !== undefined && ref.config.timeout !== seconds)) {
    return finish({ state: "detail_mismatch", ...selected });
  }
  return seconds === 0
    ? finish({ state: "until_resolved", ...selected, strategy: "time" })
    : finish({ state: "configured", ...selected, strategy: "time", windowSeconds: seconds });
}

export const pagerDutyGroupingFindingsSchema = z.strictObject({
  scope: scopeSchema,
  answer: answerSchema,
  observations: z.array(observation).min(1).max(6),
}).superRefine((value, ctx) => {
  const expected = derive(value.scope, value.observations);
  const actual: Record<string, unknown> = value.answer;
  if (expected === undefined || Object.keys(actual).length !== Object.keys(expected).length
      || Object.entries(expected).some(([key, field]) => JSON.stringify(actual[key]) !== JSON.stringify(field))) {
    ctx.addIssue({ code: "custom", message: "inconsistent PagerDuty grouping observations" });
  }
});

export type PagerDutyGroupingFindings = z.output<typeof pagerDutyGroupingFindingsSchema>;
export interface PagerDutyGroupingObservationContext {
  readonly scope: { readonly id: string; readonly name: string };
  readonly session: PagerDutyGroupingSession;
}

// Snapshot only the four explicit host variables. The existing factory owns
// configuration validation and credentials; no token enters the public scope.
export function createPagerDutyGroupingObservationContext(
  env: Readonly<Record<string, string | undefined>>,
  fetcher?: (request: Request) => Promise<Response>,
): PagerDutyGroupingObservationContext | null {
  const snapshot = {
    HUGR_PAGERDUTY_API_TOKEN: env.HUGR_PAGERDUTY_API_TOKEN,
    HUGR_PAGERDUTY_REGION: env.HUGR_PAGERDUTY_REGION,
    HUGR_PAGERDUTY_SERVICE_ID: env.HUGR_PAGERDUTY_SERVICE_ID,
    HUGR_PAGERDUTY_SERVICE_NAME: env.HUGR_PAGERDUTY_SERVICE_NAME,
  };
  const session = createPagerDutyGroupingSession(snapshot, fetcher);
  if (session === null) return null;
  return Object.freeze({
    scope: Object.freeze({ id: snapshot.HUGR_PAGERDUTY_SERVICE_ID!, name: snapshot.HUGR_PAGERDUTY_SERVICE_NAME! }),
    session,
  });
}
