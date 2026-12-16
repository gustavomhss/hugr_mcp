const base = { now: 1700000000, query: {} };
const start = 1699999620,
  period = 60;
const iso = (t) => new Date(t * 1000).toISOString();
const scope = { accountId: "123456789012", region: "us-east-1" };
const plan = { ...scope, revision: "move7", effectiveAt: start, expiresAt: start + 3600 };
const metric = {
  Namespace: "Demo/Checkout",
  MetricName: "Latency",
  Dimensions: [{ Name: "Stage", Value: "demo" }],
};
const event = {
  eventId: "E1",
  logStreamName: "stream",
  timestamp: start * 1000,
  message: JSON.stringify({ level: "ERROR", code: "retry", operation: "checkout" }),
};
const ids = ["eni-11111111", "eni-22222222", "eni-33333333"];
const eni = (NetworkInterfaceId) => ({
  NetworkInterfaceId,
  OwnerId: scope.accountId,
  SubnetId: "subnet-11111111",
});
const deny = { Effect: "Deny", Action: "s3:GetObject", Resource: "*" };
export const tasks = {
  "aws-cloudwatch/filter_log_events": {
    ...base,
    question: "Which deduplicated events should enter this error review?",
    requires:
      "Choose a group, time window, filter and minimum severity. Events need structured operation and code.",
    options: {
      logGroupName: "/demo/checkout",
      filterPattern: "checkout",
      start,
      end: start + 300,
      minimum: "error",
    },
    expected: {
      pages: 2,
      duplicates: 1,
      selected: 1,
      pending: 1,
      "recurrenceSpread.later": [],
      "events.0.pages": [1, 2],
      "events.1.status": "missing_severity",
    },
    async mock({ input }) {
      return input.nextToken
        ? { events: [event, { ...event, eventId: "E2", message: '{"code":"retry","operation":"checkout"}' }] }
        : { events: [event], nextToken: "more" };
    },
  },
  "aws-cloudwatch/get_metric_data": {
    ...base,
    question: "Did version B surpass its intended share by more than five percentage points?",
    requires:
      "Select two mutually exclusive versions covering the traffic population and supply the approved schedule.",
    options: {
      metric: { ...metric, MetricName: "Requests" },
      start,
      period,
      periods: 3,
      versionDimension: "Version",
      a: "blue",
      b: "green",
      tolerancePoints: 5,
      schedule: [{ at: start, targetB: 10 }],
    },
    expected: {
      deviations: 1,
      "exposure.moveFromB": 5,
      "exposure.comparableTraffic": 200,
      "periods.0.deltaPoints": 0,
      "periods.1.deltaPoints": 10,
      "periods.2.shareB": null,
      "periods.2.status": "no_traffic",
    },
    async mock() {
      return {
        MetricDataResults: ["a", "b"].map((Id) => ({
          Id,
          StatusCode: "Complete",
          Timestamps: [0, 1, 2].map((i) => iso(start + i * period)),
          Values: Id === "a" ? [90, 80, 0] : [10, 20, 0],
        })),
      };
    },
  },
  "aws-cloudwatch/get_metric_statistics": {
    ...base,
    question: "What mean latency was observed, weighted by sample count, and how many seconds lacked readings?",
    requires: "Identify a millisecond metric and window. Exported records need identity fields on every row.",
    options: { metric, start, period, periods: 3, source: "aws" },
    expected: {
      weightedMs: 19, samples: 10, missingSeconds: 60,
      "meanSensitivity.omitOne.low.ms": 10, "meanSensitivity.omitOne.high.ms": 100,
    },
    async mock() {
      return {
        Label: "Latency",
        Datapoints: [
          { Timestamp: iso(start + period), Unit: "Milliseconds", Average: 10, SampleCount: 9 },
          { Timestamp: iso(start), Unit: "Milliseconds", Average: 100, SampleCount: 1 },
        ],
      };
    },
  },
  "aws-cloudwatch/metric_anomaly_check": {
    ...base,
    question: "Did the peak depart from both the preceding window and comparable service days?",
    requires:
      "Supply comparable windows in UTC, including adjustments for local holidays or clock changes. A missing reference suppresses its comparison.",
    options: {
      metric,
      start,
      period,
      periods: 2,
      unit: "Milliseconds",
      equivalentStarts: [start - 2 * 86400, start - 86400],
    },
    expected: {
      "points.0.outsidePrevious": true,
      "points.0.outsideCalendar": false,
      "points.0.disagree": true,
      "previous.min": 8,
      "points.0.equivalent.max": 22,
    },
    async mock({ input }) {
      const t = Date.parse(input.StartTime) / 1000;
      const values = t === start ? [20, 0] : t === start - 120 ? [8, 12] : t === start - 86400 ? [22, 1] : [18, 0];
      return {
        Label: "Latency",
        Datapoints: values.map((Average, i) => ({
          Timestamp: iso(t + i * period),
          Average,
          Unit: "Milliseconds",
        })),
      };
    },
  },
  "aws-ec2/elastic_ip_inventory": {
    ...base,
    question: "Which migration targets differ from current Elastic IP bindings?",
    requires:
      "Supply the active revision and approved allocation-to-interface mappings. Duplicates cannot verify a destination.",
    options: {
      plan: {
        ...plan,
        targets: [
          { allocation: "eipalloc-aaaaaaaa", expected: ids[0] },
          { allocation: "eipalloc-bbbbbbbb", expected: ids[1] },
        ],
      },
    },
    expected: {
      "targetCoverage.minimumUnaccounted": 1,
      "bindings.0.status": "different",
      "bindings.0.actual": "eni-33333333",
      "bindings.1.status": "unconfirmed",
      "bindings.1.actual": null,
    },
    async mock() {
      return {
        Addresses: [
          { AllocationId: "eipalloc-aaaaaaaa", NetworkInterfaceId: ids[2] },
          { AllocationId: "eipalloc-bbbbbbbb" },
        ],
      };
    },
  },
  "aws-ec2/network_interface_diagnosis": {
    ...base,
    question: "Does every planned pair use distinct subnets?",
    requires:
      "Supply the current deployment rules and named interfaces. Absent interfaces leave pairs unresolved.",
    options: {
      plan: { ...plan, rules: [{ rule: "placement", field: "SubnetId", relation: "distinct", interfaces: ids }] },
    },
    expected: {
      divergent: 1, inconclusive: 2, "pairs.0.rule": "placement", "planConflicts.minimumRulesToReconcile": 0,
    },
    async mock() {
      return { NetworkInterfaces: ids.slice(0, 2).map(eni) };
    },
  },
  "aws-ec2/security_group_audit": {
    ...base,
    question: "Which attached group documents a rule for this approved HTTPS case?",
    requires: "Select an interface and authorized IPv4 cases. A rule match cannot establish reachability.",
    options: {
      source: "aws",
      interface: ids[0],
      cases: [{ id: "example", ip: "192.0.2.5", protocol: "tcp", port: 443 }],
    },
    expected: {
      "reviewWorkload.distinctRecords": 1,
      "cases.0.status": "documented",
      "cases.0.matches.0.group": "sg-11111111",
      "unresolved.0": "sg-22222222",
    },
    async mock({ operation }) {
      return operation === "describe-network-interfaces"
        ? {
            NetworkInterfaces: [
              { ...eni(ids[0]), Groups: [{ GroupId: "sg-11111111" }, { GroupId: "sg-22222222" }] },
            ],
          }
        : {
            SecurityGroups: [
              {
                OwnerId: scope.accountId,
                GroupId: "sg-11111111",
                IpPermissions: [
                  {
                    IpProtocol: "tcp",
                    FromPort: 443,
                    ToPort: 443,
                    IpRanges: [{ CidrIp: "192.0.2.0/24" }],
                    UserIdGroupPairs: [],
                    PrefixListIds: [],
                  },
                ],
              },
            ],
          };
    },
  },
  "aws-iam/policy_overprivilege_scan": {
    ...base,
    question: "Which approved action now matches an Allow clause while retaining a Deny match?",
    requires:
      "Supply a customer-managed policy, two versions and an approved action catalog. This compares text patterns only.",
    options: {
      policyArn: "arn:aws:iam::123456789012:policy/demo",
      before: "v1",
      after: "v2",
      catalog: ["s3:GetObject"],
    },
    expected: {
      "matches.0.effect": "Allow",
      "matches.0.change": "added",
      "matches.1.change": "preserved",
      "after.skipped": [3],
    },
    async mock({ input: { VersionId } }) {
      return {
        PolicyVersion: {
          VersionId,
          Document: {
            Version: "2012-10-17",
            Statement:
              VersionId === "v1"
                ? [deny]
                : [
                    deny,
                    { Effect: "Allow", Action: ["s3:Get*"], Resource: "*" },
                    { Effect: "Deny", NotAction: "s3:GetObject", Resource: "*" },
                  ],
          },
        },
      };
    },
  },
};
