import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  createPagerDutyGroupingObservationContext, pagerDutyGroupingFindingsSchema,
  type PagerDutyGroupingObservationContext,
} from "./observation.js";

const scope = { id: "S1", name: "Checkout" };
const token = "synthetic_grouping_credential_123";
const env = {
  HUGR_PAGERDUTY_API_TOKEN: token,
  HUGR_PAGERDUTY_REGION: "us",
  HUGR_PAGERDUTY_SERVICE_ID: scope.id,
  HUGR_PAGERDUTY_SERVICE_NAME: scope.name,
};
const signal = new AbortController().signal;
const a = "a".repeat(64), b = "b".repeat(64), c = "c".repeat(64), d = "d".repeat(64);
const row = { id: "T1", type: "time", services: ["S1"], config: { timeout: 600 } };
const observedService = { resource: "service", serviceId: "S1", outcome: { state: "observed", value: scope } };
const settings = (value: unknown, page = 1, requestedAfterFingerprint?: string) => ({
  resource: "settings", serviceId: "S1", page,
  ...(requestedAfterFingerprint === undefined ? {} : { requestedAfterFingerprint }),
  outcome: { state: "observed", value },
});
const detail = (value: unknown) => ({ resource: "setting", settingId: "T1", outcome: { state: "observed", value } });
const findings = (answer: unknown, observations: unknown[]) => ({ scope, answer, observations });
const accepted = (value: unknown) => {
  const original = structuredClone(value);
  expect(pagerDutyGroupingFindingsSchema.parse(value)).toEqual(original);
  expect(value).toEqual(original);
};
const rejected = (value: unknown) => expect(pagerDutyGroupingFindingsSchema.safeParse(value).success).toBe(false);

// Literal success oracle, independent of both the inspector and its validator.
const configured = {
  scope: { id: "S1", name: "Checkout" },
  answer: { state: "configured", serviceId: "S1", settingId: "T1", strategy: "time", windowSeconds: 600 },
  observations: [
    { resource: "service", serviceId: "S1", outcome: { state: "observed", value: { id: "S1", name: "Checkout" } } },
    { resource: "settings", serviceId: "S1", page: 1, outcome: { state: "observed", value: {
      alert_grouping_settings: [{ id: "T1", type: "time", services: ["S1"], config: { timeout: 600 } }], total: 1,
    } } },
    { resource: "setting", settingId: "T1", outcome: { state: "observed", value: {
      id: "T1", type: "time", services: ["S1"], config: { timeout: 600 },
    } } },
  ],
};

it("preserves a complete literal timed configuration and exposes a JSON output schema", () => {
  accepted(configured);
  const schema = z.toJSONSchema(pagerDutyGroupingFindingsSchema, { io: "output" });
  expect(schema.type).toBe("object");
  expect(schema.additionalProperties).toBe(false);
  expect(schema.required).toEqual(["scope", "answer", "observations"]);
});

it.each([60, 86400])("accepts the independently observed time boundary %i", timeout => {
  const value = { ...row, config: { timeout } };
  accepted(findings({ state: "configured", serviceId: "S1", settingId: "T1", strategy: "time", windowSeconds: timeout }, [
    observedService, settings({ alert_grouping_settings: [value], total: 1 }), detail(value),
  ]));
});

it("retains zero as until-resolved without publishing a zero-second fixed window", () => {
  accepted({
    scope: { id: "S1", name: "Checkout" },
    answer: { state: "until_resolved", serviceId: "S1", settingId: "T1", strategy: "time" },
    observations: [
      { resource: "service", serviceId: "S1", outcome: { state: "observed", value: { id: "S1", name: "Checkout" } } },
      { resource: "settings", serviceId: "S1", page: 1, outcome: { state: "observed", value: {
        alert_grouping_settings: [{ id: "T1", type: "time", services: ["S1"] }], total: 1,
      } } },
      { resource: "setting", settingId: "T1", outcome: { state: "observed", value: {
        id: "T1", type: "time", services: ["S1"], config: { timeout: 0 },
      } } },
    ],
  });
});

it.each(["intelligent", "content_based", "content_based_intelligent"])(
  "keeps %s as a strategy observation even with independently reported timeout metadata", strategy => {
    const value = { ...row, type: strategy, config: { timeout: 0 } };
    const report = findings({ state: "strategy_only", serviceId: "S1", settingId: "T1", strategy }, [
      observedService, settings({ alert_grouping_settings: [value], total: 1 }), detail(value),
    ]);
    accepted(report);
    rejected({ ...report, answer: { ...report.answer as object, windowSeconds: 0 } });
  });

