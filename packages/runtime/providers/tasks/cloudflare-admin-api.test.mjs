import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectDecisions, preflight } from "../session.mjs";
import { checkRequest } from "../../test/reviewed-operations.mjs";
import { collectors } from "./cloudflare.mjs";
import { tasks } from "./cloudflare.examples.mjs";

const campaign = "cloudflare/campaign_ioc_investigation", messages = "cloudflare/threat_triage";
const modes = "cloudflare/waf_rule_investigation", accountId = "a".repeat(32);
const now = 1700000000, date = seconds => new Date((now - seconds) * 1000).toISOString();
const selection = (id, options) => ({ version: 1, sources: [{ id, options }] });
const envelope = result => ({ success: true, errors: [], messages: [], result });
const invalid = { code: "invalid_observation" };

async function run(id, options, mock, history, at = now) {
  const config = selection(id, options);
  if (history) config.history = history;
  const [tool] = (await collectDecisions(config, {
    env: { CLOUDFLARE_API_TOKEN: "synthetic", HUGR_MCP_HISTORY_KEY: "d".repeat(64) },
    clock: () => at * 1000,
    async fetchImpl(url, init) {
      assert.equal(url.origin, "https://api.cloudflare.com");
      assert.equal(init.method, "GET");
      checkRequest(id, url, init);
      const value = mock(url.pathname, Object.fromEntries(url.searchParams));
      return value instanceof Response ? value : Response.json(value);
    },
  })).values();
  const { findings } = (await tool.invoke({}, new AbortController().signal)).structuredContent;
  assert.equal(findings.kind, id === modes ? "direct" : "hybrid");
  assert.deepEqual(findings.query, {});
  assert.doesNotMatch(JSON.stringify(findings), /private|synthetic/);
  assert(!JSON.stringify(findings.answer).includes(accountId));
  return findings.answer;
}

function cases() {
  const { issues, ...base } = structuredClone(tasks[campaign].options);
  return { ...base, caseAudit: { accountId, complete: true, cases: issues.rows.map(({ references }, i) =>
    ({ issueId: "privateIssue" + i, references })) } };
}
function audit(issue, n, current_value, age = 10) {
  return { id: "00000000-0000-7000-8000-" + String(n).padStart(12, "0"),
    issue_id: "privateIssue" + issue, changed_at: date(age), field_changed: "status", current_value,
    changed_by: "private", rationale: "private" };
}
const page = (rows, cursor) => ({ ...envelope(rows), result_info: { count: rows.length, per_page: 50, cursor } });

test("only host-listed case status histories are read, including ties across cursor pages", async () => {
  const paths = [];
  const answer = await run(campaign, cases(), (path, { cursor, ...query }) => {
    paths.push(path);
    assert.deepEqual(query, { order: "desc", field_changed: "status", before: date(0), per_page: "50" });
    if (path.endsWith("/privateIssue1/audit-log")) return page([audit(1, 3, "active")]);
    if (!cursor) return page([audit(0, 1, "active")], "next+opaque");
    assert.equal(cursor, "next+opaque");
    return page([audit(0, 2, "resolved")]);
  });
  const path = "/client/v4/accounts/" + accountId + "/security-center/insights/";
  assert.deepEqual(paths, [0, 0, 1].map(i => path + "privateIssue" + i + "/audit-log"));
  assert.deepEqual(answer.open.map(r => r.indicators), [["iA"]]);
  assert.deepEqual(answer.unknown.map(r => r.indicators), [["iA", "iB"]]);
  assert.equal(answer.issuesComplete, false);
  assert.equal(answer.followUp[1].status, "uncertain");
});

