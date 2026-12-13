// Fixed synthetic host, not a production entrypoint. No ambient provider
// configuration, endpoint selection, network fallback or dynamic tool loading.
import assert from "node:assert/strict";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createPagerDutyGroupingObservationContext } from "@hugr/pagerduty/grouping-observation-pilot";
import { createPagerDutyGroupingCandidate } from "../src/candidates/pagerduty-grouping-observation.js";
import { createLocalServer } from "../src/server.js";
import { readResultTextMode } from "../src/result-text.js";
import { PAGERDUTY_GROUPING_SOURCES, PAGERDUTY_MOCK_TOKEN, PAGERDUTY_MOCK_SCOPE } from "./pagerduty-grouping-sources.mjs";

const [scenario, mode, ...extra] = process.argv.slice(2);
const fixture = PAGERDUTY_GROUPING_SOURCES.find(item => item.scenario === scenario);
if (!fixture || extra.length || (mode !== "json" && mode !== "summary")) throw Error("invalid_fixture_configuration");
let reads = 0;
const context = createPagerDutyGroupingObservationContext(scenario === "not_configured" ? {} : {
  HUGR_PAGERDUTY_API_TOKEN: PAGERDUTY_MOCK_TOKEN,
  HUGR_PAGERDUTY_REGION: "us",
  HUGR_PAGERDUTY_SERVICE_ID: PAGERDUTY_MOCK_SCOPE.id,
  HUGR_PAGERDUTY_SERVICE_NAME: PAGERDUTY_MOCK_SCOPE.name,
}, async request => {
  const expected = fixture.reads[reads++];
  assert.ok(expected, "Unexpected provider request");
  const url = new URL(request.url);
  assert.equal(url.origin, "https://api.pagerduty.com");
  assert.equal(url.pathname, expected.path);
  assert.deepEqual(Object.fromEntries(url.searchParams), expected.query);
  assert.equal(request.method, "GET");
  assert.equal(request.redirect, "error");
  assert.equal(request.body, null);
  assert.equal(request.signal.aborted, false);
  assert.deepEqual(Object.fromEntries(request.headers), {
    authorization: "Token token=" + PAGERDUTY_MOCK_TOKEN,
    accept: "application/vnd.pagerduty+json;version=2",
    "content-type": "application/json",
  });
  // Emit only a fixed marker, never headers, cursor values or response bodies.
  process.stderr.write("HUGR_PAGERDUTY_MOCK_HTTP " + JSON.stringify({ read: reads, checkedRequest: true }) + "\n");
  return Response.json(expected.body, { status: expected.status ?? 200 });
});
const candidate = createPagerDutyGroupingCandidate(context);
assert.equal(candidate.id, "pagerduty/alert_grouping_diagnosis");
assert.equal(candidate.descriptor.name, "pd_service_grouping_observation");
assert.deepEqual(candidate.descriptor.annotations, {
  readOnlyHint: true, destructiveHint: false, openWorldHint: true,
});
const registry = new Map([[candidate.descriptor.name, candidate]]);
const server = createLocalServer(registry, { textMode: readResultTextMode(mode) });
server.onclose = () => context?.session.close();
process.once("exit", () => context?.session.close());
try {
  await server.connect(new StdioServerTransport());
} catch (error) {
  context?.session.close();
  throw error;
}
