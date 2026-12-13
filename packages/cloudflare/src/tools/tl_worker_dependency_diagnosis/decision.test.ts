import { expect, it } from "vitest";
import { input, source, analyze, answer } from "./decision.js";
const q = input.parse({ worker: "api", version: "v2", environment: "prod" });
const test = { kind: "d1", id: "test" }, live = { kind: "d1", id: "live" };
const bind = (target: typeof test) => ({ name: "db", target });
const found = (requested: typeof test) => ({ requested, outcome: "found", returned: requested });
function run(overrides = {}) {
  const d = source.parse({ ...q, account: "a", manifestComplete: true, approvalsComplete: true, lookupsComplete: true,
    manifest: [bind(test)], approvals: [bind(live)], lookups: [found(test)], ...overrides });
  return answer.parse(analyze(q, d));
}
it("separates binding drift from existence and prevents a KV join to D1", () => {
  expect(run()).toMatchObject({ decision: "discrepancy", bindings: [{ mapping: "divergent", identity: "verified" }] });
  expect(run({ approvals: [bind(test)], lookups: [found({ ...test, kind: "kv" })] }).decision).toBe("inconclusive");
  expect(run({ approvals: [bind(test)], lookups: [found(test), found(test)] }).decision).toBe("verified");
});
it("handles conflicts, partial lists, confirmed absence and scope", () => {
  expect(run({ manifest: [bind(test), bind(live)] }).bindings[0]?.mapping).toBe("conflict");
  expect(run({ lookups: [found(test), { ...found(test), returned: live }] }).bindings[0]?.identity).toBe("conflict");
  expect(run({ manifest: [], manifestComplete: false }).bindings[0]?.mapping).toBe("unknown");
  expect(run({ manifest: [] }).bindings[0]?.mapping).toBe("undeclared");
  expect(run({ version: "v3" }).bindings).toEqual([]);
  expect(run({ manifest: [], approvals: [] }).decision).toBe("empty");
  expect(() => run({ lookups: [{ ...found(test), returned: null }] })).toThrow();
});
