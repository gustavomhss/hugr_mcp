import { afterEach, expect, it, vi } from "vitest";
import {
  createPagerDutyGroupingSession, GROUPING_HTTP_MAX_BYTES, GROUPING_HTTP_TIMEOUT_MS,
  GROUPING_SESSION_MAX_BYTES, type PagerDutyGroupingSession,
} from "./session.js";

const token = "pd_private_credential_123";
const env = {
  HUGR_PAGERDUTY_API_TOKEN: token,
  HUGR_PAGERDUTY_REGION: "us",
  HUGR_PAGERDUTY_SERVICE_ID: "S1",
  HUGR_PAGERDUTY_SERVICE_NAME: "Checkout",
};
const scope = { id: "S1", name: "Checkout" };
const input = { serviceName: scope.name };
const signal = new AbortController().signal;
const service = { service: { ...scope, description: "private service metadata" } };
const row = { id: "T1", type: "time", services: [scope], config: { timeout: 600 } };
const list = { alert_grouping_settings: [row], total: 1 };
const detail = { alert_grouping_setting: row };
const sessions: PagerDutyGroupingSession[] = [];

function create(fetcher: (request: Request) => Promise<Response>, config = env) {
  const session = createPagerDutyGroupingSession(config, fetcher)!;
  sessions.push(session);
  return session;
}

function script(...values: unknown[]) {
  const fetcher = vi.fn(async (_request: Request) => {
    const value = values.shift();
    if (value instanceof Error) throw value;
    if (value instanceof Response) return value;
    return Response.json(value);
  });
  return { fetcher, session: create(fetcher) };
}

afterEach(() => {
  sessions.splice(0).forEach(session => session.close());
  vi.useRealTimers();
});

it("has no ambient configuration, ignores unrelated credentials, and makes no request", () => {
  const fetcher = vi.fn();
  expect(createPagerDutyGroupingSession({}, fetcher)).toBeNull();
  expect(createPagerDutyGroupingSession({ PAGERDUTY_API_TOKEN: token }, fetcher)).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});

it.each(Object.keys(env))("rejects partial configuration missing %s without echo", missing => {
  const partial: Record<string, string | undefined> = { ...env, [missing]: undefined };
  expect(() => createPagerDutyGroupingSession(partial)).toThrow("invalid_pagerduty_local_configuration");
});

it.each([
  { HUGR_PAGERDUTY_API_TOKEN: "" }, { HUGR_PAGERDUTY_API_TOKEN: "secret\r\nX: unsafe" },
  { HUGR_PAGERDUTY_REGION: "https://other.invalid" }, { HUGR_PAGERDUTY_SERVICE_ID: "../services/S2" },
  { HUGR_PAGERDUTY_SERVICE_NAME: " Checkout" }, { HUGR_PAGERDUTY_SERVICE_NAME: "Check\nout" },
  { HUGR_PAGERDUTY_SERVICE_NAME: token }, { HUGR_PAGERDUTY_SERVICE_ID: token },
])("rejects malformed local configuration without echo (%#)", change => {
  let message = "";
  try { createPagerDutyGroupingSession({ ...env, ...change }); }
  catch (error) { message = (error as Error).message; }
  expect(message).toBe("invalid_pagerduty_local_configuration");
  expect(message).not.toContain(token);
});

