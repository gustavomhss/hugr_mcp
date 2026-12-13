// Successful observation reports have no numerical decision requirement.
// This boundary is separate from both hugr/1 and its unscored error contract.
import { z } from "zod";

export const OBSERVATION_PROTOCOL = "hugr/observation/1" as const;
export const MAX_OBSERVATION_PAYLOAD_BYTES = 20_000;
const localName = /^[a-zA-Z0-9_.-]{1,128}$/;

export interface ObservationEnvelope<Findings = unknown> {
  protocol: typeof OBSERVATION_PROTOCOL;
  tool: string;
  findings: Findings;
}

export type ObservationFailure =
  | "invalid_configuration"
  | "invalid_envelope"
  | "wrong_tool"
  | "non_json_result"
  | "payload_too_large";

export function observationEnvelopeSchema<F extends z.ZodType>(findings: F) {
  return z.strictObject({
    protocol: z.literal(OBSERVATION_PROTOCOL),
    tool: z.string().regex(localName),
    findings: findings.nonoptional(),
  });
}

const fail = (reason: ObservationFailure) => ({ ok: false as const, reason });
// Inspect the original JSON tree. Parsing it through a record schema first
// would erase literal __proto__ keys before the retention comparison.
function canonical(value: unknown, ancestors = new Set<object>()): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
  if (typeof value !== "object" || ancestors.has(value) || Object.getOwnPropertySymbols(value).length) {
    throw Error("non_json_result");
  }
  const array = Array.isArray(value);
  const prototype = Object.getPrototypeOf(value);
  if (!array && prototype !== Object.prototype && prototype !== null) throw Error("non_json_result");
  const keys = Object.keys(value);
  if (array && (keys.length !== value.length || keys.some((key, index) => key !== String(index)))) {
    throw Error("non_json_result");
  }
  ancestors.add(value);
  try {
    if (array) return "[" + Array.from(value, entry => canonical(entry, ancestors)).join(",") + "]";
    const object = value as Record<string, unknown>;
    return "{" + keys.sort().map(key => JSON.stringify(key) + ":" + canonical(object[key], ancestors)).join(",") + "}";
  } finally {
    ancestors.delete(value);
  }
}

/** Publish a complete, tool-specific observation report without a score.
 * Source availability and interpretation belong to the findings contract.
 * JSON validation must preserve every accepted field and array element; the
 * fixed byte cap covers this object, not its duplicated MCP representations.
 * Failure is atomic and never echoes, truncates or reclassifies the findings.
 */
export function prepareObservationEnvelope<F extends z.ZodType>(
  expectedTool: string,
  raw: unknown,
  findings: F,
) {
  if (!localName.test(expectedTool)) return fail("invalid_configuration");
  let original: string;
  try {
    original = canonical(raw);
  } catch {
    return fail("non_json_result");
  }
  let parsed;
  try {
    parsed = observationEnvelopeSchema(findings).safeParse(raw);
  } catch {
    return fail("invalid_envelope");
  }
  if (!parsed.success) return fail("invalid_envelope");
  if (parsed.data.tool !== expectedTool) return fail("wrong_tool");
  try {
    if (original !== canonical(parsed.data)) return fail("invalid_envelope");
    const json = JSON.stringify(parsed.data);
    // Serialization can invoke a non-enumerable toJSON method. Validate the
    // actual wire value as well as the schema output before publishing either.
    const envelope = JSON.parse(json) as typeof parsed.data;
    if (original !== canonical(envelope)) return fail("invalid_envelope");
    const utf8Bytes = new TextEncoder().encode(json).byteLength;
    if (utf8Bytes > MAX_OBSERVATION_PAYLOAD_BYTES) return fail("payload_too_large");
    // Return the validated JSON tree so subsequent MCP serialization cannot
    // invoke a stateful toJSON method or observe later mutations of the input.
    return { ok: true as const, envelope, json, utf8Bytes };
  } catch {
    return fail("non_json_result");
  }
}
