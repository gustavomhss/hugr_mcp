import { describe, expect, it } from "vitest";
import { z } from "zod";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv";
import { OBSERVATION_PROTOCOL } from "@hugr-datadog/shared/protocol/observation";
import { defineObservationTool } from "../src/observation-tool.js";
import { errorResult, LocalToolFailure, UnscoredSnapshotFailure, type LocalTool } from "../src/registry.js";
import { createLocalServer } from "../src/server.js";
import type { ResultTextMode } from "../src/result-text.js";

const name = "fixture_observation";
const input = z.strictObject({ resource: z.string().min(1) });
const schema = z.strictObject({
  state: z.enum(["observed", "unavailable"]),
  records: z.array(z.strictObject({ id: z.string(), value: z.number().nullable() })),
});
const findings = { state: "observed", records: [{ id: "A", value: 0 }, { id: "B", value: null }] };
const config = {
  id: "fixture/observation", name, description: "Synthetic observation test only.", input, findings: schema,
};
const envelope = (value: unknown = findings) => ({ protocol: OBSERVATION_PROTOCOL, tool: name, findings: value });
const signal = () => new AbortController().signal;
const makeTool = (run: (args: z.output<typeof input>, signal: AbortSignal) => Promise<unknown>) =>
  defineObservationTool({ ...config, run });