it.each(["us", "eu"])("uses only the fixed %s origin, GET headers, and copied host scope", async region => {
  const config = { ...env, HUGR_PAGERDUTY_REGION: region,
    HUGR_PAGERDUTY_BASE_URL: "https://other.invalid" };
  const fetcher = vi.fn(async (_request: Request) => Response.json(
    fetcher.mock.calls.length === 1 ? service : { alert_grouping_settings: [], total: 0 },
  ));
  const session = create(fetcher, config);
  config.HUGR_PAGERDUTY_REGION = "other";
  config.HUGR_PAGERDUTY_API_TOKEN = "changed_after_creation";
  config.HUGR_PAGERDUTY_SERVICE_ID = "S2";
  expect((await session.inspect(input, signal)).answer).toEqual({ state: "absent", serviceId: "S1" });
  const requests = fetcher.mock.calls.map(([request]) => request);
  const origin = region === "eu" ? "https://api.eu.pagerduty.com" : "https://api.pagerduty.com";
  expect(requests.map(request => new URL(request.url).pathname)).toEqual(["/services/S1", "/alert_grouping_settings"]);
  for (const request of requests) {
    expect(request).toBeInstanceOf(Request);
    expect(new URL(request.url).origin).toBe(origin);
    expect(request.method).toBe("GET");
    expect(request.redirect).toBe("error");
    expect(request.body).toBeNull();
    expect(Object.fromEntries(request.headers)).toEqual({
      authorization: "Token token=" + token, accept: "application/vnd.pagerduty+json;version=2",
      "content-type": "application/json",
    });
  }
  expect(Object.fromEntries(new URL(requests[1]!.url).searchParams)).toEqual({
    "service_ids[]": "S1", total: "true", limit: "100",
  });
});

it("rejects caller scope or cursor overrides and stops outside the configured service", async () => {
  const { session, fetcher } = script();
  for (const bad of [{ serviceId: "S2" }, { ...input, after: "cursor" }, { ...input, endpoint: "https://other.invalid" }]) {
    await expect(session.inspect(bad, signal)).rejects.toThrow("invalid_pagerduty_grouping_request");
  }
  expect(await session.inspect({ serviceName: "Other" }, signal)).toEqual({
    answer: { state: "outside_scope" }, observations: [],
  });
  expect(fetcher).not.toHaveBeenCalled();
});

it.each([0, 600])("retains validated evidence for grouping timeout %i and discards unrelated raw fields", async timeout => {
  const setting = { ...row, config: { timeout, time_window: 120 }, description: token,
    services: [{ ...scope, description: "private member" }], self: "https://other.invalid/setting" };
  const { session, fetcher } = script(service, { total: 1, alert_grouping_settings: [setting], private: token },
    { alert_grouping_setting: setting });
  const result = await session.inspect(input, signal);
  const projected = { id: "T1", type: "time", services: ["S1"], config: { timeout } };
  expect(result).toEqual({
    answer: { serviceId: "S1", settingId: "T1", strategy: "time",
      ...(timeout === 0 ? { state: "until_resolved" } : { state: "configured", windowSeconds: timeout }) },
    observations: [
      { resource: "service", serviceId: "S1", outcome: { state: "observed", value: scope } },
      { resource: "settings", serviceId: "S1", page: 1, outcome: {
        state: "observed", value: { alert_grouping_settings: [projected], total: 1 },
      } },
      { resource: "setting", settingId: "T1", outcome: { state: "observed", value: projected } },
    ],
  });
  expect(fetcher.mock.calls.map(([request]) => new URL(request.url).pathname)).toEqual([
    "/services/S1", "/alert_grouping_settings", "/alert_grouping_settings/T1",
  ]);
  expect(JSON.stringify(result)).not.toMatch(/private|other\.invalid|time_window/);
});

it("keeps service and detail identity mismatches as observations without following their links", async () => {
  const first = script({ service: { ...scope, id: "S2", self: "https://other.invalid" } });
  const mismatch = await first.session.inspect(input, signal);
  expect(mismatch.answer).toEqual({ state: "service_mismatch" });
  expect(mismatch.observations[0]).toMatchObject({ outcome: { value: { id: "S2", name: scope.name } } });
  expect(first.fetcher).toHaveBeenCalledTimes(1);
  const second = script(service, list, { alert_grouping_setting: { ...row, services: [{ id: "S2" }] } });
  const result = await second.session.inspect(input, signal);
  expect(result.answer.state).toBe("detail_mismatch");
  expect(result.observations[2]).toMatchObject({ outcome: { value: { services: ["S2"] } } });
  expect(second.fetcher).toHaveBeenCalledTimes(3);
});

