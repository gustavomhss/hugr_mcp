// Publication boundary for qualified hugr/1 outputs. Imported legacy handlers
// keep their existing representations until explicitly migrated and reviewed.
import { z } from "zod";
import { hugrEnvelopeSchema } from "./schema.js";

export const QUALIFIED_PROTOCOL = "hugr/1" as const;
export const DEFAULT_QUALIFIED_PAYLOAD_BYTES = 20_000;
export const MAX_QUALIFIED_PAYLOAD_BYTES = 65_536;

export type QualificationFailure =
  | "invalid_configuration"
  | "invalid_envelope"
  | "wrong_tool"
  | "invalid_semantics"
  | "non_json_result"
  | "payload_too_large";

const fail = (reason: QualificationFailure) => ({ ok: false as const, reason });
const nonempty = (s: string) => s.trim().length > 0;
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
const finiteNonnegative = (n: number) => Number.isFinite(n) && n >= 0;
const utc = (s: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(s)
  && Number.isFinite(Date.parse(s))
  && new Date(Date.parse(s)).toISOString().replace(".000Z","Z") === s.replace(".000Z","Z");

/** Strict boundary, not a legacy parser, score calculator or evidence generator.
 * Only a reviewed tool may supply a findings schema and an explicit envelope.
 * No provider calls, mutation, execution of recommendations or automatic
 * qualification occurs here. A rejection never echoes the supplied data.
 */
export function prepareQualifiedEnvelope<T extends z.ZodType>(
  expectedTool: string,
  raw: unknown,
  findingsSchema: T,
  maxBytes = DEFAULT_QUALIFIED_PAYLOAD_BYTES,
) {
  if (!/^[a-zA-Z0-9_.-]{1,128}$/.test(expectedTool)
    || !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_QUALIFIED_PAYLOAD_BYTES) {
    return fail("invalid_configuration");
  }

  // Validate the input as JSON before schema processing. Do not silently drop
  // non-JSON values or convert Infinity/NaN into null.
  try {
    if (!z.json().safeParse(raw).success) return fail("non_json_result");
  } catch {
    return fail("non_json_result");
  }
  let parsed;
  try {
    parsed = hugrEnvelopeSchema(findingsSchema).safeParse(raw);
  } catch {
    return fail("invalid_envelope");
  }
  if (!parsed.success) return fail("invalid_envelope");
  const e = parsed.data;
  if (e.tool !== expectedTool) return fail("wrong_tool");
  if (!utc(e.generated_at)
    || !nonempty(e.decision.verdict)
    || !nonempty(e.decision.headline)
    || !nonempty(e.decision.score_semantics)
    || !e.decision.rationale.some(nonempty)
    || !Object.values(e.decision.counts).every(finiteNonnegative)
    || !count(e.memory.runs_seen)
    || !count(e.impact.affected_count)
    || (e.memory.previous_run_at !== null && !utc(e.memory.previous_run_at))
    || !nonempty(e.onset.method)
    || (e.onset.duration_minutes !== null && !finiteNonnegative(e.onset.duration_minutes))
    || (e.onset.first_breach_at !== null && !utc(e.onset.first_breach_at))
    || (e.onset.last_breach_at !== null && !utc(e.onset.last_breach_at))
    || (e.onset.detected && e.onset.first_breach_at === null)
    || (!e.onset.detected && (e.onset.ongoing || e.onset.first_breach_at !== null || e.onset.last_breach_at !== null || e.onset.duration_minutes !== null))
    || (e.onset.first_breach_at !== null && e.onset.last_breach_at !== null
      && Date.parse(e.onset.last_breach_at) < Date.parse(e.onset.first_breach_at))
    || e.join.sources.some(s => !nonempty(s.source) || !count(s.records)
      || (s.latency_ms !== undefined && !finiteNonnegative(s.latency_ms)))
    || e.join.edges.some(s => !count(s.matched) || !count(s.unmatched) || !nonempty(s.key))
    || e.degraded.some(d => !nonempty(d.source) || !nonempty(d.reason) || !nonempty(d.impact)
      || d.confidence_penalty < 0 || d.confidence_penalty > 1)
    || e.next_actions.some((a,i) => a.rank !== i + 1 || !nonempty(a.action) || !nonempty(a.why)
      || (a.expected_score_after !== undefined && (a.expected_score_after < 0 || a.expected_score_after > 100)))
    || (e.impact.estimated_cost_usd !== null && (!finiteNonnegative(e.impact.estimated_cost_usd)
      || e.impact.cost_model === null || !nonempty(e.impact.cost_model.name)
      || !e.impact.cost_model.assumptions.some(nonempty)))
    || !nonempty(e.skill.skill) || !nonempty(e.skill.version) || !nonempty(e.skill.path)) {
    return fail("invalid_semantics");
  }

  // A schema may transform or strip fields. The publication boundary must not
  // silently discard evidence: only a lossless JSON validation is accepted.
  try {
    const rawJson = z.json().parse(raw);
    const checkedJson = z.json().parse(e);
    const canonical = (v: z.output<ReturnType<typeof z.json>>): string => {
      if (v === null || typeof v !== "object") return JSON.stringify(v);
      if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
      return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canonical(v[k]!)).join(",") + "}";
    };
    if (canonical(rawJson) !== canonical(checkedJson)) return fail("invalid_envelope");
    const json = JSON.stringify(checkedJson);
    const utf8Bytes = new TextEncoder().encode(json).byteLength;
    if (utf8Bytes > maxBytes) return fail("payload_too_large");
    return { ok: true as const, envelope: e, json, utf8Bytes };
  } catch {
    return fail("non_json_result");
  }
}
