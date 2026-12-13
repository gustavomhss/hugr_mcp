import { expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createPagerDutyGroupingAcceptanceHost, type PagerDutyGroupingAcceptanceOptions } from "../src/acceptance/pagerduty-grouping-host.js";
import { errorResult } from "../src/registry.js";

const name = "pd_service_grouping_observation";
const scope = { id: "S1", name: "Checkout" };
const env = {
  HUGR_PAGERDUTY_API_TOKEN: "acceptance_synthetic_token",
  HUGR_PAGERDUTY_REGION: "us",
  HUGR_PAGERDUTY_SERVICE_ID: scope.id,
  HUGR_PAGERDUTY_SERVICE_NAME: scope.name,
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
async function connect(options: PagerDutyGroupingAcceptanceOptions) {
  const host = createPagerDutyGroupingAcceptanceHost(env, options);
  const client = new Client({ name: "synthetic-acceptance-host", version: "1" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await host.server.connect(st);
  await client.connect(ct);
  return { host, client, call: (args: Record<string, unknown> = {}) => client.callTool({ name, arguments: args }) };
}

it("fails closed for missing or partial configuration without invoking a transport", () => {
  let calls = 0;
  const options = { fetcher: async () => { calls++; return Response.json({}); } };
  expect(() => createPagerDutyGroupingAcceptanceHost({}, options)).toThrow(/^not_configured$/);
  expect(() => createPagerDutyGroupingAcceptanceHost({ HUGR_PAGERDUTY_API_TOKEN: "private_partial_value" }, options))
    .toThrow(/^invalid_pagerduty_local_configuration$/);
  expect(calls).toBe(0);
});

it("permits discovery without HTTP and exactly one invocation with counter-only callbacks", async () => {
  let calls = 0;
  const counters: unknown[][] = [];
  const { host, client, call } = await connect({
    fetcher: async () => {
      calls++;
      return Response.json(calls === 1 ? { service: scope } : { alert_grouping_settings: [], total: 0 });
    },
    onHttpAttempt: (...args) => { expect(calls).toBe(args[0]); counters.push(args); },
  });
  try {
    const discovery = await client.listTools();
    expect(discovery.tools.map(tool => tool.name)).toEqual([name]);
    expect(await client.listTools()).toEqual(discovery);
    expect(calls).toBe(0);
    expect(await client.callTool({ name: "not_selected", arguments: {} })).toEqual(errorResult("unknown_tool"));
    const result = await call();
    expect(result.structuredContent).toMatchObject({ protocol: "hugr/observation/1", tool: name,
      findings: { scope, answer: { state: "absent", serviceId: scope.id } },
    });
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(result.structuredContent) }]);
    expect(counters).toEqual([[1], [2]]);
    expect(await call()).toEqual(errorResult("acceptance_already_invoked"));
    expect(calls).toBe(2);
    expect(counters).toEqual([[1], [2]]);
  } finally { await client.close(); await host.close(); }
});

it("consumes the single invocation even when its arguments are invalid", async () => {
  let calls = 0;
  const { host, client, call } = await connect({ fetcher: async () => { calls++; return Response.json({}); } });
  try {
    await client.listTools();
    expect(await call({ serviceId: "OTHER" })).toEqual(errorResult("invalid_arguments"));
    expect(await call()).toEqual(errorResult("acceptance_already_invoked"));
    expect(calls).toBe(0);
  } finally { await client.close(); await host.close(); }
});

it.each(["http", "throw"] as const)("counts one actual %s failure and never permits a retry", async kind => {
  let calls = 0;
  const counters: number[] = [];
  const { host, client, call } = await connect({
    fetcher: () => {
      calls++;
      if (kind === "throw") throw Error("private transport failure");
      return Promise.resolve(Response.json({ private: "provider body" }, { status: 403 }));
    },
    onHttpAttempt: attempt => { expect(calls).toBe(attempt); counters.push(attempt); },
  });
  try {
    await client.listTools();
    const result = await call();
    expect(result.structuredContent).toMatchObject({ findings: { answer: {
      state: "service_unavailable", reason: kind === "http" ? "access_denied" : "unavailable",
    } } });
    expect(JSON.stringify(result)).not.toContain("private");
    expect(counters).toEqual([1]);
    expect(await call()).toEqual(errorResult("acceptance_already_invoked"));
    expect(calls).toBe(1);
  } finally { await client.close(); await host.close(); }
});

it("preserves the runtime busy response for overlap before the single-use rejection", async () => {
  const entered = deferred<void>(), response = deferred<Response>();
  let calls = 0;
  const { host, client, call } = await connect({ fetcher: async () => {
    if (++calls === 1) { entered.resolve(); return response.promise; }
    return Response.json({ alert_grouping_settings: [], total: 0 });
  } });
  try {
    await client.listTools();
    const first = call();
    await entered.promise;
    expect(await call()).toEqual(errorResult("busy"));
    expect(calls).toBe(1);
    response.resolve(Response.json({ service: scope }));
    expect((await first).isError).not.toBe(true);
    expect(await call()).toEqual(errorResult("acceptance_already_invoked"));
    expect(calls).toBe(2);
  } finally { await client.close(); await host.close(); }
});

it("aborts the HTTP attempt if its counter observer fails without exposing the exception", async () => {
  let calls = 0, aborted = false;
  const { host, client, call } = await connect({
    fetcher: request => {
      calls++;
      return new Promise<Response>((_resolve, reject) => {
        request.signal.addEventListener("abort", () => { aborted = true; reject(Error("synthetic abort")); }, { once: true });
      });
    },
    onHttpAttempt: () => { throw Error("private counter failure"); },
  });
  try {
    await client.listTools();
    expect(await call()).toEqual(errorResult("tool_failed"));
    expect(aborted).toBe(true);
    expect(await call()).toEqual(errorResult("acceptance_already_invoked"));
    expect(calls).toBe(1);
  } finally { await client.close(); await host.close(); }
});

it.each(["host", "transport"] as const)("aborts an in-flight HTTP request when the %s closes", async closer => {
  const entered = deferred<void>();
  let aborted = false;
  const { host, client, call } = await connect({ fetcher: request => new Promise<Response>((_resolve, reject) => {
    request.signal.addEventListener("abort", () => { aborted = true; reject(Error("synthetic abort")); }, { once: true });
    entered.resolve();
  }) });
  try {
    await client.listTools();
    const pending = call().catch(error => error);
    await entered.promise;
    if (closer === "host") {
      const first = host.close(), second = host.close();
      expect(first).toBe(second);
      await first;
    } else await client.close();
    expect(aborted).toBe(true);
    expect(await pending).toBeInstanceOf(Error);
  } finally { await client.close(); await host.close(); }
});