it("follows opaque cursors on the same service and retains only their fingerprints", async () => {
  const cursor = "next/+?&=opaque";
  const { session, fetcher } = script(service, { ...list, total: 2, after: cursor },
    { total: 2, before: "prior/+", alert_grouping_settings: [{ ...row, id: "T2" }] });
  const result = await session.inspect(input, signal);
  expect(result.answer).toEqual({ state: "multiple_settings", serviceId: "S1", settingIds: ["T1", "T2"] });
  expect(Object.fromEntries(new URL(fetcher.mock.calls[2]![0].url).searchParams)).toEqual({
    "service_ids[]": "S1", total: "true", limit: "100", after: cursor,
  });
  const first = result.observations[1] as { outcome: { value: { afterFingerprint: string } } };
  expect(first.outcome.value.afterFingerprint).toMatch(/^[a-f0-9]{64}$/);
  expect(result.observations[2]).toMatchObject({ requestedAfterFingerprint: first.outcome.value.afterFingerprint });
  expect(JSON.stringify(result)).not.toContain(cursor);
  expect(JSON.stringify(result)).not.toContain("prior/+");
});

it("retains every accepted page before a typed later-page failure", async () => {
  const { session, fetcher } = script(service, { ...list, total: 2, after: "next" },
    new Response(token, { status: 429 }));
  const result = await session.inspect(input, signal);
  expect(result.answer).toEqual({ state: "list_incomplete", serviceId: "S1", settingIds: ["T1"], reason: "rate_limited" });
  expect(result.observations).toHaveLength(3);
  expect(result.observations[1]).toMatchObject({ outcome: { state: "observed", value: { alert_grouping_settings: [
    { id: "T1", type: "time", services: ["S1"], config: { timeout: 600 } },
  ] } } });
  expect(result.observations[2]).toMatchObject({ resource: "settings", page: 2, outcome: { state: "rate_limited" } });
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(result)).not.toContain(token);
});

it.each([undefined, null])("does not turn total=%s into proven absence despite total=true", async total => {
  const { session, fetcher } = script(service, { alert_grouping_settings: [], total, after: null });
  const result = await session.inspect(input, signal);
  expect(result.answer).toEqual({ state: "list_incomplete", serviceId: "S1", settingIds: [], reason: "coverage_unknown" });
  expect(result.observations[1]).toMatchObject({ outcome: { state: "observed", value: { alert_grouping_settings: [] } } });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("refuses foreign service references, malformed IDs, and more than four cursor pages", async () => {
  for (const change of [{ services: [{ id: "S2" }] }, { id: "../other" }]) {
    const { session, fetcher } = script(service, { ...list, alert_grouping_settings: [{ ...row, ...change }] });
    const result = await session.inspect(input, signal);
    expect(["reference_mismatch", "list_unavailable"]).toContain(result.answer.state);
    expect(fetcher).toHaveBeenCalledTimes(2);
  }
  const pages = Array.from({ length: 4 }, (_, i) => ({ after: "page" + i,
    alert_grouping_settings: [{ ...row, id: "T" + i }] }));
  const { session, fetcher } = script(service, ...pages);
  const result = await session.inspect(input, signal);
  expect(result.answer).toMatchObject({ state: "list_incomplete", reason: "page_limit", settingIds: ["T0", "T1", "T2", "T3"] });
  expect(result.observations).toHaveLength(5);
  expect(fetcher).toHaveBeenCalledTimes(5);
});

it.each([[401, "access_denied"], [403, "access_denied"], [404, "not_found"], [429, "rate_limited"],
  [408, "timeout"], [504, "timeout"], [500, "unavailable"], [302, "unavailable"], [206, "unavailable"]] as const)(
  "maps HTTP %i to %s without reading error bodies, retrying, or following redirects", async (status, reason) => {
    const pull = vi.fn();
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ pull, cancel }, { highWaterMark: 0 });
    const { session, fetcher } = script(new Response(body, { status, headers: { location: "https://other.invalid" } }));
    const result = await session.inspect(input, signal);
    expect(result).toEqual({ answer: { state: "service_unavailable", reason }, observations: [
      { resource: "service", serviceId: "S1", outcome: { state: reason } },
    ] });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(pull).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

it.each(["redirected", "foreign_url", "foreign_path"])("rejects a host transport's %s success response", async kind => {
  const response = Response.json(service);
  Object.defineProperty(response, kind === "redirected" ? "redirected" : "url", {
    value: kind === "redirected" ? true : kind === "foreign_url" ? "https://other.invalid/service"
      : "https://api.pagerduty.com/services/S2",
  });
  const { session, fetcher } = script(response);
  expect((await session.inspect(input, signal)).answer).toEqual({ state: "service_unavailable", reason: "unavailable" });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it.each([[new Error(token), "unavailable"], [new Response("not json " + token), "unavailable"],
  [new Response(new Uint8Array([0xff])), "unavailable"],
  [Response.json({ service: { id: "S1", name: 17, private: token } }), "malformed"]] as const)(
  "sanitizes network, invalid JSON, invalid UTF-8, and rejected schema failures (%#)", async (response, reason) => {
    const { session } = script(response);
    const result = await session.inspect(input, signal);
    expect(result.answer.state).toBe("service_unavailable");
    expect(result.observations[0]!.outcome.state).toBe(reason);
    expect(JSON.stringify(result)).not.toContain(token);
  });

it.each([0, 1])("enforces the exact %i-byte-over boundary on the streamed body", async extra => {
  const json = JSON.stringify(service);
  const body = json + " ".repeat(GROUPING_HTTP_MAX_BYTES - Buffer.byteLength(json) + extra);
  const { session } = script(new Response(body), { alert_grouping_settings: [], total: 0 });
  const result = await session.inspect(input, signal);
  expect(result.answer).toEqual(extra ? { state: "service_unavailable", reason: "unavailable" }
    : { state: "absent", serviceId: "S1" });
});

it("bounds actual UTF-8 stream bytes and cancels the remaining body", async () => {
  const bytes = new TextEncoder().encode(JSON.stringify({ ...service, private: "é".repeat(600_000) }));
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.subarray(0, 700_000));
      controller.enqueue(bytes.subarray(700_000));
    }, cancel,
  });
  const { session } = script(new Response(body));
  expect((await session.inspect(input, signal)).answer).toEqual({ state: "service_unavailable", reason: "unavailable" });
  expect(cancel).toHaveBeenCalledTimes(1);
});

