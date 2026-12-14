// Production-dependency integration. Only the HTTP and AWS process boundaries are mocked.
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { collectDecisions, evidenceTemplates, preflight, replayBatch } from "../providers/session.mjs";
import { compositionRegistry } from "../providers/composition/index.mjs";
import { createLocalServer } from "../src/server.ts";
import { caller, checkCommand, checkRequest } from "./reviewed-operations.mjs";

export const marker = "test_only_not_a_credential";
const env = Object.fromEntries(["STRIPE_SECRET_KEY", "SENTRY_AUTH_TOKEN", "PAGERDUTY_API_TOKEN",
  "CLOUDFLARE_API_TOKEN", "VERCEL_TOKEN", "SUPABASE_ACCESS_TOKEN", "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY"].map(name => [name, marker]));
const origins = {
  stripe: "api.stripe.com", pagerduty: "api.pagerduty.com", sentry: "sentry.io",
  supabase: "api.supabase.com", vercel: "api.vercel.com", cloudflare: "api.cloudflare.com",
};

export async function exerciseProvider({ id, name, kind, evidenceFields = [] }, task, expected, packagedOptions) {
  const { options, now, query, mock, accountId = "123456789012", region = "us-east-1" } = task;
  const prefix = id.split("/")[0];
  const local = kind === "local";
  const aws = !local && prefix.startsWith("aws-");
  const connection = local ? {} : aws ? { accountId, region } : prefix === "pagerduty" ? { region: "us" }
    : prefix === "sentry" ? { region: "global" } : {};
  let reads = 0, identityReads = 0, additionalProviderReads = 0;
  let packaged;
  async function refreshCounts() {
    if (packaged) ({ reads, identityReads, additionalProviderReads } = await packaged.counts());
  }
  const config = { version: 1, sources: [{ id, options, connection }] };
  const deps = {
    env, clock: () => now * 1000,
    async fetchImpl(url, init) {
      assert.equal(url.origin, "https://" + origins[prefix]);
      checkRequest(id, url, init);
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
      checkCommand(id, service, operation);
      const input = JSON.parse(args.at(-1));
      if (service === "sts") {
        identityReads++;
        assert.equal(operation, "get-caller-identity");
        return { stdout: JSON.stringify(caller(accountId)) };
      }
      reads++;
      return { stdout: JSON.stringify(await mock({ service, operation, input })) };
    },
  };
  async function verify(registry, before, fixed = []) {
    const client = packaged ? registry.client : new Client({ name: "provider-smoke", version: "1" });
    const server = packaged ? null : createLocalServer(registry);
    try {
      if (server) {
        const [left, right] = InMemoryTransport.createLinkedPair();
        await server.connect(right);
        await client.connect(left);
      }
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(t => t.name), [name]);
      const [tool] = tools;
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.match(tool.description, local ? /Local snapshot started/ : /Provider snapshot started/);
      if (kind) assert.deepEqual(tool.inputSchema.properties, {});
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
      if (kind) assert.equal(findings.kind, kind);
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
      await refreshCounts();
      assert.equal(reads, before);
      assert.equal(additionalProviderReads, 0);
      return { result, input: tool.inputSchema, output: tool.outputSchema, annotations: tool.annotations };
    } finally {
      if (packaged) await packaged.close(registry);
      else { await client.close(); await server.close(); }
    }
  }

  const directory = await mkdtemp(join(tmpdir(), "provider-snapshot-"));
  try {
    const HUGR_MCP_HISTORY_KEY = randomBytes(32).toString("hex");
    config.history = { directory, snapshotTtlSeconds: 300 };
    deps.env = { ...(local ? {} : env), HUGR_MCP_HISTORY_KEY };
    if (packagedOptions) {
      const { createProviderLauncher } = await import("./exercise-provider-launcher.mjs");
      packaged = await createProviderLauncher({ ...packagedOptions, directory, id, env: deps.env });
    }
    const deny = () => {
      additionalProviderReads++;
      assert.fail("unexpected provider read");
    };
    const check = raw => packaged ? packaged.preflight(raw) : preflight(raw, { ...deps, fetchImpl: deny, run: deny });
    const collect = async raw => {
      const registry = packaged ? await packaged.collect(raw) : await collectDecisions(raw, deps);
      await refreshCounts();
      return registry;
    };
    const replay = raw => packaged ? packaged.replay(raw) : replayBatch(raw, {
      env: { HUGR_MCP_HISTORY_KEY }, clock: () => (now + 1) * 1000, fetchImpl: deny, run: deny,
    });
    const status = await check(config);
    await refreshCounts();
    assert.equal(status.providerAccess, "not_checked");
    assert.equal(reads, 0);
    assert.equal(additionalProviderReads, 0);
    const registry = await collect(config);
    const before = reads;
    if (local) assert.equal(before, 0, id);
    else assert(before > 0, id);
    if (!packaged) {
      // Every operational source must bind independently, including sources
      // with host-restricted parameter schemas. Discovery performs no reads.
      const composition = compositionRegistry(registry);
      const compiled = await composition.get("smart_query_catalog").invoke({}, new AbortController().signal);
      assert.deepEqual(compiled.structuredContent?.findings.selected, [{ id, tool: name }], id);
      assert.equal(reads, before);
    }
    const original = await verify(registry, before);
    const saved = await replay(config);
    assert.deepEqual(await verify(saved.registry, before), original);
    const { answer } = original.result.structuredContent.findings;

    // Compare a second independent collection using only client-controlled inputs.
    const fixed = Object.entries(original.input.properties)
      .filter(([, spec]) => Object.hasOwn(spec, "const")).map(([key]) => key);
    const bound = structuredClone({ ...config, bindScope: true });
    const fields = evidenceFields.filter(key => Object.hasOwn(options, key));
    const file = join(directory, "independent.json");
    if (fields.length) {
      // Recreate the same selection from a scoped producer file. The saved
      // answer must remain reproducible after that file goes away.
      const [source] = bound.sources;
      const values = Object.fromEntries(fields.map(key => [key, source.options[key]]));
      for (const key of fields) delete source.options[key];
      source.evidence = { file, fields };
      const [template] = packaged ? await packaged.templates(bound) : evidenceTemplates(bound);
      await writeFile(file, JSON.stringify({ ...template, observedAt: now, options: values }), { mode: 0o600 });
    }
    const second = await collect(bound);
    if (fields.length) await rm(file);
    assert.equal(reads, before * 2);
    const compact = await verify(second, reads, fixed);
    assert.deepEqual(compact.result, original.result);
    const replayed = await replay(bound);
    assert.deepEqual(await verify(replayed.registry, reads, fixed), compact);
    await assert.rejects(packaged ? packaged.replay(config) : replayBatch(config, deps), e => e.code === "snapshot_mismatch");
    await refreshCounts();
    assert.equal(additionalProviderReads, 0);
    assert.equal(identityReads, aws ? 2 : 0);
    if (fields.length) {
      // Exercise the same question against an existing export with unrelated
      // metadata and a different layout, without a HuGR producer envelope.
      const exported = structuredClone(bound);
      const [source] = exported.sources;
      delete source.evidence;
      source.artifacts = [{ file, match: { "/job": name }, observedAt: "/generated",
        fields: Object.fromEntries(fields.map(field => [field, "/report/" + field])) }];
      await writeFile(file, JSON.stringify({
        job: name, generated: new Date(now * 1000).toISOString(), report: options, ignored: marker,
      }), { mode: 0o600 });
      const checked = await check(exported);
      assert.equal(checked.sources[0].evidence, true);
      const fromExport = await collect(exported);
      await rm(file);
      assert.equal(reads, before * 3);
      assert.equal(identityReads, aws ? 3 : 0);
      assert.deepEqual(await verify(fromExport, reads, fixed), compact);
      const restored = await replay(exported);
      assert.deepEqual(await verify(restored.registry, reads, fixed), compact);
      assert.equal(additionalProviderReads, 0);
    }
    const args = Object.fromEntries(Object.entries(query).filter(([key]) => !fixed.includes(key)));
    return {
      reads: before, identityReads: identityReads / (fields.length ? 3 : 2), additionalProviderReads, answer, fixed,
      selection: { version: 1, bindScope: true, sources: config.sources },
      input: original.input, boundInput: compact.input, output: original.output, annotations: original.annotations,
      args, fields, findings: compact.result.structuredContent.findings,
    };
  } finally {
    try { await packaged?.closeAll(); }
    finally { await rm(directory, { recursive: true, force: true }); }
  }
}
