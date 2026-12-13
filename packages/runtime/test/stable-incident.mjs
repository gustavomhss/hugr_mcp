import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const [, , launcher] = process.argv;
assert(process.argv.length === 3 && isAbsolute(launcher));

// Did a monitor interruption coincide with unrecovered ticket payments?
// Which services can the operator confirm are still affected?
const start = 1767225600;
const end = start + 300;
const span = (a, b) => ({ start: start + a, end: start + b });
const charge = (order, second, state) => ({
  order, state, at: start + second, event: "evt" + second, attempt: "attempt" + second
});
const payments = "investigate_payment_failure";
const impact = "investigate_incident_blast_radius";
const incident = {
  version: 1, service: "tickets", environment: "test", start, end,
  questions: [payments, impact],
  sources: [
    {
      id: "stripe/payment_failure_triage",
      query: { windowStart: start, windowEnd: end, cutoff: end },
      data: {
        coveredFrom: start, coveredThrough: end, ordersComplete: true, eventsComplete: true,
        orders: [
          { order: "retry", createdAt: start + 25 },
          { order: "decline", createdAt: start + 60 },
          { order: "waiting", createdAt: start + 174 }
        ],
        events: [
          charge("retry", 82, "failed"), charge("decline", 100, "failed"),
          charge("retry", 113, "succeeded"), charge("waiting", 183, "pending")
        ]
      }
    },
    {
      id: "cloudflare/incident_triage",
      options: {
        monitor: "kiosk", window: { start, end },
        observations: {
          monitor: "kiosk", coverage: [span(0, 170), span(200, 300)],
          interruptions: [span(70, 100)], interruptionsComplete: true
        }
      }
    },
    {
      id: "pagerduty/incident_health_snapshot",
      query: { incidentId: "matinee", minimumStableMinutes: 2 },
      data: {
        incidentId: "matinee", openedAt: start, cutoff: end,
        servicesComplete: true, historyComplete: true,
        services: [{ serviceId: "tickets" }, { serviceId: "seating" }],
        intervals: [
          { serviceId: "tickets", state: "operational", ...span(0, 65) },
          { serviceId: "tickets", state: "impacted", ...span(65, 120) },
          { serviceId: "tickets", state: "operational", ...span(120, 300) },
          { serviceId: "seating", state: "operational", ...span(0, 170) }
        ]
      }
    },
    {
      id: "aws-cloudwatch/log_error_investigation",
      query: { service: "tickets", changeAt: start + 60 },
      data: {
        scopeAlias: "boxoffice", service: "tickets", start, end, coverage: "complete", gaps: [],
        events: [{ id: "timeout", at: start + 91, code: "504", operation: "reserve", orderAlias: null }]
      }
    }
  ]
};

const cwd = await mkdtemp(join(tmpdir(), "hugr-tickets-"));
const client = new Client({ name: "box-office", version: "1.0.0" });
try {
  const file = join(cwd, "case.json");
  await writeFile(file, JSON.stringify(incident), { mode: 0o600 });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [launcher, "--investigate", file], cwd, env: { HOME: cwd, PATH: "" }
  }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), [impact, payments]);

  async function investigate(name) {
    const result = await client.callTool({ name, arguments: { detail: "evidence" } });
    assert(!result.isError, name);
    assert.equal(result.structuredContent.tool, name);
    const report = result.structuredContent.findings;
    assert.equal(report.outcome, "observed");
    assert.equal(report.coverage, "partial");
    assert.equal(report.causality, "not_established");
    assert.equal(report.omittedIntervals, 0);
    return report;
  }

  // The only failure inside the interruption recovered. The other touches its
  // exclusive end. The pending attempt falls in a 30-second monitoring gap.
  const payment = await investigate(payments);
  const stripe = payment.evidence.find(row => row.provider === "stripe");
  const monitor = payment.evidence.find(row => row.provider === "cloudflare");
  assert.equal(stripe.metrics.cutoff, end);
  assert.equal(stripe.metrics.failedAttempts, 2);
  assert.equal(stripe.metrics.failedOnly, 1);
  assert.equal(stripe.metrics.recovered, 1);
  assert.equal(stripe.metrics.pendingAttempts, 1);
  assert.equal(stripe.metrics.unresolvedOrders, 1);
  assert.equal(monitor.metrics.interruptedMinutes, 0.5);
  assert.equal(monitor.metrics.coveredMinutes, 4.5);
  assert.equal(monitor.metrics.gaps, 1);
  assert(payment.gaps.some(g => g.source === monitor.source && g.reason === "incomplete_coverage"));
  assert.deepEqual(payment.timeline.filter(row => row.source === monitor.source), [
    { ...span(70, 100), source: monitor.source, reason: "monitor_interruptions" }
  ]);
  assert.deepEqual(payment.timeline.filter(row => row.reason === "failed_attempt"), [
    { ...span(100, 101), source: stripe.source, reason: "failed_attempt" }
  ]);
  assert.deepEqual(payment.overlaps, []);
  assert.deepEqual(payment.hypotheses, []);

  // One error in the second minute. That measurement window overlaps 55
  // seconds of confirmed ticket impact. Seating history ends before cutoff.
  const radius = await investigate(impact);
  const pager = radius.evidence.find(row => row.provider === "pagerduty");
  const logs = radius.evidence.find(row => row.provider === "aws");
  assert.equal(logs.metrics.before, 0);
  assert.equal(logs.metrics.after, 1);
  assert.equal(logs.metrics.secondsPerWindow, 60);
  assert.equal(pager.metrics.cutoff, end);
  assert.equal(pager.metrics.impactedInWindow, 1);
  assert.deepEqual(pager.labels, ["tickets"]);
  assert.equal(pager.metrics.impactedAtCutoff, 0);
  assert.deepEqual(pager.cutoffLabels, []);
  assert.equal(pager.metrics.unknownAtCutoff, 1);
  assert.deepEqual(pager.unknownCutoffLabels, ["seating"]);
  assert(radius.gaps.some(g => g.source === pager.source && g.reason === "incomplete_coverage"));
  assert.deepEqual(radius.overlaps, [
    { ...span(65, 120), serviceId: "tickets", primary: pager.source, related: logs.source }
  ]);
  console.log("Ticket incident passed. One unrecovered payment had no observed monitor overlap. Ticket service recovered. Seating status remains unknown.");
} finally {
  await client.close();
  await rm(cwd, { recursive: true, force: true });
}
