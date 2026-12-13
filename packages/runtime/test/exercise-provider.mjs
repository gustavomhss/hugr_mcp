// Production-dependency integration. Only the HTTP and AWS process boundaries are mocked.
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { collectDecisions, preflight, replayBatch } from "../providers/session.mjs";
import { createLocalServer } from "../src/server.ts";

export const marker = "test_only_not_a_credential";
const env = Object.fromEntries(["STRIPE_SECRET_KEY", "SENTRY_AUTH_TOKEN", "PAGERDUTY_API_TOKEN",
  "CLOUDFLARE_API_TOKEN", "VERCEL_TOKEN", "SUPABASE_ACCESS_TOKEN", "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY"].map(name => [name, marker]));
const origins = {
  stripe: "api.stripe.com", pagerduty: "api.pagerduty.com", sentry: "sentry.io",
  supabase: "api.supabase.com", vercel: "api.vercel.com", cloudflare: "api.cloudflare.com",
};

export async function exerciseProvider({ id, name }, task, expected) {
  const { options, now, query, mock, accountId = "123456789012", region = "us-east-1" } = task;
  const prefix = id.split("/")[0];
  const aws = prefix.startsWith("aws-");
  const connection = aws ? { accountId, region } : prefix === "pagerduty" ? { region: "us" }
    : prefix === "sentry" ? { region: "global" } : {};
  let reads = 0, identityReads = 0, additionalProviderReads = 0;
  const config = { version: 1, sources: [{ id, options, connection }] };
  const deps = {
    env, clock: () => now * 1000,
    async fetchImpl(url, init) {
      assert.equal(url.origin, "https://" + origins[prefix]);
      assert.equal(init.method, "GET");
      assert.equal(init.redirect, "error");
      assert(init.headers.authorization);
      const params = Object.fromEntries(url.searchParams);
      for (const key of Object.keys(params)) {
        const values = url.searchParams.getAll(key);
        if (values.length > 1) params[key] = values;
      }
      reads++;
      const { body, headers } = await mock({ path: url.pathname, query: params });
      return Response.json(body, { headers });
    },
    async run(program, args) {
      assert(aws);
      assert.equal(program, "aws");
      const [service, operation] = args;
      const input = JSON.parse(args.at(-1));
      if (service === "sts") {
        identityReads++;
        assert.equal(operation, "get-caller-identity");
        return { stdout: JSON.stringify({ Account: accountId }) };
      }
      reads++;
      return { stdout: JSON.stringify(await mock({ service, operation, input })) };
    },
  };
  async function verify(registry, before, fixed = []) {
    const client = new Client({ name: "provider-smoke", version: "1" });
    const server = createLocalServer(registry);
    const [left, right] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(right);
      await client.connect(left);
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(t => t.name), [name]);
      const [tool] = tools;
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.match(tool.description, /Provider snapshot started/);
      for (const [key, value] of Object.entries(task.excluded ?? {})) {
        assert(!Object.hasOwn(tool.inputSchema.properties, key));
        const extra = await client.callTool({ name, arguments: { ...query, [key]: value } });
        assert.equal(extra.isError, true);
      }
      const args = { ...query };
      for (const key of fixed) {
        assert(!Object.hasOwn(tool.inputSchema.properties, key));
        assert(!tool.inputSchema.required?.includes(key));
        assert(tool.description.includes(JSON.stringify(key) + ":" + JSON.stringify(query[key])));
        delete args[key];
      }
      const result = await client.callTool({ name, arguments: args });
      assert(!result.isError, name + " " + JSON.stringify(result.content));
      const { findings } = result.structuredContent;
      assert.deepEqual(findings.query, query);
      assert(Object.keys(expected).length > 0);
      for (const [path, target] of Object.entries(expected)) {
        assert.notEqual(target, undefined);
        assert.deepEqual(path.split(".").reduce((value, key) => {
          assert(Object.hasOwn(value, key), name + " missing " + path);
          return value[key];
        }, findings.answer), target, name + " " + path);
      }
      assert.match(findings.sourceSha256, /^[a-f0-9]{64}$/);
      assert(!JSON.stringify([tools, result]).includes(marker));
      assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
      for (const key of fixed) {
        for (const value of [query[key], "not_permitted"]) {
          const override = await client.callTool({ name, arguments: { ...args, [key]: value } });
          assert.equal(override.isError, true);
        }
      }
      const invalid = await client.callTool({ name, arguments: { ...args, connection } });
      assert.equal(invalid.isError, true);
      for (const [key, spec] of Object.entries(tool.inputSchema.properties)) {
        if (!Object.hasOwn(spec, "const")) continue;
        assert.equal(spec.const, query[key]);
        const mismatch = typeof spec.const === "number" ? spec.const + 1 : "other";
        const other = await client.callTool({ name, arguments: { ...query, [key]: mismatch } });
        assert.equal(other.isError, true);
      }
      assert.equal(reads, before);
      return { result, input: tool.inputSchema };
    } finally {
      await client.close();
      await server.close();
    }
  }

  const directory = await mkdtemp(join(tmpdir(), "provider-snapshot-"));
  try {
    const HUGR_MCP_HISTORY_KEY = randomBytes(32).toString("hex");
    config.history = { directory, snapshotTtlSeconds: 300 };
    deps.env = { ...env, HUGR_MCP_HISTORY_KEY };
    const deny = () => {
      additionalProviderReads++;
      assert.fail("unexpected provider read");
    };
    const status = await preflight(config, { ...deps, fetchImpl: deny, run: deny });
    assert.equal(status.providerAccess, "not_checked");
    assert.equal(reads, 0);
    const registry = await collectDecisions(config, deps);
    const before = reads;
    assert(before > 0, id);
    const original = await verify(registry, before);
    const saved = await replayBatch(config, {
      env: { HUGR_MCP_HISTORY_KEY }, clock: () => (now + 1) * 1000, fetchImpl: deny, run: deny,
    });
    assert.deepEqual(await verify(saved.registry, before), original);
    const { answer } = original.result.structuredContent.findings;

    // Compare a second independent collection using only client-controlled inputs.
    const fixed = Object.entries(original.input.properties)
      .filter(([, spec]) => Object.hasOwn(spec, "const")).map(([key]) => key);
    const bound = { ...config, bindScope: true };
    const second = await collectDecisions(bound, deps);
    assert.equal(reads, before * 2);
    const compact = await verify(second, reads, fixed);
    assert.deepEqual(compact.result, original.result);
    const replay = await replayBatch(bound, {
      env: { HUGR_MCP_HISTORY_KEY }, clock: () => (now + 1) * 1000, fetchImpl: deny, run: deny,
    });
    assert.deepEqual(await verify(replay.registry, reads, fixed), compact);
    await assert.rejects(replayBatch(config, deps), e => e.code === "snapshot_mismatch");
    assert.equal(additionalProviderReads, 0);
    assert.equal(identityReads, aws ? 2 : 0);
    const args = Object.fromEntries(Object.entries(query).filter(([key]) => !fixed.includes(key)));
    return {
      reads: before, identityReads: identityReads / 2, additionalProviderReads, answer, fixed,
      selection: { version: 1, bindScope: true, sources: config.sources },
      args, findings: compact.result.structuredContent.findings,
    };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