it("rejects a declared oversized response without pulling its stream", async () => {
  const pull = vi.fn(), cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({ pull, cancel }, { highWaterMark: 0 });
  const { session } = script(new Response(body, { headers: { "content-length": String(GROUPING_HTTP_MAX_BYTES + 1) } }));
  expect((await session.inspect(input, signal)).answer.state).toBe("service_unavailable");
  expect(pull).not.toHaveBeenCalled();
  expect(cancel).toHaveBeenCalledTimes(1);
});

it("times out headers even if an injected fetch ignores abort", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn((_request: Request) => new Promise<Response>(() => {}));
  const pending = create(fetcher).inspect(input, signal);
  await vi.advanceTimersByTimeAsync(GROUPING_HTTP_TIMEOUT_MS);
  const result = await pending;
  expect(result.answer).toEqual({ state: "service_unavailable", reason: "timeout" });
  expect(result.observations[0]).toMatchObject({ outcome: { state: "timeout" } });
  expect(fetcher.mock.calls[0]![0].signal.aborted).toBe(true);
});

it("times out a stalled detail stream and keeps prior service and settings evidence", async () => {
  vi.useFakeTimers();
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({ cancel });
  const { session, fetcher } = script(service, list, new Response(body));
  const pending = session.inspect(input, signal);
  await vi.advanceTimersByTimeAsync(GROUPING_HTTP_TIMEOUT_MS);
  const result = await pending;
  expect(result.answer).toEqual({ state: "detail_unavailable", serviceId: "S1", settingId: "T1", reason: "timeout" });
  expect(result.observations.map(item => item.outcome.state)).toEqual(["observed", "observed", "timeout"]);
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(cancel).toHaveBeenCalledTimes(1);
});

