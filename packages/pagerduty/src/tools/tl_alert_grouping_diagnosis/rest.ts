// Minimal projection of AlertGroupingSetting on /alert_grouping_settings.
// The older embedded Service grouping configuration has different units.
import { z } from "zod";

export const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const strategy = z.enum(["time", "intelligent", "content_based", "content_based_intelligent"]);
const membership = z.array(z.object({ id })).min(1).max(1000)
  .transform(rows => rows.map(row => row.id).sort())
  .refine(ids => new Set(ids).size === ids.length);
const reference = z.object({ id, type: strategy, services: membership })
  .refine(row => row.type !== "content_based_intelligent" || row.services.length === 1);
const cursor = z.string().min(1).max(4096).regex(/^\S+$/);
const timeout = z.union([z.literal(0), z.number().int().min(60).max(86400)]);
const config = z.object({ timeout: timeout.optional() });

export const restSettings = z.object({
  alert_grouping_settings: z.array(reference.safeExtend({ config: config.optional() })).max(100),
  total: z.number().int().nonnegative().nullable().optional(),
  after: cursor.nullish(), before: cursor.nullish(),
  // Never accept a legacy offset page as proof of cursor coverage.
  offset: z.never().optional(), more: z.never().optional(),
});

export const restDetail = z.object({
  alert_grouping_setting: reference.safeExtend({ config })
    .refine(row => row.type !== "time" || row.config.timeout !== undefined),
});