it("requires complete empty coverage for absence and preserves null cursor observations", () => {
  accepted(findings({ state: "absent", serviceId: "S1" }, [observedService, settings({
    alert_grouping_settings: [], total: 0, afterFingerprint: null, beforeFingerprint: null,
  })]));
});

it.each([{}, { total: null }, { total: 1 }])("retains unknown empty coverage for %j", metadata => {
  const report = findings({ state: "list_incomplete", serviceId: "S1", settingIds: [], reason: "coverage_unknown" }, [
    observedService, settings({ alert_grouping_settings: [], ...metadata }),
  ]);
  accepted(report);
  rejected({ ...report, answer: { state: "absent", serviceId: "S1" } });
});

it("keeps null and omitted metadata distinct without coercing either", () => {
  for (const metadata of [{}, { total: null, afterFingerprint: null, beforeFingerprint: null }]) {
    const report = findings({ state: "list_incomplete", serviceId: "S1", settingIds: ["T1"], reason: "coverage_unknown" }, [
      observedService, settings({ alert_grouping_settings: [row], ...metadata }),
    ]);
    accepted(report);
    const parsed = pagerDutyGroupingFindingsSchema.parse(report).observations[1]!;
    if (parsed.resource !== "settings" || parsed.outcome.state !== "observed") throw Error("missing page");
    expect(Object.hasOwn(parsed.outcome.value, "total")).toBe(Object.hasOwn(metadata, "total"));
    expect(Object.hasOwn(parsed.outcome.value, "afterFingerprint")).toBe(Object.hasOwn(metadata, "afterFingerprint"));
    expect(Object.hasOwn(parsed.outcome.value, "beforeFingerprint")).toBe(Object.hasOwn(metadata, "beforeFingerprint"));
  }
});

const multiple = findings({ state: "multiple_settings", serviceId: "S1", settingIds: ["T1", "T2"] }, [
  observedService,
  settings({ alert_grouping_settings: [{ ...row, id: "T2" }], total: 2, afterFingerprint: a }),
  settings({ alert_grouping_settings: [row], total: 2, afterFingerprint: null, beforeFingerprint: b }, 2, a),
]);

it("retains the entire cursor sequence and sorts only the independently derived answer IDs", () => {
  accepted(multiple);
  rejected({ ...multiple, answer: { state: "multiple_settings", serviceId: "S1", settingIds: ["T2", "T1"] } });
  rejected({ ...multiple, answer: { state: "multiple_settings", serviceId: "S1", settingIds: ["T1", "T3"] } });
});

it("accepts a numeric total first observed on a later page", () => {
  accepted(findings({ state: "multiple_settings", serviceId: "S1", settingIds: ["T1", "T2"] }, [
    observedService,
    settings({ alert_grouping_settings: [row], total: null, afterFingerprint: a }),
    settings({ alert_grouping_settings: [{ ...row, id: "T2" }], total: 2 }, 2, a),
  ]));
});

it.each(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed"])(
  "retains typed %s observations at each failing stage", reason => {
    accepted(findings({ state: "service_unavailable", reason }, [
      { resource: "service", serviceId: "S1", outcome: { state: reason } },
    ]));
    accepted(findings({ state: "list_unavailable", serviceId: "S1", reason }, [observedService,
      { resource: "settings", serviceId: "S1", page: 1, outcome: { state: reason } },
    ]));
    accepted(findings({ state: "detail_unavailable", serviceId: "S1", settingId: "T1", reason }, [
      observedService, settings({ alert_grouping_settings: [row], total: 1 }),
      { resource: "setting", settingId: "T1", outcome: { state: reason } },
    ]));
  });

it("retains a literal complete first page and the requested cursor on a later rate limit", () => {
  accepted({
    scope: { id: "S1", name: "Checkout" },
    answer: { state: "list_incomplete", serviceId: "S1", settingIds: ["T1"], reason: "rate_limited" },
    observations: [
      { resource: "service", serviceId: "S1", outcome: { state: "observed", value: { id: "S1", name: "Checkout" } } },
      { resource: "settings", serviceId: "S1", page: 1, outcome: { state: "observed", value: {
        alert_grouping_settings: [{ id: "T1", type: "time", services: ["S1"], config: { timeout: 600 } }],
        total: 2, afterFingerprint: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      } } },
      { resource: "settings", serviceId: "S1", page: 2,
        requestedAfterFingerprint: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        outcome: { state: "rate_limited" } },
    ],
  });
});