it("cancels active work, sanitizes the caller abort reason, and rejects work after close", async () => {
  const fetcher = vi.fn((_request: Request) => new Promise<Response>(() => {}));
  const session = create(fetcher);
  const controller = new AbortController();
  const pending = session.inspect(input, controller.signal);
  controller.abort(new Error(token));
  await expect(pending).rejects.toThrow(/^pagerduty_grouping_cancelled$/);
  expect(fetcher.mock.calls[0]![0].signal.aborted).toBe(true);
  const second = session.inspect(input, signal);
  session.close();
  session.close();
  await expect(second).rejects.toThrow(/^pagerduty_grouping_cancelled$/);
  await expect(session.inspect(input, signal)).rejects.toThrow(/^pagerduty_grouping_session_closed$/);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("does not orphan the abort rejection when a host fetcher aborts and throws synchronously", async () => {
  const controller = new AbortController();
  const fetcher = vi.fn((_request: Request): Promise<Response> => {
    controller.abort(new Error(token));
    throw new Error("transport " + token);
  });
  const session = create(fetcher);
  const unhandled: unknown[] = [];
  const observeUnhandled = (error: unknown) => { unhandled.push(error); };
  process.on("unhandledRejection", observeUnhandled);
  try {
    await expect(session.inspect(input, controller.signal)).rejects.toThrow(/^pagerduty_grouping_cancelled$/);
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(unhandled).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]![0].signal.aborted).toBe(true);
  } finally {
    process.off("unhandledRejection", observeUnhandled);
  }
});

it("does not request after a prior abort and releases a late response after cancellation", async () => {
  let resolve: (value: Response) => void = () => {};
  const fetcher = vi.fn((_request: Request) => new Promise<Response>(done => { resolve = done; }));
  const session = create(fetcher);
  const controller = new AbortController();
  controller.abort(token);
  await expect(session.inspect(input, controller.signal)).rejects.toThrow(/^pagerduty_grouping_cancelled$/);
  expect(fetcher).not.toHaveBeenCalled();
  const second = new AbortController();
  const pending = session.inspect(input, second.signal);
  second.abort();
  await expect(pending).rejects.toThrow(/^pagerduty_grouping_cancelled$/);
  const cancel = vi.fn();
  resolve(new Response(new ReadableStream<Uint8Array>({ cancel })));
  await vi.waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
});

it.each(["service", "settings", "detail"])("rejects a credential reflected in an accepted %s field", async location => {
  const values = location === "service" ? [{ service: { ...scope, name: token } }]
    : location === "settings" ? [service, { ...list, alert_grouping_settings: [{ ...row, id: token }] }]
    : [service, list, { alert_grouping_setting: { ...row, id: token } }];
  const { session } = script(...values);
  const result = await session.inspect(input, signal);
  expect(result.observations.at(-1)!.outcome).toEqual({ state: "unavailable" });
  expect(JSON.stringify(result)).not.toContain(token);
});

it("detects reflected credentials before JSON escaping changes their representation", async () => {
  const credential = 'pd_private"credential\\123';
  const session = create(async () => Response.json({ service: { ...scope, name: credential } }),
    { ...env, HUGR_PAGERDUTY_API_TOKEN: credential });
  const result = await session.inspect(input, signal);
  expect(result).toEqual({ answer: { state: "service_unavailable", reason: "unavailable" }, observations: [
    { resource: "service", serviceId: "S1", outcome: { state: "unavailable" } },
  ] });
});

it("keeps full validated shared membership and explicitly permits a candidate report above the MCP cap", async () => {
  const shared = { ...row, type: "content_based", services: [scope, ...Array.from({ length: 999 }, (_, i) => ({
    id: "S" + String(i).padStart(4, "0") + "x".repeat(45), name: "private shared service",
  }))] };
  const { session } = script(service, { ...list, alert_grouping_settings: [shared] }, { alert_grouping_setting: shared });
  const result = await session.inspect(input, signal);
  expect(result.answer).toEqual({ state: "strategy_only", serviceId: "S1", settingId: "T1", strategy: "content_based" });
  expect(result.observations[2]).toMatchObject({ outcome: { value: { services: expect.arrayContaining(["S1"]) } } });
  const observed = result.observations[2]!;
  if (observed.resource !== "setting" || observed.outcome.state !== "observed") throw new Error("missing detail");
  expect(observed.outcome.value.services).toHaveLength(1000);
  expect(Buffer.byteLength(JSON.stringify(result))).toBeGreaterThan(20_000);
  expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThan(GROUPING_SESSION_MAX_BYTES);
  expect(JSON.stringify(result)).not.toContain("private shared service");
});
