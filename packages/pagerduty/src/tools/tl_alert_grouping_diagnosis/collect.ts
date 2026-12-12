// Isolated read pilot. A grouping setting is independent of the alert-count snapshot.
import { z } from "zod";
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { id, restDetail, restSettings } from "./rest.js";

const name = z.string().trim().min(1).max(256);
export const GroupingRequest = z.union([
  z.strictObject({ serviceName: name }),
  z.strictObject({ serviceId: id }),
]);
const service = z.object({ id, name });
const search = z.object({
  services: z.array(service).max(100), total: z.number().int().nonnegative().nullable().optional(),
  more: z.boolean().optional(), offset: z.number().int().nonnegative().optional(),
});
const reference = z.object({ id, service: z.object({ id }), type: id });
const settings = z.object({
  alert_grouping_settings: z.array(reference.transform(r => ({ id: r.id, type: r.type, services: [r.service.id] }))).max(100),
  more: z.boolean().optional(),
  total: z.number().int().nonnegative().nullable().optional(), offset: z.number().int().nonnegative().optional(),
});
const detail = z.object({
  alert_grouping_setting: reference.extend({
    config: z.object({ time_window: z.number().int().nonnegative().nullable().optional() }),
  }),
});

type Setting = { id: string; type: string; services: string[]; config?: { timeout?: number } };
type Page = { total?: number | null; more?: boolean; offset?: number; after?: string | null; before?: string | null };

// Follow only a contiguous, identity-stable sequence. Keep prior observations
// when a later page fails. Missing pagination metadata cannot prove absence.
async function pages<P extends Page, T extends { id: string }>(
  source: ObservationReader, signal: AbortSignal, schema: z.ZodType<P>, path: string,
  query: Record<string, string>, rows: (p: P) => T[], accept: (row: T) => boolean,
  cursor = false,
) {
  const seen = new Set<string>();
  const records: T[] = [];
  let total: number | undefined;
  const cursors = new Set<string>();
  let next = query;
  for (let n = 0; n < 4; n++) {
    const offset = records.length;
    const r = await observe(source, signal, schema, path, next);
    if (r.state !== "observed") {
      return { state: n ? "incomplete" : "unavailable", reason: r.state, records } as const;
    }
    const page = r.value;
    const wrongStart = cursor ? (!n && page.before != null) : (page.offset ?? 0) !== offset;
    if (wrongStart || (page.total != null && total !== undefined && total !== page.total)) {
      return { state: "incomplete", reason: "pagination_mismatch", records } as const;
    }
    total ??= page.total ?? undefined;
    const values = rows(page);
    if (cursor && n > 0 && !values.length) {
      return { state: "incomplete", reason: "pagination_mismatch", records } as const;
    }
    for (const row of values) {
      if (!accept(row)) return { state: "mismatch", records } as const;
      if (seen.has(row.id)) return { state: "incomplete", reason: "duplicate", records } as const;
      seen.add(row.id);
      records.push(row);
    }
    const more = cursor ? page.after != null : page.more === true;
    if (!more) {
      if (total === undefined ? page.more === false : total === records.length) {
        return { state: "complete", records } as const;
      }
      return { state: "incomplete", reason: "coverage_unknown", records } as const;
    }
    if (!values.length || (total !== undefined && records.length >= total) ||
        (page.after != null && cursors.has(page.after))) {
      return { state: "incomplete", reason: "pagination_mismatch", records } as const;
    }
    if (page.after != null) {
      cursors.add(page.after);
      next = { ...query, after: page.after };
    } else {
      next = { ...query, offset: String(records.length) };
    }
  }
  return { state: "incomplete", reason: "page_limit", records } as const;
}