it.each([{ id: "S2", name: "Checkout" }, { id: "S1", name: "Checkout\nother" }])(
  "retains a mismatched returned service %j", returned => {
    accepted(findings({ state: "service_mismatch" }, [
      { resource: "service", serviceId: "S1", outcome: { state: "observed", value: returned } },
    ]));
  });

it("retains all rows of a page whose second reference is foreign", () => {
  const report = findings({ state: "reference_mismatch", serviceId: "S1" }, [observedService, settings({
    alert_grouping_settings: [row, { ...row, id: "T2", services: ["S2"] }, { ...row, id: "T3" }], total: 3,
  })]);
  accepted(report);
  rejected({ ...report, answer: { state: "multiple_settings", serviceId: "S1", settingIds: ["T1", "T2", "T3"] } });
});

it("retains the rows after a duplicate while deriving only the prefix accepted by the inspector", () => {
  const report = findings({ state: "list_incomplete", serviceId: "S1", settingIds: ["T1", "T2"], reason: "duplicate" }, [
    observedService, settings({ alert_grouping_settings: [{ ...row, id: "T2" }, row, { ...row, id: "T2" }, { ...row, id: "T3" }], total: 4 }),
  ]);
  accepted(report);
  rejected({ ...report, answer: { state: "list_incomplete", serviceId: "S1", settingIds: ["T1", "T2", "T3"], reason: "duplicate" } });
});

it.each([
  { id: "T2" }, { type: "intelligent" }, { services: ["S2"] },
  { services: ["S1", "S2"] }, { config: { timeout: 120 } },
])("retains changed detail values %j without attributing them to the list", change => {
  const report = findings({ state: "detail_mismatch", serviceId: "S1", settingId: "T1" }, [
    observedService, settings({ alert_grouping_settings: [row], total: 1 }), detail({ ...row, ...change }),
  ]);
  accepted(report);
  rejected({ ...report, answer: configured.answer });
});

it.each([
  ["unexpected first before", [settings({ alert_grouping_settings: [row], total: 1, beforeFingerprint: a })], []],
  ["empty continuation", [settings({ alert_grouping_settings: [row], total: 2, afterFingerprint: a }),
    settings({ alert_grouping_settings: [], total: 2 }, 2, a)], ["T1"]],
  ["changed total", [settings({ alert_grouping_settings: [row], total: 2, afterFingerprint: a }),
    settings({ alert_grouping_settings: [{ ...row, id: "T2" }], total: 3 }, 2, a)], ["T1"]],
  ["repeated cursor", [settings({ alert_grouping_settings: [row], afterFingerprint: a }),
    settings({ alert_grouping_settings: [{ ...row, id: "T2" }], afterFingerprint: a }, 2, a)], ["T1", "T2"]],
  ["continuation after total", [settings({ alert_grouping_settings: [row], total: 1, afterFingerprint: a })], ["T1"]],
  ["empty initial continuation", [settings({ alert_grouping_settings: [], afterFingerprint: a })], []],
] as const)("retains a pagination mismatch: %s", (_label, pages, settingIds) => {
  accepted(findings({ state: "list_incomplete", serviceId: "S1", settingIds, reason: "pagination_mismatch" }, [
    observedService, ...pages,
  ]));
});

it("keeps four full pages, all 400 observed IDs, and the page-limit reason", () => {
  const ids = Array.from({ length: 400 }, (_, i) => "T" + String(i).padStart(3, "0"));
  const pages = [a, b, c, d].map((cursor, index) => settings({
    alert_grouping_settings: ids.slice(index * 100, index * 100 + 100).map(id => ({ ...row, id })),
    afterFingerprint: cursor,
  }, index + 1, index ? [a, b, c][index - 1] : undefined));
  accepted(findings({ state: "list_incomplete", serviceId: "S1", settingIds: ids, reason: "page_limit" }, [
    observedService, ...pages,
  ]));
});

