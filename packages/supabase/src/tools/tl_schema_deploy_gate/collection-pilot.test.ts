import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const args = { scopeAlias: "sample" };
const host = { ...args, capturedAt: 180 };
const source = "fixture:schema_deploy_gate";
const a = { alias: "z", state: "applied" }, b = { alias: "b", state: "confirmed_not_applied" };
const c = { alias: "a", state: "applied" };
const plan = { ...host, source, aliases: ["z", "b", "a"], selectionState: "complete" };
const applications = { ...host, source: "fixture:migration_applications", coverage: "complete", rows: [c, b, a] };
const signal = new AbortController().signal;
function collect(first: unknown, second: unknown = applications) {
  return read({ get: async path => path === source ? first : second }, host, args, signal);
}

it("recomputes the comparison and rejects substituted source, capture and answers", async () => {
  const e = await collect({ ...plan, note: "private-fixture" });
  expect(JSON.stringify(e)).not.toContain("private-fixture");
  expect(review(host, args, e)?.answer).toBe("Execution order unknown. complete selection, applied 2/3, prefix 1, gaps 1, applied after gap 1, unknown 0");
  expect(review(host, args, { ...e, answer: "fake" })).toBeNull();
  expect(review(host, args, { ...e, source: "other" })).toBeNull();
  expect(review(host, args, { ...e, observation: { plan, applications: { ...applications, capturedAt: 181 } } })).toBeNull();
  expect(review({ ...host, capturedAt: 181 }, args, e)).toBeNull();
  expect(review(host, { scopeAlias: "other" }, e)).toBeNull();
});

it("keeps partial and unscored comparisons distinct", async () => {
  const partial = { ...applications, coverage: "partial", rows: [c, a] };
  const missingData = { ...applications, rows: [] };
  expect(review(host, args, await collect(plan, partial))?.answer)
    .toBe("Execution order unknown. partial selection, applied 2/3, prefix 1, gaps 0, applied after gap 0, unknown 1");
  expect(review(host, args, await collect({ ...plan, aliases: ["z"] }, missingData))?.answer)
    .toBe("Execution order unknown. complete selection, applied 0/1, prefix 0, gaps 0, applied after gap 0, unknown 1");
});

it("rejects mismatches and preserves typed failures", async () => {
  const wrong = await collect({ ...plan, scopeAlias: "other" });
  expect(review(host, args, wrong)?.answer).toBe("Execution order unknown. scope_mismatch");
  expect(review(host, args, await collect({ ...plan, source: "other" }))?.answer).toBe("Execution order unknown. malformed");
  const failed = await read({ get: async () => { throw Object.assign(Error(), { reason: "timeout" }); } }, host, args, signal);
  expect(review(host, args, failed)?.answer).toBe("Execution order unknown. timeout");
});

it("checks scope and cancellation before reading", async () => {
  const get = vi.fn(async () => plan);
  await expect(read({ get }, host, { scopeAlias: "other" }, signal)).rejects.toThrow();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it("preserves plan order and distinguishes omissions from explicit negative records under partial coverage", async () => {
  const e = await collect({ ...plan, selectionState: "partial" }, { ...applications, rows: [c, b] });
  expect(review(host, args, e)).toMatchObject({
    answer: "Execution order unknown. partial selection, applied 1/3, prefix 0, gaps 1, applied after gap 1, unknown 1",
    findings: { rows: [
      { alias: "z", state: "unknown" }, { alias: "b", state: "confirmed_not_applied" },
      { alias: "a", state: "applied", afterUnknown: true, afterConfirmedGap: true },
    ] },
  });
});

it("rejects duplicate plan aliases before the second read and duplicate application records", async () => {
  const get = vi.fn(async () => ({ ...plan, aliases: ["z", "z"] }));
  expect(review(host, args, await read({ get }, host, args, signal))?.answer).toBe("Execution order unknown. malformed");
  expect(get).toHaveBeenCalledTimes(1);
  const duplicate = { ...applications, rows: [a, { ...b, alias: a.alias }] };
  expect(review(host, args, await collect(plan, duplicate))?.answer).toBe("Execution order unknown. malformed");
});

it("rejects foreign application records and unexpected aliases on acquisition and review", async () => {
  const e = await collect(plan);
  for (const altered of [{ ...applications, scopeAlias: "other" }, { ...applications, capturedAt: 181 },
    { ...applications, rows: [a, b, c, { ...a, alias: "unexpected" }] }]) {
    expect(review(host, args, await collect(plan, altered))?.answer).toBe("Execution order unknown. scope_mismatch");
    expect(review(host, args, { ...e, observation: { plan, applications: altered } })).toBeNull();
  }
});
