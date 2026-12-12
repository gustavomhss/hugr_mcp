// An intentionally strong scripted control can batch independent reads whose
// keys are known up front. No production path accepts arbitrary read plans.
import { ToolSchema } from "@modelcontextprotocol/sdk/types.js";
import { expect, it } from "vitest";
import { z } from "zod";
import { inspectChecks, selection as checksInput } from "@hugr/vercel/checks-read-pilot";
import { inspectRelease, selection as releaseInput } from "@hugr/sentry/release-read-pilot";
import { inspectChain, selection as chainInput } from "@hugr/stripe/issuing-chain-read-pilot";
import type { LocalTool } from "../../src/registry.js";
import { measure } from "./grouping-control.js";
import { ReadFailure, replay, type Read } from "./replay.js";

const request = z.strictObject({ path: z.string(), query: z.record(z.string(), z.string()).optional() });
const operations = z.strictObject({ reads: z.array(request).min(1).max(3) });
type Fetch = (...reads: z.infer<typeof request>[]) => Promise<unknown[]>;
type Source = ReturnType<typeof replay>;
type Trial = {
  name: string;
  input: Record<string, unknown>;
  schema: z.ZodType;
  reads: Read[];
  batches: number;
  expected: string;
  conventional: (fetch: Fetch) => Promise<string>;
  inspect: (r: Source, raw: unknown, signal: AbortSignal) => Promise<unknown>;
  project: (result: unknown) => string;
};

function fixture(name: string, schema: z.ZodType,
  run: (raw: unknown, signal: AbortSignal) => Promise<unknown>): LocalTool {
  return {
    id: "fixture/" + name,
    descriptor: ToolSchema.parse({
      name, description: "Synthetic " + name,
      inputSchema: { ...z.toJSONSchema(schema, { io: "input" }), type: "object" },
    }),
    async invoke(raw, signal) {
      const value = await run(schema.parse(raw), signal);
      return { content: [{ type: "text", text: JSON.stringify(value) }] };
    },
  };
}

async function compare(t: Trial) {
  const metrics = [];
  for (const mode of ["single", "batch", "composite"] as const) {
    const source = replay(t.reads);
    const tool = mode === "composite"
      ? fixture("inspect_" + t.name.split("_")[0], t.schema, (raw, signal) => t.inspect(source, raw, signal))
      : fixture("fixture_" + mode, mode === "single" ? request : operations, async raw => {
        const reads = mode === "single" ? [request.parse(raw)] : operations.parse(raw).reads;
        return Promise.all(reads.map(async ({ path, query }) => {
          try { return await source.get(path, query); }
          catch (e) {
            if (e instanceof ReadFailure) return { failure: e.reason };
            throw e;
          }
        }));
      });
    const name = tool.descriptor.name;
    const result = await measure([tool], async call => {
      if (mode === "composite") return t.project(await call(name, t.input));
      return t.conventional(async (...reads) => {
        if (mode === "batch") return z.array(z.unknown()).length(reads.length).parse(await call(name, { reads }));
        const results: unknown[] = [];
        for (const read of reads) results.push(z.tuple([z.unknown()]).parse(await call(name, read))[0]);
        return results;
      });
    });
    const logicalReads = source.verify();
    expect(result.answer).toBe(t.expected);
    expect(result.calls).toHaveLength(mode === "single" ? logicalReads : mode === "batch" ? t.batches : 1);
    metrics.push({ mode, logicalReads, ...result });
  }
  console.info("HUGR_PAIRED", JSON.stringify({ scenario: t.name, metrics }));
}

const target = { projectId: "p1", deploymentId: "d1", branch: "main", required: ["tests"], alias: "shop.invalid" };
it.each(["succeeded", "failed", "missing"])("checks with known ID / %s", async conclusion => {
  const deployment = { path: "/v13/deployments/" + target.deploymentId };
  const checks = { path: "/v1/deployments/" + target.deploymentId + "/checks" };
  const alias = { path: "/v4/aliases/" + target.alias };
  await compare({
    name: "checks_" + conclusion, input: target, schema: checksInput, inspect: inspectChecks,
    batches: 1, expected: ({ succeeded: "PASS", failed: "BLOCK", missing: "UNKNOWN" }[conclusion]) + "/other",
    reads: [
      { ...deployment, result: { id: "d1", projectId: "p1", state: "READY", target: "production", meta: { githubCommitRef: "main" } } },
      { ...checks, result: { complete: true, checks: conclusion === "missing" ? [] : [
        { id: "c1", name: "tests", status: "completed", blocking: true, conclusion },
      ] } },
      { ...alias, result: { alias: "shop.invalid", deploymentId: "d0", projectId: "p1" } },
    ],
    async conventional(fetch) {
      const [d, c, a] = await fetch(deployment, checks, alias);
      expect(d).toMatchObject({ id: target.deploymentId, projectId: target.projectId, state: "READY",
        target: "production", meta: { githubCommitRef: target.branch } });
      expect(a).toMatchObject({ alias: target.alias, projectId: target.projectId });
      const route = z.object({ deploymentId: z.string() }).parse(a).deploymentId;
      const { checks: rows } = z.object({ complete: z.literal(true), checks: z.array(z.object({
        name: z.literal("tests"), status: z.literal("completed"), conclusion: z.string(),
      })).max(1) }).parse(c);
      return (!rows.length ? "UNKNOWN" : rows[0]!.conclusion === "succeeded" ? "PASS" : "BLOCK")
        + "/" + (route === target.deploymentId ? "selected" : "other");
    },
    project(raw) {
      const v = z.object({ verdict: z.string(), routing: z.string() }).parse(raw);
      return v.verdict + "/" + v.routing;
    },
  });
});