it("rejects missing, reordered, extra and incorrectly linked reads", () => {
  for (const observations of [
    [], configured.observations.slice(0, 2), configured.observations.slice(1),
    [configured.observations[1], configured.observations[0], configured.observations[2]],
    [...configured.observations, configured.observations[2]],
    Array.from({ length: 7 }, () => observedService),
    [observedService, settings({ alert_grouping_settings: [row], total: 1 }, 2), detail(row)],
    [observedService, settings({ alert_grouping_settings: [row], total: 1 }, 1, a), detail(row)],
    [observedService, settings({ alert_grouping_settings: [row], total: 1 }), { ...detail(row), settingId: "T2" }],
  ]) rejected({ ...configured, observations });
  rejected({ ...multiple, observations: [multiple.observations[0], multiple.observations[1],
    settings({ alert_grouping_settings: [row], total: 2 }, 2, b)] });
  rejected(findings({ state: "service_unavailable", reason: "timeout" }, [
    { resource: "service", serviceId: "S1", outcome: { state: "timeout" } },
    settings({ alert_grouping_settings: [], total: 0 }),
  ]));
});

it.each([
  { state: "outside_scope" }, { ...configured.answer, windowSeconds: 0 },
  { ...configured.answer, windowSeconds: 59 }, { ...configured.answer, windowSeconds: 86401 },
  { ...configured.answer, windowSeconds: 120 }, { ...configured.answer, windowSeconds: "600" },
  { ...configured.answer, strategy: "intelligent" }, { ...configured.answer, serviceId: "S2" },
  { ...configured.answer, settingId: "T2" }, { ...configured.answer, score: 100 },
  { state: "absent", serviceId: "S1" },
])("rejects a false or out-of-contract answer (%#)", answer => rejected({ ...configured, answer }));

it("rejects caller-scope state even when paired with no observations", () => {
  rejected(findings({ state: "outside_scope" }, []));
});

it.each([
  { ...row, services: [] }, { ...row, services: ["S1", "S1"] },
  { ...row, services: ["S2", "S1"] }, { ...row, services: [{ id: "S1" }] },
  { ...row, services: Array.from({ length: 1001 }, (_, i) => "S" + String(i).padStart(4, "0")) },
  { ...row, id: "../T1" }, { ...row, type: "new_strategy" },
  { ...row, type: "content_based_intelligent", services: ["S1", "S2"] },
  { ...row, config: { timeout: 59 } }, { ...row, config: { timeout: 86401 } },
  { ...row, config: { timeout: 60.5 } }, { ...row, config: { timeout: "600" } },
  { ...row, config: { timeout: null } }, { ...row, config: { timeout: 600, private: true } },
])("rejects a transformed, malformed or noncanonical accepted row (%#)", value => {
  rejected(findings(configured.answer, [observedService, settings({ alert_grouping_settings: [value], total: 1 }), detail(value)]));
});

it("rejects unknown fields at every published level and does not trim supplied names", () => {
  for (const value of [
    { ...configured, admission: {} }, { ...configured, scope: { ...scope, token } },
    { ...configured, scope: { ...scope, name: " Checkout" } },
    { ...configured, scope: { ...scope, name: "Check\nout" } },
    { ...configured, scope: { ...scope, id: "S2" } },
    { ...configured, observations: [{ ...observedService, private: true }, ...configured.observations.slice(1)] },
    { ...configured, observations: [{ ...observedService, serviceId: "S2" }, ...configured.observations.slice(1)] },
    { ...configured, observations: [{ ...observedService, outcome: { state: "observed", value: { ...scope, private: true } } }, ...configured.observations.slice(1)] },
    { ...configured, observations: [{ ...observedService, outcome: { state: "observed", value: { ...scope, name: "Checkout " } } }, ...configured.observations.slice(1)] },
    findings(configured.answer, [observedService, settings({ alert_grouping_settings: [row], total: 1, more: false }), detail(row)]),
    findings(configured.answer, [observedService, settings({ alert_grouping_settings: [row], total: 1, afterFingerprint: "raw-cursor" }), detail(row)]),
    findings(configured.answer, [observedService, settings({ alert_grouping_settings: [row], total: 1 }), detail({ ...row, private: true })]),
    findings({ state: "service_unavailable", reason: "timeout" }, [{ resource: "service", serviceId: "S1", outcome: { state: "timeout", value: scope } }]),
  ]) rejected(value);
});

it("allows a returned-name mismatch without transforming its evidence", () => {
  const returned = { ...scope, name: "Other" };
  accepted(findings({ state: "service_mismatch" }, [{
    resource: "service", serviceId: "S1", outcome: { state: "observed", value: returned },
  }]));
});

const contexts: PagerDutyGroupingObservationContext[] = [];
function context(fetcher: (request: Request) => Promise<Response>, localEnv = env) {
  const created = createPagerDutyGroupingObservationContext(localEnv, fetcher);
  if (!created) throw Error("missing test context");
  contexts.push(created);
  return created;
}
afterEach(() => contexts.splice(0).forEach(item => item.session.close()));

