import { examples } from "./aws-metrics.examples.mjs";

const alarm = "aws-cloudwatch/alarm_triage";
const logs = "aws-cloudwatch/log_error_investigation";
const health = "aws-ec2/instance_health_triage";
const lambda = "aws-lambda/concurrency_capacity_planner";
const iso = time => new Date(time * 1000).toISOString();

export const tasks = {
  [alarm]: {
    ...examples[alarm],
    options: { scopeAlias: "west", alarmName: "DemoCPU", alarmAlias: "load", transitionAt: "latest" },
    question: "Did the observed CPU samples support the latest alarm transition?",
    requires: "Select one alarm. Incomplete evaluation history leaves the window unknown.",
    expected: { reportedState: "ALARM", agreement: "consistent", observedBreaches: 2, unresolved: 0,
      "sensitivity.missingAsWithin.pivot": 80, "sensitivity.missingAsBreach.pivotEnds": [1699999560] },
    async mock(call) {
      const result = await examples[alarm].mock(call);
      if (result.MetricAlarms) Object.assign(result.MetricAlarms[0], {
        AlarmArn: "arn:aws:cloudwatch:us-east-1:123456789012:alarm:DemoCPU",
        StateValue: "ALARM", StateTransitionedTimestamp: iso(1699999624.2),
      });
      if (result.AlarmHistoryItems) {
        const item = result.AlarmHistoryItems[0];
        const history = JSON.parse(item.HistoryData);
        history.newState.stateReasonData = {
          version: "1.0", period: 60, threshold: 75, statistic: "Average",
          startDate: iso(1699999500), queryDate: iso(1699999623),
          recentDatapoints: [80, 82], evaluatedDatapoints: [
            { timestamp: iso(1699999560), value: 82 }, { timestamp: iso(1699999500), value: 80 },
          ],
        };
        item.HistoryData = JSON.stringify(history);
      }
      return result;
    },
  },
  [logs]: {
    ...examples[logs],
    options: { scopeAlias: "west", service: "shop", logGroupName: "/demo/shop",
      changeAt: 1699999560, secondsPerWindow: 60 },
    question: "Which error signatures started repeating in the minute after the change?",
    requires: "Supply the service log group, change time and window length. Labels stay pseudonymous.",
    expected: { status: "complete", secondsPerWindow: 60, "groups.0.code": "code1",
      "groups.0.operation": "op1", "groups.0.before": 0, "groups.0.after": 2, "groups.0.recurrence": "new" },
  },
  [health]: {
    ...examples[health],
    now: 1699999667,
    options: { scopeAlias: "west", group: "api", instanceTag: { key: "Service", value: "orders" },
      checks: ["system"], start: "latest", periods: 2 },
    question: "Which tagged instances still showed a system failure in the last closed minute?",
    requires: "Select a current tag, checks and period count. Missing metrics cannot show recovery.",
    expected: { status: "complete", "lines.0.instance": "node2", "lines.0.latest": "failed",
      "lines.0.runs.0.samples": 2, "lines.1.instance": "node1", "lines.1.latest": "ok",
      "lines.1.recoveries.0": 1699999560 },
    async mock(call) {
      if (call.operation === "describe-instances") return { Reservations: [{
        OwnerId: "123456789012", Instances: ["i-abcdef12", "i-12345678"].map(InstanceId =>
          ({ InstanceId, Tags: [{ Key: "Service", Value: "orders" }] })),
      }] };
      const result = await examples[health].mock(call);
      if (call.input.Dimensions[0].Value === "i-abcdef12") result.Datapoints[1].Maximum = 1;
      return result;
    },
  },
  [lambda]: {
    ...examples[lambda],
    options: { scopeAlias: "west", regionalTarget: { name: "demo-orders" } },
    query: { functionAlias: "target", proposed: 70, floor: 100 },
    question: "Would reserving 70 slots for the target leave 100 unreserved?",
    requires: "Select a target and authorize regional inventory reads. Choose the proposed reservation and floor.",
    expected: { decision: "below_floor", reason: "reconciled", current: 40, change: 30,
      projectedUnreserved: 90, margin: -10,
      "alternatives.maxReplacement": 60, "alternatives.minimumPeersToCover": 1 },
    async mock(call) {
      const result = await examples[lambda].mock(call);
      for (const row of result.Functions ?? [])
        row.FunctionArn = "arn:aws:lambda:us-east-1:123456789012:function:" + row.FunctionName;
      return result;
    },
  },
};