test("case coverage cannot come from absent status events or unverified links", async () => {
  const options = cases();
  options.caseAudit.cases.length = 1;
  for (const rows of [[], [audit(0, 1, null)]]) {
    const answer = await run(campaign, options, () => page(rows));
    assert.equal(answer.unknown.length, 1);
    assert.equal(answer.issuesComplete, false);
  }
  const result = await run(campaign, options, () => page([audit(0, 2, "resolved"), audit(0, 1, "active", 12)]));
  assert.deepEqual(result.withoutOpenIssue, ["iA", "iB"]);
  for (const response of [page([audit(1, 1, "active")]), page([audit(0, 1, "active", -1)]),
    page([audit(0, 1, "other")]), page([audit(0, 1, "active", 20), audit(0, 2, "resolved")]),
    page([audit(0, 1, "active"), audit(0, 1, "active")]), page([], "truncated"),
    { ...page([]), result_info: { count: 1, per_page: 50 } }]) {
    await assert.rejects(run(campaign, options, () => response), invalid);
  }
  let i = 0;
  await assert.rejects(run(campaign, options, () => page([audit(0, ++i, "active")], "same")), invalid);
  await assert.rejects(run(campaign, options, () => page([audit(0, ++i, "active")], "c" + i)), { code: "read_limit" });
});

test("the largest repeated case links fit the report bound without retaining provider text", async () => {
  const options = cases(), source = options.indicators.rows[0];
  options.indicators.rows = Array.from({ length: 24 }, (_, i) => ({ ...source, id: "i" + String(i).padStart(23, "0") }));
  options.caseAudit.cases = options.indicators.rows.map((_, i) => ({
    issueId: "privateIssue" + i, references: [{ type: source.type, value: source.value }],
  }));
  let i = 0;
  const result = await run(campaign, options, () => {
    const issue = i++;
    return page([{ ...audit(issue, issue + 1, "active"), rationale: "private".repeat(4000) }]);
  });
  assert.equal(result.open.length, 24);
  assert.equal(result.open[23].indicators.length, 24);
  assert(Buffer.byteLength(JSON.stringify(result)) < 20000);
});