it("returns no context when the four explicit variables are absent", () => {
  const fetcher = vi.fn();
  expect(createPagerDutyGroupingObservationContext({}, fetcher)).toBeNull();
  expect(createPagerDutyGroupingObservationContext({ PAGERDUTY_API_TOKEN: token }, fetcher)).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});

it.each(Object.keys(env))("delegates partial-configuration rejection without echo: %s", missing => {
  const fetcher = vi.fn();
  const partial = { ...env, [missing]: undefined };
  expect(() => createPagerDutyGroupingObservationContext(partial, fetcher)).toThrow(/^invalid_pagerduty_local_configuration$/);
  expect(fetcher).not.toHaveBeenCalled();
});

it("reads only one snapshot of each explicit variable and freezes its credential-free public scope", () => {
  const reads: string[] = [];
  const source: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) Object.defineProperty(source, key, {
    get() { reads.push(key); return value; },
  });
  Object.defineProperty(source, "UNRELATED_SECRET", { get() { throw Error("unrelated environment read"); } });
  const created = context(vi.fn(), source as typeof env);
  expect(reads).toEqual(Object.keys(env));
  expect(Object.keys(created)).toEqual(["scope", "session"]);
  expect(created.scope).toEqual(scope);
  expect(Object.isFrozen(created)).toBe(true);
  expect(Object.isFrozen(created.scope)).toBe(true);
  expect(Reflect.set(created.scope, "id", "S2")).toBe(false);
  expect(Reflect.set(created, "scope", { id: "S2", name: "Other" })).toBe(false);
  expect(JSON.stringify(created)).not.toContain(token);
});

it("connects the original session to the frozen scope and matches the complete literal oracle", async () => {
  const responses = [
    { service: { ...scope, private: token } },
    { alert_grouping_settings: [{ ...row, services: [{ ...scope, private: token }] }], total: 1 },
    { alert_grouping_setting: { ...row, services: [scope] } },
  ];
  const fetcher = vi.fn(async (_request: Request) => Response.json(responses.shift()));
  const source = { ...env };
  const created = context(fetcher, source);
  source.HUGR_PAGERDUTY_SERVICE_ID = "S2";
  source.HUGR_PAGERDUTY_SERVICE_NAME = "Other";
  source.HUGR_PAGERDUTY_API_TOKEN = "changed_after_creation";
  source.HUGR_PAGERDUTY_REGION = "eu";
  const result = await created.session.inspect({ serviceName: created.scope.name }, signal);
  const report = { scope: created.scope, ...result };
  expect(report).toEqual(configured);
  accepted(report);
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(fetcher.mock.calls.map(([request]) => new URL(request.url).pathname)).toEqual([
    "/services/S1", "/alert_grouping_settings", "/alert_grouping_settings/T1",
  ]);
  for (const [request] of fetcher.mock.calls) {
    expect(new URL(request.url).origin).toBe("https://api.pagerduty.com");
    expect(request.headers.get("Authorization")).toBe("Token token=" + token);
  }
  expect(JSON.stringify(report)).not.toContain(token);
});

it("keeps all 1,000 shared members in the unchanged session and leaves the MCP byte gate to the publisher", async () => {
  const members = ["S1", ...Array.from({ length: 999 }, (_, i) => "S" + String(i).padStart(4, "0") + "x".repeat(45))].sort();
  const projected = { ...row, type: "content_based", services: members };
  const shared = { ...projected, services: members.map(id => ({ id, name: "discarded member name" })) };
  const responses = [{ service: scope }, { total: 1, alert_grouping_settings: [shared] }, { alert_grouping_setting: shared }];
  const created = context(async () => Response.json(responses.shift()));
  const result = await created.session.inspect({ serviceName: created.scope.name }, signal);
  const report = { scope: created.scope, ...result };
  expect(report).toEqual(findings({ state: "strategy_only", serviceId: "S1", settingId: "T1", strategy: "content_based" }, [
    observedService, settings({ alert_grouping_settings: [projected], total: 1 }), detail(projected),
  ]));
  accepted(report);
  const bytes = Buffer.byteLength(JSON.stringify(report));
  expect(bytes).toBeGreaterThan(20_000);
  expect(JSON.stringify(report)).not.toContain("discarded member name");
  console.info("HUGR_GROUPING_OBSERVATION_SOURCE " + JSON.stringify({ reads: result.observations.length, members: members.length, findingsBytes: bytes }));
});
