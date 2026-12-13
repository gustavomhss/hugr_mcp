import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  MAX_OBSERVATION_PAYLOAD_BYTES, OBSERVATION_PROTOCOL,
  observationEnvelopeSchema, prepareObservationEnvelope,
} from "../../src/protocol/observation.js";

const name = "fixture_observation";
const findingsSchema = z.strictObject({
  state: z.enum(["observed", "unavailable"]),
  rows: z.array(z.strictObject({ id: z.string(), value: z.number().nullable() })),
  reason: z.string().nullable(),
});
const findings = { state: "observed", rows: [{ id: "A", value: 0 }, { id: "B", value: null }], reason: null };
const envelope = (value: unknown = findings) => ({ protocol: OBSERVATION_PROTOCOL, tool: name, findings: value });

describe("successful observation publication", () => {
  it("retains complete findings and explicit source gaps without invented decision fields", () => {
    for (const value of [findings, { state: "unavailable", rows: [], reason: "access_denied" }]) {
      const raw = envelope(value);
      const result = prepareObservationEnvelope(name, raw, findingsSchema);
      expect(result.ok).toBe(true);
      if (!result.ok) throw Error(result.reason);
      expect(result.envelope).toEqual(raw);
      expect(JSON.parse(result.json)).toEqual(raw);
      expect(result.utf8Bytes).toBe(Buffer.byteLength(result.json, "utf8"));
      expect(Object.keys(result.envelope).sort()).toEqual(["findings", "protocol", "tool"]);
      expect(raw.findings).toBe(value);
    }
  });

  it("advertises one closed object with a required, specific findings schema", () => {
    const schema = z.toJSONSchema(observationEnvelopeSchema(findingsSchema), { io: "output" });
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(["protocol", "tool", "findings"]);
    expect(schema.properties?.protocol).toMatchObject({ const: OBSERVATION_PROTOCOL });
    expect(schema.properties?.findings).toMatchObject({ type: "object", additionalProperties: false });
    const optional = observationEnvelopeSchema(findingsSchema.optional());
    expect(z.toJSONSchema(optional, { io: "output" }).required).toContain("findings");
    expect(optional.safeParse({ protocol: OBSERVATION_PROTOCOL, tool: name }).success).toBe(false);
  });

  it("rejects an unexpected identity, protocol, or outer field", () => {
    expect(prepareObservationEnvelope(name, { ...envelope(), tool: "different" }, findingsSchema))
      .toEqual({ ok: false, reason: "wrong_tool" });
    for (const patch of [
      { protocol: "hugr/1" }, { protocol: "hugr/unscored/1" }, { tool: "invalid name" },
      { error: "insufficient_evidence" }, { decision: { score: 0 } }, { score: 0 },
      { generated_at: "2026-01-01T00:00:00Z" }, { extra: "private" },
    ]) {
      expect(prepareObservationEnvelope(name, { ...envelope(), ...patch }, findingsSchema))
        .toEqual({ ok: false, reason: "invalid_envelope" });
    }
    for (const invalid of ["", "invalid name", "a".repeat(129)]) {
      expect(prepareObservationEnvelope(invalid, envelope(), findingsSchema))
        .toEqual({ ok: false, reason: "invalid_configuration" });
    }
  });

  it("rejects malformed or missing findings without echoing supplied values", () => {
    for (const raw of [
      { protocol: OBSERVATION_PROTOCOL, tool: name },
      envelope({ ...findings, rows: [{ id: "private", value: "0" }] }),
      envelope({ ...findings, extra: "private" }),
      envelope(null),
    ]) {
      const result = prepareObservationEnvelope(name, raw, findingsSchema);
      expect(result).toEqual({ ok: false, reason: "invalid_envelope" });
      expect(JSON.stringify(result)).not.toContain("private");
    }
  });

  it("rejects schema stripping, coercion and array reordering while accepting object key order", () => {
    expect(prepareObservationEnvelope(name, envelope({ known: 0, extra: "evidence" }), z.object({ known: z.number() })))
      .toEqual({ ok: false, reason: "invalid_envelope" });
    expect(prepareObservationEnvelope(name, envelope({ known: "0" }), z.object({ known: z.coerce.number() })))
      .toEqual({ ok: false, reason: "invalid_envelope" });
    expect(prepareObservationEnvelope(name, envelope({ rows: [2, 1] }),
      z.object({ rows: z.array(z.number()).transform(rows => [...rows].sort()) })))
      .toEqual({ ok: false, reason: "invalid_envelope" });
    const reordered = { reason: null, rows: [{ value: 0, id: "A" }, { value: null, id: "B" }], state: "observed" };
    expect(prepareObservationEnvelope(name, envelope(reordered), findingsSchema).ok).toBe(true);
  });

  it("detects literal __proto__ evidence removed by record and strict object schemas", () => {
    const record = JSON.parse('{"values":{"__proto__":"accepted evidence","normal":"retained"}}');
    const raw = envelope(record);
    expect(prepareObservationEnvelope(name, raw, z.strictObject({ values: z.record(z.string(), z.string()) })))
      .toEqual({ ok: false, reason: "invalid_envelope" });
    expect(Object.hasOwn(record.values, "__proto__")).toBe(true);
    expect(record.values.__proto__).toBe("accepted evidence");
    const extra = JSON.parse('{"protocol":"hugr/observation/1","tool":"fixture_observation","findings":{"known":0,"__proto__":"nested evidence"},"__proto__":"outer evidence"}');
    expect(prepareObservationEnvelope(name, extra, z.strictObject({ known: z.number() })))
      .toEqual({ ok: false, reason: "invalid_envelope" });
    expect(Object.hasOwn(extra, "__proto__")).toBe(true);
    expect(Object.hasOwn(extra.findings, "__proto__")).toBe(true);
  });

  it("validates non-JSON values under __proto__ before any schema can discard the key", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    for (const value of [undefined, NaN, Infinity, 1n, () => 0, Symbol("x"), new Date("2026-01-01T00:00:00Z"), cycle]) {
      const values = JSON.parse('{"__proto__":"replace this value","normal":"retained"}');
      Object.defineProperty(values, "__proto__", { value, enumerable: true, writable: true, configurable: true });
      expect(prepareObservationEnvelope(name, envelope({ values }), z.strictObject({ values: z.record(z.string(), z.unknown()) })))
        .toEqual({ ok: false, reason: "non_json_result" });
    }
  });

  it("keeps literal __proto__ data when the findings validator preserves it", () => {
    const value = JSON.parse('{"__proto__":"accepted evidence","normal":"retained"}');
    const result = prepareObservationEnvelope(name, envelope(value), z.unknown());
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.reason);
    expect(result.envelope).toEqual(envelope(value));
    expect(JSON.parse(result.json)).toEqual(envelope(value));
    expect(Object.hasOwn(JSON.parse(result.json).findings, "__proto__")).toBe(true);
  });

  it("rejects evidence changed by a non-enumerable toJSON method during serialization", () => {
    const value = { known: 0 };
    Object.defineProperty(value, "toJSON", { value: () => ({ other: 1 }) });
    expect(Object.keys(value)).toEqual(["known"]);
    expect(prepareObservationEnvelope(name, envelope(value), z.unknown()))
      .toEqual({ ok: false, reason: "invalid_envelope" });
    expect(value.known).toBe(0);
  });

  it("publishes a stable JSON tree when later serialization or input mutation could change the source", () => {
    let serializations = 0;
    const value = { known: 0 };
    Object.defineProperty(value, "toJSON", { value: () => ++serializations === 1 ? { known: 0 } : { other: 1 } });
    const result = prepareObservationEnvelope(name, envelope(value), z.unknown());
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.reason);
    value.known = 99;
    expect(result.envelope).toEqual(envelope({ known: 0 }));
    expect(JSON.parse(JSON.stringify(result.envelope))).toEqual(JSON.parse(result.json));
    expect(serializations).toBe(1);
  });

  it("rejects non-JSON input and schema output without silent serialization changes", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    for (const value of [NaN, Infinity, undefined, 1n, new Date("2026-01-01T00:00:00Z"), () => 0, Symbol("x"), cycle]) {
      expect(prepareObservationEnvelope(name, { protocol: OBSERVATION_PROTOCOL, tool: name, findings: value }, z.unknown()))
        .toEqual({ ok: false, reason: "non_json_result" });
    }
    expect(prepareObservationEnvelope(name, envelope("valid input"), z.string().transform(() => new Date("2026-01-01T00:00:00Z"))))
      .toEqual({ ok: false, reason: "non_json_result" });
    expect(prepareObservationEnvelope(name, envelope("valid input"), z.string().transform(() => undefined)))
      .toEqual({ ok: false, reason: "invalid_envelope" });
  });

  it("contains exceptions from a findings validator", () => {
    const throwing = z.string().refine(() => { throw Error("private schema detail"); });
    expect(prepareObservationEnvelope(name, envelope("observed"), throwing))
      .toEqual({ ok: false, reason: "invalid_envelope" });
  });

  it("accepts exactly 20,000 UTF-8 bytes and rejects 20,001 atomically", () => {
    const schema = z.strictObject({ note: z.string() });
    const remaining = MAX_OBSERVATION_PAYLOAD_BYTES - Buffer.byteLength(JSON.stringify(envelope({ note: "" })), "utf8");
    const note = "é".repeat(Math.floor(remaining / 2)) + (remaining % 2 ? "a" : "");
    const raw = envelope({ note });
    const result = prepareObservationEnvelope(name, raw, schema);
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.reason);
    expect(result.utf8Bytes).toBe(20_000);
    expect(result.utf8Bytes).toBeGreaterThan(result.json.length);
    expect(result.envelope).toEqual(raw);
    const oversized = envelope({ note: note + "a" });
    expect(Buffer.byteLength(JSON.stringify(oversized), "utf8")).toBe(20_001);
    expect(prepareObservationEnvelope(name, oversized, schema))
      .toEqual({ ok: false, reason: "payload_too_large" });
    expect(oversized.findings).toEqual({ note: note + "a" });
  });
});
