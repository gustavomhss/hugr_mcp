import { describe, expect, it } from "vitest";
import type { LocalTool } from "../src/registry.js";
import { parseCliArgs, selectTools } from "../src/tool-selection.js";

describe("explicit startup arguments", () => {
  it("keeps no-argument serving and the global catalog command distinct", () => {
    expect(parseCliArgs([])).toEqual({ mode: "serve" });
    expect(parseCliArgs(["--catalog"])).toEqual({ mode: "catalog" });
  });

  it("accepts repeated exact names without changing the argument array", () => {
    const args = Object.freeze(["--tool", "stripe_snapshot", "--tool", "vercel_snapshot"]);
    expect(parseCliArgs(args)).toEqual({ mode: "serve", names: ["stripe_snapshot", "vercel_snapshot"] });
    expect(args).toEqual(["--tool", "stripe_snapshot", "--tool", "vercel_snapshot"]);
  });

  it.each([
    ["--tool"], ["--tool", ""], ["--tool", " "], ["--tool", "stripe_snapshot", "--tool"],
    ["--tool", "stripe_snapshot", "--tool", "stripe_snapshot"],
    ["--catalog", "--tool", "stripe_snapshot"], ["--tool", "stripe_snapshot", "--catalog"],
    ["--catalog", "--catalog"], ["--tool", "--catalog"], ["--help"], ["stripe_snapshot"],
    ["--tool=stripe_snapshot"], ["--tool", "stripe_*"], ["--tool", "stripe?"],
    ["--tool", "stripe_snapshot,vercel_snapshot"], ["--tool", "stripe_snapshot", "--unknown", "value"],
  ])("rejects unsupported argument sequence %j", (...args: string[]) => {
    expect(() => parseCliArgs(args)).toThrow("invalid CLI arguments");
  });
});

function fixtureRegistry(): ReadonlyMap<string, LocalTool> {
  return new Map(["alpha_snapshot", "beta_snapshot", "gamma_snapshot"].map(name => [name, {
    id: `fixture/${name}`,
    descriptor: {
      name, description: `Complete descriptor for ${name}`,
      inputSchema: { type: "object", properties: { observation: { type: "string" } } },
      outputSchema: { type: "object", properties: { findings: { type: "array", items: { type: "string" } } } },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    invoke: async () => ({ content: [] }),
  } satisfies LocalTool]));
}

describe("qualified tool selection", () => {
  it("preserves the complete registry when no selection is supplied", () => {
    const registry = fixtureRegistry();
    expect(selectTools(registry)).toBe(registry);
  });

  it("keeps canonical order and original descriptors without mutating the full registry", () => {
    const registry = fixtureRegistry();
    const before = [...registry];
    const descriptorsBefore = JSON.stringify([...registry.values()].map(tool => tool.descriptor));
    const selected = selectTools(registry, Object.freeze(["gamma_snapshot", "alpha_snapshot"]));
    expect([...selected.keys()]).toEqual(["alpha_snapshot", "gamma_snapshot"]);
    expect(selected.get("alpha_snapshot")).toBe(registry.get("alpha_snapshot"));
    expect(selected.get("gamma_snapshot")?.descriptor).toBe(registry.get("gamma_snapshot")?.descriptor);
    expect(selected.has("beta_snapshot")).toBe(false);
    expect([...registry]).toEqual(before);
    expect(JSON.stringify([...registry.values()].map(tool => tool.descriptor))).toBe(descriptorsBefore);
  });

  it.each([
    [], ["unknown_snapshot"], ["alpha"], ["alpha_*"], ["Alpha_snapshot"],
    ["alpha_snapshot", "unknown_snapshot"], ["alpha_snapshot", "alpha_snapshot"],
  ])("rejects an invalid selection %j without changing the registry", (...names: string[]) => {
    const registry = fixtureRegistry();
    const before = [...registry];
    expect(() => selectTools(registry, names)).toThrow("invalid tool selection");
    expect([...registry]).toEqual(before);
  });
});
