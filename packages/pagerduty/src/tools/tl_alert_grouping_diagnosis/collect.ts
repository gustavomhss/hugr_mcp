// Isolated read pilot. A grouping setting is independent of the alert-count snapshot.
import { z } from "zod";
import { observe, type ObservationReader } from "@hugr/kernel/ports";

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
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
  alert_grouping_settings: z.array(reference).max(100), more: z.boolean().optional(),
  total: z.number().int().nonnegative().nullable().optional(), offset: z.number().int().nonnegative().optional(),
});
const detail = z.object({
  alert_grouping_setting: reference.extend({
    config: z.object({ time_window: z.number().int().nonnegative().nullable().optional() }),
  }),
});

type Page = { total?: number | null; more?: boolean; offset?: number };

// Follow only a contiguous, identity-stable sequence. Keep prior observations
// when a later page fails. Missing pagination metadata cannot prove absence.
async function pages<P extends Page, T extends { id: string }>(
  source: ObservationReader, signal: AbortSignal, schema: z.ZodType<P>, path: string,
  query: Record<string, string>, rows: (p: P) => T[], accept: (row: T) => boolean,
) {
  const seen = new Set<string>();
  const records: T[] = [];
  let total: number | undefined;
  for (let n = 0; n < 4; n++) {
    const offset = records.length;
    const r = await observe(source, signal, schema, path, n ? { ...query, offset: String(offset) } : query);
    if (r.state !== "observed") {
      return { state: n ? "incomplete" : "unavailable", reason: r.state, records } as const;
    }
    const page = r.value;
    if ((page.offset ?? 0) !== offset || (page.total != null && total !== undefined && total !== page.total)) {
      return { state: "incomplete", reason: "pagination_mismatch", records } as const;
    }
    total ??= page.total ?? undefined;
    const values = rows(page);
    for (const row of values) {
      if (!accept(row)) return { state: "mismatch", records } as const;
      if (seen.has(row.id)) return { state: "incomplete", reason: "duplicate", records } as const;
      seen.add(row.id);
      records.push(row);
    }
    if (page.more !== true) {
      if (total === undefined ? page.more === false : total === records.length) {
        return { state: "complete", records } as const;
      }
      return { state: "incomplete", reason: "coverage_unknown", records } as const;
    }
    if (!values.length || (total !== undefined && records.length >= total)) {
      return { state: "incomplete", reason: "pagination_mismatch", records } as const;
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

  const list = await pages(source, signal, settings, "/alert_grouping_settings",
    { "service_ids[]": serviceId }, p => p.alert_grouping_settings, ref => ref.service.id === serviceId);
  if (list.state === "unavailable") return { state: "list_unavailable", serviceId, reason: list.reason } as const;
  if (list.state === "mismatch") return { state: "reference_mismatch", serviceId } as const;
  const refs = list.records;
  const settingIds = refs.map(ref => ref.id).sort();
  if (list.state !== "complete") return { state: "list_incomplete", serviceId, settingIds, reason: list.reason } as const;
  if (!refs.length) return { state: "absent", serviceId } as const;
  if (refs.length > 1) return { state: "multiple_settings", serviceId, settingIds } as const;

  const ref = refs[0]!;
  const link = { serviceId, settingId: ref.id };
  const r = await observe(source, signal, detail, "/alert_grouping_settings/" + ref.id);
  if (r.state !== "observed") return { state: "detail_unavailable", ...link, reason: r.state } as const;
  const setting = r.value.alert_grouping_setting;
  if (setting.service.id !== serviceId || setting.id !== ref.id || setting.type !== ref.type) {
    return { state: "detail_mismatch", ...link } as const;
  }
  return {
    state: "configured", ...link, strategy: setting.type, windowSeconds: setting.config.time_window ?? null,
  } as const;
}
