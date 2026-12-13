import assert from "node:assert/strict";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createPagerDutyGroupingAcceptanceHost } from "../src/acceptance/pagerduty-grouping-host.js";
import { PAGERDUTY_GROUPING_SOURCES, PAGERDUTY_MOCK_SCOPE, PAGERDUTY_MOCK_TOKEN } from "./pagerduty-grouping-sources.mjs";

const [scenario, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0);
assert.ok(["configured", "late_page_failure", "budget_exceeded"].includes(scenario ?? ""));
const fixture = PAGERDUTY_GROUPING_SOURCES.find(item => item.scenario === scenario)!;
let reads = 0;
const host = createPagerDutyGroupingAcceptanceHost({
  HUGR_PAGERDUTY_API_TOKEN: PAGERDUTY_MOCK_TOKEN, HUGR_PAGERDUTY_REGION: "us",
  HUGR_PAGERDUTY_SERVICE_ID: PAGERDUTY_MOCK_SCOPE.id, HUGR_PAGERDUTY_SERVICE_NAME: PAGERDUTY_MOCK_SCOPE.name,
}, {
  onHttpAttempt: attempt => process.stderr.write("HUGR_PAGERDUTY_HTTP_ATTEMPT " + JSON.stringify({ attempt }) + "\n"),
  fetcher: async request => {
    const expected = fixture.reads[reads++];
    assert.ok(expected, "Unexpected synthetic read");
    const url = new URL(request.url);
    assert.equal(url.origin, "https://api.pagerduty.com");
    assert.equal(url.pathname, expected.path);
    assert.deepEqual(Object.fromEntries(url.searchParams), expected.query);
    assert.equal(request.method, "GET");
    assert.equal(request.redirect, "error");
    assert.equal(request.body, null);
    assert.deepEqual(Object.fromEntries(request.headers), {
      accept: "application/vnd.pagerduty+json;version=2", authorization: "Token token=" + PAGERDUTY_MOCK_TOKEN,
      "content-type": "application/json",
    });
    return Response.json(expected.body, { status: expected.status ?? 200 });
  },
});
process.once("SIGINT", () => { void host.close(); });
process.once("SIGTERM", () => { void host.close(); });
await host.server.connect(new StdioServerTransport());