const scope = { organization: "demo", project: "api", version: "1.0" };
it.each(["complete", "timeout"])("release pages / %s", async state => {
  const root = "/organizations/" + scope.organization;
  const release = { path: root + "/releases/" + scope.version + "/" };
  const first = { path: root + "/issues/", query: { query: "firstRelease:" + scope.version, project: scope.project } };
  const resolved = { path: release.path + "resolved/", query: { project: scope.project } };
  const one = { id: "i1", project: "api" };
  const terminal = { ...scope, complete: true, issues: [one], next: null };
  const page = z.object({ project: z.literal("api"), organization: z.literal("demo"), version: z.literal("1.0"),
    issues: z.array(z.object({ id: z.string(), project: z.literal("api") })), next: z.string().nullable(), complete: z.boolean() });
  await compare({
    name: "release_" + state, input: scope, schema: releaseInput, inspect: inspectRelease, batches: 2,
    expected: state === "complete" ? "2/1/1" : "1/1/null",
    reads: [
      { ...release, result: { version: "1.0", projects: [{ slug: "api" }] } },
      { ...first, result: { ...terminal, complete: false, next: "cursor2" } },
      { ...resolved, result: terminal },
      { path: first.path, query: { ...first.query, cursor: "cursor2" }, result: state === "timeout"
        ? new ReadFailure("timeout") : { ...terminal, issues: [one, { ...one, id: "i2" }] } },
    ],
    async conventional(fetch) {
      const [r, a, b] = await fetch(release, first, resolved);
      expect(r).toMatchObject({ version: scope.version, projects: [{ slug: scope.project }] });
      const initial = page.parse(a), closed = page.parse(b);
      expect(initial.complete).toBe(false);
      expect(closed.complete).toBe(true);
      const ids = new Set(initial.issues.map(i => i.id));
      const count = new Set(closed.issues.map(i => i.id)).size;
      const [next] = await fetch({ path: first.path, query: { ...first.query, cursor: z.string().parse(initial.next) } });
      if (z.object({ failure: z.literal("timeout") }).safeParse(next).success) return ids.size + "/" + count + "/null";
      const final = page.parse(next);
      expect(final).toMatchObject({ next: null, complete: true });
      final.issues.forEach(i => ids.add(i.id));
      return ids.size + "/" + count + "/" + (ids.size - count);
    },
    project(raw) {
      const count = z.object({ count: z.number() });
      const r = z.object({ created: count, resolved: count, delta: z.number().nullable() }).parse(raw);
      return r.created.count + "/" + r.resolved.count + "/" + r.delta;
    },
  });
});

it.each(["linked", "timeout", "conflict"])("transaction pages / %s", async state => {
  const input = { transactionId: "T1" };
  const root = "/v1/issuing/";
  const tx = { path: root + "transactions/" + input.transactionId };
  const list = { path: root + "disputes", query: { transaction: input.transactionId, limit: "10" } };
  const row = z.object({ id: z.string(), transaction: z.literal("T1"), created: z.number() });
  await compare({
    name: "chain_" + state, input, schema: chainInput, batches: 2,
    inspect: (r, args, signal) => inspectChain(r, args, signal, 2),
    expected: state === "timeout" ? "partial/D1/unknown"
      : state === "conflict" ? "incomplete/D1,D2/conflict" : "linked/D1,D2/consistent",
    reads: [
      { ...tx, result: { id: "T1", authorization: "A1", created: 20 } },
      { ...list, result: { data: [{ id: "D1", transaction: "T1", created: 25 }], has_more: true } },
      { path: root + "authorizations/A1", result: { id: "A1", created: 10 } },
      { path: list.path, query: { ...list.query, starting_after: "D1" }, result: state === "timeout"
        ? new ReadFailure("timeout") : { data: [{ id: "D2", transaction: "T1", created: state === "conflict" ? 12 : 26 }], has_more: false } },
    ],
    async conventional(fetch) {
      const [t, l] = await fetch(tx, list);
      const transaction = z.object({ id: z.literal("T1"), authorization: z.string(), created: z.number() }).parse(t);
      const first = z.object({ data: z.tuple([row]), has_more: z.literal(true) }).parse(l).data[0];
      const [a, next] = await fetch({ path: root + "authorizations/" + transaction.authorization },
        { path: list.path, query: { ...list.query, starting_after: first.id } });
      const auth = z.object({ id: z.literal(transaction.authorization), created: z.number() }).parse(a);
      if (z.object({ failure: z.literal("timeout") }).safeParse(next).success) return "partial/" + first.id + "/unknown";
      const last = z.object({ data: z.tuple([row]), has_more: z.literal(false) }).parse(next).data[0];
      const ids = [first.id, last.id].sort().join(",");
      return auth.created > transaction.created || Math.min(first.created, last.created) < transaction.created
        ? "incomplete/" + ids + "/conflict" : "linked/" + ids + "/consistent";
    },
    project(raw) {
      const r = z.object({ state: z.string(), authorizationState: z.literal("matched"),
        disputeIds: z.array(z.string()), chronology: z.string() }).parse(raw);
      return r.state + "/" + r.disputeIds.join(",") + "/" + r.chronology;
    },
  });
});
