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

function complete(page: { total?: number | null; more?: boolean; offset?: number }, count: number) {
  return (page.offset ?? 0) === 0 && page.more !== true
    && (page.total == null ? page.more === false : page.total === count);
}

export async function inspectGrouping(source: ObservationReader, raw: unknown, signal: AbortSignal) {
  const input = GroupingRequest.parse(raw);
  let serviceId: string;
  if ("serviceName" in input) {
    const r = await observe(source, signal, search, "/services", { query: input.serviceName });
    if (r.state !== "observed") return { state: "service_unavailable", reason: r.state } as const;
    const page = r.value;
    if (!complete(page, page.services.length)) return { state: "service_incomplete" } as const;
    const matches = page.services.filter(s => s.name === input.serviceName);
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

  const list = await observe(source, signal, settings, "/alert_grouping_settings", { "service_ids[]": serviceId });
  if (list.state !== "observed") return { state: "list_unavailable", serviceId, reason: list.state } as const;
  const refs = list.value.alert_grouping_settings;
  if (refs.some(ref => ref.service.id !== serviceId)) return { state: "reference_mismatch", serviceId } as const;
  const settingIds = refs.map(ref => ref.id).sort();
  if (!complete(list.value, refs.length)) return { state: "list_incomplete", serviceId, settingIds } as const;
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