async function throughClient<T>(
  tool: LocalTool, fn: (client: Client) => Promise<T>, textMode: ResultTextMode = "json", timeoutMs = 1000,
) {
  const server = createLocalServer(new Map([[name, tool]]), { timeoutMs, textMode });
  const client = new Client({ name: "observation-contract-test", version: "0.1.0" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(st);
    await client.connect(ct);
    // Discovery installs the pinned client's output validator before invocation.
    const first = await client.listTools();
    const second = await client.listTools();
    expect(second).toEqual(first);
    expect(first.tools).toEqual([tool.descriptor]);
    return await fn(client);
  } finally {
    await client.close();
    await server.close();
  }
}

describe("isolated observation tool", () => {
  it("requires explicit identity and object input and fixes read-only source annotations", () => {
    const tool = makeTool(async () => findings);
    expect(tool.descriptor.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: true });
    expect(tool.descriptor.outputSchema).toMatchObject({
      type: "object", additionalProperties: false,
      properties: { protocol: { const: OBSERVATION_PROTOCOL } },
    });
    for (const patch of [{ id: "invalid" }, { name: "invalid name" }, { description: " " }]) {
      expect(() => defineObservationTool({ ...config, ...patch, run: async () => findings }))
        .toThrow("invalid observation tool definition");
    }
    expect(() => defineObservationTool({ ...config, input: z.string(), run: async () => findings }))
      .toThrow("object schema required");
  });

  it("passes validated input and cancellation signal and publishes a runtime-owned wrapper", async () => {
    const abortSignal = signal();
    let calls = 0;
    const tool = makeTool(async (args, observedSignal) => {
      calls++;
      expect(args).toEqual({ resource: "A" });
      expect(observedSignal).toBe(abortSignal);
      return findings;
    });
    expect(await tool.invoke({ resource: "A" }, abortSignal)).toEqual({
      content: [{ type: "text", text: JSON.stringify(envelope()) }], structuredContent: envelope(),
    });
    expect(calls).toBe(1);
  });

  it.each(["json", "summary"] as const)("preserves complete successful observations through the SDK in %s mode", async mode => {
    for (const value of [findings, { state: "unavailable", records: [] }]) {
      const tool = makeTool(async () => value);
      await throughClient(tool, async client => {
        const result = CallToolResultSchema.parse(await client.callTool({ name, arguments: { resource: "A" } }));
        expect(result).toEqual({
          content: [{ type: "text", text: JSON.stringify(envelope(value)) }], structuredContent: envelope(value),
        });
        expect(result).not.toHaveProperty("isError");
        expect(result.structuredContent).not.toHaveProperty("decision");
        expect(result.structuredContent).not.toHaveProperty("error");
      }, mode);
    }
  });

  it("advertises constraints that reject old envelopes and malformed findings", () => {
    const tool = makeTool(async () => findings);
    const validate = new AjvJsonSchemaValidator().getValidator(tool.descriptor.outputSchema!);
    expect(validate(envelope()).valid).toBe(true);
    for (const raw of [
      { ...envelope(), protocol: "hugr/1" }, { ...envelope(), protocol: "hugr/unscored/1" },
      { ...envelope(), error: "insufficient_evidence" }, { ...envelope(), decision: { score: 0 } },
      envelope({ ...findings, records: [{ id: "A", value: "0" }] }),
      envelope({ ...findings, extra: "private" }),
      { protocol: OBSERVATION_PROTOCOL, tool: name },
    ]) expect(validate(raw).valid).toBe(false);
  });

  it("rejects invalid input before running the handler", async () => {
    let calls = 0;
    const tool = makeTool(async () => { calls++; return findings; });
    for (const raw of [{}, { resource: "" }, { resource: "A", private: true }]) {
      expect(await tool.invoke(raw, signal())).toEqual(errorResult("invalid_arguments"));
    }
    expect(calls).toBe(0);
    const throwing = defineObservationTool({ ...config,
      input: input.refine(() => { throw Error("private validator text"); }),
      run: async () => { calls++; return findings; },
    });
    expect(await throwing.invoke({ resource: "A" }, signal())).toEqual(errorResult("invalid_arguments"));
    expect(calls).toBe(0);
  });

  it("propagates only not_configured and does not turn exceptions into evidence", async () => {
    for (const [failure, code] of [
      [new LocalToolFailure("not_configured"), "not_configured"],
      [new LocalToolFailure("insufficient_evidence"), "tool_failed"],
      [new UnscoredSnapshotFailure(findings), "tool_failed"],
      [new Error("private provider text"), "tool_failed"],
    ] as const) {
      const tool = makeTool(async () => { throw failure; });
      expect(await tool.invoke({ resource: "A" }, signal())).toEqual(errorResult(code));
    }
  });

  it("rejects invalid, non-JSON and stripped findings instead of publishing partial evidence", async () => {
    for (const [value, code] of [
      [{ ...findings, records: [{ id: "private", value: "0" }] }, "invalid_envelope"],
      [{ ...findings, private: true }, "invalid_envelope"],
      [{ ...findings, records: [{ id: "A", value: NaN }] }, "non_json_result"],
      [JSON.parse('{"state":"observed","records":[],"__proto__":"private evidence"}'), "invalid_envelope"],
    ] as const) {
      expect(await makeTool(async () => value).invoke({ resource: "A" }, signal())).toEqual(errorResult(code));
    }
    const stripping = defineObservationTool({ ...config, findings: z.object({ known: z.number() }),
      run: async () => ({ known: 0, extra: "retained evidence" }),
    });
    expect(await stripping.invoke({ resource: "A" }, signal())).toEqual(errorResult("invalid_envelope"));
  });

  it("publishes 20,000 canonical UTF-8 bytes despite transport duplication and rejects 20,001", async () => {
    const remaining = 20_000 - Buffer.byteLength(JSON.stringify(envelope({ note: "" })), "utf8");
    const note = "é".repeat(Math.floor(remaining / 2)) + (remaining % 2 ? "a" : "");
    const bounded = (value: string) => defineObservationTool({ ...config,
      findings: z.strictObject({ note: z.string() }), run: async () => ({ note: value }),
    });
    const result = await bounded(note).invoke({ resource: "A" }, signal());
    expect(result.isError).not.toBe(true);
    expect(Buffer.byteLength(JSON.stringify(result.structuredContent), "utf8")).toBe(20_000);
    expect(Buffer.byteLength(JSON.stringify(result), "utf8")).toBeGreaterThan(40_000);
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(result.structuredContent) }]);
    expect(await bounded(note + "a").invoke({ resource: "A" }, signal())).toEqual(errorResult("payload_too_large"));
  });

  it("preserves cancellation before a handler, after success and after a classified failure", async () => {
    let calls = 0;
    const cancelled = new AbortController();
    cancelled.abort();
    const before = makeTool(async () => { calls++; return findings; });
    expect(await before.invoke({ resource: "A" }, cancelled.signal)).toEqual(errorResult("cancelled"));
    expect(calls).toBe(0);
    for (const fail of [false, true]) {
      const controller = new AbortController();
      const late = makeTool(async () => {
        controller.abort();
        if (fail) throw new LocalToolFailure("not_configured");
        return findings;
      });
      expect(await late.invoke({ resource: "A" }, controller.signal)).toEqual(errorResult("cancelled"));
    }
  });

  it("retains runtime timeout precedence over late successful observations", async () => {
    const late = makeTool(async (_input, abortSignal) => {
      await new Promise<void>(resolve => {
        if (abortSignal.aborted) resolve();
        else abortSignal.addEventListener("abort", () => resolve(), { once: true });
      });
      return findings;
    });
    await throughClient(late, async client => {
      expect(await client.callTool({ name, arguments: { resource: "A" } })).toEqual(errorResult("timeout"));
    }, "json", 20);
  });
});