const workflowName = "privateWorkflow";
function reviews(...instances) {
  return { account: "org", message: "mail", ttlSeconds: 60,
    findings: { account: "org", message: "mail", complete: true, rows: [{ id: "ref", address: "link" }] },
    reviewWorkflow: { accountId, workflowName, instances, complete: true } };
}
function finished(instanceId, output = "clean", age = 5) {
  return { status: "complete", success: true, error: null, rollback: null, output, start: date(120), end: date(age),
    params: { accountId, workflowName, instanceId, message: "mail", address: "link" } };
}
test("review workload uses recorded workflow results, expiry and scoped partial ledgers", async t => {
  const directory = await mkdtemp(join(tmpdir(), "hugr-reviews-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const history = { directory };
  const options = { ...reviews("privateA"), rememberReviews: true };
  const first = await run(messages, options, (path, query) => {
    assert.equal(path, "/client/v4/accounts/" + accountId + "/workflows/privateWorkflow/instances/privateA");
    assert.deepEqual(query, { simple: "true" });
    return envelope(finished("privateA"));
  }, history);
  assert.equal(first.references[0].status, "current");
  assert.equal(first.workload.nextExpiry.inSeconds, 55);
  options.reviewWorkflow.complete = false;
  await assert.rejects(run(messages, options, () => envelope(finished("privateA", "malicious")), history, now + 1), invalid);
  options.reviewWorkflow.instances = ["privateB"];
  const conflict = await run(messages, options, () => envelope(finished("privateB", "malicious")), history, now + 2);
  assert.equal(conflict.references[0].status, "conflict");
  assert.equal(conflict.references[0].latest.length, 2);
  options.reviewWorkflow.workflowName = "privateOther";
  const other = await run(messages, options, () => {
    const result = finished("privateB");
    result.params.workflowName = "privateOther";
    return envelope(result);
  }, history, now + 3);
  assert.equal(other.references[0].status, "partial_history");
  assert.equal(other.references[0].latest.length, 1);
  const expired = await run(messages, reviews("privateC"), () => envelope(finished("privateC", "clean", 60)));
  assert.equal(expired.references[0].status, "expired");
});

test("an unfinished, foreign or unsupported review never contributes a conclusion", async () => {
  const row = finished("privateA");
  for (const change of [{ status: "running" }, { success: false }, { output: "unknown" }, { end: date(-1) },
    { end: date(130) }, { error: {} }, { rollback: { outcome: "complete" } },
    ...Object.keys(row.params).map(k => ({ params: { ...row.params, [k]: k === "accountId" ? "b".repeat(32) : "other" } }))]) {
    await assert.rejects(run(messages, reviews("privateA"), () => envelope({ ...row, ...change })), invalid);
  }
  await assert.rejects(run(messages, reviews("privateA"), () => ({ ...envelope(row), result_info: { cursor: "more" } })), invalid);
});

const zoneId = "b".repeat(32), rulesetId = "c".repeat(32), ruleId = "d".repeat(32), managedRulesetId = "e".repeat(32);
const scope = { managedTags: { accountId, zoneId, rulesetId, ruleId, managedRulesetId, approvedVersion: "7" } };
const zonePath = "/client/v4/zones/" + zoneId;
function captures(edit = () => {}) {
  return (path, query) => {
    assert.deepEqual(query, {});
    if (path === zonePath) return envelope({ id: zoneId, account: { id: accountId } });
    const old = path.endsWith("/versions/7");
    assert.equal(path, zonePath + "/rulesets/" + rulesetId + (old ? "/versions/7" : ""));
    const categories = [{ category: "privateTagA", enabled: old }, { category: "privateTagB" }];
    const row = { id: rulesetId, kind: "zone", phase: "http_request_firewall_managed",
      last_updated: date(old ? 20 : 10), version: old ? "7" : "9",
      rules: [{ id: ruleId, action: "execute", action_parameters: { id: managedRulesetId, overrides: { categories } } }] };
    edit(row, old);
    return envelope(row);
  };
}
test("managed tag overrides compare only explicit flags in one versioned execution rule", async () => {
  const answer = await run(modes, scope, captures());
  assert.equal(answer.approvedAt, now - 20);
  assert.equal(answer.currentAt, now);
  assert.equal(answer.groups.find(g => g.approved === "on").current, "off");
  assert.deepEqual(answer.groups.map(g => g.status).sort(), ["changed", "pending"]);
  assert.doesNotMatch(JSON.stringify(answer), /[a-f0-9]{32}/);
  const empty = await run(modes, scope, captures(r => { r.rules[0].action_parameters.overrides.categories = []; }));
  assert.equal(empty.groups.length, 0);
});
test("managed tag comparisons reject wrong scope, absent lists, unstable versions and ambiguous identities", async () => {
  for (const edit of [r => { r.id = zoneId; }, r => { r.phase = "other"; }, r => { r.rules[0].id = zoneId; },
    r => { r.rules[0].action_parameters.id = zoneId; }, r => { r.rules.push(r.rules[0]); },
    r => { delete r.rules[0].action_parameters.overrides; }, r => { r.last_updated = date(-1); },
    r => { r.rules[0].action_parameters.overrides.categories.push({ category: "privateTagA" }); },
    (r, old) => { if (!old) r.version = "7"; }, (r, old) => { if (!old) r.last_updated = date(25); }]) {
    await assert.rejects(run(modes, scope, captures(edit)), invalid);
  }
  await assert.rejects(run(modes, scope, () => envelope({ id: zoneId, account: { id: zoneId } })), invalid);
});

test("provider selectors are host-only, mutually exclusive with local evidence and require credentials", async () => {
  for (const [id, options, selector] of [[campaign, cases(), "caseAudit"],
    [messages, reviews("privateA"), "reviewWorkflow"], [modes, scope, "managedTags"]]) {
    const entry = collectors[id];
    assert(!entry.evidenceFields.includes(selector));
    assert.equal(entry.kindFor(tasks[id].options), "local");
    assert(!entry.config.safeParse({ ...tasks[id].options, ...options }).success);
    await assert.rejects(preflight(selection(id, options), { env: {} }), { code: "not_configured" });
    await assert.rejects(run(id, options, () => new Response(null, { status: 403 })), { code: "access_denied" });
    await assert.rejects(run(id, options, () => new Response(null, { status: 429 })), { code: "rate_limited" });
  }
  assert(!collectors[messages].config.safeParse(reviews("../bad")).success);
});
