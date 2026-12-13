import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import * as alarm from "@hugr/aws-cloudwatch/decision/alarm_triage";
import { collectors } from "./aws-metrics.mjs";
import { examples } from "./aws-metrics.examples.mjs";

const id = "aws-cloudwatch/alarm_triage";
const collector = collectors[id];
const { options, mock, now, query } = examples[id];
const end = options.evaluationEnd;
const iso = time => new Date(time * 1000).toISOString().replace("Z", "+0000");

async function run(adjust = () => {}, config = { ...options, evaluationEnd: "from_history" }) {
  const calls = [];
  const data = await collector.collect(collector.config.parse(config), {
    now, async aws(service, operation, input) {
      calls.push({ service, operation, input });
      const result = await mock({ service, operation, input });
      if (result.AlarmHistoryItems) {
        const item = result.AlarmHistoryItems[0];
        const history = JSON.parse(item.HistoryData);
        const reason = {
          version: "1.0", statistic: "Average", threshold: 75, period: 60,
          startDate: iso(end - 120), queryDate: iso(end + 3),
          recentDatapoints: [80, 82], evaluatedDatapoints: [
            { timestamp: iso(end - 60), value: 82 }, { timestamp: iso(end - 120), value: 80 },
          ],
        };
        history.newState.stateReasonData = reason;
        adjust(reason, history);
        item.HistoryData = JSON.stringify(history);
      }
      return result;
    },
  });
  return { calls, data, answer: alarm.answer.parse(alarm.analyze(query, alarm.source.parse(data))) };
}

test("exact evaluated periods supply the exclusive end without a prior observation", async () => {
  const { calls, data, answer } = await run();
  assert.equal(data.history[0].evaluationEnd, end);
  assert.equal(calls.at(-1).input.EndTime, new Date(end * 1000).toISOString());
  assert.equal(answer.agreement, "consistent");
  assert.doesNotMatch(JSON.stringify(data), /stateReasonData|recentDatapoints|DemoCPU/);
});

test("a query time, nearby point or conflicting series cannot establish the window", async () => {
  for (const adjust of [
    (_, event) => { delete event.newState.stateReasonData; },
    reason => { reason.evaluatedDatapoints.pop(); },
    reason => { reason.evaluatedDatapoints[1].timestamp = iso(end - 180); },
    reason => { reason.startDate = iso(end - 180); },
    reason => { reason.threshold++; },
    reason => { reason.queryDate = iso(end - 1); },
    reason => { reason.queryDate = iso(end + 10); },
    reason => { reason.recentDatapoints[0]++; },
  ]) {
    const { calls, answer } = await run(adjust);
    assert.equal(calls.length, 2);
    assert.equal(answer.reason, "evaluation_end_unknown");
  }
});

test("conflicting independent metric aggregates fail closed", async () => {
  await assert.rejects(run(reason => {
    reason.evaluatedDatapoints[0].value++;
    reason.recentDatapoints[1]++;
  }), /aggregates disagree/);
});

test("only evaluationEnd can come from the independent evidence file", async () => {
  assert.deepEqual(collector.evidenceFields, ["evaluationEnd"]);
  assert.ok(z.toJSONSchema(collector.config, { io: "input" }));
  assert.equal(collector.config.safeParse({ ...options, evaluationEnd: end + 60 }).success, false);
  assert.equal(collector.config.safeParse({ ...options, evaluationEnd: end - 1 }).success, false);
  const { answer } = await run((_, event) => { delete event.newState.stateReasonData; }, options);
  assert.equal(answer.agreement, "consistent");
});