export async function inspectGrouping(source: ObservationReader, raw: unknown, signal: AbortSignal) {
  const input = GroupingRequest.parse(raw);
  let serviceId: string;
  if ("serviceName" in input) {
    const r = await pages(source, signal, search, "/services", { query: input.serviceName },
      p => p.services, () => true);
    if (r.state === "unavailable") return { state: "service_unavailable", reason: r.reason } as const;
    if (r.state !== "complete") return { state: "service_incomplete", reason: r.reason } as const;
    const matches = r.records.filter(s => s.name === input.serviceName);
    if (matches.length !== 1) {
      return { state: matches.length ? "service_ambiguous" : "no_exact_service" } as const;
    }
    serviceId = matches[0]!.id;
  } else {
    serviceId = input.serviceId;
    const r = await observe(source, signal, z.object({ service }), "/services/" + serviceId);
    if (r.state !== "observed") return { state: "service_unavailable", reason: r.state } as const;
    if (r.value.service.id !== serviceId) return { state: "service_mismatch" } as const;
  }

  return readSettings(source, signal, serviceId, "fixture");
}

// A host binds one service. No fuzzy search and no caller-controlled ID or cursor.
export function restGroupingInspector(source: ObservationReader, scope: unknown) {
  const { id: serviceId, name: serviceName } = service.strict().parse(scope);
  return async (raw: unknown, signal: AbortSignal) => {
    const input = GroupingRequest.options[0].parse(raw);
    if (input.serviceName !== serviceName) return { state: "outside_scope" } as const;
    const r = await observe(source, signal, z.object({ service }), "/services/" + serviceId);
    if (r.state !== "observed") return { state: "service_unavailable", reason: r.state } as const;
    if (r.value.service.id !== serviceId || r.value.service.name !== serviceName) {
      return { state: "service_mismatch" } as const;
    }
    return readSettings(source, signal, serviceId, "rest");
  };
}

async function readSettings(source: ObservationReader, signal: AbortSignal, serviceId: string, format: "fixture" | "rest") {
  const rest = format === "rest";
  const query: Record<string, string> = { "service_ids[]": serviceId };
  if (rest) Object.assign(query, { total: "true", limit: "100" });
  const schema: z.ZodType<Page & { alert_grouping_settings: Setting[] }> =
    rest ? restSettings : settings;
  const list = await pages(source, signal, schema, "/alert_grouping_settings",
    query, p => p.alert_grouping_settings, ref => ref.services.includes(serviceId), rest);
  if (list.state === "unavailable") return { state: "list_unavailable", serviceId, reason: list.reason } as const;
  if (list.state === "mismatch") return { state: "reference_mismatch", serviceId } as const;
  const refs = list.records;
  const settingIds = refs.map(ref => ref.id).sort();
  if (list.state !== "complete") return { state: "list_incomplete", serviceId, settingIds, reason: list.reason } as const;
  if (!refs.length) return { state: "absent", serviceId } as const;
  if (refs.length > 1) return { state: "multiple_settings", serviceId, settingIds } as const;

  const ref = refs[0]!;
  const link = { serviceId, settingId: ref.id };
  const path = "/alert_grouping_settings/" + ref.id;
  if (rest) {
    const r = await observe(source, signal, restDetail, path);
    if (r.state !== "observed") return { state: "detail_unavailable", ...link, reason: r.state } as const;
    const row = r.value.alert_grouping_setting;
    if (row.id !== ref.id || row.type !== ref.type || row.services.length !== ref.services.length ||
        row.services.some((s, i) => s !== ref.services[i])) {
      return { state: "detail_mismatch", ...link } as const;
    }
    if (row.type !== "time") return { state: "strategy_only", ...link, strategy: row.type } as const;
    const seconds = row.config.timeout;
    if (seconds === undefined || (ref.config?.timeout !== undefined && ref.config.timeout !== seconds)) {
      return { state: "detail_mismatch", ...link } as const;
    }
    if (seconds === 0) return { state: "until_resolved", ...link, strategy: row.type } as const;
    return { state: "configured", ...link, strategy: row.type, windowSeconds: seconds } as const;
  }
  const r = await observe(source, signal, detail, path);
  if (r.state !== "observed") return { state: "detail_unavailable", ...link, reason: r.state } as const;
  const setting = r.value.alert_grouping_setting;
  if (setting.service.id !== serviceId || setting.id !== ref.id || setting.type !== ref.type) {
    return { state: "detail_mismatch", ...link } as const;
  }
  return {
    state: "configured", ...link, strategy: setting.type, windowSeconds: setting.config.time_window ?? null,
  } as const;
}
