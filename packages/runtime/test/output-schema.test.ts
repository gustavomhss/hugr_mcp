import { expect, it } from "vitest";
import { z } from "zod";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv";
import { hugrEnvelopeSchema } from "@hugr-datadog/shared/protocol";
import { fixtureEnvelope, fixtureFindings, fixtureName, fixtureId, fixtureInput } from "./fixture.js";
import { unscoredEvidenceSchema, UNSCORED_PROTOCOL } from "../src/unscored-evidence.js";
import { outputSchema } from "../src/output-schema.js";
import { defineLocalTool } from "../src/registry.js";

const wire = (value: unknown) => JSON.parse(JSON.stringify(value));
function original(findings: z.ZodType) {
  return wire({ type: "object", anyOf: [
    z.toJSONSchema(hugrEnvelopeSchema(findings), { io: "output" }),
    z.toJSONSchema(unscoredEvidenceSchema(findings), { io: "output" }),
  ] });
}

it("reconstructs both original closed schemas from the shared required findings", () => {
  for (const findings of [
    fixtureFindings, z.strictObject({ rows: z.array(z.object({ detail: z.string().nullable() })) }),
    z.object({ optional: z.string().optional(), timestamp: z.number().int() }).refine(() => true),
  ]) {
    const { $id, properties, ...expanded } = wire(outputSchema(findings, true));
    expect($id).toMatch(/^urn:hugr:output:sha256:[a-f0-9]{64}$/);
    for (const branch of expanded.anyOf) {
      expect(branch.properties.findings).toEqual({});
      expect(branch.required).toContain("findings");
      expect(branch.additionalProperties).toBe(false);
      branch.properties.findings = properties.findings;
    }
    expect(expanded).toEqual(original(findings));
  }
});

it("keeps optional, resource-bearing and scored-only schemas on their original paths", () => {
  for (const findings of [
    fixtureFindings.optional(), z.string(), fixtureFindings.meta({ $id: "urn:example:fixture" }),
    z.object({ values: z.array(z.object({ x: z.number() }).meta({ $anchor: "row" })) }),
  ]) expect(wire(outputSchema(findings, true))).toEqual(original(findings));
  expect(wire(outputSchema(fixtureFindings, false))).toEqual(original(fixtureFindings).anyOf[0]);
});

it("retains SDK checks on both outcomes after rediscovery and invalidates changed constraints", () => {
  const provider = new AjvJsonSchemaValidator();
  const schema = wire(outputSchema(fixtureFindings, true));
  const changed = wire(outputSchema(fixtureFindings.extend({ mean: z.number().max(1) }), true));
  expect(wire(outputSchema(fixtureFindings, true)).$id).toBe(schema.$id);
  expect(changed.$id).not.toBe(schema.$id);
  const scored = fixtureEnvelope({ samples: [10] });
  const unscored = { protocol: UNSCORED_PROTOCOL, tool: fixtureName,
    error: "insufficient_evidence", findings: scored.findings };
  const legacy = provider.getValidator(original(fixtureFindings));
  const first = provider.getValidator(schema);
  const repeat = provider.getValidator(wire(schema));
  const stricter = provider.getValidator(changed);
  for (const result of [scored, unscored]) {
    for (const validate of [legacy, first, repeat]) {
      expect(validate(result).valid).toBe(true);
      for (const findings of [null, undefined, {}, { ...scored.findings, extra: 1 },
        { ...scored.findings, mean: "10" }, { samples: ["wrong"], mean: 10 }]) {
        expect(validate(wire({ ...result, findings })).valid).toBe(false);
      }
      expect(validate({ ...result, stray: true }).valid).toBe(false);
      expect(validate({ ...result, protocol: "other" }).valid).toBe(false);
    }
    expect(stricter(result).valid).toBe(false);
  }
  expect(repeat({ ...scored, decision: { ...scored.decision, score: 101 } }).valid).toBe(false);
  expect(repeat({ ...unscored, decision: scored.decision }).valid).toBe(false);
});

it("keeps individual descriptors independent even when they share the same contract", () => {
  const make = () => defineLocalTool({ id: fixtureId, name: fixtureName, description: "Fixture",
    input: fixtureInput, findings: fixtureFindings, unscoredEvidence: true, openWorld: false,
    run: async input => fixtureEnvelope(input) }).descriptor.outputSchema!;
  const a = make(), b = make();
  expect(a).toEqual(b);
  expect(a.anyOf).not.toBe(b.anyOf);
  expect(a.properties).not.toBe(b.properties);
});
