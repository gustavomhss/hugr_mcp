const scopeAlias = "west";
const now = 1700000000;
const start = 1699999500;
const end = start + 120;
const iso = s => new Date(s * 1000).toISOString();

export const examples = {
  "aws-cloudwatch/alarm_triage": {
    now, options: { scopeAlias, alarmAlias: "load", alarmName: "DemoCPU", transitionAt: end + 4, evaluationEnd: end },
    query: { alarmAlias: "load", transitionAt: end + 4 },
    async mock({ operation }) {
      if (operation === "describe-alarms") return { MetricAlarms: [{
        AlarmName: "DemoCPU", AlarmConfigurationUpdatedTimestamp: iso(start - 900),
        Namespace: "AWS/EC2", MetricName: "CPUUtilization", Statistic: "Average",
        Dimensions: [{ Name: "InstanceId", Value: "i-12345678" }],
        Period: 60, Unit: "Percent", ComparisonOperator: "GreaterThanThreshold",
        Threshold: 75, EvaluationPeriods: 2, DatapointsToAlarm: 2, TreatMissingData: "missing",
      }] };
      if (operation === "describe-alarm-history") return { AlarmHistoryItems: [{
        AlarmName: "DemoCPU", AlarmType: "MetricAlarm", Timestamp: iso(end + 4.2),
        HistoryItemType: "StateUpdate", HistoryData: JSON.stringify({
          oldState: { stateValue: "OK" }, newState: { stateValue: "ALARM" },
        }),
      }] };
      if (operation === "get-metric-statistics") return { Label: "CPUUtilization", Datapoints: [
        { Timestamp: iso(start + 60), Average: 82, Unit: "Percent" },
        { Timestamp: iso(start), Average: 80, Unit: "Percent" },
      ] };
      throw new Error("Unexpected operation");
    },
  },
  "aws-cloudwatch/log_error_investigation": {
    now, options: { scopeAlias, service: "shop", logGroupName: "/demo/shop", start, end,
      codes: ["E7"], operations: ["save"] },
    query: { service: "shop", changeAt: start + 60 },
    async mock({ operation, input }) {
      if (operation !== "filter-log-events") throw new Error("Unexpected operation");
      if (!input.nextToken) return { events: [], nextToken: "more" };
      return { events: [60, 61].map(offset => ({ eventId: "internal" + offset,
        timestamp: (start + offset) * 1000, message: JSON.stringify({
          level: "ERROR", operation: "save", code: "E7", detail: "private",
        }) })) };
    },
  },
  "aws-ec2/instance_health_triage": {
    now, options: { scopeAlias, group: "api", instances: [{ alias: "node1", name: "i-12345678" }],
      checks: ["system"], start, periods: 2 },
    query: { group: "api", start, end },
    async mock({ operation }) {
      if (operation !== "get-metric-statistics") throw new Error("Unexpected operation");
      return { Label: "StatusCheckFailed_System", Datapoints: [
        { Timestamp: iso(start), Maximum: 1, Unit: "Count" },
        { Timestamp: iso(start + 60), Maximum: 0, Unit: "Count" },
      ] };
    },
  },
  "aws-lambda/concurrency_capacity_planner": {
    now, options: { scopeAlias, functions: [
      { name: "demo-orders", alias: "orders" }, { name: "demo-ship", alias: "ship" },
    ] },
    query: { functionAlias: "orders", proposed: 70, floor: 100 },
    async mock({ operation, input }) {
      if (operation === "get-account-settings") return {
        AccountLimit: { ConcurrentExecutions: 500, UnreservedConcurrentExecutions: 120 },
        AccountUsage: { FunctionCount: 2 },
      };
      if (operation === "list-functions") return input.Marker === "more"
        ? { Functions: [{ FunctionName: "demo-ship" }] }
        : { Functions: [{ FunctionName: "demo-orders" }], NextMarker: "more" };
      if (operation === "get-function-concurrency")
        return { ReservedConcurrentExecutions: input.FunctionName === "demo-orders" ? 40 : 340 };
      throw new Error("Unexpected operation");
    },
  },
};
